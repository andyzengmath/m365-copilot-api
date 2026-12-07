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
// Then point the shims (README) at <dir>/dist/cli.mjs. Run it again after each build.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dirArg = process.argv.indexOf("--dir");
const target = resolve(dirArg > 0 && process.argv[dirArg + 1] ? process.argv[dirArg + 1] : join(homedir(), ".local", "share", "m365-copilot-api", "app"));
const staging = `${target}.staging`;

function fail(message) {
  process.stderr.write(`install: ${message}\n`);
  process.exit(1);
}

const readPackage = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));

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
      fail(`${name}, needed by ${pkg.name}, isn't installed: run \`pnpm install\``);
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

const old = `${target}.old`;
rmSync(old, { recursive: true, force: true });
if (existsSync(target)) renameSync(target, old);
renameSync(staging, target);
rmSync(old, { recursive: true, force: true });

process.stdout.write(`Installed m365-copilot-api ${readPackage(target).version} with ${hoisted.size} packages to ${target}\n`);
process.stdout.write(`Point the shims at ${join(target, "dist", "cli.mjs")}\n`);
