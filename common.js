'use strict';
// Fungsi bersama untuk halaman tamu dan halaman pemutar.
const CFG = window.APP_CONFIG || {};

/* ---------- DOM ---------- */
// Buat elemen tanpa innerHTML, jadi judul lagu dari luar selalu aman.
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
let toastTimer;
function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast', class: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4200);
}
const SOURCE_NAME = { youtube: 'YouTube', spotify: 'Spotify' };
const badge = (source) => h('span', { class: 'badge ' + source }, SOURCE_NAME[source] || source);
function cover(item, big) {
  const cls = 'thumb' + (big ? ' lg' : '');
  const blank = () => h('div', { class: cls, 'aria-hidden': 'true' });
  if (!(item.thumb && item.thumb.startsWith('https://'))) return blank();
  const img = h('img', { class: cls, src: item.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(blank()));
  return img;
}
function setConn(el, ok) {
  el.classList.toggle('off', !ok);
  el.textContent = ok ? 'Terhubung langsung' : 'Terputus, menyambung ulang';
}

/* ---------- Firebase ---------- */
function isConfigured() {
  const f = CFG.firebase || {};
  return !!(f.apiKey && f.databaseURL && f.projectId) && !/ISI_DI_SINI/.test(JSON.stringify(f));
}
async function initFirebase() {
  if (!isConfigured()) {
    const e = new Error('Firebase belum diisi. Buka file config.js dan ikuti langkah di README.md.');
    e.code = 'not-configured';
    throw e;
  }
  if (typeof firebase === 'undefined') throw new Error('Gagal memuat Firebase. Periksa koneksi internet.');
  if (!firebase.apps.length) firebase.initializeApp(CFG.firebase);
  let cred;
  try {
    cred = await firebase.auth().signInAnonymously();
  } catch (e) {
    const off = e.code === 'auth/operation-not-allowed' || e.code === 'auth/admin-restricted-operation';
    throw new Error(off
      ? 'Login Anonymous belum diaktifkan. Di Firebase buka Authentication > Sign-in method > Anonymous.'
      : 'Gagal masuk ke Firebase: ' + (e.message || e.code));
  }
  return { db: firebase.database(), uid: cred.user.uid };
}
function readQueue(snapshot) {
  const arr = [];
  snapshot.forEach((c) => { arr.push({ id: c.key, ...c.val() }); });
  arr.sort((a, b) => (a.at || 0) - (b.at || 0) || (a.id < b.id ? -1 : 1));
  return arr;
}
const serverTime = () => firebase.database.ServerValue.TIMESTAMP;

/* ---------- link dan metadata lagu ---------- */
const validRef = (source, ref) =>
  (source === 'youtube' && /^[\w-]{11}$/.test(String(ref || ''))) ||
  (source === 'spotify' && /^[A-Za-z0-9]{22}$/.test(String(ref || '')));

function parseMedia(input) {
  const s = String(input || '').trim();
  const sm = s.match(/^spotify:track:([A-Za-z0-9]{22})$/);
  if (sm) return { source: 'spotify', ref: sm[1] };
  let u;
  try { u = new URL(/^[a-z]+:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  if (host === 'youtu.be') {
    const id = u.pathname.split('/')[1];
    return validRef('youtube', id) ? { source: 'youtube', ref: id } : null;
  }
  if (host === 'youtube.com') {
    let id = u.searchParams.get('v');
    if (!id) { const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/); id = m && m[1]; }
    return validRef('youtube', id) ? { source: 'youtube', ref: id } : null;
  }
  if (host === 'open.spotify.com') {
    const m = u.pathname.match(/\/track\/([A-Za-z0-9]{22})/);
    if (m) return { source: 'spotify', ref: m[1] };
  }
  return null;
}

function decodeEntities(s) {
  return String(s || '').replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    const l = e.toLowerCase();
    const map = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    if (map[l]) return map[l];
    try { return String.fromCodePoint(l[1] === 'x' ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10)); } catch { return m; }
  });
}
const userError = (msg) => Object.assign(new Error(msg), { user: true });
async function fetchJson(url, ms = 6000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw Object.assign(new Error('http ' + r.status), { status: r.status });
    return await r.json();
  } finally { clearTimeout(t); }
}
function tidy(meta, source, ref) {
  const fallbackTitle = source === 'youtube' ? 'Video YouTube ' + ref : 'Lagu Spotify';
  const thumb = String(meta.thumb || '');
  return {
    title: decodeEntities(meta.title || fallbackTitle).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 140) || fallbackTitle,
    artist: decodeEntities(meta.artist || '').slice(0, 100),
    thumb: thumb.startsWith('https://') && thumb.length <= 300 ? thumb : '',
  };
}

