import type { Candle } from "@/engine/feed";

// The mission chart's geometry (D-101, D-102), pure so it is tested: which candles are drawn, the close
// line, each candle's low–high range, and the vertical scale, with a minimum range so a calm market is not
// drawn as a storm.
//
// Time is drawn honestly (D-102). A candle's close is known only at its end, so it is plotted at the
// candle's end time, and its range is a bar over its own slot. Nothing moves left of a headline marker:
// when a headline lands inside a slot, the line holds the last close before it flat up to the marker and
// the slot's bar starts at the marker. A still-open candle is drawn up to `now`, not to its end.

/** The smallest vertical range drawn, as a fraction of the price: ±0.5%. */
export const MIN_RANGE = 0.01;
/** Space above and below the data, as a fraction of the range. */
const PAD = 0.08;

export interface ChartGeometry {
  /** The close line, oldest first: the first candle's open at its start, then each close at its end. */
  readonly points: readonly { readonly t: number; readonly v: number }[];
  /** One bar per candle, [t0, t1], from its low to its high, oldest first. */
  readonly band: readonly { readonly t0: number; readonly t1: number; readonly lo: number; readonly hi: number }[];
  /** The vertical scale, in cents. */
  readonly yLo: number;
  readonly yHi: number;
}

/**
 * The candles in [x0, x1], their closes and ranges, and a scale that holds every value given (candle
 * highs and lows, and any `levels`: fair value, estimates, fills). If those span less than MIN_RANGE of
 * the last price, the range is widened to MIN_RANGE around their middle. `markers` are the headlines'
 * times; `now` the latest frame's time.
 */
export function chartGeometry(
  candles: readonly Candle[],
  candleMs: number,
  x0: number,
  x1: number,
  levels: readonly number[] = [],
  markers: readonly number[] = [],
  now = Number.POSITIVE_INFINITY,
): ChartGeometry {
  const shown = candles.filter((c) => c.start >= x0 && c.start <= x1 && c.start < now);
  const points: { t: number; v: number }[] = [];
  const band: { t0: number; t1: number; lo: number; hi: number }[] = [];
  for (const c of shown) {
    const end = Math.min(c.start + candleMs, now);
    if (points.length === 0) points.push({ t: c.start, v: c.open });
    // A headline inside this slot: nothing of the slot is drawn left of it.
    const inside = markers.filter((m) => m > c.start && m < end);
    const from = inside.length === 0 ? c.start : Math.max(...inside);
    if (from > c.start) points.push({ t: from, v: points[points.length - 1].v });
    points.push({ t: end, v: c.close });
    band.push({ t0: from, t1: end, lo: c.low, hi: c.high });
  }
  const values = [...band.flatMap((b) => [b.lo, b.hi]), ...levels];
  if (values.length === 0) return { points, band, yLo: 0, yHi: 1 };
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const ref = points.at(-1)?.v ?? (lo + hi) / 2;
  const min = ref * MIN_RANGE;
  if (hi - lo < min) {
    const mid = (lo + hi) / 2;
    lo = mid - min / 2;
    hi = mid + min / 2;
  }
  const pad = (hi - lo) * PAD;
  return { points, band, yLo: lo - pad, yHi: hi + pad };
}
