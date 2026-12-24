# Setup: GitHub and Cloudflare

How to run your own copy: GitHub keeps the law texts up to date and Cloudflare serves them to Claude.

> **WARNING:** this is a lookup tool, not tax advice. The text may contain errors or be out of date. Always check the official source and consult a professional.

```
official sites -> GitHub Actions -> pull request -> main -> Cloudflare -> Claude
                  (Update base)     (you approve)         (Publish MCP)
```

You need Node 22.13 or later, Git, a GitHub account, a Cloudflare account and a Claude account. The commands are for macOS and Linux. The free plans of GitHub and Cloudflare were enough when this was written.

You will handle three different secrets. Do not mix them up:

| Name | Who creates it | Where it goes | What it is for |
| --- | --- | --- | --- |
| `INLABS_EMAIL`, `INLABS_PASSWORD` | You, on the INLABS site | GitHub secrets | Read the official gazette (optional) |
| `CLOUDFLARE_API_TOKEN` | Cloudflare | GitHub secrets | Let GitHub publish to your account |
| `MCP_TOKEN` | You | Cloudflare and Claude | Let Claude query your server |

Never commit any of them.

## Part 1: GitHub

### 1. Get the code

Fork the repository on GitHub. Then clone your fork and test it:

```bash
git clone https://github.com/YOUR-USER/tax-reform-base.git
cd tax-reform-base
npm install
npm test
```

### 2. Allow Actions to open pull requests

1. In a fork, open the **Actions** tab and enable the workflows, including the scheduled ones.
2. In **Settings > Actions > General > Workflow permissions**, check **Allow GitHub Actions to create and approve pull requests** and save.

### 3. Official gazette (optional)

1. Sign up for free at https://inlabs.in.gov.br.
2. In **Settings > Secrets and variables > Actions**, tab **Secrets**, create the repository secrets `INLABS_EMAIL` and `INLABS_PASSWORD`.

Without them, the gazette is skipped and everything else works.

### 4. First update

1. In **Actions > Update base**, click **Run workflow** and choose `all`.
2. If the texts changed, pull requests are opened: one for the reform, one for local taxes.
3. Compare a few articles with the official source and merge.
4. Run `git pull`.

**Publish MCP** also starts after this run and after the merge. It fails until you finish part 2. That is expected.

## Part 2: Cloudflare

Run the commands from the project folder.

### 5. Create the database

```bash
npx wrangler@4.177.0 login
npx wrangler@4.177.0 d1 create tax-reform-base
```

Copy the `database_id` it prints and replace the one in `wrangler.jsonc`. If it offers to add the configuration for you, answer no. The id is not a secret.

### 6. Publish the texts and the server

```bash
npm run publish-index
npx wrangler@4.177.0 deploy
```

The first publication sends everything and takes a few minutes. Later ones send only what changed. If it fails, read the error before trying again: the free plan limits how many rows can be written per day.

On your first Worker, Cloudflare asks for a `workers.dev` subdomain. It is the name of your whole account, so use your own name, not the project's.

The address looks like this:

```
https://tax-reform-base.YOUR-SUBDOMAIN.workers.dev/mcp
```

### 7. Protect it with a token

Create a token and save it in your password manager:

```bash
openssl rand -hex 32
```

Run this line alone, paste the token and press Enter. Nothing is shown:

```bash
read -s TOKEN
```

Send it to Cloudflare:

```bash
printf %s "$TOKEN" | npx wrangler@4.177.0 secret put MCP_TOKEN
```

Wait a few seconds and test, with your address:

```bash
curl -s -X POST https://tax-reform-base.YOUR-SUBDOMAIN.workers.dev/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"coverage","arguments":{}}}' | head -c 600
```

You should see `## Federal` and a list of laws.

## Part 3: automatic publishing

### 8. Create the Cloudflare API token

1. Open https://dash.cloudflare.com/profile/api-tokens and click **Create Token**.
2. Choose **Start from scratch**, then **Start with an Account policy**.
3. Select your account and only these two permissions: **D1: Edit** and **Workers Scripts: Edit**.
4. Leave the IP filter empty, create the token and copy it. It is shown only once.

### 9. Save it on GitHub

In **Settings > Secrets and variables > Actions**, create two repository secrets:

- `CLOUDFLARE_API_TOKEN`: the token from step 8
- `CLOUDFLARE_ACCOUNT_ID`: your account id. `npx wrangler@4.177.0 whoami` shows it

### 10. Turn it on

```bash
git add wrangler.jsonc
git commit -m "Use my database"
git pull --rebase && git push
```

The push starts **Publish MCP**. You can also start it with **Run workflow**. With nothing new, the step **Publish the index** shows `0 new or changed`.

## Part 4: Claude

### 11. Add the connector

1. Open https://claude.ai/customize/connectors and add a custom connector.
2. Enter your address, with `/mcp` at the end.
3. Sign-in method: **No sign-in**.
4. Click **Add extra header**, choose `authorization` and enter `Bearer`, a space and your `MCP_TOKEN`.
5. Add it. The warning about credentials is expected: the header is the credential.

The header cannot be edited later. If you got it wrong, remove the connector and add it again.

In a new chat, ask: *Qual o limite de receita do MEI e o que mudou?* The answer should cite the law, the amendment and the date of the last check.

## Day to day

- The reform is checked every day at 6:17 a.m. and local taxes on Mondays at 6:47 a.m., Fortaleza time.
- **Merge the pull requests.** Until you do, Claude keeps seeing the previous text.
- Read what arrives in `updates/`, fill in `affects` and set `reviewed: true`.
- Run `npm run status` after a `git pull` to see what is late, missing or waiting for review.

## Problems

| Message | What to do |
| --- | --- |
| `GitHub Actions is not permitted to create or approve pull requests` | Step 2 |
| `Authentication error [code: 10000]` in Publish MCP | The value of `CLOUDFLARE_API_TOKEN` is wrong or lacks **D1: Edit**. Redo step 8. It is not the `MCP_TOKEN` |
| `Unauthorized` | The token sent is not the one saved. Redo step 7. In Claude, check the word `Bearer` |
| `INLABS rejected the login` | Fix the INLABS secrets |
| `searches found the right text` with less than 20 of 20 | An update made a search lose an article. Nothing was published and the previous version stays online. Run `npm run eval` to see which one |
| Push rejected | The robot commits to `main`. Run `git pull --rebase && git push` |
| `MANUAL` | Scanned PDF or a source with no automatic download. See `--file` in the README |
| `the text shrank too much` | The page may be broken. Check the source. If the change is real, run that source with `--force` |

To replace the `MCP_TOKEN`, repeat step 7 and add the connector again. The old one stops working at once.

Do not require pull requests or status checks on `main`: the robot pushes the daily check directly to it.
