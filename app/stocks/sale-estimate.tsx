"use client";

import { useState } from "react";
import { Calculator } from "lucide-react";
import type { Account, Holding } from "@/lib/money/database.types";
import { estimateOntarioSale, type OntarioSale } from "@/lib/money/ontario-sale";
import { updateAccount } from "@/lib/money/queries";
import { Button } from "../components/ds";
import { formatMoney, Modal } from "../components/money-ui";

const cad = (amount: number) => formatMoney(amount, "CAD");
const readAmount = (text: string) => {
  const s = text.trim();
  return /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(s) ? Number(s.replaceAll(",", "")) : NaN;
};

type Props = {
  account: Account;
  securities: Holding[];
  proceeds: number | null;
  availableCash: number | null;
  onSaved: () => Promise<void>;
};

export function SaleEstimate(props: Props) {
  const [open, setOpen] = useState(false);
  const { account, securities, proceeds, availableCash } = props;
  const saved = account.balance_details?.ontario_sale_2026;
  // A saved aggregate cost is valid only while the underlying positions match.
  const positions = JSON.stringify(securities.map(h =>
    [h.id, h.symbol, h.shares, h.cost_basis, h.cost_currency]).sort(([a], [b]) => String(a).localeCompare(String(b))));
  const changed = saved && saved.positions !== positions;
  const result = saved && !changed && proceeds !== null && availableCash !== null
    ? estimateOntarioSale(saved, proceeds, availableCash) : null;

  return (
    <div className="mt-4 border-t border-border-subtle pt-4">
      {result && (
        <div className="mb-3 rounded-2xl bg-bg-elevated px-4 py-3">
          <p className="text-footnote font-medium text-text-secondary">Spendable after sale · Ontario 2026</p>
          <p className="my-1 break-words font-display text-title-2 font-semibold tabular-nums">{cad(result.spendable)}</p>
          <p className="text-footnote text-text-secondary">Estimated tax {cad(result.tax)}</p>
        </div>
      )}
      {saved && !result && <p className="mb-2 text-footnote text-caution">
        {changed ? "Holdings changed. Recheck your cost base." : "Waiting for prices or exchange rates. Enter a scenario to preview."}
      </p>}
      <Button block size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <Calculator /> {saved ? "Review sale estimate" : "Estimate after tax"}
      </Button>
      {open && <SaleEditor {...props} positions={positions} close={() => setOpen(false)} />}
    </div>
  );
}

