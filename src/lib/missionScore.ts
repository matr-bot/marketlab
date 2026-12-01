import type { ExecutionTotals } from "@/engine/executionReport";
import type { Desk } from "@/engine/simulation";

// The mission debrief's score (D-098). Pure: everything comes from the frames the page already holds.
// An event mission has three parts, each answering one question a portfolio manager would ask:
//   Valuation (40): how close was your fair value to the real one?
//   Trading (40):   did you trade at good prices relative to value? (P&L marked to fair value)
//   Execution (20): what did your own orders cost? (slippage versus the arrival mid, D-010)
// The execution mission scores completion (50) and cost (50) instead.

export interface ScorePart {
  readonly key: "valuation" | "trading" | "execution" | "completion" | "cost";
  readonly label: string;
  readonly points: number;
  readonly max: number;
  /** One sentence: what the number means, with the student's own figures. */
  readonly detail: string;
}

export interface MissionScore {
  readonly total: number;
  readonly grade: "A" | "B" | "C" | "D" | "F";
  readonly parts: readonly ScorePart[];
}

/** A headline's real fair-value change beside the student's estimate (fractions: −0.03 = −3%). */
export interface ValuationCall {
  readonly code: string;
  readonly actualPct: number;
  readonly estimatePct: number | null;
}

/** Percentage points off at which a valuation call earns nothing. */
export const VALUATION_ZERO_PP = 3;
/** P&L at fair value, in bps of what was traded, that earns full trading points. */
export const TRADING_FULL_BPS = 100;
/** Slippage (bps) that still earns full execution points, and the level that earns none. */
export const EXEC_FULL_BPS = 3;
export const EXEC_ZERO_BPS = 30;
/** The execution mission's cost part: the same, with its own bounds. */
export const COST_FULL_BPS = 5;
export const COST_ZERO_BPS = 60;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 1 at or below `full`, 0 at or above `zero`, a straight line between. */
const falling = (x: number, full: number, zero: number) => clamp01((zero - x) / (zero - full));
const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;

export function gradeOf(total: number): MissionScore["grade"] {
  if (total >= 85) return "A";
  if (total >= 70) return "B";
  if (total >= 55) return "C";
  if (total >= 40) return "D";
  return "F";
}

/** Error in percentage points between an estimate and the real change; null without an estimate. */
export function errorPp(call: ValuationCall): number | null {
  return call.estimatePct === null ? null : Math.abs(call.estimatePct - call.actualPct) * 100;
}

/**
 * P&L if every share still held were valued at fair value instead of the market price, in cents.
 * Buying below value and selling above it is what an investor is paid for; this ignores where the
 * crowd happens to leave the price when the mission ends.
 */
export function valuePnl(desk: Desk, fairValue: number): number {
  return Math.round(desk.cash + desk.position * fairValue);
}

export function scoreEventMission(calls: readonly ValuationCall[], desk: Desk, totals: ExecutionTotals | null, fairValue: number): MissionScore {
  const each = calls.map((c) => {
    const err = errorPp(c);
    return err === null ? 0 : falling(err, 0, VALUATION_ZERO_PP);
  });
  const valuation = calls.length === 0 ? 0 : (40 * each.reduce((s, x) => s + x, 0)) / calls.length;
  const callText = calls.map((c) => (c.estimatePct === null ? `${c.code}: no estimate (actual ${pct(c.actualPct)})` : `${c.code}: you said ${pct(c.estimatePct)}, actual ${pct(c.actualPct)}`)).join(" · ");

  const traded = totals !== null && totals.qty > 0 ? totals.notional : 0;
  const vPnl = valuePnl(desk, fairValue);
  const bps = traded > 0 ? (vPnl / traded) * 10_000 : 0;
  const trading = traded > 0 ? 40 * clamp01(bps / TRADING_FULL_BPS) : 0;
  const tradingText = traded > 0 ? `Marked to fair value you made ${money(vPnl)}, ${bps.toFixed(0)} bps on what you traded.` : "You didn't trade, so there was no gap between price and value to earn.";

  const slip = totals?.slippageBps ?? null;
  const execution = traded > 0 && slip !== null ? 20 * falling(slip, EXEC_FULL_BPS, EXEC_ZERO_BPS) : 0;
  const execText = traded > 0 && slip !== null ? `Your orders paid ${slip.toFixed(1)} bps versus the mid when each arrived.` : "No orders, so no execution cost to grade.";

  return finish([
    { key: "valuation", label: "Valuation", points: round1(valuation), max: 40, detail: calls.length === 0 ? "No headline landed before the debrief." : callText },
    { key: "trading", label: "Trading against value", points: round1(trading), max: 40, detail: tradingText },
    { key: "execution", label: "Execution", points: round1(execution), max: 20, detail: execText },
  ]);
}

export function scoreExecutionMission(target: { readonly qty: number; readonly side: "buy" | "sell" }, desk: Desk, totals: ExecutionTotals | null): MissionScore {
  const filled = Math.min(target.qty, Math.max(0, target.side === "buy" ? desk.position : -desk.position));
  const completion = 50 * (filled / target.qty);
  const slip = totals?.slippageBps ?? null;
  const cost = filled > 0 && slip !== null ? 50 * falling(slip, COST_FULL_BPS, COST_ZERO_BPS) : 0;
  return finish([
    { key: "completion", label: "Completion", points: round1(completion), max: 50, detail: `You ${target.side === "buy" ? "bought" : "sold"} ${filled.toLocaleString("en-US")} of ${target.qty.toLocaleString("en-US")} shares.` },
    { key: "cost", label: "Cost", points: round1(cost), max: 50, detail: slip === null || filled === 0 ? "No fills, so no cost to grade." : `You paid ${slip.toFixed(1)} bps versus the mid when each order arrived.` },
  ]);
}

function finish(parts: ScorePart[]): MissionScore {
  const total = Math.round(parts.reduce((s, p) => s + p.points, 0));
  return { total, grade: gradeOf(total), parts };
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** Cents as signed whole dollars: "+$1,234", "−$56". */
export function money(cents: number): string {
  const d = Math.round(cents / 100);
  return `${d >= 0 ? "+" : "−"}$${Math.abs(d).toLocaleString("en-US")}`;
}
