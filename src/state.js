import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

export function readMap(root) {
  const map = parse(readFileSync(join(root, "laws.yml"), "utf8"));
  const local = join(root, "local.yml");
  if (existsSync(local)) map.laws.push(...parse(readFileSync(local, "utf8")).laws);
  return map;
}
export const readState = (root) => {
  const f = join(root, "checks.json");
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
};
export const saveState = (root, state) => writeFileSync(join(root, "checks.json"), `${JSON.stringify(state, null, 2)}\n`);

export function saveFolder(folder, files, { force = false } = {}) {
  mkdirSync(folder, { recursive: true });
  const oldFiles = readdirSync(folder).filter((f) => f.endsWith(".md"));
  const contents = new Map(oldFiles.map((f) => [f, readFileSync(join(folder, f), "utf8")]));
  const size = (texts) => [...texts].reduce((s, t) => s + t.length, 0);
  if (!force && oldFiles.length && (files.size < oldFiles.length * 0.9 || size(files.values()) < size(contents.values()) * 0.7)) {
    throw new Error(`the text shrank too much (${oldFiles.length} to ${files.size} files); previous version kept`);
  }
  let changed = 0;
  for (const f of oldFiles) if (!files.has(f)) { rmSync(join(folder, f)); changed++; }
  for (const [name, text] of files) if (contents.get(name) !== text) { writeFileSync(join(folder, name), text); changed++; }
  return changed;
}

export const slug = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/n[º°o]\s*(?=\d)/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function saveUpdate(root, { date, title, origin, source, text, details = {} }) {
  const folder = join(root, "updates");
  mkdirSync(folder, { recursive: true });
  const name = `${date}-${slug(title).slice(0, 90)}.md`;
  const target = join(folder, name);
  if (existsSync(target)) return false;
  const fields = { date, title, origin, source, ...details };
  const fm = Object.entries(fields).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join("\n");
  writeFileSync(target, `---\n${fm}\nreviewed: false\naffects: []\n---\n\n# ${title}\n\n${text}\n`);
  return true;
}
