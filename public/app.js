// TommyTube's page: search, albums, artists, and a player that keeps going on a locked phone.
// No framework; the server (main.js) answers /api/* and /stream/<id>.
import { FAMILIES, GENRES } from "./genres.js";

// ---------------------------------------------------------------- small things
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n) => {
  n = Math.max(0, Math.floor(n || 0));
  const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = String(n % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("tt." + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("tt." + k, JSON.stringify(v)); } catch { /* private mode, full */ } },
};
async function api(what, params = {}) {
  const r = await fetch(`/api/${what}?${new URLSearchParams(params)}`);
  // signed out (sign-in with Google by oauth2-proxy, compose.yaml): to Google and back to this page
  if (r.status === 401) { location.href = `/oauth2/sign_in?rd=${encodeURIComponent("/" + location.hash)}`; throw new Error("signing in"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}
let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}

const P_ = {
  play: "M8 5v14l11-7z", pause: "M6 5h4v14H6zm8 0h4v14h-4z", next: "M6 6l8.5 6L6 18zM16 6h2v12h-2z",
  prev: "M18 6l-8.5 6L18 18zM6 6h2v12H6z", more: "M12 8a2 2 0 100-4 2 2 0 000 4zm0 2a2 2 0 100 4 2 2 0 000-4zm0 6a2 2 0 100 4 2 2 0 000-4z",
  heart: "M12 21l-1.5-1.3C5.4 15 2 12 2 8.4 2 5.4 4.4 3 7.4 3c1.7 0 3.4.8 4.6 2.1C13.2 3.8 14.9 3 16.6 3 19.6 3 22 5.4 22 8.4c0 3.6-3.4 6.6-8.5 11.3z",
  heartLine: "M16.6 3c-1.7 0-3.4.8-4.6 2.1C10.8 3.8 9.1 3 7.4 3 4.4 3 2 5.4 2 8.4c0 3.6 3.4 6.6 8.5 11.3L12 21l1.5-1.3C18.6 15 22 12 22 8.4 22 5.4 19.6 3 16.6 3zm-4.5 15.2l-.1.1-.1-.1C7.1 14 4 11.2 4 8.4 4 6.5 5.5 5 7.4 5c1.5 0 2.9.9 3.4 2.2h2.4C13.7 5.9 15.1 5 16.6 5 18.5 5 20 6.5 20 8.4c0 2.8-3.1 5.6-7.9 9.8z",
  repeat: "M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z",
  repeatOne: "M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2zm-4-2V9h-1l-2 1v1h1.5v4z",
  shuffle: "M10.6 9.2L5.4 4 4 5.4l5.2 5.2zM14.5 4l2 2L4 18.6 5.4 20 18 7.5l2 2V4zm.3 9.4l-1.4 1.4 3.1 3.1-2 2H20v-5.5l-2 2z",
  back: "M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z", down: "M7.4 8.6L12 13.2l4.6-4.6L18 10l-6 6-6-6z",
  radio: "M12 10a2 2 0 100 4 2 2 0 000-4zM7.8 7.8L6.4 6.4a8 8 0 000 11.2l1.4-1.4a6 6 0 010-8.4zm8.4 0a6 6 0 010 8.4l1.4 1.4a8 8 0 000-11.2z",
  queueAdd: "M3 6h12v2H3zm0 4h12v2H3zm0 4h8v2H3zm14 0v-3h-2v3h-3v2h3v3h2v-3h3v-2z",
  playNext: "M3 10h11v2H3zm0-4h11v2H3zm0 8h7v2H3zm13-1v8l6-4z",
  album: "M12 2a10 10 0 100 20 10 10 0 000-20zm0 14.5a4.5 4.5 0 110-9 4.5 4.5 0 010 9zm0-5.5a1 1 0 100 2 1 1 0 000-2z",
  person: "M12 12a4 4 0 100-8 4 4 0 000 8zm0 2c-2.7 0-8 1.3-8 4v2h16v-2c0-2.7-5.3-4-8-4z",
  home: "M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3z",
  search: "M10 3a7 7 0 015.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1110 3zm0 2a5 5 0 100 10 5 5 0 000-10z",
  library: "M4 3h2v18H4zm5 0h2v18H9zm4.6.6l1.9-.7 6.3 17.2-1.9.7z",
  add: "M12 2a10 10 0 100 20 10 10 0 000-20zm0 2a8 8 0 110 16 8 8 0 010-16zm-1 3v4H7v2h4v4h2v-4h4v-2h-4V7z",
  thumbDown: "M15 3H6c-.8 0-1.5.5-1.8 1.2l-3 7.1c-.1.2-.2.5-.2.7v2c0 1.1.9 2 2 2h6.3l-1 4.6v.3c0 .4.2.8.4 1.1L9.8 23l6.6-6.6c.4-.4.6-.9.6-1.4V5c0-1.1-.9-2-2-2zm4 0v12h4V3z",
  thumbDownLine: "M15 3H6c-.8 0-1.5.5-1.8 1.2l-3 7.1c-.1.2-.2.5-.2.7v2c0 1.1.9 2 2 2h6.3l-1 4.6v.3c0 .4.2.8.4 1.1L9.8 23l6.6-6.6c.4-.4.6-.9.6-1.4V5c0-1.1-.9-2-2-2zm0 12l-4.3 4.3L12 14H3v-2l3-7h9zm4-12h4v12h-4z",
  plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z",
  trash: "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6zM19 4h-3.5l-1-1h-5l-1 1H5v2h14z",
  edit: "M3 17.2V21h3.8l11-11-3.8-3.8zM20.7 7a1 1 0 000-1.4l-2.3-2.3a1 1 0 00-1.4 0l-1.8 1.8 3.8 3.8z",
  list: "M3 6h12v2H3zm0 4h12v2H3zm0 4h8v2H3zm13 0v6l5-3z",
  added: "M12 2a10 10 0 100 20 10 10 0 000-20zm-1.6 14.2L6 11.8l1.4-1.4 3 3 6.2-6.2L18 8.6z",
  download: "M12 2a10 10 0 100 20 10 10 0 000-20zm0 2a8 8 0 110 16 8 8 0 010-16zm-1 3v6.2l-2.6-2.6L7 12l5 5 5-5-1.4-1.4-2.6 2.6V7z",
};
const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${P_[n]}"/></svg>`;
const img = (src, cls = "") => `<img loading="lazy" referrerpolicy="no-referrer" alt="" ${cls ? `class="${cls}"` : ""} ${src ? `src="${esc(src)}"` : ""}>`;

// ---------------------------------------------------------------- what this phone remembers
const lib = {
  likes: () => store.get("likes", []),
  liked: (id) => lib.likes().some((s) => s.id === id),
  toggleLike(s) {
    const l = lib.likes();
    const on = !l.some((x) => x.id === s.id);
    store.set("likes", on ? [slim(s), ...l].slice(0, 2000) : l.filter((x) => x.id !== s.id));
    if (on) store.set("dislikes", lib.dislikes().filter((x) => x.id !== s.id));
    toast(on ? "Added to liked songs" : "Removed from liked songs");
    return on;
  },
  /** disliked songs are skipped and never come back from a queue or a radio (like TommyTube's thumbs down) */
  dislikes: () => store.get("dislikes", []),
  disliked: (id) => lib.dislikes().some((s) => s.id === id),
  toggleDislike(s) {
    const on = !lib.disliked(s.id);
    store.set("dislikes", on ? [slim(s), ...lib.dislikes()].slice(0, 5000) : lib.dislikes().filter((x) => x.id !== s.id));
    if (on) store.set("likes", lib.likes().filter((x) => x.id !== s.id));
    toast(on ? "Disliked: it won't play again" : "No longer disliked");
    return on;
  },
  /** the owner's own playlists: [{ id, name, songs }] */
  playlists: () => store.get("playlists", []),
  onAList: (id) => lib.playlists().some((p) => p.songs.some((s) => s.id === id)),
  played(s) { store.set("recent", [slim(s), ...store.get("recent", []).filter((x) => x.id !== s.id)].slice(0, 60)); },
  /** pages opened lately (albums, playlists, artists, genres), newest first */
  places: () => store.get("places", []),
  visit(c) { if (c?.id && c.title) store.set("places", [c, ...lib.places().filter((x) => x.id !== c.id)].slice(0, 30)); },
  /** albums and playlists kept in the library */
  saved: () => store.get("saved", []),
  isSaved: (id) => lib.saved().some((c) => c.id === id),
  toggleSave(c) {
    const on = !lib.isSaved(c.id);
    store.set("saved", on ? [c, ...lib.saved()] : lib.saved().filter((x) => x.id !== c.id));
    toast(on ? "Saved to your library" : "Removed from your library");
  },
  searched(q) { store.set("searches", [q, ...store.get("searches", []).filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 12)); },
};
const pl = {
  get: (id) => lib.playlists().find((p) => p.id === id),
  save(fn) { const l = lib.playlists(); fn(l); store.set("playlists", l); if (cur()) paintNow(); },
  create(name, songs = []) {
    const p = { id: Date.now().toString(36), name, songs: songs.map(slim) };
    pl.save((l) => l.unshift(p));
    toast(songs.length ? `Added to ${name}` : `Made ${name}`);
    return p;
  },
  add(id, s) {
    pl.save((l) => { const p = l.find((x) => x.id === id); if (p && !p.songs.some((x) => x.id === s.id)) p.songs.push(slim(s)); });
    toast(`Added to ${pl.get(id)?.name}`);
  },
  remove(id, sid) {
    pl.save((l) => { const p = l.find((x) => x.id === id); if (p) p.songs = p.songs.filter((x) => x.id !== sid); });
    toast(`Removed from ${pl.get(id)?.name}`);
  },
  rename(id, name) { pl.save((l) => { const p = l.find((x) => x.id === id); if (p) p.name = name; }); },
  del(id) { const n = pl.get(id)?.name; pl.save((l) => l.splice(l.findIndex((x) => x.id === id), 1)); toast(`Deleted ${n}`); },
};
/** the name to suggest for a new playlist: where the song was playing from (TommyTube's rule), made unique */
function freeName(base) {
  base = String(base || "").trim().slice(0, 60) || "My playlist";
  const taken = new Set(lib.playlists().map((p) => p.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}
const slim = (s) => ({ id: s.id, title: s.title, artist: s.artist || "", artistId: s.artistId || "", album: s.album || "", albumId: s.albumId || "", len: s.len || 0, art: s.art || "" });

// ---------------------------------------------------------------- offline
// A downloaded list: its songs' audio in Cache Storage ("tt-songs", one entry per song as /stream/<id>, in the
// format this device plays), its song list in localStorage ("offline": { listId: {kind, title, sub, art, arts,
// songs} }). The service worker (sw.js) answers /stream/<id> from the cache, byte ranges included. List ids: an
// album/playlist id, "liked", or "mine:<id>". One download runs at a time, a song at a time (the Pi fetches each
// from YouTube once). A downloaded list follows its source when seen online (Apple's changes, new likes): new
// songs fetched, songs no downloaded list has any more removed. Needs HTTPS (the Tailscale address).
const SONGS = "tt-songs", ART = "tt-art";
let dlPaint = null; // the open page's download button, repainted on progress
const off = {
  ok: "caches" in window && "serviceWorker" in navigator,
  ids: new Set(),
  progress: {},
  queue: Promise.resolve(),
  lists: () => store.get("offline", {}),
  get: (id) => off.lists()[id],
  has: (id) => !!off.lists()[id],
  count: (id) => (off.get(id)?.songs || []).filter((s) => off.ids.has(s.id) || lib.disliked(s.id)).length, // a disliked one isn't fetched
  async load() {
    if (!off.ok) return;
    try { off.ids = new Set((await (await caches.open(SONGS)).keys()).map((r) => new URL(r.url).pathname.slice(8))); } catch { /* no storage */ }
  },
  tell: () => navigator.serviceWorker?.controller?.postMessage("songs"),
  changed() {
    dlPaint?.();
    document.querySelectorAll(".song[data-id]").forEach((e) => e.classList.toggle("got", off.ids.has(e.dataset.id)));
  },
  save(id, meta, songs) {
    const all = off.lists();
    all[id] = { ...meta, songs: songs.map(slim), at: Date.now() };
    store.set("offline", all);
    return off.fill(id);
  },
  fill(id) { return (off.queue = off.queue.then(() => off._fill(id)).catch(() => {})); },
  async _fill(id) {
    const e = off.get(id);
    if (!e) return;
    const c = await caches.open(SONGS);
    const want = e.songs.filter((s) => !off.ids.has(s.id) && !lib.disliked(s.id));
    let done = e.songs.length - want.length, failed = 0;
    off.progress[id] = { done, total: e.songs.length };
    off.changed();
    for (const s of want) {
      if (!off.has(id) || !navigator.onLine) break;
      try {
        const r = await fetch(`/stream/${s.id}`);
        if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
        await c.put(`/stream/${s.id}`, r);
        off.ids.add(s.id);
        off.tell();
      } catch { failed++; }
      off.progress[id] = { done: ++done, total: e.songs.length };
      off.changed();
    }
    delete off.progress[id];
    off.changed();
    await off.pictures(e);
    if (failed) toast(`${failed} song${failed > 1 ? "s" : ""} not downloaded; tried again next time`);
  },
  async remove(id) {
    const all = off.lists();
    delete all[id];
    store.set("offline", all);
    await off.prune();
    off.changed();
  },
  async prune() {
    const keep = new Set(Object.values(off.lists()).flatMap((e) => e.songs.map((s) => s.id)));
    const c = await caches.open(SONGS);
    for (const id of [...off.ids]) if (!keep.has(id)) { await c.delete(`/stream/${id}`); off.ids.delete(id); }
    off.tell();
    const pics = new Set(Object.values(off.lists()).flatMap(off.picsOf));
    const a = await caches.open(ART);
    for (const r of await a.keys()) if (!pics.has(r.url)) await a.delete(r);
  },
  /** the pictures a downloaded list shows: its cover (or mosaic) and its songs' */
  picsOf: (e) => [e.art, ...(e.arts || []), ...e.songs.map((s) => s.art)].filter((u) => /^https:\/\//.test(u || "")),
  /** keep them in "tt-art" too (Apple's and Google's servers allow it; an opaque copy if one doesn't), for sw.js */
  async pictures(e) {
    if (!navigator.onLine) return;
    const a = await caches.open(ART);
    for (const u of new Set(off.picsOf(e))) {
      if (await a.match(u)) continue;
      try {
        const r = await fetch(u, { mode: "cors", referrerPolicy: "no-referrer" }).catch(() => fetch(u, { mode: "no-cors", referrerPolicy: "no-referrer" }));
        if (r.ok || r.type === "opaque") await a.put(u, r);
      } catch { /* a picture less */ }
    }
  },
  /** a downloaded list seen online with its songs now: follow it (new songs fetched, dropped ones removed) */
  async follow(id, songs, meta = {}) {
    const e = off.get(id);
    if (!e || !navigator.onLine) return;
    const same = e.songs.map((s) => s.id).join() === songs.map((s) => s.id).join();
    if (same && songs.every((s) => off.ids.has(s.id) || lib.disliked(s.id))) return;
    const { songs: _, ...old } = e;
    await off.save(id, { ...old, ...meta }, songs);
    await off.prune();
  },
  /** the download button for list `id`: tap downloads, tap again offers removal */
  button: (id) => off.ok ? `<button id="dl" class="icon-btn" data-act="dl" aria-label="Download">${icon("download")}</button><small id="dl-state" class="dl-state"></small>` : "",
  paint(id) {
    const b = $("#dl"), st = $("#dl-state");
    if (!b) return;
    const p = off.progress[id], has = off.has(id);
    b.classList.toggle("on", has);
    // a bar under the buttons while it downloads
    if (!$("#dl-bar")) b.closest(".acts")?.insertAdjacentHTML("afterend", `<div id="dl-bar" class="progress" hidden><div></div></div>`);
    const bar = $("#dl-bar");
    if (bar) {
      bar.hidden = !p;
      if (p) bar.firstElementChild.style.width = `${Math.round((p.done / Math.max(1, p.total)) * 100)}%`;
    }
    st.textContent = p ? `${p.done} of ${p.total}` : has ? `Downloaded${off.count(id) < off.get(id).songs.length ? ` ${off.count(id)} of ${off.get(id).songs.length}` : ""}` : "";
  },
  tap(id, meta, songs) {
    if (!off.has(id)) {
      if (!songs.length) return;
      navigator.storage?.persist?.().catch(() => {});
      toast(`Downloading ${songs.length} songs`);
      off.save(id, meta, songs);
      return;
    }
    const e = off.get(id);
    openSheet(`<div class="head"><div class="meta"><b>${esc(e.title)}</b><small>Downloaded: ${off.count(id)} of ${e.songs.length} songs</small></div></div>`,
      [["trash", "Remove download", () => off.remove(id).then(() => toast("Download removed")), "bad"]]);
  },
};
off.ready = off.load(); // before any page paints: Library and the download buttons count from it

// ---------------------------------------------------------------- the player
const audio = new Audio();
audio.preload = "auto";
const P = {
  queue: store.get("queue", []), i: store.get("qi", -1), from: store.get("from", ""),
  repeat: store.get("repeat", "off"), errors: 0, radioFor: "", resumeAt: store.get("pos", 0), loaded: false,
};
const cur = () => P.queue[P.i];

function saveQueue() {
  store.set("queue", P.queue.slice(Math.max(0, P.i - 50), P.i + 150).map(slim));
  store.set("qi", Math.min(P.i, 50));
  store.set("from", P.from);
}

/** play `songs` from `i`; the queue goes on with the last song's radio when it runs out */
function playList(songs, i = 0, from = "") {
  P.queue = songs.map(slim);
  P.i = i;
  P.from = from;
  P.radioFor = "";
  load(true);
}

/** play one song, then its radio */
function playRadio(song, from) {
  P.queue = [slim(song)];
  P.i = 0;
  P.from = from || `${song.title} radio`;
  P.radioFor = "";
  load(true);
  extendWithRadio(song);
}

// iOS lets a page start sound only close to a tap. A station can take seconds to build (cold, or while the Pi
// rebuilds its search index), so the tap first plays a moment of silence on the same <audio>: the element is then
// allowed to play, and the station's first song starts whenever it arrives.
const SILENCE = (() => {
  const n = 800, b = new ArrayBuffer(44 + n), v = new DataView(b);
  const s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, "RIFF"); v.setUint32(4, 36 + n, true); s(8, "WAVE"); s(12, "fmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, "data"); v.setUint32(40, n, true);
  new Uint8Array(b, 44).fill(128);
  return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
})();
function prime() {
  if (!audio.paused) return; // playing already: allowed
  P.loaded = false; // the paused song is reloaded by play if the station doesn't come
  audio.src = SILENCE;
  audio.play().catch(() => {});
}

async function playStation(list, from) {
  prime();
  toast("Starting radio…");
  try {
    const songs = await api("radio", { list });
    if (!songs.length) return toast("Nothing to play");
    playList(songs, 0, from);
  } catch (e) { toast(`Couldn't start: ${e.message}`); }
}

/** an artist's station (Apple's similar artists); YouTube's artist radio if Apple doesn't know them */
async function playArtistRadio(name, ytRadio) {
  prime();
  toast(`Starting ${name} radio…`);
  try {
    const songs = (await api("radio", { artist: name })).filter((s) => !lib.disliked(s.id));
    if (songs.length) return playList(songs, 0, `${name} radio`);
  } catch { /* YouTube's, below */ }
  if (ytRadio) playStation(ytRadio, `${name} radio`);
  else toast("No radio for this artist");
}

async function extendWithRadio(seed) {
  if (!seed || P.radioFor === seed.id) return;
  P.radioFor = seed.id;
  try {
    const songs = await api("radio", { v: seed.id, artist: seed.artist || "", title: seed.title || "" });
    const have = new Set(P.queue.map((s) => s.id));
    const add = songs.filter((s) => !have.has(s.id) && !lib.disliked(s.id));
    P.queue.push(...add.map(slim));
    saveQueue();
    paintQueue();
    prepareNext();
  } catch { P.radioFor = ""; }
}

function prepareNext() {
  const n = P.queue[P.i + 1];
  if (n) fetch(`/api/prepare?v=${n.id}`).catch(() => {});
}

function load(autoplay) {
  const s = cur();
  if (!s) return;
  P.loaded = true;
  P.retried = "";
  audio.src = `/stream/${s.id}`;
  if (autoplay) {
    P.resumeAt = 0;
    start();
    lib.played(s);
  }
  saveQueue();
  paintNow();
  prepareNext();
  if (P.i >= P.queue.length - 2) extendWithRadio(s);
}

function next(auto = false) {
  let j = P.i + 1;
  // disliked songs are skipped; offline, so are the ones not downloaded
  const skip = (s) => lib.disliked(s.id) || (!navigator.onLine && off.ok && !off.ids.has(s.id));
  while (j < P.queue.length && skip(P.queue[j])) j++;
  if (j < P.queue.length) { P.i = j; return load(true); }
  if (P.repeat === "all" && P.queue.length) { P.i = 0; return load(true); }
  if (!auto) toast("End of the queue");
}
function prev() {
  // more than 3 s in: back to the start of this song; within 3 s, a second press goes to the previous one
  if (audio.currentTime > 3 || P.i <= 0) { audio.currentTime = 0; position(); return; }
  P.i--;
  load(true);
}
// Locked screens (the recipe from TommyTube and i-want-sangkor; neither confirmed on a real iPhone yet):
// plain <audio> only, no Web Audio (iOS can cut an AudioContext when the screen locks); Safari's audio session
// says "playback" (music: background play, the silent switch doesn't mute); and when the page comes back and
// the system paused us, play on. P.wanted is the listener's own play/pause, so a pause they made is never undone.
function start() {
  P.wanted = true;
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch { /* not Safari */ }
  audio.play().catch(() => {});
}
function stop() {
  P.wanted = false;
  audio.pause();
}
function toggle() {
  if (!cur()) return;
  if (!P.loaded) load(false);
  audio.paused ? start() : stop();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && P.wanted && audio.paused && !audio.ended && cur()) audio.play().catch(() => {});
  checkVersion();
});

// A new deploy reaches open pages (Home Screen apps and the kitchen radio keep theirs open for days): the page
// remembers the build it started with and reloads when the Pi's differs. Never mid-song: a reloaded page may not
// start sound by itself on iOS, so while music plays it waits for a pause. The queue and position are kept in
// storage, so after the reload play carries on from the same spot.
let myVersion = "", newVersion = false;
async function checkVersion() {
  try {
    const { version } = await api("version", { have: myVersion || "new" });
    if (!myVersion) {
      myVersion = version;
      const b = $("#build");
      if (b) b.textContent = `Build ${version}.`;
    }
    else if (version && version !== myVersion) newVersion = true;
  } catch { /* the Pi is out of reach; try later */ }
  reloadIfIdle();
}
function reloadIfIdle() {
  if (!newVersion || P.wanted) return; // P.wanted: the listener wants music, even if the system paused it
  store.set("pos", audio.currentTime || P.resumeAt || 0);
  location.reload();
}
checkVersion();
setInterval(checkVersion, 5 * 60e3);
audio.addEventListener("pause", reloadIfIdle);
function jump(i) { P.i = i; load(true); }
function playNextUp(s) { P.queue.splice(P.i + 1, 0, slim(s)); saveQueue(); paintQueue(); prepareNext(); toast("Plays next"); }
function addToQueue(s) { P.queue.push(slim(s)); saveQueue(); paintQueue(); toast("Added to the queue"); }
function shuffleRest() {
  const rest = P.queue.splice(P.i + 1);
  for (let k = rest.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [rest[k], rest[j]] = [rest[j], rest[k]]; }
  P.queue.push(...rest);
  saveQueue();
  paintQueue();
  prepareNext();
  toast("Shuffled what's up next");
}

audio.addEventListener("ended", () => {
  if (P.repeat === "one") { audio.currentTime = 0; audio.play().catch(() => {}); } else next(true);
});
audio.addEventListener("error", () => {
  if (!audio.src || audio.src === SILENCE || !cur()) return;
  // a stream cut mid-song (the Pi restarted, the network blinked): pick the same song up where it stopped, once
  const s = cur(), at = audio.currentTime || 0;
  if (P.retried !== s.id) {
    P.retried = s.id;
    setTimeout(() => {
      if (cur()?.id !== s.id) return;
      P.resumeAt = at;
      audio.src = `/stream/${s.id}?again=${Date.now()}`;
      audio.play().catch(() => {});
    }, 1500);
    return;
  }
  P.errors++;
  toast(`Couldn't play "${cur().title}"`);
  if (P.errors < 3) setTimeout(() => next(true), 800);
});
audio.addEventListener("playing", () => { P.errors = 0; paintPlay(); position(); });
audio.addEventListener("pause", () => { paintPlay(); position(); store.set("pos", audio.currentTime); });
audio.addEventListener("loadedmetadata", () => {
  if (P.resumeAt) { audio.currentTime = P.resumeAt; P.resumeAt = 0; }
  position();
});
let lastSave = 0;
audio.addEventListener("timeupdate", () => {
  paintTime();
  if (Date.now() - lastSave > 5000) { lastSave = Date.now(); store.set("pos", audio.currentTime); }
});

// lock screen, notification, headset buttons
const ms = navigator.mediaSession;
function position() {
  if (!ms?.setPositionState || !isFinite(audio.duration)) return;
  try { ms.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: audio.playbackRate }); } catch { /* */ }
}
// iOS shows ±10 s on the lock screen instead of previous/next track unless the seek actions are cleared
// explicitly (leaving them unset is not enough, seen on an iPhone 2026-12-01), and it can forget the handlers
// when the source changes, so they are set again whenever a song starts. The scrubber (seekto) still seeks.
function mediaButtons() {
  if (!ms) return;
  const on = (a, f) => { try { ms.setActionHandler(a, f); } catch { /* unsupported */ } };
  on("seekbackward", null);
  on("seekforward", null);
  on("play", () => toggle());
  on("pause", () => stop());
  on("nexttrack", () => next());
  on("previoustrack", () => prev());
  on("seekto", (d) => { audio.currentTime = d.seekTime; position(); });
}
mediaButtons();
audio.addEventListener("playing", mediaButtons);

