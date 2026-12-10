/**
 * Schedules K-2 and K-3 (Form 1065) for a partnership with foreign taxes (Schedule K line 21).
 *
 * The household's K-1 calls its foreign taxes passive category (src/packet/k1-statements.ts), so they are
 * withholding at source on portfolio income: dividends from Canada, the Netherlands or Australia at the 15%
 * treaty rate (each withholds that rate at source, so none of it is refundable), then Australian interest at
 * 10%. Which partnerships file:
 *   - small partnership exception: one meeting every Schedule B question 4 condition (2025 instructions,
 *     "Small Partnership Filing Exception");
 *   - domestic filing exception: $300 or less of passive-category taxes on income shown on a payee
 *     statement, and every partner a U.S. individual (all of them here);
 *   - otherwise K-2 and K-3, if the dividends and interest can carry the tax at those rates;
 *   - the rest have foreign taxes the dividends and interest can't explain, and get neither (documented).
 * Either exception checks Schedule K line 16b and puts the notice the instructions require on every K-1.
 *
 * What's filled (everything else blank; the parts that don't apply aren't attached):
 *   - Part I: box 4, foreign tax translation, with the statement of dates, exchange rates and amounts.
 *   - Part II: every income and deduction line, U.S. source in column (a) on a "US" row, the foreign
 *     dividends and interest in column (c), passive category, on the country's row. Creditable foreign
 *     taxes aren't deductions, so line 55 is the Analysis of Net Income line 1 plus Schedule K line 21.
 *     Interest expense is sourced by the partner (column (f)), except a limited partner's under 10%, which
 *     reduces passive category income (column (c)).
 *   - Part III Section 2 (a general partner or one with 10% or more): average Schedule L total assets, with
 *     the foreign securities in column (c). Schedule L carries the portfolio in cash, so its value (the
 *     income at a 3% dividend and 4% interest yield) is kept within average cash.
 *   - Part III Section 4: a row per country and type of tax (WHTD, WHTI), passive category, foreign.
 * Each partner's K-3 is built from its share of the same amounts: K-1 items (interest, dividends, gains,
 * charity, investment interest, guaranteed payments, foreign taxes) from its K-1, the rest by percentage,
 * so the K-3s add up to K-2 cell by cell.
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer } from "../faker/taxpayer";
import { round2, split } from "./common";
import type { PartnershipReturn } from "./partnership";

export type Col = "a" | "c" | "f" | "g";
export type Cells = Partial<Record<Col, number>>;
export interface CountryRow { country: string; cells: Cells }
export type IncomeLine = "1" | "2" | "3" | "6" | "7" | "8" | "11" | "12" | "15";
export type DeductionLine = "25" | "26" | "27" | "28" | "30" | "33" | "34" | "37" | "38" | "41" | "42" | "43";
export type AssetLine = "1" | "6a" | "6b" | "6c" | "6d";
export interface TaxRow {
  country: string; type: "WHTD" | "WHTI"; amount: number;
  /** For the Part I box 4 statement: when it was paid, the currency, units per U.S. dollar, and the foreign amount. */
  paid: string; currency: string; rate: number; foreignAmount: number;
}
export interface K2Data {
  income: Partial<Record<IncomeLine, CountryRow[]>>;
  /** Line 5, guaranteed payments (no country rows). */
  line5?: Cells;
  line24: Cells; line24Rows: CountryRow[];
  deductions: Partial<Record<DeductionLine, Cells>>;
  line54: Cells; line55: Cells;
  /** Part III Section 2, when a partner is a general partner or holds 10% or more. */
  assets?: Partial<Record<AssetLine, Cells>>;
  /** Part III Section 4, line 1. */
  taxes: TaxRow[];
  accrued: boolean;
}
export type ForeignReporting =
  | { exception: "small" | "domestic" }
  | { k2: K2Data; k3: K2Data[] }
  | { unsupported: string };

const DIVIDEND_COUNTRIES = [
  { country: "CA", currency: "CAD", rate: [1.36, 1.44] },
  { country: "NL", currency: "EUR", rate: [0.86, 0.96] },
  { country: "AS", currency: "AUD", rate: [1.48, 1.6] },
] as const;
const INTEREST_COUNTRY = DIVIDEND_COUNTRIES[2];
const DIVIDEND_RATE = 0.15, INTEREST_RATE = 0.1, DIVIDEND_YIELD = 0.03, INTEREST_YIELD = 0.04;

