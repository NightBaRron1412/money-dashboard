# iPhone capture and distribution — 29 November 2026

## What iOS allows (verified sources)

| Capture | Mechanism | Trigger | Data available | Unattended? | You tap | Status |
|---|---|---|---|---|---|---|
| Wallet / Apple Pay tap | Shortcuts **Transaction** automation (called "Wallet" on iOS 26+) | Tapping a chosen Wallet card | Merchant, Amount, Card, Name<sup>3</sup> | Yes, "Run Immediately"<sup>1</sup> | Nothing | **Works with any Wallet card**, so it covers your Canadian and Egyptian cards. Apple Pay is available in both countries<sup>2</sup> |
| Bank SMS | Shortcuts **Message** automation | Sender and/or "Message Contains"<sup>4</sup> | Shortcut Input (the message)<sup>3</sup> | Yes<sup>1</sup> | Nothing | Usable. Alphanumeric senders like "QNB" can't be saved as contacts, so filter on a phrase the bank always uses |
| Bank email alert | Shortcuts **Email** automation | Sender / subject / account<sup>4</sup> | Shortcut Input | Yes<sup>1</sup> | Nothing | Usable where the bank emails alerts |
| Another app's push alert | iOS 27 **Notifications** automation<sup>5</sup> | "When I receive a notification from …" | Not documented by Apple | Not on Apple's run-automatically list<sup>1</sup> | Probably a confirmation | **Unverified.** Test on device; fall back to SMS or email alerts |
| Screenshot | iOS 27 **Screenshot** automation<sup>5</sup>, or a Share Sheet shortcut | Saving a screenshot / sharing it | Image → **Extract Text from Image** (on-device) | Not on the run-automatically list | One tap to share | Works through the Share Sheet today |
| Receipt / email text | Share Sheet shortcut | Share → shortcut | Shared text or PDF text | No | Two taps | Works |
| PWA in Share Sheet | Web Share Target API | — | — | — | — | **Not supported on iOS.** WebKit bug 194593 is still open |
| Money Dashboard's own notifications | Web Push to home-screen PWA (iOS 16.4+) | Server | Only what the app sends | — | — | Already used for reminders. **Cannot read other apps' notifications** |
| Bank transactions via Apple | **FinanceKit** | Background | Accounts, balances, transactions | Yes | Consent once | **Not available to you.** US (Apple Card, Apple Cash, Savings; iOS 17.4+) and UK open banking (iOS 18.4+) only. Requires a managed entitlement, an organization developer account, and **App Store distribution in the Finance category**<sup>6</sup>. No Canadian or Egyptian institutions |

FinanceKit's Wallet *order* and pass APIs (PassKit) create or update passes; they do not read card transactions.

Sources:
1. Apple, Add automations (iOS 27): https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios. Run-without-asking list includes Email, Message and Transaction, but not Notifications or Screenshot.
2. Apple Pay countries: https://support.apple.com/en-us/102775 (lists Egypt and Canada).
3. Field names come from user reports, not Apple docs: https://discussions.apple.com/thread/256252606. Developer forums report blank Merchant or 0.0 Amount on some taps (https://developer.apple.com/forums/thread/797233). The inbox flags these fields for review.
4. Apple, Communication triggers: https://support.apple.com/guide/shortcuts/communication-triggers-apdd711f9dff/8.0/ios/18.0 and Transaction trigger: https://support.apple.com/guide/shortcuts/transaction-trigger-apd65c67538a/8.0/ios/18.0
5. Apple, Shortcuts 27 release notes: https://support.apple.com/en-us/149045 ("Notifications", "Screenshot" automations).
6. Apple, Get started with FinanceKit: https://developer.apple.com/financekit/

Still unverified, and only a real device can confirm:
- Whether an SMS from a short code or alphanumeric sender fires the Message trigger reliably while the phone is locked.
- Whether the Wallet amount is the authorization or the settled amount. Assume authorization; the inbox's pending-to-posted matching handles the difference.
- What QNB, CIB, Thndr and Wealthsimple alerts actually contain.

## What shipped: one inbox, one endpoint

`POST /api/capture` accepts text or fields and creates a **draft** in `money_capture_drafts`. It never creates a ledger entry.

- **Auth:** `Authorization: Bearer $MONEY_CAPTURE_TOKEN` for Shortcuts; the app's session cookie for in-app paste. The token can only create drafts.
- **Body:** JSON `{ text, source, sender, merchant, amount, currency, card, date }` (all optional, but some content is required), or plain text with `?source=sms`.
- **Parsing** (`lib/money/capture.ts`) extracts amount, currency, merchant, date, card last four, kind (expense/income/refund/transfer/card payment) and pending state.
  - Balance amounts ("Available balance EGP …") are ignored.
  - Uncertain fields are flagged: a bare `$`, an ambiguous `03/04` date, several different amounts, or a missing card.
