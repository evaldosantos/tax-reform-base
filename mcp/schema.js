export const TABLES = ["docs", "parts", "docs_fts", "links", "amendments", "sources", "info"];

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS docs (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, law TEXT NOT NULL, title TEXT NOT NULL, hierarchy TEXT NOT NULL, applies_to TEXT, url TEXT NOT NULL,
    date TEXT, repealed INTEGER NOT NULL, weight REAL NOT NULL, meta TEXT NOT NULL, parts INTEGER NOT NULL, first_part INTEGER NOT NULL, hash TEXT NOT NULL
  ) WITHOUT ROWID`,
  "CREATE TABLE IF NOT EXISTS parts (rowid INTEGER PRIMARY KEY, doc TEXT NOT NULL, part INTEGER NOT NULL)",
  `CREATE VIRTUAL TABLE IF NOT EXISTS docs_fts USING fts5(title, hierarchy, text, tokenize = "unicode61 remove_diacritics 2")`,
  "CREATE TABLE IF NOT EXISTS links (doc TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY (doc, target)) WITHOUT ROWID",
  "CREATE INDEX IF NOT EXISTS links_target ON links (target)",
  "CREATE TABLE IF NOT EXISTS amendments (law TEXT NOT NULL, article TEXT NOT NULL, doc TEXT NOT NULL, PRIMARY KEY (law, article, doc)) WITHOUT ROWID",
  `CREATE TABLE IF NOT EXISTS sources (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, applies_to TEXT, url TEXT NOT NULL, state TEXT NOT NULL,
    checked_at TEXT, pending TEXT NOT NULL, warning TEXT, documents INTEGER NOT NULL
  ) WITHOUT ROWID`,
  "CREATE TABLE IF NOT EXISTS info (key TEXT PRIMARY KEY, value TEXT) WITHOUT ROWID",
];