// ---------------------------------------------------------------- painting the player
function paintNow() {
  const s = cur();
  $("#mini").hidden = !s;
  if (!s) return;
  $("#mini-art").src = s.art || "";
  $("#mini-title").textContent = s.title;
  $("#mini-artist").textContent = s.artist;
  $("#p-art").src = s.art || "";
  $("#p-title").textContent = s.title;
  const a = $("#p-artist");
  a.textContent = [s.artist, s.album].filter(Boolean).join(" • ");
  a.href = s.artistId ? `#/artist/${s.artistId}` : s.albumId ? `#/album/${s.albumId}` : "#/";
  $("#p-from").textContent = P.from;
  $("#p-len").textContent = fmt(s.len);
  $("#p-like").innerHTML = icon(lib.liked(s.id) ? "heart" : "heartLine");
  $("#p-like").classList.toggle("on", lib.liked(s.id));
  $("#p-dislike").innerHTML = icon(lib.disliked(s.id) ? "thumbDown" : "thumbDownLine");
  $("#p-dislike").classList.toggle("on", lib.disliked(s.id));
  $("#p-add").innerHTML = icon(lib.onAList(s.id) ? "added" : "add");
  $("#p-add").classList.toggle("on", lib.onAList(s.id));
  document.title = `${s.title} · ${s.artist}`;
  if (ms && globalThis.MediaMetadata) {
    ms.metadata = new MediaMetadata({
      title: s.title, artist: s.artist, album: s.album || P.from,
      artwork: s.art ? [{ src: s.art, ...(/=w544-h544/.test(s.art) ? { sizes: "544x544" } : {}) }] : [],
    });
  }
  paintPlay();
  paintTime();
  paintQueue();
  document.querySelectorAll(".song.now").forEach((e) => e.classList.remove("now"));
  document.querySelectorAll(`.song[data-id="${s.id}"]`).forEach((e) => e.classList.add("now"));
}
function paintPlay() {
  const playing = !audio.paused;
  $("#mini-play").innerHTML = icon(playing ? "pause" : "play");
  $("#p-play").innerHTML = icon(playing ? "pause" : "play");
  $("#mini-play").ariaLabel = $("#p-play").ariaLabel = playing ? "Pause" : "Play";
  if (ms) ms.playbackState = playing ? "playing" : "paused";
}
let seeking = false;
function paintTime() {
  const d = isFinite(audio.duration) && audio.duration ? audio.duration : cur()?.len || 0;
  const t = audio.currentTime || P.resumeAt || 0;
  $("#mini-fill").style.width = d ? `${(t / d) * 100}%` : "0";
  if (!seeking) $("#p-seek").value = d ? Math.round((t / d) * 1000) : 0;
  $("#p-pos").textContent = fmt(t);
  if (d) $("#p-len").textContent = fmt(d);
}
function paintRepeat() {
  const b = $("#p-repeat");
  b.innerHTML = icon(P.repeat === "one" ? "repeatOne" : "repeat");
  b.classList.toggle("on", P.repeat !== "off");
  b.ariaLabel = `Repeat: ${P.repeat}`;
}
function paintQueue() {
  if ($("#player").hidden) return;
  const up = P.queue.slice(P.i + 1, P.i + 101);
  $("#p-queue").innerHTML = up.length
    ? up.map((s, k) => songRow(s, { q: P.i + 1 + k })).join("")
    : `<li class="empty">Nothing yet — a radio follows</li>`;
}

