/**
 * Depreciation and amortization reports, as tax software prints them behind Schedule E and Schedule C.
 * The assets are drawn from the household's seed so that this year's depreciation adds up exactly to
 * the amount already on the return (Schedule E line 18 per property, Schedule C line 13 per business).
 * Every asset was placed in service in an earlier year, so Form 4562 isn't required.
 *
 *   Rentals      residential rental property: 27.5-year straight line, mid-month convention; an
 *                improvement sometimes; land listed at its basis with no depreciation.
 *   Businesses   5- and 7-year MACRS property (200% declining balance, half-year convention), using the
 *                IRS percentage tables (Pub 946, Table A-1).
 */
import { scheduleEPropertyLabel } from "../fieldmaps/schedules-ae";
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer } from "../faker/taxpayer";
import { computeReturn } from "../tax/compute";
import { Statement, TableColumn } from "./statement-pages";

const round2 = (n: number) => Math.round(n * 100) / 100;
const MACRS: Record<5 | 7, number[]> = {
  5: [0.2, 0.32, 0.192, 0.1152, 0.1152, 0.0576],
  7: [0.1429, 0.2449, 0.1749, 0.1249, 0.0893, 0.0892, 0.0893, 0.0446],
};

export interface Asset {
  description: string;
  placedInService: string;
  cost: number;
  method: string;
  life: string;
  prior: number;
  current: number;
}

const COLUMNS: TableColumn[] = [
  { key: "description", label: "Description", width: 26 },
  { key: "placed", label: "Date placed in service", width: 11 },
  { key: "cost", label: "Cost or other basis", width: 13, money: true },
  { key: "method", label: "Method / convention", width: 12 },
  { key: "life", label: "Life", width: 6 },
  { key: "prior", label: "Prior depreciation", width: 13, money: true },
  { key: "current", label: "Current depreciation", width: 13, money: true },
  { key: "accum", label: "Accumulated", width: 13, money: true },
];

const dateOf = (y: number, m: number, d: number) => `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}/${y}`;

/** Residential rental assets whose current depreciation totals `total`. */
export function rentalAssets(t: FakeTaxpayer, index: number, total: number, address: string, commercial = false): Asset[] {
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 83 + index * 17);
  const y = t.taxYear;
  // Nonresidential real property (commercial) is 39-year; its improvements here are ones that stay 39-year property
  // (not interior qualified improvement property, which is 15-year).
  const life = commercial ? 39 : 27.5;
  const improve = f.datatype.boolean({ probability: 0.4 });
  const share = improve ? f.number.float({ min: 0.82, max: 0.95, fractionDigits: 3 }) : 1;
  const parts: Array<[string, number, number]> = [[commercial ? "Nonresidential rental building" : "Residential rental building", round2(total * share), f.number.int({ min: 3, max: 20 })]];
  if (improve) parts.push([f.helpers.arrayElement(commercial ? ["Roof replacement", "Exterior facade renovation", "Building enlargement", "Elevator modernization"] : ["Roof replacement", "Kitchen remodel", "HVAC system", "Bathroom renovation"]), round2(total - parts[0][1]), f.number.int({ min: 1, max: Math.max(1, parts[0][2] - 1) })]);
  const assets: Asset[] = parts.map(([description, current, yearsAgo]) => {
    const month = f.number.int({ min: 1, max: 12 });
    const cost = round2(current * life);
    // Mid-month: the first year gets (12 − month + 0.5) / 12 of a full year's depreciation.
    const prior = Math.min(round2(current * ((12 - month + 0.5) / 12) + current * (yearsAgo - 1)), round2(cost - current));
    return { description, placedInService: dateOf(y - yearsAgo, month, f.number.int({ min: 1, max: 28 })), cost, method: "SL / MM", life: String(life), prior, current };
  });
  const landCost = round2(assets[0].cost * f.number.float({ min: 0.15, max: 0.3, fractionDigits: 3 }));
  assets.push({ description: `Land — ${address.split(",")[0]}`, placedInService: assets[0].placedInService, cost: landCost, method: "Land", life: "—", prior: 0, current: 0 });
  return assets;
}

