import type { ExecutionTotals } from "@/engine/executionReport";
import type { Desk } from "@/engine/simulation";
import { ascii, formatNumber, formatQty, formatSignedDollars, formatSignedPct as pct } from "@/lib/format";

// The mission debrief's score (D-098). Pure: everything comes from the frames the page already holds.
// An event mission has three parts, each answering one question a portfolio manager would ask:
//   Valuation (40): how close was your fair value to the real one?
//   Trading (40):   did you trade at good prices relative to value? (P&L marked to fair value)
//   Execution (20): what did your own orders cost? (slippage versus the arrival mid, D-010)
// The execution mission scores completion (50) and cost (50) instead.
// Size counts (D-104): points for how well you traded are earned on a real position, so trading and
// execution scale with the shares traded up to SIZE_FULL_SHARES, and the execution mission's cost with the
// share of the target filled. One share at the bottom earns almost nothing. Parts are whole points.

export interface ScorePart {
  readonly key: "valuation" | "trading" | "execution" | "completion" | "cost" | "clues" | "positioning";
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
/** Shares traded (both sides) at which trading and execution can earn full points; linear below. */
export const SIZE_FULL_SHARES = 1_000;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 1 at or below `full`, 0 at or above `zero`, a straight line between. */
const falling = (x: number, full: number, zero: number) => clamp01((zero - x) / (zero - full));
/** 1 at SIZE_FULL_SHARES traded or more, a straight line to 0 below. */
const sizeFactor = (totals: ExecutionTotals | null) => (totals === null ? 0 : Math.min(1, totals.qty / SIZE_FULL_SHARES));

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
  const trading = traded > 0 ? 40 * clamp01(bps / TRADING_FULL_BPS) * sizeFactor(totals) : 0;
  const tradingText = traded > 0 ? `Marked to fair value you made ${money(vPnl)}, ${formatNumber(bps, 0)} bps on what you traded.` : "You didn't trade, so there was no gap between price and value to earn.";

  const slip = totals?.slippageBps ?? null;
  const execution = traded > 0 && slip !== null ? 20 * falling(slip, EXEC_FULL_BPS, EXEC_ZERO_BPS) * sizeFactor(totals) : 0;
  const execText = traded > 0 && slip !== null ? `Your orders paid ${formatNumber(slip, 1)} bps versus the mid when each arrived.` : "No orders, so no execution cost to grade.";

  return finish([
    { key: "valuation", label: "Valuation", points: whole(valuation), max: 40, detail: calls.length === 0 ? "No headline landed before the debrief." : callText },
    { key: "trading", label: "Trading against value", points: whole(trading), max: 40, detail: tradingText },
    { key: "execution", label: "Execution", points: whole(execution), max: 20, detail: execText },
  ]);
}

export function scoreExecutionMission(target: { readonly qty: number; readonly side: "buy" | "sell" }, desk: Desk, totals: ExecutionTotals | null): MissionScore {
  const filled = Math.min(target.qty, Math.max(0, target.side === "buy" ? desk.position : -desk.position));
  const completion = 50 * (filled / target.qty);
  const slip = totals?.slippageBps ?? null;
  const cost = filled > 0 && slip !== null ? 50 * falling(slip, COST_FULL_BPS, COST_ZERO_BPS) * (filled / target.qty) : 0;
  return finish([
    { key: "completion", label: "Completion", points: whole(completion), max: 50, detail: `You ${target.side === "buy" ? "bought" : "sold"} ${formatQty(filled)} of ${formatQty(target.qty)} shares.` },
    { key: "cost", label: "Cost", points: whole(cost), max: 50, detail: slip === null || filled === 0 ? "No fills, so no cost to grade." : `You paid ${formatNumber(slip, 1)} bps versus the mid when each order arrived.` },
  ]);
}

/** Positioning by result (D-099): the bps that earn full points, and the size a bet must reach for full points. */
export const POSITION_FULL_BPS = 150;
export const POSITION_FULL_SHARES = 1_000;
/** Positioning by restraint (mixed signals): full points up to this size either way, none at RESTRAINT_ZERO_SHARES. */
export const RESTRAINT_FULL_SHARES = 1_000;
export const RESTRAINT_ZERO_SHARES = 10_000;

/** The student's call on one clue beside whether it turned out right (null: no call made). */
export interface ClueCall {
  readonly right: boolean;
  readonly trusted: boolean | null;
}

/** The position held when the market stopped before the print, and what the print did to value. */
export interface PrePrint {
  readonly position: number;
  /** The last price before the print (cents). */
  readonly priceBefore: number;
  /** Fair value just after the print (cents). */
  readonly fairAfter: number;
}

