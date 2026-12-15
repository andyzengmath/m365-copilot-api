import { describe, expect, it } from "vitest";
import { parseSelector } from "./chat-selector.js";

// The shape of the web client's RefreshNavPane reply on Dec 15 2026, cut down to two items.
const reply = {
  store: {
    bizchatAsAgentGpt: {
      clientPreferences: {
        modelSelectorMetadata: {
          availableModelSelectionOptions: [
            { type: "item", id: "Magic", menuItemTitle: "Auto", status: "creditNotInUse" },
            {
              type: "group",
              itemGroup: [
                {
                  type: "item",
                  id: "Gpt_63_Astra_Reasoning",
                  menuItemTitle: "GPT-6.3 Astra",
                  thinkingLevels: { options: ["low", "medium", "high", "xhigh", "max"], default: "medium" },
                  usageBasedBillingEnabled: true,
                  status: "creditInUse",
                },
              ],
            },
          ],
        },
      },
    },
    bizchatAsAgentGptWebTab: { clientPreferences: { modelSelectorMetadata: { availableModelSelectionOptions: [{ type: "item", id: "Magic", menuItemTitle: "Auto" }] } } },
  },
};

describe("parseSelector", () => {
  it("reads each tone once, with its thinking levels and credits mark, from items and item groups", () => {
    expect(parseSelector(reply)).toEqual([
      { tone: "Magic", title: "Auto", levels: [], defaultLevel: null, credits: false },
      { tone: "Gpt_63_Astra_Reasoning", title: "GPT-6.3 Astra", levels: ["low", "medium", "high", "xhigh", "max"], defaultLevel: "medium", credits: true },
    ]);
  });

  it("finds nothing in a reply without the selector", () => {
    expect(parseSelector({ store: { notebooks: [] } })).toEqual([]);
  });
});