/** A foreign/U.S. pair: the foreign part, and the U.S. part that makes up the total. */
type Pair = { us: number; foreign: number };
/** One partner's (or the partnership's) amounts behind the schedules. */
interface Base {
  sales: number; services: number; rents: number; gp: number;
  interest: Pair; divOrdinary: Pair; divQualified: Pair; st: number; lt: number;
  /** Net § 1231 gain (a rental building sold): line 15, U.S. source. */
  s1231: number;
  expenses: number; rentDep: number; rentOther: number; dep: number; charity: number;
  /** Interest expense: column (c) for a limited partner under 10%, (f) otherwise. */
  bizInt: { c: number; f: number }; invInt: { c: number; f: number }; pasInt: { c: number; f: number };
  assets?: { total: number; foreign: number; domesticInvestment: number; rental: boolean };
  taxes: number[];
}

const r = round2;
const nz = (c: Cells): Cells | undefined => (Object.values(c).some((v) => v) ? c : undefined);
const sumCells = (xs: Cells[]): Cells => {
  const out: Cells = {};
  for (const x of xs) for (const [k, v] of Object.entries(x) as [Col, number][]) if (v) out[k] = r((out[k] ?? 0) + v);
  return out;
};

function build(b: Base, countries: { div: string; int: string }, rows: Omit<TaxRow, "amount" | "foreignAmount">[], accrued: boolean): K2Data {
  const income: K2Data["income"] = {};
  const us = (v: number): CountryRow[] => (v ? [{ country: "US", cells: { a: v, g: v } }] : []);
  const put = (line: IncomeLine, rs: CountryRow[]) => { if (rs.length) income[line] = rs; };
  const withForeign = (p: Pair, country: string): CountryRow[] =>
    [...us(p.us), ...(p.foreign ? [{ country, cells: { c: p.foreign, g: p.foreign } }] : [])];
  put("1", us(b.sales));
  put("2", us(b.services));
  put("3", us(b.rents));
  put("6", withForeign(b.interest, countries.int));
  put("7", withForeign(b.divOrdinary, countries.div));
  put("8", withForeign(b.divQualified, countries.div));
  put("11", us(Math.max(0, b.st)));
  put("12", us(Math.max(0, b.lt)));
  put("15", us(Math.max(0, b.s1231)));
  const line5 = b.gp ? { a: b.gp, g: b.gp } : undefined;
  const allRows = Object.values(income).flat() as CountryRow[];
  const line24 = sumCells([...allRows.map((x) => x.cells), ...(line5 ? [line5] : [])]);
  // Each country's total of lines 1 to 23 (line 5 has no country rows, but it's U.S. source).
  const byCountry = new Map<string, Cells>();
  for (const x of allRows) byCountry.set(x.country, sumCells([byCountry.get(x.country) ?? {}, x.cells]));
  if (line5) byCountry.set("US", sumCells([byCountry.get("US") ?? {}, line5]));
  const line24Rows = [...byCountry.entries()].sort(([a], [c]) => (a === "US" ? -1 : c === "US" ? 1 : a.localeCompare(c)))
    .map(([country, cells]) => ({ country, cells }));

  const deductions: K2Data["deductions"] = {};
  const ded = (line: DeductionLine, c: Cells) => { const x = nz(c); if (x) deductions[line] = { ...x, g: r((x.a ?? 0) + (x.c ?? 0) + (x.f ?? 0)) }; };
  ded(b.sales ? "25" : "26", { a: b.expenses });
  ded("27", { a: Math.max(0, -b.st) });
  ded("28", { a: Math.max(0, -b.lt) });
  ded("30", { a: Math.max(0, -b.s1231) });   // net § 1231 loss (a building sold at a loss), U.S. source
  ded("33", { a: b.rentDep });
  ded("34", { a: b.rentOther });
  ded("37", { a: b.dep });
  ded("38", { a: b.charity });
  ded("41", { c: b.bizInt.c, f: b.bizInt.f });
  ded("42", { c: b.invInt.c, f: b.invInt.f });
  ded("43", { c: b.pasInt.c, f: b.pasInt.f });
  const line54 = sumCells(Object.values(deductions).map((x) => ({ ...x, g: undefined })));
  line54.g = r((line54.a ?? 0) + (line54.c ?? 0) + (line54.f ?? 0));
  const line55: Cells = {};
  for (const k of ["a", "c", "f", "g"] as Col[]) { const v = r((line24[k] ?? 0) - (line54[k] ?? 0)); if (v) line55[k] = v; }

  let assets: K2Data["assets"];
  if (b.assets) {
    const { total, foreign, domesticInvestment, rental } = b.assets;
    const all = { a: r(total - foreign), c: foreign, g: total };
    const rest = r(total - foreign - domesticInvestment);
    assets = { "1": all, "6a": all, "6c": { a: domesticInvestment, c: foreign, g: r(domesticInvestment + foreign) },
      [rental ? "6d" : "6b"]: { a: rest, g: rest } };
  }
  const taxes = rows.map((x, i) => ({ ...x, amount: b.taxes[i], foreignAmount: r(b.taxes[i] * x.rate) })).filter((x) => x.amount);
  return { income, ...(line5 ? { line5 } : {}), line24, line24Rows, deductions, line54, line55, ...(assets ? { assets } : {}), taxes, accrued };
}

