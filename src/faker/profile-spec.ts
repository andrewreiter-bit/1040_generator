/**
 * Profile specs: describe a household in JSON instead of writing a TypeScript profile.
 *
 *   profiles/<name>.json   →   `fill --profile <name>`, `validate --profiles <name>`, `profile:preview <name>`
 *
 * A spec is applied in three steps, each of which keeps the household consistent:
 *
 *   1. pick    draw households from a base profile (default the random one) and keep the first that
 *              matches `match` (filing status, children, age, state, wages, AGI, forms). Candidates for
 *              seed s are tried in a fixed order, so the same seed always gives the same household.
 *   2. adjust  override fields that are safe to change afterwards (`identity`: names). Children
 *              and a joint spouse who carried the family surname keep carrying it.
 *   3. add     layer on add-ons that draw from their own seeded streams (`add`: itemize, K-1s), so
 *              nothing else in the household moves.
 *
 * Example:
 *   {
 *     "name": "young_family_ca",
 *     "description": "Married couple in California with two or three kids and a side business",
 *     "match": { "filingStatus": "MFJ", "children": [2, 3], "state": ["CA"], "wages": [90000, 180000], "forms": ["f1040sc"] },
 *     "identity": { "lastName": "Nguyen" },
 *     "add": { "itemize": true }
 *   }
 */
import fs from "fs";
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer, FilingStatus } from "./taxpayer";
import { forceItemized } from "./extras";
import { K1_FIRST_YEAR, addOwnerW2s, addRealEstateProfessional, addSection1231Lookback, drawK1s, addPtps } from "./k1";
import { addPtpSales } from "./ptp-sale";
import { addBusinessDepreciation, addEstimatedPayments, addTrades } from "./trades";
import { computeReturn } from "../tax/compute";
import { addRentalQbi } from "../entity/rental-qbi";
import { addSection199aDividends } from "./reit-dividends";
import { addScheduleEQbi } from "./landlord";
import { addSelfRental } from "./self-rental";
import { documentsFor } from "../tax/documents";
import { getForm } from "../registry/forms";

type Range = [number, number];

export interface ProfileSpec {
  name: string;
  description?: string;
  /** Profile to draw candidates from (a .ts profile or another spec). Default "original_random". */
  base?: string;
  match?: {
    filingStatus?: FilingStatus | FilingStatus[];
    /** Dependents who are the filer's child, stepchild or foster child. */
    children?: Range;
    /** All dependents. */
    dependents?: Range;
    /** The primary filer's age at year end. */
    age?: Range;
    state?: string[];
    /** Total W-2 box 1 wages on the household (both spouses). */
    wages?: Range;
    /** Form 1040 line 11. */
    agi?: Range;
    /** Forms the return must include (e.g. "f1040sc", "f1099int", "f8863"). */
    forms?: string[];
    /** Forms the return must not include. */
    withoutForms?: string[];
    /** Kinds of income the household must have (see INCOME_TYPES), e.g. ["socialSecurity", "rental"]. */
    income?: IncomeType[];
  };
  identity?: {
    firstName?: string;
    lastName?: string;
    spouseFirstName?: string;
  };
  add?: {
    /** Every return itemizes (Schedule A), as FORCE_ITEMIZE=1 does. */
    itemize?: boolean;
    /** This many Schedules K-1, [min, max] (2025 and later), plus owner W-2s for S corporations. */
    k1s?: Range;
    /** Replace the household's stock sales with this many trades on consolidated broker statements. */
    trades?: Range;
    /** Give each Schedule C business a depreciation deduction (line 13), moved from its other expenses. */
    depreciation?: boolean;
    /** Quarterly estimated tax payments covering roughly what would otherwise be due (1040 line 26). Applied last. */
    estimatedPayments?: boolean;
  };
  /** Candidates to try per household before giving up. Default 500. */
  maxAttempts?: number;
}

const STATUSES: FilingStatus[] = ["Single", "MFJ", "MFS", "HOH", "QSS"];