function SaleEditor({ account, securities, proceeds, availableCash, onSaved, positions, close }: Props & {
  positions: string;
  close: () => void;
}) {
  const saved = account.balance_details?.ontario_sale_2026;
  const same = saved?.positions === positions;
  const allCad = securities.every(h => h.cost_currency === "CAD" && h.cost_basis > 0);
  const recorded = allCad ? securities.reduce((sum, h) => sum + h.cost_basis, 0).toFixed(2) : "";
  const [fields, setFields] = useState({
    income: String(saved?.income ?? ""), acb: same ? String(saved.acb) : recorded,
    fees: String(saved?.fees ?? 0), losses: String(saved?.losses ?? 0),
    denied: String(same ? saved.denied : 0), manualValue: "", manualCash: "",
  });
  const [confirmed, setConfirmed] = useState(!!saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const plan: OntarioSale = {
    income: readAmount(fields.income), acb: readAmount(fields.acb), fees: readAmount(fields.fees),
    losses: readAmount(fields.losses), denied: readAmount(fields.denied), positions,
  };
  const manual = proceeds === null || availableCash === null;
  const result = estimateOntarioSale(plan, proceeds ?? readAmount(fields.manualValue),
    availableCash ?? readAmount(fields.manualCash));
  const field = (key: keyof typeof fields, label: string, help?: string) => (
    <label className="block min-w-0">
      <span className="money-label">{label}</span>
      <input className="money-input w-full tabular-nums" aria-label={label} inputMode="decimal"
        value={fields[key]} onChange={e => setFields({ ...fields, [key]: e.target.value })} />
      {help && <span className="mt-1 block text-footnote text-text-secondary">{help}</span>}
    </label>
  );

  async function save(remove = false) {
    if (!remove && (!confirmed || !result)) return;
    setBusy(true);
    setError("");
    try {
      const details = { ...account.balance_details };
      if (remove) delete details.ontario_sale_2026;
      else details.ontario_sale_2026 = plan;
      await updateAccount(account.id, { balance_details: details });
      await onSaved();
      close();
    } catch {
      setError("Could not save the estimate. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={() => { if (!busy) close(); }} title="Spendable after sale">
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save(); }}>
        <p className="text-subhead text-text-secondary">{account.name} · Ontario 2026 · CAD</p>
        <label className="flex items-center gap-3 text-subhead font-medium">
          <input type="checkbox" className="h-5 w-5 shrink-0" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          This is a non-registered account
        </label>
        <p className="text-footnote text-text-secondary">Assumes you sell all shares in this account as a Canadian resident. Excludes registered plans and trading as a business.</p>
        {field("income", "Taxable income before this sale", "Use line 26000 on your CRA Notice of Assessment, adjusted for 2026. Include bonuses once and subtract applicable deductions.")}
        {field("acb", "Adjusted cost base of shares sold", "Check the pooled average cost of identical shares across your taxable accounts. Include purchase fees and use purchase-date FX for foreign shares. Exclude cash.")}
        {/ESPP|RSU|employee/i.test(account.name) && (
          <p className="text-footnote text-text-secondary">For employee shares, include any applicable employment benefit already reported as income in the adjusted cost base. Check your T4 and plan records to avoid taxing the same amount twice.</p>
        )}
        {proceeds === null && field("manualValue", "Sale proceeds before fees", "Prices unavailable. Enter the current CAD value of the shares only.")}
        {availableCash === null && field("manualCash", "Available cash in CAD", "Enter cash after subtracting open-order reserves.")}
        {field("fees", "Selling fees")}
        <details open={!!(saved?.losses || saved?.denied)} className="rounded-2xl bg-bg-elevated p-3">
          <summary className="cursor-pointer text-subhead font-medium">Capital loss adjustments</summary>
          <div className="mt-3 space-y-3">
            {field("losses", "Unused eligible losses before inclusion", "Only losses available against this sale, in full gain dollars. Do not copy the CRA net capital loss balance directly or count losses twice.")}
            {field("denied", "Disallowed losses in this sale", "Include superficial losses if you or an affiliated person buy identical shares within 30 days before or after the sale and still own them at the end of that period.")}
          </div>
        </details>
        {confirmed && result ? (
          <div className="rounded-2xl bg-bg-elevated p-4" aria-live="polite">
            <p className="text-footnote font-medium text-text-secondary">Estimated spendable cash</p>
            <p className="mt-1 break-words font-display text-title-1 font-semibold">{cad(result.spendable)}</p>
            <dl className="mt-3 space-y-2 text-footnote">
              {Object.entries({
                "Sale proceeds": result.proceeds, "Cash after reserves": result.availableCash,
                "Selling fees": plan.fees, "Gain or loss after fees": result.gain,
                "Loss offset used": result.offset, "Taxable gain (50%)": result.taxable,
                "Federal tax": result.federal, "Ontario tax": result.ontario,
                "Total to set aside": result.tax,
              }).map(([name, amount]) => (
                <div key={name} className="flex flex-wrap justify-between gap-x-2">
                  <dt className="text-text-secondary">{name}</dt>
                  <dd className="font-medium tabular-nums">{cad(amount)}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : confirmed && <p className="text-footnote text-caution">Enter non-negative CAD amounts with up to two decimals. Disallowed losses cannot exceed cost plus fees.</p>}
        <p className="text-footnote text-text-secondary">
          Based on <a className="text-accent underline" target="_blank" rel="noreferrer" href="https://www.canada.ca/content/dam/cra-arc/formspubs/pub/t4127-jan/t4127-01-26e.pdf">2026 brackets</a>, basic personal amounts, Ontario surtax and health premium. Excludes other credits, AMT, benefit changes and gains on foreign cash. No refund assumed for losses. Estimate each account separately. Selling several together can change your rate.
        </p>
        <p className="text-footnote text-text-secondary">{manual ? "Only the tax assumptions and taxable income are saved. Manual prices and cash are temporary. The card updates when quotes and exchange rates return." : "Saving stores your taxable income and assumptions with this account. No trades are placed."}</p>
        {error && <p role="alert" className="text-footnote text-negative">{error}</p>}
        {saved && <Button type="button" variant="destructive" disabled={busy} onClick={() => void save(true)}>Remove estimate</Button>}
        <div className="flex gap-3">
          <Button type="button" variant="secondary" disabled={busy} onClick={close}>Cancel</Button>
          <Button className="min-w-0 flex-1 px-3" type="submit" loading={busy} disabled={!confirmed || !result}>{manual ? "Save inputs" : "Save estimate"}</Button>
        </div>
      </form>
    </Modal>
  );
}