/**
 * The years Schedules K-2 and K-3 are mapped for. In other years (the 2023 and 2024 regression checks) a household's
 * K-1s print as before: no box 16, no K-3, and footnotes drawn as they were.
 */
export const reportsForeign = (taxYear: number) => taxYear === 2025;

/** Schedules K-2 and K-3, an exception to filing them, or why neither is built; undefined without foreign taxes. */
export function foreignReporting(t: FakeTaxpayer, k1Index: number, c: PartnershipReturn): ForeignReporting | undefined {
  const k = c.k;
  const tax = k.line21;
  if (!tax) return undefined;
  // Its own stream, drawn in full whatever is used, so nothing else moves.
  const g = new Faker({ locale: [en] });
  g.seed(t.seed * 7919 + 251 + 13 * k1Index);
  const divCountry = g.helpers.arrayElement(DIVIDEND_COUNTRIES);
  const draws = [divCountry, INTEREST_COUNTRY].map((x) => ({
    rate: g.number.float({ min: x.rate[0], max: x.rate[1], fractionDigits: 4 }),
    paid: g.date.between({ from: new Date(`${t.taxYear}-01-15T12:00:00Z`), to: new Date(`${t.taxYear}-12-15T12:00:00Z`) }).toISOString().slice(0, 10),
  }));
  if (c.smallPartnership) return { exception: "small" };
  if (tax <= 300) return { exception: "domestic" };
  const taxDiv = Math.min(tax, r(DIVIDEND_RATE * k.line6a));
  const taxInt = r(tax - taxDiv);
  if (taxInt > r(INTEREST_RATE * k.line5)) return { unsupported: `foreign taxes of ${tax} are more than 15% of dividends and 10% of interest` };
  // Capped at Schedule K's amounts, which a tax of exactly 15% (or 10%) can pass by a cent in rounding.
  const D = Math.min(r(taxDiv / DIVIDEND_RATE), k.line6a), I = Math.min(r(taxInt / INTEREST_RATE), k.line5);
  const qD = k.line6a ? Math.min(r((D * k.line6b) / k.line6a), k.line6b) : 0, nD = Math.min(r(D - qD), r(k.line6a - k.line6b));

  // Business, rental and portfolio amounts behind page 1, Form 8825 and Schedule K. Gross rental real estate
  // income includes Form 8825 line 21 (the Form 4797 gain on furnishings sold out of a property).
  const product = !!c.form1125A;
  const income = c.page1.totalIncome;
  const props = c.form8825?.properties ?? [];
  const rentDep = r(props.reduce((a, x) => a + x.depreciation, 0)), rentInt = r(props.reduce((a, x) => a + x.interest, 0));
  const avg = (x: (b: typeof c.books.begin) => number) => r((x(c.books.begin) + x(c.books.end)) / 2);
  const needAssets = c.partners.some((x) => x.general || x.pct >= 10);
  let foreignValue = r(D / DIVIDEND_YIELD + I / INTEREST_YIELD);
  let domesticValue = r((k.line6a - D) / DIVIDEND_YIELD + (k.line5 - I) / INTEREST_YIELD);
  const room = r(0.9 * avg((x) => x.cash));
  if (foreignValue + domesticValue > room) {
    const s = room / (foreignValue + domesticValue);
    foreignValue = r(foreignValue * s); domesticValue = r(domesticValue * s);
  }
  const rowsMeta: Omit<TaxRow, "amount" | "foreignAmount">[] = [
    { country: divCountry.country, type: "WHTD", currency: divCountry.currency, ...draws[0] },
    { country: INTEREST_COUNTRY.country, type: "WHTI", currency: INTEREST_COUNTRY.currency, ...draws[1],
      // One currency: an accrual-basis partnership uses the year's average rate for both (section 986(a)(1));
      // a cash-basis one the rate on each payment date (section 986(a)(2)), so the payments fall on different days.
      ...(divCountry.currency === INTEREST_COUNTRY.currency && c.accounting === "accrual" ? { rate: draws[0].rate } : {}),
      ...(draws[1].paid === draws[0].paid ? { paid: new Date(Date.parse(`${draws[0].paid}T12:00:00Z`) + (draws[0].paid < `${t.taxYear}-12-01` ? 9 : -9) * 864e5).toISOString().slice(0, 10) } : {}) },
  ];
  const countries = { div: divCountry.country, int: INTEREST_COUNTRY.country };
  const accrued = c.accounting === "accrual";

  // Each partner's share: K-1 items from its K-1; foreign parts and everything else by percentage (the
  // household's at its percentage, the others' by `split`, so they add up).
  const [hh, ...others] = c.partners;
  const p = hh.pct / 100, wts = others.map((x) => x.pct);
  const shares = (total: number) => { const h = r(total * p); return [h, ...split(total, h, wts)]; };
  const lpSmall = c.partners.map((x) => !x.general && x.pct < 10);
  const byPct = Object.fromEntries(Object.entries({
    sales: product ? income : 0, services: product ? 0 : income, rents: r((c.form8825?.income ?? 0) + (c.form8825?.sale?.price ?? 0)),
    expenses: r(c.page1.totalDeductions - c.page1.interest - c.page1.depreciation),
    rentDep, rentOther: r((c.form8825?.expenses ?? 0) - rentDep - rentInt), dep: c.page1.depreciation,
    bizInt: c.page1.interest, pasInt: rentInt,
    taxDiv,
    total: avg((x) => x.totalAssets), foreign: foreignValue, domestic: domesticValue,
  }).map(([key, v]) => [key, shares(v)])) as Record<string, number[]>;
  const interestCol = (v: number, i: number) => (lpSmall[i] ? { c: v, f: 0 } : { c: 0, f: v });
  // A K-1 amount split into foreign and U.S. parts: the smaller part by percentage, the other the rest of
  // each partner's K-1 amount, so neither goes below zero and both add up.
  const pairs = (tied: number[], foreign: number): Pair[] => {
    const total = r(tied.reduce((a, v) => a + v, 0)), us = r(total - foreign);
    if (foreign <= us) return shares(foreign).map((f, i) => ({ foreign: f, us: r(tied[i] - f) }));
    return shares(us).map((u, i) => ({ us: u, foreign: r(tied[i] - u) }));
  };
  const interestP = pairs(c.partners.map((x) => x.k1.interest), I);
  const ordP = pairs(c.partners.map((x) => r(x.k1.ordinaryDividends - x.k1.qualifiedDividends)), nD);
  const qualP = pairs(c.partners.map((x) => x.k1.qualifiedDividends), qD);
  const k3Base = c.partners.map((x, i): Base => {
    const pk = x.k1;
    const pick = (key: string) => byPct[key][i];
    const rowDiv = tax ? (taxInt ? pick("taxDiv") : pk.foreignTaxPaid) : 0;
    return {
      sales: pick("sales"), services: pick("services"), rents: pick("rents"), gp: pk.guaranteedPayments,
      interest: interestP[i], divOrdinary: ordP[i], divQualified: qualP[i],
      st: pk.shortTermGain, lt: pk.longTermGain, s1231: pk.section1231Gain ?? 0,
      expenses: pick("expenses"), rentDep: pick("rentDep"), rentOther: pick("rentOther"), dep: pick("dep"), charity: pk.charitableCash,
      bizInt: interestCol(pick("bizInt"), i), invInt: interestCol(pk.investmentInterest, i), pasInt: interestCol(pick("pasInt"), i),
      ...(needAssets ? { assets: { total: pick("total"), foreign: pick("foreign"), domesticInvestment: pick("domestic"), rental: !!c.form8825 } } : {}),
      taxes: [rowDiv, r(pk.foreignTaxPaid - rowDiv)],
    };
  });
  const k3 = k3Base.map((b) => build(b, countries, rowsMeta, accrued));
  // The partnership's own figures are the partners' added up, cell by cell.
  const add = (f: (b: Base) => number) => r(k3Base.reduce((a, b) => a + f(b), 0));
  const pair = (f: (b: Base) => Pair): Pair => ({ us: add((b) => f(b).us), foreign: add((b) => f(b).foreign) });
  const cf = (f: (b: Base) => { c: number; f: number }) => ({ c: add((b) => f(b).c), f: add((b) => f(b).f) });
  const total: Base = {
    sales: add((b) => b.sales), services: add((b) => b.services), rents: add((b) => b.rents), gp: add((b) => b.gp),
    interest: pair((b) => b.interest), divOrdinary: pair((b) => b.divOrdinary), divQualified: pair((b) => b.divQualified),
    st: k.line8, lt: k.line9a, s1231: k.line10 ?? 0, expenses: add((b) => b.expenses), rentDep: add((b) => b.rentDep), rentOther: add((b) => b.rentOther),
    dep: add((b) => b.dep), charity: add((b) => b.charity), bizInt: cf((b) => b.bizInt), invInt: cf((b) => b.invInt), pasInt: cf((b) => b.pasInt),
    ...(needAssets ? { assets: { total: add((b) => b.assets!.total), foreign: add((b) => b.assets!.foreign), domesticInvestment: add((b) => b.assets!.domesticInvestment), rental: !!c.form8825 } } : {}),
    taxes: [add((b) => b.taxes[0]), add((b) => b.taxes[1])],
  };
  return { k2: build(total, countries, rowsMeta, accrued), k3 };
}

