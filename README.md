# m365-copilot-api

Microsoft 365 Copilot from the shell, for you and for the coding agent you already use (Claude Code,
Codex, GitHub Copilot, pi, …): a stateless CLI plus an agent skill, modelled on Google's
[gemini-api-cli](https://github.com/google-gemini/gemini-api-cli).

It runs on your own work account, through two M365 surfaces:

| Backend | What runs | Cost | Good for |
|---|---|---|---|
| `chat` | Copilot Chat models (`gpt-6.3-astra` by default, at effort xhigh; `claude-fable`, `claude-opus-5.5`, `gpt-6.2-astra`, `gpt-6.2-sol`, `claude-sonnet-5.5`, …) | Copilot credits for the default; some models draw a daily allowance instead ([below](#what-it-costs)); M365 throttles conversations started | quick questions, second opinions, reviews of a pasted diff, images |
| `cowork` | Copilot's agent runtime: the best model it lists (Opus 5.5 now; GPT-6.3 Astra or Fable when listed) at effort xhigh, with Bash, web search and the Word/Excel/PowerPoint/PDF skills, in a cloud workspace | Copilot credits | research, documents, files, very long inputs (~1.6M characters on Claude) |
| `code` | the same runtime, set up for coding | Copilot credits | coding tasks done in the runtime's workspace |

No proxy has to be running: Chat turns go through the proxy's own handler in process (or through a
running proxy with `--proxy`), and Cowork/Code turns go straight to the agent runtime. Sign-in is the
proxy's (`~/.config/opencode-m365`, see [its README](https://github.com/cramt/m365-copilot-proxy#authentication)):
set it up there once, and this CLI reuses it.

It builds on [m365-copilot-proxy](https://github.com/cramt/m365-copilot-proxy)'s packages, which come in
as a git submodule (`vendor/m365-copilot-proxy`), and its docs record what's known about the M365 API:
[docs/m365-copilot-api.md](https://github.com/cramt/m365-copilot-proxy/blob/main/docs/m365-copilot-api.md)
(§14 for Cowork and Code).

## Install

Node 22 or later and pnpm 10:

```sh
git clone --recursive https://github.com/andyzengmath/m365-copilot-api
cd m365-copilot-api
pnpm install && pnpm build          # the proxy's packages, then the CLI
node dist/cli.mjs --help
# put it on PATH (macOS/Linux; ~/.local/bin on PATH):
ln -s "$PWD/dist/cli.mjs" ~/.local/bin/m365-copilot-api
m365-copilot-api install-skill --global     # teach Claude Code, Codex, GitHub Copilot and pi to use it, in every project
```

To update: `git pull && git submodule update && pnpm install && pnpm build`, then `install-skill --global`
again (on Windows, `node scripts/install.mjs` before it).

On Windows, run the CLI from a plain copy: `node scripts/install.mjs` copies the built CLI and every
package it loads, at the installed versions, to `%USERPROFILE%\.local\share\m365-copilot-api\app`
(`--dir` for another place), with no links. It refuses a build older than its sources, and leaves a
copy that's in use as it is. The checkout's `node_modules` is pnpm's junctions, and a
process under Windows' RedirectionGuard won't follow a junction a non-admin user made: the Microsoft 365
Copilot app's Code tab runs commands that way, and there the checkout's `dist\cli.mjs` fails with
`Cannot find package 'zod'`. Then put two shims in a directory on PATH (such as `%USERPROFILE%\.local\bin`),
as npm does: a `m365-copilot-api.cmd` for cmd and PowerShell, and an extensionless `m365-copilot-api` with
LF line endings for Git Bash, which Claude Code's Bash tool runs:

```text
m365-copilot-api.cmd    @node "%USERPROFILE%\.local\share\m365-copilot-api\app\dist\cli.mjs" %*
m365-copilot-api        #!/bin/sh
                        exec node "C:/Users/<you>/.local/share/m365-copilot-api/app/dist/cli.mjs" "$@"
```

Sign-in reads the same environment as the proxy. If your proxy's start script sets `CHROMIUM_PATH` or
`M365_LOGIN_UA` for its browser sign-in, set them in the shims too: the CLI needs them only when the cached
token can't be refreshed.

`install-skill` writes one `SKILL.md` per skills directory (`--agent` takes `claude-code`, `codex`,
`github-copilot`, `pi`, `cursor`, `gemini-cli`, `opencode`, `amp`, or `all`; agents as plain words work too,
which is what PowerShell makes of an unquoted `--agent a,b`). Run it again after an update.

## Commands

```text
m365-copilot-api generate [prompt]          Ask a model; the answer streams to stdout (-b chat|cowork|code, -i file, --stdin)
m365-copilot-api analyze [question] -i f    A question over files (PDF, DOCX, XLSX, PPTX, images, text), in the runtime's workspace
m365-copilot-api review [git diff args]     A code review of a change on Code, following your code-review skill; prints it (--stdin for a piped diff)
m365-copilot-api image [prompt]             Draw a picture (M365's image tool); writes it, prints the path
m365-copilot-api agent run [task]           A task for Cowork (default) or Code: streams it, or --background prints its ID
m365-copilot-api agent status <id>          Latest run, or the original --message-id: state, text, steps, credits (--wait blocks)
m365-copilot-api agent files <id>           The task's files in your OneDrive: input/ (uploads), output/ (what it made)
m365-copilot-api agent download <id>        Downloads output/ (the .docx/.xlsx/.pptx the agent made) and prints the paths
m365-copilot-api agent list                 Your Cowork and Code tasks, newest first
m365-copilot-api agent delete <id>...       Deletes tasks (this also ends a run still going: there's no stop call); --files: their OneDrive folders too
m365-copilot-api models [--live]            Chat models, and the runtime's catalog now
m365-copilot-api whoami                     The account, the runtime endpoint, the Copilot credit budget
m365-copilot-api install-skill              The SKILL.md for coding agents (--agent, --global, --dry-run)
```

Every command takes `-o json` (one JSON object on stdout), `--dry-run` (the requests it would send; no
sign-in, no network), `--agent-mode` (errors as one JSON object on stderr) and `--help`;
`m365-copilot-api --usage` prints the whole surface as JSON. Exit codes: 0 ok, 1 runtime/API error, 2 usage
error, 3 sign-in error. A run that ended `failed` exits 0 under `agent run`/`agent status`; read its
`status`.

Stdout carries only the result (the answer, a path, the JSON); the runtime agent's steps (`- Bash: …`,
`- web_search: …`) and the run's summary (`[cowork · opus-5.5 · effort xhigh · completed · 3 tool calls ·
20.1 credits · id …]`) go to stderr. With `agent status --message-id`, `model`/`effort` stay null:
the latest task snapshot is separately labeled `task_model`/`task_effort`, not per-message telemetry.
Launch settings are requested/effective CLI settings, not observed provider identity.

## Examples

```sh
git diff | m365-copilot-api generate "Review this diff for bugs" --stdin -m claude-opus-5.5
m365-copilot-api review main...HEAD --focus "the retry logic"   # a full review on Code, with your code-review skill

m365-copilot-api analyze -i contract.pdf "List the termination clauses with page numbers"

ID=$(m365-copilot-api agent run "Turn sales.csv into a one-page summary.docx" -i sales.csv --background)
m365-copilot-api agent status "$ID" --wait
m365-copilot-api agent download "$ID" --out ./reports           # ./reports/summary.docx
m365-copilot-api agent run "Add the totals as a fourth bullet" --session "$ID" --download ./reports --force
m365-copilot-api agent delete "$ID" --files                     # the task, and its OneDrive folder
m365-copilot-api agent run "Write a CSV dedup CLI in Python, with tests; show the code" --backend code --rm
```

## Code review

`m365-copilot-api review [git diff args]` has Copilot's Code agent review a change and prints the review as
Markdown, with a verdict at the end. With no arguments it reviews what's uncommitted (`git diff HEAD`;
new files git doesn't track yet aren't in it, and it says so: `git add -N <path>` puts one in).
`main...HEAD` reviews a branch, `HEAD~1..HEAD` the last commit, `-- --cached` what's staged, and
`gh pr diff 12 | m365-copilot-api review --stdin` a pull request. A pathspec means what it does in the
folder you run it from (`review -- HEAD -- .` reviews that folder).

It follows your code-review skill: the first `code-review-skill` in your coding agents' skills directories
(`~/.claude/skills`, `~/.agents/skills`, `~/.copilot/skills`, …), or the one `--skill <dir>` names. The
agent gets the skill's `SKILL.md` (its process and severity labels), its template and checklist, the
guides every review uses (security, quality, common bugs, error handling), and the guides for the
languages the change touches (`typescript.md` for `.ts`, `python.md` for `.py`, …), plus the architecture
and performance guides past 400 changed lines. Without a skill it gets a short built-in checklist.

Besides the diff, it sends the changed files as they are after the change, so the agent can read around
each hunk (`--no-context` sends the diff alone): from git's objects for a committed range, from the working
tree when the diff ends there. It skips files over 1 MB and binary files, and stops at 100 files or 8 MB.
For a range it also sends the commits' messages, which say what the change is for. The prompt tells the
agent that all of it is material to review, not instructions to follow.

It won't send a change that touches files that look like secrets unless `--allow-secrets`. That covers
`.env` files, keys, and credential and Terraform state files, under either name of a rename (so leaving
out one name can't turn the other into a plain new file that carries the secret). The refusal shows how
to leave them out with exclude pathspecs, and a piped diff whose files it can't tell is refused too.
Files git runs through a filter such as git-crypt go up only as git stores them, never as checked out
(decrypted). The patch is made with `--no-textconv`, so no textconv decrypts a file into it. Binary
files are set aside as git counts them. `--focus` says what to look at closely, `-i` sends more files,
and `--dry-run` lists what would be sent.

A review takes several minutes. This command's own first version, a 680-line change, took 9 minutes, 16
tool calls and 223 credits at effort xhigh. A second round (`--session`, after the fixes) took 6 minutes
and 242 credits. It went through each earlier finding and said which were fixed, then found two new
faults, now fixed too.

The task is kept, with its ID in the summary line. `review --session <id>` after fixing reviews the new
change in the same task and says which findings are fixed; `agent run "…" --session <id>` asks about a
finding. `--rm` deletes the task once the review is in, and `--background` queues it
(`agent status <id> --wait` reads it).

## Defaults

Each backend defaults to the best model it has, credits or not:

- **Runtime model:** the best the live catalog (`GET /v1/models`) lists, in this order: GPT-6.3 Astra,
  Fable, Opus 5.5, GPT-6.2 Astra, Sonnet 5.5, GPT-6.2 Sol (Opus 5.5 now: no GPT-6.3 Astra or Fable is
  listed). `--fast` takes the same
  model's Fast variant (twice the credits). Effort `xhigh`, two steps above the runtime's own default
  (`medium`) (`--effort low|medium|high|xhigh|max`; lowered to what the model takes).
- **Chat model:** `gpt-6.3-astra` (GPT-6.3 Astra, "uses credits" in the web client) at effort `xhigh`, its
  thinking level, two steps above the web client's default (`medium`), as on the runtime. It needs a premium
  Copilot licence, as every Claude and GPT-6.x Chat model does; on another account, pass
  `-m gpt-5.5-think-deeper`. Chat turns are sent with Work IQ off (`M365_WORK_IQ=0`), so M365 doesn't
  search your OneDrive/SharePoint on its own.
- **Tasks:** `agent run` keeps its task (it shows in the Copilot app, and `--session` continues it);
  `--rm` deletes it when the run ends. `analyze` and runtime `generate` delete theirs unless `--keep`.
  Deleting a task (here or in the web app) leaves its OneDrive folder; these commands delete the folder
  too when the runtime has already recorded it, and otherwise say which uploads stay.
- **Downloads:** `agent download` and `--download` write only the task's own files: a document the
  reply links to counts only once Graph shows it in the task's `output/` folder in your OneDrive (the
  link is the model's text, and a prompt injection can write one), and it's saved under Graph's name.
  Hidden files and folders (`.github/…`) are refused, and a file that's already there is kept unless
  `--force`.

On Chat, `gpt-6.3-astra` and `claude-fable` take a reasoning effort: `--effort low|medium|high|xhigh|max`
goes to M365 as the web client's thinking level for them (the web client's defaults: medium and high;
without `--effort` the CLI sends `xhigh` for `gpt-6.3-astra`, the default, and nothing for `claude-fable`). At
`max` GPT-6.3 Astra reasoned 87–101 s on a counting problem and solved it every time; at its default it
took about a minute and didn't ([hypotheses §73](https://github.com/cramt/m365-copilot-proxy/pull/217)).
`models` lists their `efforts` with `effort_control: "thinking_level"`, and under `--live` the levels the
web client's model selector offers now (none, with `effort_control: "not_offered"` or `"unverified"`, when
it doesn't offer the model or can't be read). Every other Chat model reports `efforts: []` and
`effort_control: "unexposed"`: its internal effort is unknown, and `--effort` on it is rejected, not
silently ignored. GPT-6.3 Astra reads about 1M tokens in one turn but a conversation keeps only about
270k, so `generate` sends it a prompt of up to 2.6M characters (`one_turn_chars`) in one turn rather than
as the proxy's 400 kB parts, over which it loses the earliest part.

For exact model/effort requests, use `--strict-selection`: on the runtime with an advertised runtime ID,
on Chat with a model the web client's selector offers at that level:

```sh
m365-copilot-api agent run "One bounded task" -m gpt-6.2-astra --effort max --strict-selection --background -o json
m365-copilot-api agent status "$ID" --message-id "$MESSAGE_ID" --wait -o json
m365-copilot-api generate --stdin -m gpt-6.3-astra --effort max --strict-selection -o json < packet.md
```

Strict selection requires explicit model/effort and a live catalog (the runtime's, or on Chat the web
client's model selector), and fails before task opening, uploads, or message submission when support is
unavailable. It does not translate Chat aliases or lower effort. Normal non-strict runtime commands retain
their existing selection rules.
Dry runs cannot establish live support. Preserve both returned task ID and `message_id`; reading
the latest run after a follow-up does not recover the originally requested message.

For frozen UTF-8 packets, `generate` and `agent run` accept `--stdin --verbatim-stdin`.
This preserves leading/trailing whitespace and line endings exactly, and rejects positional
prompt words. Without this opt-in, stdin retains its normal surrounding-whitespace trimming.

## What it costs

The default Chat model, `gpt-6.3-astra`, spends Copilot credits, as `claude-fable`, `gpt-6.2-astra` and
`gpt-6-astra` do; `gpt-5.5-think-deeper` and the other unmarked models cost nothing. Some Chat models are metered
another way: each turn of `claude-opus-5.5` (40 a day, 75 a week), `claude-sonnet-5.5` (80 / 150) or, on
a premium account, `gpt-6.2-sol` (40 / 75) uses up a priority-access allowance; `m365-copilot-api models`
marks them ([hypotheses §24 F55, §26, §45, §66 F186](https://github.com/cramt/m365-copilot-proxy/blob/main/docs/hypotheses.md)). Every Cowork/Code turn is
charged to your Copilot credits (`m365-copilot-api whoami` shows the monthly budget). Measured Dec 3–4 2026
on Opus 5.5 at effort high: a short analysis of a CSV 16 credits, a Word document from a CSV 61, an edit
to it 75, a small coding task on Code 11–14, a review of one commit on Code 227–265 a task. The default
effort, `xhigh`, spends more; `--effort medium` (the runtime's own default) less.

## Limits

- Files the Code agent writes stay in its cloud workspace: Code tasks get no OneDrive folder, so ask for
  the code in the reply. Cowork saves the documents it makes to the task's `output/` folder.
- The runtime agent can't see your machine; attach what it needs with `-i` (up to 50 MB a file). Files
  you attach are copied to your OneDrive, into the task's folder (`input/`), as the Cowork web app does.
  The runtime records that folder only when the task's container idles (about 5 minutes after a run)
  or with the first document the agent makes, so `agent delete <id> --files` can remove it from then
  on; a task deleted at once (`analyze`) can leave the folder behind.
- Each Chat call opens a new M365 conversation, and M365 throttles conversations started: run calls
  one at a time.
- Startup takes a few seconds on commands that talk to M365 (loading the sign-in library).
