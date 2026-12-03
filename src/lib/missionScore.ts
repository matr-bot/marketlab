import type { ExecutionTotals } from "@/engine/executionReport";
import type { Desk } from "@/engine/simulation";
import { ascii, formatNumber, formatQty, formatSignedDollars, formatSignedPct as pct } from "@/lib/format";

// The mission debrief's score (D-098). Pure: everything comes from the frames the page already holds.
// An event mission has three parts, each answering one question a portfolio manager would ask:
//   Valuation (40): how close was your fair value to the real one?
//   Trading (40):   did you trade at good prices relative to value? (P&L marked to fair value)
//   Execution (20): what did your own orders cost? (slippage versus the arrival mid)
// The execution mission scores completion (50) and cost (50) instead.
// Size counts: points for how well you traded are earned on a real position, so trading and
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
  /** False for a scheduled headline the market never reached before the debrief: it scores 0. */
  readonly reached?: boolean;
}

/**
 * One call per scheduled headline, in schedule order: a headline that landed carries the student's estimate
 * (or none) and the engine's own fair-value move; one the market never reached, because the student
 * finished early, scores 0 and says so. Finishing early cannot raise the valuation average.
 */
export function valuationCalls(
  plan: readonly { readonly code: string; readonly fairValuePct: number }[],
  landed: readonly { readonly index: number; readonly fairValuePct: number }[],
  estimates: ReadonlyMap<number, { readonly estimatePct: number }>,
): ValuationCall[] {
  return plan.map((h, i) => {
    const l = landed.find((x) => x.index === i);
    return l === undefined
      ? { code: h.code, actualPct: h.fairValuePct, estimatePct: null, reached: false }
      : { code: h.code, actualPct: l.fairValuePct, estimatePct: estimates.get(i)?.estimatePct ?? null, reached: true };
  });
}

/** Percentage points off at which a valuation call earns nothing. */
const VALUATION_ZERO_PP = 3;
/** P&L at fair value, in bps of what was traded, that earns full trading points. */
export const TRADING_FULL_BPS = 100;
/** Slippage (bps) that still earns full execution points, and the level that earns none. */
const EXEC_FULL_BPS = 3;
const EXEC_ZERO_BPS = 30;
/** The execution mission's cost part: the same, with its own bounds. */
const COST_FULL_BPS = 5;
const COST_ZERO_BPS = 60;
/** Shares traded (both sides) at which trading and execution can earn full points; linear below. */
const SIZE_FULL_SHARES = 1_000;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 1 at or below `full`, 0 at or above `zero`, a straight line between. */
const falling = (x: number, full: number, zero: number) => clamp01((zero - x) / (zero - full));
/** 1 at SIZE_FULL_SHARES traded or more, a straight line to 0 below. */
const sizeFactor = (totals: ExecutionTotals | null) => (totals === null ? 0 : Math.min(1, totals.qty / SIZE_FULL_SHARES));
const sharesText = (n: number) => `${formatQty(n)} ${Math.abs(n) === 1 ? "share" : "shares"}`;

/**
 * A part's detail, with the reason when size cut its points: without it, "0 / 40" beside "294 bps on what
 * you traded" reads like a bug. Said only when the part would have earned more at full size.
 */
function scaledBy(detail: string, unscaled: number, points: number, reason: string): string {
  return whole(unscaled) > whole(points) ? `${detail} ${reason}, so this part is scaled to ${whole(points)}.` : detail;
}

/**
 * Basis points with their percent: "0.7 bps (0.007%)". The first in a debrief also says what a basis point
 * is, "294 bps (2.94%; 1 bps = 0.01%)", so every later one reads without a glossary.
 */
function bpsText(bps: number, digits: number, first: boolean): string {
  return `${formatNumber(bps, digits)} bps (${formatNumber(bps / 100, digits + 2)}%${first ? "; 1 bps = 0.01%" : ""})`;
}

