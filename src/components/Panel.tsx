"use client";

import type { ReactNode } from "react";
import { useLearn } from "./terminal/Learn";
import styles from "./Panel.module.css";

type PanelProps = {
  /** The panel's name, sentence case ("Who traded"), drawn in the header (D-096). */
  name: string;
  /** Function code, e.g. "GP": a gray mono hint after the name (D-094). */
  code: string;
  /** What the panel is ("Who moved the price"): part of the screen-reader label, drawn after the name in Learn mode only (D-071, D-072). */
  label: string;
  /** Optional right-aligned gray detail in the header, e.g. `MLAB · 10s` or `60s`. */
  meta?: string;
  className?: string;
  /** The active panel: where a typed function code opens (CLAUDE.md, Command bar). */
  active?: boolean;
  /** Called on a mouse-down anywhere in the panel; it does not stop the click. */
  onActivate?: () => void;
  children: ReactNode;
};

/** A terminal panel: an 11px gray header with its name, the function code as a hint and a right-aligned detail (`Chart GP … MLAB · 10s`), then its body. */
export function Panel({ name, code, label, meta, className, active = false, onActivate, children }: PanelProps) {
  const learn = useLearn();
  return (
    <section
      className={`${styles.panel} ${active ? styles.active : ""} ${className ?? ""}`}
      aria-label={`${name} ${code} · ${label}`}
      data-panel={code}
      data-active={active || undefined}
      onMouseDown={onActivate}
    >
      <header className={styles.head}>
        <h2 className={styles.name}>{name}</h2>
        <span className={styles.code}>{code}</span>
        {learn && (
          <span className={styles.learnLabel} data-explain="panel">
            {label}
          </span>
        )}
        {meta !== undefined && <span className={styles.meta}>{meta}</span>}
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  );
}
