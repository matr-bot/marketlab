"use client";

import { useMemo, useState } from "react";
import type { FrameStrategy } from "@/engine/feed";
import type { StrategyDecision, StrategySpec } from "@/engine/strategy";
import { describeRules, pct, RULE_LABELS } from "@/lib/glassbox/english";
import { formulas } from "@/lib/glassbox/formulas";
import { strategyPython } from "@/lib/glassbox/python";
import { SHARPE_NOTE, SOURCE_LABELS, type StratSource } from "./StrategyPanel";
import styles from "./terminal.module.css";

/** Save text as a file in the browser. */
export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * The glass box's four parts (D-065), shared by the overlay (BACKTEST in TRADE) and the STRATEGY
 * workspace's centre column (D-086). `strategy` is null for a preview not started yet: then the
 * formulas show the rules without a run's numbers, and the Python is generated from the draft.
 */
export function GlassBoxBody({
  text,
  source,
  reason,
  spec,
  strategy,
  decisions,
  onDownloadRun,
}: {
  text: string;
  source: StratSource;
  reason: string;
  spec: StrategySpec;
  strategy: Omit<FrameStrategy, "newDecisions"> | null;
  decisions: readonly StrategyDecision[];
  /** Null where there is no run to download (a preview). */
  onDownloadRun: (() => void) | null;
}) {
  const [copied, setCopied] = useState(false);
  const code = useMemo(() => strategyPython(spec), [spec]);
  const rows: [string, string][] = [
    ["Entry rule", RULE_LABELS[spec.entry.rule]],
    ["Move", pct(spec.entry.pct)],
    ["Within", `${spec.entry.windowSec} s`],
    ["Stop loss", spec.stopLossPct === null ? "off" : pct(spec.stopLossPct)],
    ["Take profit", spec.takeProfitPct === null ? "off" : pct(spec.takeProfitPct)],
    ["Time exit", spec.timeExitSec === null ? "off" : `${spec.timeExitSec} s`],
    ["Shares", String(spec.qty)],
    ["Cooldown", `${spec.cooldownSec} s`],
    ["Order type", "market order, through the same queue and book as your own orders"],
    ["Checked", "once per sim second, on the mid (halfway between best bid and best ask)"],
  ];
  return (
    <div className={styles.glassGrid}>
      <section className={styles.glassPart} data-testid="glass-english">
        <h3 className={styles.sectionHead}>1 · English</h3>
        <p className={styles.glassQuote}>“{text}”</p>
        <p className={styles.dim}>
          Read by: <span className={styles.label}>{SOURCE_LABELS[source]}</span>
        </p>
        {reason && <p className={styles.newsReason}>AI&apos;s reason: “{reason}”</p>}
        <p className={styles.dim}>What the engine runs, in words:</p>
        <ul className={styles.stratRules}>
          {describeRules(spec).map((l) => (
            <li key={l.key}>{l.text}</li>
          ))}
        </ul>
      </section>

      <section className={styles.glassPart} data-testid="glass-rules">
        <h3 className={styles.sectionHead}>2 · Rules</h3>
        <table className={styles.helpTable}>
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k}>
                <td className={styles.ruleKey}>{k}</td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={styles.dim}>From a fixed menu: the AI can only pick one of four entry rules and numbers, which the engine clamps to safe ranges. It never writes code.</p>
      </section>

      <section className={styles.glassPart} data-testid="glass-formulas">
        <h3 className={styles.sectionHead}>3 · Formulas · with your numbers</h3>
        {formulas(spec, decisions, strategy).map((f) => (
          <div key={f.name} className={styles.formula} data-formula={f.name} title={f.name === "SHARPE" ? SHARPE_NOTE : undefined}>
            <div className={styles.label}>{f.name[0]}{f.name.slice(1).toLowerCase()}</div>
            <div className={styles.formulaSym}>{f.symbolic}</div>
            <div className={styles.formulaNum}>{f.filled}</div>
          </div>
        ))}
        <p className={styles.dim}>{SHARPE_NOTE}</p>
      </section>

      <section className={styles.glassPart} data-testid="glass-python">
        <h3 className={styles.sectionHead}>4 · Python · generated from your rules by template, not by an AI</h3>
        <div className={styles.formRow}>
          <button
            type="button"
            className={styles.chip}
            onClick={() =>
              navigator.clipboard?.writeText(code).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <button type="button" className={styles.chip} onClick={() => download("strategy.py", code, "text/x-python")}>
            Download strategy.py
          </button>
          {onDownloadRun !== null && (
        <button type="button" className={styles.chip} data-testid="glass-run-data" onClick={onDownloadRun} title="What your strategy saw this run (mids each second) and its equity: run python3 strategy.py run.json to get the same decisions and Sharpe.">
              Download run.json
            </button>
      )}
        </div>
        <pre className={styles.code} data-testid="glass-code">
          {code}
        </pre>
        <p className={styles.dim}>
          This code decides when to trade, exactly as the engine did. What you paid is the order book&apos;s doing: see Fills (EXR). If the book cannot take a whole exit at once, the engine keeps closing the rest every second and enters again only once flat; plain Python does not see the book, so only then can the two differ.
        </p>
      </section>
    </div>
  );
}