// ---------------------------------------------------------------- full player and sheets (the phone's back button closes them)
function openPlayer() {
  if (!cur()) return;
  $("#player").hidden = false;
  paintQueue();
  paintNow();
  history.pushState({ layer: "player" }, "");
}
function closeLayers() {
  $("#player").hidden = true;
  $("#sheet").hidden = true;
}
let afterSheet = null; // what a sheet's choice does, run once the sheet's history entry is gone
addEventListener("popstate", () => {
  if (!$("#sheet").hidden) {
    $("#sheet").hidden = true;
    const act = afterSheet;
    afterSheet = null;
    if (act) act();
    return;
  }
  if (!$("#player").hidden) $("#player").hidden = true;
});
const closeTop = () => history.state?.layer ? history.back() : closeLayers();

/** items: [icon, label, action, class?]; the action runs once the sheet has closed */
function openSheet(head, items) {
  $("#sheet-box").innerHTML = head + items.map(([ic, label, , cls], k) =>
    `<button class="item${cls ? " " + cls : ""}" data-k="${k}" role="menuitem">${icon(ic)}<span>${esc(label)}</span></button>`).join("");
  $("#sheet").hidden = false;
  history.pushState({ layer: "sheet" }, "");
  $("#sheet-box").onclick = (e) => {
    const b = e.target.closest("button.item");
    if (!b) return;
    afterSheet = items[+b.dataset.k][2];
    history.back(); // the sheet closes first and popstate then acts, so a "go" isn't undone by this back
  };
}
const songHead = (s, title) => `<div class="head">${img(s.art)}<div class="meta"><b>${esc(title || s.title)}</b><small>${esc(title ? s.title : s.artist)}</small></div></div>`;
/** mark every row of this song after a like/dislike */
function markRows(id) {
  document.querySelectorAll(`.song[data-id="${id}"]`).forEach((e) => e.classList.toggle("disliked", lib.disliked(id)));
}

