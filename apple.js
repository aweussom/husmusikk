// Apple Music's public web pages (music.apple.com) read as plain data: playlists to show, and the songs in them.
// Apple's songs are never played from here: each is looked up on YouTube Music (match.js) and only a verified
// match is shown. Pure functions, no network: tested against test/fixtures.
//
// A page's data is the JSON in <script id="serialized-server-data">.

/** the JSON a music.apple.com page carries, or null */
export function pageData(html) {
  const m = /<script[^>]*id="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/.exec(html || "");
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

/** an Apple artwork object as a square picture URL of `size` px */
export function pic(a, size = 400) {
  const d = a?.dictionary || a;
  const u = d?.url || "";
  if (!u) return "";
  return u.replace("{w}", size).replace("{h}", size).replace("{c}", a?.cropStyle || "bb").replace("{f}", "jpg");
}

const title = (o) => o?.title || o?.titleLinks?.[0]?.title || "";
const sub = (o) => (o?.subtitleLinks || []).map((s) => s.title).filter(Boolean).join(", ") || o?.subtitle || "";
const isPlaylist = (o) => o?.contentDescriptor?.kind === "playlist" && /^pl\./.test(o.contentDescriptor.identifiers?.storeAdamID || "");

/** a playlist tile as a card the page knows: { id: "pl.…", kind: "playlist", title, sub, art } */
export function card(o) {
  if (!isPlaylist(o)) return null;
  return { id: o.contentDescriptor.identifiers.storeAdamID, kind: "playlist", title: title(o), sub: sub(o), art: pic(o.artwork, 300) };
}

/** a browse, room or curator page: its shelves of playlists (shelves without playlists left out) */
export function shelves(d) {
  const out = [];
  const walk = (o) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o.items) && o.header?.item) {
      const t = o.header.item.titleLink?.title || o.header.item.title || "";
      const items = o.items.map(card).filter(Boolean);
      if (t && items.length) out.push({ title: t, items });
      return;
    }
    for (const v of Object.values(o)) walk(v);
  };
  walk(d);
  return out;
}

/** a playlist page: { id, title, sub, info, art, tracks: [{ aid, title, artist, album, len }] } */
export function playlist(d, id) {
  const tracks = [], seen = new Set();
  let head = null;
  const walk = (o) => {
    if (!o || typeof o !== "object") return;
    if (!head && o.modalPresentationDescriptor && o.artwork) head = o;
    const cd = o.contentDescriptor;
    if (cd?.kind === "song" && o.title && o.duration) {
      const aid = cd.identifiers?.storeAdamID || "";
      if (!seen.has(aid)) {
        seen.add(aid);
        tracks.push({ aid, title: o.title, artist: sub(o), album: o.tertiaryLinks?.[0]?.title || "", len: Math.round(o.duration / 1000) });
      }
      return;
    }
    for (const v of Object.values(o)) walk(v);
  };
  walk(d);
  const m = head?.modalPresentationDescriptor || {};
  return {
    id, title: m.headerTitle || title(head) || "", sub: m.headerSubtitle || sub(head),
    info: (m.paragraphText || "").replace(/<[^>]+>/g, ""), art: pic(head?.artwork, 544), tracks,
  };
}
