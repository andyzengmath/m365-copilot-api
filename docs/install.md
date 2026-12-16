# Install

You need:

- **Node 22 or later** and **pnpm 10**.
- **A Microsoft 365 Copilot licence** on your work account. The Claude and GPT-6.x models need a premium seat;
  on another account, `-m gpt-5.5-think-deeper` works.
- **Sign-in set up once with [m365-copilot-proxy](https://github.com/cramt/m365-copilot-proxy#authentication).**
  The CLI reuses its cached sign-in in `~/.config/opencode-m365`, so there's nothing more to configure here.

## macOS and Linux

```sh
git clone --recursive https://github.com/andyzengmath/m365-copilot-api
cd m365-copilot-api
pnpm install && pnpm build          # the proxy's packages, then the CLI
node dist/cli.mjs --help
# put it on PATH (~/.local/bin on PATH):
ln -s "$PWD/dist/cli.mjs" ~/.local/bin/m365-copilot-api
m365-copilot-api install-skill --global     # teach Claude Code, Codex, GitHub Copilot and pi to use it, in every project
```

## Windows

Build as above, then run the CLI from a plain copy: `node scripts/install.mjs` copies the built CLI and every
package it loads, at the installed versions, to `%USERPROFILE%\.local\share\m365-copilot-api\app`
(`--dir` for another place), with no links. It refuses a build older than its sources, and leaves a copy
that's in use as it is.

Why a copy: the checkout's `node_modules` is pnpm's junctions, and a process under Windows' RedirectionGuard
won't follow a junction a non-admin user made. The Microsoft 365 Copilot app's Code tab runs commands that
way, and there the checkout's `dist\cli.mjs` fails with `Cannot find package 'zod'`.

Then put shims in a directory on PATH (such as `%USERPROFILE%\.local\bin`), as npm does:

```text
m365-copilot-api.cmd    @node "%USERPROFILE%\.local\share\m365-copilot-api\app\dist\cli.mjs" %*
m365-copilot-api        #!/bin/sh
                        exec node "C:/Users/<you>/.local/share/m365-copilot-api/app/dist/cli.mjs" "$@"
```

The `.cmd` serves cmd and PowerShell, and the extensionless one, with LF line endings, serves Git Bash, which
Claude Code's Bash tool runs. If you add a PowerShell script shim too (`m365-copilot-api.ps1`, which PowerShell
picks before the `.cmd` and which keeps `&`, `|` and `%` in a prompt intact), it has to pass piped input on,
or `git diff | m365-copilot-api review --stdin` sends nothing:

```powershell
$cli = "$env:USERPROFILE\.local\share\m365-copilot-api\app\dist\cli.mjs"
if ($MyInvocation.ExpectingInput) { $input | & node $cli @args } else { & node $cli @args }
exit $LASTEXITCODE
```

Sign-in reads the same environment as the proxy. If your proxy's start script sets `CHROMIUM_PATH` or
`M365_LOGIN_UA` for its browser sign-in, set them in the shims too: the CLI needs them only when the cached
token can't be refreshed.

## The agent skill

`m365-copilot-api install-skill` writes one `SKILL.md` per skills directory, so your coding agent knows when
and how to call the CLI. `--agent` takes `claude-code`, `codex`, `github-copilot`, `pi`, `cursor`,
`gemini-cli`, `opencode`, `amp`, or `all` (agents as plain words work too, which is what PowerShell makes of
an unquoted `--agent a,b`); `--global` installs for every project, and `--dry-run` shows where it would write.
Run it again after an update.

## Update

```sh
git pull && git submodule update && pnpm install && pnpm build
m365-copilot-api install-skill --global
```

On Windows, run `node scripts/install.mjs` before `install-skill`.

The CLI builds on [m365-copilot-proxy](https://github.com/cramt/m365-copilot-proxy)'s packages, which come in
as a git submodule (`vendor/m365-copilot-proxy`) pinned to a commit.
