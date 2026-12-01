// The seed: songs the Pi has verified on YouTube Music (match.js), shipped with the repo so a new installation
// doesn't have to make the same searches from its own home address. Only verified hits, keyed like
// the database's "found" (match.key: artist|title|length/5), no misses and no Apple playlists.
//
//   seed/found.json.gz   { v: 1, at, songs: { key: [id, title, artist, artistId, album, albumId, len, art] } }
//
// Made on the server from its state/husmusikk.db (in Docker: docker compose exec husmusikk deno run ... the same):
//   deno run --allow-read=. --allow-write=./seed,./state seed.js
// read at start by explore.js loadSeed(). gzip is the platform's CompressionStream.

export const SEED = new URL("./seed/found.json.gz", import.meta.url);

export const pack = (s) => [s.id, s.title, s.artist || "", s.artistId || "", s.album || "", s.albumId || "", s.len || 0, s.art || ""];
export const unpack = (a) => ({ id: a[0], title: a[1], artist: a[2], artistId: a[3], album: a[4], albumId: a[5], len: a[6], art: a[7], video: false });

/** the seed's songs as found.json entries { key: { s, at } }, or {} when there's none */
export async function read(url = SEED) {
  let f;
  try { f = await Deno.open(url); } catch (e) { if (e instanceof Deno.errors.NotFound) return {}; throw e; }
  const d = JSON.parse(await new Response(f.readable.pipeThrough(new DecompressionStream("gzip"))).text());
  return Object.fromEntries(Object.entries(d.songs || {}).map(([k, a]) => [k, { s: unpack(a), at: d.at }]));
}

if (import.meta.main) {
  // the song lookups in state/husmusikk.db (db.js)
  const db = await import("./db.js");
  db.open("./state");
  const found = Object.fromEntries(db.all("found"));
  db.close();
  const songs = Object.fromEntries(Object.entries(found).filter(([, v]) => v.s && !v.s.video).map(([k, v]) => [k, pack(v.s)]));
  const json = JSON.stringify({ v: 1, at: Date.now(), songs });
  await Deno.mkdir("./seed", { recursive: true });
  const gz = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  await Deno.writeFile("./seed/found.json.gz", new Uint8Array(gz));
  console.log(`seed: ${Object.keys(songs).length} verified songs, ${(json.length / 1e6).toFixed(1)} MB → ${(gz.byteLength / 1e6).toFixed(2)} MB gzipped`);
}