/** 5- and 7-year business assets whose current depreciation totals `total`. */
export function businessAssets(t: FakeTaxpayer, index: number, total: number): Asset[] {
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 89 + index * 19);
  const y = t.taxYear;
  const kinds: Array<[string, 5 | 7]> = [
    [f.helpers.arrayElement(["Computer equipment", "Laptop computers", "Office equipment", "Camera equipment"]), 5],
    [f.helpers.arrayElement(["Office furniture", "Shop equipment", "Display fixtures", "Tools and machinery"]), 7],
    [f.helpers.arrayElement(["Printer and copier", "Network equipment", "Point-of-sale system"]), 5],
  ];
  const n = f.number.int({ min: 1, max: 3 });
  const weights = Array.from({ length: n }, () => f.number.float({ min: 0.2, max: 1, fractionDigits: 3 }));
  const wsum = weights.reduce((a, b) => a + b, 0);
  let left = round2(total);
  return kinds.slice(0, n).map(([description, life], i) => {
    const current = i === n - 1 ? left : round2(total * (weights[i] / wsum));
    left = round2(left - current);
    const k = f.number.int({ min: 1, max: MACRS[life].length - 1 });   // this is recovery year k + 1
    const pct = MACRS[life][k];
    const cost = round2(current / pct);
    const prior = round2(cost * MACRS[life].slice(0, k).reduce((a, b) => a + b, 0));
    return { description, placedInService: dateOf(y - k, f.number.int({ min: 1, max: 12 }), f.number.int({ min: 1, max: 28 })), cost, method: "200DB / HY", life: `${life} yrs`, prior, current };
  });
}

const table = (assets: Asset[], flowsTo: string): Statement["table"] => ({
  columns: COLUMNS,
  rows: assets.map((a) => ({ description: a.description, placed: a.placedInService, cost: a.cost, method: a.method, life: a.life, prior: a.prior, current: a.current, accum: round2(a.prior + a.current) })),
  totals: { description: "Totals", cost: round2(assets.reduce((s, a) => s + a.cost, 0)), prior: round2(assets.reduce((s, a) => s + a.prior, 0)), current: round2(assets.reduce((s, a) => s + a.current, 0)), accum: round2(assets.reduce((s, a) => s + a.prior + a.current, 0)) },
  totalsFlowTo: flowsTo,
});

/** Depreciation reports behind Schedule E: one per property with depreciation. */
export function scheduleEDepreciation(t: FakeTaxpayer): Statement[] {
  const cols = computeReturn(t).scheduleE?.columns ?? [];
  return cols.flatMap((c, i) => {
    const total = c.expenseLines["18"] ?? 0;
    if (!total) return [];
    const letter = scheduleEPropertyLabel(i, cols.length);
    return [{ id: `DEPR-E-${String.fromCharCode(65 + i)}`, title: `Depreciation and Amortization Report — Schedule E, Property ${letter} (${c.property.address.split(",")[0]})`, lines: [], table: table(rentalAssets(t, i, total, c.property.address, c.property.propertyType === 4 || c.property.propertyType === 7), `Schedule E line 18, property ${letter}`) }];
  });
}

/** The depreciation report behind one Schedule C (its index among the return's Schedules C). */
export function scheduleCDepreciation(t: FakeTaxpayer, index: number): Statement[] {
  const c = computeReturn(t).scheduleC[index];
  const total = c?.expenseLines["13"] ?? 0;
  if (!c || !total) return [];
  const name = c.business.businessName || c.business.principalBusiness;
  return [{ id: `DEPR-C-${index + 1}`, title: `Depreciation and Amortization Report — Schedule C (${name})`, lines: [], table: table(businessAssets(t, index, total), "Schedule C line 13") }];
}