// Ambil judul dan sampul. Beberapa layanan memblokir akses langsung dari browser,
// jadi dicoba beberapa jalur, dan jika semuanya gagal dipakai judul cadangan.
async function getMeta(source, ref) {
  const pageUrl = source === 'youtube'
    ? 'https://www.youtube.com/watch?v=' + ref
    : 'https://open.spotify.com/track/' + ref;
  const ytThumb = source === 'youtube' ? `https://i.ytimg.com/vi/${ref}/mqdefault.jpg` : '';

  if (source === 'youtube' && CFG.youtubeApiKey) {
    try {
      const d = await fetchJson('https://www.googleapis.com/youtube/v3/videos?part=snippet,status&id=' +
        encodeURIComponent(ref) + '&key=' + encodeURIComponent(CFG.youtubeApiKey));
      const v = d.items && d.items[0];
      if (!v) throw userError('Video tidak ditemukan.');
      if (v.status && v.status.embeddable === false) throw userError('Pemilik video melarang diputar di situs lain.');
      const t = v.snippet.thumbnails || {};
      return tidy({ title: v.snippet.title, artist: v.snippet.channelTitle, thumb: (t.medium || t.default || {}).url || ytThumb }, source, ref);
    } catch (e) { if (e.user) throw e; /* lanjut ke jalur cadangan */ }
  }
  const sources = [
    (source === 'youtube' ? 'https://www.youtube.com/oembed?format=json&url=' : 'https://open.spotify.com/oembed?url=') + encodeURIComponent(pageUrl),
    'https://noembed.com/embed?url=' + encodeURIComponent(pageUrl),
  ];
  for (const url of sources) {
    try {
      const d = await fetchJson(url);
      if (d && d.title) return tidy({ title: d.title, artist: d.author_name, thumb: d.thumbnail_url || ytThumb }, source, ref);
    } catch (e) {
      if (source === 'youtube' && (e.status === 401 || e.status === 404) && url === sources[0]) {
        throw userError('Video ini tidak tersedia atau tidak boleh diputar di situs lain.');
      }
    }
  }
  return tidy({ thumb: ytThumb }, source, ref);
}

const searchCache = new Map();
async function searchYouTube(q) {
  if (!CFG.youtubeApiKey) throw userError('Pencarian belum aktif. Tempel link lagu saja.');
  const key = q.toLowerCase();
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.t < 60_000) return hit.items;
  const params = new URLSearchParams({
    part: 'snippet', type: 'video', videoEmbeddable: 'true', videoSyndicated: 'true',
    maxResults: '8', q, key: CFG.youtubeApiKey,
  });
  let d;
  try { d = await fetchJson('https://www.googleapis.com/youtube/v3/search?' + params, 8000); }
  catch (e) {
    throw userError(e.status === 403
      ? 'Kuota pencarian YouTube hari ini habis, atau kunci API ditolak. Tempel link lagu saja.'
      : 'Pencarian YouTube gagal. Coba lagi.');
  }
  const items = (d.items || []).filter((i) => i.id && i.id.videoId).map((i) => {
    const t = i.snippet.thumbnails || {};
    return {
      source: 'youtube', ref: i.id.videoId,
      ...tidy({ title: i.snippet.title, artist: i.snippet.channelTitle, thumb: (t.medium || t.default || {}).url }, 'youtube', i.id.videoId),
    };
  });
  searchCache.set(key, { t: Date.now(), items });
  return items;
}