/** from: where the song is playing or listed (the suggested playlist name); mine: the own playlist it's listed in */
function songSheet(s, from = "", mine = "") {
  const liked = lib.liked(s.id), dis = lib.disliked(s.id);
  openSheet(songHead(s), [
    [lib.onAList(s.id) ? "added" : "add", lib.onAList(s.id) ? "Add to another playlist" : "Add to playlist", () => addSheet(s, from)],
    ["playNext", "Play next", () => playNextUp(s)],
    ["queueAdd", "Add to queue", () => addToQueue(s)],
    ["radio", "Start radio", () => playRadio(s)],
    s.albumId && ["album", "Go to album", () => go(`#/album/${s.albumId}`)],
    s.artistId && ["person", "Go to artist", () => go(`#/artist/${s.artistId}`)],
    [liked ? "heart" : "heartLine", liked ? "Remove from liked songs" : "Add to liked songs", () => { lib.toggleLike(s); markRows(s.id); if (cur()) paintNow(); onDislikedPage(); }],
    [dis ? "thumbDown" : "thumbDownLine", dis ? "Remove dislike" : "Dislike", () => dislike(s), "bad"],
    mine && ["trash", "Remove from this playlist", () => { pl.remove(mine, s.id); route(); }],
  ].filter(Boolean));
}
// Thumbs down on the playing song skips it, but after 2.5 s: a second tap on 👎 (undo) or a tap on ♡ (which
// clears the dislike) in that time keeps it playing. Skipping at once left no way to take a mis-tap back.
let skipTimer = 0;
/** the Disliked songs page shows the list as it is now (a song taken back leaves it) */
const onDislikedPage = () => { if (location.hash === "#/disliked") route(); };
function dislike(s) {
  const on = lib.toggleDislike(s);
  markRows(s.id);
  if (cur()) paintNow();
  onDislikedPage();
  clearTimeout(skipTimer);
  if (on && cur()?.id === s.id) {
    toast("Disliked: skipping. Tap 👎 again or ♡ to keep it");
    skipTimer = setTimeout(() => { if (cur()?.id === s.id && lib.disliked(s.id)) next(); }, 2500);
  }
}

/** add a song to one of the own playlists, or to a new one named after where it's playing from */
function addSheet(s, from) {
  const pls = lib.playlists(), want = String(from || "").trim().slice(0, 60);
  const same = want && pls.find((p) => p.name.toLowerCase() === want.toLowerCase());
  const has = (p) => p.songs.some((x) => x.id === s.id);
  const items = [];
  if (same && !has(same)) items.push(["add", `Add to “${same.name}”`, () => pl.add(same.id, s), "hl"]);
  const suggest = freeName(want);
  items.push(["plus", "New playlist…", () => nameSheet("New playlist", suggest, (name) => pl.create(name, [s]))]);
  for (const p of pls) {
    if (p === same && !has(p)) continue;
    items.push(has(p) ? ["added", p.name, () => pl.remove(p.id, s.id), "on"] : ["add", p.name, () => pl.add(p.id, s)]);
  }
  openSheet(songHead(s, "Add to playlist"), items);
}

