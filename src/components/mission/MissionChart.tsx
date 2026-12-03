"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Candle } from "@/engine/feed";
import { chartGeometry } from "@/lib/chartGeometry";
import { formatPrice } from "@/lib/format";
import styles from "./mission.module.css";

// The mission chart (D-098): one line, not candles. A first-time student reads a line; the Pro terminal
// keeps the candles. The x axis is the whole mission (it fills left to right), so the student sees how
// much time is left. Everything drawn comes from frames: prices from candles, markers from the headlines
// that have landed, the student's values from their own estimates, and in the debrief, fair value.

export interface ChartMarker {
  readonly time: number;
  readonly code: string;
}

/** A level that holds from `from` until the next one (or the right edge). */
export interface ChartLevel {
  readonly from: number;
  readonly cents: number;
}

/** A numbered note on the chart (the landing's Figure 1): a boxed digit next to a point of the price. */
export interface ChartNote {
  readonly n: number;
  readonly time: number;
  readonly cents: number;
}

export interface ChartFill {
  readonly time: number;
  readonly cents: number;
  readonly side: "buy" | "sell";
}

const PAD = { top: 20, right: 64, bottom: 24, left: 8 };
/** A note's box, and how far it sits from its point. */
const NOTE = 16;
const NOTE_GAP = 22;
/** History shown before the mission opens, so the student sees the calm before the news: a quarter of the span shown, between 10 s and 60 s. */
function preMs(startTime: number, endTime: number): number {
  return Math.min(60_000, Math.max(10_000, Math.round((endTime - startTime) / 4)));
}

