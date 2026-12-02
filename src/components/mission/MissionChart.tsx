"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Candle } from "@/engine/feed";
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

export interface ChartFill {
  readonly time: number;
  readonly cents: number;
  readonly side: "buy" | "sell";
}

const PAD = { top: 20, right: 64, bottom: 24, left: 8 };
/** History shown before the mission opens, so the student sees the calm before the news: a quarter of the span shown, between 10 s and 60 s. */
export function preMs(startTime: number, endTime: number): number {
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
  height = 320,
  label,
  fairLabel,
}: {
  candles: readonly Candle[];
  /** The candles' length (each point sits at its candle's middle). */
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
  height?: number;
  label: string;
  /** Name the fair-value line at its right end (the landing's Figure 1, D-100). */
  fairLabel?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useLayoutEffect(() => {
    const el = box.current;
    if (el === null) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const x1 = Math.max(endTime, now);
  const x0 = startTime - preMs(startTime, x1);
  const shown = candles.filter((c) => c.start >= x0 && c.start <= x1);
  const points = shown.map((c) => ({ t: c.start + candleMs / 2, v: c.close }));
  const values = [...shown.flatMap((c) => [c.low, c.high]), ...estimates.map((e) => e.cents), ...fair.map((f) => f.cents), ...fills.map((f) => f.cents)];
  const lo = values.length > 0 ? Math.min(...values) : 0;
  const hi = values.length > 0 ? Math.max(...values) : 1;
  const span = Math.max(hi - lo, 40); // at least 40¢ of range, so a calm market is not drawn as a storm
  const yLo = lo - span * 0.08;
  const yHi = hi + span * 0.08;

  const innerW = width - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const X = (t: number) => PAD.left + ((t - x0) / (x1 - x0)) * innerW;
  const Y = (v: number) => PAD.top + (1 - (v - yLo) / (yHi - yLo)) * innerH;
  const line = (pts: readonly { t: number; v: number }[]) => pts.map((p, i) => `${i === 0 ? "M" : "L"}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");

  const path = line(points);
  const fairPath = line(fair.map((f) => ({ t: f.time, v: f.cents })));
  const last = points.at(-1);
  const step = [5, 10, 25, 50, 100, 200, 250, 500, 1000].find((s) => s >= (yHi - yLo) / 4) ?? 2000;
  const ticks: number[] = [];
  for (let v = Math.ceil(yLo / step) * step; v <= yHi; v += step) ticks.push(v);
  const tStep = [15_000, 30_000, 60_000, 120_000, 300_000].find((s) => s >= (x1 - x0) / 6) ?? 600_000;
  const timeTicks: number[] = [];
  for (let t = startTime; t <= x1; t += tStep) timeTicks.push(t);
  const levels = estimates.map((e, i) => ({ ...e, to: i + 1 < estimates.length ? estimates[i + 1].from : x1 }));
  // Labels never collide with the last-price tag (D-100): an axis price it would cover is not drawn, and a
  // "your value" label that would run into it sits below its line instead of above.
  const LABEL_H = 14;
  const nearTag = (y: number) => last !== undefined && Math.abs(y - Y(last.v)) < LABEL_H;
  const lastFair = fair.at(-1);

  return (
    <div ref={box} className={styles.chartBox} style={{ height }} data-testid="mission-chart">
      <svg width={width} height={height} role="img" aria-label={label} className={styles.chartSvg}>
        <rect x={X(x0)} y={PAD.top} width={Math.max(0, X(startTime) - X(x0))} height={innerH} className={styles.chartPre} />
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={PAD.left + innerW} y1={Y(v)} y2={Y(v)} className={styles.chartGrid} />
            {!nearTag(Y(v)) && (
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
        {fairPath !== "" && <path d={fairPath} className={styles.chartFair} data-testid="chart-fair" />}
        {fairLabel !== undefined && lastFair !== undefined && (
          <text x={X(lastFair.time) - 4} y={Y(lastFair.cents) + (Y(lastFair.cents) - (last === undefined ? 0 : Y(last.v)) >= 0 ? LABEL_H : -6)} textAnchor="end" className={styles.chartFairText} data-testid="chart-fair-label">
            {fairLabel}
          </text>
        )}
        <path d={path} className={styles.chartLine} />
        {levels.map((l) => (
          <g key={l.from} data-testid="chart-estimate">
            <line x1={X(l.from)} x2={X(l.to)} y1={Y(l.cents)} y2={Y(l.cents)} className={styles.chartEstimate} />
            <text x={X(l.from) + 4} y={nearTag(Y(l.cents) - 4) || Y(l.cents) - LABEL_H < PAD.top ? Y(l.cents) + LABEL_H : Y(l.cents) - 4} className={styles.chartEstimateText}>
              your value {formatPrice(l.cents)}
            </text>
          </g>
        ))}
        {fills.map((f, i) => (
          <circle key={i} cx={X(f.time)} cy={Y(f.cents)} r={4} className={f.side === "buy" ? styles.fillBuy : styles.fillSell} />
        ))}
        {last !== undefined && (
          <g>
            <rect x={width - PAD.right + 2} y={Y(last.v) - 10} width={PAD.right - 4} height={20} className={styles.chartLastBox} />
            <text x={width - PAD.right + 8} y={Y(last.v) + 4} className={styles.chartLastText}>
              {formatPrice(last.v)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
