import { z } from "zod/v4";

// Which model a command runs on when the user names none: the best each backend
// has, credits or not.
//
// Cowork and Code charge Copilot credits against a monthly budget (1,000,000 on
// the account this was built on). Their default is the best model the runtime's
// live catalog lists, GPT-6.3 Astra when it's there, then Fable, else Opus 5.6 or
// 5.5, at effort xhigh: two steps above the runtime's own default (medium). Chat defaults
// to GPT-6.3 Astra at the same effort (its thinking level; the web client's
// default is medium, which got a hard problem wrong that max solved: the proxy's
// docs/hypotheses.md §73 F211). Its turns spend Copilot credits ("uses credits" in
// the web client), as Fable's do. The Chat models that cost nothing are weaker,
// and some others are metered another way: each turn of Opus 5.5 (40 a day, 75 a
// week), Sonnet 5.6 (80 / 150, the budget Sonnet 5.5 had) or, on a premium account, GPT-6.2 Sol (40 / 75)
// draws a priority-access allowance (§24 F55, §26, §66 F186). On Chat only
// GPT-6.3 Astra and Fable take a reasoning effort: the web client's thinking level
// (the proxy's TONE_THINKING_LEVELS, §73).

export const CHAT_DEFAULT_MODEL = "gpt-6.3-astra";

/**
 * Chat models whose turns draw a daily and weekly allowance beyond those the proxy meters
 * itself (core's meteredBudgetOf: Opus 5.5, Sonnet 5.5): GPT-6.2 Sol, on every route of a
 * premium account (the proxy's docs/hypotheses.md §66 F186).
 */
export const CHAT_ALSO_METERED: Readonly<Record<string, "gpt-6.2-sol">> = { "gpt-6.2-sol": "gpt-6.2-sol" };

/**
 * Best first. A Fast variant is the same model served faster at twice the credits: `--fast` picks it.
 * The runtime listed Opus 5.6 and Sonnet 5.6 on 2026-12-22, without Fast variants, and dropped Sonnet
 * 5.5 (the proxy's docs/hypotheses.md §78).
 */
export const RUNTIME_PREFERENCE: readonly RegExp[] = [
  /^gpt-6\.3-astra$/,
  /fable/i,
  /^opus-5\.6$/,
  /^opus-5\.5$/,
  /^gpt-6\.2-astra$/,
  /^sonnet-5\.6$/,
  /^sonnet-5\.5$/,
  /^gpt-6\.2-sol(-substrate)?$/,
];

/**
 * Chat models that read far more in one turn than a conversation keeps, with the longest prompt
 * (characters) one turn has been seen to read. The proxy sends a long prompt as parts of 400 kB,
 * and over parts GPT-6.3 Astra works from a summary past about 270k tokens; one turn read 2.6M
 * characters (1,009,188 o200k tokens; the proxy's docs/hypotheses.md §73 F213). So a prompt up to
 * that goes in one turn: a command sends one request and asks nothing after it.
 */
export const CHAT_ONE_TURN_CHARS: Readonly<Record<string, number>> = { "gpt-6.3-astra": 2_600_000 };

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];
export const DEFAULT_EFFORT: Effort = "xhigh";

export const RuntimeModel = z.object({
  id: z.string().min(1),
  display_name: z.string().optional(),
  description: z.string().optional(),
  provider: z.string().optional(),
  orchestrator_type: z.string().optional(),
  default_effort_level: z.string().optional(),
  supported_effort_levels: z.array(z.string()).optional(),
  llm_health_bucket: z.string().optional(),
  fast_mode: z.boolean().optional(),
  usage_multiplier: z.number().optional(),
}).passthrough();
export type RuntimeModel = z.infer<typeof RuntimeModel>;

export const RuntimeCatalog = z.object({
  models: z.array(RuntimeModel).default([]),
  auto_health_buckets: z.array(z.string()).optional(),
}).passthrough();
export type RuntimeCatalog = z.infer<typeof RuntimeCatalog>;

/**
 * The model a runtime command runs on: the one named (`toRuntimeId` maps Chat
 * names such as `claude-opus-5.5` to the runtime's `opus-5.5`: core's
 * runtimeModelFor), else the first of RUNTIME_PREFERENCE the catalog lists, its
 * Fast variant under `fast`. Without a catalog (dry runs, an unreachable
 * `/v1/models`) the fallback is Opus 5.5.
 */
export function pickRuntimeModel(
  catalog: readonly RuntimeModel[] | null,
  named?: string,
  fast = false,
  toRuntimeId: (model: string) => string = (m) => m,
): string {
  if (named?.trim()) return toRuntimeId(named.trim().replace(/\((chat|cowork|code)\).*$/i, ""));
  const ids = (catalog ?? []).map((m) => m.id);
  for (const pattern of RUNTIME_PREFERENCE) {
    const base = ids.find((id) => pattern.test(id) && !/-fast$/.test(id));
    if (!base) continue;
    if (fast && ids.includes(`${base}-fast`)) return `${base}-fast`;
    return base;
  }
  const anyModel = ids.find((id) => fast || !/-fast$/.test(id)) ?? ids[0];
  return anyModel ?? (fast ? "opus-5.5-fast" : "opus-5.5");
}

/**
 * The effort to send: the one asked for, lowered to the most the model
 * supports (GPT-6.2 Sol stops at xhigh) when the catalog says what that is.
 */
export function pickEffort(model: RuntimeModel | undefined, asked: Effort = DEFAULT_EFFORT): { effort: Effort; lowered: boolean } {
  const supported = (model?.supported_effort_levels ?? []).filter((e): e is Effort => (EFFORTS as readonly string[]).includes(e));
  if (supported.length === 0 || supported.includes(asked)) return { effort: asked, lowered: false };
  const rank = EFFORTS.indexOf(asked);
  const below = supported.filter((e) => EFFORTS.indexOf(e) <= rank).sort((a, b) => EFFORTS.indexOf(b) - EFFORTS.indexOf(a));
  return { effort: below[0] ?? supported[0], lowered: true };
}
