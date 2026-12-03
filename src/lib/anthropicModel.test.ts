import { describe, expect, it } from "vitest";
import { logsUsage, usageLine } from "./anthropicModel";

describe("usage logging (D-092)", () => {
  it("logs token counts and the stop reason only: no text, no answer, no key", () => {
    const line = usageLine("strategy", { input_tokens: 1210, output_tokens: 347 }, "end_turn");
    expect(JSON.parse(line)).toEqual({ event: "interpret_usage", tag: "strategy", input_tokens: 1210, output_tokens: 347, stop_reason: "end_turn" });
    expect(Object.keys(JSON.parse(line)).sort()).toEqual(["event", "input_tokens", "output_tokens", "stop_reason", "tag"]);
  });

  it("logs only when MARKETLAB_LOG_USAGE=1: off by default, so production logs stay quiet (D-107)", () => {
    expect(logsUsage({})).toBe(false);
    expect(logsUsage({ MARKETLAB_LOG_USAGE: "0" })).toBe(false);
    expect(logsUsage({ MARKETLAB_LOG_USAGE: "true" })).toBe(false);
    expect(logsUsage({ MARKETLAB_LOG_USAGE: "1" })).toBe(true);
  });
});
