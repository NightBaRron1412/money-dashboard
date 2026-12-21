import { test, expect, type Page } from "@playwright/test";
import { openDraft } from "./helpers";

// Demo data only (in-memory, reset on reload): Visa Infinite and World Mastercard are CAD cards;
// Everyday Checking, Emergency Savings (CAD) and EGP Bank (EGP) are accounts.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
});

const draft = (page: Page) => page.getByRole("form", { name: "Draft from Pasted" }).first();

async function paste(page: Page, text: string) {
  await page.getByLabel("Paste a bank alert, SMS or receipt").fill(text);
  await page.getByLabel("Where this came from").selectOption("manual");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(draft(page)).toBeVisible();
  await openDraft(draft(page));
}

async function nav(page: Page, name: string) {
  // In-app navigation keeps the demo data; a reload would reset it. Mobile hides the sidebar.
  const link = page.getByRole("link", { name, exact: true }).filter({ visible: true });
  if (await link.count()) return link.first().click();
  await page.getByRole("button", { name: /menu|more/i }).filter({ visible: true }).first().click();
  await page.getByRole("link", { name, exact: true }).filter({ visible: true }).first().click();
}

test("a named card is chosen, its currency fills the bare $, and nothing is added until you confirm", async ({ page }) => {
  await page.goto("/demo/inbox");
  await paste(page, "Spent $5.50 at Starbucks using Visa Infinite");
  const card = draft(page);
  await expect(card.getByLabel("Paid with")).toHaveValue(/^card:/);
  await expect(card.getByLabel("Paid with").locator("option:checked")).toHaveText("Visa Infinite (card) · CAD");
  await expect(card.getByText("Matched “Visa Infinite” · CAD, from this card")).toBeVisible();
  await expect(card.getByText(/Check .*currency/)).toHaveCount(0); // settled by the named card
  await card.getByLabel("Paid with").scrollIntoViewIfNeeded();
  await card.screenshot({ path: `test-results/payment-named-${test.info().project.name}.png` });

  // Not in the ledger yet.
  await nav(page, "Expenses");
  await page.getByRole("searchbox", { name: "Search expenses" }).fill("Starbucks");
  await expect(page.locator("tbody tr")).toHaveCount(0);

  await nav(page, "Inbox");
  await draft(page).getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("Added to your ledger").filter({ visible: true }).first()).toBeVisible();
  await nav(page, "Expenses");
  await page.getByRole("searchbox", { name: "Search expenses" }).fill("Starbucks");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr").first()).toContainText("5.50");
});

test("a payment method that matches nothing is explained, not guessed", async ({ page }) => {
  await page.goto("/demo/inbox");
  await paste(page, "Spent $9 at Deli using my Amex");
  const card = draft(page);
  await expect(card.getByLabel("Paid with")).toHaveValue("");
  await expect(card.getByText("No account or card matches “Amex”. Choose one.")).toBeVisible();
});

test("an ambiguous one lists the candidates and picks none", async ({ page }) => {
  await page.goto("/demo/inbox");
  await paste(page, "Spent $40 at Shop using my checking account");
  const card = draft(page);
  await expect(card.getByLabel("Paid with")).toHaveValue("");
  await expect(card.getByText(/could be .*Everyday Checking.* or .*Emergency Savings.*Choose one\./)).toBeVisible();
  await card.screenshot({ path: `test-results/payment-ambiguous-${test.info().project.name}.png` });
});

test("an alias saved in card settings picks that card; generic aliases are refused", async ({ page }) => {
  await page.goto("/demo/credit-cards");
  await page.getByRole("button", { name: "More for World Mastercard" }).click();
  await page.getByRole("menuitem", { name: "Edit card" }).click();
  const aliases = page.getByLabel("Other names in captures");
  await aliases.fill("Visa");
  await page.getByRole("button", { name: "Save changes" }).filter({ visible: true }).first().click();
  await expect(page.getByText(/“Visa” is too general/)).toBeVisible();
  await aliases.fill("Costco card");
  await page.getByRole("button", { name: "Save changes" }).filter({ visible: true }).first().click();
  await expect(aliases).toBeHidden();

  await nav(page, "Inbox");
  await paste(page, "Paid $30 at Costco using Costco card");
  const card = draft(page);
  await expect(card.getByLabel("Paid with").locator("option:checked")).toHaveText("World Mastercard (card) · CAD");
  await expect(card.getByText("“Costco card” is your name for it")).toBeVisible();
});

test("choosing by hand can teach the inbox a new name, used for the next capture", async ({ page }) => {
  await page.goto("/demo/inbox");
  await paste(page, "Spent $12 at Bakery using the blue card");
  let card = draft(page);
  await expect(card.getByText("No account or card matches “blue card”. Choose one.")).toBeVisible();
  const remember = card.getByLabel(/Remember “blue card” as Visa Infinite/);
  await expect(remember).toHaveCount(0); // nothing offered before you choose
  await card.getByLabel("Paid with").selectOption({ label: "Visa Infinite (card) · CAD" });
  await expect(remember).not.toBeChecked(); // offered, never assumed
  await remember.check();
  await card.screenshot({ path: `test-results/payment-learn-${test.info().project.name}.png` });
  await card.getByRole("button", { name: "Add expense" }).click();
  await expect(page.getByText("“blue card” now means Visa Infinite").filter({ visible: true }).first()).toBeVisible();

  await paste(page, "Spent $3 at Kiosk using blue card");
  card = draft(page);
  await expect(card.getByLabel("Paid with").locator("option:checked")).toHaveText("Visa Infinite (card) · CAD");
  await expect(card.getByText("“blue card” is your name for it")).toBeVisible();
});
