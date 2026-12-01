import { expect, test, type Page } from "@playwright/test";

// D-098: a mission end to end. Brief → the worker holds the market one tick before the headline (the
// dialog's headline comes from the mission's schedule; the feed never states fair value) → trade →
// debrief with a score and the fair-value reveal.

const errorsOn = (page: Page) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
};

test("fraud: held before the headline, value it, trade it, get scored", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = errorsOn(page);
  await page.goto("/mission/fraud");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accounting fraud");
  await page.getByTestId("mission-open").click();
  await page.getByRole("button", { name: "8×" }).click();

  // Held one tick before FRAUD: the dialog shows the headline from the schedule, with the evidence.
  const dialog = page.getByTestId("estimate-dialog");
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(dialog).toHaveAttribute("data-code", "FRAUD");
  await expect(page.getByTestId("estimate-headline")).toHaveText("FRAUD CEO arrested for accounting fraud");
  await expect(dialog).toContainText("$7.52");
  // The headline has not landed: no marker on the chart, nothing in the feed, and nothing trades.
  await expect(page.getByTestId("mission-chart").locator("text", { hasText: /^FRAUD$/ })).toHaveCount(0);
  await expect(page.getByTestId("mission-feed")).not.toContainText("FRAUD");
  const clock = await page.getByTestId("mission-clock").textContent();
  const volume = await page.locator("dl").first().textContent();
  await page.waitForTimeout(1_500);
  expect(await page.getByTestId("mission-clock").textContent()).toBe(clock);
  expect(await page.locator("dl").first().textContent()).toBe(volume);
  await expect(page.getByTestId("mission-send")).toBeDisabled();

  await page.getByTestId("estimate-input").fill("-6");
  await page.getByTestId("estimate-submit").click();
  await expect(dialog).toBeHidden();
  // Released: the headline lands and the feed reads it as the news itself, never with fair value.
  await expect(page.getByTestId("mission-feed")).toContainText("FRAUD · CEO arrested for accounting fraud", { timeout: 10_000 });
  await expect(page.getByTestId("mission-chart").locator("text", { hasText: "your value" })).toHaveCount(1);

  await page.getByRole("button", { name: "1K" }).click();
  await page.getByTestId("mission-send").click();
  await expect(page.getByTestId("mission-message")).toContainText(/Buy 1,000 filled/, { timeout: 10_000 });
  await expect(page.getByTestId("mission-position")).toHaveText("1,000");
  await expect(page.getByTestId("mission-feed")).not.toContainText(/fair value/i);

  await page.getByTestId("mission-finish").click();
  await expect(page.getByTestId("grade")).toHaveText(/^[A-F]$/);
  await expect(page.locator("[data-part=valuation]")).toContainText("40");
  await expect(page.locator("[data-part=valuation]")).toContainText("FRAUD: you said −6.0%, actual −6.0%");
  await expect(page.getByText("The reveal: price against fair value")).toBeVisible();
  await expect(page.getByTestId("chart-fair")).toHaveCount(1);
  await expect(page.getByTestId("debrief")).toContainText(/Fair value moved −6\.0%/);
  expect(errors).toEqual([]);
});

test("the execution mission has no headlines to value: buy, then the debrief scores completion and cost", async ({ page }) => {
  const errors = errorsOn(page);
  await page.goto("/mission/quiet-buy");
  await page.getByTestId("mission-open").click();
  await expect(page.getByTestId("mission-price")).toBeVisible();
  await page.getByTestId("mission-qty").fill("5000");
  await page.getByTestId("mission-send").click();
  await expect(page.getByTestId("mission-bought")).toHaveText("5,000 / 50,000", { timeout: 10_000 });
  await expect(page.getByTestId("estimate-dialog")).toHaveCount(0);
  await page.getByTestId("mission-finish").click();
  await expect(page.locator("[data-part=completion]")).toContainText("You bought 5,000 of 50,000 shares.");
  await expect(page.locator("[data-part=cost]")).toContainText("bps versus the mid");
  await expect(page.getByTestId("chart-fair")).toHaveCount(0); // no news, no fair-value line
  expect(errors).toEqual([]);
});

test("the landing links each mission (temporary, until D-100), and an unknown mission is a 404", async ({ page }) => {
  await page.goto("/");
  const links = page.getByTestId("missions-preview").getByRole("link");
  await expect(links).toHaveCount(5);
  await expect(links.first()).toHaveAttribute("href", "/mission/fed-surprise");
  await links.first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fed surprise");
  const res = await page.goto("/mission/not-a-mission");
  expect(res?.status()).toBe(404);
});
