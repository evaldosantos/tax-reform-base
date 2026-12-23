import { DatabaseSync } from "node:sqlite";
import { buildIndex } from "./build.js";

export function openIndex(root) {
  const db = new DatabaseSync(":memory:");
  const { statements, documents } = buildIndex(root);
  const prepared = new Map();
  const run = (sql, params) => {
    if (!prepared.has(sql)) prepared.set(sql, db.prepare(sql));
    return prepared.get(sql).run(...params);
  };
  db.exec("BEGIN");
  for (const { sql, params } of statements) params.length ? run(sql, params) : db.exec(sql);
  db.exec("COMMIT");
  return { documents, query: async (sql, params = []) => db.prepare(sql).all(...params) };
}
