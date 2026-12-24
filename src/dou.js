import { parseArgs } from "node:util";
import * as cheerio from "cheerio";
import { unzipSync } from "fflate";
import { saveState, saveUpdate, readState, readMap } from "./state.js";

const BASE = process.env.INLABS_URL ?? "https://inlabs.in.gov.br";
const LOOKBACK_DAYS = 15;
const FRESH_LOGIN_MS = 60_000;

const clean = (t) => t.replace(/[\s\u00a0]+/g, " ").trim();
const fold = (t) => clean(t).normalize("NFD").replace(/\p{M}/gu, "").replace(/[º°]/g, "o").toLowerCase();

export function readArticle(xml) {
  const $ = cheerio.load(xml, { xml: true });
  const a = $("article").first();
  const body = cheerio.load($("Texto").text());
  const paragraphs = body("p, h1, h2, h3, h4, td").toArray().map((p) => clean(body(p).text())).filter(Boolean);
  return {
    id: a.attr("idMateria") ?? a.attr("id"),
    type: a.attr("artType") ?? "",
    agency: a.attr("artCategory") ?? "",
    edition: a.attr("pubName") ?? "",
    source: a.attr("pdfPage") ?? "https://www.in.gov.br/",
    title: clean($("Identifica").text()) || clean(a.attr("name") ?? "") || paragraphs[0] || "Untitled",
    abstract: clean($("Ementa").text()),
    paragraphs: paragraphs.length ? paragraphs : [clean(body.text())].filter(Boolean),
  };
}

export function citedTerms(article, terms) {
  const text = fold([article.title, article.abstract, article.agency, ...article.paragraphs].join(" "));
  return terms.filter((t) => text.includes(fold(t)));
}

export function priority(article) {
  const act = /^(?:lei|decreto|medida provisoria|emenda|resolucao|ato conjunto|instrucao normativa|portaria conjunta|ato tecnico)/.test(fold(article.type) || fold(article.title));
  const changes = /\b(?:altera|regulamenta|revoga|institui|estabelece|prorroga|dispoe sobre|fixa)\b/.test(fold(`${article.abstract} ${article.paragraphs.slice(0, 3).join(" ")}`));
  return act && changes ? "high" : "normal";
}

export async function logIn() {
  const r = await fetch(`${BASE}/logar.php`, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email: process.env.INLABS_EMAIL, password: process.env.INLABS_PASSWORD }),
    signal: AbortSignal.timeout(60_000),
  });
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).find((c) => c.startsWith("inlabs_session_cookie="));
  if (!cookie) throw new Error("INLABS rejected the login; check INLABS_EMAIL and INLABS_PASSWORD");
  return { cookie, at: Date.now() };
}

export async function edition(session, day, section) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`${BASE}/index.php?p=${day}&dl=${day}-${section}.zip`, {
        headers: { Cookie: session.cookie, origem: "736372697074" },
        signal: AbortSignal.timeout(180_000),
      });
      if (r.status === 404) return null;
      const bytes = new Uint8Array(await r.arrayBuffer());
      const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
      if (r.ok && isZip) return unzipSync(bytes, { filter: (f) => f.name.toLowerCase().endsWith(".xml") });
      const isPage = /^\s*</.test(new TextDecoder().decode(bytes.subarray(0, 200)));
      if (!r.ok || !isPage) throw new Error(`${section} on ${day}: unexpected response (HTTP ${r.status})`);
      if (Date.now() - session.at < FRESH_LOGIN_MS) return null;
      Object.assign(session, await logIn());
    } catch (error) {
      if (i >= 3) throw error;
      await new Promise((ok) => setTimeout(ok, 3000 * i));
    }
  }
}

const isoDay = (d) => d.toISOString().slice(0, 10);
export function daysBetween(start, end) {
  const days = [];
  for (let d = new Date(`${start}T12:00:00Z`); isoDay(d) <= end; d.setUTCDate(d.getUTCDate() + 1)) days.push(isoDay(d));
  return days;
}

async function main() {
  const { values: opts } = parseArgs({ options: { since: { type: "string" }, root: { type: "string", default: "." } } });
  const state = readState(opts.root);
  if (!process.env.INLABS_EMAIL || !process.env.INLABS_PASSWORD) {
    console.log("DOU not read: set INLABS_EMAIL and INLABS_PASSWORD (free sign-up at inlabs.in.gov.br).");
    return 0;
  }
  const { dou } = readMap(opts.root);
  const record = { read_until: null, days: {}, ...state.dou };
  delete record.error;
  const today = isoDay(new Date(Date.now() - 3 * 3600_000));
  const defaultStart = isoDay(new Date(Date.now() - LOOKBACK_DAYS * 86400_000));
  const start = opts.since ?? record.read_until ?? defaultStart;

  let exitCode = 0;
  try {
    const session = await logIn();
    for (const day of daysBetween(start, today)) {
      let read = 0;
      let matched = 0;
      let editions = 0;
      for (const section of dou.sections) {
        const xmls = await edition(session, day, section);
        if (!xmls) continue;
        editions++;
        for (const bytes of Object.values(xmls)) {
          read++;
          const m = readArticle(new TextDecoder().decode(bytes));
          const terms = citedTerms(m, dou.terms);
          if (!terms.length) continue;
          matched++;
          const p = priority(m);
          const created = saveUpdate(opts.root, {
            date: day, title: m.title, origin: `DOU, ${m.edition}`, source: m.source,
            text: [m.abstract && `**Abstract:** ${m.abstract}`, ...m.paragraphs].filter(Boolean).join("\n\n"),
            details: { agency: m.agency, priority: p, terms },
          });
          if (created) console.log(`NEW   ${day} [${p}] ${m.title}`);
        }
      }
      record.days[day] = editions ? { editions, articles: read, matched } : { editions: 0 };
      record.read_until = day;
      const businessDay = ![0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay()) && day < today;
      console.log(editions ? `ok    DOU ${day}: ${read} articles, ${matched} mention the reform` : `--    DOU ${day}: no edition${businessDay ? " on a weekday; check whether it was a holiday" : ""}`);
    }
    record.checked_at = new Date().toISOString();
  } catch (error) {
    record.error = error.message;
    console.error(`FAIL  DOU: ${error.message}`);
    exitCode = 1;
  }
  record.days = Object.fromEntries(Object.entries(record.days).sort().slice(-400));
  saveState(opts.root, { ...state, dou: record });
  return exitCode;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll("\\", "/").split("/").pop())) process.exit(await main());
