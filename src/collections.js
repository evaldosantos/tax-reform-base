import * as cheerio from "cheerio";
import { slug } from "./state.js";

export function readCollection(html, url) {
  const $ = cheerio.load(html);
  const acts = [];
  let title = null;
  $("h2, h3, h4, h5, a[href]").each((_, el) => {
    if (el.name !== "a") {
      title = $(el).text().replace(/\s+/g, " ").trim();
      return;
    }
    if (!/\.pdf(?:$|\?)/i.test(el.attribs.href) || !title || !/\d/.test(title)) return;
    const id = slug(title).replace(/-de-\d+o?-de-[a-z]+-de-(\d{4})$/, "-$1");
    const repeats = acts.filter((a) => a.id === id || a.id.startsWith(`${id}-part`)).length;
    acts.push({ id: repeats ? `${id}-part-${repeats + 1}` : id, name: title.replace(/\.$/, ""), url: new URL(el.attribs.href, url).href });
  });
  return acts;
}

export function readNews(html, url) {
  const $ = cheerio.load(html);
  const items = new Map();
  $("a[href]").each((_, el) => {
    const text = $(el).text().replace(/\s+/g, " ").trim();
    const href = el.attribs.href;
    if (text.length < 40 || /^(?:javascript|mailto|#)/i.test(href)) return;
    const link = new URL(href, url).href;
    if (!items.has(link)) items.set(link, text);
  });
  return [...items].map(([link, title]) => ({ link, title }));
}

export function findPdf(html, url, fragment) {
  const $ = cheerio.load(html);
  const links = $("a[href], iframe[src], embed[src], object[data]").toArray().map((e) => e.attribs.href ?? e.attribs.src ?? e.attribs.data);
  const found = links.find((l) => /\.pdf/i.test(l) && decodeURI(l).toLowerCase().includes(fragment.toLowerCase()));
  if (!found) throw new Error(`the page has no PDF link containing "${fragment}"`);
  return new URL(found, url).href;
}