/** Slippage against the arrival mid, said as the price when the student sent each order; negative is a gain. */
function slipText(slip: number, first: boolean): string {
  return slip < 0
    ? `Your orders got ${bpsText(-slip, 1, first)} better than the price when you sent each order.`
    : `Your orders paid ${bpsText(slip, 1, first)} more than the price when you sent each order.`;
}

/** "You traded 1 share; full points need 1,000" — the reason for a part scaled by shares traded. */
const tradedReason = (qty: number) => `You traded ${sharesText(qty)}; full points need ${formatQty(SIZE_FULL_SHARES)}`;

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
  const callText = calls
    .map((c) => (c.reached === false ? `${c.code}: not reached (actual ${pct(c.actualPct)})` : c.estimatePct === null ? `${c.code}: no estimate (actual ${pct(c.actualPct)})` : `${c.code}: you said ${pct(c.estimatePct)}, actual ${pct(c.actualPct)}`))
    .join(" · ");

  const traded = totals !== null && totals.qty > 0 ? totals.notional : 0;
  const vPnl = valuePnl(desk, fairValue);
  const bps = traded > 0 ? (vPnl / traded) * 10_000 : 0;
  const tradingFull = traded > 0 ? 40 * clamp01(bps / TRADING_FULL_BPS) : 0;
  const trading = tradingFull * sizeFactor(totals);
  const tradingText =
    traded > 0
      ? scaledBy(`Marked to fair value you made ${money(vPnl)}, ${bpsText(bps, 0, true)} on what you traded.`, tradingFull, trading, tradedReason(totals!.qty))
      : "You didn't trade, so there was no gap between price and value to earn.";

  const slip = totals?.slippageBps ?? null;
  const execFull = traded > 0 && slip !== null ? 20 * falling(slip, EXEC_FULL_BPS, EXEC_ZERO_BPS) : 0;
  const execution = execFull * sizeFactor(totals);
  const execText = traded > 0 && slip !== null ? scaledBy(slipText(slip, false), execFull, execution, tradedReason(totals!.qty)) : "No orders, so no execution cost to grade.";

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
  const costFull = filled > 0 && slip !== null ? 50 * falling(slip, COST_FULL_BPS, COST_ZERO_BPS) : 0;
  const cost = costFull * (filled / target.qty);
  const verb = target.side === "buy" ? "bought" : "sold";
  return finish([
    { key: "completion", label: "Completion", points: whole(completion), max: 50, detail: `You ${target.side === "buy" ? "bought" : "sold"} ${formatQty(filled)} of ${formatQty(target.qty)} shares.` },
    {
      key: "cost",
      label: "Cost",
      points: whole(cost),
      max: 50,
      detail:
        slip === null || filled === 0
          ? "No fills, so no cost to grade."
          : scaledBy(slipText(slip, true), costFull, cost, `You ${verb} ${formatQty(filled)} of ${formatQty(target.qty)} shares; full points need all of them`),
    },
  ]);
}

/** Positioning by result: the bps that earn full points, and the size a bet must reach for full points. */
export const POSITION_FULL_BPS = 150;
const POSITION_FULL_SHARES = 1_000;
/** Positioning by restraint (mixed signals): full points up to this size either way, none at RESTRAINT_ZERO_SHARES. */
const RESTRAINT_FULL_SHARES = 1_000;
const RESTRAINT_ZERO_SHARES = 10_000;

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
 * Positioning points.
 * - "result": the pre-print position's P&L from the price before the print to fair value after it, in
 *   bps of the position's value; full at POSITION_FULL_BPS, scaled by size up to POSITION_FULL_SHARES so
 *   a one-share bet cannot earn full marks.
 * - "restraint" (mixed signals): full for a position within ±RESTRAINT_FULL_SHARES, none at RESTRAINT_ZERO_SHARES.
 */
export function positioningPoints(rule: "result" | "restraint", pre: PrePrint, max = 30): number {
  return positioningParts(rule, pre, max).points;
}

