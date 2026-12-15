// The web client's model selector, read without a chat turn: which Chat tones the account is
// offered now, and the thinking levels (reasoning efforts) of each. The proxy's
// scripts/chathub-tones.mjs sends the same request (its docs/hypotheses.md §62 F177, §73 F210).
// The reply also holds the account's conversation list; only the selector is read from it.

export const SELECTOR_URL = "https://copilot.cloud.microsoft/resources/app-shell-action";
/** The scope the web app's own sign-in asks for; the Chat token gets a reply without the selector. */
export const SELECTOR_SCOPES = ["https://m365.cloud.microsoft/v2/M365Copilot.Read.All"];
const STORES = ["bizchatAsAgentGpt", "bizchatAsAgentGptWebTab"];

export interface SelectorItem {
  /** The tone the item sends. */
  tone: string;
  title: string;
  /** Its thinking levels, lowest first; empty when it offers none. */
  levels: string[];
  defaultLevel: string | null;
  /** The client marks it as using Copilot credits. */
  credits: boolean;
}

/** The selector's items, each tone once. */
export function parseSelector(reply: unknown): SelectorItem[] {
  const items = new Map<string, SelectorItem>();
  for (const store of STORES) {
    const options = (reply as any)?.store?.[store]?.clientPreferences?.modelSelectorMetadata?.availableModelSelectionOptions;
    if (!Array.isArray(options)) continue;
    for (const option of options) {
      for (const item of [option, ...(Array.isArray(option?.itemGroup) ? option.itemGroup : [])]) {
        if (item?.type !== "item" || typeof item.id !== "string" || items.has(item.id)) continue;
        const levels = Array.isArray(item.thinkingLevels?.options) ? item.thinkingLevels.options.filter((l: unknown): l is string => typeof l === "string") : [];
        items.set(item.id, {
          tone: item.id,
          title: typeof item.menuItemTitle === "string" ? item.menuItemTitle : item.id,
          levels,
          defaultLevel: typeof item.thinkingLevels?.default === "string" ? item.thinkingLevels.default : null,
          credits: item.status === "creditInUse" || item.usageBasedBillingEnabled === true,
        });
      }
    }
  }
  return [...items.values()];
}

/** POST {"action":"RefreshNavPane"} and parse the selector out of the reply. */
export async function readSelector(getToken: () => Promise<string>, fetchImpl: typeof fetch = fetch, signal?: AbortSignal): Promise<SelectorItem[]> {
  const res = await fetchImpl(SELECTOR_URL, {
    method: "POST",
    redirect: "manual",
    headers: { authorization: `Bearer ${await getToken()}`, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ action: "RefreshNavPane" }),
    signal,
  });
  if (res.status >= 300 && res.status < 400) throw new Error(`HTTP ${res.status}: the selector didn't accept the token`);
  if (!res.ok) throw new Error(`HTTP ${res.status} from the model selector`);
  if (!/json/i.test(res.headers.get("content-type") ?? "")) throw new Error("the model selector answered without JSON");
  const items = parseSelector(await res.json());
  if (items.length === 0) throw new Error("the model selector's reply listed no models");
  return items;
}