const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  const a = Math.abs(s);
  return `${s < 0 ? "−" : ""}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
};

export function MissionChart({
  candles,
  candleMs,
  startTime,
  endTime,
  now,
  markers,
  estimates = [],
  fair = [],
  fills = [],
  notes = [],
  height: fixedHeight = 320,
  fill = false,
  label,
  fairLabel,
}: {
  candles: readonly Candle[];
  /** The candles' length (each close is plotted at its candle's end). */
  candleMs: number;
  /** Sim ms the mission opened. */
  startTime: number;
  /** Sim ms it ends: the right edge. */
  endTime: number;
  /** Sim ms of the latest frame. */
  now: number;
  markers: readonly ChartMarker[];
  estimates?: readonly ChartLevel[];
  /** Fair value over time (the debrief only). */
  fair?: readonly { readonly time: number; readonly cents: number }[];
  fills?: readonly ChartFill[];
  /** Numbered notes, explained beside the chart by its page. */
  notes?: readonly ChartNote[];
  height?: number;
  /** Fill the box's height, as its stylesheet sizes it (the live mission, D-108); `height` until measured. */
  fill?: boolean;
  label: string;
  /** The fair-value tag's text in place of its price (the landing's Figure 1). */
  fairLabel?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  // The chart is drawn to its box's width, measured before the first paint. It never assumes a
  // width: a guess wider than a phone pushed the page past the screen.
  // With `fill`, the height is measured the same way; the box's size comes from CSS, never from the svg.
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = box.current;
    if (el === null) return;
    const measure = (w: number, h: number) => setSize({ width: Math.max(240, Math.floor(w)), height: Math.max(200, Math.floor(h)) });
    const r = el.getBoundingClientRect();
    measure(r.width, r.height);
    const ro = new ResizeObserver(([e]) => measure(e.contentRect.width, e.contentRect.height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const width = size.width;
  const height = fill && size.height > 0 ? size.height : fixedHeight;
  const boxClass = fill ? `${styles.chartBox} ${styles.chartFill}` : styles.chartBox;
  const boxStyle = fill ? undefined : { height };

  const x1 = Math.max(endTime, now);
  const x0 = startTime - preMs(startTime, x1);
  // Scale, closes at each candle's end and one low–high bar per candle: the bars show an
  // overshoot inside a candle, and nothing is drawn moving left of a headline marker.
  const { points, band, yLo, yHi } = chartGeometry(
    candles,
    candleMs,
    x0,
    x1,
    [...estimates.map((e) => e.cents), ...fair.map((f) => f.cents), ...fills.map((f) => f.cents)],
    markers.map((m) => m.time),
    now,
  );

  const innerW = width - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const X = (t: number) => PAD.left + ((t - x0) / (x1 - x0)) * innerW;
  const Y = (v: number) => PAD.top + (1 - (v - yLo) / (yHi - yLo)) * innerH;
  const line = (pts: readonly { t: number; v: number }[]) => pts.map((p, i) => `${i === 0 ? "M" : "L"}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");

  const path = line(points);
  // Each candle's range as one thin vertical line at the middle of its slot (D-108): the overshoot shows,
  // without a gray block behind the price. A flat candle still draws a 1px stub.
  const rangePath = band
    .map((b) => {
      const x = ((X(b.t0) + X(b.t1)) / 2).toFixed(1);
      const top = Y(b.hi);
      const bottom = Math.max(Y(b.lo), top + 1);
      return `M${x},${top.toFixed(1)}V${bottom.toFixed(1)}`;
    })
    .join("");
  // Fair value is a step: it holds until the next news moves it, so it never slopes into a headline.
  const fairPath = fair.map((f, i) => (i === 0 ? `M${X(f.time).toFixed(1)},${Y(f.cents).toFixed(1)}` : `H${X(f.time).toFixed(1)}V${Y(f.cents).toFixed(1)}`)).join("");
  const last = points.at(-1);
  const step = [5, 10, 25, 50, 100, 200, 250, 500, 1000].find((s) => s >= (yHi - yLo) / 4) ?? 2000;
  const ticks: number[] = [];
  for (let v = Math.ceil(yLo / step) * step; v <= yHi; v += step) ticks.push(v);
  const tStep = [15_000, 30_000, 60_000, 120_000, 300_000].find((s) => s >= (x1 - x0) / 6) ?? 600_000;
  const timeTicks: number[] = [];
  for (let t = startTime; t <= x1; t += tStep) timeTicks.push(t);
  const levels = estimates.map((e, i) => ({ ...e, to: i + 1 < estimates.length ? estimates[i + 1].from : x1 }));

  // Tags at the right edge, each in its line's color: the last price, the student's current
  // value and fair value. The last price keeps its place; the others step clear of the tags already placed.
  // An axis price under a tag is not drawn; nothing sits on the lines or the bars.
  const TAG_H = 20;
  const lastY = last === undefined ? null : Y(last.v);
  const current = levels.at(-1);
  const lastFair = fair.at(-1);
  const placed: number[] = lastY === null ? [] : [lastY];
  const place = (y: number | null) => {
    if (y === null) return null;
    // Step away from the first tag it would cover, and keep going that way until it covers none.
    let at = y;
    let dir = 0;
    for (let hit = placed.find((p) => Math.abs(at - p) < TAG_H); hit !== undefined; hit = placed.find((p) => Math.abs(at - p) < TAG_H)) {
      if (dir === 0) dir = y >= hit ? 1 : -1;
      at = hit + dir * TAG_H;
    }
    placed.push(at);
    return at;
  };
  const valueY = place(current === undefined ? null : Y(current.cents));
  const fairY = place(lastFair === undefined ? null : Y(lastFair.cents));
  const underTag = (y: number) => placed.some((t) => Math.abs(y - t) < TAG_H * 0.7);

  if (width === 0) return <div ref={box} className={boxClass} style={boxStyle} data-testid="mission-chart" />;

  return (
    <div ref={box} className={boxClass} style={boxStyle} data-testid="mission-chart">
      <svg width={width} height={height} role="img" aria-label={label} className={styles.chartSvg}>
        {/* Where the mission (or replay) opens: a hairline at 0:00, the calm before it labelled "before" (D-108). */}
        {startTime > x0 && (
          <g data-testid="chart-start">
            <line x1={X(startTime)} x2={X(startTime)} y1={PAD.top} y2={PAD.top + innerH} className={styles.chartStart} />
            <text x={X(startTime) - 4} y={PAD.top + 10} textAnchor="end" className={styles.chartAxis}>
              before
            </text>
          </g>
        )}
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={PAD.left + innerW} y1={Y(v)} y2={Y(v)} className={styles.chartGrid} />
            {!underTag(Y(v)) && (
              <text x={width - PAD.right + 8} y={Y(v) + 4} className={styles.chartAxis}>
                {formatPrice(v)}
              </text>
            )}
          </g>
        ))}
        {timeTicks.map((t) => (
          <text key={t} x={X(t)} y={height - 6} textAnchor="middle" className={styles.chartAxis}>
            {clock(t - startTime)}
          </text>
        ))}
        {markers.map((m) => (
          <g key={`${m.code}-${m.time}`}>
            <line x1={X(m.time)} x2={X(m.time)} y1={PAD.top - 4} y2={PAD.top + innerH} className={styles.chartMarker} />
            <text x={X(m.time) + 4} y={PAD.top - 6} className={styles.chartMarkerText}>
              {m.code}
            </text>
          </g>
        ))}
        {rangePath !== "" && <path d={rangePath} className={styles.chartRange} data-testid="chart-range" data-low={Math.min(...band.map((b) => b.lo))} data-high={Math.max(...band.map((b) => b.hi))} />}
        {fairPath !== "" && <path d={fairPath} className={styles.chartFair} data-testid="chart-fair" />}
        {levels.map((l) => (
          <line key={l.from} x1={X(l.from)} x2={X(l.to)} y1={Y(l.cents)} y2={Y(l.cents)} className={styles.chartEstimate} data-testid="chart-estimate" />
        ))}
        <path d={path} className={styles.chartLine} />
        {fills.map((f, i) => (
          <circle key={i} cx={X(f.time)} cy={Y(f.cents)} r={4} className={f.side === "buy" ? styles.fillBuy : styles.fillSell} />
        ))}
        {notes.map((n) => {
          // Above the line where the price falls into the note (the headline, the climb back), below it at a low.
          const above = n.n !== 2;
          const cx = Math.min(Math.max(X(n.time), PAD.left + NOTE / 2), PAD.left + innerW - NOTE / 2);
          const py = Y(n.cents);
          const cy = Math.min(Math.max(py + (above ? -NOTE_GAP : NOTE_GAP), PAD.top + NOTE / 2), PAD.top + innerH - NOTE / 2);
          return (
            <g key={n.n} data-testid="chart-note" data-n={n.n}>
              <line x1={cx} x2={cx} y1={py} y2={cy + (above ? NOTE / 2 : -NOTE / 2)} className={styles.chartNoteLead} />
              <rect x={cx - NOTE / 2} y={cy - NOTE / 2} width={NOTE} height={NOTE} className={styles.chartNoteBox} />
              <text x={cx} y={cy + 4} textAnchor="middle" className={styles.chartNoteText}>
                {n.n}
              </text>
            </g>
          );
        })}
        {current !== undefined && valueY !== null && (
          <g data-testid="chart-value-tag">
            <rect x={width - PAD.right + 2} y={valueY - 10} width={PAD.right - 4} height={20} className={styles.chartValueBox} />
            <text x={width - PAD.right + 8} y={valueY + 4} className={styles.chartTagText}>
              {formatPrice(current.cents)}
            </text>
          </g>
        )}
        {lastFair !== undefined && fairY !== null && (
          <g data-testid="chart-fair-tag">
            <rect x={width - PAD.right + 2} y={fairY - 10} width={PAD.right - 4} height={20} className={styles.chartFairBox} />
            <text x={width - PAD.right + 8} y={fairY + 4} className={fairLabel === undefined ? styles.chartTagText : styles.chartTagWord}>
              {fairLabel ?? formatPrice(Math.round(lastFair.cents))}
            </text>
          </g>
        )}
        {last !== undefined && lastY !== null && (
          <g>
            <rect x={width - PAD.right + 2} y={lastY - 10} width={PAD.right - 4} height={20} className={styles.chartLastBox} />
            <text x={width - PAD.right + 8} y={lastY + 4} className={styles.chartTagText}>
              {formatPrice(last.v)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
