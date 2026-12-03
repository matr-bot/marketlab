import { describe, expect, it } from "vitest";
import { DEMO_SEED } from "@/engine/demoMarket";
import { MarketFeed } from "@/engine/feed";
import { createScenarioMarket, scenarioById } from "@/engine/scenarios";
import { figureNotes } from "./figureNotes";
import { applyFrame, type MarketState } from "./marketState";

// Figure 1 (D-106) replays the rate shock on the demo seed for 90 s of sim time. These tests run that
// exact market and check that each note sits where it says, and that what it says is in the fill log.

const scn = scenarioById("rate-shock")!;

function replay(seconds: number) {
  const feed = new MarketFeed(createScenarioMarket(scn, DEMO_SEED), DEMO_SEED);
  let state: MarketState | null = null;
  const states: MarketState[] = [];
  for (let i = 0; i < seconds; i++) {
    feed.advance(10);
    state = applyFrame(state, feed.frame());
    states.push(state);
  }
  return { feed, state: state!, states };
}

const notesOf = (s: MarketState) => figureNotes(s.candles, s.frame.candleMs, s.headlines.filter((h) => h.time >= s.startTime), s.fair, s.frame.time);

describe("Figure 1's notes (D-106)", () => {
  const { feed, state, states } = replay(90);
  const notes = notesOf(state);
  // The headline's own time, from the frames (the scenario's 30 s, on the tick it was applied).
  const at = state.headlines.find((h) => h.time >= state.startTime)!.time;

  it("numbers three notes in time order: the headline, the low past fair value, the climb back", () => {
    expect(notes.map((n) => n.n)).toEqual([1, 2, 3]);
    expect(notes[0].time).toBe(at);
    expect(Math.abs(at - (state.startTime + scn.shocks[0].atSec * 1_000))).toBeLessThanOrEqual(1_000);
    expect(notes[1].time).toBeGreaterThan(notes[0].time);
    expect(notes[2].time).toBeGreaterThan(notes[1].time);
    expect(notes[0].text).toBe("RATES +0.75 vs +0.25 expected: fair value −3.0%. In a mission, the market holds here while you set your value.");
    expect(notes[1].text).toMatch(/^Panic sellers push the price \d+\.\d% below fair value\.$/);
    expect(notes[2].text).toBe("Value traders buy it back toward fair value.");
  });

  it("places note 2 at the lowest price after the headline, below fair value by the gap it states", () => {
    const after = state.candles.filter((c) => c.start + state.frame.candleMs > at);
    const low = Math.min(...after.map((c) => c.low));
    expect(notes[1].cents).toBe(low);
    const fair = [...state.fair].reverse().find((f) => f.time <= notes[1].time)!.cents;
    expect(low).toBeLessThan(fair);
    expect(notes[1].text).toContain(`${(((fair - low) / fair) * 100).toFixed(1)}% below`);
    // Note 3 is a close back at least half way from the low to fair value.
    expect(notes[2].cents).toBeGreaterThanOrEqual(low + (fair - low) / 2);
  });

  it("is true to the fill log: panic sellers lead the selling into the low, value traders net-buy the climb back", () => {
    const into = feed.attribute(at, notes[1].time + state.frame.candleMs / 2);
    const top = Object.entries(into.selling.byType).sort((a, b) => b[1] - a[1])[0][0];
    expect(top).toBe("panic");
    const climb = feed.attribute(notes[1].time - state.frame.candleMs / 2, notes[2].time);
    expect(climb.buying.byType.value ?? 0).toBeGreaterThan(climb.selling.byType.value ?? 0);
    // And at every moment of the loop, for the notes on screen then (they move while the low is set).
    for (const s of states) {
      const [, two, three] = notesOf(s);
      if (two !== undefined) {
        const sold = feed.attribute(at, two.time + s.frame.candleMs / 2).selling.byType;
        expect(Object.entries(sold).sort((a, b) => b[1] - a[1])[0][0], `t=${s.frame.time}`).toBe("panic");
      }
      if (three !== undefined) {
        const w = feed.attribute(two.time - s.frame.candleMs / 2, three.time);
        expect(w.buying.byType.value ?? 0, `t=${s.frame.time}`).toBeGreaterThan(w.selling.byType.value ?? 0);
      }
    }
  });

  it("never draws a note ahead of the market: none before the headline, and each within the frames so far", () => {
    expect(notesOf(states.find((s) => s.frame.time < at)!)).toEqual([]);
    for (const s of states) for (const n of notesOf(s)) expect(n.time).toBeLessThanOrEqual(s.frame.time + s.frame.candleMs);
    // Notes 2 and 3 appear together, once, and never move after: their first frame already shows the final ones.
    const first = states.findIndex((s) => notesOf(s).length === 3);
    for (const s of states.slice(first)) expect(notesOf(s)).toEqual(notes);
    expect(states.every((s) => notesOf(s).length !== 2)).toBe(true);
  });

  it("gives a headline that lifts value only note 1, and an empty market none", () => {
    const up = state.headlines.map((h) => ({ ...h, fairValuePct: 0.03 }));
    expect(figureNotes(state.candles, state.frame.candleMs, up.filter((h) => h.time >= state.startTime), state.fair, state.frame.time).map((n) => n.n)).toEqual([1]);
    expect(figureNotes([], state.frame.candleMs, state.headlines, state.fair, state.frame.time)).toEqual([]);
  });
});
