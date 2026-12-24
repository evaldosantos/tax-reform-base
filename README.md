# tax-reform-base

Downloads the laws of Brazil's consumption tax reform from official sources, converts HTML and PDF into one Markdown file per article, and records when each source was last checked.

> **WARNING:** this is a lookup tool, not tax advice. The text may contain errors or be out of date. Always check the official source and consult a professional.

Law names and law texts stay in Portuguese, as published.

## Quick start with Claude Code

Requires Git, Node 22.13 or later and Claude Code. The law texts come with the repository, so there is nothing to download first.

```bash
git clone https://github.com/evaldosantos/tax-reform-base.git
cd tax-reform-base
npm install
claude mcp add --scope user tax-reform -- node --no-warnings "$PWD/mcp/local.js"
```

Open `claude` in any folder, accept the folder if asked, and type `/mcp`: `tax-reform` should be connected. Then ask: *Qual o limite de receita do MEI e o que mudou?*

For the latest texts, run `git pull` and start a new session.

To use it in the Claude app, on the web or on the phone, follow [SETUP.md](SETUP.md).

## Update the texts

GitHub does this on its own. To do it by hand:

```bash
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
| Steering Committee news | Each new item becomes an update, with its full text |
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
| `date` | Date of the act, so that `changes` can list it |
| `amends` | Laws changed by this one |
| `replaced_by` | Id of the law that took the place of this one. Once it is in the base, the old text drops in the search and shows a notice |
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
| `changes` | Lists every act recorded in a period, by date. Separates what changed a law from what only mentions it, and says which days were read |
| `coverage` | Lists the sources, where they apply and what is missing |

To add it to Claude Code, see [Quick start](#quick-start-with-claude-code). The same server also runs on Cloudflare Workers, with token access. See [SETUP.md](SETUP.md).

When an act changes a law and the official text does not include it yet, the server shows the amendment next to the affected article.

## Evaluation

`eval/questions.yml` has 28 questions in Portuguese, with the expected answer and the article that supports it. Questions 19, 20 and 25 ask what the base cannot answer: the right answer is to say so. Questions 21 to 25 are about what changed. Question 26 needs the progress of a court case, which the base does not follow, so this server alone is expected to fail it.

```bash
npm run eval                          # does the search find the right text? free
npm run eval:answers -- --only 4,19   # does Claude answer well? uses your Claude plan
npm run eval:answers                  # all 28
npm run eval:answers -- --web         # the same questions with web search instead of this server
npm run eval:answers -- --both        # this server and web search together
npm run eval:answers -- --file eval/blind.yml   # questions from another file, with the same fields
```

`eval:answers` needs Claude Code installed and signed in. It asks each question in a clean session that can only use this server, and approves the answer when all of this is true:

- Claude used the server
- it cited the expected article
- every quote exists, word for word, in the base
- a second Claude, which sees only the expected answer, finds the content right
- the opening conclusion does not contradict the expected answer

`answer` is what a right answer must have. `detail` is good to have: when it is missing, the report shows a warning, but the answer still passes.

`npm run publish-index` runs `npm run eval` first. If a search stops finding the right text, nothing is published and the previous version stays online.

`--web` and `--both` skip questions 19, 20 and 25, judge only the content and compare it with the last result of each mode. `--both` also requires that Claude used this server and that quotes from the base are exact. Both count official sources and try to find each web quote on its page.

The report goes to `eval/results/`. The expected answers still need an accountant: the script checks against them, not against the law.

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

[SETUP.md](SETUP.md) explains, step by step, how to run your own copy on GitHub and Cloudflare.

The updates run on their own, in Fortaleza time:

| Scope | When | Pull request branch |
| --- | --- | --- |
| `reform`: `laws.yml` and the official gazette | Every day, 6:17 a.m. | `update/reform` |
| `local`: Ceará and the metropolitan area | Mondays, 6:47 a.m. | `update/local` |

Each run and each merge also publishes the changes to Cloudflare.

Sources marked `auto: false` and scanned PDFs are never updated by the workflow.

## Limits

- PDF tables come out as rows separated by `|` and need checking.
- Scanned PDFs are not converted: they need OCR. They show up as MANUAL and do not fail the run.
- ICMS and ISS are not covered outside Ceará and the Fortaleza metropolitan area.