/** `match.income`: kinds of income, checked on the household (spouse items count only on a joint return). */
export const INCOME_TYPES = {
  socialSecurity: (t: FakeTaxpayer) => !!t.ssa1099s?.length,
  pension: (t: FakeTaxpayer) => !!t.retirement1099Rs?.length,
  rental: (t: FakeTaxpayer) => !!t.rentals?.length,
  selfEmployment: (t: FakeTaxpayer) => !!t.scheduleCs?.length,
  interest: (t: FakeTaxpayer) => t.interest1099s.length > 0,
  dividends: (t: FakeTaxpayer) => t.dividend1099s.length > 0,
  capitalGains: (t: FakeTaxpayer) => !!t.capitalSales?.length,
  unemployment: (t: FakeTaxpayer) => !!t.unemployment1099Gs?.length,
  gambling: (t: FakeTaxpayer) => !!t.gamblingWinnings?.length,
  k1: (t: FakeTaxpayer) => !!t.k1s?.length,
} as const;
export type IncomeType = keyof typeof INCOME_TYPES;
const CHILD = new Set(["Child", "Stepchild", "Foster child"]);

/** Readable problems with a spec (empty when it's valid). */
export function validateSpec(raw: unknown, file = "spec"): string[] {
  const errs: string[] = [];
  const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
  if (!isObj(raw)) return [`${file}: must be a JSON object`];
  const known = (obj: Record<string, unknown>, keys: string[], where: string) =>
    Object.keys(obj).filter((k) => !keys.includes(k)).forEach((k) => errs.push(`${where}: unknown field "${k}" (expected one of ${keys.join(", ")})`));
  const range = (v: unknown, where: string, lo = 0, hi = Infinity) => {
    if (v === undefined) return;
    if (!Array.isArray(v) || v.length !== 2 || !v.every((n) => typeof n === "number" && Number.isFinite(n)) || v[0] > v[1]) {
      errs.push(`${where}: must be [min, max] with min ≤ max`); return;
    }
    if (v[0] < lo || v[1] > hi) errs.push(`${where}: must be within ${lo}–${hi === Infinity ? "∞" : hi}`);
  };
  known(raw, ["name", "description", "base", "match", "identity", "add", "maxAttempts"], file);
  if (typeof raw.name !== "string" || !/^[a-z0-9_]+$/.test(raw.name)) errs.push(`${file}: "name" must be lowercase letters, digits and underscores`);
  if (raw.description !== undefined && typeof raw.description !== "string") errs.push(`${file}: "description" must be text`);
  if (raw.base !== undefined && typeof raw.base !== "string") errs.push(`${file}: "base" must be a profile name`);
  if (raw.maxAttempts !== undefined && (typeof raw.maxAttempts !== "number" || raw.maxAttempts < 1 || raw.maxAttempts > 20000)) errs.push(`${file}: "maxAttempts" must be 1–20000`);
  if (raw.match !== undefined) {
    if (!isObj(raw.match)) errs.push(`${file}: "match" must be an object`);
    else {
      const m = raw.match;
      known(m, ["filingStatus", "children", "dependents", "age", "state", "wages", "agi", "forms", "withoutForms", "income"], `${file} match`);
      if (m.income !== undefined) {
        if (!Array.isArray(m.income)) errs.push(`${file} match.income: must be a list, e.g. ["socialSecurity", "rental"]`);
        else m.income.filter((x) => !(String(x) in INCOME_TYPES)).forEach((x) => errs.push(`${file} match.income: "${x}" isn't one of ${Object.keys(INCOME_TYPES).join(", ")}`));
      }
      const fs_ = Array.isArray(m.filingStatus) ? m.filingStatus : m.filingStatus === undefined ? [] : [m.filingStatus];
      fs_.filter((s) => !STATUSES.includes(s as FilingStatus)).forEach((s) => errs.push(`${file} match.filingStatus: "${s}" isn't one of ${STATUSES.join(", ")}`));
      range(m.children, `${file} match.children`, 0, 10);
      range(m.dependents, `${file} match.dependents`, 0, 10);
      range(m.age, `${file} match.age`, 14, 110);
      range(m.wages, `${file} match.wages`);
      range(m.agi, `${file} match.agi`, -Infinity);
      if (m.state !== undefined && (!Array.isArray(m.state) || !m.state.every((s) => typeof s === "string" && /^[A-Z]{2}$/.test(s)))) errs.push(`${file} match.state: must be a list of 2-letter state codes, e.g. ["CA", "NY"]`);
      for (const key of ["forms", "withoutForms"] as const) {
        const list = m[key];
        if (list === undefined) continue;
        if (!Array.isArray(list) || !list.every((x) => typeof x === "string")) { errs.push(`${file} match.${key}: must be a list of form IDs`); continue; }
        for (const id of list) { try { getForm(id as string); } catch { errs.push(`${file} match.${key}: no form "${id}" (form IDs look like "f1040sc", "fw2", "f1099int")`); } }
      }
    }
  }
  if (raw.identity !== undefined) {
    if (!isObj(raw.identity)) errs.push(`${file}: "identity" must be an object`);
    else {
      known(raw.identity, ["firstName", "lastName", "spouseFirstName"], `${file} identity`);
      for (const [k, v] of Object.entries(raw.identity)) if (typeof v !== "string" || !v.trim()) errs.push(`${file} identity.${k}: must be non-empty text`);
    }
  }
  if (raw.add !== undefined) {
    if (!isObj(raw.add)) errs.push(`${file}: "add" must be an object`);
    else {
      known(raw.add, ["itemize", "k1s", "trades", "depreciation", "estimatedPayments"], `${file} add`);
      range(raw.add.trades, `${file} add.trades`, 0, 200);
      if (raw.add.estimatedPayments !== undefined && typeof raw.add.estimatedPayments !== "boolean") errs.push(`${file} add.estimatedPayments: must be true or false`);
      if (raw.add.depreciation !== undefined && typeof raw.add.depreciation !== "boolean") errs.push(`${file} add.depreciation: must be true or false`);
      if (raw.add.itemize !== undefined && typeof raw.add.itemize !== "boolean") errs.push(`${file} add.itemize: must be true or false`);
      range(raw.add.k1s, `${file} add.k1s`, 0, 40);
    }
  }
  return errs;
}

