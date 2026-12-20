'use strict';
// Halaman pemutar: buka di satu perangkat yang tersambung ke speaker.
// Pemutar inilah yang memindahkan lagu dari antrian ke "sedang diputar".
const $ = (s) => document.querySelector(s);

let db = null, me = null;
let admin = false, started = false;
let nowItem = null, queue = [];
let current = null;      // lagu yang sedang dimuat di pemutar
let endedFor = null;     // cegah "lagu selesai" terkirim dua kali
let advancing = false;
let confirmClear = false;

/* ---------- akses admin dan tombol mulai ---------- */
function setAdmin(v, msg) {
  admin = v;
  $('#pinForm').hidden = v;
  $('#start').hidden = !v;
  $('#controls').hidden = !v;
  $('#gateMsg').textContent = msg || (v
    ? 'Browser baru boleh memutar suara setelah kamu menekan tombol ini. Biarkan tab ini terbuka selama acara, dan buka pemutar hanya di satu perangkat.'
    : 'Masukkan PIN admin untuk menjalankan pemutar.');
  if (v) onChange();
}
$('#pinForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pin = $('#pin').value;
  if (!pin) return;
  try {
    // Aturan Firebase hanya mengizinkan tulis ini jika PIN sama dengan node adminPin.
    await db.ref('admins/' + me).set(pin);
    setAdmin(true);
  } catch {
    toast('PIN salah. Pastikan node adminPin di Firebase sudah dibuat dan berisi huruf, bukan hanya angka.');
  }
});
$('#start').addEventListener('click', () => {
  started = true;
  $('#gate').hidden = true;
  onChange();
});

/* ---------- pemutar YouTube ---------- */
let ytPromise = null;
function ensureYT() {
  if (ytPromise) return ytPromise;
  ytPromise = new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => {
      const p = new YT.Player('yt', {
        width: '100%', height: '100%',
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, origin: location.origin },
        events: { onReady: () => resolve(p), onStateChange: onYtState, onError: onYtError },
      });
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytPromise = null; reject(new Error('Gagal memuat pemutar YouTube. Periksa koneksi internet.')); };
    document.head.append(s);
  });
  return ytPromise;
}
function onYtState(e) { if (e.data === 0) ended(); } // 0 = selesai
function onYtError(e) {
  const why = [101, 150].includes(e.data) ? 'pemilik video melarang diputar di situs lain' : 'video tidak bisa diputar';
  toast(`Dilewati: ${why}.`);
  ended();
}

/* ---------- pemutar Spotify ---------- */
let spPromise = null, spCtrl = null, spSaw = false, spLast = 0;
function ensureSP(item) {
  if (spPromise) return spPromise;
  spPromise = new Promise((resolve, reject) => {
    window.onSpotifyIframeApiReady = (IFrameAPI) => {
      IFrameAPI.createController($('#sp'),
        { uri: 'spotify:track:' + item.ref, width: '100%', height: 152 },
        (ctrl) => {
          spCtrl = ctrl;
          ctrl.addListener('ready', () => ctrl.play());
          ctrl.addListener('playback_update', onSpUpdate);
          resolve(ctrl);
        });
    };
    const s = document.createElement('script');
    s.src = 'https://open.spotify.com/embed/iframe-api/v1';
    s.async = true;
    s.onerror = () => { spPromise = null; reject(new Error('Gagal memuat pemutar Spotify. Periksa koneksi internet.')); };
    document.head.append(s);
  });
  return spPromise;
}
function onSpUpdate(e) {
  if (!current || current.source !== 'spotify') return;
  const d = e.data || {};
  const dur = d.duration || 0, pos = d.position || 0;
  if (!d.isPaused) spSaw = true;
  const nearEnd = dur > 0 && pos >= dur - 1000;
  const reset = d.isPaused && pos === 0 && dur > 0 && spLast >= dur - 2500; // kembali ke awal setelah habis
  spLast = pos;
  if (spSaw && (nearEnd || reset)) ended();
}

/* ---------- alur putar ---------- */
async function advance() {
  if (advancing || !admin) return;
  advancing = true;
  try {
    const first = queue[0];
    const up = {};
    if (first) {
      up.now = {
        id: first.id, uid: first.uid, source: first.source, ref: first.ref,
        title: first.title, artist: first.artist || '', thumb: first.thumb || '',
        by: first.by, startedAt: serverTime(),
      };
      up['queue/' + first.id] = null;
    } else {
      up.now = null;
    }
    await db.ref().update(up); // satu tulisan atomik: pindah dari antrian ke "sedang diputar"
  } catch (e) {
    toast('Gagal mengganti lagu: ' + e.message);
  } finally { advancing = false; }
}
function ended() {
  if (!current || endedFor === current.id) return;
  endedFor = current.id;
  advance();
}

