// 2026 individual rates. CRA T4127, chapters 4–5 and the Ontario tables:
// https://www.canada.ca/content/dam/cra-arc/formspubs/pub/t4127-jan/t4127-01-26e.pdf
// https://www.canada.ca/en/revenue-agency/services/tax/individuals/tax-rates-brackets/current-year.html
// Model the incremental liability, not the refund or balance due at filing.
export interface OntarioSale {
  income: number;
  employment?: {
    salary: number;
    bonus: number;
    benefit: number;
    useTaxableIncome: boolean;
    purchase?: { date: string; fmvUSD: number; fx: number; shares: number };
  };
  acb: number;
  fees: number;
  losses: number; // Eligible capital losses before inclusion, not line 25300.
  denied: number; // Losses on this sale which cannot be claimed.
  positions: string;
}

function progressive(income: number, tiers: [number, number][]) {
  let tax = 0;
  let start = 0;
  for (const [end, rate] of tiers) {
    tax += Math.max(0, Math.min(income, end) - start) * rate;
    start = end;
  }
  return tax;
}

function liability(income: number) {
  // Taxable income approximates net income for the federal basic personal amount.
  const basic = 16452 - 1623 * Math.min(1, Math.max(0, (income - 181440) / 77042));
  const federal = Math.max(0, progressive(income, [
    [58523, .14], [117045, .205], [181440, .26], [258482, .29], [Infinity, .33],
  ]) - basic * .14);
  const provincial = Math.max(0, progressive(income, [
    [53891, .0505], [107785, .0915], [150000, .1116], [220000, .1216], [Infinity, .1316],
  ]) - 12989 * .0505);
  const surtax = .20 * Math.max(0, provincial - 5818) + .36 * Math.max(0, provincial - 7446);
  const reduction = Math.min(provincial, Math.max(0, 600 - provincial));
  const premium = [[20000, 300, .06], [36000, 150, .06], [48000, 150, .25],
    [72000, 150, .25], [200000, 150, .25]].reduce((sum, [start, cap, rate]) =>
    sum + Math.min(cap, Math.max(0, income - start) * rate), 0);
  return { federal, ontario: provincial + surtax - reduction + premium };
}

export function estimateOntarioSale(plan: OntarioSale, proceeds: number, availableCash: number) {
  const { income, acb, fees, losses, denied } = plan;
  if (![income, acb, fees, losses, denied, proceeds].every(n => Number.isFinite(n) && n >= 0)
      || !Number.isFinite(availableCash) || denied > acb + fees) return null;
  const gain = proceeds - acb - fees;
  const offset = Math.min(losses, Math.max(0, gain + denied));
  const taxable = Math.max(0, gain + denied - offset) * .5;
  const before = liability(income);
  const after = liability(income + taxable);
  const federal = after.federal - before.federal;
  const ontario = after.ontario - before.ontario;
  const tax = federal + ontario;
  return { proceeds, availableCash, fees, gain, offset, taxable, federal, ontario, tax,
    spendable: proceeds + availableCash - fees - tax };
}
