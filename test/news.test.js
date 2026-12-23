import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { NOT_READ, fillUnread, readNewsPage } from "../src/news.js";
import { saveUpdate } from "../src/state.js";

const filler = "O ato trata apenas de prazos e procedimentos de pagamento e não muda alíquotas nem as regras de cálculo. ".repeat(3);
const page = `<header><h1>CGIBS</h1></header><article><ul><li><a href="/noticias">Notícias</a></li></ul><div><a href="#">Voltar</a></div>
  <div><h1>Prazo ampliado</h1><p>Regime transitório</p><p><strong>Publicação:</strong> <time>16/12/2026 às 13h41min</time></p></div>
  <figure><img src="x"><figcaption>Foto</figcaption></figure>
  <div><p>${filler}</p><p><strong>Os novos prazos</strong></p>
  <table><tr><td>Tributo</td><td>Pagar até</td></tr><tr><td>CBS</td><td>dia 15 do segundo mês seguinte</td></tr></table>
  <p>Primeira frase.<br><br>Custa R$ 10 e $&amp; não muda.</p></div></article><footer><p>Termos de uso</p></footer>`;

test("news page: keeps the text and tables, drops menus, buttons and photos", () => {
  const { text, published } = readNewsPage(page);
  assert.equal(published, "2026-12-16");
  assert.match(text, /^Regime transitório/);
  assert.match(text, /\| CBS \| dia 15 do segundo mês seguinte \|/);
  assert.match(text, /Primeira frase\.\n\nCusta/);
  assert.doesNotMatch(text, /Voltar|Notícias|Foto|Termos|Publicação|Prazo ampliado/);
});

test("news page: an unknown layout is an error, not an empty text", () => {
  assert.throws(() => readNewsPage("<body><h1>x</h1><p>y</p></body>"), /layout/);
  assert.throws(() => readNewsPage("<article><h1>x</h1><p>y</p></article>"), /too short/);
});

test("unread news: saves the text, keeps what failed for the next run and leaves other updates alone", async () => {
  const root = mkdtempSync(join(tmpdir(), "news-"));
  const add = (title, origin, text = NOT_READ) => saveUpdate(root, { date: "2026-12-23", title, origin, source: `https://e.gov.br/${title}`, text });
  add("a", "Committee");
  add("b", "Committee");
  add("c", "Other");
  add("d", "Committee", "Written by hand.");
  const fetchPage = async (url) => {
    if (url.endsWith("/b")) throw new Error("HTTP 500");
    return page;
  };
  const results = await fillUnread(root, "Committee", fetchPage);
  assert.deepEqual(results, [{ name: "2026-12-23-a.md" }, { name: "2026-12-23-b.md", error: "HTTP 500" }]);
  const [a, b, c, d] = readdirSync(join(root, "updates")).map((f) => readFileSync(join(root, "updates", f), "utf8"));
  assert.match(a, /published: "2026-12-16"/);
  assert.match(a, /R\$ 10 e \$& não muda/);
  assert.doesNotMatch(a, /New item on the official page/);
  assert.match(b, /New item/);
  assert.match(c, /New item/);
  assert.match(d, /Written by hand/);
  assert.equal((await fillUnread(root, "Committee", fetchPage)).length, 1);
});
