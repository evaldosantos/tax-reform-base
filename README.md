# tax-reform-base

Downloads the laws of Brazil's consumption tax reform from official sources, converts HTML and PDF into one Markdown file per article, and records when each source was last checked.

> **WARNING:** this is a lookup tool, not tax advice. The text may contain errors or be out of date. Always check the official source and consult a professional.

Law names and law texts stay in Portuguese, as published.

## Usage

Requires Node 22.13 or later.

```bash
npm install
npm test
npm run update -- --only lc-214-2025          # start with one law
npm run update -- --only cgibs-regulations    # then a PDF source
npm run update                                # the whole reform
npm run update -- --group ceara               # Ceará ICMS and FDI
npm run update -- --group rmf                 # municipal tax codes (ISS)
npm run status
```

If a download fails, or for a manual source, save the file and convert it:

```bash
npm run update -- --only nt-2025-002 --file technical-note.pdf
```

An update is rejected when the new text is much smaller than the saved one. Add `--force` to accept it.

### Official gazette

Sign up for free at https://inlabs.in.gov.br and run:

```bash
INLABS_EMAIL=you@example.com INLABS_PASSWORD=your-password npm run dou
```

The first run reads the last 15 days. Later runs resume from the last day read. Use `-- --since 2026-12-14` to pick a start date.

## Sources

| Source | How it gets in |
| --- | --- |
| Constitutional amendment, laws, decrees, provisional measure | Planalto pages (HTML) |
| IBS regulation, joint acts, ordinances | IBS Steering Committee lists (PDF). New acts are picked up automatically |
| Federal official gazette (DOU) | INLABS (XML), filtered by the terms in `laws.yml` |
| Steering Committee news | Each new headline becomes an update |
| Resolução CGSN 140, Senate resolution, technical notes | Manual, with `--file` |

STF rulings have no automatic source: add them to `updates/`.

## Ceará and the Fortaleza metropolitan area

ICMS, FDI and ISS remain in force during the transition, until the end of 2032. Their sources are in `local.yml` and are fetched once a week.

- **Automatic:** ICMS law, Books I and IV of its regulation, FDI law and decree; and the codes of Fortaleza, Caucaia, Aquiraz, Eusébio, São Gonçalo do Amarante, Horizonte, Itaitinga, Pacatuba, Chorozinho, Paraipaba and Trairi.
- **Manual, with `--file`:** Book II of the ICMS regulation and the apparel decree; and the codes of Maracanaú, Paracuru, Pindoretama, Cascavel, Maranguape, Pacajus, Guaiúba and São Luís do Curu.

Every local file carries `applies_to` and, when known, `consolidated_through` and `warning`. **Read the warning:** several cities only publish the original text, without amendments. Confirm with the city before relying on it.

State and municipal gazettes are not read automatically.

## Map fields

`laws.yml` covers the reform and `local.yml` covers state and municipal taxes. The list is not exhaustive: have an accountant validate it.

| Field | Meaning |
| --- | --- |
| `expects` | Text that must be on the page, so the wrong page is never saved |
| `amends` | Laws changed by this one |
| `auto: false` | Tracked by hand |
| `optional: true` | A failure is recorded but does not fail the run |
| `pdf_link` | Part of the address of the PDF to look for on the page |
| `applies_to` | Where the rule is valid |
| `consolidated_through` | How far the official text already includes amendments |
| `warning` | What is missing or needs care |

## MCP server

Lets Claude search the base. It runs on your computer and builds its index from the local files at startup.

| Tool | What it does |
| --- | --- |
| `search` | Finds articles and updates by topic, with links, warnings and the date of the last check |
| `get_article` | Opens the full text of up to 8 articles, annexes or updates |
| `coverage` | Lists the sources, where they apply and what is missing |

Add it to Claude Code, from the project folder:

```bash
claude mcp add tax-reform -- node --no-warnings "$PWD/mcp/local.js"
```

After a `git pull`, start a new session to load the new texts.

### On Cloudflare

The same server runs as a Worker, with the index in a D1 database. Every request needs the token.

```bash
npx wrangler@4.177.0 login
npx wrangler@4.177.0 d1 create tax-reform-base    # copy the id to wrangler.jsonc
npm run publish-index                             # sends only what changed
npx wrangler@4.177.0 deploy
npx wrangler@4.177.0 secret put MCP_TOKEN
```

The address is `https://tax-reform-base.<your-subdomain>.workers.dev/mcp`, with the header `Authorization: Bearer <token>`.

When an act changes a law and the official text does not include it yet, the server shows the amendment next to the affected article.

## Folders

- `base/`: law texts. Changes only through pull requests.
- `updates/`: what came out and still has to be read. After reading, fill in `affects` and set `reviewed: true`.
- `checks.json`: last check of each source.

The IBS regulation (Resolução CGIBS 6) is the **original** April text. Its changes are in separate files, Resoluções 13 and 23: read the three together.

## `npm run status`

- **OK:** checked within the last 48 hours (9 days for local sources)
- **REVIEW:** the text changed in the last run
- **PENDING:** the page cites a law at the top that has not reached the articles yet
- **STALE:** the last check is too old
- **ERROR:** the last run failed; the base keeps the previous version
- **NEVER:** not fetched yet
- **MANUAL:** no automatic fetch, or a scanned PDF that needs OCR

`NOT IN MAP`, in the `update` output, points to a recent law that changed the text and is missing from `laws.yml`.

## On GitHub

1. Push the project, including `package-lock.json`.
2. In Settings > Secrets and variables > Actions, create `INLABS_EMAIL` and `INLABS_PASSWORD`.
3. In Settings > Actions > General, enable "Allow GitHub Actions to create and approve pull requests".
4. In Actions, run "Update base" with the "Run workflow" button. Choose `all`, `reform` or `local`.

It then runs on its own, in Fortaleza time:

| Scope | When | Pull request branch |
| --- | --- | --- |
| `reform`: `laws.yml` and the official gazette | Every day, 6:17 a.m. | `update/reform` |
| `local`: Ceará and the metropolitan area | Mondays, 6:47 a.m. | `update/local` |

Sources marked `auto: false` and scanned PDFs are never updated by the workflow.

## Limits

- PDF tables come out as rows separated by `|` and need checking.
- Scanned PDFs are not converted: they need OCR. They show up as MANUAL and do not fail the run.
- ICMS and ISS are not covered outside Ceará and the Fortaleza metropolitan area.
