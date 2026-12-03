import type { Candle, FrameHeadline } from "@/engine/feed";
import { releaseValue } from "@/engine/economicReleases";
import { signedPct } from "@/engine/text";

// Figure 1's three numbered notes (D-106): what a mission teaches, placed on the replay itself from its
// own data. A note exists only once its moment has happened in the frames so far; nothing is drawn ahead
// of the market. figureNotes.test.ts runs the landing page's own market and checks each note's claim
// against the fill log: panic sellers lead the selling into the low, and value traders are net buyers
// from the low to the recovery.

export interface FigureNote {
  readonly n: 1 | 2 | 3;
  /** Sim ms on the chart's time axis. */
  readonly time: number;
  /** Price, in cents, on the chart's price axis. */
  readonly cents: number;
  readonly text: string;
}

/** Fair value in force at `t`: the last change at or before it. */
function fairAt(fair: readonly { readonly time: number; readonly cents: number }[], t: number): number | null {
  let v: number | null = null;
  for (const f of fair) {
    if (f.time > t) break;
    v = f.cents;
  }
  return v;
}

/** The headline as a desk would say it: the release against its forecast when it is one. */
function headlineText(h: FrameHeadline): string {
  const what = h.release === undefined ? h.headline : `${h.code} ${releaseValue(h.release.indicator, h.release.actual)} vs ${releaseValue(h.release.indicator, h.release.forecast)} expected`;
  return `${what}: fair value ${signedPct(h.fairValuePct)}. In a mission, the market holds here while you set your value.`;
}

/**
 * The notes for a replay so far: 1 at the first headline; 2 at the lowest price after it, below fair value
 * by the gap it states; 3 at the first candle that has climbed back half of that gap. 2 and 3 appear
 * together. Candles close at their end (D-102).
 */
export function figureNotes(
  candles: readonly Candle[],
  candleMs: number,
  headlines: readonly FrameHeadline[],
  fair: readonly { readonly time: number; readonly cents: number }[],
  /** Sim ms of the latest frame: the climb back counts only finished candles. */
  now: number,
): FigureNote[] {
  const h = headlines[0];
  if (h === undefined || candles.length === 0) return [];
  const before = candles.filter((c) => c.start + candleMs <= h.time).at(-1);
  const notes: FigureNote[] = [{ n: 1, time: h.time, cents: before === undefined ? candles[0].open : before.close, text: headlineText(h) }];

  // Notes 2 and 3 are claims about a fall (panic sellers, then value buyers), tested on Figure 1's market;
  // a headline that lifts value gets only note 1.
  if (h.fairValuePct >= 0) return notes;
  const after = candles.filter((c) => c.start + candleMs > h.time);
  if (after.length === 0) return notes;
  let low = after[0];
  for (const c of after) if (c.low < low.low) low = c;
  const value = fairAt(fair, low.start + candleMs);
  if (value === null || low.low >= value) return notes; // never below fair value: no overshoot to point at
  const gap = value - low.low;
  // Notes 2 and 3 appear together, once a finished candle has closed half way back: only then is the low a low.
  // While the price is still falling, the first sellers are value traders marking it down, and "panic
  // sellers push it" would not yet be true (figureNotes.test.ts checks every frame).
  const half = low.low + gap / 2;
  const back = after.slice(after.indexOf(low) + 1).find((c) => c.start + candleMs <= now && c.close >= half);
  if (back === undefined) return notes;
  notes.push({ n: 2, time: Math.max(h.time, low.start) + candleMs / 2, cents: low.low, text: `Panic sellers push the price ${signedPct(gap / value).slice(1)} below fair value.` });
  notes.push({ n: 3, time: back.start + candleMs, cents: back.close, text: "Value traders buy it back toward fair value." });
  return notes;
}
