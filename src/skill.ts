import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { usageError } from "./errors.js";

// The agent skill: a SKILL.md that teaches a coding agent to drive m365-copilot-api. It
// ships inside the CLI, so `install-skill` works offline and matches the
// version, as gemini-api's does.

export const SKILL_NAME = "m365-copilot-api";

export const SKILL_MD = `---
name: m365-copilot-api
description: Use Microsoft 365 Copilot from the shell with m365-copilot-api. Use for a second model's opinion or review (GPT-6.3 Astra on Copilot Chat by default; Claude Fable, Opus 5.5, GPT-6.2 Sol and Astra with -m), a full code review of a change by Copilot's Code agent following the user's code-review skill (review), long tasks delegated to Copilot's Cowork/Code agent (GPT-6.3 Astra at effort xhigh by default, Opus 5.6 with -m opus-5.6, in a cloud workspace with Bash, web search and Word/Excel/PowerPoint/PDF skills), questions over attached files (PDF, DOCX, XLSX, PPTX, images), very long inputs (~1.6M characters in one Cowork turn), and image generation.
---

\`m365-copilot-api\` runs Microsoft 365 Copilot from the shell with the user's own work account: Chat models, and the Cowork / Code agent runtime. It is stateless on this machine; the runtime keeps a task's history on the server, so a follow-up names the task's ID.

## Which backend

| Backend | What it is | Cost | Use for |
|---|---|---|---|
| \`chat\` (default for \`generate\`) | Copilot Chat models: \`gpt-6.3-astra\` (default, at effort xhigh), \`claude-fable\`, \`claude-opus-5.5\`, \`gpt-6.2-astra\`, \`gpt-6.2-sol\`, \`claude-sonnet-5.6\`… | Copilot credits for \`claude-fable\`, \`gpt-6.3-astra\` and \`gpt-6.2-astra\`; each \`claude-opus-5.5\`, \`claude-sonnet-5.6\` or \`gpt-6.2-sol\` turn uses up one of the user's few a day (Opus: 40). M365 throttles conversations started per hour | Quick questions, second opinions, reviews of a pasted diff |
| \`cowork\` (default for \`agent run\`, \`analyze\`) | Copilot's agent runtime: the best model it lists (GPT-6.3 Astra now; else Fable, Opus 5.6, Opus 5.5) at effort xhigh, with Bash, web search, Office document skills, in a cloud workspace | Copilot credits from the user's monthly budget | Multi-step research, documents, long inputs, file attachments |
| \`code\` (default for \`review\`) | The same runtime set up for coding | Copilot credits | Code reviews of a change; coding tasks done in the runtime's own workspace |

Each \`m365-copilot-api\` call on Chat starts a new M365 conversation, and M365 throttles conversations started, so run calls one at a time and don't loop them. The runtime's agent works in its own cloud workspace: it can't see or change files on this machine; attach what it needs with \`-i\`.

On Chat, only \`gpt-6.3-astra\` and \`claude-fable\` take a reasoning effort: \`--effort low|medium|high|xhigh|max\` goes to M365 as the web client's thinking level for them (the web client's defaults: medium and high). Without \`--effort\`, \`gpt-6.3-astra\` (the default) runs at xhigh, as the runtime does, and \`claude-fable\` at its own default. Their \`models\` rows say \`effort_control: "thinking_level"\` and list \`efforts\`; under \`--live\` those are the levels the web client's model selector offers now (none, with \`effort_control: "not_offered"\` or \`"unverified"\`, when it doesn't offer the model or couldn't be read). Every other Chat model says \`effort_control: "unexposed"\` and \`efforts: []\`: its internal effort is unknown, not \`max\`, and \`--effort\` on it is rejected rather than ignored. \`gpt-6.3-astra\` reads about 1M tokens in one turn (\`one_turn_chars\`), and \`generate\` sends a prompt up to that in one turn; a conversation keeps only about 270k tokens.

For exact selection, pass the exact model with \`-m\`, \`--effort\` and \`--strict-selection\`. On the runtime this does not translate Chat aliases; it requires live advertised support and fails before opening/uploading/sending a task if the catalog or effort is missing. On Chat it requires the web client's live model selector to offer the model at that level. Normal commands can still translate aliases and lower unsupported runtime effort. A dry run never verifies live capability.

For checksummed UTF-8 packets, use \`--stdin --verbatim-stdin\` with \`generate\` or \`agent run\`. It preserves leading/trailing whitespace and line endings, and requires stdin without a positional prompt. Normal stdin behavior still trims surrounding whitespace.

## Commands

\`\`\`text
m365-copilot-api generate [prompt] [-m model] [--backend chat|cowork|code] [-i file]... [--system text] [--stdin] [--effort level] [--strict-selection]
m365-copilot-api analyze [question] -i file [-i file]...          # files to the runtime's workspace; PDF, DOCX, XLSX, PPTX, images, text
m365-copilot-api review [git diff args] [--stdin] [--focus text] [--session id]   # a code review on Code, following the code-review skill; prints it
m365-copilot-api image [prompt] [--orientation landscape|portrait|square] [--out path]   # writes the picture, prints its path
m365-copilot-api agent run [task] [--backend cowork|code] [-i file]... [--background] [--session id] [--download dir [--force]] [-m model] [--effort level] [--strict-selection]
m365-copilot-api agent status <id> [--wait] [--message-id id]    # latest run, or one exact bound message
m365-copilot-api agent files <id>                                # the task's files in the user's OneDrive: input/ uploads, output/ results
m365-copilot-api agent download <id> [file]... [--out dir] [--force]   # downloads output/ (e.g. the .docx/.xlsx/.pptx it made), prints paths
m365-copilot-api agent list [--limit n]                          # the user's Cowork/Code tasks, newest first
m365-copilot-api agent delete <id> [--files]                     # deletes the task (ends a run still going); --files: its OneDrive folder too
m365-copilot-api models [--live]                                 # Chat models and their efforts, and the runtime's live catalog
m365-copilot-api whoami                                          # the signed-in account and the credit budget
\`\`\`

Every command takes \`-o json\`, \`--dry-run\` (prints the requests, no sign-in, no network) and \`--help\`. \`m365-copilot-api --usage\` prints the whole command surface as JSON.

## Output

Text commands stream the answer to stdout; progress and the runtime agent's steps (\`- Bash: …\`, \`- web_search: …\`) go to stderr. \`image\` prints the file path. \`-o json\` prints one object instead: \`{id, backend, model, status, text, steps, credits}\` for runs, \`{model, text, usage}\` for Chat.

Exit codes: 0 ok (a run that ended \`failed\` still exits 0; read \`.status\`), 1 runtime or API error (throttled: wait before retrying), 2 usage error, 3 sign-in error. With \`--agent-mode\` errors are one JSON object on stderr: \`{error, kind, exit_code, hints}\`.

## Background tasks and follow-ups

\`\`\`sh
ID=$(m365-copilot-api agent run "Research X with primary sources and write a two-page brief as brief.docx" --background)
m365-copilot-api agent status "$ID" --wait -o json     # blocks until the run ends
m365-copilot-api agent download "$ID" --out ./docs     # brief.docx, from the task's output/ folder in the user's OneDrive
m365-copilot-api agent run "Shorten it to one page" --session "$ID"   # same task, history kept on the server
m365-copilot-api agent delete "$ID"                    # when done: tasks stay in the user's Copilot app until deleted
\`\`\`

\`agent run\` without \`--background\` streams the run and keeps the task; \`--download <dir>\` fetches what it made when it ends, \`--rm\` deletes the task afterwards. Downloads take only files in the task's own \`output/\` folder and don't replace a file that's already there unless \`--force\`. \`analyze\` and runtime \`generate\` delete their task when they finish unless \`--keep\`. Files given with \`-i\` are copied to the user's OneDrive (the task's folder) and can outlive the task: \`agent delete <id> --files\` removes the folder once the runtime has recorded it, minutes after a run.

Bind research results to both task ID and \`message_id\`; \`agent status --message-id\` reads the original message even after a follow-up. Its \`model\`/\`effort\` stay null because the latest task snapshot need not describe that message; \`task_model\`/\`task_effort\` retain the separately labeled snapshot. A launch report's settings are requested settings, not observed model telemetry.

## Code review

\`review\` has Copilot's Code agent review a change the way the user's code-review skill says (code-review-skill from the agents' skills directories, or \`--skill <dir>\`: its process, severity labels, template, and the guides for the languages the change touches) and prints the review as Markdown, ending in a verdict:

\`\`\`sh
m365-copilot-api review                           # what's uncommitted (git diff HEAD)
m365-copilot-api review main...HEAD               # this branch
gh pr diff 12 | m365-copilot-api review --stdin   # a pull request
m365-copilot-api review --session "$ID"           # after fixing: same task, says which findings are fixed
\`\`\`

It sends the diff, the changed files as they are after the change, and the skill's guides; new files git doesn't track yet aren't in the diff (\`git add -N <path>\` puts one in). It won't send a change that touches files that look like secrets (\`.env\`, keys, credential files, either name of a rename) and says how to leave them out; a file git filters (git-crypt) goes up only as git stores it. A review takes several minutes and Copilot credits: a 680-line change took 9 minutes and 223 credits at effort xhigh. It keeps the task for follow-ups, and its ID is in the summary line on stderr; \`--rm\` deletes the task once the review is in.

## Rules

- Don't run m365-copilot-api calls in parallel or in a loop: one at a time.
- Runtime runs take tens of seconds to minutes; use \`--background\` plus \`agent status --wait\` for long ones.
- Files given with \`-i\` leave this machine for the user's Microsoft 365 tenant. Don't attach secrets.
- \`review\` and \`-i\` send code to the user's Microsoft 365 tenant: use them when the user asked for Copilot or M365, or agreed to it. If a permission check blocks the call, tell the user rather than trying another way.
- Pick the model only when asked: the defaults are the best model of each backend. A metered Chat model (\`claude-opus-5.5\`, \`claude-sonnet-5.6\`, \`gpt-6.2-sol\`) uses up the user's small daily allowance for it.
`;

