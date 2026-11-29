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

### Shortcut recipes

Set the token in Vercel first (`MONEY_CAPTURE_TOKEN`, 24+ random characters), then build these in the Shortcuts app:

1. **Wallet tap:** Automation → Transaction/Wallet → choose cards → Run Immediately.
   - Action: Get Contents of URL, `https://<your domain>/api/capture`, Method POST, Header `Authorization: Bearer <token>`, JSON body `source: wallet`, `merchant: Merchant`, `amount: Amount`, `card: Card`.
2. **Bank SMS:** Automation → Message → Message Contains, e.g. "was charged" or "تم خصم" → Run Immediately.
   - Same request with `source: sms`, `sender: <bank name>`, `text: Shortcut Input`.
3. **Share receipt or screenshot:** a new shortcut, Show in Share Sheet, accepting Images, Text and PDFs.
   - If the input is an image, add Extract Text from Image.
   - Send `source: screenshot` (or `receipt`) with `text`.
   - Add Show Notification with the response's `summary` so you see what was captured.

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