/** ask for a name in the sheet; done(name) runs after it closes */
function nameSheet(title, value, done) {
  $("#sheet-box").innerHTML = `<form class="name"><b>${esc(title)}</b>
    <input maxlength="60" value="${esc(value)}" enterkeyhint="done" aria-label="Name">
    <div class="acts"><span class="grow"></span><button type="button" class="pill" data-x>Cancel</button><button class="pill on">Save</button></div></form>`;
  $("#sheet").hidden = false;
  history.pushState({ layer: "sheet" }, "");
  const f = $("#sheet-box form"), inp = f.querySelector("input");
  setTimeout(() => { inp.focus(); inp.select(); }, 60);
  $("#sheet-box").onclick = (e) => { if (e.target.closest("[data-x]")) history.back(); };
  f.onsubmit = (e) => {
    e.preventDefault();
    const v = inp.value.trim();
    if (!v) return;
    afterSheet = () => done(v);
    history.back();
  };
}
function go(hash) {
  if (!$("#player").hidden) { $("#player").hidden = true; history.replaceState(null, ""); }
  location.hash = hash;
}

// ---------------------------------------------------------------- rendering lists
// every list on the page is kept here, so a tap knows which songs it belongs to
let lists = [];
function songRow(s, { l = -1, i = 0, num = 0, q = -1, noArt = false } = {}) {
  const sub = [s.artist, s.album].filter(Boolean).join(" • ");
  const now = cur()?.id === s.id ? " now" : "";
  const bad = lib.disliked(s.id) ? " disliked" : "";
  const got = off.ids.has(s.id) ? " got" : ""; // downloaded to this device
  return `<li class="song${now}${bad}${got}" data-id="${esc(s.id)}" data-l="${l}" data-i="${i}" data-q="${q}">
    <button class="tap">${num ? `<span class="num">${num}</span>` : noArt ? "" : img(s.art)}
      <span class="meta"><b>${esc(s.title)}</b><small>${esc(sub)}</small></span></button>
    <button class="icon-btn more" aria-label="More">${icon("more")}</button></li>`;
}
/** mode "list": a tap plays the list from there; "radio": the song, then its radio */
function songList(songs, { mode = "list", from = "", numbered = false } = {}) {
  const l = lists.push({ songs, mode, from }) - 1;
  return `<ul class="songs">${songs.map((s, i) => songRow(s, { l, i, num: numbered ? i + 1 : 0 })).join("")}</ul>`;
}
const cardAttrs = (c) => `data-kind="${esc(c.kind)}" data-id="${esc(c.id)}" data-title="${esc(c.title)}" data-sub="${esc(c.sub)}" data-art="${esc(c.art)}"`;
/** a card's picture: the 2×2 of its songs' albums when the Pi has one, a drawn cover for a playlist from
 * elsewhere until then (never that service's own picture), else the card's own picture */
function cover(c, cls = "") {
  if (c.arts?.length >= 4) return `<span class="mosaic ${cls}">${c.arts.slice(0, 4).map((a) => img(a)).join("")}</span>`;
  if (/^pl\./.test(c.id || "")) return `<span class="drawn ${cls} f${[...c.id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % 9}"><b>${esc(c.title)}</b></span>`;
  return img(c.art, cls);
}
function cards(items) {
  return `<div class="shelf-wrap"><button class="nudge l" aria-label="Scroll left">${icon("back")}</button><button class="nudge r" aria-label="Scroll right">${icon("back")}</button><div class="shelf">${items.map((c) => `<button class="card ${esc(c.kind)}" ${cardAttrs(c)}>
    ${cover(c)}<b>${esc(c.title)}</b><small>${esc(c.sub)}</small></button>`).join("")}</div></div>`;
}
// on a computer the rows scroll with the arrows (a mouse wheel only goes up and down)
document.addEventListener("click", (e) => {
  const b = e.target.closest(".nudge");
  if (!b) return;
  const sh = b.parentElement.querySelector(".shelf");
  sh.scrollBy({ left: (b.classList.contains("l") ? -1 : 1) * sh.clientWidth * 0.85, behavior: "smooth" });
});
const shelfHtml = (s) => `<h2 class="sec">${esc(s.title)}</h2>${cards(s.items)}`;

function onSongTap(e) {
  const li = e.target.closest(".song");
  if (!li) return false;
  const q = +li.dataset.q;
  const s = q >= 0 ? P.queue[q] : lists[+li.dataset.l]?.songs[+li.dataset.i];
  if (!s) return true;
  const L = lists[+li.dataset.l];
  if (e.target.closest(".more")) { q >= 0 ? songSheet(s, P.from) : songSheet(s, L?.from, L?.mine); return true; }
  if (q >= 0) return jump(q), true;
  L.mode === "radio" ? playRadio(s) : playList(L.songs, +li.dataset.i, L.from);
  return true;
}
function onCardTap(e) {
  const c = e.target.closest("[data-kind]");
  if (!c) return false;
  const { kind, id, title, sub, art } = c.dataset;
  if (kind === "video") playRadio({ id, title, artist: sub.split(" • ")[0], art });
  else if (kind === "artist") go(`#/artist/${id}`);
  else if (kind === "genre") go(`#/genre/${id}`);
  else if (kind === "liked") go("#/liked");
  else if (kind === "disliked") go("#/disliked");
  else if (kind === "mine") go(`#/mine/${id}`);
  else go(`#/album/${id}`);
  return true;
}
const onTap = (e) => onSongTap(e) || onCardTap(e);

