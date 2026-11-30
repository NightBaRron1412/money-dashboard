import { test, expect, type Page } from "@playwright/test";

// Demo data only: sanitized sample alerts and accounts, reset on every page load.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
});

const draft = (page: Page, source: string, nth = 0) => page.getByRole("form", { name: `Draft from ${source}` }).nth(nth);

test("a bank SMS becomes an expense in a few taps", async ({ page }) => {
  await page.goto("/demo/inbox");
  const card = draft(page, "SMS");
  await expect(card.getByText("CARREFOUR MAADI", { exact: false }).filter({ visible: true }).first()).toBeVisible();
  // The only EGP bank account is pre-selected from the alert's currency.
  await expect(card.getByLabel("Paid with")).toHaveValue("acct:demo-acct-egp-bank");
  await card.getByRole("button", { name: "Add expense" }).click();
  await expect(page.getByText("Added to your ledger").filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole("form", { name: "Draft from SMS" })).toHaveCount(1);

  // The alert's available balance is now the account's dated available balance.
  await page.getByRole("link", { name: "Accounts" }).filter({ visible: true }).first().click();
  await expect(page.getByText("EGP 38,749.50").filter({ visible: true }).first()).toBeVisible();
});

test("a posted screenshot links to its pending entry and corrects the amount without a duplicate", async ({ page }) => {
  await page.goto("/demo/inbox");
  const card = draft(page, "Screenshot");
  await expect(card.getByText("Check currency, card", { exact: false })).toBeVisible();
  // Category comes from the last time you paid this merchant; notes and options are available.
  await expect(card.getByLabel("Category")).toHaveValue("Food");
  await expect(card.getByText("Same as last time at Corner Cafe")).toBeVisible();
  await expect(card.getByLabel("Notes")).toBeVisible();
  await expect(card.getByRole("switch", { name: "Exclude from monthly totals" })).toBeVisible();
  await card.getByLabel("Currency").selectOption("CAD");
  await card.getByRole("radio", { name: /Corner Cafe/ }).check();
  await expect(card.getByLabel(/Update the recorded amount/)).toBeChecked();
  await card.getByRole("button", { name: "Link, don't add" }).click();
  await expect(page.getByText("Linked and amount updated").filter({ visible: true }).first()).toBeVisible();

  // Navigate in-app: a reload would reset the in-memory demo data.
  await page.getByRole("link", { name: "Expenses" }).first().click();
  await page.getByRole("searchbox", { name: "Search expenses" }).fill("Corner Cafe");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr").first()).toContainText("57.50");
});

test("a transfer alert matches the transfer already recorded at the broker", async ({ page }) => {
  await page.goto("/demo/inbox");
  const card = draft(page, "SMS", 1);
  await card.getByRole("radio", { name: /To EGP Brokerage/ }).check();
  await card.getByRole("button", { name: "Link, don't add" }).click();
  await expect(page.getByText("Linked to existing record").filter({ visible: true }).first()).toBeVisible();
});

test("a refund alert is linked to the original purchase", async ({ page }) => {
  await page.goto("/demo/inbox");
  const card = draft(page, "Notification");
  await card.getByLabel("Refunded to").selectOption({ label: "Everyday Checking · CAD" });
  await card.getByRole("radio", { name: /Metro/ }).first().check();
  await card.getByRole("button", { name: "Record refund" }).click();
  await expect(page.getByText("Added to your ledger").filter({ visible: true }).first()).toBeVisible();
});

test("pasted text with a bare dollar sign asks for the currency", async ({ page }) => {
  await page.goto("/demo/inbox");
  await page.getByLabel("Paste a bank alert, SMS or receipt").fill("Purchase $12.34 at Sample Bakery");
  await page.getByRole("button", { name: "Create draft" }).click();
  const card = draft(page, "SMS");
  await expect(card.getByText(/Check .*currency/)).toBeVisible();
  await card.getByLabel("Paid with").selectOption({ label: "Visa Infinite (card) · CAD" });
  await card.getByRole("button", { name: "Add expense" }).click();
  await expect(page.getByText("Added to your ledger").filter({ visible: true }).first()).toBeVisible();
});

test("reconcile walks from statement balance to the pending transfer and an explained adjustment", async ({ page }) => {
  await page.goto("/demo/reconcile");
  await page.getByLabel("Account").selectOption({ label: "EGP Bank (sample) · EGP" });
  // The bank has not posted today's 5,000 transfer yet.
  await page.getByLabel(/Statement balance/).fill("50000");
  await expect(page.getByRole("region", { name: "Difference" })).toContainText("5,000.00");
  await expect(page.getByText(/not on the statement yet/)).toBeVisible();
  await page.getByLabel("Reason").selectOption("Other");
  await expect(page.getByRole("button", { name: "Record adjustment" })).toBeEnabled();
  await page.getByLabel(/Statement balance/).fill("45000");
  await expect(page.getByText("Balanced. Nothing to change.")).toBeVisible();
});

