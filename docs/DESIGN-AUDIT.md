# Product audit — 29 November 2026

Covers every route in the demo workspace (the same components the signed-in app renders) at 1440 px and 390 px, light and dark. No signed-in session was available locally, so live data was never read or changed. The September audit is kept below.

## Biggest problems found

| # | Problem | Where | Fix |
|---|---|---|---|
| 1 | Net worth left out ledger-tracked broker cash (EGP wallet), while CASH/CASHCAD positions were counted through holdings. Five places computed it separately | Overview, daily snapshot, 3 AI routes | One `computeInvestmentsBase` (`lib/money/net-worth.ts`): securities plus each broker's uninvested cash, exactly once. Contributions are never counted |
| 2 | Gains would include uninvested cash once it was counted | Overview | Gain = securities − securities cost |
| 3 | Net worth and Investments silently valued unpriced holdings at zero | Overview | "≈", "Awaiting prices", and a named missing-price link |
| 4 | "Available cash" showed posted balances even when the bank's available figure was known | Overview | "Available to spend" uses today's available balance where recorded, with posted shown beneath |
| 5 | USD shown as bare `$` next to `CA$` | Everywhere | All amounts are labelled `CA$`, `US$` or `EGP` (`lib/money/format.ts`) |
| 6 | Brokerage tables converted USD accounts into the display currency; no quote timestamps; stale prices invisible | Investments | Brokerage cards in native currency, showing market value, cash, open-order cash, contributions, broker-app value and difference, quote source, last trade time and a stale flag |
| 7 | Balance details (available, contributions, cash source) could only be set in the database | Accounts | "Update balances" dialog; never touches the ledger |
| 8 | Reconcile depended on server routes (broken in demo) and reported a difference without explaining it | Reconcile | Client walkthrough: statement → dashboard balance on that date → difference → likely causes (pending, missing, sign error, matching inbox draft), duplicates, then an adjustment with a required reason |
| 9 | Marking a subscription paid always created a new transaction | Subscriptions | "Already charged?" match advances the renewal without a duplicate |
| 10 | No way to capture alerts, receipts or Wallet taps | — | Transaction inbox + `/api/capture` (see `IPHONE-CAPTURE.md`) |
| 11 | Page title "Stocks & Holdings" vs nav "Investments" | Investments | Renamed |
| 12 | Hydration mismatch from reading `window` during render | Inbox | Fixed |

| 13 | Logging needed navigating to a page first | Everywhere | Global **Add** (toolbar button, **N** key, command palette) → Expense, Income, Transfer, Paste an alert; opens the form directly |
| 14 | Card summary showed counts ("Cards 2", "Charges 6") | Credit cards | Owed on cards, Paid this month (from bank), Available credit |
| 15 | Base-currency totals formatted as USD (subscriptions by category, goal pacing, plan total) | Subscriptions, Goals, Settings | Fixed; `formatMoney` now requires a currency so this can't recur |
| 16 | Month figures on Overview were dead ends | Overview | Income, spending and savings link to their records |
| 17 | Toasts covered the toolbar on phones | Global | Bottom-centred above the tab bar |
| 18 | No way to tell whether Shortcuts can authenticate | Inbox | Shows whether the server's capture token is set |

| 19 | Income totals counted refunds as earnings; stats were counts and all-time averages | Income | Earned this month, 3-month monthly average and year to date, all excluding refunds and excluded deposits |
| 20 | Yearly report showed future and pre-history months as 0% savings | Reports | Shows only months with data up to today; a month without income has no rate (a gap, not 0%) |
| 21 | Each view kept its own month; report numbers were dead ends | Reports, Expenses, Credit cards | One shared month per session; Reports categories open the matching expenses |
| 22 | "AI Finance Chat" vs "AI Assistant"; AI answers used a bare `$` | Chat | One name; prompts require currency labels |
| 23 | Expense and card filter selects had no accessible names | Expenses, Credit cards | Labelled |

| 24 | Every save blanked the page to a spinner, then jumped back to the top | All data screens | The spinner only appears on first load; later refreshes keep content on screen |
| 25 | No statement cycle for credit cards | Credit cards | Statement and due days per card; each card shows what's due and by when, the last statement, this cycle's charges; Pay offers the statement amount |
| 26 | Expense form opened on the date and forgot choices | Expenses | Amount first with a decimal keypad; remembers the last account/card and category |
| 27 | Account balances buried below insights and budget | Overview | Directly under the hero; phone hides the duplicate holdings list and clamps the AI text |
| 28 | Stat cards were a generic icon-in-circle template; numbers broke mid-amount on phones | All pages | Number-first card with a quiet label glyph; amounts scale to fit and never break |
| 29 | "$" favicon off-centre (font-dependent); generic logo | Global | Geometric "m." mark for all icons, sidebar and phone toolbar |
| 30 | Bank alerts: "@MERCHANT" with no space missed; Paid-with not guessed; available balance ignored | Inbox | Parsed; Paid-with guessed (remembered → card digits → only account in that currency); same-day available balance saved to the account |

