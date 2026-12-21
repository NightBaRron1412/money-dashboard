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
  test(section + " has fully visible, tappable rows on small phones", async ({page}) => {
    await page.goto("/demo/" + section);
    const frames = page.locator(".ledger-frame");
    const rows = frames.locator("button.phone-row-main");
    await expect(rows.first()).toBeVisible();
    for (const frame of await frames.all()) {
      // Sorting a handful of rows is only clutter on a phone.
      if (await frame.locator("tbody tr").count() < 6) await expect(frame.locator("select")).toBeHidden();
      expect(await frame.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
    expect((await rows.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await rows.first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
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

for (const section of ["credit-cards", "income", "subscriptions"]) {
  test(section + " keeps amounts, names and actions separate on compact screens", async ({ page }) => {
    await page.goto("/demo/" + section);
    const rows = page.locator(".money-ledger-list tbody tr");
    await expect(rows.first()).toBeVisible();
    if (section === "credit-cards") {
      const source = page.locator(".card-tools p").first();
      await expect(source).toContainText("Pays from");
      expect(await source.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
    if (section === "subscriptions") {
      await expect(rows.first().getByRole("button", { name: /^Mark .* paid$/ }).filter({ visible: true })).toBeVisible();
    }
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const fits = await rows.evaluateAll(entries => entries.every(row => {
        const cells = Array.from(row.querySelectorAll("td"), cell => cell.getBoundingClientRect()).filter(box => box.width > 0);
        return row.scrollWidth <= row.clientWidth + 1 && cells.every((a, i) => cells.slice(i + 1).every(b =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) <= 1 ||
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) <= 1
        ));
      }));
      expect(fits).toBe(true);
    }
  });
}

test("hidden balances also hide share counts when quotes are missing", async ({ page }) => {
  await page.route("**/api/stocks**", route => route.fulfill({ json: { results: {} } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo/stocks");
  const meta = page.locator(".phone-row").filter({ hasText: / shares/ }).first();
  await expect(meta).toContainText(/\d shares/);
  await page.evaluate(key => localStorage.setItem(key, "0"), "money_show_balances");
  await page.reload();
  await expect(meta).toContainText("•• shares");
  await expect(page.locator(".phone-row").filter({ hasText: /\d shares/ })).toHaveCount(0);
});
