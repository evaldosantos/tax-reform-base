import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildIndex } from "./build.js";

const { values: opts } = parseArgs({ options: { local: { type: "boolean", default: false }, "dry-run": { type: "boolean", default: false } } });
const root = fileURLToPath(new URL("..", import.meta.url));

const d1 = (...args) =>
  execFileSync("npx", ["--yes", "wrangler@4.177.0", "d1", "execute", "DB", opts.local ? "--local" : "--remote", "--yes", ...args], {
    cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"],
  });
const select = (sql) => JSON.parse(d1("--json", "--command", sql))[0].results;

const literal = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replaceAll("'", "''").replaceAll("\0", "")}'`);
const inline = ({ sql, params }) => {
  let i = 0;
  return `${sql.replace(/\?/g, () => literal(params[i++]))};`;
};

const exists = select("SELECT name FROM sqlite_master WHERE name = 'docs'").length > 0;
const published = exists ? select("SELECT id, hash, parts FROM docs") : [];
const { statements, documents, changed, removed } = buildIndex(root, published);
if (documents < published.length * 0.8) throw new Error(`the base shrank from ${published.length} to ${documents} documents; nothing published`);

console.log(`${documents} documents: ${changed} new or changed, ${removed} removed`);
const file = join(mkdtempSync(join(tmpdir(), "publish-")), "index.sql");
writeFileSync(file, statements.map(inline).join("\n"));
if (opts["dry-run"]) console.log(file);
else d1("--file", file);