- **Privacy:** only parsed fields and a ≤280-character excerpt are stored, with long card or account numbers masked to the last four digits. The excerpt is erased when you confirm, link or dismiss. The full message is never retained.
- **Duplicates:**
  - The same alert sent twice (Shortcut retries, SMS plus manual paste) is ignored using a content hash.
  - In review, the inbox matches existing records: same currency, within 7 days, same amount (or within 20% with a merchant match for pending → posted).
  - Refunds match the original purchase only while refundable amount remains.
  - Choosing **Link, don't add** resolves the draft against the existing record. It can also update the amount to the posted figure.
- **Your choices are remembered:** the account or card picked for a sender and card hint is reused next time.
- **Same flow everywhere:** the inbox appears in the overview's attention row, in Reconcile (a draft matching the difference is a likely missing entry), and in Subscriptions (match a renewal to an existing charge).

### API contract (`POST /api/capture`)

JSON fields, all optional but something must be sent:

| Field | Meaning |
|---|---|
| `text` | Alert, receipt or typed text |
| `source` | `wallet`, `sms`, `screenshot`, `manual`, `email`, `receipt`, `notification` |
| `amount`, `merchant`, `card`, `currency` | Structured values (Wallet) |
| `sender` | The sender the phone **reported**. Never hard-code it |
| `expected_sender` | Who it should be from; shown as "QNB (unverified)" when `sender` is missing |
| `date` | The transaction's own date, when known |
| `captured_at` | ISO 8601 with offset, when the phone captured it. Gives the local day only if `date` and the text have none |
| `event_id` | Random id made once per event and reused on retries. Identity only: never a time |
| `dry_run` | `true`: check auth and parsing, write nothing |

Body may be sent with or without `Content-Type: application/json` if it starts with `{`.

| `status` | HTTP | Meaning | Retry? |
|---|---|---|---|
| `saved` | 201 | New draft in the inbox (or a dismissed one brought back) | No |
| `duplicate` | 200 | Already in the inbox or already added | No |
| `test` | 200 | `dry_run`, or the text `DEBUG SELF TEST`; nothing written | No |
| `rejected` | 400/413/422 | Empty, unreadable, too long, or a declined/failed payment | No |
| `unauthorized` | 401 | Wrong or missing token | After fixing the token |
| `rate_limited` | 429 | More than 60 new drafts in the past hour | Later |
| `error` | 500 | Database write failed | Yes, same request |

Success is `saved`, `duplicate` or `test`. A non-empty `summary` proves nothing: failures have summaries too.

Rules worth knowing:
- **Duplicates:** with `event_id`, one id is one event. Without it, the same `source` + text is one event; bank SMS text includes the changing available balance, so separate purchases differ. A duplicate is answered before any AI call.
- **Amounts:** `10,45` → 10.45, `1,250` → 1250, `1.250,50` → 1250.50, `1,250.50` → 1250.50. `1.250` is ambiguous (1250 or 1.25), so the draft gets no amount, a flag, and a note showing what was sent.
- **Incomplete drafts:** a Wallet tap with only the card is kept as an incomplete draft. The inbox won't confirm any draft without an amount and a currency.
- **AI:** only for receipts and screenshots (or typed text that looks like a receipt), with long numbers masked. Bank SMS, email, notifications and Wallet taps never go to AI.

### Shortcuts (3 in total)

Cherri can't create personal automations, and Wallet variables (Amount, Merchant, Card or Pass) only exist inside the automation, so the two automations are built by hand. Both call the API directly (no Run Shortcut).

**Money · Apple Pay** (automation, with an on-phone outbox)

**One-time setup:** in the Files app open **iCloud Drive › Shortcuts** and create a folder named exactly `Money Outbox`.
- Save File (with Ask Where to Save off) and Money · Capture's Send pending both resolve paths inside this Shortcuts folder, so they use the same place.
- If iCloud Drive is off, the folder is **On My iPhone › Shortcuts** instead.

Shortcuts → Automation → + → **Wallet** → all payment cards, Categories: Any, Merchants: Any → **Run Immediately**, Notify When Run on (off after testing) → New Blank Automation. Add, in order:

