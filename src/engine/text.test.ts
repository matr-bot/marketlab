import { describe, expect, it } from "vitest";
import { ascii, cents, dollars, dollarsCents, groupDigits, MINUS, normalizeMinus, plain, signed, signedDollars, signedPct } from "./text";

describe("numbers as people read them: one minus sign (D-104)", () => {
  it("negative numbers use the true minus, never the hyphen", () => {
    expect(MINUS).toBe("−");
    expect([cents(18_742), cents(-120), cents(123_456_789), cents(0)]).toEqual(["187.42", "−1.20", "1,234,567.89", "0.00"]);
    expect([dollarsCents(18_108), dollarsCents(-120), dollarsCents(18_107.6)]).toEqual(["$181.08", "−$1.20", "$181.08"]);
    expect([dollars(2_928_100), dollars(-2_928_100)]).toEqual(["$29,281", "$29,281"]);
    expect([signedDollars(123_456), signedDollars(-5_600), signedDollars(0)]).toEqual(["+$1,235", "−$56", "+$0"]);
    expect([groupDigits(18_400), groupDigits(7)]).toEqual(["18,400", "7"]);
  });

  it("signs percents and numbers, and never shows a signed zero", () => {
    expect([signedPct(-0.03), signedPct(0.045), signedPct(0), signedPct(-0.00004), signedPct(0.0123, 2)]).toEqual(["−3.0%", "+4.5%", "0.0%", "0.0%", "+1.23%"]);
    expect([signed(0.75, 2), signed(-0.25, 2), signed(-0.004, 2)]).toEqual(["+0.75", "−0.25", "0.00"]);
    expect([plain(-0.534, 2), plain(1.2, 2), plain(-0.001, 2)]).toEqual(["−0.53", "1.20", "0.00"]);
  });

  it("a typed number reads − and - the same; text for a spreadsheet goes back to the hyphen", () => {
    expect(Number(normalizeMinus("−6"))).toBe(-6);
    expect(normalizeMinus("−6")).toBe(normalizeMinus("-6"));
    expect(normalizeMinus("–6")).toBe("-6"); // an en dash too
    expect(ascii(`You said ${signedPct(-0.05)}, made ${signedDollars(-5_600)}`)).toBe("You said -5.0%, made -$56");
  });
});
