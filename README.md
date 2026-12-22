<p align="center">
  <img src="assets/hero.svg" alt="m365-copilot-api: your Microsoft 365 Copilot seat, in your terminal and in the coding agent you already use" width="100%">
</p>

<p align="center">
  <a href="https://github.com/andyzengmath/m365-copilot-api/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/andyzengmath/m365-copilot-api/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="Node 22 or later" src="https://img.shields.io/badge/node-%E2%89%A522-339933?logo=nodedotjs&logoColor=white">
  <img alt="macOS, Linux and Windows" src="https://img.shields.io/badge/macOS%20%C2%B7%20Linux%20%C2%B7%20Windows-555">
  <img alt="Agent skill for Claude Code, Codex, GitHub Copilot, Cursor and pi" src="https://img.shields.io/badge/agent%20skill-Claude%20Code%20%C2%B7%20Codex%20%C2%B7%20Copilot%20%C2%B7%20Cursor%20%C2%B7%20pi-7c3aed">
</p>

<h3 align="center">If your company has Microsoft 365 Copilot, you already have GPT-6.3 Astra, Claude Opus 5.5 and Copilot's own agents. This puts them in your terminal, and in your coding agent.</h3>

<p align="center">
  <a href="#quickstart">Quickstart</a> ·
  <a href="#what-you-can-do">What you can do</a> ·
  <a href="#models">Models</a> ·
  <a href="#costs-and-limits">Costs</a> ·
  <a href="docs/usage.md">Full docs</a>
</p>

<p align="center">
  <img src="assets/demo.svg" alt="Terminal replay of real sessions: GPT-6.3 Astra answers a question, Claude Opus 5.5 finds four bugs in a diff, and Cowork's agent builds a PowerPoint slide" width="100%">
</p>

## Why

- **Models you already have.** GPT-6.3 Astra, Claude Opus 5.6 and 5.5, Fable and Sonnet 5.6, on your work account.
  No API keys to buy, store or rotate.
- **A second model for your coding agent.** One command teaches Claude Code, Codex, GitHub Copilot, Cursor or
  pi when to ask another model, hand off a review, or start a long task.
- **Copilot's agents, from a script.** Cowork researches, browses the web and writes real Word, Excel and
  PowerPoint files. Code reviews your change against your own review checklist.
- **Built for the shell.** The answer on stdout, progress on stderr, `-o json` for scripts, exit codes that
  mean something, and `--dry-run` to see every request before it's sent.

## One command, one finished slide

<table>
<tr>
<td width="56%"><img src="assets/cowork-slide.jpg" alt="The slide Cowork made: 'CAP theorem: pick two of three', with a triangle diagram of consistency, availability and partition tolerance"></td>
<td>

```sh
m365-copilot-api agent run \
  "Make a one-slide PowerPoint deck
   named cap-theorem.pptx that explains
   the CAP theorem with a simple
   triangle diagram." \
  --download ./out --rm
```

Cowork's agent loaded its PowerPoint skill, generated the background art, previewed the slide, fixed the
layout and ran its own quality checks, then saved `cap-theorem.pptx` to `./out`.

**7 minutes · 26 tool calls · 186 credits.** Not touched by hand.

</td>
</tr>
</table>

## How it works

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 360}}}%%
flowchart TB
    you(["You, in a terminal"])
    agent(["Your coding agent<br/>Claude Code · Codex · Copilot · Cursor · pi"])
    account[("Your work account<br/>signed in once")]
    cli["<b>m365-copilot-api</b><br/>CLI + agent skill"]

    subgraph m365[" "]
        direction LR
        chat["<b>Copilot Chat</b><br/>GPT-6.3 Astra · Claude Opus 5.5<br/>Fable · Sonnet 5.6"]
        cowork["<b>Copilot Cowork agent</b><br/>research · web<br/>Word · Excel · PowerPoint"]
        code["<b>Copilot Code agent</b><br/>code reviews · coding tasks"]
    end

    onedrive[("Your OneDrive<br/>the files a task makes<br/>agent download fetches them")]

    you -->|"generate · review · agent run"| cli
    agent -->|"SKILL.md: when and how"| cli
    account -.->|"cached sign-in"| cli
    cli -->|"generate · image"| chat
    cli -->|"agent run · analyze"| cowork
    cli -->|"review"| code
    cowork -->|"saves documents"| onedrive

    classDef tool fill:#1f3a8a,stroke:#5b80f0,color:#ffffff
    classDef surface fill:#24407f,stroke:#5b80f0,color:#ffffff
    classDef store fill:#3a3f55,stroke:#8b949e,color:#ffffff
    classDef actor fill:#f5a623,stroke:#b47400,color:#1b1300
    class cli tool
    class chat,cowork,code surface
    class account,onedrive store
    class you,agent actor
    style m365 fill:transparent,stroke:#5b80f0,stroke-width:2px
