// Two jobs:
// 1. Keeps the page itself (not answers) for when the Pi is out of reach. Network first: a new deploy shows on the
//    next open.
// 2. Downloaded songs (app.js `off`): /stream/<id> answered from Cache Storage "tt-songs", byte ranges included
//    (Safari asks for audio in ranges, and seeking needs them). A song not downloaded goes to the network as before;
//    the service worker only steps in for downloaded ones, or for any song when offline.
const SHELL = "tt-shell-v1";
const SONGS = "tt-songs";
const ART = "tt-art"; // the pictures of downloaded lists (Apple's and Google's servers), kept by app.js off.pictures
const FILES = ["/", "/app.js", "/app.css", "/manifest.webmanifest", "/icon.svg", "/icon-192.png", "/genres.js"];

let songs = new Set(); // "/stream/<id>" downloaded; the page says "songs" when it changed
const loadSongs = () => caches.open(SONGS).then((c) => c.keys())
  .then((ks) => { songs = new Set(ks.map((r) => new URL(r.url).pathname)); }).catch(() => {});
loadSongs();

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  // old page caches go; the songs stay
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== SHELL && k !== SONGS && k !== ART).map((k) => caches.delete(k))))
    .then(loadSongs).then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => {
  if (e.data === "songs") e.waitUntil(loadSongs());
});

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (u.origin !== location.origin) {
    // a picture from elsewhere: the kept copy if a downloaded list has it, else as usual
    if (e.request.destination === "image") {
      e.respondWith(caches.open(ART).then((c) => c.match(e.request.url)).then((hit) => hit || fetch(e.request)));
    }
    return;
  }
  if (u.pathname.startsWith("/api/") || u.pathname.startsWith("/oauth2/")) return; // sign-in pages are never "the page"
  if (u.pathname.startsWith("/stream/")) {
    if (songs.has(u.pathname) || !navigator.onLine) e.respondWith(fromSongs(e.request, u.pathname));
    return;
  }
  const key = e.request.mode === "navigate" ? "/" : e.request;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok && !r.redirected) { const copy = r.clone(); caches.open(SHELL).then((c) => c.put(key, copy)); }
    return r;
  }).catch(() => caches.match(key).then((hit) => hit || Response.error())));
});

/** a downloaded song, whole or the byte range asked for; the network if it isn't here after all */
async function fromSongs(req, path) {
  const hit = await (await caches.open(SONGS)).match(path);
  if (!hit) return fetch(req);
  const blob = await hit.blob(), size = blob.size;
  const type = hit.headers.get("Content-Type") || "audio/mp4";
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  if (!m || (m[1] === "" && m[2] === "")) {
    return new Response(blob, { status: 200, headers: { "Content-Type": type, "Content-Length": String(size), "Accept-Ranges": "bytes" } });
  }
  let start, end;
  if (m[1] === "") { start = Math.max(0, size - Number(m[2])); end = size - 1; } // the last n bytes
  else { start = Number(m[1]); end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: { "Content-Type": type, "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes" },
  });
}
