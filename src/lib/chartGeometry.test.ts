import { describe, expect, it } from "vitest";
import { MarketFeed, type Candle } from "@/engine/feed";
import { createScenarioMarket, scenarioById } from "@/engine/scenarios";
import { chartGeometry, MIN_RANGE } from "./chartGeometry";
import { applyFrame, type MarketState } from "./marketState";

const c = (start: number, low: number, high: number, close: number): Candle => ({ start, open: close, low, high, close, volume: 1 });

describe("chartGeometry (D-101, D-102)", () => {
  it("draws each candle's low–high range, so the drawn minimum is the window's lowest low, not the lowest close", () => {
    const candles = [c(0, 18_600, 18_710, 18_700), c(10_000, 17_220, 18_690, 17_600), c(20_000, 17_500, 17_700, 17_650), c(90_000, 16_000, 16_000, 16_000)];
    const g = chartGeometry(candles, 10_000, 0, 30_000);
    expect(g.band.map((b) => b.lo)).toEqual([18_600, 17_220, 17_500]); // the candle after the window is not drawn
    expect(g.band.map((b) => [b.t0, b.t1])).toEqual([[0, 10_000], [10_000, 20_000], [20_000, 30_000]]); // one bar per slot
    expect(Math.min(...g.band.map((b) => b.lo))).toBe(17_220);
    expect(Math.min(...g.points.map((p) => p.v))).toBe(17_600); // the close line alone would hide the 172.20 low
    expect(g.yLo).toBeLessThan(17_220);
    expect(g.yHi).toBeGreaterThan(18_710);
  });

  it("never draws less than ±0.5% of the price: a 10¢ wobble in a calm market stays small", () => {
    const calm = [c(0, 18_700, 18_705, 18_702), c(10_000, 18_695, 18_705, 18_700)];
    const g = chartGeometry(calm, 10_000, 0, 20_000);
    expect(g.yHi - g.yLo).toBeGreaterThanOrEqual(18_700 * MIN_RANGE);
    expect((g.yHi + g.yLo) / 2).toBeCloseTo(18_700, 0); // centred on the data
    // A real move is drawn at its own size.
    const move = chartGeometry([c(0, 18_000, 18_700, 18_100)], 10_000, 0, 10_000);
    expect(move.yHi - move.yLo).toBeGreaterThan(700);
  });

  it("plots each close at its candle's end, a still-open candle up to now, and holds the line flat to a headline inside a slot", () => {
    const candles = [c(0, 18_690, 18_710, 18_700), c(10_000, 18_600, 18_720, 18_650), c(20_000, 17_000, 18_660, 17_100)];
    const g = chartGeometry(candles, 10_000, 0, 30_000, [], [25_000], 28_000);
    expect(g.points).toEqual([
      { t: 0, v: 18_700 }, // the first candle's open at its start
      { t: 10_000, v: 18_700 },
      { t: 20_000, v: 18_650 },
      { t: 25_000, v: 18_650 }, // flat up to the headline
      { t: 28_000, v: 17_100 }, // the open candle, drawn to now
    ]);
    expect(g.band.at(-1)).toEqual({ t0: 25_000, t1: 28_000, lo: 17_000, hi: 18_660 });
    // A headline on a slot boundary splits nothing.
    expect(chartGeometry(candles, 10_000, 0, 30_000, [], [20_000]).band.map((b) => b.t0)).toEqual([0, 10_000, 20_000]);
  });

  it("holds every level given (fair value, estimates, fills) inside the scale", () => {
    const g = chartGeometry([c(0, 18_700, 18_710, 18_705)], 10_000, 0, 10_000, [17_500, 19_000]);
    expect(g.yLo).toBeLessThan(17_500);
    expect(g.yHi).toBeGreaterThan(19_000);
  });

  it("on the fraud mission's own market, the debrief chart's band reaches the low the debrief names", () => {
    const fraud = scenarioById("fraud")!;
    const feed = new MarketFeed(createScenarioMarket(fraud, fraud.seed), fraud.seed);
    let state: MarketState | null = null;
    for (let i = 0; i < 90; i++) {
      feed.advance(10); // 90 s: calm, the headline at 25 s, the crash and the recovery
      state = applyFrame(state, feed.frame());
    }
    const s = state!;
    const at = s.startTime + fraud.shocks[0].atSec * 1_000;
    // What the debrief's story says the price bottomed at: the lowest low from 10 s before the headline.
    const named = Math.min(...s.candles.filter((x) => x.start >= at - 10_000).map((x) => x.low));
    const g = chartGeometry(s.candles, s.frame.candleMs, s.startTime - 22_500, s.frame.time, s.fair.map((f) => f.cents), [at], s.frame.time);
    expect(Math.min(...g.band.map((b) => b.lo))).toBe(named);
    expect(g.yLo).toBeLessThan(named);
    // And the close line alone would have hidden it.
    expect(Math.min(...g.points.map((p) => p.v))).toBeGreaterThan(named);
  });

  // D-102: the market holds before each headline, so the chart must not show it moving before the marker.
  // A run that held at the headline is the pre-headline market; every point and bar drawn left of the
  // marker in the full run must be one that run drew too, and the line must reach the marker unchanged.
  for (const id of ["fraud", "rate-shock"]) {
    it(`on ${id}, nothing drawn left of the headline marker differs from the pre-headline market`, () => {
      const scn = scenarioById(id)!;
      const run = (holdAt?: number) => {
        const feed = new MarketFeed(createScenarioMarket(scn, scn.seed), scn.seed);
        let st: MarketState | null = null;
        for (let i = 0; i < 90; i++) {
          feed.advance(10, holdAt);
          st = applyFrame(st, feed.frame());
        }
        return st!;
      };
      const full = run();
      const at = full.startTime + scn.shocks[0].atSec * 1_000;
      const held = run(at);
      expect(held.frame.time).toBe(at);
      const x0 = full.startTime - 22_500;
      const g = chartGeometry(full.candles, full.frame.candleMs, x0, full.frame.time, [], [at], full.frame.time);
      const pre = chartGeometry(held.candles, held.frame.candleMs, x0, held.frame.time, [], [at], held.frame.time);
      const key = (p: { t: number; v: number }) => `${p.t}:${p.v}`;
      const left = g.points.filter((p) => p.t < at);
      expect(left.length).toBeGreaterThan(2);
      expect(left.map(key).every((k) => pre.points.map(key).includes(k))).toBe(true);
      const bars = g.band.filter((b) => b.t0 < at);
      expect(bars.length).toBeGreaterThan(1);
      for (const b of bars) {
        expect(b.t1).toBeLessThanOrEqual(at);
        expect(pre.band).toContainEqual(b);
      }
      // The line reaches the marker at the last price drawn before it, and moves only after.
      const atMarker = g.points.find((p) => p.t === at)!;
      expect(atMarker.v).toBe(left.at(-1)!.v);
      expect(g.points.some((p) => p.t > at && p.v !== atMarker.v)).toBe(true);
    });
  }
});
