import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";

// The fonts are files in the repo (D-105): no build downloads one, and the browser never fakes a weight
// or an italic because every stylesheet asks only for what layout.tsx loads.

const SRC = join(process.cwd(), "src");
const FONTS = join(SRC, "app", "fonts");
const LAYOUT = readFileSync(join(SRC, "app", "layout.tsx"), "utf8");

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}
const sources = walk(SRC).filter((f) => /\.(tsx?|css)$/.test(f) && !f.endsWith(".test.ts"));
const stylesheets = sources.filter((f) => f.endsWith(".css"));

/** Each localFont in layout.tsx: its CSS variable and the weight/style of every file it loads. */
function families(): Map<string, { path: string; weight: string; style: string }[]> {
  const out = new Map<string, { path: string; weight: string; style: string }[]>();
  for (const call of LAYOUT.matchAll(/localFont\(\{([\s\S]*?)\}\);/g)) {
    const variable = call[1].match(/variable: "(--[\w-]+)"/)![1];
    const files = [...call[1].matchAll(/\{ path: "\.\/fonts\/([^"]+)", weight: "(\d+)", style: "(\w+)" \}/g)].map(
      (m) => ({ path: m[1], weight: m[2], style: m[3] }),
    );
    out.set(variable, files);
  }
  return out;
}
const LOADED = families();
const weightsOf = (variable: string) => new Set(LOADED.get(variable)!.map((f) => f.weight));
// tokens.ts FONTS: which loaded face each --font-* variable resolves to.
const FACE: Record<string, string> = {
  "--font-sans": "--font-plex-sans",
  "--font-mono": "--font-plex-mono",
  "--font-display": "--font-newsreader",
};

// A weight on a rule that inherits its face must exist in both Plex faces (Newsreader is only ever
// named explicitly, never inherited).
const SANS_MONO = new Set([...weightsOf("--font-plex-sans")].filter((w) => weightsOf("--font-plex-mono").has(w)));

/** Every font request in a stylesheet that no loaded file satisfies. */
function cssProblems(name: string, source: string): string[] {
  const problems: string[] = [];
  const css = source.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const where = `${name} ${rule[1].trim()}`;
    const body = rule[2];
    if (/(^|[;\s])font\s*:(?!\s*inherit)/.test(body)) problems.push(`${where}: font shorthand`);
    for (const s of body.matchAll(/font-style\s*:\s*([^;]+)/g)) {
      if (s[1].trim() !== "normal") problems.push(`${where}: font-style ${s[1].trim()}`);
    }
    const family = body.match(/font-family\s*:\s*var\((--font-[\w-]+)\)/)?.[1];
    const weight = body.match(/font-weight\s*:\s*([^;]+)/)?.[1].trim();
    const allowed = family !== undefined ? weightsOf(FACE[family]) : SANS_MONO;
    if (weight !== undefined && !allowed.has(weight)) problems.push(`${where}: font-weight ${weight}`);
    if (family === "--font-display" && weight === undefined) problems.push(`${where}: Newsreader without a weight`);
  }
  return problems;
}

/** The code points in a WOFF2 file's cmap (formats 4 and 12). WOFF2 never transforms cmap. */
function codepoints(file: string): Set<number> {
  const b = readFileSync(file);
  expect(b.toString("latin1", 0, 4)).toBe("wOF2");
  // Known-table tags, in the WOFF2 spec's order; index 0 is cmap.
  const known = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca"];
  let p = 48;
  const base128 = () => {
    let v = 0;
    for (let i = 0; i < 5; i++) {
      const x = b[p++];
      v = v * 128 + (x & 127);
      if (!(x & 128)) return v;
    }
    throw new Error("bad UIntBase128");
  };
  const tables: { tag: string; length: number }[] = [];
  for (let i = 0, n = b.readUInt16BE(12); i < n; i++) {
    const flags = b[p++];
    let tag = known[flags & 63] ?? `#${flags & 63}`;
    if ((flags & 63) === 63) {
      tag = b.toString("latin1", p, p + 4);
      p += 4;
    }
    const version = flags >> 6;
    const original = base128();
    const transformed = tag === "glyf" || tag === "loca" ? version === 0 : version !== 0;
    tables.push({ tag, length: transformed ? base128() : original });
  }
  const data = brotliDecompressSync(b.subarray(p));
  let offset = 0;
  let cmap: Buffer | null = null;
  for (const t of tables) {
    if (t.tag === "cmap") cmap = data.subarray(offset, offset + t.length);
    offset += t.length;
  }
  if (cmap === null) throw new Error(`${file}: no cmap`);
  const out = new Set<number>();
  for (let i = 0, n = cmap.readUInt16BE(2); i < n; i++) {
    const s = cmap.subarray(cmap.readUInt32BE(8 + i * 8));
    const format = s.readUInt16BE(0);
    if (format === 4) {
      const segs = s.readUInt16BE(6) / 2;
      for (let k = 0; k < segs; k++) {
        const end = s.readUInt16BE(14 + k * 2);
        const start = s.readUInt16BE(16 + segs * 2 + k * 2);
        const delta = s.readInt16BE(16 + segs * 4 + k * 2);
        const rangeAt = 16 + segs * 6 + k * 2;
        const range = s.readUInt16BE(rangeAt);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          const glyph = range === 0 ? (c + delta) & 0xffff : s.readUInt16BE(rangeAt + range + (c - start) * 2);
          if (glyph !== 0) out.add(c);
        }
      }
    } else if (format === 12) {
      for (let k = 0, groups = s.readUInt32BE(12); k < groups; k++) {
        for (let c = s.readUInt32BE(16 + k * 12); c <= s.readUInt32BE(20 + k * 12); c++) out.add(c);
      }
    }
  }
  return out;
}

