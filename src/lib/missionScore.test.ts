import { describe, expect, it } from "vitest";
import type { ExecutionTotals } from "@/engine/executionReport";
import type { Desk } from "@/engine/simulation";
import { formatSignedPct } from "./format";
import { errorPp, gradeOf, positioningPoints, resultText, scoreEventMission, scoreExecutionMission, scoreSignalMission, valuationCalls, valuePnl } from "./missionScore";
import { missionById, schedule } from "./missions";

const desk = (position: number, cash: number): Desk => ({ position, cash, mark: 0, pnl: 0, openOrders: [] });
const totals = (qty: number, notional: number, slippageBps: number | null): ExecutionTotals => ({ orders: 1, qty, notional, slippageX2: null, spreadX2: null, impactX2: null, passiveX2: null, slippageBps });

describe("mission score (D-098)", () => {
  it("grades on fixed bands", () => {
    expect([100, 85, 84.9, 70, 69, 55, 40, 39, 0].map(gradeOf)).toEqual(["A", "A", "B", "B", "C", "C", "D", "F", "F"]);
  });

  it("scores valuation by percentage points off: full when exact, half at 1.5 pp, zero at 3 pp or with no estimate", () => {
    expect(errorPp({ code: "X", actualPct: -0.06, estimatePct: -0.05 })).toBeCloseTo(1, 9);
    expect(errorPp({ code: "X", actualPct: -0.06, estimatePct: null })).toBeNull();
    const at = (estimatePct: number | null) => scoreEventMission([{ code: "X", actualPct: -0.06, estimatePct }], desk(0, 0), null, 18_000).parts[0].points;
    expect([at(-0.06), at(-0.045), at(-0.03), at(0), at(null)]).toEqual([40, 20, 0, 0, 0]);
    // Two headlines: the average of the two calls.
    const two = scoreEventMission([{ code: "A", actualPct: -0.035, estimatePct: -0.035 }, { code: "B", actualPct: 0.045, estimatePct: null }], desk(0, 0), null, 18_000);
    expect(two.parts[0].points).toBe(20);
    expect(two.parts[0].detail).toBe("A: you said −3.5%, actual −3.5% · B: no estimate (actual +4.5%)");
  });

  it("pays for buying below fair value, measured against fair value, not the last price", () => {
    // Bought 1,000 at $170.00 while fair value is $175.00: +$5,000 on $170,000 traded ≈ 294 bps → full points.
    const d = desk(1_000, -17_000_000);
    expect(valuePnl(d, 17_500)).toBe(500_000);
    const s = scoreEventMission([], d, totals(1_000, 17_000_000, 2), 17_500);
    expect(s.parts.map((p) => [p.key, p.points])).toEqual([["valuation", 0], ["trading", 40], ["execution", 20]]);
    expect(s.parts[1].detail).toBe("Marked to fair value you made +$5,000, 294 bps (2.94%; 1 bps = 0.01%) on what you traded.");
    // Half of TRADING_FULL_BPS earns half; buying above value earns nothing.
    expect(scoreEventMission([], desk(1_000, -17_000_000), totals(1_000, 17_000_000, 2), 17_085).parts[1].points).toBe(20);
    expect(scoreEventMission([], d, totals(1_000, 17_000_000, 2), 16_500).parts[1].points).toBe(0);
  });

  it("scores execution from slippage: full at 3 bps or less, zero at 30 or more", () => {
    const exec = (bps: number) => scoreEventMission([], desk(1_000, -17_000_000), totals(1_000, 17_000_000, bps), 17_000).parts[2].points;
    expect([exec(0), exec(3), exec(16.5), exec(30), exec(80)]).toEqual([20, 20, 10, 0, 0]);
  });

  it("scores no trading and no execution when nothing traded", () => {
    const s = scoreEventMission([{ code: "X", actualPct: -0.03, estimatePct: -0.03 }], desk(0, 0), null, 18_000);
    expect([s.total, s.grade]).toEqual([40, "D"]);
    expect(s.parts[2].detail).toBe("No orders, so no execution cost to grade.");
  });

  it("scores an execution mission on completion and cost", () => {
    // Cost is earned on the shares actually bought (D-104): half the target at no cost earns half of 50.
    expect(scoreExecutionMission({ side: "buy", qty: 50_000 }, desk(25_000, 0), totals(25_000, 0, 5)).parts.map((p) => p.points)).toEqual([25, 25]);
    expect(scoreExecutionMission({ side: "buy", qty: 50_000 }, desk(50_000, 0), totals(50_000, 0, 60)).parts.map((p) => p.points)).toEqual([50, 0]);
    // Shares bought beyond the target, or a short position, never count past the target or below zero.
    expect(scoreExecutionMission({ side: "buy", qty: 50_000 }, desk(60_000, 0), totals(60_000, 0, 5)).parts[0].points).toBe(50);
    expect(scoreExecutionMission({ side: "buy", qty: 50_000 }, desk(-100, 0), null).total).toBe(0);
  });

  // D-104: points for how well you traded are earned on a real position.
  it("one share at the bottom earns almost nothing for trading or execution, however good the price", () => {
    // One share bought at $170.00 with fair value $175.00: 294 bps, no slippage. Full marks before D-104.
    const one = scoreEventMission([], desk(1, -17_000), totals(1, 17_000, 0), 17_500);
    expect(one.parts.map((p) => [p.key, p.points])).toEqual([["valuation", 0], ["trading", 0], ["execution", 0]]);
    // The same trade scales linearly with size up to 1,000 shares.
    const at = (n: number) => scoreEventMission([], desk(n, -17_000 * n), totals(n, 17_000 * n, 0), 17_500).parts.map((p) => p.points);
    expect([at(100), at(500), at(1_000), at(5_000)]).toEqual([[0, 4, 2], [0, 20, 10], [0, 40, 20], [0, 40, 20]]);
    // A perfect estimate plus one share is no longer 100: it is the valuation alone.
    expect(scoreEventMission([{ code: "X", actualPct: -0.06, estimatePct: -0.06 }], desk(1, -17_000), totals(1, 17_000, 0), 17_500).total).toBe(40);
  });

  it("a part scaled down by size says so in its detail line; one earning full points or nothing for another reason does not", () => {
    const one = scoreEventMission([], desk(1, -17_000), totals(1, 17_000, 0), 17_500);
    expect(one.parts[1].detail).toBe("Marked to fair value you made +$5, 294 bps (2.94%; 1 bps = 0.01%) on what you traded. You traded 1 share; full points need 1,000, so this part is scaled to 0.");
    expect(one.parts[2].detail).toBe("Your orders paid 0.0 bps (0.000%) more than the price when you sent each order. You traded 1 share; full points need 1,000, so this part is scaled to 0.");
    const half = scoreEventMission([], desk(500, -8_500_000), totals(500, 8_500_000, 0), 17_500);
    expect(half.parts[1].detail).toBe("Marked to fair value you made +$2,500, 294 bps (2.94%; 1 bps = 0.01%) on what you traded. You traded 500 shares; full points need 1,000, so this part is scaled to 20.");
    // Full size: no note. Bought above value: 0 for the price, not the size, so no note either.
    expect(scoreEventMission([], desk(1_000, -17_000_000), totals(1_000, 17_000_000, 0), 17_500).parts[1].detail).toBe("Marked to fair value you made +$5,000, 294 bps (2.94%; 1 bps = 0.01%) on what you traded.");
    expect(scoreEventMission([], desk(1, -17_000), totals(1, 17_000, 50), 16_500).parts.map((p) => p.detail)).toEqual([
      "No headline landed before the debrief.",
      "Marked to fair value you made −$5, −294 bps (−2.94%; 1 bps = 0.01%) on what you traded.",
      "Your orders paid 50.0 bps (0.500%) more than the price when you sent each order.",
    ]);
  });

  it("the execution mission's cost says when it was scaled by the share of the target filled", () => {
    expect(scoreExecutionMission({ side: "buy", qty: 50_000 }, desk(1, 0), totals(1, 0, 0)).parts[1].detail).toBe("Your orders paid 0.0 bps (0.000%; 1 bps = 0.01%) more than the price when you sent each order. You bought 1 of 50,000 shares; full points need all of them, so this part is scaled to 0.");
    expect(scoreExecutionMission({ side: "buy", qty: 50_000 }, desk(50_000, 0), totals(50_000, 0, 0)).parts[1].detail).toBe("Your orders paid 0.0 bps (0.000%; 1 bps = 0.01%) more than the price when you sent each order.");
  });

  it("the execution mission's cost is earned on the shares filled: one share of 50,000 at no cost earns nothing", () => {
    expect(scoreExecutionMission({ side: "buy", qty: 50_000 }, desk(1, 0), totals(1, 0, 0)).parts.map((p) => p.points)).toEqual([0, 0]);
  });

  it("shows whole points, and the total is the sum of the parts shown", () => {
    const s = scoreEventMission([{ code: "X", actualPct: -0.06, estimatePct: -0.0537 }], desk(1_000, -17_000_000), totals(1_000, 17_000_000, 7.7), 17_085);
    expect(s.parts.every((p) => Number.isInteger(p.points))).toBe(true);
    expect(s.total).toBe(s.parts.reduce((sum, p) => sum + p.points, 0));
  });

  it("execution is said in bps with its percent, as more than the price when you sent each order; bps is explained on first use", () => {
    const s = scoreEventMission([], desk(1_000, -17_000_000), totals(1_000, 17_000_000, 0.7), 17_500);
    // Trading is the debrief's first bps, so it carries the explanation and execution does not repeat it.
    expect(s.parts[1].detail).toContain("bps (2.94%; 1 bps = 0.01%)");
    expect(s.parts[2].detail).toBe("Your orders paid 0.7 bps (0.007%) more than the price when you sent each order.");
    // Price improvement is a gain, said as one.
    expect(scoreEventMission([], desk(1_000, -17_000_000), totals(1_000, 17_000_000, -0.4), 17_500).parts[2].detail).toBe(
      "Your orders got 0.4 bps (0.004%) better than the price when you sent each order.",
    );
    // The execution mission's cost is its first bps.
    expect(scoreExecutionMission({ side: "buy", qty: 50_000 }, desk(50_000, 0), totals(50_000, 0, 12.5)).parts[1].detail).toBe(
      "Your orders paid 12.5 bps (0.125%; 1 bps = 0.01%) more than the price when you sent each order.",
    );
  });

  it("the copied result uses the ASCII hyphen, so pasted numbers are numbers in Excel and Sheets", () => {
    const s = scoreEventMission([{ code: "FRAUD", actualPct: -0.06, estimatePct: -0.05 }], desk(1_000, -17_500_000), totals(1_000, 17_500_000, 2), 17_000);
    expect(s.parts[0].detail).toBe("FRAUD: you said −5.0%, actual −6.0%"); // the page shows the true minus
    const text = resultText("Accounting fraud", 4103, s);
    expect(text).not.toContain("−");
    expect(text.split("\n")).toEqual([
      "MarketLab · Accounting fraud (seed 4103)",
      `Score ${s.total}/100 · grade ${s.grade}`,
      `Valuation: ${s.parts[0].points}/40. FRAUD: you said -5.0%, actual -6.0%`,
      "Trading against value: 0/40. Marked to fair value you made -$5,000, -286 bps (-2.86%; 1 bps = 0.01%) on what you traded.",
      `Execution: ${s.parts[2].points}/20. Your orders paid 2.0 bps (0.020%) more than the price when you sent each order.`,
    ]);
  });
});

