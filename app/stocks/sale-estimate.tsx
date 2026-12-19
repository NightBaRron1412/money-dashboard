"use client";

import { useState } from "react";
import { Calculator } from "lucide-react";
import type { brokerageSale } from "@/lib/money/esp";
import type { Account } from "@/lib/money/database.types";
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
  sale: ReturnType<typeof brokerageSale>;
  employee?: boolean;
  settings?: boolean;
  onSaved: () => Promise<void>;
};

export function SaleEstimate(props: Props) {
  const [open, setOpen] = useState(false);
  const { account, sale, settings } = props;
  const { changed, result } = sale;
  const saved = account.balance_details?.ontario_sale_2026;

  return (
    <div className="mt-4 border-t border-border-subtle pt-4">
      {settings && saved && (
        <p className="mb-3 text-subhead">Estimated taxable income {cad(saved.income)} · Cost base {changed ? "Review required" : cad(saved.acb)}</p>
      )}
      {!settings && result && saved && (
        <div className="mb-3 rounded-2xl bg-bg-elevated px-4 py-3">
          <p className="text-footnote font-medium text-text-secondary">After-tax sale estimate · Ontario 2026</p>
          <p className="my-1 break-words font-display text-title-2 font-semibold tabular-nums">{cad(result.spendable)}</p>
          <dl className="space-y-1 text-footnote text-text-secondary">
            {Object.entries({ "Sale proceeds": result.proceeds, "Adjusted cost base": saved.acb,
              "Gain or loss": result.gain, "Estimated tax": result.tax,
              ...(saved.fees ? { "Selling fees": saved.fees } : {}),
              ...(result.availableCash ? { "Cash after reserves": result.availableCash } : {}),
            }).map(([label, value]) => (
              <div key={label} className="flex flex-wrap justify-between gap-x-2">
                <dt>{label}</dt><dd className="font-medium tabular-nums text-text-primary">{cad(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {!settings && saved && !result && <p className="mb-2 text-footnote text-caution">
        {changed ? "Holdings changed. Recheck your cost base." : "Waiting for prices or exchange rates. Enter a scenario to preview."}
      </p>}
      <Button block size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <Calculator /> {settings ? (saved ? "Edit estimate" : "Set up estimate") : saved ? "Review sale estimate" : "Estimate after tax"}
      </Button>
      {open && <SaleEditor {...props} close={() => setOpen(false)} />}
    </div>
  );
}

function SaleEditor({ account, sale, employee, settings, onSaved, close }: Props & {
  close: () => void;
}) {
  const saved = account.balance_details?.ontario_sale_2026;
  const { positions, securities, proceeds, availableCash } = sale;
  const same = saved?.positions === positions;
  const profile = saved?.employment;
  const [override, setOverride] = useState(profile?.useTaxableIncome ?? !!saved);
  const allCad = securities.length > 0 && securities.every(h => h.cost_currency === "CAD" && h.cost_basis > 0);
  const recorded = allCad ? securities.reduce((sum, h) => sum + h.cost_basis, 0).toFixed(2) : "";
  const [fields, setFields] = useState({
    salary: String(profile?.salary ?? ""), bonus: String(profile?.bonus ?? 0), benefit: String(profile?.benefit ?? 0),
    income: String(saved?.income ?? ""), acb: same ? String(saved.acb) : recorded,
    fees: String(saved?.fees ?? 0), losses: String(saved?.losses ?? 0),
    denied: String(same ? saved.denied : 0), manualValue: "", manualCash: "",
  });
  const [confirmed, setConfirmed] = useState(!!saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const salary = readAmount(fields.salary || (override ? "0" : ""));
  const bonus = readAmount(fields.bonus);
  const benefit = readAmount(fields.benefit);
  const plan: OntarioSale = {
    ...(employee && { employment: { salary, bonus, benefit, useTaxableIncome: override, purchase: same ? profile?.purchase : undefined } }),
    income: employee && !override ? salary + bonus + benefit : readAmount(fields.income), acb: readAmount(fields.acb), fees: readAmount(fields.fees),
    losses: readAmount(fields.losses), denied: readAmount(fields.denied), positions,
  };
  const manual = !settings && (proceeds === null || availableCash === null);
  const valid = [plan.income, plan.acb, plan.fees, plan.losses, plan.denied,
    ...(employee ? [salary, bonus, benefit] : [])].every(Number.isFinite) && plan.denied <= plan.acb + plan.fees;
  const result = settings || !valid ? null : estimateOntarioSale(plan, proceeds ?? readAmount(fields.manualValue),
    availableCash ?? readAmount(fields.manualCash));
  const canSave = securities.length > 0 && confirmed && valid && (settings || !!result);
  const field = (key: keyof typeof fields, label: string, help?: string) => (
    <label className="block min-w-0">
      <span className="money-label">{label}</span>
      <input className="money-input w-full tabular-nums" aria-label={label} inputMode="decimal"
        value={fields[key]} onChange={e => setFields({ ...fields, [key]: e.target.value })} />
      {help && <span className="mt-1 block text-footnote text-text-secondary">{help}</span>}
    </label>
  );

  async function save(remove = false) {
    if (!remove && !canSave) return;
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
    <Modal open onClose={() => { if (!busy) close(); }} title={settings ? "Share sale settings" : "After-tax sale estimate"}>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save(); }}>
        <p className="text-subhead text-text-secondary">{account.name} · Ontario 2026 · CAD</p>
        <label className="flex items-center gap-3 text-subhead font-medium">
          <input type="checkbox" className="h-5 w-5 shrink-0" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          This is a non-registered account
        </label>
        <p className="text-footnote text-text-secondary">Assumes you sell all shares in this account as a Canadian resident. Excludes registered plans and trading as a business.</p>
        {employee && <>
          <div className="grid grid-cols-2 gap-3">
            {field("salary", "Annual salary")}
            {field("bonus", "Annual bonus")}
          </div>
          {field("benefit", "Employment benefit", "Include the taxable stock discount only if it is separate from your salary and bonus. Check your T4.")}
          <label className="flex items-center gap-3 text-subhead font-medium">
            <input type="checkbox" className="h-5 w-5 shrink-0" checked={override} onChange={e => setOverride(e.target.checked)} />
            Use taxable income instead
          </label>
          {!override && Number.isFinite(plan.income) && <p className="text-subhead">Estimated income before sale <strong>{cad(plan.income)}</strong></p>}
        </>}
        {(!employee || override) && field("income", "Taxable income before this sale", "Use line 26000 on your CRA Notice of Assessment, adjusted for 2026. Include bonuses once and subtract applicable deductions.")}
        {field("acb", "Adjusted cost base of shares sold", "Check the pooled average cost of identical shares across your taxable accounts. Include purchase fees and use purchase-date FX for foreign shares. Exclude cash.")}
        {same && profile?.purchase && (
          <p className="text-footnote text-text-secondary">Original estimate · {profile.purchase.shares} shares × US${profile.purchase.fmvUSD} × {profile.purchase.fx} CAD/USD on {profile.purchase.date}.</p>
        )}
        {(employee || /RSU|employee/i.test(account.name)) && (
          <p className="text-footnote text-text-secondary">For employee shares, include any applicable employment benefit already reported as income in the adjusted cost base. Check your T4 and plan records to avoid taxing the same amount twice.</p>
        )}
        {!settings && proceeds === null && field("manualValue", "Sale proceeds before fees", "Prices unavailable. Enter the current CAD value of the shares only.")}
        {!settings && availableCash === null && field("manualCash", "Available cash in CAD", "Enter cash after subtracting open-order reserves.")}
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
            <p className="text-footnote font-medium text-text-secondary">Estimated balance after sale</p>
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
        ) : confirmed && !canSave && <p className="text-footnote text-caution">Enter non-negative CAD amounts with up to two decimals. Disallowed losses cannot exceed cost plus fees.</p>}
        <p className="text-footnote text-text-secondary">
          Based on <a className="text-accent underline" target="_blank" rel="noreferrer" href="https://www.canada.ca/content/dam/cra-arc/formspubs/pub/t4127-jan/t4127-01-26e.pdf">2026 brackets</a>, basic personal amounts, Ontario surtax and health premium. Excludes other credits, AMT, benefit changes and gains on foreign cash. No refund assumed for losses. Estimate each account separately. Selling several together can change your rate.
        </p>
        <p className="text-footnote text-text-secondary">{manual ? "Income and tax inputs are saved with this account. Manual prices and cash are temporary. The card updates when quotes and exchange rates return." : "Saving stores these income and cost details with this account. No trades are placed."}</p>
        {error && <p role="alert" className="text-footnote text-negative">{error}</p>}
        {saved && <Button type="button" variant="destructive" disabled={busy} onClick={() => void save(true)}>Remove estimate</Button>}
        <div className="flex gap-3">
          <Button type="button" variant="secondary" disabled={busy} onClick={close}>Cancel</Button>
          <Button className="min-w-0 flex-1 px-3" type="submit" loading={busy} disabled={!canSave}>{settings ? "Save settings" : manual ? "Save inputs" : "Save estimate"}</Button>
        </div>
      </form>
    </Modal>
  );
}
