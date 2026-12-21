import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

for (const [route, label] of [
  ["accounts", "ledger entries"],
  ["expenses", "transactions"],
]) {
  test(route + " expands and collapses the full demo history", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
    await page.route("**/api/stocks**", (route) =>
      route.fulfill({
        json: { results: { "USDCAD=X": { price: 1.4 }, "USDEGP=X": { price: 50 } } },
      })
    );
    await page.goto("/demo/" + route);
    if (route === "accounts") {
      if (page.viewportSize()!.width < 640) {
        await page.getByRole("list", { name: "Accounts" }).getByRole("button").first().click();
        await page.getByRole("dialog").getByRole("button", { name: "View ledger" }).click();
        await expect(page.getByRole("heading", { name: /^Ledger/ })).toBeInViewport();
      } else await page.getByRole("button", { name: "Ledger", exact: true }).first().click();
    }
    const more = page.getByRole("button", { name: "Show more " + label });
    await expect(more).toContainText("20 of");
    const total = Number((await more.innerText()).split("of ").pop());
    const rows = page.locator(
      route === "accounts" ? "#account-ledger tbody tr" : "table.money-ledger-list tbody tr"
    );
    async function checkExpenseLayout() {
      if (route !== "expenses") return;
      const breakdown = page.locator('[data-tour="category-breakdown"]');
      // WebKit rounds transformed coordinates during the page entrance animation.
      await expect.poll(() => breakdown.evaluate(
        (el) =>
          el.getBoundingClientRect().top - el.previousElementSibling!.getBoundingClientRect().bottom
      )).toBeGreaterThanOrEqual(16);
      const alignment = await rows.evaluateAll((entries) =>
        entries.map((row) => {
          const box = (field: string) =>
            row.querySelector(`[data-field="${field}"]`)!.getBoundingClientRect();
          const actions = box("actions"),
            account = box("account");
          return {
            right: box("amount").right,
            clear: account.right <= actions.left || account.top >= actions.bottom,
          };
        })
      );
      expect(new Set(alignment.map((row) => row.right)).size).toBe(1);
      expect(alignment.every((row) => row.clear)).toBe(true);
    }
    await expect(rows).toHaveCount(20);
    await checkExpenseLayout();
    for (let i = 20; i < total; i += 20) await more.click();
    await expect(rows).toHaveCount(total);
    await checkExpenseLayout();
    await page.getByRole("button", { name: "Show fewer " + label }).click();
    await expect(rows).toHaveCount(20);
  });
}
