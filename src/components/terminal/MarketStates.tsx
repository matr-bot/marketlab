"use client";

import { formatQty } from "@/lib/format";
import { describeFailure, type MarketFailure } from "@/lib/marketFailure";
import { crowdCounts } from "@/lib/models";
import { KeyHint } from "./KeyHint";
import styles from "./terminal.module.css";

/** The crowd the worker builds, counted from the same agent list (D-097): never a typed number. */
const AGENTS = crowdCounts().total;

/**
 * The terminal before its first frame (D-097). Hidden for the first second (the warm-up is about 70 ms),
 * so a normal load shows nothing; a slow one says what is happening.
 */
export function Opening() {
  return (
    <div className={styles.opening} data-testid="opening" role="status">
      Starting {formatQty(AGENTS)} agents…
    </div>
  );
}

/** The simulation stopped (D-097): which way it failed, its detail, and Restart on the same run. */
export function Failure({ failure, message, onRestart }: { failure: MarketFailure; message: string; onRestart: () => void }) {
  const { name, detail } = describeFailure(failure, message);
  return (
    <div className={styles.error} role="alert" data-testid="market-error" data-failure={failure}>
      <div className={styles.errorBox}>
        <div className={styles.errorName}>{name}</div>
        <div className={styles.dim} data-testid="market-error-detail">
          {detail}
        </div>
        <button type="button" className={styles.secondary} data-testid="market-restart" onClick={onRestart} autoFocus>
          Restart
          <KeyHint k="↵" />
        </button>
        <div className={styles.dim}>Restart reopens this scenario and seed from the open; orders since then are not kept.</div>
      </div>
    </div>
  );
}
