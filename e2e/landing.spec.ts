import { expect, test } from "@playwright/test";
import { computed } from "./colors";

// D-100 (design v2 step C): the landing as financial press. Pitch, Figure 1 (the real engine replaying the
// rate shock, price against fair value), how a mission works, the missions, why it is not a chatbot or paper
// trading, for classes, and the generated proof. Paper and ink, no amber, one fade on load.

test("the pitch: Newsreader headline on paper, ink primary action to the first mission, no amber, no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toHaveText("Read the news. Value the stock. Trade the panic.");
  expect(await h1.evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/Newsreader/i);
  await expect(page.getByTestId("hero-line")).toContainText("trade against 77 simulated traders"); // the crowd's size, from the agent list
  await expect(page.getByTestId("hero-line")).toContainText("scored");
  const start = page.getByTestId("start-mission");
  await expect(start).toHaveAttribute("href", "/mission/fed-surprise");
  expect(await start.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(computed("ink"));
  await expect(page.getByTestId("open-terminal")).toHaveAttribute("href", "/terminal?scn=free&seed=187");
  expect(await page.getByTestId("landing").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(computed("paper"));
  const accent = computed("accent");
  const amber = await page.evaluate((a) => [...document.querySelectorAll("body *")].filter((e) => { const cs = getComputedStyle(e); return cs.backgroundColor === a || cs.color === a || cs.borderTopColor === a; }).length, accent);
  expect(amber).toBe(0);
  // One fade on load, on the hero only; nothing else on the page animates.
  const animated = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => getComputedStyle(e).animationName !== "none").map((e) => [getComputedStyle(e).animationName, getComputedStyle(e).animationDuration]));
  expect(animated).toHaveLength(1);
  expect(animated[0][1]).toBe("0.3s");
  await expect(page.getByTestId("build")).toHaveText(/^v\d+\.\d+\.\d+ · ([0-9a-f]{7}|dev) · Pro terminal$/);
  await expect(page.getByTestId("missions-preview")).toHaveCount(0); // the temporary line is gone
  expect(errors).toEqual([]);
});

test("Figure 1 replays the rate shock from the real engine, price against fair value, with a caption from data", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await expect(page.getByTestId("figure-caption")).toContainText("Figure 1 — Rate shock, seed 187, replayed live.");
  const figure = page.getByTestId("figure");
  await expect(figure.getByTestId("chart-fair-label")).toHaveText("Fair value");
  await expect(figure.getByTestId("chart-fair")).toHaveCount(1);
  await expect(page.getByTestId("replay-log")).toContainText("RATES +0.75", { timeout: 20_000 });
  await expect(figure).toHaveAttribute("data-loop", "1", { timeout: 40_000 }); // a new loop: a RERUN of the same market
  // The market is a glass box: who the traders are, and the model behind each, one click away.
  const agents = page.getByTestId("agents");
  await agents.locator("summary").click();
  await expect(agents.locator("li[data-type=panic]")).toContainText("Granovetter, M. (1978)");
});

test("at phone width nothing runs past the screen: the page never scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByTestId("figure")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // …and the figure fits too: its chart is drawn to the frame's width, not wider.
  await expect(page.getByTestId("mission-chart")).toBeVisible();
  const [frame, chart] = await Promise.all([page.getByTestId("replay").evaluate((e) => e.clientWidth), page.getByTestId("mission-chart").locator("svg").evaluate((e) => e.getBoundingClientRect().width)]);
  expect(chart).toBeLessThanOrEqual(frame);
});

test("the missions: six, each linking to its page; Alt-data edge once, to its first version", async ({ page }) => {
  await page.goto("/");
  const links = page.getByTestId("missions").getByRole("link");
  await expect(links).toHaveCount(6);
  expect(await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(["/mission/fed-surprise", "/mission/fraud", "/mission/earnings-miss", "/mission/whipsaw", "/mission/quiet-buy", "/mission/alt-data-1"]);
  await links.nth(1).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accounting fraud");
});

test("Proof shows exactly the numbers in proof.json, and its claims with the tests behind them (D-085)", async ({ page, request }) => {
  const proof = await (await request.get("/proof.json")).json();
  await page.goto("/");
  const stats = page.getByTestId("proof-stats");
  await expect(stats.locator("[data-stat=unit]")).toHaveText(`${proof.unit.passed.toLocaleString("en-US")} unit tests passed`);
  await expect(stats.locator("[data-stat=browser]")).toHaveText(`${proof.browser.listed} browser tests · CI`);
  if (proof.mutation?.score != null) await expect(stats.locator("[data-stat=mutation]")).toHaveText(`${proof.mutation.score.toFixed(1)}% mutation score · engine`);
  else await expect(stats.locator("[data-stat=mutation]")).toHaveCount(0);
  for (const c of proof.claims) {
    const row = page.getByTestId("proof-claims").locator(`[data-claim=${c.id}]`);
    await expect(row).toContainText(c.label.charAt(0) + c.label.slice(1).toLowerCase());
    for (const t of c.tests) await expect(row).toContainText(`${t.name} ✓`); // named, from proof.json
  }
  expect(proof.unit.failed).toBe(0);
  await page.getByTestId("proof-layer").locator("summary").click();
  await expect(page.getByTestId("proof-layer")).toContainText(proof.claims[0].tests[0].title);
  await expect(page.getByTestId("proof-repo")).toHaveAttribute("href", proof.repo);
  await expect(page.getByTestId("proof-terminal")).toHaveAttribute("href", "/terminal?scn=free&seed=187");
});
