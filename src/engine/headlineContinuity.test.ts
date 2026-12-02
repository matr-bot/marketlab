import { describe, expect, it } from "vitest";
import { demoAgents, WARMUP_TICKS } from "./demoMarket";
import { presetByCode } from "./presets";
import { Simulation } from "./simulation";

// The market keeps trading after a headline: on seed 187, calm and after FED and CEO, every one of the
// six minutes after the open still has trades, several prices, a spread, and noise and market-maker
// orders. After a shock, the first minute moves far more than the second (the reaction, then calm).

const MINUTE_MS = 60_000;
const OPEN_MS = WARMUP_TICKS * 100;
const MINUTES = 6;

interface Minute {
  arrivals: Record<string, number>;
  submissions: Record<string, number>;
  trades: number;
  prices: Set<number>;
  low: number | null;
  high: number | null;
  spreadSum: number;
  spreadSamples: number;
}

function measure(code: "CALM" | "FED" | "CEO") {
  const minutes: Minute[] = Array.from({ length: MINUTES }, () => ({
    arrivals: {}, submissions: {}, trades: 0, prices: new Set<number>(), low: null, high: null,
    spreadSum: 0, spreadSamples: 0,
  }));
  const minuteAt = (time: number) => minutes[Math.floor((time - OPEN_MS) / MINUTE_MS)];
  const types = new Map(demoAgents().map((a) => [a.id, a.agentType]));
  const sim = new Simulation({
    seed: 187, agents: demoAgents(),
    observer: {
      onArrival: (a) => {
        const m = minuteAt(a.timeMs);
        if (m) {
          const type = types.get(a.sourceId)!;
          m.arrivals[type] = (m.arrivals[type] ?? 0) + 1;
        }
      },
      onSubmit: (_id, order, _result, time) => {
        const m = minuteAt(time);
        if (m) m.submissions[order.agentType] = (m.submissions[order.agentType] ?? 0) + 1;
      },
      onTickEnd: (window) => {
        const m = minuteAt(window.end - 1);
        if (!m) return;
        const bid = sim.engine.book.bestBid();
        const ask = sim.engine.book.bestAsk();
        if (bid !== null && ask !== null) {
          m.spreadSum += ask - bid;
          m.spreadSamples++;
        }
      },
    },
  });
  sim.run(WARMUP_TICKS);
  if (code !== "CALM") sim.applyShock(presetByCode(code)!.shock, code);
  sim.run(MINUTES * MINUTE_MS / 100);
  for (const fill of sim.engine.fills) {
    const m = minuteAt(fill.time);
    if (!m) continue;
    m.trades++;
    m.prices.add(fill.price);
    m.low = m.low === null ? fill.price : Math.min(m.low, fill.price);
    m.high = m.high === null ? fill.price : Math.max(m.high, fill.price);
  }
  return minutes.map((m, i) => ({
    minute: `09:${String(40 + i).padStart(2, "0")}`,
    arrivals: m.arrivals,
    submissions: m.submissions,
    trades: m.trades,
    distinctPrices: m.prices.size,
    rangeCents: m.high! - m.low!,
    averageSpreadCents: Math.round(100 * m.spreadSum / m.spreadSamples) / 100,
  }));
}

describe("seed 187 headline continuity", () => {
  it.each(["CALM", "FED", "CEO"] as const)("keeps forming prices after %s", (code) => {
    const rows = measure(code);
    for (const row of rows) {
      expect(row.trades, `${code} ${row.minute}`).toBeGreaterThan(0);
      expect(row.distinctPrices, `${code} ${row.minute}`).toBeGreaterThan(1);
      expect(row.rangeCents, `${code} ${row.minute}`).toBeGreaterThan(0);
      expect(row.averageSpreadCents, `${code} ${row.minute}`).toBeGreaterThan(0);
      expect(row.arrivals.noise, `${code} ${row.minute}`).toBeGreaterThan(0);
      expect(row.submissions.noise, `${code} ${row.minute}`).toBeGreaterThan(0);
      expect(row.submissions.marketMaker, `${code} ${row.minute}`).toBeGreaterThan(0);
    }
    if (code !== "CALM") expect(rows[0].rangeCents).toBeGreaterThan(10 * rows[1].rangeCents);
  });
});
