import { expect, test, type Page } from "@playwright/test";

// D-105: every piece of text is drawn from a font file we ship, at a weight and style that file has, so
// the browser never fakes a bold or an italic. Checked on what the page actually renders.

type Miss = { text: string; family: string; weight: string; style: string; why: string };

async function fontMisses(page: Page): Promise<{ checked: number; misses: Miss[] }> {
  await page.evaluate(() => document.fonts.ready);
  // Text that rendered after `ready` (a live panel) may still be loading its face: load every face in use,
  // so "loaded" below means the file was fetched. A weight we don't ship has no face to load either way.
  await page.evaluate(async () => {
    const used = new Set<string>();
    for (const el of document.body.querySelectorAll("*")) {
      const cs = getComputedStyle(el);
      used.add(`${cs.fontStyle} ${cs.fontWeight} 12px ${cs.fontFamily.split(",")[0]}`);
    }
    await Promise.all([...used].map((f) => document.fonts.load(f).catch(() => [])));
  });
  return page.evaluate(() => {
    const faces = [...document.fonts].map((f) => ({
      family: f.family.replace(/^["']|["']$/g, ""),
      weight: f.weight,
      style: f.style,
      status: f.status,
    }));
    const ours = new Set(faces.map((f) => f.family));
    const misses: Miss[] = [];
    let checked = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const el = node.parentElement;
      const text = node.textContent?.trim() ?? "";
      if (el === null || text === "" || el.closest("script, style, noscript") !== null) continue;
      const rect = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      if (rect.width === 0 || rect.height === 0 || css.visibility === "hidden") continue;
      checked++;
      const family = css.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "");
      const shown = { text: text.slice(0, 40), family, weight: css.fontWeight, style: css.fontStyle };
      if (!ours.has(family)) misses.push({ ...shown, why: "not a shipped font" });
      else if (css.fontStyle !== "normal") misses.push({ ...shown, why: "style not shipped" });
      else {
        const face = faces.find((f) => f.family === family && f.weight === css.fontWeight && f.style === "normal");
        if (face === undefined) misses.push({ ...shown, why: "weight not shipped" });
        else if (face.status !== "loaded") misses.push({ ...shown, why: `face ${face.status}` });
      }
    }
    return { checked, misses };
  });
}

async function expectRealFonts(page: Page) {
  const { checked, misses } = await fontMisses(page);
  expect(checked).toBeGreaterThan(10);
  expect(misses).toEqual([]);
}

test("landing: every text uses a shipped face, weight and style", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectRealFonts(page);
});

test("mission: brief, live view and the estimate dialog use shipped faces only", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/mission/fraud");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accounting fraud");
  await expectRealFonts(page);
  await page.getByTestId("mission-open").click();
  await page.getByRole("button", { name: "8×" }).click();
  await expect(page.getByTestId("estimate-dialog")).toBeVisible({ timeout: 30_000 });
  await expectRealFonts(page);
});

test("terminal: panels and HELP use shipped faces only", async ({ page }) => {
  await page.goto("/terminal");
  await expect(page.getByTestId("last-price")).toBeVisible();
  await expectRealFonts(page);
  const input = page.getByTestId("command-input");
  await input.fill("HELP");
  await input.press("Enter");
  await expect(page.getByTestId("help")).toBeVisible();
  await expectRealFonts(page);
});