export function readSpec(file: string): ProfileSpec {
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { throw new Error(`${file}: not valid JSON (${(e as Error).message})`); }
  const errs = validateSpec(raw, file);
  if (errs.length) throw new Error(`Profile spec problems:\n  - ${errs.join("\n  - ")}`);
  return raw as ProfileSpec;
}

const inRange = (v: number, r?: Range) => !r || (v >= r[0] && v <= r[1]);

/** Why a household doesn't match (empty when it does). Cheap tests first; the return is figured last. */
export function mismatch(spec: ProfileSpec, t: FakeTaxpayer): string[] {
  const m = spec.match ?? {};
  const out: string[] = [];
  const statuses = m.filingStatus === undefined ? undefined : Array.isArray(m.filingStatus) ? m.filingStatus : [m.filingStatus];
  if (statuses && !statuses.includes(t.filingStatus)) out.push("filingStatus");
  if (!inRange(t.dependents.filter((d) => CHILD.has(d.relationship)).length, m.children)) out.push("children");
  if (!inRange(t.dependents.length, m.dependents)) out.push("dependents");
  if (m.age && !inRange(t.taxYear - Number(t.dateOfBirth.split("/")[2]), m.age)) out.push("age");
  if (m.state && !m.state.includes(t.state)) out.push("state");
  for (const kind of m.income ?? []) if (!INCOME_TYPES[kind](t)) out.push(`income:${kind}`);
  if (m.wages && !inRange(t.w2Records.filter((w) => w.employee !== "spouse" || t.filingStatus === "MFJ").reduce((a, w) => a + w.wages, 0), m.wages)) out.push("wages");
  if (out.length) return out;
  // computeReturn caches by object, and steps 2–3 still change the household, so the return-based
  // tests run on a shallow copy: nothing stale is left cached on the household itself.
  const probe: FakeTaxpayer = { ...t };
  if (m.agi && !inRange(computeReturn(probe).agi, m.agi)) out.push("agi");
  for (const id of m.forms ?? []) if (!documentsFor(id, probe).length) out.push(`forms:${id}`);
  for (const id of m.withoutForms ?? []) if (documentsFor(id, probe).length) out.push(`withoutForms:${id}`);
  return out;
}

/** Step 2: names. A spouse or child who carried the old family surname carries the new one. */
function adjust(spec: ProfileSpec, t: FakeTaxpayer): void {
  const id = spec.identity;
  if (!id) return;
  if (id.firstName) t.firstName = id.firstName;
  if (id.spouseFirstName && t.spouseFirstName) t.spouseFirstName = id.spouseFirstName;
  if (id.lastName) {
    const old = t.lastName;
    t.lastName = id.lastName;
    if (t.spouseLastName === old) t.spouseLastName = id.lastName;
    for (const d of t.dependents) if (d.lastName === old) d.lastName = id.lastName;
  }
}

