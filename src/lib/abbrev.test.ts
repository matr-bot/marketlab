import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ABBREV, FULL_WORD, TIGHT, VARIANTS, type Abbrev } from "./abbrev";
import { FUNCTION_CODES } from "./command";

// D-072, D-096: labels in sentence case, full words where they fit, short forms only in tight columns.
// This scans the label literals in the terminal UI: table headers, <dt> terms, `styles.label` spans,
// section heads, the field menus' `label: "…"` values, and every literal text between JSX tags.

const DIR = join(__dirname, "..", "components");
const FILES = [...readdirSync(join(DIR, "terminal")).map((f) => join(DIR, "terminal", f)), join(DIR, "Panel.tsx")].filter((f) => f.endsWith(".tsx") && !f.includes(".test."));
const rel = (f: string) => f.slice(DIR.length + 1);

/** Capitalised words a label may carry (D-096): acronyms, the ticker, function codes and commands you type, key names. */
const CAPS_OK = new Set([
  ...["P&L", "B/S", "SL", "TP", "FV", "MM", "DD", "AI", "MLAB", "OHLCV", "PY"],
  ...FUNCTION_CODES,
  // The command that opens the scenario list, shown as a hint beside its section's name.
  "SCN",
  ...["F1", "F2", "F3", "F4"],
]);

/** Label literals: what each scan pattern found, with the file. */
function labels(): Array<{ file: string; text: string }> {
  return FILES.flatMap((file) => {
    const src = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    const found = [
      ...[...src.matchAll(/<th[^>]*>([^<{]+)<\/th>/g)].map((m) => m[1]),
      ...[...src.matchAll(/<dt>([^<{]+)<\/dt>/g)].map((m) => m[1]),
      ...[...src.matchAll(/styles\.label\}>([^<{]+)</g)].map((m) => m[1]),
      ...[...src.matchAll(/styles\.sectionHead\}[^>]*>([^<{]+)</g)].map((m) => m[1]),
      // Terminal.tsx's `label:` values are screen-reader descriptions, not labels on screen.
      ...(file.endsWith("Terminal.tsx") ? [] : [...src.matchAll(/\blabel: "([^"]+)"/g)].map((m) => m[1])),
    ];
    return found.map((text) => ({ file: rel(file), text: text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim() }));
  });
}

/** Every literal text between JSX tags (buttons, badges, tabs, empty states), for the capitals check. */
function jsxText(): Array<{ file: string; text: string }> {
  return FILES.flatMap((file) => {
    const src = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    return [...src.matchAll(/>([^<>{}=;()?]*[A-Za-z][^<>{}=;()?]*)</g)].map((m) => ({ file: rel(file), text: m[1].replace(/&amp;/g, "&").trim() })).filter((l) => l.text !== "");
  });
}

/** Words of two or more capitals that are not allowed (D-096). */
function shouting(text: string): string[] {
  return (text.match(/[A-Z][A-Z0-9&/]*[A-Z0-9]/g) ?? []).filter((w) => !CAPS_OK.has(w));
}

describe("labels (D-072, D-096)", () => {
  it("finds the labels it checks", () => {
    const texts = labels().map((l) => l.text);
    expect(texts.length).toBeGreaterThan(30);
    for (const t of ["Qty", "Px", "Avg", "P&L", "B/S", "Slip", "Shares", "Price", "Source"]) expect(texts).toContain(t);
    expect(jsxText().length).toBeGreaterThan(texts.length);
  });

  it("explains every short form, and spells out every full word it replaces", () => {
    for (const [term, meaning] of Object.entries(ABBREV)) expect(meaning.length, term).toBeGreaterThan(10);
    for (const term of Object.keys(FULL_WORD)) expect(ABBREV).toHaveProperty([term]);
    for (const terms of Object.values(TIGHT)) for (const t of terms) expect(FULL_WORD).toHaveProperty([t]);
  });

  it("writes labels in sentence case: capitals only for acronyms, the ticker, codes and keys", () => {
    const loud = [...labels(), ...jsxText()].flatMap(({ file, text }) => shouting(text).map((w) => `${file}: "${text}" has ${w}`));
    expect([...new Set(loud)]).toEqual([]);
  });

  it("uses a short form only in a tight column; elsewhere the full word", () => {
    const misuse = labels().flatMap(({ file, text }) =>
      (Object.keys(FULL_WORD) as Abbrev[])
        .filter((short) => new RegExp(`(^|[^A-Za-z])${short}([^A-Za-z]|$)`).test(text) && !(TIGHT[file] ?? []).includes(short))
        .map((short) => `${file}: "${text}" uses ${short}; write ${FULL_WORD[short]}`),
    );
    expect(misuse).toEqual([]);
  });

  it("never uses a variant spelling", () => {
    const misuse = labels().flatMap(({ file, text }) => {
      const upper = ` ${text.toUpperCase().replace(/[·()]/g, " ")} `;
      return Object.entries(VARIANTS)
        .filter(([v]) => upper.includes(` ${v} `))
        .map(([v, use]) => `${file}: "${text}" uses ${v}; use ${use}`);
    });
    expect(misuse).toEqual([]);
  });
});
