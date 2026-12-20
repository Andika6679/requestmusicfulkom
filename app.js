'use strict';
// Halaman request untuk tamu.
const $ = (s) => document.querySelector(s);
const nameEl = $('#name'), qEl = $('#q'), goEl = $('#go'), resultsEl = $('#results');

let db = null, me = null;
let nowItem = null;
let queue = [];

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* abaikan */ } },
};
nameEl.value = store.get('name', '');
nameEl.addEventListener('change', () => store.set('name', nameEl.value.trim()));

const hasSearch = !!CFG.youtubeApiKey;
qEl.placeholder = hasSearch ? 'Cari judul atau artis, atau tempel link' : 'Tempel link lagu YouTube atau Spotify';
$('#hint').textContent = hasSearch
  ? 'Mencari di YouTube. Kamu juga bisa menempel link lagu dari YouTube atau Spotify.'
  : 'Pencarian belum diaktifkan. Buka lagunya di YouTube atau Spotify, pilih Bagikan, salin link, lalu tempel di sini.';
if (!hasSearch) goEl.textContent = 'Request';

/* ---------- tampilan ---------- */
function renderNow() {
  const box = $('#now');
  if (!nowItem) {
    box.replaceChildren(h('p', { class: 'empty' }, 'Belum ada lagu yang diputar. Jadilah yang pertama request.'));
    return;
  }
  box.replaceChildren(h('div', { class: 'now' },
    cover(nowItem, true),
    h('div', { class: 'info' },
      h('div', { class: 'title' }, nowItem.title),
      nowItem.artist && h('div', { class: 'muted' }, nowItem.artist),
      h('div', { class: 'small muted' }, 'Diminta oleh ', nowItem.by, ' ', badge(nowItem.source)))));
}
function renderQueue() {
  $('#count').textContent = queue.length ? `${queue.length} lagu menunggu` : '';
  const ol = $('#queue');
  if (!queue.length) { ol.replaceChildren(h('li', { class: 'empty' }, 'Antrian kosong.')); return; }
  ol.replaceChildren(...queue.map((it, i) => {
    const own = it.uid === me;
    const cancel = own && h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Batalkan ' + it.title, onclick: async (e) => {
      e.currentTarget.disabled = true;
      try { await db.ref('queue/' + it.id).remove(); toast('Request dibatalkan.'); }
      catch (err) { toast('Gagal membatalkan: ' + err.message); e.currentTarget.disabled = false; }
    } }, 'Batalkan');
    return h('li', { class: 'item' + (own ? ' mine' : '') },
      h('span', { class: 'pos' }, i + 1),
      cover(it),
      h('div', { class: 'meta' },
        h('div', { class: 't' }, it.title),
        h('div', { class: 'small muted' }, [it.artist, it.by + (own ? ' (kamu)' : '')].filter(Boolean).join(' · ')),
        h('div', {}, badge(it.source))),
      cancel);
  }));
}
function render() { renderNow(); renderQueue(); }

/* ---------- request ---------- */
async function sendRequest(media) {
  const { source, ref } = media;
  if (!validRef(source, ref)) throw userError('Data lagu tidak valid.');
  const active = [nowItem, ...queue].filter(Boolean);
  if (queue.length >= (CFG.maxQueue || 50)) throw userError('Antrian sedang penuh. Coba lagi sebentar lagi.');
  if (active.some((i) => i.source === source && i.ref === ref)) throw userError('Lagu itu sudah ada di antrian.');
  const max = CFG.maxPerPerson || 3;
  if (active.filter((i) => i.uid === me).length >= max) {
    throw userError(`Maksimal ${max} lagu aktif per orang. Tunggu salah satu selesai diputar.`);
  }
  const meta = media.title ? media : await getMeta(source, ref);
  const item = {
    uid: me, source, ref,
    title: meta.title, artist: meta.artist || '', thumb: meta.thumb || '',
    by: (nameEl.value.trim() || 'Anonim').replace(/\s+/g, ' ').slice(0, 24),
    at: serverTime(),
  };
  await db.ref('queue').push(item);
  toast(nowItem ? 'Request masuk antrian.' : 'Request masuk. Lagu mulai saat pemutar aktif.');
}

function renderResults(items) {
  if (!items.length) { resultsEl.replaceChildren(h('li', { class: 'empty' }, 'Tidak ada hasil. Coba kata kunci lain.')); return; }
  resultsEl.replaceChildren(...items.map((it) => {
    const btn = h('button', { class: 'btn', type: 'button' }, 'Request');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try { await sendRequest(it); btn.textContent = 'Masuk antrian'; }
      catch (e) { toast(e.message); btn.disabled = false; }
    });
    return h('li', { class: 'item' },
      cover(it),
      h('div', { class: 'meta' }, h('div', { class: 't' }, it.title), it.artist && h('div', { class: 'small muted' }, it.artist)),
      btn);
  }));
}

$('#searchForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = qEl.value.trim();
  if (!q || !db) return;
  goEl.disabled = true;
  try {
    const media = parseMedia(q);
    if (media) {
      await sendRequest(media);
      qEl.value = '';
      resultsEl.replaceChildren();
    } else if (/(youtu\.?be|spotify)/i.test(q)) {
      toast('Link tidak dikenali. Gunakan link satu lagu dari YouTube atau Spotify.');
    } else if (!hasSearch) {
      toast('Pencarian belum aktif. Tempel link lagu saja.');
    } else {
      renderResults(await searchYouTube(q));
    }
  } catch (err) { toast(err.message); }
  goEl.disabled = false;
});

/* ---------- mulai ---------- */
function showProblem(e) {
  const box = h('section', { class: 'card', style: 'border-color:var(--danger)' },
    h('h2', {}, e.code === 'not-configured' ? 'Situs belum diatur' : 'Tidak bisa tersambung'),
    h('p', { class: 'small', style: 'margin:6px 0 0' }, e.message));
  document.querySelector('.wrap').prepend(box);
}
(async function main() {
  try { ({ db, uid: me } = await initFirebase()); } catch (e) { showProblem(e); render(); return; }
  db.ref('.info/connected').on('value', (s) => setConn($('#conn'), !!s.val()));
  const readErr = (err) => toast('Tidak bisa membaca data: ' + err.message);
  db.ref('now').on('value', (s) => { nowItem = s.val(); render(); }, readErr);
  db.ref('queue').on('value', (s) => { queue = readQueue(s); render(); }, readErr);
})();
