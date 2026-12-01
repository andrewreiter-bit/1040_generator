/**
 * Many brokerage trades for large returns (the k1_investor profile and `add.trades` in a profile spec):
 * 1–3 brokers, each reporting its trades on one consolidated statement instead of a Form 1099-B per
 * sale. Most are covered (basis reported, Form 8949 box A / D, or straight to Schedule D lines 1a / 8a
 * when there's no adjustment); some are noncovered (box B / E) or have a wash-sale add-back (code W).
 *
 * Drawn from the household's own seeded stream; `t.capitalGains` is set to the trades' net gain so the
 * household's figures stay consistent.
 */
import { Faker, en } from "@faker-js/faker";
import { CapitalAssetSale, FakeTaxpayer } from "./taxpayer";
import { form8949Row } from "../tax/capital";
import { cents } from "../tax/rounding";
import { computeReturn } from "../tax/compute";

const round2 = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(2, "0");
const date = (y: number, m: number, d: number) => `${pad(m)}/${pad(d)}/${y}`;
const SUFFIX = ["CORP COM", "INC COM", "HLDGS INC", "CO COM", "GROUP INC", "TECHNOLOGIES INC", "ETF", "INDEX FD"];

export function drawTrades(t: FakeTaxpayer, n: number): CapitalAssetSale[] {
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 71);
  const brokers = Array.from({ length: f.number.int({ min: 1, max: 3 }) }, () => ({
    name: `${f.person.lastName()} ${f.helpers.arrayElement(["Securities LLC", "Wealth Management", "Brokerage Services", "Investments Inc."])}`,
    tin: `${f.number.int({ min: 10, max: 99 })}-${f.string.numeric(7)}`,
    account: `${f.string.alphanumeric({ length: 4, casing: "upper" })}-${f.string.numeric(6)}`,
  }));
  const y = t.taxYear;
  const sales: CapitalAssetSale[] = [];
  for (let i = 0; i < n; i++) {
    const b = f.helpers.arrayElement(brokers);
    const long = f.datatype.boolean({ probability: 0.55 });
    const soldMonth = f.number.int({ min: 1, max: 12 }), soldDay = f.number.int({ min: 1, max: 28 });
    const back = long ? f.number.int({ min: 13, max: 120 }) : f.number.int({ min: 1, max: 11 });
    const acqTotal = y * 12 + (soldMonth - 1) - back;
    const acquired = date(Math.floor(acqTotal / 12), (acqTotal % 12) + 1, f.number.int({ min: 1, max: 28 }));
    const qty = f.number.int({ min: 5, max: 800 });
    const basis = round2(f.number.float({ min: 400, max: 45000, fractionDigits: 2 }));
    const move = f.number.float({ min: long ? -0.35 : -0.3, max: long ? 0.9 : 0.4, fractionDigits: 3 });
    const proceeds = round2(Math.max(10, basis * (1 + move)));
    const covered = f.datatype.boolean({ probability: 0.85 });
    const washRoll = f.number.float({ min: 0, max: 1, fractionDigits: 3 });
    const washShare = f.number.float({ min: 0.2, max: 1, fractionDigits: 3 });
    // A wash-sale add-back only on a covered short-term loss (the broker reports it in box 1g).
    const wash = !long && covered && proceeds < basis && washRoll < 0.2 ? round2((basis - proceeds) * washShare) : 0;
    const issuer = f.company.name().replace(/[,.]/g, "").replace(/\s+(and|-)\s+/g, " ").toUpperCase();
    sales.push({
      owner: t.filingStatus === "MFJ" && f.datatype.boolean({ probability: 0.25 }) ? "spouse" : "primary",
      brokerName: b.name, brokerTin: b.tin, account: b.account,
      description: `${qty} SH ${issuer.split(" ").slice(0, 2).join(" ")} ${f.helpers.arrayElement(SUFFIX)}`,
      cusip: f.string.alphanumeric({ length: 9, casing: "upper" }),
      quantity: qty,
      dateAcquired: acquired, dateSold: date(y, soldMonth, soldDay),
      proceeds, costBasis: basis,
      reporting: covered ? "basisReported" : "basisNotReported",
      washSaleDisallowed: wash || undefined,
      consolidated: true,
    });
  }
  // Statement order: by broker, then date sold.
  const key = (s: CapitalAssetSale) => `${s.brokerName}|${s.dateSold.slice(6)}${s.dateSold.slice(0, 2)}${s.dateSold.slice(3, 5)}`;
  return sales.sort((a, b) => key(a).localeCompare(key(b)));
}

/** Replace the household's sales with `n` consolidated-statement trades. */
export function addTrades(t: FakeTaxpayer, n: number): void {
  t.capitalSales = drawTrades(t, n);
  t.capitalGains = round2(t.capitalSales.reduce((a, s) => a + form8949Row(s, cents).gain, 0));
}

/**
 * Give each Schedule C business a depreciation deduction (line 13) by moving 30–70% of its largest
 * simple expense line (supplies, office expense or repairs) into it. Total expenses and net profit
 * don't change, so the return's totals don't either. Own seeded stream.
 */
export function addBusinessDepreciation(t: FakeTaxpayer): void {
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 97);
  for (const b of t.scheduleCs ?? []) {
    const share = f.number.float({ min: 0.3, max: 0.7, fractionDigits: 3 });
    const e = b.expenses;
    if (!e || e.depreciation) continue;
    const from = (["supplies", "officeExpense", "repairs"] as const).filter((k) => (e[k] ?? 0) >= 400).sort((a, c) => (e[c] ?? 0) - (e[a] ?? 0))[0];
    if (!from) continue;
    const moved = round2((e[from] ?? 0) * share);
    e[from] = round2((e[from] ?? 0) - moved);
    e.depreciation = moved;
  }
}

/**
 * Quarterly estimated tax payments (Form 1040 line 26) for a household whose withholding falls short,
 * as investors with K-1 and brokerage income make them: four equal payments that together cover
 * 85–115% of what would otherwise be due, each rounded up to the next $100. The return then ends with
 * a small refund or a small balance due. Own seeded stream.
 *
 * The balance is figured on a copy of the household, so no stale return is cached on it.
 */
export function addEstimatedPayments(t: FakeTaxpayer): void {
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 101);
  const share = f.number.float({ min: 0.85, max: 1.15, fractionDigits: 3 });
  const owed = computeReturn({ ...t, estimatedTaxPayments: 0 }).amountOwed;
  if (owed < 1000) return;
  const quarterly = Math.ceil((owed * share) / 4 / 100) * 100;
  t.estimatedTaxPayments = round2((t.estimatedTaxPayments ?? 0) + quarterly * 4);
  t.estimatedPaymentsQuarterly = quarterly;
}
