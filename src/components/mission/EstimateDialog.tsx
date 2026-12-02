"use client";

import { useId, useState } from "react";
import { formatNumber, formatPrice } from "@/lib/format";
import { ESTIMATE_LIMIT_PCT, parseEstimate, type ScheduledHeadline } from "@/lib/missions";
import styles from "./mission.module.css";

// "Value it" (D-098). The worker holds the market one tick before the headline lands (`holdAt`), so the
// headline is not in any frame yet: its code and text come from the mission's schedule. Nobody has traded
// on the news. The student reads the evidence and commits a fair-value change; nothing on screen gives
// the answer, and the input starts at zero.

const LIMIT = ESTIMATE_LIMIT_PCT;

export function EstimateDialog({ headline, evidence, base, onSubmit }: { headline: ScheduledHeadline; evidence: readonly string[]; base: number; onSubmit: (pct: number) => void }) {
  const [text, setText] = useState("0.0");
  const id = useId();
  const parsed = parseEstimate(text);
  const implied = parsed === null ? null : Math.round(base * (1 + parsed / 100));
  const submit = () => {
    if (parsed !== null) onSubmit(parsed / 100);
  };

  return (
    <div className={styles.scrim}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={`${id}-h`} data-testid="estimate-dialog" data-code={headline.code}>
        <span className={styles.breaking}>Breaking · market held so you can think</span>
        <h2 id={`${id}-h`} className={styles.headline} data-testid="estimate-headline">
          <span className={styles.code}>{headline.code}</span> {headline.headline}
        </h2>
        <ul className={styles.evidence}>
          {evidence.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <div className={styles.estimateRow}>
          <label htmlFor={`${id}-pct`}>Change in fair value</label>
          <span className={styles.estimateInput}>
            <input
              id={`${id}-pct`}
              className={styles.input}
              inputMode="decimal"
              value={text}
              data-testid="estimate-input"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              aria-invalid={parsed === null}
              autoFocus
            />
            <span className={styles.dim}>%</span>
          </span>
        </div>
        <input
          type="range"
          min={-LIMIT}
          max={LIMIT}
          step={0.1}
          value={parsed ?? 0}
          onChange={(e) => setText(formatNumber(Number(e.target.value), 1))}
          className={styles.slider}
          aria-label="Change in fair value, percent"
        />
        <div className={styles.row}>
          <span className={styles.dim}>
            Price before the news <span className={styles.mono}>{formatPrice(base)}</span>
          </span>
          <span className={styles.dim}>
            Your fair value <span className={styles.mono}>{implied === null ? "—" : formatPrice(implied)}</span>
          </span>
        </div>
        {parsed === null && <p className={styles.error}>Enter a change between −15% and +15%.</p>}
        <button type="button" className={styles.action} onClick={submit} disabled={parsed === null} data-testid="estimate-submit">
          Lock in my value and resume
        </button>
      </div>
    </div>
  );
}
