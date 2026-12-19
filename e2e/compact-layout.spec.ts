import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({page}) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
  await page.setViewportSize({ width: 320, height: 720 });
});

test("compact settings reveal the selected section and keep the title visible", async ({page}) => {
  await page.goto("/demo/settings");
  await page.getByLabel("Jump to a settings section").selectOption("settings-rent");
  await expect(page.locator("#settings-rent")).toHaveAttribute("open", "");
  await expect(page.locator("#settings-rent summary")).toBeInViewport();
  await expect(page).toHaveURL(/#settings-rent$/);
});

for (const section of ["accounts", "stocks"]) {
  test(section + " has sortable, fully visible rows on small phones", async ({page}) => {
    await page.goto("/demo/" + section);
    const frames = page.locator(".ledger-frame");
    await expect(frames.first().locator("select")).toBeVisible();
    for (const frame of await frames.all()) {
      await frame.locator("select").selectOption({index: 1});
      await frame.locator(".ledger-order button").click();
      await expect(frame.locator('[data-label="Actions"] button').first()).toBeVisible();
      expect(await frame.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
  });
}

test("a slow quote does not block brokerage cash and contributions", async ({page}) => {
  await page.route("**/api/stocks?**", route => {
    if (route.request().url().includes("USDCAD")) return route.fulfill({ json: { results: {} } });
    // Keep the quote request pending until page teardown.
    return undefined;
  });
  await page.goto("/demo/stocks", { waitUntil: "domcontentloaded" });
  const tfsa = page.getByRole("article", { name: "TFSA (sample) summary" });
  await expect(tfsa).toContainText("Contributions");
  await expect(tfsa).toContainText("CA$12.40 + US$3.15");
});

test("monthly report rows fit a phone without horizontal scrolling", async ({page}) => {
  await page.goto("/demo/reports");
  const frame = page.locator(".period-breakdown");
  await expect(frame.locator("tbody tr").first()).toBeVisible();
  expect(await frame.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(await frame.evaluate(el => el.clientWidth));
});