describe("Alt-data edge score (D-099)", () => {
  const pre = (position: number, priceBefore = 18_700, fairAfter = 19_635) => ({ position, priceBefore, fairAfter }); // +5%

  it("positioning by result: full only at 1,000 shares or more, scaled linearly below, so a one-share bet cannot earn full marks", () => {
    // +5% on the position is 500 bps, past POSITION_FULL_BPS: the size alone decides.
    expect([1, 100, 500, 999, 1_000, 5_000].map((n) => positioningPoints("result", pre(n)))).toEqual([0.03, 3, 15, 29.97, 30, 30]);
    expect(positioningPoints("result", pre(0))).toBe(0);
    // Short into a beat loses: no points, whatever the size.
    expect(positioningPoints("result", pre(-5_000))).toBe(0);
    // A small move scales: +0.75% is half of 150 bps.
    expect(positioningPoints("result", pre(2_000, 20_000, 20_150))).toBeCloseTo(15, 9);
  });

  it("positioning by restraint (mixed signals): full within ±1,000 shares, none at 10,000, either side", () => {
    expect([0, 1_000, -1_000, 5_500, -5_500, 10_000, 20_000].map((n) => positioningPoints("restraint", pre(n)))).toEqual([30, 30, 30, 15, 15, 0, 0]);
  });

  it("scores clue calls by trusting the right clues and ignoring the wrong ones; no call is a miss", () => {
    const calls = [
      { right: false, trusted: false },
      { right: true, trusted: true },
      { right: true, trusted: null },
    ];
    const s = scoreSignalMission(calls, "result", pre(1_000), { code: "EARN", actualPct: 0.05, estimatePct: 0.05 }, null);
    expect(s.parts.map((p) => [p.key, p.points, p.max])).toEqual([["clues", 13, 20], ["positioning", 30, 30], ["valuation", 30, 30], ["execution", 0, 20]]);
    expect(s.parts[0].detail).toBe("2 of 3 calls right: trust the clues that held, ignore the ones that did not.");
    // Named for what it measures (D-104): the bet, from the price when the market held; "P&L at fair value" also counts what the orders cost.
    expect(s.parts[1].detail).toBe("You went into the print holding 1,000 shares. From the price when the market held to fair value after the print, that position made $9,350.");
  });

  it("alt-data positioning and execution say when size scaled them", () => {
    const s1 = scoreSignalMission([], "result", pre(1), null, totals(1, 18_700, 0));
    expect(s1.parts[1].detail).toBe("You went into the print holding 1 share. From the price when the market held to fair value after the print, that position made $9. You held 1 share; full points need 1,000, so this part is scaled to 0.");
    expect(s1.parts[3].detail).toBe("Your orders paid 0.0 bps (0.000%; 1 bps = 0.01%) more than the price when you sent each order. You traded 1 share; full points need 1,000, so this part is scaled to 0.");
    // Short into a beat loses on the price, not the size: no note.
    expect(scoreSignalMission([], "result", pre(-500), null, null).parts[1].detail).not.toContain("scaled");
  });

  it("execution in the alt-data mission also scales with size: one share earns almost nothing", () => {
    const at = (n: number) => scoreSignalMission([], "result", pre(n), null, totals(n, 18_700 * n, 0)).parts[3].points;
    expect([at(1), at(500), at(1_000)]).toEqual([0, 10, 20]);
  });

  it("before the print lands, nothing is scored for positioning or valuation", () => {
    const s = scoreSignalMission([], "result", null, null, null);
    expect(s.total).toBe(0);
    expect(s.parts[1].detail).toBe("The print did not land before the debrief.");
  });
});

