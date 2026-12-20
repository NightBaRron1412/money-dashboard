// Curated local assets only. Never build a URL from an account or merchant string.
const issuers: [RegExp, string][] = [
  [/\b(td|toronto dominion|tdcanadatrust)\b/, "td.com"],
  [/\b(rbc|royal bank)\b/, "rbc.com"],
  [/\b(bmo|bank of montreal)\b/, "bmo.com"],
  [/\b(scotia|scotiabank|bank of nova scotia)\b/, "scotiabank.com"],
  [/\bcibc\b/, "cibc.com"],
  [/\btangerine\b/, "tangerine.ca"],
  [/\b(amex|american express)\b/, "americanexpress.com"],
  [/\bcapital ?one\b/, "capitalone.ca"],
  [/\bmbna\b/, "mbna.ca"],
  [/\bpc (financial|mastercard)\b/, "pcfinancial.ca"],
  [/\b(wealth ?simple|ws tfsa|ws rrsp)\b/, "wealthsimple.com"],
  [/\be ?trade\b/, "etrade.com"],
  [/\bquestrade\b/, "questrade.com"],
  [/\bdesjardins\b/, "desjardins.com"],
  [/\bsimplii\b/, "simplii.com"],
  [/\bhsbc\b/, "hsbc.com"],
  [/\bnational bank of canada\b/, "nationalbank.ca"],
  [/\b(nbe|national bank of egypt)\b/, "nbe.com.eg"],
  [/\bcib\b/, "cibeg.com"],
  [/\bbanque misr\b/, "banquemisr.com"],
];

const merchants: [RegExp, string][] = [
  [/\b(cra|canada revenue agency)\b/, "canada.ca"],
  [/\bpresto\b/, "prestocard.ca"],
  [/\bair canada\b/, "aircanada.com"],
  [/\bbest buy\b/, "bestbuy.ca"],
  [/\bshoppers drug mart\b/, "shoppersdrugmart.ca"],
  [/\bhydro one\b/, "hydroone.com"],
  [/\bno frills\b/, "nofrills.ca"],
  [/\bkoodo\b/, "koodomobile.com"],
  [/\bpublic mobile\b/, "publicmobile.ca"],
  [/\bfreedom mobile\b/, "freedommobile.ca"],
  [/\buber ?eats\b/, "ubereats.com"],
  [/\buber\b/, "uber.com"],
  [/\b(amazon|amzn|prime video)\b/, "amazon.ca"],
  [/\b(open ?ai|chatgpt)\b/, "openai.com"],
  [/\bdisney(plus)?\b/, "disneyplus.com"],
  [/\bgoogle youtube\b|\byoutube\b/, "youtube.com"],
  [/\b(apple|itunes|icloud)\b/, "apple.com"],
  [/\b(microsoft|msft|xbox)\b/, "microsoft.com"],
  [/\btim ?hortons?\b/, "timhortons.ca"],
  [/\bsteam(games)?\b/, "steamcommunity.com"],
  [/\bmcdonald/, "mcdonalds.com"],
  [/\bcanadian tire\b/, "canadian-tire.ca"],
  [/\bdoor ?dash\b/, "doordash.com"],
  [/\bnotion\b/, "notion.so"],
  ...[
    "instacart",
    "metro",
    "bell",
    "fido",
    "rogers",
    "costco",
    "walmart",
    "loblaws",
    "starbucks",
    "interac",
  ].map(brandRule("ca")),
  ...[
    "cineplex",
    "freshco",
    "sobeys",
    "spotify",
    "netflix",
    "github",
    "adobe",
    "google",
    "lyft",
    "airbnb",
    "dropbox",
    "discord",
    "paypal",
    "coinbase",
    "shopify",
    "amd",
    "tesla",
    "nvidia",
    "intel",
    "meta",
    "broadcom",
    "blackrock",
    "ishares",
    "vanguard",
    "vaneck",
  ].map(brandRule("com")),
];
function brandRule(tld: string) {
  return (name: string): [RegExp, string] => [new RegExp("\\b" + name + "\\b"), name + "." + tld];
}
const ticker = new Map(
  Object.entries({
    "COMI.CA": "cibeg.com",
    QQQ: "invesco.com",
    QQQM: "invesco.com",
    SPGI: "spglobal.com",
    AMD: "amd.com",
    AAPL: "apple.com",
    NVDA: "nvidia.com",
    INTC: "intel.com",
    AVGO: "broadcom.com",
    MSFT: "microsoft.com",
    AMZN: "amazon.ca",
    TSLA: "tesla.com",
    GOOG: "google.com",
    GOOGL: "google.com",
    META: "meta.com",
    NFLX: "netflix.com",
    ADBE: "adobe.com",
    SHOP: "shopify.com",
    COIN: "coinbase.com",
    UBER: "uber.com",
    COST: "costco.ca",
    WMT: "walmart.ca",
    SMH: "vaneck.com",
    BLK: "blackrock.com",
    TD: "td.com",
    RY: "rbc.com",
    BNS: "scotiabank.com",
    BMO: "bmo.com",
    CM: "cibc.com",
    BCE: "bce.ca",
    ...Object.fromEntries(
      ["VOO", "VTI", "VFV", "VEQT", "VGRO", "VSP", "VUN", "VAB", "VYM", "VXUS", "VGT"].map((s) => [
        s,
        "vanguard.com",
      ])
    ),
    ...Object.fromEntries(
      ["XEQT", "XGRO", "XIC", "XUU", "XUS", "XSP", "IVV", "IWM"].map((s) => [s, "ishares.com"])
    ),
  })
);
export type MarkKind = "account" | "merchant" | "stock";
export function brandAsset(name: string, kind: MarkKind) {
  const key = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const domain =
    kind === "stock"
      ? ticker.get(name.trim().toUpperCase().replace(/\.TO$/, ""))
      : (issuers.find(([match]) => match.test(key))?.[1] ??
        (kind === "merchant" ? merchants.find(([match]) => match.test(key))?.[1] : undefined));
  if (!domain) return null;
  const ext = ["canada.ca", "bell.ca", "disneyplus.com", "meta.com", "vanguard.com"].includes(
    domain
  )
    ? "jpg"
    : "png";
  return "/brands/" + domain + "." + ext;
}
