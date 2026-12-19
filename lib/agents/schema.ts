import { z } from "zod";

const id = z.guid(),
  ref = id.nullable(),
  date = z.iso.date(),
  name = z.string().trim().min(1).max(180);
const text = z.string().max(2000).nullable(),
  num = z.number().finite().min(-1e14).max(1e14),
  pos = num.positive(),
  non = num.nonnegative(),
  bool = z.boolean();
const currency = z.enum(["CAD", "USD", "EGP"]),
  freq = z.enum(["weekly", "bi-weekly", "monthly", "yearly"]);
const day = z.int().min(1).max(31),
  list = z.array(name).max(200);
const common = {
  name,
  currency,
  archived: bool.optional(),
  position: z.int().nullable().optional(),
  color: text.optional(),
  aliases: list.optional(),
};
const payment = { date, amount: pos, notes: text.optional() },
  merchant = { merchant: text.optional(), category: text.optional() };
const dated = z.strictObject({ amount: non, date });
const balance = z.strictObject({
  investment_cash_source: z.enum(["holdings", "ledger"]).optional(),
  contributions: dated.extend({ currency }).optional(),
  reserved: dated.optional(),
  broker_value: dated.extend({ currency }).optional(),
  ontario_sale_2026: z
    .strictObject({
      income: non,
      acb: non,
      fees: non,
      losses: non,
      denied: non,
      positions: z.string(),
      employment: z
        .strictObject({
          salary: non,
          bonus: non,
          benefit: non,
          useTaxableIncome: bool,
          purchase: z.strictObject({ date, fmvUSD: pos, fx: pos, shares: pos }).optional(),
        })
        .optional(),
    })
    .optional(),
});
export const models = {
  accounts: z.strictObject({
    ...common,
    type: z.enum(["checking", "investing"]),
    starting_balance: num,
    balance_details: balance.nullable().optional(),
  }),
  transactions: z.strictObject({
    ...payment,
    ...merchant,
    type: z.enum(["income", "expense", "transfer", "correction"]),
    currency,
    account_id: ref.optional(),
    from_account_id: ref.optional(),
    to_account_id: ref.optional(),
    received_amount: pos.nullable().optional(),
    goal_id: ref.optional(),
    is_recurring: bool.optional(),
    recurrence: freq.nullable().optional(),
    exclude_from_monthly: bool.optional(),
    personal_share_percent: num.min(0).max(100).optional(),
    shared_with: text.optional(),
    refund_of_transaction_id: ref.optional(),
  }),
  credit_cards: z.strictObject({
    ...common,
    credit_limit: non,
    linked_account_id: ref.optional(),
    statement_day: day.nullable().optional(),
    due_day: day.nullable().optional(),
  }),
  credit_card_charges: z.strictObject({ ...payment, ...merchant, card_id: id }),
  credit_card_payments: z.strictObject({
    ...payment,
    card_id: id,
    account_id: ref,
    refund_of_transaction_id: ref.optional(),
  }),
  subscriptions: z.strictObject({
    name,
    amount: pos,
    currency,
    frequency: freq,
    next_billing: date,
    is_active: bool.optional(),
    category: text.optional(),
    notes: text.optional(),
    payment_account_id: z.union([ref, z.string().regex(/^cc:[a-f0-9-]{36}$/i)]).optional(),
  }),
  goals: z.strictObject({
    name,
    target_amount: non.nullable().optional(),
    target_date: date.nullable().optional(),
    linked_account_id: ref.optional(),
    completed_at: z.iso.datetime({ offset: true }).nullable().optional(),
  }),
  goal_accounts: z.strictObject({
    goal_id: id,
    account_id: id,
    allocated_amount: non.nullable().optional(),
  }),
  allocation_plans: z.strictObject({
    name,
    is_active: bool,
    allocations: z.record(z.string(), non),
  }),
  holdings: z.strictObject({
    account_id: id,
    symbol: name.toUpperCase(),
    shares: non,
    cost_basis: non,
    cost_currency: currency,
  }),
  dividends: z.strictObject({
    ...payment,
    holding_id: id,
    symbol: name.toUpperCase(),
    currency,
    reinvested: bool.optional(),
  }),
  net_worth_snapshots: z.strictObject({
    date,
    cash_base: num,
    holdings_base: num,
    dividends_base: num,
    total_base: num,
    base_currency: currency,
  }),
  capture_drafts: z.strictObject({
    ...merchant,
    source: z.enum(["sms", "notification", "email", "receipt", "screenshot", "wallet", "manual"]),
    kind: z.enum(["expense", "income", "refund", "transfer", "card_payment"]),
    source_label: text.optional(),
    occurred_on: date,
    amount: non.nullable(),
    currency: currency.nullable(),
    status: z.enum(["pending", "confirmed", "linked", "dismissed"]),
    transaction_id: ref.optional(),
    pending: bool.optional(),
    excerpt: text.optional(),
    card_hint: text.optional(),
    uncertain: list.optional(),
    available_balance: num.nullable().optional(),
    direction: z.enum(["in", "out"]).nullable().optional(),
    reference: text.optional(),
    occurred_at: z.iso.datetime({ offset: true }).nullable().optional(),
    resolved_at: z.iso.datetime({ offset: true }).nullable().optional(),
  }),
  reconciliation_sessions: z.strictObject({
    account_id: id,
    date_from: date.nullable().optional(),
    date_to: date.nullable().optional(),
    expected_balance: num.nullable().optional(),
    computed_balance: num.nullable().optional(),
    delta: num.nullable().optional(),
    status: z.enum(["open", "resolved", "cancelled"]),
  }),
  reconciliation_actions: z.strictObject({
    session_id: id,
    action_type: z.enum(["merge", "delete", "keep_both", "adjust"]),
    payload_json: z.record(z.string(), z.json()),
  }),
  settings: z.strictObject({
    base_currency: currency,
    display_name: name,
    greeting_tone: name,
    expense_categories: list,
    subscription_categories: list,
    rent_amount: non,
    rent_day: day,
    rent_reminder_days: z.int().nonnegative(),
    bill_reminder_days: z.int().nonnegative(),
    monthly_essentials_budget: non,
    paycheck_amount: non,
    paycheck_frequency: z.enum(["weekly", "bi-weekly", "monthly"]),
    auto_apply_allocation: bool,
    dismissed_merchants: list,
  }),
};
export type Resource = keyof typeof models;
export const resource = z.enum(Object.keys(models) as [Resource, ...Resource[]]);
export const ownerColumn = (r: Resource) =>
  r.startsWith("reconciliation_") ? "owner_id" : "user_id";
export function columns(r: Resource) {
  const extra =
    r === "transactions"
      ? ["linked_charge_id", "refunded_amount"]
      : r === "credit_card_charges"
        ? ["linked_transaction_id"]
        : r === "reconciliation_sessions"
          ? ["started_at"]
          : [];
  return ["id", "created_at", ...Object.keys(models[r].shape), ...extra].join(",");
}
export function operations(r: Resource) {
  if (r === "settings") return ["update"];
  return ["accounts", "credit_cards", "goals", "reconciliation_sessions"].includes(r)
    ? ["create", "update"]
    : ["create", "update", "delete"];
}
