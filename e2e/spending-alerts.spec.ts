import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("spending alerts hide purchase details and open the correct category", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-20T16:00:00Z"));
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
  await page.route("**/api/stocks**", route => route.fulfill({
    json: { results: { "USDCAD=X": { price: 1.4 }, "USDEGP=X": { price: 50 } } },
  }));
  await page.goto("/demo", { waitUntil: "domcontentloaded" });
  const watch = page.getByRole("region", { name: "Unusual spending" });
  await expect(watch).toContainText("Largest: Canadian Tire");
  await expect(watch).toContainText("Canadian Tire");
  await page.getByRole("button", { name: "Hide balances" }).first().click();
  await expect(watch).not.toContainText("Canadian Tire");
  await expect(watch).not.toContainText("CA$");
  await page.getByRole("button", { name: "Show balances" }).first().click();
  await expect(watch).toContainText("Canadian Tire");
  await watch.getByRole("link", { name: /Review Other/ }).click();
  await expect(page.locator('[aria-label="Filter by category"]')).toHaveValue("Other");
  await expect(page.locator('[aria-label="Filter by month"]')).toHaveValue("2026-12");
});