test("investments show contributions apart from cash and flag broker cash for open orders", async ({ page }) => {
  await page.goto("/demo/stocks");
  const tfsa = page.getByRole("article", { name: "TFSA (sample) summary" });
  await expect(tfsa).toContainText("Contributions");
  await expect(tfsa).toContainText("not cash");
  await expect(tfsa).toContainText("CA$12.40 + US$3.15");
  const espp = page.getByRole("article", { name: "ESPP (sample) summary" });
  await expect(espp).toContainText("US$0.00");
  const egp = page.getByRole("article", { name: "EGP Brokerage (sample) summary" });
  await expect(egp).toContainText("Held for open orders");
  await expect(egp).toContainText("EGP 7,000.00");
});

test("balances dialog records an available balance without touching the ledger", async ({ page }) => {
  await page.goto("/demo/accounts");
  await page.getByRole("button", { name: "Update balances for Everyday Checking" }).click();
  const dialog = page.getByRole("dialog", { name: /Update balances/ });
  await dialog.getByLabel(/Available balance today/).fill("100.00");
  await dialog.getByRole("button", { name: "Save balances" }).click();
  await expect(page.getByText("Balances updated").filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText("Available balance").filter({ visible: true }).first()).toBeVisible();
});

test("Add opens from anywhere with N and lands in the right form", async ({ page }) => {
  await page.goto("/demo/goals");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("n");
  const sheet = page.getByRole("dialog", { name: "Add" });
  await sheet.getByRole("button", { name: /Expense/ }).click();
  await expect(page).toHaveURL(/\/demo\/expenses$/);
  await expect(page.getByRole("dialog", { name: "Add expense" })).toBeVisible();
  await page.keyboard.press("Escape");
  // Already on the page: opens without navigating.
  await page.getByRole("button", { name: "Add a transaction" }).click();
  await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: /Transfer/ }).click();
  await expect(page).toHaveURL(/\/demo\/accounts$/);
  await expect(page.getByRole("dialog", { name: "Transfer between accounts" })).toBeVisible();
});

test("a month chosen in Expenses carries to Reports, and a category leads back to its expenses", async ({ page, isMobile }) => {
  await page.goto("/demo/expenses");
  const month = page.getByLabel("Filter by month");
  const value = await month.locator("option").nth(1).getAttribute("value");
  await month.selectOption(value!);
  if (isMobile) await page.getByRole("button", { name: "More navigation" }).click();
  await page.getByRole("link", { name: "Reports" }).filter({ visible: true }).first().click();
  await expect(page.getByRole("button", { name: "Monthly" })).toBeVisible();
  await page.getByRole("link", { name: /^See .* expenses for/ }).first().click();
  await expect(page).toHaveURL(/\/demo\/expenses\?/);
  await expect(page.getByLabel("Filter by month")).toHaveValue(value!);
  await expect(page.getByLabel("Filter by category")).not.toHaveValue("");
});

test("a card with a statement cycle shows what's due and offers to pay the statement", async ({ page }) => {
  await page.goto("/demo/credit-cards");
  await expect(page.getByText(/^Due |^Statement paid$/).first()).toBeVisible();
  await expect(page.getByText(/^Statement [A-Z][a-z]{2} \d+/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Add statement and due dates" }).first()).toBeVisible();
});

test("an Apple Pay tap and the bank SMS for the same purchase end up as one transaction", async ({ page }) => {
  await page.goto("/demo/inbox");
  const paste = page.getByLabel("Paste a bank alert, SMS or receipt");
  await paste.fill("Apple Pay purchase EGP 40.00 at Sample Kiosk, card Debit");
  await page.getByRole("button", { name: "Create draft" }).click();
  const wallet = page.getByRole("form").filter({ hasText: "Sample Kiosk" }).first();
  await expect(wallet.getByLabel("Paid with")).toHaveValue("acct:demo-acct-egp-bank");
  await wallet.getByRole("button", { name: "Add expense" }).click();
  await expect(page.getByText("Added to your ledger").filter({ visible: true }).first()).toBeVisible();

  await paste.fill("Your Debit Card **1234 had a Successful transaction of EGP 40.00 @SAMPLE KIOSK,your available bal.EGP500.00");
  await page.getByRole("button", { name: "Create draft" }).click();
  const sms = page.getByRole("form").filter({ hasText: "SAMPLE KIOSK" }).first();
  // The exact same-day match is pre-selected, so the default action links.
  await expect(sms.getByRole("button", { name: "Link, don't add" })).toBeVisible();
  await sms.getByRole("button", { name: "Link, don't add" }).click();
  await expect(page.getByText("Linked to existing record").filter({ visible: true }).first()).toBeVisible();
});

test("expenses filtered by a card can still be narrowed to a month", async ({ page }) => {
  await page.goto("/demo/expenses");
  const account = page.getByLabel("Filter by account or card");
  const card = await account.locator("option", { hasText: "Visa Infinite" }).getAttribute("value");
  await account.selectOption(card!);
  const month = page.getByLabel("Filter by month");
  expect(await month.locator("option").count()).toBeGreaterThan(1);
  await month.selectOption({ index: 1 });
  await expect(page.locator("tbody tr").first()).toBeVisible();
});