1. **Random Number** 100000000 to 999999999.
2. **Random Number** 100000000 to 999999999.
3. **Text** `ap-[Random Number][Random Number 2]` → rename **EventID**.
4. **Format Date**: Current Date, Date Format **ISO 8601**, Include ISO 8601 Time **on** → rename **CapturedAt**.
5. **Dictionary**, all values Text: `source` = `wallet`, `amount` = Amount, `merchant` = Merchant, `card` = Card or Pass, `captured_at` = CapturedAt, `event_id` = EventID.
6. **Save File**: input Dictionary. Ask Where to Save **off**, Subpath `Money Outbox/[EventID].json`, Overwrite If File Exists **on**. Its output is **Saved File**.
7. **Get Contents of URL**: `https://money.amirshetaia.com/api/capture`, Method POST.
   - Headers: `Authorization` = `Bearer <token>`, `Content-Type` = `application/json`.
   - Request Body **File** = **Saved File**: the exact bytes kept in the outbox are what Money receives.
   - If those bytes weren't valid JSON, Money answers `rejected` ("request body must be JSON") and the file is kept, so it can't be lost.
8. **Get Dictionary Value**: Key `status`, Dictionary **Contents of URL** → rename **Outcome**.
9. **Get Dictionary Value**: Key `summary`, Dictionary **Contents of URL** (not Outcome) → rename **Summary**.
10. **If** — **Any** of: Outcome is `saved` / is `duplicate` / is `test`:
    - **Delete Files**: Saved File (Confirm Before Deleting **off**)
    - **Show Notification**: title `Money`, body Summary
    - **Otherwise**:
      - **If** Outcome is `rejected`:
        - **Show Notification**: title `Money · Rejected`, body `[Summary] Kept in Money Outbox.`
      - **Otherwise**:
        - **Show Notification**: title `Money · Kept on iPhone`, body `Not confirmed: [Summary] Open Money · Capture → Send pending Apple Pay.`
      - **End If**
    - **End If**

The file is deleted only after Money confirms it. A rejected tap stays in the outbox so you can see why; delete it in Files once checked. A manual run of the automation is rejected ("nothing to capture") and leaves one such file.

If Money can't be reached, step 7 stops the automation and the file stays. Resending reuses the event_id, so it is always safe.

**Money · QNB Purchases** and **Money · QNB Transfers** (two automations, identical actions)

| Automation | Trigger |
|---|---|
| Money · QNB Purchases | Message Contains `Successful transaction` |
| Money · QNB Transfers | Message Contains `IPN transfer` |

For each: Automation → + → **Message** → the phrase above (Sender: leave empty unless iOS lets you pick QNB) → **Run Immediately** → New Blank Automation. Add the same actions to both. In the Shortcuts editor you can build one, then duplicate it and change only the trigger.

1. **Format Date**: Current Date, ISO 8601, include time → **CapturedAt**.
2. **Get Contents of URL**: same URL, POST, headers `Authorization` and `Content-Type: application/json`. Request Body **JSON**, all Text:
   - `text` = Shortcut Input. If tapping it offers a **Content/Text** property, choose that.
   - `source` = `sms`
   - `expected_sender` = `QNB`
   - `captured_at` = CapturedAt
   - `sender` = Shortcut Input → **Sender**, only if iOS offers that property. Otherwise leave this field out; never type QNB here.
3. **Get Dictionary Value**: Key `status`, Dictionary **Contents of URL** → rename **Outcome**.
4. **Get Dictionary Value**: Key `summary`, Dictionary **Contents of URL** → rename **Summary**.
5. **If** — **Any** of: Outcome is `saved` / `duplicate` / `test`:
   - **Show Notification**: `Money`, Summary
   - **Otherwise**:
     - **If** Outcome is `rejected`:
       - **Show Notification**: `Money · Rejected`, Summary
     - **Otherwise**:
       - **Show Notification**: `Money · Not sent`, `[Summary] The SMS is still in Messages: share it to Money · Capture.`
     - **End If**
   - **End If**

There's no outbox here: the SMS itself stays in Messages. The shortcuts don't parse anything; the server reads the three QNB formats it knows, all with rules and never AI:

| Format | Example (account and reference changed) | Draft |
|---|---|---|
| Card purchase | `Your Debit Card **1234 had a Successful transaction of EGP 190.00 @SHOP,your available bal.EGP2000.50 …` | Expense at SHOP, card •1234, available balance kept |
| IPN sent | `IPN transfer sent with amount of EGP 1800.00 from 1234 on 20/11 at 02:36 PM. Ref# a1b2c3d4. …` | Transfer **out of** •1234 |
| IPN received | `IPN transfer received with amount of EGP 210.00 on 1234 on 02/11 at 09:39 PM. Ref# 9f8e7d6c. …` | Transfer **into** •1234 |

