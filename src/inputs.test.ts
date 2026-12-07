import { describe, expect, it } from "vitest";
import { promptFrom } from "./inputs.js";

describe("verbatim stdin", () => {
  const wire = "  Dispatch metadata.\r\n\r\nSource \u03b1.\r\n```\n";

  it("preserves complete UTF-8 packet text only when explicitly selected", async () => {
    expect(await promptFrom([], true, async () => wire, true)).toBe(wire);
    expect(await promptFrom([], true, async () => wire)).toBe(wire.trim());
  });

  it("requires stdin alone rather than silently combining or dropping a packet", async () => {
    await expect(promptFrom(["prefix"], true, async () => wire, true)).rejects.toThrow("verbatim");
    await expect(promptFrom([], false, async () => wire, true)).rejects.toThrow("verbatim");
  });
});