/** A coding agent and its skills directories, relative to the project and to the home directory. */
export interface Harness {
  id: string;
  name: string;
  project: string;
  global: string;
  /** Installed when no --agent is given. */
  default: boolean;
}

// gemini-api's table (install_skill.go), plus pi, which reads the Agent Skills
// locations (pi-mono docs/skills.md). Agents sharing a directory share one file.
export const HARNESSES: readonly Harness[] = [
  { id: "claude-code", name: "Claude Code", project: ".claude/skills", global: ".claude/skills", default: true },
  { id: "codex", name: "Codex", project: ".agents/skills", global: ".agents/skills", default: true },
  { id: "github-copilot", name: "GitHub Copilot", project: ".agents/skills", global: ".copilot/skills", default: true },
  { id: "pi", name: "pi", project: ".agents/skills", global: ".agents/skills", default: true },
  { id: "cursor", name: "Cursor", project: ".agents/skills", global: ".cursor/skills", default: false },
  { id: "gemini-cli", name: "Gemini CLI", project: ".agents/skills", global: ".gemini/skills", default: false },
  { id: "opencode", name: "OpenCode", project: ".agents/skills", global: ".config/opencode/skills", default: false },
  { id: "amp", name: "Amp", project: ".agents/skills", global: ".config/agents/skills", default: false },
];