/** a colour for a header, the same every time for the same id */
const TINTS = ["#5a3a6e", "#2f4f6e", "#6e3a3a", "#3a5e46", "#6e5a2f", "#2f5e5e", "#4a3a6e", "#5e2f4a"];
const tint = (id) => TINTS[[...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length];

// ---------------------------------------------------------------- pages
const view = $("#view");
const spinner = () => (view.innerHTML = `<div class="spinner"></div>`);
const scrolls = new Map();
const famIndex = Object.fromEntries(FAMILIES.map((f, i) => [f.id, i]));
const genreCount = (f) => f.genres.length > 1 ? `${f.genres.length} genres` : "";
const greeting = () => { const h = new Date().getHours(); return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

const pages = {
  async home(seq) {
    const places = lib.places().slice(0, 5), likes = lib.likes();
    const quick = [...(likes.length ? [{ kind: "liked", id: "liked", title: "Liked songs" }] : []), ...places].slice(0, 6);
    const top = `<p class="greet">${greeting()}</p>
      ${quick.length ? `<div class="quick">${quick.map((c) => `<button ${cardAttrs(c)}>${c.kind === "liked" ? `<span class="liked-art">${icon("heart")}</span>` : cover(c)}<span>${esc(c.title)}</span></button>`).join("")}</div>` : ""}`;
    view.innerHTML = top + `<div class="spinner"></div>`;
    view.onclick = onTap;
    const h = await api("home").catch(() => ({ shelves: [] }));
    if (seq !== routeSeq) return;
    lists = [];
    const recent = store.get("recent", []);
    view.innerHTML = top
      + (recent.length ? `<h2 class="sec">Played lately</h2>${cards(recent.slice(0, 12).map((s) => ({ kind: "video", id: s.id, title: s.title, sub: s.artist, art: s.art })))}` : "")
      + h.shelves.map(shelfHtml).join("")
      + (h.shelves.length ? "" : `<p class="empty">Couldn't reach the music right now.</p>`);
  },

  browse() {
    lists = [];
    const searches = store.get("searches", []);
    view.innerHTML = `
      ${searches.length ? `<h2 class="sec">Recent searches</h2><div class="chips">${searches.map((q) => `<a class="chip" href="#/search/${encodeURIComponent(q)}">${esc(q)}</a>`).join("")}</div>` : ""}
      <h2 class="sec">Browse all</h2>
      <div class="tiles">${FAMILIES.map((f, i) => `<button class="tile f${i}${f.id === "sing" ? " wide" : ""}" data-kind="genre" data-id="${f.genres[0][0]}">${esc(f.name)}<small>${f.id === "sing" ? "Sing-along playlists" : genreCount(f)}</small></button>`).join("")}</div>
      <div class="gsets">${FAMILIES.flatMap((f, i) => f.genres.length > 1 ? f.genres.map(([id, label]) => `<button class="chip fam f${i}" data-kind="genre" data-id="${id}">${esc(label)}</button>`) : []).join("")}</div>`;
    view.onclick = onTap;
  },

  async search(q, seq) {
    $("#q").value = q;
    lib.searched(q);
    spinner();
    const r = await api("search", { q });
    if (seq !== routeSeq) return;
    lists = [];
    const artists = r.artists.slice(0, 8), albums = r.albums.slice(0, 12), genres = r.genres || [];
    view.innerHTML = `
      ${r.corrected ? `<p class="note">Showing what matches “${esc(r.corrected)}”</p>` : ""}
      ${genres.length ? `<div class="chips" style="margin-top:12px">${genres.map((g) => `<button class="chip fam f${GENRES[g.id]?.fi ?? 0}" data-kind="genre" data-id="${esc(g.id)}">${esc(g.title)}</button>`).join("")}</div>` : ""}
      ${r.songs.length ? `<h2 class="sec">Songs</h2>${songList(r.songs.slice(0, 10), { mode: "radio" })}` : ""}
      ${r.playlists.length ? `<h2 class="sec">Playlists</h2>${cards(r.playlists.slice(0, 16))}` : ""}
      ${artists.length ? `<h2 class="sec">Artists</h2>${cards(artists)}` : ""}
      ${albums.length ? `<h2 class="sec">Albums</h2>${cards(albums)}` : ""}
      ${r.songs.length > 10 ? `<h2 class="sec">More songs</h2>${songList(r.songs.slice(10), { mode: "radio" })}` : ""}
      ${!r.songs.length && !artists.length && !albums.length && !r.playlists.length && !genres.length ? `<p class="empty">Nothing found for “${esc(q)}”.</p>` : ""}`;
    view.onclick = onTap;
  },

  async genre(id, seq) {
    const g = GENRES[id];
    if (!g) throw new Error("no such genre");
    const f = FAMILIES[famIndex[g.family]];
    const head = `<div class="genre-head f${g.fi}"><h1>${esc(f.genres.length > 1 ? g.label : f.name)}</h1>
      ${f.genres.length > 1 ? `<div class="chips">${f.genres.map(([gid, label]) => `<button class="chip fam f${g.fi}${gid === id ? " on" : ""}" data-kind="genre" data-id="${gid}">${esc(label)}</button>`).join("")}</div>` : ""}</div>`;
    view.innerHTML = head + `<div class="spinner"></div>`;
    view.onclick = onTap;
    const r = await api("genre", { id });
    if (seq !== routeSeq) return;
    lists = [];
    lib.visit({ kind: "genre", id, title: g.label, sub: f.name, art: "" });
    view.innerHTML = head
      + (r.songs.length ? `<h2 class="sec">Songs</h2>${songList(r.songs.slice(0, 10), { mode: "radio" })}` : "")
      + r.shelves.map(shelfHtml).join("")
      + (!r.songs.length && !r.shelves.length ? `<p class="empty">Nothing here right now.</p>` : "");
  },

  async album(id, seq) {
    spinner();
    // out of reach (offline, the Pi down): a downloaded list is still there
    let a = await api("album", { id }).catch((e) => { const o = off.get(id); if (o) return { ...o, offline: true }; throw e; });
    if (seq !== routeSeq) return;
    lists = [];
    const card = { kind: a.kind || "album", id, title: a.title, sub: a.artist || a.sub || "", art: a.art, ...(a.arts ? { arts: a.arts } : {}) };
    const meta = () => ({ kind: card.kind, title: a.title, artist: a.artist || "", artistId: a.artistId || "", sub: a.sub || "", art: a.art || "", ...(a.arts ? { arts: a.arts } : {}) });
    dlPaint = () => off.paint(id);
    if (!a.pending && !a.offline) off.follow(id, a.songs, meta());
    lib.visit(card);
    const L = lists.push({ songs: a.songs, mode: "list", from: a.title }) - 1;
    const tracks = () => {
      const total = a.songs.reduce((n, s) => n + (s.len || 0), 0);
      return `${a.pending ? `<div class="progress"><div style="width:${Math.round((a.checked / a.total) * 100)}%"></div></div>
          <p class="finding">Finding the songs… ${a.songs.length} of ${a.total}</p>` : ""}
        <ul class="songs">${a.songs.map((s, i) => songRow(s, { l: L, i, num: a.kind === "album" ? i + 1 : 0 })).join("")}</ul>
        ${!a.pending && !a.songs.length ? `<p class="empty">No songs here.</p>` : ""}
        ${!a.pending && a.left ? `<p class="note">${a.left === 1 ? "1 song isn't" : `${a.left} songs aren't`} on YouTube Music as the same recording, so ${a.left === 1 ? "it's" : "they're"} left out.</p>` : ""}
        ${!a.pending && total ? `<p class="note">${a.songs.length} songs, ${fmt(total)}</p>` : ""}`;
    };
    const paintActs = () => {
      $("#save").innerHTML = icon(lib.isSaved(id) ? "added" : "add");
      $("#save").classList.toggle("on", lib.isSaved(id));
    };
    view.innerHTML = `
      <div class="head-bg" style="--tint:${tint(id)}">${cover({ ...a, id }, "cover")}
        <h1>${esc(a.title)}</h1>
        <p class="sub">${a.artistId ? `<a href="#/artist/${esc(a.artistId)}">${esc(a.artist)}</a>` : esc(a.artist || a.sub)}</p>
        ${a.info || (a.kind === "album" && a.sub) ? `<p class="info">${esc(a.info || a.sub)}</p>` : ""}</div>
      <div class="acts"><button id="save" class="icon-btn" aria-label="Save to library"></button>${off.button(id)}
        <button class="icon-btn" data-act="shuffle" aria-label="Shuffle">${icon("shuffle")}</button><span class="grow"></span>
        <button class="play-big" data-act="play" aria-label="Play">${icon("play")}</button></div>
      ${a.offline ? `<p class="note">Offline: the downloaded songs.</p>` : ""}
      <div id="tracks">${tracks()}</div>`;
    paintActs();
    off.paint(id);
    view.onclick = (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "dl") { off.tap(id, meta(), a.songs); if (!lib.isSaved(id)) { lib.toggleSave(card); paintActs(); } }
      else if (act === "play") a.songs.length && playList(a.songs, 0, a.title);
      else if (act === "shuffle") a.songs.length && playList([...a.songs].sort(() => Math.random() - 0.5), 0, a.title);
      else if (e.target.closest("#save")) { lib.toggleSave(card); paintActs(); }
      else if (e.target.closest(".info")) e.target.closest(".info").classList.toggle("open");
      else onTap(e);
    };
    // a list from elsewhere is checked song by song on the Pi; show them as they're found
    (async () => {
      while (a.pending) {
        await new Promise((r) => setTimeout(r, 1200));
        if (seq !== routeSeq) return;
        const b = await api("album", { id }).catch(() => null);
        if (!b || seq !== routeSeq) continue;
        a = b;
        lists[L].songs = a.songs;
        $("#tracks").innerHTML = tracks();
        if (!a.pending) off.follow(id, a.songs, meta());
      }
    })();
  },

  async artist(id, seq) {
    spinner();
    const a = await api("artist", { id });
    if (seq !== routeSeq) return;
    lists = [];
    lib.visit({ kind: "artist", id, title: a.name, sub: "Artist", art: a.art });
    view.innerHTML = `
      <div class="artist-hero">${img(a.art)}<h1>${esc(a.name)}</h1></div>
      <p class="sub">${esc(a.audience)}</p>
      <div class="acts">
        ${a.shuffleId ? `<button class="icon-btn" data-act="shuffle" aria-label="Shuffle">${icon("shuffle")}</button>` : ""}<span class="grow"></span>
        <button class="play-big" data-act="radio" aria-label="Play radio">${icon("play")}</button></div>
      ${a.songs.length ? `<h2 class="sec">Popular ${a.allSongsId ? `<a href="#/album/${esc(a.allSongsId)}">All songs</a>` : ""}</h2>
        <div id="popular"></div>` : ""}
      ${a.shelves.map(shelfHtml).join("")}
      ${a.about ? `<h2 class="sec">About</h2><p class="about">${esc(a.about)}</p>` : ""}`;
    // Popular: 5, then 20, 50, all from the artist's "All songs" list (sorted by popularity, one version per title)
    let popular = a.songs, shown = 5, all = !a.allSongsId;
    const STEPS = [5, 20, 50];
    const paintPopular = () => {
      const box = $("#popular");
      if (!box) return;
      const more = !all || shown < popular.length;
      box.innerHTML = songList(popular.slice(0, shown), { from: `${a.name}: popular`, numbered: true })
        + (more ? `<button class="more-btn" data-act="more">Show more</button>` : shown > 5 ? `<button class="more-btn" data-act="less">Show less</button>` : "");
    };
    paintPopular();
    const showMore = async (btn) => {
      if (!all) {
        btn.textContent = "Loading…";
        // one version of each song, studio before live: the server decides (match.js oneEach)
        const r = await api("popular", { id: a.allSongsId }).catch(() => []);
        if (seq !== routeSeq) return;
        if (r.length) popular = r;
        all = true;
      }
      shown = STEPS.find((n) => n > shown) || popular.length;
      paintPopular();
    };
    view.onclick = (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "more") showMore(e.target.closest("button"));
      else if (act === "less") { shown = 5; paintPopular(); $("#popular").scrollIntoView({ block: "start", behavior: "smooth" }); }
      else if (act === "radio") playArtistRadio(a.name, a.radioId);
      else if (act === "shuffle") playStation(a.shuffleId, `${a.name}: shuffle`);
      else if (e.target.closest(".about")) e.target.closest(".about").classList.toggle("open");
      else onTap(e);
    };
  },

  liked() {
    const likes = lib.likes();
    lists = [];
    view.innerHTML = `
      <div class="head-bg" style="--tint:#3b2a8a"><div class="cover liked-art">${icon("heart")}</div><h1>Liked songs</h1><p class="sub">${likes.length} songs</p></div>
      <div class="acts">${off.button("liked")}<button class="icon-btn" data-act="shuffle" aria-label="Shuffle">${icon("shuffle")}</button><span class="grow"></span>
        <button class="play-big" data-act="play" aria-label="Play">${icon("play")}</button></div>
      ${likes.length ? songList(likes, { from: "Liked songs" }) : `<p class="empty">Songs you like (♡) land here.</p>`}`;
    dlPaint = () => off.paint("liked");
    off.paint("liked");
    off.follow("liked", likes);
    view.onclick = (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "dl") off.tap("liked", { kind: "liked", title: "Liked songs" }, likes);
      else if (act === "play") likes.length && playList(likes, 0, "Liked songs");
      else if (act === "shuffle") likes.length && playList([...likes].sort(() => Math.random() - 0.5), 0, "Liked songs");
      else onTap(e);
    };
  },

  /** the songs given 👎, newest first: they never play from a queue or radio; ⋯ on one takes the dislike back */
  disliked() {
    const dis = lib.dislikes();
    lists = [];
    view.innerHTML = `
      <div class="head-bg" style="--tint:#5a2a2a"><div class="cover liked-art">${icon("thumbDown")}</div><h1>Disliked songs</h1><p class="sub">${dis.length} songs</p></div>
      ${dis.length ? `<p class="note">Never played from a queue or a radio. ⋯ on a song, or ♡, takes it back.</p>${songList(dis, { from: "Disliked songs" })}`
        : `<p class="empty">Songs you give 👎 land here.</p>`}`;
    view.onclick = onTap;
  },

  mine(id) {
    const p = pl.get(id);
    if (!p) throw new Error("this playlist is gone");
    lists = [];
    lib.visit({ kind: "mine", id, title: p.name, sub: "Your playlist", art: p.songs[0]?.art || "" });
    const L = lists.push({ songs: p.songs, mode: "list", from: p.name, mine: id }) - 1;
    const total = p.songs.reduce((n, s) => n + (s.len || 0), 0);
    view.innerHTML = `
      <div class="head-bg" style="--tint:${tint(id)}">${p.songs[0]?.art ? img(p.songs[0].art, "cover") : `<div class="cover liked-art">${icon("list")}</div>`}
        <h1>${esc(p.name)}</h1><p class="sub">Your playlist • ${p.songs.length} songs${total ? ` • ${fmt(total)}` : ""}</p></div>
      <div class="acts"><button class="icon-btn" data-act="more" aria-label="Playlist options">${icon("more")}</button>${off.button(`mine:${id}`)}
        <button class="icon-btn" data-act="shuffle" aria-label="Shuffle">${icon("shuffle")}</button><span class="grow"></span>
        <button class="play-big" data-act="play" aria-label="Play">${icon("play")}</button></div>
      ${p.songs.length ? `<ul class="songs">${p.songs.map((s, i) => songRow(s, { l: L, i })).join("")}</ul>` : `<p class="empty">Add songs with ⊕ in the player or ⋯ on any song.</p>`}`;
    dlPaint = () => off.paint(`mine:${id}`);
    off.paint(`mine:${id}`);
    off.follow(`mine:${id}`, p.songs, { title: p.name });
    view.onclick = (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "dl") off.tap(`mine:${id}`, { kind: "mine", title: p.name }, p.songs);
      else if (act === "play") p.songs.length && playList(p.songs, 0, p.name);
      else if (act === "shuffle") p.songs.length && playList([...p.songs].sort(() => Math.random() - 0.5), 0, p.name);
      else if (act === "more") {
        openSheet(`<div class="head"><div class="meta"><b>${esc(p.name)}</b><small>${p.songs.length} songs</small></div></div>`, [
          ["edit", "Rename", () => nameSheet("Rename playlist", p.name, (name) => { pl.rename(id, name); route(); })],
          ["trash", "Delete playlist", () => openSheet(`<div class="head"><div class="meta"><b>Delete “${esc(p.name)}”?</b><small>Its ${p.songs.length} songs stay where they came from.</small></div></div>`,
            [["trash", "Delete", () => { pl.del(id); go("#/library"); }, "bad"]])],
        ]);
      } else onTap(e);
    };
  },

  library() {
    const saved = lib.saved(), likes = lib.likes(), places = lib.places().filter((p) => p.kind === "artist").slice(0, 10);
    lists = [];
    const dl = (c) => off.has(c.kind === "mine" ? `mine:${c.id}` : c.id) ? `<span class="dl-mark">${icon("download")}</span>` : "";
  const dis = lib.dislikes().length;
  const row = (c) => `<button class="row ${esc(c.kind)}" ${cardAttrs(c)}>${c.kind === "liked" ? `<span class="liked-art">${icon("heart")}</span>` : c.kind === "disliked" ? `<span class="liked-art dis">${icon("thumbDown")}</span>` : cover(c)}
      <span><b>${esc(c.title)}</b><small>${dl(c)}${esc(c.kind === "liked" ? `${likes.length} songs` : c.kind === "disliked" ? `${dis} songs` : [c.kind === "album" ? "Album" : c.kind === "artist" ? "Artist" : c.kind === "mine" ? "Your playlist" : "Playlist", c.sub].filter(Boolean).join(" • "))}</small></span></button>`;
    const mine = lib.playlists().map((p) => ({ kind: "mine", id: p.id, title: p.name, sub: `${p.songs.length} songs`, art: p.songs[0]?.art || "" }));
    view.innerHTML = `<h1 class="page">Your library</h1>
      <div class="rows">${row({ kind: "liked", id: "liked", title: "Liked songs" })}${mine.map(row).join("")}
        <button class="row" data-act="new"><span class="liked-art new">${icon("plus")}</span><span><b>New playlist</b></span></button>
        ${saved.map(row).join("")}
        ${dis ? row({ kind: "disliked", id: "disliked", title: "Disliked songs" }) : ""}</div>
      ${!saved.length ? `<p class="note">Save a playlist or album with ⊕ and it stays here.</p>` : ""}
      ${places.length ? `<h2 class="sec">Artists you've visited</h2><div class="rows">${places.map(row).join("")}</div>` : ""}
      <p class="note" id="usage"></p>
      <p class="note">TommyTube is free software (AGPL-3.0): <a href="https://github.com/aweussom/tommytube" target="_blank" rel="noopener">source code</a>.
      <span id="build">${myVersion ? `Build ${esc(myVersion)}.` : ""}</span></p>
      <p class="note" id="me"></p>`;
    api("me").then((m) => {
      const e = $("#me");
      if (e && m.email) e.innerHTML = `Signed in as ${esc(m.email)}. <a href="/oauth2/sign_out?rd=%2F">Sign out</a>`;
    }).catch(() => {});
    const n = Object.keys(off.lists()).length;
    if (n && navigator.storage?.estimate) off.ready.then(() => navigator.storage.estimate()).then(({ usage, quota }) => {
      const u = $("#usage");
      if (u) u.textContent = `Downloaded: ${n} list${n > 1 ? "s" : ""}, ${off.ids.size} songs, ${Math.round(usage / 1e6)} MB used of ${Math.round(quota / 1e9)} GB this app may use.`;
    }).catch(() => {});
    view.onclick = (e) => {
      if (e.target.closest('[data-act="new"]')) nameSheet("New playlist", freeName(""), (name) => go(`#/mine/${pl.create(name).id}`));
      else onTap(e);
    };
  },
};