- **Transfer type:** a transfer alert is drafted as a transfer with its type flagged. You choose in the inbox whether it moved between your own accounts (Transfer) or went to or came from someone else (Expense or Income).
- **Accounts:** for money received, the account remembered for •1234 is the **To** side.
- **Matching:** an incoming transfer is matched against transfers and income, an outgoing one against transfers and expenses.
- **Time:** the date and time are QNB's, read as Cairo time (`occurred_at`), whatever time zone the phone is in.
- **Missing year:** the alert has no year, so it takes the latest such day that isn't after the day the alert arrived in Cairo. 31/12 arriving on 1 January belongs to last year.
- **Duplicates:** the reference (`Ref#`) is the duplicate key, scoped to QNB and the account. A redelivered SMS, or the same SMS shared again through Money · Capture, is a duplicate; two transfers of the same amount stay two drafts. Without a valid reference, the full text is the key; it includes the date and time.
- **What's refused, never drafted:** for SMS, declined or failed alerts, one-time codes, messages mentioning IPN that don't match the transfer wording (promotions), and messages with no amount.
- **Sender:** `sender` is shown as given (only iOS can supply it); without it the draft says "QNB (unverified)".

**Money · Capture** (`shortcuts/money-capture.cherri`)

Share Sheet for text, rich text and images. Run with no input to Type it, Pick a screenshot, or Send pending Apple Pay (resends every file in Money Outbox; confirmed ones are deleted, rejected ones are kept and shown as rejected).
- Each screenshot is read on the phone and becomes its own draft. There's no review prompt: the inbox is the review.
- Type `DEBUG SELF TEST` to check token, network and server; it writes nothing.

To build it:
1. Copy the file outside the repo and replace both `PASTE_CAPTURE_TOKEN_HERE`.
2. Run `cherri money-capture.cherri --skip-sign`.
3. Sign on a Mac: `shortcuts sign -m anyone -i in.shortcut -o out.shortcut`.
4. After import, open **Delete Files** and turn off Confirm Before Deleting.

### Rotating the token (optional; do it whenever you want a new one)

1. Generate one: `openssl rand -base64 32`.
2. In Vercel, set `MONEY_CAPTURE_TOKEN_PREVIOUS` = current token and `MONEY_CAPTURE_TOKEN` = new token, then redeploy. Both now work.
3. Update the header in Money · Apple Pay, both QNB automations and both requests in Money · Capture. Run `DEBUG SELF TEST`.
4. Delete `MONEY_CAPTURE_TOKEN_PREVIOUS` and redeploy. The old token now gets 401.

The token can only create inbox drafts, capped at 60 new ones per hour.

## Decision matrix

Scores run 1–5, higher is better. "Automation" means the share of everyday purchases captured without a tap.

| Path | Automation | Everyday friction | Reliability | Privacy | Build effort | Maintenance | Total |
|---|---|---|---|---|---|---|---|
| **1. PWA + Shortcuts + inbox** (shipped) | 4: Wallet taps and bank SMS/email | 4: review drafts in batches | 3: trigger quirks; dedupe absorbs retries | 5: you choose what's sent; fields only | 5: done | 5: no certificates | **26** |
| **2. Personal native companion** | 4: same triggers; App Intents could replace Shortcut setup; no extra data access | 4 | 4: on-device parsing, offline queue | 5 | 2: SwiftUI app, auth, sync | 2: yearly $99 program and profile renewal; TestFlight builds expire after 90 days; free signing expires after 7 days | **21** |
| **3. Public App Store app** | 5 in US/UK with FinanceKit; 4 elsewhere | 4 | 4 | 3: you hold other people's data | 1 | 1 | **18** |

Building a native app and making it public are separate decisions.

**Recommendation:** use path 1. A native companion unlocks no data source you lack today: FinanceKit doesn't cover your banks, and no API reads other apps' notifications. It would only polish setup and work offline.

What would justify changing direction:
- **Build the personal native companion if** device testing shows SMS or Wallet triggers are unreliable and an App Intent or widget would fix it, or you want an offline queue or a Live Activity for pending charges.
- **Go public only if** other people want it *and* you accept multi-tenant work:
  - The current schema hard-codes one owner UUID and a PIN, so you'd need real accounts, per-user RLS, onboarding, account deletion (App Review guideline 5.1.1(v)), a privacy policy and nutrition label, support, and review of financial features.
  - FinanceKit would only help US and UK users.
