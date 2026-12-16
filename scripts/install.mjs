#!/usr/bin/env node
// Installs the built CLI as a plain copy: dist/, package.json and every package it loads at run time,
// at the versions pnpm installed, as real folders. A checkout's node_modules is pnpm's junctions (on
// Windows) and symlinks, and a process under Windows' RedirectionGuard won't follow a junction a
// non-admin user made: the Microsoft 365 Copilot app's Code tab runs commands that way, and there
// `dist/cli.mjs` fails with "Cannot find package 'zod'". The copy has none.
//
//   pnpm install && pnpm build
//   node scripts/install.mjs [--dir <path>]     # default: ~/.local/share/m365-copilot-api/app
//
// Then point the shims (docs/install.md) at <dir>/dist/cli.mjs. Run it again after each build.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dirArg = process.argv.indexOf("--dir");
const target = resolve(dirArg > 0 && process.argv[dirArg + 1] ? process.argv[dirArg + 1] : join(homedir(), ".local", "share", "m365-copilot-api", "app"));
const staging = `${target}.staging`;

const readPackage = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));

function fail(message) {
  rmSync(staging, { recursive: true, force: true });
  process.stderr.write(`install: ${message}\n`);
  process.exit(1);
}

// The swap below moves the target aside and deletes it, so it must be an earlier copy or new.
const inside = (dir, parent) => !relative(parent, dir).startsWith("..") && !isAbsolute(relative(parent, dir));
const isCopy = (dir) => existsSync(join(dir, "dist", "cli.mjs")) && (() => { try { return readPackage(dir).name === "m365-copilot-api"; } catch { return false; } })();
if (inside(root, target)) fail(`--dir ${target} holds the checkout: pick a folder outside it`);
if (existsSync(target) && readdirSync(target).length && !isCopy(target)) fail(`${target} isn't an earlier copy of m365-copilot-api: pick a new or empty --dir`);

/** The newest file under `dir` that `keep` accepts: [mtime, path], or [0, null] for none. */
function newest(dir, keep = () => true) {
  let best = [0, null];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const found = entry.isDirectory() ? newest(path, keep) : keep(path) ? [statSync(path).mtimeMs, path] : [0, null];
    if (found[0] > best[0]) best = found;
  }
  return best;
}

/** A workspace package's build must be newer than its sources (tests aside): copying a stale
 *  dist/ would install what the checkout no longer is. */
function assertBuilt(dir) {
  if (!existsSync(join(dir, "src")) || !existsSync(join(dir, "dist"))) return;
  const [srcTime, srcFile] = newest(join(dir, "src"), (p) => /\.[cm]?tsx?$/.test(p) && !/\.test\.[cm]?tsx?$/.test(p));
  const [distTime] = newest(join(dir, "dist"));
  if (srcTime > distTime) fail(`${relative(root, srcFile)} is newer than ${relative(root, join(dir, "dist"))}: run \`pnpm build\` first`);
}

/** The folder Node loads `name` from when `fromDir` (a real path) imports it, as a real path. */
function findPackage(name, fromDir) {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return realpathSync(candidate);
    if (dirname(dir) === dir) return null;
  }
}

/** A package's files: what it publishes (`files`) for a workspace package, all of it from the store. */
function copyPackage(from, to) {
  const pkg = readPackage(from);
  const published = from.split(sep).includes("node_modules") ? null : pkg.files;
  if (published) assertBuilt(from);
  mkdirSync(to, { recursive: true });
  const entries = published ? ["package.json", ...published] : readdirSync(from).filter((e) => e !== "node_modules");
  for (const entry of entries) {
    if (existsSync(join(from, entry))) cpSync(join(from, entry), join(to, entry), { recursive: true, dereference: true });
  }
}

if (!existsSync(join(root, "dist", "cli.mjs"))) fail("dist/cli.mjs is missing: run `pnpm install && pnpm build` first");

rmSync(staging, { recursive: true, force: true });
copyPackage(root, staging);

// Every runtime dependency, flat in staging/node_modules; a second version of a name nests under
// the package that needs it, where Node looks first.
const hoisted = new Map();
const queue = [{ from: root, into: staging }];
const done = new Set();
while (queue.length) {
  const { from, into } = queue.shift();
  const pkg = readPackage(from);
  const deps = [...Object.keys(pkg.dependencies ?? {}).map((n) => [n, false]), ...Object.keys(pkg.optionalDependencies ?? {}).map((n) => [n, true])];
  for (const [name, optional] of deps) {
    const real = findPackage(name, from);
    if (!real) {
      if (optional) continue;
      // A link that's there but unreadable: this process can't follow pnpm's junctions (RedirectionGuard).
      const linked = (() => { try { return lstatSync(join(from, "node_modules", name)).isSymbolicLink(); } catch { return false; } })();
      fail(linked
        ? `can't follow pnpm's link to ${name} from this process (Windows RedirectionGuard, as in the Copilot app's Code tab): run this from a normal terminal`
        : `${name}, needed by ${pkg.name}, isn't installed: run \`pnpm install\``);
    }
    let dest;
    if (!hoisted.has(name)) {
      hoisted.set(name, real);
      dest = join(staging, "node_modules", name);
    } else if (hoisted.get(name) === real) {
      continue;
    } else {
      dest = join(into, "node_modules", name);
    }
    if (done.has(dest)) continue;
    done.add(dest);
    copyPackage(real, dest);
    queue.push({ from: real, into: dest });
  }
}

// Nothing in the copy may be a link: that's the point of it.
const links = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) links.push(path);
    else if (stat.isDirectory()) walk(path);
  }
};
walk(staging);
if (links.length) fail(`the copy still has links, e.g. ${links[0]}`);

// The library entry loads zod, @m365-copilot/core and proxy-lib: a copy that resolves them works.
const check = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(pathToFileURL(join(staging, "dist", "index.mjs")).href)})`], { encoding: "utf8" });
if (check.status !== 0) fail(`the copy doesn't load:\n${check.stderr}`);

// Swap it in. Windows won't rename a folder a running process uses (its working directory, a file
// it holds open), so a copy in use stays as it is: run this again once nothing runs from it.
let old = `${target}.old`;
try {
  rmSync(old, { recursive: true, force: true });
} catch {
  old = `${target}.old-${Date.now()}`; // an earlier copy still in use
}
try {
  if (existsSync(target)) renameSync(target, old);
} catch (err) {
  fail(`can't replace ${target} (${err.code ?? err.message}): close what runs m365-copilot-api from it, then run this again`);
}
renameSync(staging, target);
try {
  rmSync(old, { recursive: true, force: true });
} catch {
  process.stderr.write(`install: left the previous copy in ${old}; delete it once nothing runs from it\n`);
}

const commit = spawnSync("git", ["-C", root, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout?.trim();
process.stdout.write(`Installed m365-copilot-api ${readPackage(target).version}${commit ? ` (${commit})` : ""} with ${hoisted.size} packages to ${target}\n`);
process.stdout.write(`Point the shims at ${join(target, "dist", "cli.mjs")}\n`);
