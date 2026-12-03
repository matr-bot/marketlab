"use client";

import { useEffect, useState } from "react";
import { formatSimTime } from "@/engine/simClock";
import { scenarioById } from "@/engine/scenarios";
import { figureNotes } from "@/lib/figureNotes";
import { MISSION_START_MS } from "@/lib/missions";
import { formatElapsed } from "@/lib/format";
import { MissionChart } from "../mission/MissionChart";
import { Time } from "../terminal/Time";
import { useMarket } from "../terminal/useMarket";
import { WhoPanel } from "../terminal/WhoPanel";
import styles from "./landing.module.css";

/** The run replayed (D-084, D-100): the rate shock, the Intro mission, so the fair value its log states spoils little. */
const SCENARIO = scenarioById("rate-shock")!;
/** The figure's number on the page: a label, not a stat (D-085). */
const FIGURE_NO = 1;
/** Sim time after the open when the loop starts again: 30 s calm, the hike, 60 s of crash and recovery. */
const LOOP_MS = 90_000;
/** 4× real time: a loop of about 22 s. */
const SPEED = 4;
/** Real ms the last frame, with all three notes, stays on screen before the loop starts again (D-106). */
export const HOLD_MS = 8_000;
/** Desk lines in the log. */
const LOG_LINES = 5;
/** Figure 1's notes, by number (figureNotes.ts). */
const NOTE_SLOTS = [1, 2, 3] as const;
const noop = () => undefined;
const HANDLERS = { onShockResult: noop, onOrderResult: noop, onWho: noop, onRunData: noop };

/**
 * Figure 1 (D-100): the dark replay set on the paper page like a figure in a newspaper. A looping replay
 * of the rate shock from the real engine in a worker: the price against fair value (the product's idea in
 * one picture: the news moves value by a known amount, the crowd moves the price further), who traded, and
 * the desk's own lines. Same seed and no inputs, so every loop is the same market; a new loop is a RERUN.
 */
export function Figure({ seed }: { seed: number }) {
  const [loop, setLoop] = useState(0);
  // The worker stops at the loop's end (`holdAt`, as a mission holds before a headline), so the last frame,
  // with all three notes, stays on screen for HOLD_MS before the same market starts again. Every scenario's
  // market opens at MISSION_START_MS (missions.test.ts), so the end is known before the first frame.
  const { status } = useMarket({ seed, scenarioId: SCENARIO.id, runId: loop, strategy: null }, { speed: SPEED, paused: false, holdAt: MISSION_START_MS + LOOP_MS }, HANDLERS);
  const market = status.kind === "live" ? status.market : null;
  const done = market !== null && market.frame.time - market.startTime >= LOOP_MS;
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setLoop((n) => n + 1), HOLD_MS);
    return () => window.clearTimeout(t);
  }, [done]);
  const log = market === null ? [] : market.chat.filter((c) => c.time >= market.startTime).slice(-LOG_LINES).reverse();
  // What a mission teaches, numbered on the replay itself (D-106): placed from this run's frames, each note
  // only once its moment has happened.
  const notes = market === null ? [] : figureNotes(market.candles, market.frame.candleMs, market.headlines.filter((h) => h.time >= market.startTime), market.fair, market.frame.time);

  return (
    <figure className={styles.figure} data-testid="figure" data-loop={loop} data-held={done || undefined}>
      <div className={styles.figureFrame} data-testid="replay" aria-label={`Replay of the ${SCENARIO.title.toLowerCase()} scenario, seed ${seed}`}>
        <div className={styles.figureHead}>
          <span>
            {SCENARIO.title} · seed {seed}
          </span>
          <span className={styles.mono}>{market === null ? "" : formatSimTime(market.frame.time).slice(0, 8)}</span>
        </div>
        <div className={styles.figureChart}>
          {market !== null && (
            <MissionChart
              candles={market.candles}
              candleMs={market.frame.candleMs}
              startTime={market.startTime}
              endTime={market.startTime + LOOP_MS}
              now={market.frame.time}
              markers={market.headlines.filter((h) => h.time >= market.startTime)}
              fair={market.fair}
              fairLabel="Fair value"
              notes={notes}
              height={260}
              label="Price against fair value through the rate shock"
            />
          )}
        </div>
        <div className={styles.figureBottom}>
          <div className={styles.figureWho}>{market !== null && <WhoPanel who={market.frame.who} full />}</div>
          <ol className={styles.figureLog} data-testid="replay-log" aria-live="off">
            {log.length === 0 ? (
              <li className={styles.figureDim}>Calm so far. The headline lands at {formatElapsed(SCENARIO.shocks[0].atSec)}.</li>
            ) : (
              log.map((c) => (
                <li key={c.seq} data-kind={c.kind}>
                  <span className={styles.mono}>
                    <Time ms={c.time} />
                  </span>
                  <span>{c.text}</span>
                </li>
              ))
            )}
          </ol>
        </div>
      </div>
      {/* The three notes, in a list that keeps its place: a note's line shows once its marker is drawn. */}
      <ol className={styles.notes} data-testid="figure-notes">
        {NOTE_SLOTS.map((n) => {
          const note = notes.find((x) => x.n === n);
          return (
            <li key={n} data-n={n} data-shown={note !== undefined || undefined}>
              <span className={styles.noteNo}>{n}</span>
              <span>{note?.text ?? ""}</span>
            </li>
          );
        })}
      </ol>
      <figcaption className={styles.caption} data-testid="figure-caption">
        Figure {FIGURE_NO} — {SCENARIO.title}, seed {seed}, replayed live. The white line is the price, each gray bar the range it traded in over one candle; the blue line is fair value, what value traders believe the stock is worth.
      </figcaption>
    </figure>
  );
}
