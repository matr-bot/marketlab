"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { Mission } from "@/lib/missions";
import styles from "./mission.module.css";

/** `paper`: the brief's surface, paper and ink like the landing page; the market itself is dark. */
/** `fill`: the content row takes the rest of the screen's height (the live mission, D-108). */
export function Shell({ mission, bar, inert = false, paper = false, fill = false, children }: { mission: Mission; bar?: ReactNode; inert?: boolean; paper?: boolean; fill?: boolean; children: ReactNode }) {
  const className = [styles.page, paper ? styles.paper : "", fill ? styles.pageFill : ""].filter((c) => c !== "").join(" ");
  return (
    <div className={className} data-surface={paper ? "paper" : "terminal"}>
      <header className={styles.top} inert={inert}>
        <Link href="/" className={styles.brand}>
          MarketLab
        </Link>
        <span className={styles.crumb}>
          Missions <span className={styles.dim}>/</span> {mission.title}
        </span>
        <span className={styles.simTag}>Simulated · no real money</span>
        {bar}
      </header>
      {children}
    </div>
  );
}