let routeSeq = 0, tab = "home";
async function route() {
  const seq = ++routeSeq;
  dlPaint = null;
  const h = location.hash.replace(/^#\/?/, "");
  const [page, ...rest] = h.split("/");
  const arg = decodeURIComponent(rest.join("/"));
  if (["", "browse", "library", "search"].includes(page)) tab = page === "" ? "home" : page === "search" ? "browse" : page;
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
  const searching = page === "browse" || page === "search";
  const top = $("#top");
  top.hidden = page === "" || page === "library";
  top.classList.toggle("float", !searching);
  $("#search").hidden = !searching;
  $("#back").hidden = page === "browse";
  $("#suggest").hidden = true;
  if (page !== "search") $("#q").value = "";
  try {
    if (page === "search" && arg) await pages.search(arg, seq);
    else if (page === "browse") pages.browse();
    else if (page === "library") pages.library();
    else if (page === "liked") pages.liked();
    else if (page === "disliked") pages.disliked();
    else if (page === "mine" && arg) pages.mine(arg);
    else if (page === "genre" && arg) await pages.genre(arg, seq);
    else if (page === "album" && arg) await pages.album(arg, seq);
    else if (page === "artist" && arg) await pages.artist(arg, seq);
    else await pages.home(seq);
    if (seq !== routeSeq) return;
    if (cur()) paintNow();
    scrollTo(0, scrolls.get(location.hash) || 0);
  } catch (e) {
    if (seq !== routeSeq) return;
    view.innerHTML = `<p class="empty">Couldn't load this: ${esc(e.message)}</p><div class="acts" style="justify-content:center"><button class="chip" onclick="location.reload()">Try again</button></div>`;
  }
}
addEventListener("hashchange", route);
addEventListener("scroll", () => scrolls.set(location.hash, scrollY), { passive: true });

// ---------------------------------------------------------------- search box with suggestions
const q = $("#q"), sug = $("#suggest");
let sugTimer, sugSeq = 0;
$("#search").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = q.value.trim();
  if (!v) return;
  sug.hidden = true;
  q.blur();
  location.hash = `#/search/${encodeURIComponent(v)}`;
});
q.addEventListener("input", () => {
  clearTimeout(sugTimer);
  const v = q.value.trim();
  if (!v) { sug.hidden = true; showRecent(); return; }
  sugTimer = setTimeout(async () => {
    const seq = ++sugSeq;
    const r = await api("suggest", { q: q.value }).catch(() => ({ things: [], words: [] }));
    if (seq !== sugSeq || q.value.trim() !== v) return;
    sugThings = r.things || [];
    const kindName = { genre: "Genre", artist: "Artist", playlist: "Playlist", album: "Album", song: "Song" };
    const thumb = (c) => c.kind === "genre" ? `<span class="drawn f${GENRES[c.id]?.fi ?? 0}"></span>`
      : c.kind === "artist" && !c.art ? `<span class="liked-art person">${icon("person")}</span>` : cover(c);
    sug.innerHTML = sugThings.map((c, i) => `<li role="option" class="thing ${esc(c.kind)}" data-i="${i}">${thumb(c)}
        <span class="meta"><b>${esc(c.title)}</b><small>${esc(c.kind === "song" ? `Song • ${c.artist}` : c.kind === "artist" ? c.sub : `${kindName[c.kind]}${c.sub ? ` • ${c.sub}` : ""}`)}</small></span></li>`).join("")
      + (r.words || []).slice(0, Math.max(3, 8 - sugThings.length)).map((s) => `<li role="option" class="word">${icon("search")}<span>${esc(s)}</span></li>`).join("");
    sug.hidden = !sug.children.length || document.activeElement !== q;
  }, 160);
});
let sugThings = [];
sug.addEventListener("pointerdown", (e) => {
  const li = e.target.closest("li");
  if (!li) return;
  e.preventDefault();
  sug.hidden = true;
  if (li.classList.contains("thing")) {
    // a thing goes straight to itself; the query is remembered like a search
    const c = sugThings[+li.dataset.i];
    if (!c) return;
    lib.searched(q.value.trim());
    q.blur();
    if (c.kind === "song") playRadio(c);
    else if (c.kind === "artist") go(`#/artist/${c.id}`);
    else if (c.kind === "genre") go(`#/genre/${c.id}`);
    else go(`#/album/${c.id}`);
    return;
  }
  q.value = li.textContent.trim();
  $("#search").requestSubmit();
});
q.addEventListener("blur", () => setTimeout(() => (sug.hidden = true), 150));
// an empty box shows the recent searches, a tap searches again (the browser's own list is off: a tap there only
// filled the box, index.html autocomplete="off")
function showRecent() {
  if (q.value.trim()) return;
  const recent = store.get("searches", []).slice(0, 8);
  if (!recent.length) return;
  sugThings = [];
  sug.innerHTML = recent.map((s) => `<li role="option" class="word recent">${icon("search")}<span>${esc(s)}</span></li>`).join("");
  sug.hidden = false;
}
q.addEventListener("focus", showRecent);