/** The notice the instructions require on each K-1 when an exception applies (the partner may still ask for a K-3). */
export function exceptionNotice(kind: "small" | "domestic", taxYear: number): string {
  const which = kind === "small" ? "small partnership filing exception" : "domestic filing exception";
  return `The partnership meets the ${which} for ${taxYear} and is not filing Schedule K-2 or providing Schedule K-3. `
    + `If you need Schedule K-3 to claim a foreign tax credit, ask the partnership for it within 1 month of its filing date.`;
}

/** Part I box 4: the statement of foreign taxes translated into U.S. dollars (attached to K-2 and each K-3). */
export function translationStatement(d: K2Data, accrued: boolean, taxYear: number) {
  return {
    id: "Part I, Box 4", title: "Foreign Tax Translation",
    lines: [{ label: accrued
      ? `Foreign taxes withheld at source, accrued and translated at the average exchange rate for ${taxYear} (section 986(a)(1)).`
      : "Foreign taxes withheld at source, paid and translated at the exchange rate on the date paid (section 986(a)(2)).", informational: true }],
    table: {
      columns: [
        { key: "desc", label: "Country and type of tax", width: 3 },
        { key: "paid", label: "Date withheld", width: 1.4 },
        { key: "foreign", label: "Foreign currency amount", width: 2 },
        { key: "rate", label: accrued ? `Units per US$ (${taxYear} average)` : "Units per US$", width: 1.6 },
        { key: "usd", label: "U.S. dollars", width: 1.6, money: true },
      ],
      rows: d.taxes.map((x) => ({
        desc: `${x.country} — ${x.type === "WHTD" ? "withholding on dividends" : "withholding on interest"}`,
        paid: x.paid, foreign: `${x.currency} ${x.foreignAmount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        rate: x.rate.toFixed(4), usd: x.amount,
      })),
      totals: { desc: "Total (Part III, Section 4, line 1)", usd: r(d.taxes.reduce((a, x) => a + x.amount, 0)) },
    },
  };
}
