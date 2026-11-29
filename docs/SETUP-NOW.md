# Setup checklist (29 Nov 2026)

1. **Token to iPhone:** Vercel → money-dashboard → Settings → Environment Variables → `MONEY_CAPTURE_TOKEN` → reveal and copy. A local copy is in `~/.config/money-dashboard/capture-token`.
2. **Wallet tap:**
   - Shortcuts → Automation → + → Wallet/Transaction → your cards → Run Immediately.
   - Add Get Contents of URL: POST `https://money.amirshetaia.com/api/capture`, header `Authorization: Bearer <token>`, JSON `source=wallet, merchant=Merchant, amount=Amount, card=Card`.
3. **Bank SMS:** Automation → Message → Message Contains "<bank phrase>" → Run Immediately. Same request with JSON `source=sms, sender=QNB, text=Shortcut Input`.
4. **Share Sheet ("Send to Money"):**
   - Accept Images, Text and PDFs.
   - If the input is an image, Extract Text from Image; otherwise use the input. Store the result as `T`.
   - POST JSON `source=screenshot, text=T`.
5. **Test:** make a small purchase and check that it appears in Inbox. If not, make sure the automation is set to Run Immediately.
6. **Balances** (Accounts → Update balances):
   - TFSA: holdings source, contributions 21000, CASH/CASHCAD holdings.
   - ESPP: holdings source with zero cash.
   - Thndr: ledger source, plus open-order cash and the broker app value.
   - QNB: today's available balance whenever it differs from posted.
7. **Monthly:** Reconcile each bank against its statement.