/**
 * Positioning points (D-099).
 * - "result": the pre-print position's P&L from the price before the print to fair value after it, in
 *   bps of the position's value; full at POSITION_FULL_BPS, scaled by size up to POSITION_FULL_SHARES so
 *   a one-share bet cannot earn full marks.
 * - "restraint" (mixed signals): full for a position within ±RESTRAINT_FULL_SHARES, none at RESTRAINT_ZERO_SHARES.
 */
export function positioningPoints(rule: "result" | "restraint", pre: PrePrint, max = 30): number {
  const size = Math.abs(pre.position);
  if (rule === "restraint") return max * falling(size, RESTRAINT_FULL_SHARES, RESTRAINT_ZERO_SHARES);
  if (size === 0) return 0;
  const bps = ((pre.position * (pre.fairAfter - pre.priceBefore)) / (size * pre.priceBefore)) * 10_000;
  return max * clamp01(bps / POSITION_FULL_BPS) * Math.min(1, size / POSITION_FULL_SHARES);
}

export function scoreSignalMission(clues: readonly ClueCall[], rule: "result" | "restraint", pre: PrePrint | null, call: ValuationCall | null, totals: ExecutionTotals | null): MissionScore {
  const correct = clues.filter((c) => c.trusted !== null && c.trusted === c.right).length;
  const cluePoints = clues.length === 0 ? 0 : (20 * correct) / clues.length;

  const positioning = pre === null ? 0 : positioningPoints(rule, pre);
  const held = pre === null ? 0 : pre.position;
  const posText =
    pre === null
      ? "The print did not land before the debrief."
      : rule === "restraint"
        ? `You went into a mixed-signal print holding ${formatQty(held)} shares; small positions score best when the clues disagree.`
        : held === 0
          ? "You went into the print flat, so there was nothing for the clues to earn."
          : `You went into the print holding ${formatQty(held)} shares. From the price when the market held to fair value after the print, that position ${pre.position * (pre.fairAfter - pre.priceBefore) >= 0 ? "made" : "lost"} ${money(Math.abs(pre.position * (pre.fairAfter - pre.priceBefore))).slice(1)}.`;

  const err = call === null ? null : errorPp(call);
  const valuation = err === null ? 0 : 30 * falling(err, 0, VALUATION_ZERO_PP);
  const valText = call === null ? "The print did not land before the debrief." : call.estimatePct === null ? `${call.code}: no estimate (actual ${pct(call.actualPct)})` : `${call.code}: you said ${pct(call.estimatePct)}, actual ${pct(call.actualPct)}`;

  const traded = totals !== null && totals.qty > 0;
  const slip = totals?.slippageBps ?? null;
  const execution = traded && slip !== null ? 20 * falling(slip, EXEC_FULL_BPS, EXEC_ZERO_BPS) * sizeFactor(totals) : 0;
  return finish([
    { key: "clues", label: "Clue calls", points: whole(cluePoints), max: 20, detail: `${correct} of ${clues.length} calls right: trust the clues that held, ignore the ones that did not.` },
    { key: "positioning", label: "Positioning", points: whole(positioning), max: 30, detail: posText },
    { key: "valuation", label: "Valuation", points: whole(valuation), max: 30, detail: valText },
    { key: "execution", label: "Execution", points: whole(execution), max: 20, detail: traded && slip !== null ? `Your orders paid ${formatNumber(slip, 1)} bps versus the mid when each arrived.` : "No orders, so no execution cost to grade." },
  ]);
}

/** The total is the sum of the whole points shown, so the parts always add up to it. */
function finish(parts: ScorePart[]): MissionScore {
  const total = parts.reduce((s, p) => s + p.points, 0);
  return { total, grade: gradeOf(total), parts };
}

function whole(x: number): number {
  return Math.round(x);
}

/** Cents as signed whole dollars: "+$1,234", "−$56". */
const money = formatSignedDollars;

/**
 * The result a student copies for their professor (D-104): plain lines with the ASCII hyphen, never the
 * display minus, so a pasted "-6.0%" or "-$56" is a number in Excel and Google Sheets.
 */
export function resultText(title: string, seed: number, score: MissionScore): string {
  return ascii([`MarketLab · ${title} (seed ${seed})`, `Score ${score.total}/100 · grade ${score.grade}`, ...score.parts.map((p) => `${p.label}: ${p.points}/${p.max}. ${p.detail}`)].join("\n"));
}
