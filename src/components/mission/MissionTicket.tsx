"use client";

import { useState } from "react";
import type { UserOrder } from "@/engine/simulation";
import type { Side } from "@/engine/types";
import { parseCommand } from "@/lib/command";
import { formatPrice, formatQty } from "@/lib/format";
import styles from "./mission.module.css";

// The mission ticket (D-098): the three choices a new trader makes (buy or sell, how many, now or only at
// my price), said in words before the order is sent. It builds the same text you could type in the
// terminal (`BUY 500 @ 187.25`) and runs it through the same parser, so it takes exactly the orders the
// terminal takes. Send is the screen's one amber action.

const SIZES = [500, 1_000, 5_000, 10_000] as const;

export function MissionTicket({
  bid,
  ask,
  disabled,
  openOrders,
  onSend,
  onCancel,
  message,
}: {
  bid: number | null;
  ask: number | null;
  /** While the market is held for an estimate. */
  disabled: boolean;
  openOrders: number;
  onSend: (order: UserOrder) => void;
  onCancel: () => void;
  message: string | null;
}) {
  const [side, setSide] = useState<Side>("buy");
  const [qtyText, setQtyText] = useState("1000");
  const [type, setType] = useState<"market" | "limit">("market");
  const [priceText, setPriceText] = useState("");

  // A limit order left without a price rests at the near side: the bid for a buy, the ask for a sell.
  const near = side === "buy" ? bid : ask;
  const priceShown = priceText.trim() !== "" ? priceText.trim() : near === null ? "" : formatPrice(near).replace(/,/g, "");
  const text = `${side.toUpperCase()} ${qtyText.trim()}${type === "limit" ? ` @ ${priceShown}` : ""}`;
  const cmd = qtyText.trim() === "" || (type === "limit" && priceShown === "") ? null : parseCommand(text);
  const order = cmd !== null && cmd.kind === "order" ? cmd.order : null;
  const touch = side === "buy" ? ask : bid;
  const verb = side === "buy" ? "Buy" : "Sell";

  const summary =
    order === null
      ? cmd !== null && cmd.kind === "error"
        ? cmd.message
        : "Enter a number of shares."
      : order.type === "market"
        ? `${verb} ${formatQty(order.qty)} now, starting at ${touch === null ? "—" : formatPrice(touch)}. A large order walks the book and pays more.`
        : `${verb} up to ${formatQty(order.qty)} at ${formatPrice(order.price)} or better. It rests in the book until someone trades with it.`;
  const send = () => {
    if (order !== null && !disabled) onSend(order);
  };

  return (
    <section className={styles.card} aria-label="Order ticket" data-testid="mission-ticket">
      <span className={styles.label}>Trade</span>
      <div className={styles.sideToggle} role="group" aria-label="Side">
        {(["buy", "sell"] as const).map((s) => (
          <button key={s} type="button" aria-pressed={side === s} data-side={s} onClick={() => setSide(s)}>
            {s === "buy" ? "Buy" : "Sell"}
          </button>
        ))}
      </div>
      <label className={styles.field}>
        <span className={styles.label}>Shares</span>
        <input className={styles.input} inputMode="numeric" value={qtyText} data-testid="mission-qty" onChange={(e) => setQtyText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} />
      </label>
      <div className={styles.chips}>
        {SIZES.map((n) => (
          <button key={n} type="button" className={styles.chip} aria-pressed={order?.qty === n} onClick={() => setQtyText(String(n))}>
            {n >= 1000 ? `${n / 1000}K` : n}
          </button>
        ))}
      </div>
      <div className={styles.segmented} role="group" aria-label="Order type">
        <button type="button" aria-pressed={type === "market"} onClick={() => setType("market")}>
          Now (market)
        </button>
        <button type="button" aria-pressed={type === "limit"} onClick={() => setType("limit")}>
          At my price (limit)
        </button>
      </div>
      {type === "limit" && (
        <label className={styles.field}>
          <span className={styles.label}>Price</span>
          <input className={styles.input} inputMode="decimal" placeholder={near === null ? "" : formatPrice(near)} value={priceText} onChange={(e) => setPriceText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} />
        </label>
      )}
      <p className={styles.summary} data-testid="mission-summary">
        {summary}
      </p>
      <button type="button" className={styles.sendBtn} onClick={send} disabled={order === null || disabled} data-testid="mission-send">
        {order === null ? "Send" : `Send ${side} ${formatQty(order.qty)} ${order.type === "market" ? "at market" : `@ ${formatPrice(order.price)}`}`}
      </button>
      {openOrders > 0 && (
        <button type="button" className={styles.chip} onClick={onCancel}>
          Cancel {openOrders} resting order{openOrders === 1 ? "" : "s"}
        </button>
      )}
      {message !== null && (
        <p className={styles.message} data-testid="mission-message">
          {message}
        </p>
      )}
    </section>
  );
}
