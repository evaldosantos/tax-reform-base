export const SCHEMA = [
  "DROP TABLE IF EXISTS docs_fts",
  "DROP TABLE IF EXISTS docs",
  "DROP TABLE IF EXISTS links",
  "DROP TABLE IF EXISTS amendments",
  "DROP TABLE IF EXISTS sources",
  "DROP TABLE IF EXISTS info",
  `CREATE TABLE docs (
    rowid INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, law TEXT NOT NULL, title TEXT NOT NULL,
    hierarchy TEXT NOT NULL, applies_to TEXT, url TEXT NOT NULL, date TEXT, repealed INTEGER NOT NULL, weight REAL NOT NULL, meta TEXT NOT NULL, text TEXT NOT NULL
  )`,
  "CREATE TABLE links (doc TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY (doc, target))",
  "CREATE INDEX links_target ON links (target)",
  "CREATE TABLE amendments (law TEXT NOT NULL, article TEXT NOT NULL, doc TEXT NOT NULL, PRIMARY KEY (law, article, doc))",
  `CREATE TABLE sources (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, applies_to TEXT, url TEXT NOT NULL, state TEXT NOT NULL,
    checked_at TEXT, pending TEXT NOT NULL, warning TEXT, documents INTEGER NOT NULL
  )`,
  "CREATE TABLE info (key TEXT PRIMARY KEY, value TEXT)",
  `CREATE VIRTUAL TABLE docs_fts USING fts5(title, hierarchy, text, tokenize = "unicode61 remove_diacritics 2")`,
];
