import type { Candle, Frame, FrameExecution, FrameHeadline, FrameReleaseReaction, FrameStrategy, FrameTrade } from "@/engine/feed";
import type { ChatMessage } from "@/engine/narrator";
import type { Scenario, ScenarioTarget } from "@/engine/scenarios";
import type { Desk, UserEvent } from "@/engine/simulation";
import type { StrategyDecision } from "@/engine/strategy";
import type { AgentType } from "@/engine/types";

// What the panels show, folded from the worker's frames. Pure: (state, frame) → new state, so the
// page holds no market logic of its own and every number on screen comes from a frame.

/** Candles kept for the chart: one sim-hour of 10-second candles. */
export const MAX_CANDLES = 360;
/** Trades kept for TAPE, newest first. */
export const MAX_TAPE = 100;
/** Headlines kept for GP markers and the narrator. */
export const MAX_HEADLINES = 50;
/** Desk-chat messages kept for the CHAT panel. */
export const MAX_CHAT = 50;
/** Outcomes of the student's orders kept for the ticket's message line. */
export const MAX_USER_EVENTS = 50;
/** Fair-value samples kept for the mission debrief: one per sim second, an hour of them (D-098). */
export const MAX_FAIR = 3_600;
const FAIR_EVERY_MS = 1_000;

/** A headline the page knows about, with its first-minute P&L once the worker has sent it. */
export interface HeadlineState extends FrameHeadline {
  readonly pnlByType: Readonly<Partial<Record<AgentType, number>>> | null;
  readonly reaction: FrameReleaseReaction | null;
}

export interface MarketState {
  /** The latest frame: quotes, depth, last price, volume, clock, seed. */
  readonly frame: Frame;
  /** Candles in time order (a candle updated in a later frame replaces the earlier version). */
  readonly candles: readonly Candle[];
  /** Most recent trades, newest first. */
  readonly tape: readonly FrameTrade[];
  /** Frames received, so a component can tell a new batch of trades from a re-render. */
  readonly frameCount: number;
  /** The last MAX_HEADLINES headlines, oldest first. */
  readonly headlines: readonly HeadlineState[];
  /** The last MAX_CHAT desk-chat messages, oldest first. */
  readonly chat: readonly ChatMessage[];
  /** Sim ms of the first frame: when the scenario opened (the market is warmed up and trading by then). */
  readonly startTime: number;
  /**
   * The scenario open: the last trade price when the run opened (its first frame), in cents. The one
   * baseline for every "change" on screen, the status bar and NEWS alike. Null if nothing had traded.
   */
  readonly openPrice: number | null;
  /** The student's position, cash, P&L and open orders as of the latest frame. */
  readonly desk: Desk;
  /** The latest execution report (kept until a newer one arrives); null before the student has traded. */
  readonly exr: FrameExecution | null;
  /** The last MAX_USER_EVENTS outcomes of the student's commands, oldest first. */
  readonly userEvents: readonly UserEvent[];
  /** The student's strategy as of the latest frame (its newest decisions are in `decisions`), or null. */
  readonly strategy: Omit<FrameStrategy, "newDecisions"> | null;
  /** The current strategy run's decisions, oldest first (the last MAX_DECISIONS_KEPT). */
  readonly decisions: readonly StrategyDecision[];
  /** Fair value, at most one sample per sim second (unrounded cents), oldest first; drawn only in a mission's debrief (D-098). */
  readonly fair: readonly FairSample[];
}

export interface FairSample {
  readonly time: number;
  readonly cents: number;
}

export function applyFrame(prev: MarketState | null, frame: Frame): MarketState {
  return {
    frame,
    candles: mergeCandles(prev?.candles ?? [], frame.candles),
    tape: frame.trades.length === 0 && prev ? prev.tape : [...frame.trades].reverse().concat(prev?.tape ?? []).slice(0, MAX_TAPE),
    frameCount: (prev?.frameCount ?? 0) + 1,
    headlines: mergeHeadlines(prev?.headlines ?? [], frame),
    chat: frame.chat.length === 0 && prev ? prev.chat : [...(prev?.chat ?? []), ...frame.chat].slice(-MAX_CHAT),
    startTime: prev?.startTime ?? frame.time,
    openPrice: prev === null ? frame.last : prev.openPrice,
    desk: frame.desk,
    exr: frame.exr ?? prev?.exr ?? null,
    userEvents: mergeUserEvents(prev?.userEvents ?? [], frame.userEvents),
    ...mergeStrategy(prev, frame.strategy),
    fair: mergeFair(prev?.fair ?? [], frame),
  };
}

