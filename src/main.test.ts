import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TaskFiles } from "./files.js";
import { loadCore } from "./lazy.js";
import { main, type MainOptions } from "./main.js";
import type { Io } from "./io.js";
import { RuntimeClient } from "./runtime.js";

const cwd = mkdtempSync(join(tmpdir(), "m365-copilot-api-main-"));
// The CLI imports the proxy's packages on first use; that takes seconds on a busy machine, so not inside a test.
beforeAll(() => loadCore(), 60_000);
afterAll(() => rmSync(cwd, { recursive: true, force: true }));

async function run(argv: string[], options: MainOptions = {}, stdin = "") {
  let stdout = "";
  let stderr = "";
  const io: Io = { stdout: (t) => void (stdout += t), stderr: (t) => void (stderr += t), readStdin: async () => stdin, stdinIsTTY: true, cwd, home: cwd, env: {} };
  const code = await main(argv, io, options);
  return { code, stdout, stderr };
}

function jwt(claims: Record<string, unknown>): string {
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  return `${b64({})}.${b64(claims)}.sig`;
}

function sse(events: [string, unknown][]): Response {
  const body = events.map(([event, data]) => `event: ${event}\r\ndata: ${JSON.stringify(data)}\r\n\r\n`).join("");
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

/** A runtime that lists the Dec 3 catalog, accepts a message and streams one run. */
function fakeRuntime(
  seen: { url: string; init: RequestInit }[],
  models: { id: string; supported_effort_levels?: string[] }[] | null = ["gpt-6.2-sol-substrate", "opus-5.5", "opus-5.5-fast", "sonnet-5.5"].map((id) => ({ id })),
): MainOptions["runtime"] {
  return (dryRun) =>
    new RuntimeClient({
      dryRun,
      endpoint: "https://rt.example",
      getToken: async () => jwt({ tid: "t", oid: "o" }),
      fetch: (async (url: string, init: RequestInit) => {
        seen.push({ url, init });
        const path = new URL(url).pathname;
        if (init.method === "DELETE") return new Response(null, { status: 204 });
        if (path === "/v1/models") {
          if (models === null) throw new Error("catalog unavailable");
          return Response.json({ models });
        }
        if (path === "/v1/messages") return Response.json({ id: "9-0" });
        if (path.endsWith("/files")) return Response.json({ workspace_url: "https://workspace/data.csv", file_id: "f1" });
        if (path === "/v1/tasks/live/detail") return Response.json({ task: { title: "t" }, snapshot: { odFolderDriveId: "b!d", odFolderItemId: "01F" } });
        if (path === "/v1/subscribe") {
          const mid = JSON.parse(String(seen.find((s) => s.url.endsWith("/v1/messages"))?.init.body)).messageId;
          return sse([["rl", { st: "started", mid }], ["dx", { t: "Hello " }], ["ts", { tn: "Bash", d: "Checking" }], ["dx", { t: "world" }], ["rl", { st: "ok", mid, tc: 1 }], ["cq", { d: 1.5, r: mid, t: "run" }]]);
        }
        return Response.json({ status: "accepted" });
      }) as typeof fetch,
    });
}

describe("m365-copilot-api", () => {
  it("prints help, and the command surface as JSON under --usage", async () => {
    expect((await run([])).stdout).toContain("agent run");
    const usage = JSON.parse((await run(["--usage"])).stdout);
    expect(usage.commands.map((c: { name: string }) => c.name)).toContain("agent download");
    expect(usage.exit_codes).toHaveProperty("3");
  });

  it("exits 2 on a usage error, as one JSON object on stderr under --agent-mode", async () => {
    const typo = await run(["generte", "hi"]);
    expect(typo.code).toBe(2);
    expect(typo.stderr).toContain("Did you mean `generate`?");
    const bad = await run(["agent", "run", "x", "--background", "--rm", "--agent-mode"]);
    expect(bad.code).toBe(2);
    expect(JSON.parse(bad.stderr)).toMatchObject({ kind: "usage", exit_code: 2 });
  });

  it("takes install-skill's agents as words too, as PowerShell passes an unquoted --agent a,b", async () => {
    // PowerShell turns `--agent claude-code,codex` into the words `--agent claude-code codex`.
    const r = await run(["install-skill", "--agent", "claude-code", "codex", "--global", "--dry-run", "-o", "json"]);
    expect(r.code).toBe(0);
    const agents = JSON.parse(r.stdout).targets.flatMap((t: { agents: string[] }) => t.agents);
    expect(agents).toEqual(["claude-code", "codex"]);
    const unknown = await run(["install-skill", "vim", "--dry-run"]);
    expect(unknown.code).toBe(2);
    expect(unknown.stderr).toContain('unknown agent "vim"');
  });

  it("runs a task on the runtime's best model at effort xhigh: the text to stdout, the agent's steps and the summary to stderr", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const r = await run(["agent", "run", "Say hello"], { runtime: fakeRuntime(seen) });
    expect(r.code).toBe(0);
    expect(r.stdout).toBe("Hello world\n");
    expect(r.stderr).toContain("- Bash: Checking");
    expect(r.stderr).toMatch(/\[cowork · opus-5\.5 · effort xhigh · completed · 1 tool call · 1\.5 credits · id [0-9a-f-]{36}\]/);
    const message = seen.find((s) => s.url.endsWith("/v1/messages"));
    expect((message?.init.headers as Record<string, string>)["x-container-config"]).toContain("model=opus-5.5:copilot;reasoningEffort=xhigh");
  });

  it("queues a task under --background and prints only its ID", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const r = await run(["agent", "run", "Long task", "--background", "--backend", "code"], { runtime: fakeRuntime(seen) });
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/^code-[0-9a-f-]{36}\n$/);
    expect(seen.some((s) => s.url.endsWith("/v1/subscribe"))).toBe(false);
  });

  it("rejects --effort on a Chat model without thinking levels rather than silently ignoring it", async () => {
    const r = await run(["generate", "hi", "-m", "claude-opus-5.5", "--effort", "max", "--dry-run", "--agent-mode"]);
    expect(r.code).toBe(2);
    expect(JSON.parse(r.stderr)).toMatchObject({ code: "effort_control_unavailable", exit_code: 2 });
    expect(r.stdout).toBe("");
  });

  it("sends --effort on Chat as the thinking level of gpt-6.3-astra and claude-fable, xhigh without one, gpt-6.3-astra's prompt in one turn", async () => {
    const seen: { body: any; chunk: string | undefined }[] = [];
    const chatTarget = { app: { fetch: async (req: Request) => {
      seen.push({ body: JSON.parse(await req.text()), chunk: process.env.M365_TURN_CHUNK_BYTES });
      return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
    } } };
    expect(await run(["generate", "hi", "-m", "gpt-6.3-astra", "--effort", "max"], { chatTarget })).toMatchObject({ code: 0, stdout: "ok\n" });
    expect(await run(["generate", "hi", "-m", "claude-fable", "--effort", "high"], { chatTarget })).toMatchObject({ code: 0 });
    // Without --effort: GPT-6.3 Astra, the default, at xhigh whether named or not; Fable and the rest at their own default.
    expect(await run(["generate", "hi"], { chatTarget })).toMatchObject({ code: 0 });
    expect(await run(["generate", "hi", "-m", "claude-fable"], { chatTarget })).toMatchObject({ code: 0 });
    expect(await run(["generate", "hi", "-m", "claude-opus-5.5"], { chatTarget })).toMatchObject({ code: 0 });
    expect(seen.map((s) => [s.body.model, s.body.reasoning_effort, s.chunk])).toEqual([
      ["gpt-6.3-astra", "max", "0"],
      ["claude-fable", "high", undefined],
      ["gpt-6.3-astra", "xhigh", "0"],
      ["claude-fable", undefined, undefined],
      ["claude-opus-5.5", undefined, undefined],
    ]);
    expect(process.env.M365_TURN_CHUNK_BYTES).toBeUndefined();
  });

  it("strict selection on Chat needs the web client's selector to offer the model at that level, before anything is sent", async () => {
    const astra = { tone: "Gpt_63_Astra_Reasoning", title: "GPT-6.3 Astra", levels: ["low", "medium", "high", "xhigh", "max"], defaultLevel: "medium", credits: true };
    const sent: unknown[] = [];
    const chatTarget = { app: { fetch: async () => (sent.push(1), new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] })}\n\n`, { headers: { "content-type": "text/event-stream" } })) } };
    const argv = ["generate", "hi", "-m", "gpt-6.3-astra", "--effort", "max", "--strict-selection", "--agent-mode"];
    expect((await run(argv, { chatTarget, chatSelector: async () => [astra] })).code).toBe(0);
    for (const chatSelector of [async () => [{ ...astra, tone: "Claude_Opus" }], async () => [{ ...astra, levels: ["low", "medium"] }], async () => { throw new Error("HTTP 401"); }]) {
      const r = await run(argv, { chatTarget, chatSelector });
      expect(r.code).toBe(2);
      expect(JSON.parse(r.stderr)).toMatchObject({ code: "strict_selection_failed" });
    }
    const noEffort = await run(["generate", "hi", "-m", "gpt-6.3-astra", "--strict-selection", "--agent-mode"], { chatTarget, chatSelector: async () => [astra] });
    expect(JSON.parse(noEffort.stderr)).toMatchObject({ code: "strict_selection_failed" });
    expect(sent).toHaveLength(1);
  });

  it("lists each Chat model's efforts, and under --live the ones the web client's selector offers now", async () => {
    const row = (out: string, id: string) => JSON.parse(out).chat.models.find((m: { id: string }) => m.id === id);
    const table = await run(["models", "-o", "json"]);
    expect(row(table.stdout, "gpt-6.3-astra")).toMatchObject({ efforts: ["low", "medium", "high", "xhigh", "max"], effort_control: "thinking_level", one_turn_chars: 2_600_000 });
    expect(row(table.stdout, "gpt-6.2-astra")).toMatchObject({ efforts: [], effort_control: "unexposed", one_turn_chars: null });
    const seen: { url: string; init: RequestInit }[] = [];
    const chatSelector = async () => [{ tone: "Gpt_63_Astra_Reasoning", title: "GPT-6.3 Astra", levels: ["low", "medium", "high", "xhigh", "max"], defaultLevel: "medium", credits: true }];
    const live = await run(["models", "--live", "-o", "json"], { runtime: fakeRuntime(seen), chatSelector });
    expect(JSON.parse(live.stdout).chat.live).toBe(true);
    expect(row(live.stdout, "gpt-6.3-astra")).toMatchObject({ offered: true, efforts: ["low", "medium", "high", "xhigh", "max"], default_effort: "medium" });
    expect(row(live.stdout, "claude-fable")).toMatchObject({ offered: false, efforts: [], effort_control: "not_offered" });
    const unread = await run(["models", "--live", "-o", "json"], { runtime: fakeRuntime(seen), chatSelector: async () => { throw new Error("HTTP 401"); } });
    expect(JSON.parse(unread.stdout).chat).toMatchObject({ live: false, selector_error: "HTTP 401" });
    expect(row(unread.stdout, "gpt-6.3-astra")).toMatchObject({ efforts: [], effort_control: "unverified" });
    expect(row(unread.stdout, "gpt-6.2-astra")).toMatchObject({ efforts: [], effort_control: "unexposed" });
  });

  it("strict selection rejects unsupported or unknown settings before opening a task", async () => {
    for (const models of [
      [{ id: "gpt-6.2-astra", supported_effort_levels: ["high", "xhigh"] }],
      [{ id: "gpt-6.2-astra" }],
      [{ id: "opus-5.5", supported_effort_levels: ["max"] }],
      null,
    ]) {
      const seen: { url: string; init: RequestInit }[] = [];
      const r = await run(["agent", "run", "hi", "-m", "gpt-6.2-astra", "--effort", "max", "--strict-selection", "--background", "--agent-mode"], { runtime: fakeRuntime(seen, models) });
      expect(r.code).toBe(2);
      expect(JSON.parse(r.stderr)).toMatchObject({ code: "strict_selection_failed", exit_code: 2 });
      expect(seen.map((s) => new URL(s.url).pathname)).toEqual(["/v1/models"]);
    }
  });

  it("strict selection requires explicit settings without signing in", async () => {
    for (const flags of [["--effort", "max"], ["-m", "gpt-6.2-astra"]]) {
      const seen: { url: string; init: RequestInit }[] = [];
      const r = await run(["agent", "run", "hi", ...flags, "--strict-selection", "--agent-mode"], { runtime: fakeRuntime(seen) });
      expect(JSON.parse(r.stderr)).toMatchObject({ code: "strict_selection_failed", exit_code: 2 });
      expect(seen).toEqual([]);
    }
  });

  it("strict selection sends exactly the supported Astra max settings", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const r = await run(["agent", "run", "hi", "-m", "gpt-6.2-astra", "--effort", "max", "--strict-selection", "--background", "-o", "json"], {
      runtime: fakeRuntime(seen, [{ id: "gpt-6.2-astra", supported_effort_levels: ["low", "max"] }]),
    });
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ model: "gpt-6.2-astra", effort: "max", status: "queued" });
    const message = seen.find((s) => s.url.endsWith("/v1/messages"));
    expect((message?.init.headers as Record<string, string>)["x-container-config"]).toBe("renderUi=true;durableArtifactsEnabled=true;acceptLanguage=en-us;model=gpt-6.2-astra:copilot;reasoningEffort=max");
  });

  it("submits verbatim UTF-8 packets unchanged through both runtime entry points", async () => {
    const wire = "  Dispatch metadata.\r\n\r\nComplete source \u03b1.\r\nFinal line.\n";
    for (const command of [
      ["agent", "run", "--background"],
      ["generate", "--backend", "cowork", "--keep"],
    ]) {
      const seen: { url: string; init: RequestInit }[] = [];
      const r = await run([
        ...command, "--stdin", "--verbatim-stdin", "-m", "gpt-6.2-astra",
        "--effort", "max", "--strict-selection", "-o", "json",
      ], {
        runtime: fakeRuntime(seen, [{ id: "gpt-6.2-astra", supported_effort_levels: ["max"] }]),
      }, wire);
      expect(r.code).toBe(0);
      const message = seen.find((s) => s.url.endsWith("/v1/messages"));
      expect(JSON.parse(String(message?.init.body)).content).toEqual([{ type: "text", text: wire }]);
    }
  });

  it("strict selection does not translate an alias into a different catalog ID", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const r = await run(["agent", "run", "hi", "-m", "claude-opus-5.5", "--effort", "max", "--strict-selection", "--background", "--agent-mode"], {
      runtime: fakeRuntime(seen, [{ id: "opus-5.5", supported_effort_levels: ["max"] }]),
    });
    expect(r.code).toBe(2);
    expect(JSON.parse(r.stderr)).toMatchObject({ code: "strict_selection_failed" });
    expect(seen.map((s) => new URL(s.url).pathname)).toEqual(["/v1/models"]);
  });

  it("reads a bound message instead of the latest run without misattributing its snapshot settings", async () => {
    const runtime: MainOptions["runtime"] = (dryRun) => new RuntimeClient({
      dryRun, endpoint: "https://rt.example", getToken: async () => jwt({ tid: "t", oid: "o" }),
      fetch: (async (url: string) => {
        if (url.includes("/v1/tasks/live/detail")) return Response.json({ snapshot: { activeModel: "opus-5.5", reasoningEffort: "medium", costCredits: 9 } });
        return sse([
          ["rl", { st: "started", mid: "m1" }], ["dx", { t: "original answer" }],
          ["rl", { st: "ok", mid: "m1" }], ["cq", { d: 2, r: "m1", t: "run-1" }],
          ["rl", { st: "started", mid: "m2" }], ["dx", { t: "later answer" }],
          ["rl", { st: "ok", mid: "m2" }], ["cq", { d: 7, r: "m2", t: "run-2" }],
        ]);
      }) as typeof fetch,
    });
    const r = await run(["agent", "status", "3f6c2d1a-8b4e-4c7a-9d2f-5e1b0a7c4d93", "--message-id", "m1", "-o", "json"], { runtime });
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({
      message_id: "m1", text: "original answer", credits: 2,
      model: null, effort: null, task_model: "opus-5.5", task_effort: "medium",
    });
  });

  it("reviews a diff on Code, sending the review skill's guides for the languages it touches", async () => {
    const skill = join(cwd, "skills", "code-review-skill");
    for (const rel of ["SKILL.md", "assets/pr-review-template.md", "reference/typescript.md", "reference/python.md", "reference/security-review-guide.md"]) {
      mkdirSync(dirname(join(skill, rel)), { recursive: true });
      writeFileSync(join(skill, rel), `# ${rel}`);
    }
    const diff = "diff --git a/src/app.ts b/src/app.ts\nindex 1..2 100644\n--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1 +1 @@\n-a\n+b\n";
    const seen: { url: string; init: RequestInit }[] = [];
    const r = await run(["review", "--stdin", "--skill", skill, "--focus", "the error path"], { runtime: fakeRuntime(seen) }, diff);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe("Hello world\n");
    expect(r.stderr).toContain("reviewing 1 file (+1 −1) on code with code-review-skill");
    const uploads = seen.filter((s) => s.url.includes("/files?")).map((s) => ((s.init.body as FormData).get("file") as File).name);
    expect(uploads).toEqual(["change.diff", "code-review-skill__SKILL.md", "code-review-skill__assets__pr-review-template.md", "code-review-skill__reference__typescript.md", "code-review-skill__reference__security-review-guide.md"]);
    const message = seen.find((s) => s.url.endsWith("/v1/messages"));
    expect((message?.init.headers as Record<string, string>)["x-container-type"]).toBe("copilot");
    const content = JSON.parse(String(message?.init.body)).content as { type: string; text?: string }[];
    const prompt = content.filter((c) => c.type === "text").map((c) => c.text).join("");
    expect(prompt).toContain('Follow the review skill "code-review-skill": read code-review-skill__SKILL.md first');
    expect(prompt).toContain("- code-review-skill__reference__typescript.md: reference/typescript.md");
    expect(prompt).toContain("Lay the review out as code-review-skill__assets__pr-review-template.md does");
    expect(prompt).toContain("The author asks you to look closely at: the error path");
    expect(content.filter((c) => c.type === "attachment")).toHaveLength(5);
  });

  it("won't send a change that touches files that look like secrets, or a diff whose files it can't tell", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const diff = "diff --git a/.env b/.env\n--- a/.env\n+++ b/.env\n@@ -1 +1 @@\n-TOKEN=1\n+TOKEN=2\n";
    const r = await run(["review", "--stdin"], { runtime: fakeRuntime(seen) }, diff);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("look like secrets, which would go to Microsoft 365: .env");
    const unknown = await run(["review", "--stdin"], { runtime: fakeRuntime(seen) }, "TOKEN=2\n");
    expect(unknown.code).toBe(2);
    expect(unknown.stderr).toContain("can't tell which files this diff touches");
    expect(seen).toEqual([]);
  });

  it("deletes an analyze task once it ends, and its OneDrive folder with the upload in it", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const removed: unknown[] = [];
    writeFileSync(join(cwd, "data.csv"), "a,b\n1,2\n");
    const files = () => ({ removeFolder: async (folder: unknown) => (removed.push(folder), true) }) as unknown as TaskFiles;
    const r = await run(["analyze", "-i", "data.csv", "Sum b", "-o", "json"], { runtime: fakeRuntime(seen), files });
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ status: "completed", text: "Hello world", deleted: true, files_deleted: true });
    expect(seen.some((s) => s.init.method === "POST" && s.url.includes("/files?conflict=error"))).toBe(true);
    expect(seen.find((s) => s.init.method === "DELETE")?.url).toMatch(/\/v1\/conversations\/[0-9a-f-]{36}$/);
    expect(removed).toEqual([{ driveId: "b!d", itemId: "01F" }]);
  });

  it("previews the requests under --dry-run, without sending them", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const r = await run(["agent", "run", "x", "--dry-run", "-o", "json"], { runtime: fakeRuntime(seen) });
    expect(r.code).toBe(0);
    expect(seen).toEqual([]);
    expect(JSON.parse(r.stdout).requests.map((q: { url: string }) => new URL(q.url).pathname)).toEqual(["/v1/prewarm", "/v1/messages"]);
  });

  it("maps Chat failures to exit codes: throttled 1 with its retry hint, signed out 3", async () => {
    const chat = (status: number, body: unknown, headers: Record<string, string> = {}) => ({ app: { fetch: async () => Response.json(body, { status, headers }) } });
    const throttled = await run(["generate", "hi", "--agent-mode"], { chatTarget: chat(429, { error: { message: "M365 throttled this account", code: "m365_throttled" } }, { "retry-after": "60" }) });
    expect(throttled.code).toBe(1);
    expect(JSON.parse(throttled.stderr)).toMatchObject({ kind: "api", code: "m365_throttled", retry_after: 60 });
    const signedOut = await run(["generate", "hi"], { chatTarget: chat(401, { error: { message: "unauthorized" } }) });
    expect(signedOut.code).toBe(3);
  });

  it("streams a Chat answer and reports an in-stream error as exit 1", async () => {
    const stream = (lines: string[]) => ({ app: { fetch: async () => new Response(lines.map((l) => `data: ${l}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } }) } });
    const ok = await run(["generate", "hi"], { chatTarget: stream([JSON.stringify({ choices: [{ delta: { content: "Hi " } }] }), JSON.stringify({ choices: [{ delta: { content: "there" }, finish_reason: "stop" }] }), "[DONE]"]) });
    expect(ok).toMatchObject({ code: 0, stdout: "Hi there\n" });
    const failed = await run(["generate", "hi"], { chatTarget: stream([JSON.stringify({ error: { message: "upstream error", type: "upstream_error" } })]) });
    expect(failed.code).toBe(1);
    expect(failed.stderr).toContain("upstream error");
  });
});
