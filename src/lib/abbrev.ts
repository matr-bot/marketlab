/**
 * The abbreviation dictionary (D-072, D-096): the short forms that appear on screen, each with its
 * meaning. HELP lists them; `abbrev.test.ts` scans the UI's labels against the rules below.
 *
 * D-096 (design v2): labels are sentence case and use the full word wherever the width allows
 * (Price, Source, Change, Slippage, Volume, Arrival mid). A short form is allowed only in the tight
 * columns listed in `TIGHT`. Acronyms stay in capitals (P&L, B/S, SL, TP, FV, MM, Max DD); units are
 * lowercase (bps, ¢/sh).
 */
export const ABBREV = {
  Qty: "Quantity: a number of shares (Book, Tape and the Fills table).",
  Px: "Price, in dollars and cents (Book and Tape).",
  Avg: "Average price of an order's fills (the Fills table).",
  Slip: "Slippage: what an order cost versus the arrival mid. Positive is a cost (the Fills table).",
  "P&L": "Profit and loss: cash plus shares valued at the mid.",
  bps: "Basis points: hundredths of a percent of the order's value.",
  "¢/sh": "Cents per share.",
  "B/S": "Buy or sell; on Tape, the side that crossed the spread.",
  SL: "Stop loss: exit when the position loses this much.",
  TP: "Take profit: exit when the position gains this much.",
  "Max DD": "Maximum drawdown: the largest fall in equity from a running peak.",
  N: "Number of samples (one-second returns) behind a statistic.",
  FV: "Fair value: what value traders believe the stock is worth.",
  MM: "Market makers: quote both sides and earn the spread (Avellaneda–Stoikov).",
} as const;

export type Abbrev = keyof typeof ABBREV;

/** Short forms that have a full word; a label uses the word unless its column is in `TIGHT`. */
export const FULL_WORD: Readonly<Partial<Record<Abbrev, string>>> = {
  Qty: "Shares",
  Px: "Price",
  Avg: "Avg price",
  Slip: "Slippage",
};

/** Where a short form is allowed (D-096): columns too narrow for the full word, by file. */
export const TIGHT: Readonly<Record<string, readonly Abbrev[]>> = {
  "terminal/BookPanel.tsx": ["Qty", "Px"],
  "terminal/TapePanel.tsx": ["Qty", "Px"],
  // Eight columns in the ticket's width.
  "terminal/ExecPanel.tsx": ["Qty", "Avg", "Slip"],
};

/**
 * Variants a label must not use, with the spelling to use instead: older short forms that are now
 * written out, and alternative spellings of a dictionary term. Matched as whole words, any case.
 */
export const VARIANTS: Readonly<Record<string, string>> = {
  PNL: "P&L",
  BP: "bps",
  SH: "Shares",
  SIZE: "Shares",
  QUANTITY: "Shares",
  SRC: "Source",
  CHG: "Change",
  VOL: "Volume",
  MKT: "Market",
  LMT: "Limit",
  "ARR MID": "Arrival mid",
  AGGRESSOR: "B/S",
  SIDE: "B/S",
  DRAWDOWN: "Max DD",
};
