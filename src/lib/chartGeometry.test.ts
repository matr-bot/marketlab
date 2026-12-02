import { describe, expect, it } from "vitest";
import { MarketFeed, type Candle } from "@/engine/feed";
import { createScenarioMarket, scenarioById } from "@/engine/scenarios";
import { chartGeometry, MIN_RANGE } from "./chartGeometry";
import { applyFrame, type MarketState } from "./marketState";

const c = (start: number, low: number, high: number, close: number): Candle => ({ start, open: close, low, high, close, volume: 1 });

describe("chartGeometry (D-101)", () => {
  it("draws each candle's low–high range, so the drawn minimum is the window's lowest low, not the lowest close", () => {
    const candles = [c(0, 18_600, 18_710, 18_700), c(10_000, 17_220, 18_690, 17_600), c(20_000, 17_500, 17_700, 17_650), c(90_000, 16_000, 16_000, 16_000)];
    const g = chartGeometry(candles, 10_000, 0, 30_000);
    expect(g.band.map((b) => b.lo)).toEqual([18_600, 17_220, 17_500]); // the candle after the window is not drawn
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
    const g = chartGeometry(s.candles, s.frame.candleMs, s.startTime - 22_500, s.frame.time, s.fair.map((f) => f.cents));
    expect(Math.min(...g.band.map((b) => b.lo))).toBe(named);
    expect(g.yLo).toBeLessThan(named);
    // And the close line alone would have hidden it.
    expect(Math.min(...g.points.map((p) => p.v))).toBeGreaterThan(named);
  });
});