function showStage(kind) {
  $('#ytWrap').hidden = kind !== 'youtube';
  $('#spWrap').hidden = kind !== 'spotify';
  $('#idle').hidden = !!kind;
  $('#spNote').hidden = kind !== 'spotify';
}
function stopYouTube() { try { ytPromise && ytPromise.then((p) => p.stopVideo()).catch(() => {}); } catch { /* abaikan */ } }
function stopSpotify() { try { spCtrl && spCtrl.pause(); } catch { /* abaikan */ } }

async function play(item) {
  showStage(item.source);
  try {
    if (item.source === 'youtube') {
      stopSpotify();
      const p = await ensureYT();
      if (current === item) p.loadVideoById(item.ref);
    } else {
      stopYouTube();
      spSaw = false; spLast = 0;
      const first = !spCtrl;
      const ctrl = await ensureSP(item);
      if (current !== item) return;
      if (!first) {
        ctrl.loadUri('spotify:track:' + item.ref);
        setTimeout(() => { if (current === item) ctrl.play(); }, 1200);
      }
    }
  } catch (e) { toast(e.message); }
}

function onChange() {
  renderNow();
  renderQueue();
  if (!started || !admin) return;
  if (!nowItem) {
    stopYouTube(); stopSpotify();
    current = null;
    showStage(null);
    if (queue.length) advance(); // ada antrian tapi belum ada yang diputar: mulai
    return;
  }
  if (current && current.id === nowItem.id) return;
  current = nowItem;
  play(nowItem);
}

/* ---------- tampilan ---------- */
function renderNow() {
  $('#npTitle').textContent = nowItem ? nowItem.title : '-';
  const meta = $('#npMeta');
  meta.replaceChildren();
  if (nowItem) meta.append([nowItem.artist, 'diminta oleh ' + nowItem.by].filter(Boolean).join(' · ') + ' ', badge(nowItem.source));
  if (!started) showStage(nowItem ? nowItem.source : null);
}
function renderQueue() {
  $('#count').textContent = queue.length ? `${queue.length} lagu menunggu` : '';
  const ol = $('#queue');
  if (!queue.length) { ol.replaceChildren(h('li', { class: 'empty' }, 'Antrian kosong.')); return; }
  ol.replaceChildren(...queue.map((it, i) => {
    const rm = admin && h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Hapus ' + it.title, onclick: async (e) => {
      e.currentTarget.disabled = true;
      try { await db.ref('queue/' + it.id).remove(); }
      catch (err) { toast('Gagal menghapus: ' + err.message); e.currentTarget.disabled = false; }
    } }, 'Hapus');
    return h('li', { class: 'item' },
      h('span', { class: 'pos' }, i + 1),
      cover(it),
      h('div', { class: 'meta' },
        h('div', { class: 't' }, it.title),
        h('div', { class: 'small muted' }, [it.artist, it.by].filter(Boolean).join(' · ')),
        h('div', {}, badge(it.source))),
      rm);
  }));
}

$('#skip').addEventListener('click', () => { if (current) endedFor = current.id; advance(); });
$('#clear').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  if (!confirmClear) {
    confirmClear = true;
    btn.textContent = 'Yakin? Klik lagi untuk menghapus semua';
    setTimeout(() => { confirmClear = false; btn.textContent = 'Kosongkan antrian'; }, 4000);
    return;
  }
  confirmClear = false;
  btn.textContent = 'Kosongkan antrian';
  const up = {};
  queue.forEach((it) => { up['queue/' + it.id] = null; });
  try { await db.ref().update(up); } catch (err) { toast('Gagal mengosongkan: ' + err.message); }
});

/* ---------- mulai ---------- */
$('#addrs').textContent = location.href.replace(/player\.html.*$/, '');
(async function main() {
  try { ({ db, uid: me } = await initFirebase()); }
  catch (e) { $('#gateMsg').textContent = e.message; return; }
  db.ref('.info/connected').on('value', (s) => setConn($('#conn'), !!s.val()));
  try {
    const s = await db.ref('admins/' + me).once('value');
    setAdmin(s.exists());
  } catch {
    setAdmin(false, 'Aturan (rules) Firebase belum dipasang atau salah. Ikuti langkah 3 di README.md.');
  }
  const readErr = (err) => toast('Tidak bisa membaca data: ' + err.message);
  db.ref('now').on('value', (s) => { nowItem = s.val(); onChange(); }, readErr);
  db.ref('queue').on('value', (s) => { queue = readQueue(s); onChange(); }, readErr);
})();
