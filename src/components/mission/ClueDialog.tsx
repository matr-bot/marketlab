"use client";

import { useId } from "react";
import type { Clue } from "@/lib/missions";
import styles from "./mission.module.css";

// An alternative-data clue (D-099). The worker holds the market at the clue's time (`holdAt`), as it does
// before a headline, so the student decides with nothing moving. The clue is fictional, authored for the
// mission, and moves nothing in the market: only the student's own position can make it pay.

export function ClueDialog({ clue, number, of, onCall }: { clue: Clue; number: number; of: number; onCall: (trusted: boolean) => void }) {
  const id = useId();
  return (
    <div className={styles.scrim}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={`${id}-h`} data-testid="clue-dialog" data-clue={number}>
        <span className={styles.label}>
          Alt data · clue {number} of {of} · {clue.source}
        </span>
        <h2 id={`${id}-h`} className={styles.headline} data-testid="clue-text">
          {clue.text}
        </h2>
        <p className={styles.dim}>Fictional, written for this mission. Like real alternative data, it can be wrong.</p>
        <div className={styles.row}>
          <button type="button" className={styles.action} onClick={() => onCall(true)} data-testid="clue-trust" autoFocus>
            Trust it
          </button>
          <button type="button" className={styles.action} onClick={() => onCall(false)} data-testid="clue-ignore">
            Ignore it
          </button>
        </div>
      </div>
    </div>
  );
}
