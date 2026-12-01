import { describe, expect, it } from "vitest";
import { createDemoMarket, DEMO_SEED } from "@/engine/demoMarket";
import { MarketFeed, type Frame } from "@/engine/feed";
import { createScenarioMarket, scenarioById } from "@/engine/scenarios";
import { applyFrame, MAX_CANDLES, MAX_TAPE, scenarioProgress, type MarketState } from "./marketState";

/** Fold `n` frames taken every `ticks` ticks, as the page does. */
function fold(n: number, ticks: number, feed = new MarketFeed(createDemoMarket(), DEMO_SEED)) {
  let state: MarketState | null = null;
  for (let i = 0; i < n; i++) {
    feed.advance(ticks);
    state = applyFrame(state, feed.frame());
  }
  return { state: state!, feed };
}

describe("applyFrame: the page's view of the market, folded from frames", () => {
  it("keeps every candle exactly as the engine built it", () => {
    const { state, feed } = fold(200, 3);
    const all = new MarketFeed(createDemoMarket(), DEMO_SEED); // the same market, taken as one frame
    all.advance(600);
    expect(state.candles).toEqual(all.frame().candles);
    expect(state.frame.time).toBe(feed.sim.clock.now);
    expect(state.frameCount).toBe(200);
  });

  it("keeps the newest trades for TAPE, newest first", () => {
    const { state, feed } = fold(300, 2);
    const fills = feed.sim.engine.fills;
    expect(state.tape).toHaveLength(MAX_TAPE);
    expect(state.tape.map((t) => t.seq)).toEqual(fills.slice(-MAX_TAPE).reverse().map((f) => f.seq));
  });

  it("keeps the same tape and candle arrays when a frame brings nothing new", () => {
    const { state, feed } = fold(50, 5);
    const next = applyFrame(state, feed.frame()); // nothing ran since the last frame
    expect(next.tape).toBe(state.tape);
    expect(next.candles).toBe(state.candles);
  });

  it("keeps at most one hour of candles", () => {
    const { state } = fold(40, 1_000); // 66 minutes
    expect(state.candles).toHaveLength(MAX_CANDLES);
    const starts = state.candles.map((c) => c.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(new Set(starts).size).toBe(starts.length);
  });

  it("starts from nothing on the first frame", () => {
    const empty: Frame = { ...new MarketFeed(createDemoMarket(), DEMO_SEED).frame() };
    const s = applyFrame(null, empty);
    expect([s.candles, s.tape, s.frameCount]).toEqual([[], [], 1]);
  });
});

describe("applyFrame: headlines", () => {
  it("keeps each headline once and attaches its first-minute P&L when it arrives", () => {
    const feed = new MarketFeed(createDemoMarket(), DEMO_SEED);
    feed.advance(100);
    let state = applyFrame(null, feed.frame());
    feed.applyPreset("FED");
    feed.advance(1);
    state = applyFrame(state, feed.frame());
    expect(state.headlines.map((h) => [h.code, h.pnlByType])).toEqual([["RATES", null]]);
    for (let i = 0; i < 61; i++) {
      feed.advance(10);
      state = applyFrame(state, feed.frame());
    }
    expect(state.headlines).toHaveLength(1);
    expect(state.headlines[0].pnlByType?.marketMaker).toBeTypeOf("number");
  });

  it("keeps the last 50 headlines", () => {
    const feed = new MarketFeed(createDemoMarket(), DEMO_SEED);
    let state: MarketState | null = null;
    for (let i = 0; i < 55; i++) {
      feed.applyPreset("DOWNGRADE");
      feed.advance(30);
      state = applyFrame(state, feed.frame());
    }
    expect(state!.headlines).toHaveLength(50);
    expect(state!.headlines[0].seq).toBe(5);
  });
});

describe("applyFrame: the student's desk, orders and execution report", () => {
  const scenario = scenarioById("quiet-buy")!;
  const fresh = () => new MarketFeed(createScenarioMarket(scenario), scenario.seed);

  it("remembers when the scenario opened, and keeps the latest desk and report", () => {
    const feed = fresh();
    let state = applyFrame(null, feed.frame());
    expect(state.startTime).toBe(feed.sim.clock.now);
    expect(state.desk.position).toBe(0);
    expect(state.exr).toBeNull();
    feed.submitOrder({ type: "market", side: "buy", qty: 800 });
    feed.advance(1);
    state = applyFrame(state, feed.frame());
    const withReport = state.exr;
    expect(state.startTime).toBe(feed.sim.clock.now - 100); // unchanged by later frames
    expect(state.desk.position).toBe(800);
    expect(withReport?.totals.qty).toBe(800);
    feed.advance(5);
    state = applyFrame(state, feed.frame()); // nothing new: the report is kept, not cleared
    expect(state.exr).toBe(withReport);
  });

  it("keeps the last 50 order outcomes, oldest first", () => {
    const feed = fresh();
    let state: MarketState | null = null;
    for (let i = 0; i < 60; i++) {
      feed.submitOrder({ type: "limit", side: "buy", qty: 100, price: 100 });
      feed.advance(1);
      state = applyFrame(state, feed.frame());
    }
    expect(state!.userEvents).toHaveLength(50);
    expect(state!.userEvents[0].seq).toBe(10);
    expect(state!.userEvents.at(-1)!.seq).toBe(59);
  });

  it("scenarioProgress: price since the open, and progress toward the target", () => {
    const feed = fresh();
    let state = applyFrame(null, feed.frame());
    let p = scenarioProgress(state, scenario);
    expect(p.elapsedSec).toBe(0);
    expect(p.open).not.toBeNull();
    expect(p.target).toEqual({ side: "buy", qty: 50_000, filled: 0, remaining: 50_000, slippageBps: null });
    feed.submitOrder({ type: "market", side: "buy", qty: 5_000 });
    feed.advance(300);
    state = applyFrame(state, feed.frame());
    p = scenarioProgress(state, scenario);
    expect(p.elapsedSec).toBe(30);
    expect(p.target).toMatchObject({ filled: 5_000, remaining: 45_000 });
    expect(p.target!.slippageBps).toBeGreaterThan(0);
    expect(p.low!).toBeLessThanOrEqual(p.last!);
    expect(p.high!).toBeGreaterThanOrEqual(p.last!);
    expect(p.changePct).toBeCloseTo((p.last! - p.open!) / p.open!, 12);
    // A scenario without a target reports none.
    expect(scenarioProgress(state, scenarioById("rate-shock")!).target).toBeNull();
  });

  it("a sell target counts shares held short, and never more than the target", () => {
    const sellScenario = { ...scenario, target: { side: "sell" as const, qty: 1_000 } };
    const feed = fresh();
    let state = applyFrame(null, feed.frame());
    feed.submitOrder({ type: "market", side: "sell", qty: 2_500 });
    feed.advance(1);
    state = applyFrame(state, feed.frame());
    expect(scenarioProgress(state, sellScenario).target).toMatchObject({ filled: 1_000, remaining: 0 });
  });
});

describe("applyFrame: fair value for the mission debrief (D-098)", () => {
  it("keeps one sample per sim second, each the fair value of the frame it came from, whatever the frame rate", () => {
    const feed = new MarketFeed(createDemoMarket(DEMO_SEED), DEMO_SEED);
    const byTime = new Map<number, number>();
    let state: MarketState | null = null;
    for (let i = 0; i < 60; i++) {
      feed.advance(i % 3); // frames of 0, 1 and 2 ticks: several frames per sim second
      const frame = feed.frame();
      if (!byTime.has(frame.time)) byTime.set(frame.time, frame.fairValue);
      state = applyFrame(state, frame);
    }
    const fair = state!.fair;
    expect(fair[0].time).toBe(state!.startTime);
    expect(fair.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < fair.length; i++) expect(fair[i].time - fair[i - 1].time).toBeGreaterThanOrEqual(1_000);
    for (const f of fair) expect(f.cents).toBe(byTime.get(f.time));
  });
});
