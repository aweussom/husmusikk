// The Pi's own search (search.js). Runs under both `deno test` and `node --test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../search.js";

const song = (id, title, artist, lists = "") => ({ kind: "song", item: { id, title }, fields: [[title, 3], [artist, 2], [lists, 0.4]] });
const ix = S.build([
  song("a", "Vise til far", "Sigrid Moldestad", "Norsk folk"),
  song("b", "Last Christmas", "Wham!", "Essential Christmas"),
  song("c", "Silver Bells", "Bing Crosby", "Essential Christmas"),
  song("d", "Take on Me", "a-ha"),
  song("e", "Påtå", "Kjartan Lauritzen"),
  { kind: "genre", item: { id: "christmas" }, fields: [["Christmas", 4]] },
]);
const ids = (q) => S.find(ix, q).hits.map((h) => h.doc.item.id);

test("fold: Norwegian letters and accents, hyphens inside words", () => {
  assert.equal(S.fold("a-ha"), "aha");
  assert.equal(S.fold("Jay-Z - Hip-Hop"), "jayz hiphop");
  assert.equal(S.fold("Blåbær Øl"), "blabar ol");
  assert.equal(S.fold("Bråten-Berg, Beyoncé!"), "bratenberg beyonce");
});

test("words: every word matched comes first; artist and title both count", () => {
  assert.deepEqual(ids("sigrid moldestad").slice(0, 1), ["a"]);
  assert.equal(ids("wham christmas")[0], "b");
});

test("a known word matches only itself, not longer words", () => {
  const ix2 = S.build([song("x", "Substitution", "Kungs feat. Julian Perretta"), song("y", "Redder julen", "McMartii", "Christmas Hits")]);
  assert.deepEqual(S.find(ix2, "jul").hits.map((h) => h.doc.item.id), ["y"]);
});

test("apostrophes: Today’s is one word", () => {
  assert.equal(S.fold("Today’s Hits"), "todays hits");
  const ix2 = S.build([{ kind: "playlist", item: { id: "p" }, fields: [["Today’s Hits", 3]] }]);
  const r = S.find(ix2, "todays hits");
  assert.equal(r.corrected, "");
  assert.equal(r.hits[0].doc.item.id, "p");
});

test("typing: the last word is a prefix even when it's a whole word, and isn't corrected", () => {
  const ix2 = S.build([song("x", "Substitution", "Julian Perretta"), song("y", "Redder julen", "McMartii")]);
  assert.deepEqual(S.find(ix2, "jul", { typing: true }).hits.map((h) => h.doc.item.id).sort(), ["x", "y"]);
  assert.equal(S.find(ix, "moldest", { typing: true }).corrected, "");
  assert.equal(S.find(ix, "sigrid molde", { typing: true }).hits[0].doc.item.id, "a");
});

test("prefix while typing", () => {
  assert.equal(ids("molde")[0], "a");
  assert.equal(ids("silv")[0], "c");
});

test("aliases: jul finds Christmas songs and the genre, through the playlist they're on", () => {
  const r = ids("jul");
  assert.ok(r.includes("b") && r.includes("c") && r.includes("christmas"));
});

test("a misspelt word is corrected to the nearest known one", () => {
  const r = S.find(ix, "moldested");
  assert.equal(r.corrected, "moldestad");
  assert.equal(r.hits[0].doc.item.id, "a");
});

test("folded both ways: pata finds Påtå", () => {
  assert.equal(ids("pata")[0], "e");
});

test("distance", () => {
  assert.equal(S.distance("moldestad", "moldested"), 1);
  assert.equal(S.distance("ab", "ba"), 1);
  assert.equal(S.distance("abc", "xyz", 2), 3);
});

test("nothing for nothing", () => {
  assert.deepEqual(S.find(ix, "").hits, []);
  assert.deepEqual(S.find(ix, "zzzzqqq").hits, []);
});

test("put: an index grows one doc at a time, and a doc with the same key replaces the old one", () => {
  const ix2 = S.create();
  S.put(ix2, { key: "s:x", kind: "song", item: { id: "x" }, fields: [["Redder julen", 3], ["McMartii", 2], ["", 0.4]] });
  assert.deepEqual(S.find(ix2, "julen").hits.map((h) => h.doc.item.id), ["x"]);
  S.put(ix2, { key: "s:y", kind: "song", item: { id: "y" }, fields: [["Silver Bells", 3], ["Bing Crosby", 2], ["", 0.4]] });
  assert.deepEqual(S.find(ix2, "bells").hits.map((h) => h.doc.item.id), ["y"]);
  // the song turns up on a Christmas list: put again with the list's title
  S.put(ix2, { key: "s:y", kind: "song", item: { id: "y" }, fields: [["Silver Bells", 3], ["Bing Crosby", 2], ["Essential Christmas", 0.4]] });
  assert.deepEqual(S.find(ix2, "christmas").hits.map((h) => h.doc.item.id), ["y"]);
  assert.equal(S.find(ix2, "bells").hits.length, 1);
  assert.throws(() => S.put(ix2, { key: "z", kind: "song", item: {}, fields: [["x", 7]] }));
});

test("cover: 1 when a doc has every word (suggestions and the search page rely on it), less when only some", () => {
  const r = S.find(ix, "sigrid moldestad");
  assert.equal(r.hits[0].doc.item.id, "a");
  assert.equal(r.hits[0].cover, 1);
  const some = S.find(ix, "sigrid bells").hits;
  assert.ok(some.length >= 2 && some.every((h) => h.cover === 0.5));
  assert.equal(S.find(ix, "sigrid molde", { typing: true }).hits[0].cover, 1);
});
