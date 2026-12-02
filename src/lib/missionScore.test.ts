import { describe, expect, it } from "vitest";
import type { ExecutionTotals } from "@/engine/executionReport";
import type { Desk } from "@/engine/simulation";
import { errorPp, gradeOf, money, positioningPoints, scoreEventMission, scoreExecutionMission, scoreSignalMission, valuePnl } from "./missionScore";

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
    expect(s.parts[1].detail).toBe("Marked to fair value you made +$5,000, 294 bps on what you traded.");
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
    expect(scoreExecutionMission({ side: "buy", qty: 50_000 }, desk(25_000, 0), totals(25_000, 0, 5)).parts.map((p) => p.points)).toEqual([25, 50]);
    expect(scoreExecutionMission({ side: "buy", qty: 50_000 }, desk(50_000, 0), totals(50_000, 0, 60)).parts.map((p) => p.points)).toEqual([50, 0]);
    // Shares bought beyond the target, or a short position, never count past the target or below zero.
    expect(scoreExecutionMission({ side: "buy", qty: 50_000 }, desk(60_000, 0), totals(60_000, 0, 5)).parts[0].points).toBe(50);
    expect(scoreExecutionMission({ side: "buy", qty: 50_000 }, desk(-100, 0), null).total).toBe(0);
  });

  it("writes money as signed whole dollars", () => {
    expect([money(123_456), money(-5_600), money(0)]).toEqual(["+$1,235", "−$56", "+$0"]);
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
    expect(s.parts.map((p) => [p.key, p.points, p.max])).toEqual([["clues", 13.3, 20], ["positioning", 30, 30], ["valuation", 30, 30], ["execution", 0, 20]]);
    expect(s.parts[0].detail).toBe("2 of 3 calls right: trust the clues that held, ignore the ones that did not.");
    expect(s.parts[1].detail).toBe("You went into the print holding 1,000 shares; marked to fair value after it, that position made $9,350.");
  });

  it("before the print lands, nothing is scored for positioning or valuation", () => {
    const s = scoreSignalMission([], "result", null, null, null);
    expect(s.total).toBe(0);
    expect(s.parts[1].detail).toBe("The print did not land before the debrief.");
  });
});
