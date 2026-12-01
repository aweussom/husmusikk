// Parsers against real (trimmed) WEB_REMIX answers saved 2026-12-01 from Norway, hl=en.
// Runs under both `deno test` and `node --test` (node:test is supported by Deno).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as m from "../music.js";

const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), "utf8"));

test("secs", () => {
  assert.equal(m.secs("3:46"), 226);
  assert.equal(m.secs("1:02:03"), 3723);
  assert.equal(m.secs("3.2B plays"), 0);
  assert.equal(m.secs(undefined), 0);
});

test("art resizes Google pictures and leaves others alone", () => {
  const g = { thumbnails: [{ url: "https://lh3.googleusercontent.com/abc=w60-h60-l90-rj", width: 60 }, { url: "https://lh3.googleusercontent.com/abc=w120-h120-l90-rj", width: 120 }] };
  assert.equal(m.art(g, 300), "https://lh3.googleusercontent.com/abc=w300-h300-l90-rj");
  assert.equal(m.art({ thumbnails: [{ url: "https://i.ytimg.com/vi/x/hq.jpg", width: 480 }] }), "https://i.ytimg.com/vi/x/hq.jpg");
  assert.equal(m.art({}), "");
});

test("songs search: every row a song with artist, album and length", () => {
  const s = m.searchSongs(fx("search_songs"));
  assert.ok(s.length >= 15, `only ${s.length} songs`);
  const take = s.find((x) => x.id === "HzdD8kbDzZA");
  assert.deepEqual({ ...take, art: !!take.art }, {
    id: "HzdD8kbDzZA", title: "Take on Me", artist: "a-ha", artistId: "UCx00XxqRCfPS6zaTzRm3H2A",
    album: "Hunting High and Low", albumId: take.albumId, len: 226, art: true, video: false,
  });
  assert.match(take.albumId, /^MPRE/);
  for (const x of s) assert.match(x.id, m.VID_RE);
});

test("unfiltered search: artists and albums by page type", () => {
  const c = m.searchCards(fx("search"));
  assert.equal(c.artists[0].id, "UCx00XxqRCfPS6zaTzRm3H2A", "the top card (a-ha) first");
  assert.equal(c.artists[0].title, "a-ha");
  assert.ok(c.artists.some((a) => a.title === "Morten Harket"));
  assert.ok(c.albums.some((a) => a.id === "MPREb_5xYAryDnQqC" && a.title === "Hunting High and Low"));
  assert.equal(new Set(c.artists.map((a) => a.id)).size, c.artists.length, "no duplicates");
});

test("album: tracks carry the album's artist, title and cover", () => {
  const a = m.collection(fx("album"), "MPREb_5xYAryDnQqC");
  assert.equal(a.title, "Hunting High and Low");
  assert.equal(a.artist, "a-ha");
  assert.equal(a.artistId, "UCx00XxqRCfPS6zaTzRm3H2A");
  assert.equal(a.songs.length, 10);
  assert.equal(a.songs[0].title, "Take on Me");
  assert.equal(a.songs[0].len, 226);
  assert.equal(a.songs[0].artist, "a-ha");
  assert.equal(a.songs[0].albumId, "MPREb_5xYAryDnQqC");
  assert.match(a.art, /=w544-h544/);
});

test("artist: name, top songs, shelves, radio ids", () => {
  const a = m.artist(fx("artist"), "UCx00XxqRCfPS6zaTzRm3H2A");
  assert.equal(a.name, "a-ha");
  assert.equal(a.songs.length, 5);
  assert.equal(a.songs[0].title, "Take on Me");
  assert.equal(a.songs[0].album, "Hunting High and Low");
  assert.match(a.radioId, /^RDEM/);
  assert.match(a.shuffleId, /^RDAO/);
  assert.match(a.allSongsId, /^VL/);
  const albums = a.shelves.find((s) => s.title === "Albums");
  assert.ok(albums?.items.length >= 5);
  assert.equal(albums.items[0].kind, "album");
  assert.equal(a.shelves.find((s) => s.title === "Singles & EPs").items[0].kind, "single");
  assert.equal(a.shelves.find((s) => s.title === "Videos").items[0].kind, "video");
  assert.equal(a.shelves.find((s) => s.title === "Fans might also like").items[0].kind, "artist");
});

test("radio queue: 50 songs, the seed first, with credits", () => {
  const q = m.queue(fx("next"));
  assert.ok(q.length >= 40, `only ${q.length}`);
  assert.equal(q[0].id, "HzdD8kbDzZA");
  assert.equal(q[0].artist, "a-ha");
  assert.equal(q[0].album, "Hunting High and Low");
  assert.equal(q[0].len, 226);
  assert.ok(q.every((s) => s.len > 0 && m.VID_RE.test(s.id)));
});

test("suggestions", () => {
  assert.deepEqual(m.suggestions(fx("suggest")).slice(0, 2), ["a-ha", "a-ha take on me"]);
});