// ---------------------------------------------------------------- wiring
$("#back").innerHTML = icon("back");
for (const [t, ic, label] of [["home", "home", "Home"], ["browse", "search", "Search"], ["library", "library", "Your library"]]) {
  document.querySelector(`#nav [data-tab="${t}"]`).innerHTML = `${icon(ic)}<span>${label}</span>`;
}
$("#back").onclick = () => (history.length > 1 ? history.back() : (location.hash = ""));
$("#mini-next").innerHTML = icon("next");
$("#mini-play").onclick = toggle;
$("#mini-next").onclick = () => next();
$("#mini-open").onclick = openPlayer;
$("#p-close").innerHTML = icon("down");
$("#p-close").onclick = closeTop;
$("#p-more").innerHTML = icon("more");
$("#p-more").onclick = () => cur() && songSheet(cur(), P.from);
$("#p-add").onclick = () => cur() && addSheet(cur(), P.from);
$("#p-dislike").onclick = () => cur() && dislike(cur());
$("#p-prev").innerHTML = icon("prev");
$("#p-next").innerHTML = icon("next");
$("#p-shuffle").innerHTML = icon("shuffle");
$("#p-play").onclick = toggle;
$("#p-prev").onclick = prev;
$("#p-next").onclick = () => next();
$("#p-shuffle").onclick = shuffleRest;
$("#p-repeat").onclick = () => {
  P.repeat = { off: "all", all: "one", one: "off" }[P.repeat];
  store.set("repeat", P.repeat);
  paintRepeat();
  toast({ off: "Repeat off", all: "Repeating the queue", one: "Repeating this song" }[P.repeat]);
};
$("#p-like").onclick = () => { if (cur()) { lib.toggleLike(cur()); paintNow(); onDislikedPage(); } };
$("#p-artist").onclick = (e) => { e.preventDefault(); go(e.currentTarget.getAttribute("href")); };
$("#p-queue").onclick = onSongTap;
const seek = $("#p-seek");
seek.addEventListener("input", () => {
  seeking = true;
  const d = audio.duration || cur()?.len || 0;
  $("#p-pos").textContent = fmt((seek.value / 1000) * d);
});
seek.addEventListener("change", () => {
  seeking = false;
  const d = audio.duration || cur()?.len || 0;
  if (!P.loaded) { P.resumeAt = (seek.value / 1000) * d; load(false); } else audio.currentTime = (seek.value / 1000) * d;
  position();
});
$("#sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") closeTop(); });
document.addEventListener("keydown", (e) => {
  if (e.target === q) return;
  if (e.key === " ") { e.preventDefault(); toggle(); }
});

paintRepeat();
if (cur()) paintNow();
route();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
// downloads: what's in the cache, then the own lists (likes, own playlists) followed if they changed meanwhile
off.ready.then(() => {
  if (!navigator.onLine) return;
  off.follow("liked", lib.likes());
  for (const p of lib.playlists()) off.follow(`mine:${p.id}`, p.songs, { title: p.name });
  for (const id of Object.keys(off.lists())) if (off.count(id) < off.get(id).songs.length) off.fill(id); // unfinished
  for (const e of Object.values(off.lists())) off.queue = off.queue.then(() => off.pictures(e)).catch(() => {}); // lists from before pictures were kept
});
off.ready.then(() => off.changed()); // a page painted before the cache was read: its button and rows
addEventListener("online", () => { for (const id of Object.keys(off.lists())) if (off.count(id) < off.get(id).songs.length) off.fill(id); });
