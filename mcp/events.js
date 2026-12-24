const MONTHS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const STRENGTH = { cites: 0, applies: 1, amends: 2 };
const AMENDS = /passam? a vigorar|fic(?:a|am) (?:acrescid|alterad|revogad)/i;
const REVOKES = /fic(?:a|am) revogad/i;
const SUMMARY_LENGTH = 320;

const fold = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").replace(/[º°]/g, "o").toLowerCase();

export function actDate(name) {
  const m = /,? de (\d{1,2})o? de ([a-z]+) de (\d{4})/.exec(fold(name));
  const month = m ? MONTHS.indexOf(m[2]) + 1 : 0;
  return month ? `${m[3]}-${String(month).padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

function parseName(name) {
  const m = /^(.*?) n[o.]? ?([\d.]+)(?:\/(\d{4})|.*?\b(\d{4})\b)?/.exec(fold(name).replace(/\s+/g, " "));
  return m && { type: m[1], number: m[2].replace(/\./g, ""), year: m[3] ?? m[4] ?? null };
}
const keyOf = (name) => {
  const p = parseName(name);
  return p && `${p.type}#${p.number}#${p.year}`;
};

function matcher(name) {
  const p = parseName(name);
  if (!p) return null;
  const digits = p.number.replace(/\B(?=(?:\d{3})+$)/g, "\\.?");
  const type = p.type.replace(/[^a-z0-9 /]/g, "").replace(/\//g, "\\/");
  const pattern = new RegExp(`\\b${type} n[o.]? ?${digits}(?![\\d.]*\\d)(?:\\/(\\d{4})|,? de [^,;:()]{0,40}?(\\d{4}))?`, "g");
  return (text) => [...text.matchAll(pattern)].filter((m) => !(m[1] ?? m[2]) || (m[1] ?? m[2]) === p.year).map((m) => m.index);
}

export function readRelations(text, laws) {
  const found = new Map();
  const relate = (id, relation) => {
    const entry = found.get(id) ?? { relation: "cites", articles: new Set() };
    if (STRENGTH[relation] > STRENGTH[entry.relation]) entry.relation = relation;
    found.set(id, entry);
    return entry;
  };
  let current = [];
  let quoted = false;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const starts = /^(?:> ?)?["“]/.test(line);
    const inside = quoted || starts || line.startsWith(">");
    const article = /^(?:> ?["“]?|["“]) ?Art\. ?(\d+)[º°o.]*(?:-([A-Z])(?![a-z]))?/.exec(line);
    if (article) for (const entry of current) entry.articles.add(`${Number(article[1])}${article[2] ? `-${article[2]}` : ""}`);
    if (starts) quoted = true;
    if (/["”][.;]?(?: ?\(NR\))?[.;]?$/.test(line) && (!starts || line.length > 40)) quoted = false;
    if (/\(NR\)[.;]?$/.test(line)) quoted = false;

    const flat = fold(line);
    const mentions = laws.flatMap((law) => law.at(flat).map((index) => ({ law, index })));
    for (const { law } of mentions) relate(law.id, "cites");
    if (inside) continue;
    const abstract = /^\*\*abstract:\*\*/.test(flat);
    const change = AMENDS.exec(flat);
    if (change && !abstract) {
      const scope = REVOKES.test(flat) ? mentions : mentions.filter((m) => m.index < change.index);
      current = scope.map((m) => relate(m.law.id, "amends"));
      if (REVOKES.test(flat) && scope.length === 1) {
        for (const m of flat.slice(0, scope[0].index).replace(/^art\. ?\d+/, "").matchAll(/\bart\. ?(\d+)[º°o.]*(?:-([a-z])\b)?/g)) current[0].articles.add(`${m[1]}${m[2] ? `-${m[2].toUpperCase()}` : ""}`);
      }
    }
    if (abstract || /^altera /.test(flat)) {
      for (const m of flat.matchAll(/\balteram? (.*?)(?:, que |, para |;|$)/g)) {
        const [from, to] = [m.index, m.index + m[0].length];
        for (const x of mentions) if (x.index >= from && x.index < to) relate(x.law.id, "amends");
      }
    }
  }
  return found;
}

const shorten = (t) => {
  const clean = t.replace(/\*\*Abstract:\*\*\s*/, "").replace(/\s+/g, " ").trim();
  return clean.length > SUMMARY_LENGTH ? `${clean.slice(0, SUMMARY_LENGTH).replace(/\s+\S*$/, "")} …` : clean;
};
const firstParagraph = (text) => text.split("\n").find((l) => l.trim().length > 60 && !/^[A-ZÀ-Ú\s\d.,º°/-]+$/.test(l)) ?? text.slice(0, SUMMARY_LENGTH);

export function knownLaws(map, checks) {
  const acts = (map.collections ?? []).flatMap((c) => Object.entries(checks[c.id]?.acts ?? {}).map(([id, act]) => ({ id: `${c.id}/${id}`, name: act.name, url: act.url, collection: c.id })));
  const terms = (map.dou?.terms ?? []).map(fold);
  return [...map.laws, ...acts].map((l) => {
    const at = l.applies_to ? null : matcher(l.name);
    return { ...l, at: at ?? (() => []), watched: Boolean(l.collection || (at && terms.some((t) => at(t).length))) };
  });
}

export function buildEvents(map, checks, docs) {
  const laws = knownLaws(map, checks);
  const byLaw = Map.groupBy(docs, (d) => d.law);
  const newsOrigins = new Set((map.news ?? []).map((n) => n.name));
  const events = new Map();

  const add = (event, text, forced = []) => {
    const key = keyOf(event.title) ?? event.id;
    const relations = readRelations(text, laws);
    for (const [ids, relation] of forced) {
      for (const id of ids) {
        const entry = relations.get(id) ?? { relation, articles: new Set() };
        if (STRENGTH[relation] > STRENGTH[entry.relation]) entry.relation = relation;
        relations.set(id, entry);
      }
    }
    const self = laws.find((l) => l.id === event.doc) ?? laws.find((l) => keyOf(l.name) === key);
    if (self) relations.delete(self.id);
    const same = events.get(key);
    if (!same) {
      events.set(key, { ...event, relations });
      return;
    }
    for (const [id, entry] of relations) {
      const old = same.relations.get(id);
      if (!old) same.relations.set(id, entry);
      else {
        if (STRENGTH[entry.relation] > STRENGTH[old.relation]) old.relation = entry.relation;
        for (const a of entry.articles) old.articles.add(a);
      }
    }
  };

  for (const doc of docs.filter((d) => d.kind === "update")) {
    const kind = newsOrigins.has(doc.meta.origin) ? "news" : "act";
    add({ id: doc.id, date: doc.date, title: doc.title, url: doc.url, doc: doc.id, kind, origin: doc.meta.origin, reviewed: doc.meta.reviewed, summary: shorten(/^\*\*Abstract:\*\* .*/m.exec(doc.text)?.[0] ?? firstParagraph(doc.text)) }, doc.text, [[doc.links, "applies"]]);
  }
  for (const law of laws) {
    const date = law.date ?? (law.collection ? actDate(law.name) : null);
    const own = byLaw.get(law.id) ?? [];
    if (!date || !own.length) continue;
    const text = own.map((d) => d.text).join("\n\n");
    add({ id: law.id, date, title: law.name, url: law.url, doc: own[0].id, kind: "act", origin: law.collection ? "IBS Steering Committee list" : "Planalto", reviewed: false, summary: law.collection ? shorten(firstParagraph(text)) : law.role }, text, [[law.amends ?? [], "amends"]]);
  }
  return { laws, events: [...events.values()] };
}

export function gazetteCoverage(checks) {
  const days = Object.keys(checks.dou?.days ?? {}).sort();
  if (!days.length) return { from: null, until: null, gaps: [] };
  const known = new Set(days);
  const until = checks.dou.read_until ?? days.at(-1);
  const gaps = [];
  for (let d = new Date(`${days[0]}T12:00:00Z`); d.toISOString().slice(0, 10) <= until; d.setUTCDate(d.getUTCDate() + 1)) {
    const day = d.toISOString().slice(0, 10);
    if (!known.has(day)) gaps.push(day);
  }
  return { from: days[0], until, gaps };
}

export function findLaws(wanted, laws) {
  const text = fold(wanted).replace(/^lc\b/, "lei complementar").replace(/^ec\b/, "emenda constitucional").replace(/^mp\b/, "medida provisoria").replace(/\bn[o.]?(?=\s*\d)/, "").replace(/\s+/g, " ").trim();
  const exact = laws.filter((l) => l.id === wanted.trim().toLowerCase().replace(/^base\//, ""));
  if (exact.length) return exact;
  const number = /^(.*?) ?(\d[\d.]*)(?:\/(\d{4})|.*?\b(\d{4})\b)?$/.exec(text);
  if (number) {
    const [, type, digits, y1, y2] = number;
    const year = y1 ?? y2;
    return laws.filter((l) => {
      const p = parseName(l.name);
      if (!p || p.number !== digits.replace(/\./g, "") || (year && p.year !== year)) return false;
      return !type || p.type === type || (type !== "lei" && p.type.startsWith(type));
    });
  }
  const words = text.split(" ").filter((w) => w.length > 2);
  return words.length ? laws.filter((l) => words.every((w) => fold(l.name).includes(w))) : [];
}