function mergeFair(have: readonly FairSample[], frame: Frame): readonly FairSample[] {
  const last = have.at(-1);
  if (last !== undefined && frame.time - last.time < FAIR_EVERY_MS) return have;
  const merged = [...have, { time: frame.time, cents: frame.fairValue }];
  return merged.length > MAX_FAIR ? merged.slice(merged.length - MAX_FAIR) : merged;
}

/** Decisions the page keeps for the STRAT panel and the glass box. */
export const MAX_DECISIONS_KEPT = 200;

function mergeStrategy(prev: MarketState | null, s: FrameStrategy | null): Pick<MarketState, "strategy" | "decisions"> {
  if (s === null) return { strategy: null, decisions: [] };
  const { newDecisions, ...rest } = s;
  // A different start time is a new run: its decisions start again from the first.
  const have = prev?.strategy?.startedAt === s.startedAt ? prev.decisions : [];
  const decisions = newDecisions.length === 0 ? have : [...have, ...newDecisions].slice(-MAX_DECISIONS_KEPT);
  return { strategy: rest, decisions };
}

function mergeUserEvents(have: readonly UserEvent[], fresh: readonly UserEvent[]): readonly UserEvent[] {
  if (fresh.length === 0) return have;
  const merged = [...have, ...fresh];
  return merged.length > MAX_USER_EVENTS ? merged.slice(merged.length - MAX_USER_EVENTS) : merged;
}

/** How a scenario is going, from what the page already holds: price since the open, and progress on its target. */
export interface ScenarioProgress {
  /** Sim seconds since the scenario opened. */
  readonly elapsedSec: number;
  /** The last trade before the scenario opened (cents), or null if the chart has no candle from before. */
  readonly open: number | null;
  readonly last: number | null;
  /** (last − open) ÷ open as a display ratio, or null. */
  readonly changePct: number | null;
  /** Lowest and highest trade price since the scenario opened (cents), or null before any trade. */
  readonly low: number | null;
  readonly high: number | null;
  /** Progress toward the scenario's target, or null if it has none. */
  readonly target: { readonly side: ScenarioTarget["side"]; readonly qty: number; readonly filled: number; readonly remaining: number; readonly slippageBps: number | null } | null;
}

export function scenarioProgress(state: MarketState, scenario: Scenario): ScenarioProgress {
  const { frame, candles, startTime } = state;
  const since = candles.filter((c) => c.start >= startTime);
  const open = state.openPrice;
  const last = frame.last;
  const target = scenario.target;
  // A buy target counts shares held long; a sell target counts shares held short.
  const filled = target === undefined ? 0 : Math.min(target.qty, Math.max(0, target.side === "buy" ? state.desk.position : -state.desk.position));
  return {
    elapsedSec: Math.max(0, Math.floor((frame.time - startTime) / 1000)),
    open,
    last,
    changePct: open !== null && last !== null ? (last - open) / open : null,
    low: since.length > 0 ? Math.min(...since.map((c) => c.low)) : null,
    high: since.length > 0 ? Math.max(...since.map((c) => c.high)) : null,
    target: target === undefined ? null : { side: target.side, qty: target.qty, filled, remaining: target.qty - filled, slippageBps: state.exr?.totals.slippageBps ?? null },
  };
}

function mergeHeadlines(have: readonly HeadlineState[], frame: Frame): readonly HeadlineState[] {
  if (frame.headlines.length === 0 && frame.impacts.length === 0 && frame.releaseReactions.length === 0) return have;
  const pnl = new Map(frame.impacts.map((i) => [i.seq, i.pnlByType]));
  const reaction = new Map(frame.releaseReactions.map((r) => [r.seq, r]));
  const merged = [...have, ...frame.headlines.map((h) => ({ ...h, pnlByType: null, reaction: null }))].map((h) => ({ ...h, pnlByType: pnl.get(h.seq) ?? h.pnlByType, reaction: reaction.get(h.seq) ?? h.reaction }));
  return merged.length > MAX_HEADLINES ? merged.slice(merged.length - MAX_HEADLINES) : merged;
}

function mergeCandles(have: readonly Candle[], updates: readonly Candle[]): readonly Candle[] {
  if (updates.length === 0) return have;
  // Updates are oldest first; they replace every candle we have from the first update's start on.
  const firstStart = updates[0].start;
  let keep = have.length;
  while (keep > 0 && have[keep - 1].start >= firstStart) keep--;
  const merged = have.slice(0, keep).concat(updates);
  return merged.length > MAX_CANDLES ? merged.slice(merged.length - MAX_CANDLES) : merged;
}