describe("fonts are files in the repo (D-105)", () => {
  it("nothing imports next/font/google", () => {
    const offenders = sources.filter((f) => readFileSync(f, "utf8").includes("next/font/google"));
    expect(offenders).toEqual([]);
  });

  it("layout.tsx loads Plex Sans and Mono at 400/500/600 and Newsreader at 500/600, all upright", () => {
    expect([...LOADED.keys()].sort()).toEqual(["--font-newsreader", "--font-plex-mono", "--font-plex-sans"]);
    expect([...weightsOf("--font-plex-sans")]).toEqual(["400", "500", "600"]);
    expect([...weightsOf("--font-plex-mono")]).toEqual(["400", "500", "600"]);
    expect([...weightsOf("--font-newsreader")]).toEqual(["500", "600"]);
    for (const files of LOADED.values()) for (const f of files) expect(f.style).toBe("normal");
  });

  it("the fonts folder holds exactly the files layout.tsx loads, and their licence", () => {
    const listed = [...LOADED.values()].flat().map((f) => f.path);
    expect(readdirSync(FONTS).sort()).toEqual([...listed, "OFL.txt"].sort());
    for (const f of LOADED.values()) for (const { path, weight } of f) expect(path).toContain(`-${weight}-normal.woff2`);
    const licence = readFileSync(join(FONTS, "OFL.txt"), "utf8");
    for (const holder of ["IBM Corp.", "The Newsreader Project Authors", "SIL Open Font License, Version 1.1"]) {
      expect(licence).toContain(holder);
    }
  });

  it("every font file draws printable ASCII and the symbols on screen: the true minus, ×, ·", () => {
    const needed = [...Array.from({ length: 0x7e - 0x20 + 1 }, (_, i) => 0x20 + i), 0x2212, 0xd7, 0xb7];
    for (const { path } of [...LOADED.values()].flat()) {
      const have = codepoints(join(FONTS, path));
      const missing = needed.filter((c) => !have.has(c)).map((c) => String.fromCodePoint(c));
      expect(missing, path).toEqual([]);
    }
  });

  it("no stylesheet asks for a weight or style we don't load, so the browser never fakes one", () => {
    const problems = stylesheets.flatMap((f) => cssProblems(f.slice(SRC.length + 1), readFileSync(f, "utf8")));
    for (const file of sources.filter((f) => f.endsWith(".tsx"))) {
      for (const m of readFileSync(file, "utf8").matchAll(/font(Weight|Style)\s*[:=]\s*["'{]?\s*["']?([\w-]+)/g)) {
        const ok = m[1] === "Weight" ? SANS_MONO.has(m[2]) : m[2] === "normal";
        if (!ok) problems.push(`${file.slice(SRC.length + 1)}: font${m[1]} ${m[2]}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("the stylesheet check catches a faked weight, an italic, a shorthand and a weightless Newsreader", () => {
    const css = `/* font-weight: 700 in a comment is fine */
      .ok { font-weight: 600; font-style: normal; font: inherit; }
      .bold { font-weight: 700; }
      .sans600 { font-family: var(--font-sans); font-weight: 600; }
      .slanted { font-style: italic; }
      .short { font: 600 12px var(--font-sans); }
      .news400 { font-family: var(--font-display); font-weight: 400; }
      .newsNone { font-family: var(--font-display); }`;
    expect(cssProblems("x.css", css)).toEqual([
      "x.css .bold: font-weight 700",
      "x.css .slanted: font-style italic",
      "x.css .short: font shorthand",
      "x.css .news400: font-weight 400",
      "x.css .newsNone: Newsreader without a weight",
    ]);
  });
});