```

There's no server to keep running. Chat requests go out from the CLI itself, and Cowork and Code requests go
straight to Copilot's agent runtime, all with the sign-in you set up once for
[m365-copilot-proxy](https://github.com/cramt/m365-copilot-proxy), cached and refreshed for you.

## Quickstart

1. **Sign in once.** Follow [m365-copilot-proxy's sign-in setup](https://github.com/cramt/m365-copilot-proxy#authentication);
   this CLI reuses its cached token.
2. **Install** (Node 22+ and pnpm 10):

   ```sh
   git clone --recursive https://github.com/andyzengmath/m365-copilot-api
   cd m365-copilot-api && pnpm install && pnpm build
   ln -s "$PWD/dist/cli.mjs" ~/.local/bin/m365-copilot-api    # on Windows, see docs/install.md
   ```

3. **Ask, then teach your agent:**

   ```sh
   m365-copilot-api generate "Explain the CAP theorem in two sentences"
   m365-copilot-api install-skill --global     # Claude Code, Codex, GitHub Copilot, Cursor, pi, …
   ```

## What you can do

| You want to… | Run |
|---|---|
| Ask a frontier model | `m365-copilot-api generate "…"` |
| A second opinion on your diff | `git diff \| m365-copilot-api generate "Review this for bugs" --stdin -m claude-opus-5.5` |
| A full code review, with your checklist | `m365-copilot-api review main...HEAD` |
| Ask about a PDF, spreadsheet or deck | `m365-copilot-api analyze -i contract.pdf "List the termination clauses"` |
| Have a document made | `m365-copilot-api agent run "Turn sales.csv into summary.docx" -i sales.csv --download .` |
| Draw a picture | `m365-copilot-api image "Isometric icon of a cloud database"` |
| Script any of it | add `-o json`; `--dry-run` prints the requests without sending them |

Every command has `--help`, and `m365-copilot-api --usage` prints the whole command surface as JSON for
agents. Details: [docs/usage.md](docs/usage.md).

## Models

**Chat** (`generate`, `image`):

| Model | Reasoning effort | What a turn spends |
|---|---|---|
| `gpt-6.3-astra` · **default** | low → max (xhigh by default) | Copilot credits |
| `claude-fable` | low → max | Copilot credits |
| `claude-opus-5.5` | — | 1 of 40 a day |
| `claude-sonnet-5.6` | — | 1 of 80 a day |
| `gpt-6.2-astra` | — | Copilot credits |
| `gpt-6.2-sol` | — | 1 of 40 a day |
| `gpt-5.5-think-deeper` | — | nothing extra |

**Cowork and Code** (`agent run`, `analyze`, `review`) run what Copilot's agent runtime lists: today GPT-6.3
Astra (the default), Opus 5.6, Opus 5.5, Sonnet 5.6 and GPT-6.2 Sol, and GPT-6.3 Astra, Opus 5.5 and GPT-6.2
Sol also come in a Fast variant at twice the credits (`-m opus-5.6` picks Opus 5.6). Effort goes from low to
max (GPT-6.2 Sol stops at xhigh), xhigh by default, and every turn spends Copilot credits. On Chat, Opus is
still 5.5, and `claude-sonnet-5.5` reaches Sonnet 5.6 too, as Microsoft swapped the model behind it.

The Claude and GPT-6.x models need a premium Copilot seat. What M365 offers changes, and
`m365-copilot-api models --live` asks it what your account has right now.

## For your coding agent

`m365-copilot-api install-skill --global` writes a `SKILL.md` for Claude Code, Codex, GitHub Copilot, Cursor,
pi, Gemini CLI, opencode and amp. It tells the agent what each command is for, what it costs and how to read
the output, so a request like these is enough:

> *"Ask Opus to review my staged changes."*
>
> *"Have Copilot's Cowork agent turn data.xlsx into a one-page Word summary."*

The agent picks the command, runs it and reads the result back.

## Costs and limits

- **Chat** turns come with your seat, except on the models the web app marks as using Copilot credits
  (GPT-6.3 Astra, GPT-6.2 Astra, Fable) and the few with a small daily allowance (Opus 5.5, Sonnet 5.6,
  GPT-6.2 Sol).
- **Cowork and Code** turns all spend Copilot credits. Real runs: a CSV summary 16, a Word document 61,
  the slide above 186, a code review 220 to 265. Even a one-word reply in a new conversation costs about 36,
  for the runtime's own instructions. `m365-copilot-api whoami` shows what's left this month.
- **One call at a time.** M365 throttles conversations started per hour, so don't fire them off in parallel.
- The runtime's agent can't see your disk: attach what it needs with `-i`. More in
  [docs/usage.md](docs/usage.md#limits).

## FAQ

**Is this official?** No. It's a community project, not affiliated with or endorsed by Microsoft. It talks to
the same Microsoft 365 Copilot services as the web app, as you, with your own sign-in, so it can break when
Microsoft changes them. Make sure your organization is fine with it.

**Where does my data go?** To Microsoft 365, under your account, as when you use Copilot in the browser. Files
you attach to Cowork or Code are copied into a task folder in your OneDrive, as the web app does. Nothing goes
anywhere else.

**Do I need the proxy running?** No. Only its one-time sign-in setup is shared; the CLI runs the rest itself.

**Does it work on Windows?** Yes. Install a plain copy with `node scripts/install.mjs` and add the shims in
[docs/install.md](docs/install.md#windows).

**Sign-in stopped working (exit code 3), on a Mac for example?** The CLI reuses the sign-in cached in
`~/.config/opencode-m365` and refreshes it silently. When the cached session can't be refreshed (it expired
after a while unused, your password changed, or a Conditional Access policy wants you to sign in again), it
signs in again in a browser: on its own with a `secrets.json` that holds a TOTP seed, or by hand in a visible
window when `M365_ENABLE_INTERACTIVE_APPROVAL=1` is set. With neither it stops with exit code 3. On a Windows
PC whose Chrome signs in with the Windows account (Intune single sign-on, with `CHROMIUM_PATH` pointing at
Chrome), that window finishes on its own; on a Mac the CLI's browser has no such sign-on, so there you sign in
once by hand. To see what failed:

```sh
m365-copilot-api whoami -d --agent-mode; echo "exit $?"
grep -E "silent failed|AADSTS|No token|invalid_grant|interaction_required" ~/.config/opencode-m365/debug.log | tail -5
```

| The log says | Do this |
|---|---|
| `invalid_grant`, `interaction_required`, `AADSTS700082` (expired), `AADSTS50173` (password changed), `AADSTS70043` (sign-in frequency) | Sign in once by hand: `M365_ENABLE_INTERACTIVE_APPROVAL=1 m365-copilot-api whoami`. It refreshes silently again afterwards. |
| `AADSTS53000` (device not compliant) or `AADSTS53003` (blocked by Conditional Access) | A policy blocks this sign-in, and the CLI's browser can't satisfy it (it can't show the device is compliant). Enroll the machine (Company Portal), or run the CLI on one the policy allows. |
| Chat works, but Cowork, Code and `analyze` fail (`No token for the Copilot agent runtime`) | The same one-time sign-in by hand gets the runtime's token too. |

**How do I check that every mode works?** Run each once; the credits are from a run with the default models:

```sh
m365-copilot-api whoami && m365-copilot-api models --live   # sign-in, budget and catalogs: free
m365-copilot-api generate "Reply OK"                        # Chat
m365-copilot-api generate -b cowork "Reply OK"              # Cowork: about 36 credits
m365-copilot-api generate -b code "Reply OK"                # Code: about 36 credits
m365-copilot-api image "A red dot on white"                 # the image tool
```

`analyze -i <file>` (about 9 credits for a one-line file) checks the upload to OneDrive, and
`review --effort low` (about 80) and `agent run` (about 10) the other runtime paths.

**What if I don't have a premium seat?** The Claude and GPT-6.x models need one. Pass `-m gpt-5.5-think-deeper`
for a Chat model that doesn't.

## Documentation

- [docs/install.md](docs/install.md): install, Windows, the agent skill, updating
- [docs/usage.md](docs/usage.md): every command, output and exit codes, code review, models and effort, costs, limits
- [m365-copilot-proxy](https://github.com/cramt/m365-copilot-proxy): the OpenAI-compatible proxy this builds on, and its notes on the Microsoft 365 Copilot API

## Credits

Built on [m365-copilot-proxy](https://github.com/cramt/m365-copilot-proxy) (sign-in, transports, model
routing), and shaped after Google's [gemini-api-cli](https://github.com/google-gemini/gemini-api-cli).

If it saves you time, a ⭐ helps other people with a Copilot seat find it.

## License

[MIT](LICENSE)