/** Step 3: add-ons, each from its own seeded stream. */
function addOns(spec: ProfileSpec, t: FakeTaxpayer): void {
  if (spec.add?.itemize) forceItemized(t);
  if (spec.add?.trades) {
    const f = new Faker({ locale: [en] });
    f.seed(t.seed * 7919 + 67);
    const n = f.number.int({ min: spec.add.trades[0], max: spec.add.trades[1] });
    if (n) addTrades(t, n);
  }
  if (spec.add?.depreciation) addBusinessDepreciation(t);
  if (spec.add?.estimatedPayments) addEstimatedPayments(t);
  const k = spec.add?.k1s;
  if (k && t.taxYear >= K1_FIRST_YEAR && process.env.K1S !== "0") {
    const f = new Faker({ locale: [en] });
    f.seed(t.seed * 7919 + 61);
    t.w2Records = t.w2Records.filter((w) => !(t.k1s ?? []).some((x) => x.ein === w.employerEin));
    const n = f.number.int({ min: k[0], max: k[1] });
    t.k1s = n ? drawK1s(t, n) : undefined;
    addSelfRental(t);   // before anything that reads a K-1's ownership
    addPtps(t);
    addSection1231Lookback(t);
    addOwnerW2s(t);
    addRealEstateProfessional(t);
    addRentalQbi(t);
  }
  addPtpSales(t);   // after any trades and K-1s: links each PTP sale to its K-1 (draws new ones for new PTPs)
  addSection199aDividends(t);   // box 5 for any brokerage accounts added here
  addScheduleEQbi(t);           // a no-op once the base profile drew it
}

/**
 * How often base households match the spec. Samples at least `n` households (seeds well away from the
 * usual ones) and keeps going, up to `max`, until there are 10 matches, so rare specs still get a usable
 * estimate. Returns the conditions that rule out the most and a maxAttempts that makes a miss very
 * unlikely (about e^-8 per household).
 */
export function estimateMatch(spec: ProfileSpec, base: (seed?: number, year?: number) => FakeTaxpayer, n = 400, taxYear = 2025, max = 8000) {
  let hits = 0, sample = 0;
  const failed: Record<string, number> = {};
  while (sample < max && (sample < n || hits < 10)) {
    sample++;
    const why = mismatch(spec, base(900000 + sample, taxYear));
    if (!why.length) hits++;
    for (const w of why) failed[w] = (failed[w] ?? 0) + 1;
  }
  const rate = hits / sample;
  const top = Object.entries(failed).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, c]) => ({ condition: k, share: c / sample }));
  const recommendedMaxAttempts = hits ? Math.min(20000, Math.max(500, Math.ceil(8 / rate))) : 20000;
  return { rate, hits, sample, top, recommendedMaxAttempts };
}

export interface SpecResult { taxpayer: FakeTaxpayer; attempts: number; candidateSeed: number }

/**
 * A spec's household for seed `seed`: candidates are seed·10000 + 0, 1, 2, … from the base profile, and
 * the first that matches is kept. Its seed becomes `seed` again (the candidate's is in
 * profileCandidateSeed), so the add-ons and every recorded seed follow the seed that was asked for.
 */
export function specHousehold(spec: ProfileSpec, base: (seed?: number, year?: number) => FakeTaxpayer, seed: number | undefined, taxYear: number): SpecResult {
  const start = (seed ?? Math.floor(Math.random() * 100000)) * 10000;
  const max = spec.maxAttempts ?? 500;
  const seen: Record<string, number> = {};
  for (let i = 0; i < max; i++) {
    const t = base(start + i, taxYear);
    const why = mismatch(spec, t);
    if (!why.length) {
      // Keep the requested seed on the household (so the answer key's and manifest's seeds reproduce
      // it with this profile); the matched candidate is recorded for tracing.
      if (seed !== undefined) { t.profileCandidateSeed = t.seed; t.seed = seed; }
      adjust(spec, t);
      addOns(spec, t);
      return { taxpayer: t, attempts: i + 1, candidateSeed: start + i };
    }
    for (const w of why) seen[w] = (seen[w] ?? 0) + 1;
  }
  const top = Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} (${n} of ${max})`).join(", ");
  throw new Error(`Profile "${spec.name}": no household matched in ${max} tries for seed ${seed}, ${taxYear}. Most often failed: ${top}. Loosen "match" or raise "maxAttempts".`);
}
