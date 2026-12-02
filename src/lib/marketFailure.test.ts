import { describe, expect, it } from "vitest";
import { describeFailure } from "./marketFailure";

describe("describeFailure (D-097)", () => {
  it("names each way the simulation can stop", () => {
    expect(describeFailure("load", "x").name).toBe("The simulation worker failed to load");
    expect(describeFailure("engine", "x").name).toBe("The engine stopped on an error");
    expect(describeFailure("message", "x").name).toBe("Lost contact with the simulation worker");
  });

  it("cleans the detail and never leaves it empty", () => {
    expect(describeFailure("engine", "Uncaught Error: frame requested before start.").detail).toBe("Error: frame requested before start");
    expect(describeFailure("load", "   ").detail).toBe("no detail was reported");
    expect(describeFailure("message", undefined).detail).toBe("no detail was reported");
  });
});
