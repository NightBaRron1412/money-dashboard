# Connect an agent to Money

Open **Settings → AI agent access** on the signed-in dashboard. Create a separate key for each agent. Start with read-only for analysis. Keys expire after 1, 7, 30 or 90 days. Copy the key once into your client's secret store.

Use the URL shown in Settings, ending in `/api/mcp`. The server uses stateless Streamable HTTP with bearer authentication. Supply the key through the client's bearer token option or send the `Authorization: Bearer <key>` header. Clients limited to OAuth or local stdio need another supported transport or a trusted adapter. Never put the token in the URL, chat, a repository, or a shared config file.

For Codex, store the key in an environment variable called `MONEY_MCP_TOKEN` available to the Codex process. Add the following to your local Codex configuration, substituting your actual deployment URL.

```toml
[mcp_servers.money]
url = "https://YOUR-DASHBOARD/api/mcp"
bearer_token_env_var = "MONEY_MCP_TOKEN"
```

Reconnect the client, then ask it to list available data sets. Try “Compare my last three complete months of spending by category. Separate currencies and explain the biggest changes.”

## Access and tools

Both access levels can read private financial information including notes, tax settings and inbox excerpts. Only connect clients you trust. Access persists after signing out. Revoke the key in Settings to cut off new requests. This cannot remove information a client already saved.

- `describe_records` lists resources and returns the schema and allowed actions for one resource.
- `list_records` reads up to 100 rows per page. Use nextOffset until null. Filters use exact field matches and inclusive calendar dates.
- `account_ledger` includes transfers, payments and prior balances. Investment ledger cash does not include the market value of shares.
- `cash_flow` summarizes transactions by month, category or merchant, grouping currencies separately and applying the dashboard’s personal shares, exclusions and refund rules.
- `card_summary` shows balances and estimated statement amounts using the recorded billing cycle. A card purchase and its linked transaction describe the same spend.

Read/write adds `preview_change` and `apply_change`. Preview one change at a time. Read the preview and confirm it with the user before applying. **A write-enabled client can perform both steps itself.** Use client-side tool approval to enforce human review. Preview IDs are bound to one key and expire in ten minutes. Retry the same ID if a response is lost. Each new create preview is a separate potential record. The last ten committed changes appear in Settings. Refresh Money to see external changes.

Use `credit_card_charges` to edit purchase amounts. Linked expenses sync in the same database transaction. Edit personal shares and recurring flags on the associated transaction. Updates replace nested fields as a whole. Review the current value before updating balance details. Activating an allocation plan deactivates other plans. Archive accounts and cards, complete goals and close reconciliation sessions instead of deleting those records. Settings are update-only. Authentication, PINs, agent keys, push credentials and administrative tables are excluded. No tool initiates bank or brokerage operations.

## Deployment

Apply `supabase/migrations/20261219000000_agent_access.sql` after the existing Money schema and gateway migrations. The API uses the existing server credentials, owner scope and row security policies. No agent secret belongs in client-side environment variables. The demo has no key management.
