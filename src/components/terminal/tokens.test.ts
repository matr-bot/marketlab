import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { cssVar, cssVariables, FONTS, SECONDARY_BUTTON, TOKENS, TYPE, type Token } from "./tokens";

// D-068, D-094: every color, font and type size comes from tokens.ts, and amber (`accent`) appears only
// in the allowed places.

const ROOT = join(__dirname, "..", "..");
const DIRS = ["app", "components"].map((d) => join(ROOT, d));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(css|tsx?)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

const UI = DIRS.flatMap(files);
const rel = (p: string) => relative(ROOT, p);
const TOKEN_FILE = "components/terminal/tokens.ts";

/** Rule blocks of a stylesheet as [selector, body]; innermost blocks, so rules inside @media count too. */
function rules(css: string): Array<[string, string]> {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]);
}

/** The only selectors that may use the accent (D-094): the active panel's marker and the ticket's SEND. */
const ACCENT_ALLOWED: Record<string, readonly string[]> = {
  "components/Panel.module.css": [".active"],
  "components/terminal/terminal.module.css": [".sendBtn"],
  // The mission ticket's Send (D-098): the same one primary action, on the mission screen.
  "components/mission/mission.module.css": [".sendBtn"],
};

describe("color tokens (D-068)", () => {
  it("maps every token to a CSS custom property", () => {
    expect(cssVar("panelBg")).toBe("--panel-bg");
    expect(cssVar("upTint")).toBe("--up-tint");
    expect(Object.keys(cssVariables())).toHaveLength(Object.keys(TOKENS).length + Object.keys(TYPE).length + Object.keys(FONTS).length);
    expect(cssVariables()["--fs-hero"]).toBe("22px");
    expect(cssVariables()["--font-mono"]).toContain("var(--font-plex-mono)");
  });

  it("finds the UI files", () => {
    expect(UI.map(rel)).toContain(TOKEN_FILE);
    expect(UI.some((p) => p.endsWith("terminal.module.css"))).toBe(true);
  });

  it("has no color literal outside tokens.ts", () => {
    const literal = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(|(?:^|[\s:])(?:white|black|red|green|orange|gold|yellow)\s*[;!]/;
    const offenders = UI.filter((p) => rel(p) !== TOKEN_FILE).flatMap((p) =>
      readFileSync(p, "utf8")
        .split("\n")
        .map((line, i) => ({ line: line.replace(/\/\/.*$|\/\*.*?\*\//g, ""), at: `${rel(p)}:${i + 1}` }))
        .filter(({ line }) => !/^\s*(\*|\/\/|\/\*)/.test(line) && literal.test(line))
        .map(({ at, line }) => `${at}  ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });

  it("uses only CSS variables that a token (or the font) defines", () => {
    const known = new Set([...(Object.keys(TOKENS) as Token[]).map(cssVar), ...(Object.keys(TYPE) as Array<keyof typeof TYPE>).map(cssVar), ...(Object.keys(FONTS) as Array<keyof typeof FONTS>).map(cssVar)]);
    const unknown = UI.filter((p) => p.endsWith(".css")).flatMap((p) =>
      [...readFileSync(p, "utf8").matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]).filter((v) => !known.has(v)).map((v) => `${rel(p)} ${v}`),
    );
    expect(unknown).toEqual([]);
  });

  it("writes every font family and font size as a token, nowhere else (D-094)", () => {
    const off: string[] = [];
    for (const p of UI.filter((f) => rel(f) !== TOKEN_FILE)) {
      readFileSync(p, "utf8")
        .split("\n")
        .forEach((raw, i) => {
          const line = raw.replace(/\/\/.*$|\/\*.*?\*\//g, "");
          const at = `${rel(p)}:${i + 1}  ${line.trim()}`;
          if (p.endsWith(".css")) {
            const family = /font-family\s*:\s*([^;]+)/.exec(line);
            if (family && !/^(var\(--font-(display|sans|mono)\)|inherit)$/.test(family[1].trim())) off.push(at);
            const size = /font-size\s*:\s*([^;]+)/.exec(line);
            if (size && !/^(var\(--fs-[a-z-]+\)|inherit)$/.test(size[1].trim())) off.push(at);
            if (/(^|[\s{;])font\s*:(?!\s*inherit)/.test(line)) off.push(at);
          } else if (!/^\s*\*/.test(line) && /\bfont(Size|Family)?\s*[:=]\s*[`"'](?!var\(--(fs|font)-|\$\{TYPE\.)|`\d+px\s/.test(line)) {
            off.push(at);
          }
        });
    }
    expect(off).toEqual([]);
  });

  it("loads only the three faces of D-094 (no Inter, Geist, Roboto or JetBrains Mono)", () => {
    const layout = readFileSync(join(ROOT, "app", "layout.tsx"), "utf8");
    // The font files in the repo (D-105): one family per face.
    const files = [...layout.matchAll(/path: "\.\/fonts\/([a-z-]+?)-latin-\d+-normal\.woff2"/g)].map((m) => m[1]);
    expect([...new Set(files)].sort()).toEqual(["ibm-plex-mono", "ibm-plex-sans", "newsreader"]);
    const everywhere = UI.filter((p) => !/\.test\./.test(p)).filter((p) => /\b(Inter|Geist|Roboto|JetBrains)\b/.test(readFileSync(p, "utf8")));
    expect(everywhere.map(rel)).toEqual([]);
  });

  it("uses the accent only on the active panel and the ticket's SEND (D-094)", () => {
    const misuse: string[] = [];
    for (const p of UI) {
      const name = rel(p);
      const text = readFileSync(p, "utf8");
      if (p.endsWith(".css")) {
        for (const [selector, body] of rules(text)) {
          if (!body.includes("var(--accent)")) continue;
          const allowed = ACCENT_ALLOWED[name] ?? [];
          // The allowed class itself, optionally with pseudo-classes (`.sendBtn:hover`), nothing nested under it.
          const ok = selector.split(",").every((s) => allowed.some((a) => new RegExp(`^\\${a}(:[a-z-]+)*$`).test(s.trim())));
          if (!ok) misuse.push(`${name} ${selector}`);
        }
      } else if (name !== TOKEN_FILE && /TOKENS\.accent|--accent/.test(text)) {
        misuse.push(name);
      }
    }
    expect(misuse).toEqual([]);
  });

  /** The declarations of one rule (exact selector) in a stylesheet, as a property → value map. */
  function declarations(file: string, selector: string): Record<string, string> | undefined {
    const found = rules(readFileSync(join(ROOT, file), "utf8")).find(([sel]) => sel === selector);
    if (found === undefined) return undefined;
    return Object.fromEntries(
      found[1]
        .split(";")
        .map((d) => d.split(":").map((x) => x.trim()))
        .filter((d) => d.length >= 2 && d[0] !== "")
        .map(([k, ...v]) => [k, v.join(":")]),
    );
  }

  it("implements the secondary (outlined) button exactly as SECONDARY_BUTTON specifies (D-069)", () => {
    const { hover, ...base } = SECONDARY_BUTTON;
    const css = "components/terminal/terminal.module.css";
    expect(declarations(css, ".secondary")).toMatchObject(base);
    expect(declarations(css, ".secondary:hover")).toMatchObject(hover);
  });

  it("sets no label in capitals: no uppercase transform or caps tracking in the terminal (D-096)", () => {
    const terminal = UI.filter((p) => p.endsWith(".css") && /components\/(terminal\/|Panel)/.test(rel(p)));
    expect(terminal.length).toBeGreaterThan(1);
    const loud = terminal.flatMap((p) =>
      rules(readFileSync(p, "utf8"))
        .filter(([, body]) => /text-transform\s*:\s*uppercase|letter-spacing\s*:\s*0?\.\d+em/.test(body))
        .map(([sel]) => `${rel(p)} ${sel}`),
    );
    expect(loud).toEqual([]);
  });

  it("draws fair value's and the student's value's colors only in the mission stylesheet (D-098, D-101)", () => {
    for (const token of ["fair", "estimate"]) {
      const users = UI.filter((p) => rel(p) !== TOKEN_FILE && new RegExp(`var\\(--${token}\\)|TOKENS\\.${token}\\b`).test(readFileSync(p, "utf8"))).map(rel);
      expect(users, token).toEqual(["components/mission/mission.module.css"]);
    }
  });

  it("has no filled white button: nothing uses the data color as a background (D-069)", () => {
    const filled = UI.filter((p) => p.endsWith(".css")).flatMap((p) =>
      rules(readFileSync(p, "utf8"))
        .filter(([, body]) => /background(-color)?\s*:\s*var\(--data\)/.test(body))
        .map(([sel]) => `${rel(p)} ${sel}`),
    );
    expect(filled).toEqual([]);
  });
});

describe("BOOK depth bars (D-108)", () => {
  // WCAG relative luminance of an sRGB color, and the contrast ratio of two.
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (c: number[]) => {
    const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  /** An rgba token laid over a panel. */
  const over = (rgba: string, base: number[]) => {
    const [r, g, b, a] = rgba.match(/[\d.]+/g)!.map(Number);
    return base.map((v, i) => Math.round((1 - a) * v + a * [r, g, b][i]));
  };

  it("keeps a number on a bar at 90% or more of its contrast on a bare panel", () => {
    const panel = rgb(TOKENS.panelBg);
    const data = rgb(TOKENS.data);
    const bare = ratio(data, panel);
    for (const bar of [TOKENS.depthUp, TOKENS.depthDown]) expect(ratio(data, over(bar, panel)) / bare, bar).toBeGreaterThanOrEqual(0.9);
    // The ticket's tint, which the bars used before, did not: that is why the bars have their own tokens.
    expect(ratio(data, over(TOKENS.upTint, panel)) / bare).toBeLessThan(0.9);
  });
});
