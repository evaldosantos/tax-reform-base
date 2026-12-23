import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as cheerio from "cheerio";
import { extractBlocks, bodyMd } from "./convert.js";

export const NOT_READ = "New item on the official page. Read the source and check whether it changes any law or deadline.";
const MIN_LENGTH = 200;

export function readNewsPage(html) {
  const $ = cheerio.load(html);
  const page = $("article, main").has("h1").first();
  if (!page.length) throw new Error("no news text found; the page layout may have changed");
  const date = /Publicação:\s*(\d{2})\/(\d{2})\/(\d{4})/.exec(page.text().replace(/\s+/g, " "));
  const title = page.find("h1").first();
  title.add(title.parentsUntil(page)).each((_, el) => $(el).prevAll().remove());
  page.find("time").closest("p").remove();
  page.find("nav, figure, button, form, iframe").remove();
  title.remove();
  const text = bodyMd(extractBlocks(page.html()).blocks);
  if (text.length < MIN_LENGTH) throw new Error("the news text is too short; the page layout may have changed");
  return { text, published: date && `${date[3]}-${date[2]}-${date[1]}` };
}

export async function fillUnread(root, origin, fetchPage) {
  const folder = join(root, "updates");
  const results = [];
  if (!existsSync(folder)) return results;
  for (const name of readdirSync(folder).filter((f) => f.endsWith(".md")).sort()) {
    const file = join(folder, name);
    const content = readFileSync(file, "utf8");
    if (!content.includes(NOT_READ) || !content.includes(`\norigin: ${JSON.stringify(origin)}\n`)) continue;
    const source = JSON.parse(/^source: (.*)$/m.exec(content)[1]);
    try {
      const { text, published } = readNewsPage(await fetchPage(source));
      const dated = published ? content.replace(/^date: .*$/m, (line) => `${line}\npublished: ${JSON.stringify(published)}`) : content;
      writeFileSync(file, dated.replace(NOT_READ, () => text));
      results.push({ name });
    } catch (error) {
      results.push({ name, error: error.message });
    }
  }
  return results;
}