describe("finishing early (Codex review)", () => {
  it("Miss then a guidance cut, finished after MISS: CUT is not reached and scores 0, so valuation is half", () => {
    const plan = schedule(missionById("earnings-miss")!);
    expect(plan.map((h) => h.code)).toEqual(["MISS", "CUT"]);
    const exact = new Map([[0, { estimatePct: plan[0].fairValuePct }]]);
    const calls = valuationCalls(plan, [{ index: 0, fairValuePct: plan[0].fairValuePct }], exact);
    expect(calls.map((c) => [c.code, c.reached])).toEqual([["MISS", true], ["CUT", false]]);
    const s = scoreEventMission(calls, desk(0, 0), null, 18_000);
    expect(s.parts[0].points).toBe(20); // a perfect MISS, and 0 for the CUT the student never faced
    expect(s.parts[0].detail).toBe(`MISS: you said ${formatSignedPct(plan[0].fairValuePct)}, actual ${formatSignedPct(plan[0].fairValuePct)} · CUT: not reached (actual ${formatSignedPct(plan[1].fairValuePct)})`);
    // Before, only landed headlines counted: the same run scored the full 40.
    expect(scoreEventMission(calls.slice(0, 1), desk(0, 0), null, 18_000).parts[0].points).toBe(40);
  });

  it("finished before any headline: every call is not reached and valuation is 0", () => {
    const plan = schedule(missionById("earnings-miss")!);
    const s = scoreEventMission(valuationCalls(plan, [], new Map()), desk(0, 0), null, 18_000);
    expect(s.parts[0].points).toBe(0);
    expect(s.parts[0].detail).toContain("MISS: not reached");
    expect(s.parts[0].detail).toContain("CUT: not reached");
  });

  it("a landed headline without an estimate still says no estimate, not not reached", () => {
    const plan = schedule(missionById("earnings-miss")!);
    const calls = valuationCalls(plan, [{ index: 0, fairValuePct: plan[0].fairValuePct }, { index: 1, fairValuePct: plan[1].fairValuePct }], new Map());
    expect(calls.every((c) => c.reached)).toBe(true);
    expect(scoreEventMission(calls, desk(0, 0), null, 18_000).parts[0].detail).toContain("CUT: no estimate");
  });
});