export function harnessIds(): string {
  return HARNESSES.map((h) => h.id).join(", ");
}

/** The harnesses `--agent` names (repeatable, comma-separated, or `all`); none means the defaults. */
export function selectHarnesses(ids: readonly string[]): Harness[] {
  const wanted = ids.flatMap((v) => v.split(",")).map((v) => v.trim().toLowerCase()).filter(Boolean);
  if (wanted.includes("all")) return [...HARNESSES];
  for (const id of wanted) {
    if (!HARNESSES.some((h) => h.id === id)) throw usageError(`unknown agent "${id}"`, `Agents: ${harnessIds()}, or "all"`);
  }
  return HARNESSES.filter((h) => (wanted.length ? wanted.includes(h.id) : h.default));
}

export interface SkillTarget {
  path: string;
  agents: string[];
  status: "installed" | "updated" | "unchanged" | "would install" | "would update";
}

/** Write (or, on a dry run, only check) the skill for each harness under `base` (the project or the home directory). */
export function installSkill(base: string, global: boolean, harnesses: readonly Harness[], dryRun: boolean, content = SKILL_MD): SkillTarget[] {
  const targets = new Map<string, SkillTarget>();
  for (const h of harnesses) {
    const path = join(base, ...(global ? h.global : h.project).split("/"), SKILL_NAME, "SKILL.md");
    const t = targets.get(path) ?? { path, agents: [], status: "unchanged" as const };
    t.agents.push(h.id);
    targets.set(path, t);
  }
  for (const t of targets.values()) {
    let existing: string | null = null;
    try { existing = readFileSync(t.path, "utf8"); } catch (err: any) {
      if (err?.code !== "ENOENT") throw err;
    }
    if (existing === content) { t.status = "unchanged"; continue; }
    t.status = dryRun ? (existing === null ? "would install" : "would update") : existing === null ? "installed" : "updated";
    if (dryRun) continue;
    mkdirSync(dirname(t.path), { recursive: true });
    writeFileSync(t.path, content);
  }
  return [...targets.values()];
}
