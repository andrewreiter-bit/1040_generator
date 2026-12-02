/**
 * The Profiles screen's form, and how it maps to a JSON profile spec (src/faker/profile-spec.ts).
 * Empty boxes are left out of the spec; a range with only one end filled gets the field's own limit
 * for the other end. No imports, so the tests can load it directly.
 */

export const STATUSES = ["Single", "MFJ", "MFS", "HOH", "QSS"] as const;
export const STATUS_LABELS: Record<string, string> = {
  Single: "Single", MFJ: "Married filing jointly", MFS: "Married filing separately", HOH: "Head of household", QSS: "Qualifying surviving spouse",
};
export const INCOME: [string, string][] = [
  ["socialSecurity", "Social Security"], ["pension", "Pension or IRA distributions"], ["rental", "Rental property"],
  ["selfEmployment", "Self-employment (Schedule C)"], ["interest", "Interest"], ["dividends", "Dividends"],
  ["capitalGains", "Stock sales"], ["unemployment", "Unemployment"], ["gambling", "Gambling winnings"], ["k1", "Schedules K-1"],
];
export const FORMS: [string, string][] = [
  ["f1040sa", "Schedule A (itemized deductions)"], ["f1040sc", "Schedule C (business)"], ["f1040se", "Schedule E (rental, K-1s)"],
  ["f1040sd", "Schedule D (capital gains)"], ["f8863", "Form 8863 (education credits)"], ["f2441", "Form 2441 (child care)"],
  ["f8889", "Form 8889 (HSA)"], ["f8962", "Form 8962 (Marketplace insurance)"], ["fw2g", "Form W-2G (gambling)"],
  ["f1099r", "Form 1099-R (pensions, IRAs)"], ["f1098t", "Form 1098-T (tuition)"],
];

/** [lower, upper] limits used when only one end of a range is filled. */
const LIMITS = { children: [0, 10], age: [14, 110], wages: [0, 10_000_000], agi: [-10_000_000, 10_000_000], trades: [0, 200], k1s: [0, 40] } as const;
type RangeKey = keyof typeof LIMITS;

export interface SpecForm {
  name: string; description: string; base: string;
  filingStatus: string[]; income: string[]; forms: string[]; withoutForms: string[]; states: string;
  ranges: Record<RangeKey, [string, string]>;
  firstName: string; spouseFirstName: string; lastName: string;
  itemize: boolean; depreciation: boolean; estimatedPayments: boolean;
  maxAttempts?: number;
}

export const emptyForm = (): SpecForm => ({
  name: "", description: "", base: "original_random", filingStatus: [], income: [], forms: [], withoutForms: [], states: "",
  ranges: { children: ["", ""], age: ["", ""], wages: ["", ""], agi: ["", ""], trades: ["", ""], k1s: ["", ""] },
  firstName: "", spouseFirstName: "", lastName: "", itemize: false, depreciation: false, estimatedPayments: false,
});

function range(key: RangeKey, [lo, hi]: [string, string]): [number, number] | undefined {
  const num = (s: string) => Number(s.replace(/[$,\s]/g, "").replace(/k$/i, "000"));
  if (!lo.trim() && !hi.trim()) return undefined;
  return [lo.trim() ? num(lo) : LIMITS[key][0], hi.trim() ? num(hi) : LIMITS[key][1]];
}

export function toSpec(f: SpecForm): Record<string, any> {
  const spec: Record<string, any> = { name: f.name.trim() };
  if (f.description.trim()) spec.description = f.description.trim();
  if (f.base && f.base !== "original_random") spec.base = f.base;
  const match: Record<string, any> = {};
  if (f.filingStatus.length) match.filingStatus = f.filingStatus.length === 1 ? f.filingStatus[0] : f.filingStatus;
  for (const k of ["children", "age", "wages", "agi"] as const) { const r = range(k, f.ranges[k]); if (r) match[k] = r; }
  const states = f.states.split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
  if (states.length) match.state = states;
  if (f.forms.length) match.forms = f.forms;
  if (f.withoutForms.length) match.withoutForms = f.withoutForms;
  if (f.income.length) match.income = f.income;
  if (Object.keys(match).length) spec.match = match;
  const identity: Record<string, string> = {};
  if (f.firstName.trim()) identity.firstName = f.firstName.trim();
  if (f.spouseFirstName.trim()) identity.spouseFirstName = f.spouseFirstName.trim();
  if (f.lastName.trim()) identity.lastName = f.lastName.trim();
  if (Object.keys(identity).length) spec.identity = identity;
  const add: Record<string, any> = {};
  if (f.itemize) add.itemize = true;
  const trades = range("trades", f.ranges.trades); if (trades) add.trades = trades;
  if (f.depreciation) add.depreciation = true;
  const k1s = range("k1s", f.ranges.k1s); if (k1s) add.k1s = k1s;
  if (f.estimatedPayments) add.estimatedPayments = true;
  if (Object.keys(add).length) spec.add = add;
  if (f.maxAttempts && f.maxAttempts !== 500) spec.maxAttempts = f.maxAttempts;
  return spec;
}

export function fromSpec(spec: any): SpecForm {
  const f = emptyForm();
  const m = spec?.match ?? {}, a = spec?.add ?? {}, id = spec?.identity ?? {};
  const r = (v: unknown): [string, string] => (Array.isArray(v) ? [String(v[0]), String(v[1])] : ["", ""]);
  return {
    ...f, name: spec?.name ?? "", description: spec?.description ?? "", base: spec?.base ?? "original_random",
    filingStatus: m.filingStatus === undefined ? [] : [].concat(m.filingStatus), income: m.income ?? [], forms: m.forms ?? [],
    withoutForms: m.withoutForms ?? [], states: (m.state ?? []).join(", "),
    ranges: { children: r(m.children), age: r(m.age), wages: r(m.wages), agi: r(m.agi), trades: r(a.trades), k1s: r(a.k1s) },
    firstName: id.firstName ?? "", spouseFirstName: id.spouseFirstName ?? "", lastName: id.lastName ?? "",
    itemize: !!a.itemize, depreciation: !!a.depreciation, estimatedPayments: !!a.estimatedPayments, maxAttempts: spec?.maxAttempts,
  };
}
