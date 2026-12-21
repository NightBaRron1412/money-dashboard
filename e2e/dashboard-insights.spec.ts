import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("dashboard shows full insights and preserves them through a failed refresh", async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
  await page.route("**/api/ai/insights", (route) => route.fulfill({ status: 503 }));
  await page.goto("/demo", { waitUntil: "domcontentloaded" });

  const summary = page.locator('[data-tour="greeting"] p');
  await expect(summary).toHaveText(/\S/);
  await expect(summary).not.toContainText("Thinking");

  // Phones fold the section away until you ask for it.
  if (isMobile) await page.getByRole("button", { name: "Insights" }).click();
  const card = page.locator('[data-tour="ai-insights"]');
  const text = card.locator("p").filter({ hasText: "Your savings rate" });
  await expect(text).toBeVisible();
  expect(await text.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  await card.getByRole("button", { name: "Refresh" }).click();
  await expect(card.getByRole("status")).toContainText("previous insights");
  await expect(text).toBeVisible();

  await page.route("**/api/ai/insights", (route) => route.fulfill({ status: 200, json: { insights: "Updated insights." } }));
  await card.getByRole("button", { name: "Retry" }).click();
  await expect(card).toContainText("Updated insights.");
  await expect(card.getByRole("status")).toHaveCount(0);
});