| 31 | Phone Overview ran about 11 screens | Overview | Goals, Portfolio and the 90-day forecast collapse to one-line summaries on phones (expand on tap); about a third shorter |
| 32 | Phone ledger rows took 4 lines each | Expenses, Income, Accounts, Cards | Two lines: merchant + amount, then date · category · account with actions; lists about 25% shorter |
| 33 | Logo blank on phones (duplicate SVG gradient ids with the hidden sidebar copy) | Toolbar | Unique ids per instance |

| 34 | Unslop pass ([unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, CC BY 4.0): uppercase tracked labels, coloured button glow, hover lifts and `transition-all`, gradient washes, greeting headline, bold headings, 28px card radii, icons in stat cards, Title Case labels, trailing periods, emoji and "!" | All screens | Sentence case, neutral shadows, colour-only hover, one easing, neutral hero with the date as title, 20/16/12px radii, number-only stat cards |
| 35 | Spinner instead of page structure; totals changed a moment after appearing (stale cached FX replaced by live rates; Goals rendered at 1:1; net worth before quotes) | All data screens | Page-shaped skeletons; fresh FX used as-is, otherwise wait for live rates; price-based figures hold a skeleton until quotes arrive |

## Navigation

Inbox joins Overview at the top of the sidebar and takes a phone tab. Investments moves to More on phone. Inbox is also reachable from the command palette, the overview attention row, Reconcile and Subscriptions.

## Route checklist

| Route | Desktop | Phone | Dark | Notes |
|---|---|---|---|---|
| Overview | ✓ | ✓ | ✓ | Three answers up top: available to spend, net worth/investments, needs attention |
| Inbox (new) | ✓ | ✓ | ✓ | Empty, loading, error and populated states |
| Income | ✓ | ✓ | ✓ | Unchanged |
| Expenses | ✓ | ✓ | ✓ | Unchanged |
| Accounts | ✓ | ✓ | ✓ | Balances dialog |
| Credit cards | ✓ | ✓ | ✓ | Unchanged |
| Subscriptions | ✓ | ✓ | ✓ | Renewal matching |
| Investments | ✓ | ✓ | ✓ | Brokerage cards |
| Goals | ✓ | ✓ | ✓ | Unchanged |
| Reports | ✓ | ✓ | ✓ | Unchanged |
| Reconcile | ✓ | ✓ | ✓ | Rebuilt |
| AI chat | ✓ | ✓ | ✓ | Unchanged |
| Settings | ✓ | ✓ | ✓ | Unchanged |

No horizontal overflow or page errors in any of the 52 route × width × theme captures.

## Known limits

- iOS WebKit could not run locally. Mobile flows were tested in mobile Chromium, and the live demo was tested on desktop and mobile Chromium. A pass on a real iPhone is still needed.

---

# Design audit — 13 September 2026

Reviewed all twelve signed-in/demo sections at desktop and phone widths, plus navigation, search, privacy, add/edit dialogs, and the main financial workflows. Browser checks use isolated demo data; no personal financial records were changed.

| Area | Problem | Resolution |
|---|---|---|
| Income, expenses | Mobile tables hid merchant, account, and edit actions; expense summaries consumed too much space | Responsive transaction lists, visible actions, mobile sorting, two useful expense totals, optional category detail |
| Credit cards, subscriptions | Phone users had to scroll sideways to reach key details and actions | Responsive charge, payment, and subscription lists |
| Accounts | Transfer editing remained cramped; received amount was inaccessible for currency conversions; invalid choices failed silently | Dedicated transfer dialog with received amount, validation feedback, and save/cancel |
| Credit-card payments | Another multi-field editor embedded in table cells | Dedicated payment dialog |
| Stocks | Pencil exposed a limited holding editor; dividends edited in table cells | Full existing holding form and a dedicated dividend editor with notes |
| Market prices | Missing prices could appear as zero values and severe losses | Unavailable/loading labels for portfolio totals and unpriced holdings; omit unpriced performance bars |
| Voice entry | Floating microphone covered cards, tables, and actions | Voice control moved into the shared toolbar |
| Chat | Composer fell below the viewport/navigation; new messages could scroll the whole page | Viewport-sized panel with an independently scrolling message region |
| Shared controls | Small custom switches distorted under mobile sizing rules | Consistent native checkbox controls with touch space |
| Accessibility | Icon-only buttons had no accessible names; many visible labels were disconnected | Named actions and 73 explicit form-label associations |
| Settings | Save was available only at the top of a long page | Additional save action at the end of settings |
| Overview, goals, reports, reconciliation | Reviewed hierarchy, numbers, navigation, overflow, and common actions | Retained working layouts; applied shared toolbar/control improvements |

## Verification

Build and lint passed; 75 unit tests and 39 applicable browser tests passed (three device-inapplicable cases skipped); 13 add/edit dialogs checked without horizontal overflow; visible transfer validation confirmed; 36 dark layout checks across 1440, 390, and 320 pixels passed; route captures on desktop/mobile; dark and narrow layouts; targeted add/edit flows; saving and cancelling edits; mobile sorting and visible controls. Production must identify the pushed GitHub commit before completion.

## Boundaries

This is a design and interaction audit, not a claim that every possible data combination or external market-data response has been tested. Detailed report/holding tables remain horizontally scrollable where comparison across many columns is useful. Income allocation transfers remain independent records. No financial history was rewritten.