/** Positioning's points, and (by result) what the same bet would have earned at full size. */
function positioningParts(rule: "result" | "restraint", pre: PrePrint, max: number): { points: number; unscaled: number } {
  const size = Math.abs(pre.position);
  if (rule === "restraint") {
    const points = max * falling(size, RESTRAINT_FULL_SHARES, RESTRAINT_ZERO_SHARES);
    return { points, unscaled: points };
  }
  if (size === 0) return { points: 0, unscaled: 0 };
  const bps = ((pre.position * (pre.fairAfter - pre.priceBefore)) / (size * pre.priceBefore)) * 10_000;
  const unscaled = max * clamp01(bps / POSITION_FULL_BPS);
  return { points: unscaled * Math.min(1, size / POSITION_FULL_SHARES), unscaled };
}

export function scoreSignalMission(clues: readonly ClueCall[], rule: "result" | "restraint", pre: PrePrint | null, call: ValuationCall | null, totals: ExecutionTotals | null): MissionScore {
  const correct = clues.filter((c) => c.trusted !== null && c.trusted === c.right).length;
  const cluePoints = clues.length === 0 ? 0 : (20 * correct) / clues.length;

  const pos = pre === null ? { points: 0, unscaled: 0 } : positioningParts(rule, pre, 30);
  const positioning = pos.points;
  const held = pre === null ? 0 : pre.position;
  const posText =
    pre === null
      ? "The print did not land before the debrief."
      : rule === "restraint"
        ? `You went into a mixed-signal print holding ${formatQty(held)} shares; small positions score best when the clues disagree.`
        : held === 0
          ? "You went into the print flat, so there was nothing for the clues to earn."
          : scaledBy(
              `You went into the print holding ${sharesText(held)}. From the price when the market held to fair value after the print, that position ${pre.position * (pre.fairAfter - pre.priceBefore) >= 0 ? "made" : "lost"} ${money(Math.abs(pre.position * (pre.fairAfter - pre.priceBefore))).slice(1)}.`,
              pos.unscaled,
              positioning,
              `You held ${sharesText(Math.abs(held))}; full points need ${formatQty(POSITION_FULL_SHARES)}`,
            );

  const err = call === null ? null : errorPp(call);
  const valuation = err === null ? 0 : 30 * falling(err, 0, VALUATION_ZERO_PP);
  const valText = call === null ? "The print did not land before the debrief." : call.estimatePct === null ? `${call.code}: no estimate (actual ${pct(call.actualPct)})` : `${call.code}: you said ${pct(call.estimatePct)}, actual ${pct(call.actualPct)}`;

  const traded = totals !== null && totals.qty > 0;
  const slip = totals?.slippageBps ?? null;
  const execFull = traded && slip !== null ? 20 * falling(slip, EXEC_FULL_BPS, EXEC_ZERO_BPS) : 0;
  const execution = execFull * sizeFactor(totals);
  return finish([
    { key: "clues", label: "Clue calls", points: whole(cluePoints), max: 20, detail: `${correct} of ${clues.length} calls right: trust the clues that held, ignore the ones that did not.` },
    { key: "positioning", label: "Positioning", points: whole(positioning), max: 30, detail: posText },
    { key: "valuation", label: "Valuation", points: whole(valuation), max: 30, detail: valText },
    { key: "execution", label: "Execution", points: whole(execution), max: 20, detail: traded && slip !== null ? scaledBy(slipText(slip, true), execFull, execution, tradedReason(totals!.qty)) : "No orders, so no execution cost to grade." },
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
 * The result a student copies for their professor: plain lines with the ASCII hyphen, never the
 * display minus, so a pasted "-6.0%" or "-$56" is a number in Excel and Google Sheets.
 */
export function resultText(title: string, seed: number, score: MissionScore): string {
  return ascii([`MarketLab · ${title} (seed ${seed})`, `Score ${score.total}/100 · grade ${score.grade}`, ...score.parts.map((p) => `${p.label}: ${p.points}/${p.max}. ${p.detail}`)].join("\n"));
}
