// Numbers as people read them (D-104): one implementation for every user-facing number, used by the
// engine's own sentences (narrator, feed and release lines) and re-exported by src/lib/format.ts for the
// UI. It lives here because the engine never imports src/lib. Pure and dependency-free.
//
// Negative numbers use the true minus sign (U+2212), never the hyphen. Prices in sentences carry a $;
// table cells use the bare `cents` form. Anything meant to be pasted into a spreadsheet uses `ascii`.

/** The true minus sign. */
export const MINUS = "−";

/** Thousands separators on a whole number's digits: 18400 → "18,400". */
export function groupDigits(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Exact cents as a price: 18742 → "187.42", −123456789 → "−1,234,567.89". */
export function cents(c: number): string {
  const abs = Math.abs(c);
  return `${c < 0 ? MINUS : ""}${groupDigits(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, "0")}`;
}

/** A price in a sentence, rounded to the cent: 18108 → "$181.08", −120 → "−$1.20". */
export function dollarsCents(c: number): string {
  const r = Math.round(c);
  return `${r < 0 ? MINUS : ""}$${cents(Math.abs(r))}`;
}

/** Whole dollars, unsigned: 2928100 → "$29,281" (the sign is said in words: "lost $29,281"). */
export function dollars(c: number): string {
  return `$${groupDigits(Math.round(Math.abs(c) / 100))}`;
}

/** Whole dollars, signed: 123456 → "+$1,235", −5600 → "−$56", 0 → "+$0". */
export function signedDollars(c: number): string {
  const d = Math.round(c / 100);
  return `${d >= 0 ? "+" : MINUS}$${groupDigits(Math.abs(d))}`;
}

/**
 * A signed number with fixed decimals: (0.75, 2) → "+0.75", (−0.25, 2) → "−0.25". A value that rounds to
 * zero has no sign: (−0.004, 2) → "0.00".
 */
export function signed(x: number, digits: number): string {
  const text = Math.abs(x).toFixed(digits);
  if (Number(text) === 0) return text;
  return `${x > 0 ? "+" : MINUS}${text}`;
}

/** A number with fixed decimals, minus only when negative: (−0.534, 2) → "−0.53", (1.2, 2) → "1.20". */
export function plain(x: number, digits: number): string {
  const text = Math.abs(x).toFixed(digits);
  return x < 0 && Number(text) !== 0 ? `${MINUS}${text}` : text;
}

/** A fraction as a signed percent: (−0.03) → "−3.0%", (0.045) → "+4.5%", (0, 2) → "0.00%". */
export function signedPct(fraction: number, digits = 1): string {
  return `${signed(fraction * 100, digits)}%`;
}

/** Text for a spreadsheet: every true minus back to the ASCII hyphen, so "−6.0" pastes as a number. */
export function ascii(text: string): string {
  return text.replaceAll(MINUS, "-");
}

/**
 * Typed text before it is parsed as a number: the true minus (as displays show it, and as it pastes back
 * from them) and the en and figure dashes become the ASCII hyphen, so "−6" and "-6" parse the same.
 */
export function normalizeMinus(text: string): string {
  return text.replace(/[−–‒﹣－]/g, "-");
}
