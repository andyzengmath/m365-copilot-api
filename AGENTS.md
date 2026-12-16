# AGENTS.md

`m365-copilot-api` runs Microsoft 365 Copilot from the shell for coding agents: Chat models, and the
Cowork / Code agent runtime. It's a CLI plus an agent skill (`src/skill.ts`), in the shape of Google's
gemini-api-cli.

## How it's built

- It builds on [m365-copilot-proxy](https://github.com/cramt/m365-copilot-proxy), a git submodule in
  `vendor/m365-copilot-proxy` pinned to a commit. From there it uses `@m365-copilot/core` (sign-in, the
  M365 transports, runtime helpers) and `@m365-copilot/proxy-lib` (the OpenAI-compatible Chat handler,
  run in process). It doesn't change them: a fix there goes to that repository, then the submodule moves.
- The proxy's docs are the source of truth for the M365 API: `docs/m365-copilot-api.md` (protocol,
  §14 for Cowork and Code) and `docs/hypotheses.md` (findings with evidence; §69 is this CLI's).
  Record a new finding about the API there, not here.

## Build & test

```sh
git submodule update --init
pnpm install
pnpm build       # the proxy's core and proxy-lib, then the CLI (tests import their dist/)
pnpm typecheck
pnpm test        # unit tests: no sign-in, no network
node scripts/install.mjs   # the plain copy the Windows shims run (docs/install.md): pnpm's junctions don't
                           # resolve under RedirectionGuard, as in the Copilot app's Code tab
```

The live checks spend the user's quota: every Cowork/Code turn costs Copilot credits (a `review` about
220–240), so run one at a time, and only when a change needs it.

## Conventions

- TypeScript ESM with `.js`-suffixed relative imports; Zod at boundaries.
- Commands write results to stdout and everything else to stderr; exit codes 0/1/2/3 (`errors.ts`).
- Every command must appear in the skill's `SKILL.md` text (`skill.test.ts` checks it). After changing
  the skill, run `m365-copilot-api install-skill --global` again.
- Conventional Commits (`feat:`, `fix:`, `docs:`, …), LF line endings.
- Never commit a lockfile with a private registry's tarball URLs: resolutions carry only `integrity`.
