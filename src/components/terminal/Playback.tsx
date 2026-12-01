"use client";

import { SPEEDS } from "@/lib/command";
import { KeyHint } from "./KeyHint";
import styles from "./terminal.module.css";

/**
 * Playback on the status strip (D-073, D-074): `Pause 1× 2× 4× 8× │ Session Help`. The same commands as
 * the command bar, one click away; the selected speed is white on the border gray, never amber. RERUN
 * and LINK live in the SESSION popover (and still work typed).
 */
export function Playback({ paused, speed, sessionOpen, onCommand }: { paused: boolean; speed: number; sessionOpen: boolean; onCommand: (text: string) => void }) {
  return (
    <span className={styles.playback} role="group" aria-label="Playback" data-testid="playback">
      <button type="button" className={`${styles.segBtn} ${styles.playBtn}`} aria-pressed={paused} data-testid="playback-pause" onClick={() => onCommand(paused ? "RUN" : "PAUSE")} title={paused ? "Resume the market (RUN)" : "Pause the market (PAUSE)"}>
        {paused ? "Run" : "Pause"}
        <KeyHint k="␣" />
      </button>
      <span className={styles.segment} role="group" aria-label="Speed">
        {SPEEDS.map((n) => (
          <button key={n} type="button" className={`${styles.segBtn} ${styles.playBtn} ${speed === n ? styles.segOn : ""}`} aria-pressed={speed === n} data-testid={`playback-speed-${n}`} onClick={() => onCommand(`SPEED ${n}`)} title={`${n}× real time (SPEED ${n}). Same seed, same market, whatever the speed.`}>
            {n}×
          </button>
        ))}
      </span>
      <span className={styles.statusSep} aria-hidden />
      <button type="button" className={`${styles.segBtn} ${styles.playBtn} ${sessionOpen ? styles.segOn : ""}`} aria-pressed={sessionOpen} aria-haspopup="dialog" data-testid="playback-session" onClick={() => onCommand("SESSION")} title="Scenario, seed, mode and link (SESSION)">
        Session
        <KeyHint k="F2" />
      </button>
      <button type="button" className={`${styles.segBtn} ${styles.playBtn}`} onClick={() => onCommand("HELP")} title="Every command and abbreviation (HELP)">
        Help
        <KeyHint k="F1" />
      </button>
    </span>
  );
}
