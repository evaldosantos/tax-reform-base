const STOPWORDS = new Set("a o as os um uma e ou de da do das dos em na no nas nos para por com sem que qual quais como quando onde ao aos se sobre ser sera e tem ha the of and".split(" "));

async function rowidOf(id, part) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${id}#${part}`));
  return new Uint8Array(digest).slice(0, 6).reduce((n, byte) => n * 256 + byte, 0);
}

const fold = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function stem(word) {
  if (word.length < 5) return `"${word}"`;
  const root = word.replace(/(?:coes|cao)$/, "c").replace(/(?:ais|al)$/, "a").replace(/(?:veis|vel)$/, "ve").replace(/(?:es|s)$/, "");
  return `"${root}"*`;
}

export function toMatch(query, operator) {
  const words = [...new Set(fold(query).match(/[\p{L}\p{N}]+/gu) ?? [])].filter((w) => !STOPWORDS.has(w));
  return words.slice(0, 12).map(stem).join(` ${operator} `);
}

const DOC = "d.id, d.kind, d.law, d.title, d.hierarchy, d.applies_to, d.url, d.date, d.repealed, d.meta, d.parts";
const decode = (row) => ({ ...row, repealed: Boolean(row.repealed), meta: JSON.parse(row.meta) });
const holes = (list) => list.map(() => "?").join(", ");

export function createStore(query) {
  async function placesFor(place) {
    if (!place) return { places: [], found: true };
    const wanted = fold(place);
    const rows = await query("SELECT DISTINCT applies_to FROM sources WHERE applies_to IS NOT NULL");
    const all = rows.map((r) => r.applies_to);
    const matches = all.filter((p) => fold(p).replace(/\s*\(.*\)$/, "").replace(/^(?:state|municipality) of /, "") === wanted.replace(/^(?:estado|municipio) d[eoa] /, ""));
    const state = all.filter((p) => p.startsWith("State of "));
    return { places: matches.length ? [...new Set([...matches, ...state])] : [], found: matches.length > 0 };
  }

  async function find(match, { sql, params }, limit) {
    if (!match) return [];
    const rows = await query(
      `SELECT ${DOC}, p.part, snippet(docs_fts, 2, '', '', ' … ', 48) AS excerpt
       FROM docs_fts JOIN parts p ON p.rowid = docs_fts.rowid JOIN docs d ON d.id = p.doc
       WHERE docs_fts MATCH ? AND ${sql}
       ORDER BY bm25(docs_fts, 4.0, 2.0, 1.0) * d.weight LIMIT ?`,
      [match, ...params, limit],
    );
    return rows.filter((r, i) => rows.findIndex((x) => x.id === r.id) === i).map(decode);
  }

  const FEDERAL = { sql: "d.kind = 'law' AND d.applies_to IS NULL", params: [] };
  const UPDATES = { sql: "d.kind = 'update'", params: [] };
  const localTo = (places) => ({ sql: `d.kind = 'law' AND d.applies_to IN (${holes(places)})`, params: places });

  async function findBest(text, scope, limit, perLaw) {
    const pick = [];
    const focused = { sql: `${scope.sql} AND d.parts <= 2`, params: scope.params };
    for (const [operator, within] of [["AND", focused], ["OR", scope]]) {
      for (const doc of await find(toMatch(text, operator), within, limit * 6)) {
        if (pick.length === limit) return pick;
        if (pick.some((p) => p.id === doc.id) || pick.filter((p) => p.law === doc.law).length >= perLaw) continue;
        pick.push(doc);
      }
    }
    return pick;
  }

  async function findUpdates(text) {
    const exact = await find(toMatch(text, "AND"), UPDATES, 4);
    return exact.length ? exact : find(toMatch(text, "OR"), UPDATES, 3);
  }

  async function sourcesFor(laws) {
    const ids = [...new Set(laws.flatMap((law) => [law, law.slice(0, law.lastIndexOf("/"))]).filter(Boolean))];
    const rows = ids.length ? await query(`SELECT * FROM sources WHERE id IN (${holes(ids)})`, ids) : [];
    return rows.map((r) => ({ ...r, pending: JSON.parse(r.pending) }));
  }

  async function updatesAffecting(targets) {
    if (!targets.length) return [];
    const rows = await query(
      `SELECT DISTINCT ${DOC}, substr(f.text, 1, 700) AS excerpt
       FROM links l JOIN docs d ON d.id = l.doc JOIN docs_fts f ON f.rowid = d.first_part
       WHERE d.kind = 'update' AND l.target IN (${holes(targets)}) ORDER BY d.date DESC LIMIT 5`,
      targets,
    );
    return rows.map(decode);
  }

  async function amendmentsAbout(text, laws) {
    if (!laws.length) return [];
    const scope = { sql: `d.id IN (SELECT doc FROM amendments WHERE law IN (${holes(laws)}))`, params: laws };
    return findBest(text, scope, 3, 3);
  }

  const gazette = async () => (await query("SELECT value FROM info WHERE key = 'gazette_read_until'"))[0]?.value ?? null;

  return {
    async search({ query: text, place, limit = 6 }) {
      const { places, found } = await placesFor(place);
      const local = places.length ? await findBest(text, localTo(places), Math.ceil(limit * 0.8), 4) : [];
      const laws = [...local, ...(await findBest(text, FEDERAL, Math.max(Math.ceil(limit / 2), limit - local.length), 3))];
      const ids = [...new Set(laws.map((d) => d.law))];
      const linked = await updatesAffecting(ids);
      const matched = (await findUpdates(text)).filter((d) => !linked.some((l) => l.id === d.id));
      const amendments = (await amendmentsAbout(text, ids)).filter((d) => !laws.some((l) => l.id === d.id));
      const sources = await sourcesFor(ids);
      const missing = places.length ? (await query(`SELECT * FROM sources WHERE applies_to IN (${holes(places)}) AND documents = 0`, places)) : [];
      return { laws, amendments, updates: [...linked, ...matched], sources, missing, placeFound: found, gazette: await gazette() };
    },

    async article({ id, part = 1 }) {
      const clean = id.trim().replace(/^base\//, "").replace(/\.md$/, "").replace(/\/art-(\d{1,2})(?=$|-)/, (_, n) => `/art-${n.padStart(3, "0")}`);
      const [row] = await query(`SELECT ${DOC} FROM docs d WHERE d.id = ?`, [clean]);
      if (!row) return null;
      const doc = decode(row);
      const current = Math.min(Math.max(1, part), doc.parts);
      const [{ text }] = await query("SELECT text FROM docs_fts WHERE rowid = ?", [await rowidOf(clean, current)]);
      const linked = await query(
        `SELECT d.id, d.title FROM links l JOIN docs d ON d.id = l.target WHERE l.doc = ?
         UNION SELECT d.id, d.title FROM links l JOIN docs d ON d.id = l.doc WHERE l.target = ? AND d.kind = 'law' LIMIT 20`,
        [clean, clean],
      );
      const amendments = await query(`SELECT ${DOC} FROM amendments a JOIN docs d ON d.id = a.doc WHERE a.article = ?`, [clean]);
      return {
        amendments: amendments.map(decode),
        doc: { ...doc, text }, part: current, parts: doc.parts, linked, updates: await updatesAffecting([doc.law, clean]), sources: await sourcesFor([doc.law]), gazette: await gazette(),
      };
    },

    async coverage() {
      const sources = (await query("SELECT * FROM sources ORDER BY applies_to IS NOT NULL, applies_to, name")).map((r) => ({ ...r, pending: JSON.parse(r.pending) }));
      return { sources, gazette: await gazette() };
    },
  };
}
