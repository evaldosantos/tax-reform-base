import { createHash } from "node:crypto";

const PART_SIZE = 16_000;

export function splitText(text) {
  const parts = [];
  let rest = text;
  while (rest.length > PART_SIZE) {
    const cut = rest.lastIndexOf("\n", PART_SIZE);
    const at = cut > PART_SIZE / 2 ? cut : PART_SIZE;
    parts.push(rest.slice(0, at));
    rest = rest.slice(at).replace(/^\n+/, "");
  }
  return [...parts, rest];
}

export const rowidOf = (id, part) => createHash("sha256").update(`${id}#${part}`).digest().readUIntBE(0, 6);
export const hashOf = (doc) => createHash("sha256").update(JSON.stringify(doc)).digest("hex").slice(0, 16);
