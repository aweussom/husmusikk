// TommyTube's state: one SQLite file, state/tommytube.db (node:sqlite, built into Deno; WAL).
//
// A key-value table per kind of thing:
//   found    "artist|title|len"  -> { s: song | null, at }   song lookups (explore.js lookUp)
//   covers   playlist id         -> cover pictures            (explore.js mosaic)
//   lists    playlist id         -> a checked Apple playlist  (explore.js applePlaylist)
//   pages    cache key           -> { at, v }                 answers kept across restarts (main.js cached)
//   meta     "crawl"             -> the background's day count and pause (explore.js bg)
//
// The callers keep their data in memory (Maps) and read from there; this file is where it survives a restart.
// Writes are queued and committed together once a minute (and on shutdown: flush()), so the walk's one lookup a
// second becomes one small transaction a minute on the SD card (TODONT: "Rewriting state/found.json every 5 s").
// The JSON files of earlier versions are imported once, then moved to state/json-before-sqlite/.
import { DatabaseSync } from "node:sqlite";

const KINDS = ["found", "covers", "lists", "pages", "meta"];
let db = null, queue = new Map(), timer = 0, log = console.log;

export function open(dir, logger = console.log) {
  log = logger;
  // the project was called Husmusikk until 2026-12-01: its database is taken over once, with its WAL (which can
  // hold everything not yet checkpointed)
  let fresh = false;
  try { Deno.statSync(`${dir}/tommytube.db`); } catch { fresh = true; }
  if (fresh) {
    for (const x of ["", "-wal", "-shm"]) {
      try { Deno.renameSync(`${dir}/husmusikk.db${x}`, `${dir}/tommytube.db${x}`); } catch { /* none */ }
    }
  }
  db = new DatabaseSync(`${dir}/tommytube.db`);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS kv (
      kind  TEXT NOT NULL,
      key   TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (kind, key)
    ) WITHOUT ROWID;`);
  importJson(dir);
}

/** every [key, value] of a kind */
export function all(kind) {
  return db.prepare("SELECT key, value FROM kv WHERE kind = ?").all(kind).map((r) => [r.key, JSON.parse(r.value)]);
}
export function get(kind, key) {
  const q = queue.get(`${kind}\0${key}`);
  if (q) return q.value;
  const r = db.prepare("SELECT value FROM kv WHERE kind = ? AND key = ?").get(kind, key);
  return r ? JSON.parse(r.value) : null;
}
/** queued; committed within a minute (value null: deleted) */
export function put(kind, key, value) {
  queue.set(`${kind}\0${key}`, { kind, key, value });
  if (!timer) timer = setTimeout(flush, 60e3);
}
export const del = (kind, key) => put(kind, key, null);

/** what's queued, in one transaction */
export function flush() {
  clearTimeout(timer);
  timer = 0;
  if (!db || !queue.size) return;
  const up = db.prepare("INSERT INTO kv (kind, key, value) VALUES (?, ?, ?) ON CONFLICT (kind, key) DO UPDATE SET value = excluded.value");
  const rm = db.prepare("DELETE FROM kv WHERE kind = ? AND key = ?");
  const items = [...queue.values()];
  queue = new Map();
  try {
    db.exec("BEGIN");
    for (const { kind, key, value } of items) value === null ? rm.run(kind, key) : up.run(kind, key, JSON.stringify(value));
    db.exec("COMMIT");
  } catch (e) {
    try { db.exec("ROLLBACK"); } catch { /* none open */ }
    log(`db: ${e.message}`);
  }
}
export function close() {
  flush();
  try { db?.close(); } catch { /* closed */ }
}

// ---------------------------------------------------------------- the JSON files of earlier versions, once
function importJson(dir) {
  if (db.prepare("SELECT 1 FROM kv LIMIT 1").get()) return;
  const read = (f) => { try { return JSON.parse(Deno.readTextFileSync(`${dir}/${f}`)); } catch { return null; } };
  const rows = [];
  const found = read("found.json") || {};
  try {
    for (const line of Deno.readTextFileSync(`${dir}/found.log`).split("\n")) {
      try { const [k, v] = JSON.parse(line); found[k] = v; } catch { /* blank or torn */ }
    }
  } catch { /* no log */ }
  for (const [k, v] of Object.entries(found)) rows.push(["found", k, v]);
  for (const [k, v] of Object.entries(read("covers.json") || {})) rows.push(["covers", k, v]);
  for (const [k, v] of Object.entries(read("pages.json") || {})) rows.push(["pages", k, v]);
  const crawl = read("crawl.json");
  if (crawl) rows.push(["meta", "crawl", crawl]);
  const listFiles = [];
  try {
    for (const e of Deno.readDirSync(`${dir}/lists`)) {
      const v = read(`lists/${e.name}`);
      if (v?.id) { rows.push(["lists", v.id, v]); listFiles.push(e.name); }
    }
  } catch { /* none */ }
  if (!rows.length) return;
  const up = db.prepare("INSERT OR REPLACE INTO kv (kind, key, value) VALUES (?, ?, ?)");
  db.exec("BEGIN");
  for (const [kind, key, value] of rows) up.run(kind, key, JSON.stringify(value));
  db.exec("COMMIT");
  const old = `${dir}/json-before-sqlite`;
  Deno.mkdirSync(old, { recursive: true });
  for (const f of ["found.json", "found.log", "covers.json", "pages.json", "crawl.json", "lists"]) {
    try { Deno.renameSync(`${dir}/${f}`, `${old}/${f}`); } catch { /* not there */ }
  }
  log(`db: imported ${rows.length} rows from the JSON files (${KINDS.map((k) => `${k} ${rows.filter((r) => r[0] === k).length}`).join(", ")}); the files are in ${old}/`);
}
