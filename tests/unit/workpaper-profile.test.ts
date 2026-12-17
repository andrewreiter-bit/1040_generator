/**
 * Profiles for the Tax Workpaper Builder skill (src/workpaper/profile.ts). The skill itself lives outside
 * the repo, so these tests redo its AGI-level arithmetic on the profile (calc.py: interest, dividends,
 * capital gains, Schedule C line 31, rental net before Form 8582, retirement) and check it lands on our
 * return's lines.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeReturn } from "../../src/tax/compute";
import { loadProfile } from "../../src/faker/profiles";
import { compareWithSkill, toWorkpaperProfile } from "../../src/workpaper/profile";
import { dependentCareRate } from "../../src/tax/dependent-care";
import { DOCUMENT_ISSUE_TYPES, plantDocumentIssues } from "../../src/workpaper/plant";
import { fromWorkpaperProfile } from "../../src/workpaper/from-profile";

const PROFILES = ["original_random", "jordan_single", "rivera_mfj", "retired_single", "k1_investor"];
const SEEDS = Array.from({ length: 12 }, (_, i) => 100 + i);
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 0.02, `${what}: ${a} vs ${b}`);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const SSN = /^\d{3}-\d{2}-\d{4}$/;

function households() {
  const out: { name: string; seed: number; t: any; r: any; p: any; notCarried: string[] }[] = [];
  for (const name of PROFILES) {
    const make = loadProfile(name);
    for (const seed of SEEDS) {
      const t = make(seed, 2025);
      const r = computeReturn(t);
      const { profile, notCarried } = toWorkpaperProfile(t, r);
      out.push({ name, seed, t, r, p: profile, notCarried });
    }
  }
  return out;
}
const ALL = households();

test("household names, dates of birth and SSNs carry over, with preserve_ids", () => {
  const dobs = new Set<string>();   // children's month and day: spread over the year, not all one date
  for (const { name, seed, t, p } of ALL) {
    const at = `${name} seed ${seed}`;
    assert.equal(p.meta.preserve_ids, true);
    assert.equal(p.meta.tax_year, 2025);
    assert.match(p.meta.scenario_id, /^[A-Z]+-2025-\d+$/, at);
    assert.equal(p.household.taxpayer.ssn, t.ssn, at);
    assert.equal(p.household.dependents.length, t.dependents.length, at);
    for (const [i, d] of t.dependents.entries()) {
      assert.equal(p.household.dependents[i].ssn, d.ssn, at);
      const dob = p.household.dependents[i].dob;
      assert.match(dob, /^\d{4}-\d{2}-\d{2}$/, at);
      assert.equal(Number(dob.slice(0, 4)), d.birthYear, `${at}: ${dob} is in the birth year`);
      assert.ok(!Number.isNaN(Date.parse(dob)), `${at}: ${dob}`);
      dobs.add(dob.slice(5));
    }
    if (t.spouseSSN) assert.equal(p.household.spouse.ssn, t.spouseSSN, at);
    assert.match(p.household.taxpayer.dob, /^\d{4}-\d{2}-\d{2}$/, at);
    for (const w of p.w2) assert.ok(w.employer.ein && w.employer.city, at);
  }
  assert.ok(dobs.size >= 10, `children's birthdays: ${[...dobs].join(", ")}`);
});

test("every list item has an id unique in its section, and every issuer has an address", () => {
  for (const { name, seed, p } of ALL) {
    const at = `${name} seed ${seed}`;
    for (const [section, items] of Object.entries(p)) {
      if (!Array.isArray(items) || !items.length || typeof items[0] !== "object") continue;
      if (["client_notes", "communications", "planted_issues"].includes(section)) continue;
      const ids = (items as any[]).map((x) => x.id);
      assert.ok(ids.every(Boolean), `${at}: ${section} without ids`);
      assert.equal(new Set(ids).size, ids.length, `${at}: duplicate ids in ${section}`);
    }
    for (const x of [...p.f1099_int, ...p.f1099_div, ...p.f1099_r, ...p.f1099_g]) {
      assert.ok(x.payer.street && x.payer.city && x.payer.state && x.payer.zip, `${at}: ${x.id} payer address`);
    }
    for (const b of p.brokerage) assert.ok(b.broker.street && b.account, `${at}: ${b.id}`);
    for (const k of p.k1) assert.ok(k.entity.city && k.entity.state, `${at}: ${k.id} entity address`);
  }
});

test("sales: ISO dates whose holding period agrees with the term; basis null only when not reported", () => {
  let n = 0;
  for (const { name, seed, p } of ALL) {
    for (const b of p.brokerage) for (const s of b.sales) {
      n++;
      const days = (Date.parse(s.sold) - Date.parse(s.acquired)) / 86_400_000;
      assert.equal(s.term === "LT", days > 365, `${name} seed ${seed}: ${s.desc} ${s.acquired} → ${s.sold} ${s.term}`);
      assert.equal(s.basis === null, !s.covered);
      assert.ok(!s.wash || s.proceeds < s.basis_per_client, `${name} seed ${seed}: wash sale on a gain`);
    }
  }
  assert.ok(n > 100, `only ${n} sales checked`);
});

/** The skill's calc.py arithmetic for the lines a profile fully determines. */
function skillLines(p: any) {
  const k1 = (form: string, box: string) => sum(p.k1.filter((k: any) => k.form === form).map((k: any) => k.boxes[box] ?? 0));
  const interest = sum(p.f1099_int.map((d: any) => d.box1 + (d.box3 ?? 0))) + sum(p.brokerage.map((b: any) => (b.int?.box1 ?? 0) + (b.int?.box3 ?? 0)))
    + k1("1065", "5") + k1("1120S", "4") + k1("1041", "1");
  const ordinary = sum(p.f1099_div.map((d: any) => d.box1a)) + sum(p.brokerage.map((b: any) => b.div?.box1a ?? 0))
    + k1("1065", "6a") + k1("1120S", "5a") + k1("1041", "2a");
  const qualified = sum(p.f1099_div.map((d: any) => d.box1b)) + sum(p.brokerage.map((b: any) => b.div?.box1b ?? 0))
    + k1("1065", "6b") + k1("1120S", "5b") + k1("1041", "2b");
  const gains = sum(p.brokerage.flatMap((b: any) => b.sales.map((s: any) => s.proceeds - (s.basis ?? s.basis_per_client) + (s.wash ?? 0))))
    + k1("1065", "8") + k1("1065", "9a") + k1("1120S", "7") + k1("1120S", "8a") + k1("1041", "3") + k1("1041", "4a")
    + sum(p.brokerage.map((b: any) => b.div?.box2a ?? 0)) + sum(p.f1099_div.map((d: any) => d.box2a ?? 0))
    - (p.prior_year.capital_loss_carryover?.st ?? 0) - (p.prior_year.capital_loss_carryover?.lt ?? 0);
  const limit = p.household.filing_status === "MFS" ? 1500 : 3000;
  const scheduleC = p.schedule_c.map((sc: any) => {
    const e = sc.expenses;
    const gross = sum(sc.receipts_detail.map((x: any) => x.amount)) - sc.returns - sc.cogs + sc.other_income;
    const car = sc.vehicle ? sc.vehicle.business_miles * 0.70 : 0;
    const expenses = e.advertising + car + e.contract_labor + e.insurance + e.legal_professional + e.office + e.rent_other + e.repairs
      + e.supplies + e.taxes_licenses + e.travel + e.meals_total * 0.5 + e.utilities + e.wages + sum(e.other.map((o: any) => o.amount));
    const tentative = gross - expenses;
    const home = sc.home_office ? Math.min(Math.min(sc.home_office.sq_ft, 300) * 5, Math.max(tentative, 0)) : 0;
    return tentative - home;
  });
  // Depreciation from the rental's assets: buildings in service before this year, so a full year of straight line.
  const assetDepreciation = (ids: string[] = []) => sum(ids.map((aid) => {
    const a = p.fixed_assets.find((x: any) => x.id === aid);
    return Math.round(((a.cost - a.land) / a.life) * 100) / 100;
  }));
  const rentalNet = p.rentals.map((re: any) => {
    const e = re.expenses;
    return re.rents - (e.insurance + e.management_fees + e.mortgage_interest + e.repairs + e.taxes + e.utilities
      + assetDepreciation(re.assets) + sum(e.other.map((o: any) => o.amount)));
  });
  const taxable = (ira: boolean) => sum(p.f1099_r.filter((d: any) => d.ira_sep_simple === ira)
    .map((d: any) => (["G", "H"].includes(d.box7) ? 0 : d.box2b_not_determined ? d.box1 : d.box2a)));
  const capital = gains >= 0 ? gains : Math.max(gains, -limit);
  const fs = p.household.filing_status;
  // Lines 8–11 (calc.py), for households with no K-1s and no rental loss (so Form 8582 doesn't limit anything)
  const wages = sum(p.w2.map((w: any) => w.box1));
  const line8 = sum(scheduleC) + sum(rentalNet);
  const otherIncome = wages + interest + ordinary + taxable(true) + taxable(false) + capital + line8;
  const ss = sum(p.ssa1099.map((x: any) => x.box5));
  let taxableSs = 0;
  if (ss) {
    const [b1, b2] = fs === "MFJ" ? [32000, 44000] : fs === "MFS" ? [0, 0] : [25000, 34000];
    const prov = otherIncome + 0.5 * ss;
    if (prov > b1) {
      const t1 = Math.min(0.5 * (prov - b1), 0.5 * (b2 - b1));
      taxableSs = prov > b2 ? Math.min(0.85 * ss, t1 + 0.85 * Math.max(0, prov - b2)) : Math.min(0.5 * ss, 0.5 * (prov - b1));
    }
  }
  const total = otherIncome + taxableSs;
  let halfSe = 0;
  for (const who of fs === "MFJ" ? ["taxpayer", "spouse"] : ["taxpayer"]) {
    // Schedule C profit, plus a general partner's K-1 box 14 code A.
    const se = sum(p.schedule_c.map((sc: any, i: number) => (sc.owner === who ? scheduleC[i] : 0)))
      + sum(p.k1.filter((k: any) => k.owner === who && k.form === "1065" && k.partner_type === "general")
        .flatMap((k: any) => (k.coded?.["14"] ?? []).filter((x: any) => x.code === "A").map((x: any) => x.amount)));
    const net = se * 0.9235;
    if (se <= 0 || net < 400) continue;
    const w2ss = sum(p.w2.filter((w: any) => w.owner === who).map((w: any) => w.box3 + (w.box7 ?? 0)));
    const tax = Math.round((Math.max(0, Math.min(net, 176100 - w2ss)) * 0.124 + net * 0.029) * 100) / 100;
    halfSe += Math.round((tax / 2) * 100) / 100;
  }
  const loanInterest = sum(p.f1098_e.map((x: any) => x.box1));
  let sli = 0;
  if (loanInterest) {
    const [lo, hi] = fs === "MFJ" ? [170000, 200000] : [85000, 100000];
    const magi = total - halfSe;
    sli = Math.min(loanInterest, 2500) * (1 - (magi <= lo ? 0 : magi >= hi ? 1 : (magi - lo) / (hi - lo)));
  }
  const withheld1099 = sum([...p.f1099_r, ...p.f1099_int, ...p.f1099_div, ...p.f1099_g].map((x: any) => x.box4 ?? 0)) + sum(p.ssa1099.map((x: any) => x.box6));
  return {
    interest, ordinary, qualified, capital, scheduleC, rentalNet, ira: taxable(true), pension: taxable(false), halfSe,
    line6b: taxableSs, line8, line9: total, line10: halfSe + sli, line11: total - halfSe - sli,
    line25a: sum(p.w2.map((w: any) => w.box2)), line25b: withheld1099,
    // As calc.py: a payment applied to another year isn't on line 26.
    line26: sum(p.estimated_payments.federal.filter((e: any) => Number(e.applied_year ?? p.meta.tax_year) === p.meta.tax_year).map((e: any) => e.amount)),
  };
}

/** Notes that don't touch any line through AGI or the payments. */
const AGI_NEUTRAL = /Form 2441|Schedule A|Incentive stock options|Numbers the skill will replace|Household SSNs|IRA basis/;

test("the skill's arithmetic on the profile reproduces our lines through AGI and the payments", () => {
  let checked = 0, full = 0;
  for (const { name, seed, t, r, p, notCarried } of ALL) {
    const at = `${name} seed ${seed}`;
    const s = skillLines(p);
    near(s.interest, r.taxableInterest, `${at} interest`);
    near(s.ordinary, r.ordinaryDividends, `${at} ordinary dividends`);
    near(s.qualified, r.qualifiedDividends, `${at} qualified dividends`);
    if (!notCarried.some((x) => /market discount|section 1231/.test(x))) near(s.capital, r.capitalGain, `${at} capital gain`);
    s.scheduleC.forEach((v: number, i: number) => near(v, r.scheduleC[i].netProfit, `${at} Schedule C ${i + 1}`));
    s.rentalNet.forEach((v: number, i: number) => near(v, r.scheduleE.columns[i].net, `${at} rental ${i + 1}`));
    if (!t.form8606) { near(s.ira, r.retirement.line4b, `${at} line 4b`); near(s.pension, p.return_targets["1040.5b"], `${at} line 5b`); }
    // Our line 5b plus any code 3 disability pension, which we report as wages on line 1h.
    near(p.return_targets["1040.5b"], r.retirement.line5b + r.otherEarnedIncome, `${at} 5b target`);
    // The deductible half of SE tax, from Schedule C and K-1 box 14A alike.
    if (s.scheduleC.every((v: number, i: number) => Math.abs(v - r.scheduleC[i].netProfit) <= 0.01)) near(s.halfSe, r.schedule1.seTaxDeduction ?? 0, `${at} half SE tax`);
    const fullyCarried = notCarried.every((x) => AGI_NEUTRAL.test(x)) && !p.k1.length && s.rentalNet.every((v: number) => v >= 0);
    if (fullyCarried) {
      for (const [line, ours] of [["line6b", r.socialSecurity.taxable], ["line8", r.additionalIncome], ["line9", r.totalIncome],
        ["line10", r.adjustments], ["line11", r.agi], ["line25a", r.w2Withholding], ["line25b", r.form1099Withholding],
        ["line26", r.estimatedPayments]] as const) {
        // Within $1, as the skill's Return target check: the student loan worksheet rounds its phase-out
        // fraction to three places (line 7) where calc.py doesn't.
        assert.ok(Math.abs((s as any)[line] - ours) <= 1, `${at} ${line}: ${(s as any)[line]} vs ${ours}`);
      }
      full++;
    }
    near(p.return_targets["1040.11"], r.agi, `${at} AGI target`);
    near(p.return_targets["1040.1a"], sum(t.w2Records.map((w: any) => w.wages)), `${at} wages target`);
    checked++;
  }
  assert.equal(checked, PROFILES.length * SEEDS.length);
  assert.ok(full >= 20, `only ${full} households checked through AGI`);
});

test("supporting documents: a Form 1098 for rental mortgage interest, a depreciation schedule, and noncovered basis", () => {
  let rentals = 0, notes = 0;
  for (const { name, seed, t, p } of ALL) {
    const at = `${name} seed ${seed}`;
    (t.rentals ?? []).forEach((prop: any, i: number) => {
      const re = p.rentals[i];
      rentals++;
      const f1098 = p.f1098.filter((m: any) => m.rental === re.id);
      assert.equal(f1098.length, prop.expenses.mortgageInterest ? 1 : 0, `${at}: ${re.id} Form 1098`);
      if (f1098.length) {
        assert.equal(f1098[0].box1, re.expenses.mortgage_interest, `${at}: 1098 box 1 = the ledger's interest`);
        assert.equal(f1098[0].use, "rental");
      }
      for (const aid of re.assets ?? []) {
        const a = p.fixed_assets.find((x: any) => x.id === aid);
        assert.ok(a && a.activity === re.id && a.method === "SL" && a.convention === "MM", `${at}: ${aid}`);
        assert.ok(Number(a.placed_in_service.slice(0, 4)) < 2025, `${at}: ${aid} in service before the tax year`);
        near(Math.round(((a.cost - a.land) / a.life) * 100) / 100, prop.expenses.depreciation, `${at}: ${aid} depreciation`);
      }
      assert.ok(!re.expenses.other.some((o: any) => /Depreciation/.test(o.desc)), `${at}: depreciation listed twice`);
    });
    const noncovered = p.brokerage.flatMap((b: any) => b.sales.filter((x: any) => x.basis === null));
    assert.equal(p.client_notes.length, noncovered.length, `${at}: one basis note per noncovered sale`);
    for (const n of p.client_notes) assert.ok(!/shares of [\d.,]+ sh /i.test(n), `${at}: share count said twice: ${n}`);
    notes += noncovered.length;
  }
  assert.ok(rentals >= 3 && notes >= 5, `${rentals} rentals, ${notes} basis notes`);
});

test("inputs the skill can't hold are named, not dropped silently", () => {
  const held = ALL.find((h) => h.t.itemized || h.t.hsa);
  assert.ok(held, "no household with itemized deductions or an HSA");
  assert.ok(held.notCarried.some((x) => /Schedule A|Form 8889/.test(x)));
  assert.ok(held.p.meta.notes.includes("Not carried"));
  // Child care is carried now (dependent_care), so it isn't listed.
  for (const h of ALL.filter((x) => x.t.dependentCare && !x.t.dependentCare.priorYearExpensesPaid && !x.r.otherEarnedIncome)) {
    assert.ok(h.p.dependent_care && !h.notCarried.some((x) => /Form 2441/.test(x)), `${h.name} seed ${h.seed}`);
  }
  const k1 = ALL.find((h) => h.t.k1s?.some((k: any) => k.guaranteedPayments));
  if (k1) assert.ok(k1.notCarried.some((x) => /guaranteed payments/.test(x)));
});

test("compareWithSkill: ties within $1, as the skill's own Return target check; a missing line counts as 0", () => {
  const rows = compareWithSkill({ "1040.11": 1000, "1040.7": 0, "1040.2b": 50 },
    { lines: { "1040.11": { amount: 1000.6 }, "1040.2b": { amount: 48 } } });
  assert.deepEqual(rows.map((r) => [r.key, r.skill, r.ties]), [["1040.11", 1000.6, true], ["1040.7", null, true], ["1040.2b", 48, false]]);
});

test("planted document issues are traps: the skill's arithmetic gives the same lines, and the targets don't move", () => {
  const seen = new Set<string>();
  for (const { name, seed, p } of ALL) {
    const at = `${name} seed ${seed}`;
    const planted = JSON.parse(JSON.stringify(p));
    const { planted: issues } = plantDocumentIssues(planted, { types: [...DOCUMENT_ISSUE_TYPES] });
    issues.forEach((x) => seen.add(x.type));
    assert.deepEqual(planted.return_targets, p.return_targets, at);
    const before = skillLines(p), after = skillLines(planted);
    for (const k of Object.keys(before) as (keyof typeof before)[]) {
      const [x, y] = [[before[k]].flat() as number[], [after[k]].flat() as number[]];
      assert.equal(y.length, x.length, `${at} ${String(k)}`);
      x.forEach((v, i) => near(y[i], v, `${at} ${String(k)}`));
    }
    assert.equal(planted.planted_issues.length, issues.length, at);
  }
  assert.deepEqual([...seen].sort(), [...DOCUMENT_ISSUE_TYPES].sort(), "every type planted somewhere");
});

/**
 * Form 2441 Part II as the skill's calc.py computes it from `dependent_care`: qualifying persons are
 * dependents under 13 at year end (by year of birth) or disabled; earned income is W-2 box 1 plus Schedule C
 * line 31 and a general partner's K-1 box 14A, less the half-SE deduction; the rate steps down with AGI
 * (2025: 35% to 20% over $15,000; 2026 on: 50% to 35% over $15,000, then to 20% over $75,000, $150,000 joint).
 */
function skill2441(p: any, agi: number, halfSe: Record<string, number>) {
  const year = p.meta.tax_year, joint = p.household.filing_status === "MFJ";
  const deps = p.household.dependents;
  const qualifies = (i: number) => !!deps[i] && (year - Number(String(deps[i].dob).slice(0, 4)) < 13 || !!deps[i].disabled);
  const persons = p.dependent_care.expenses.filter((e: any) => e.amount > 0 && qualifies(e.dependent));
  const line3 = Math.min(sum(persons.map((e: any) => e.amount)), persons.length >= 2 ? 6000 : 3000);
  const earned = (who: string) => Math.max(0,
    sum(p.w2.filter((w: any) => w.owner === who).map((w: any) => w.box1))
    + sum(p.schedule_c.filter((s: any) => s.owner === who).map((s: any) => s._line31))
    + sum(p.k1.filter((k: any) => k.owner === who && k.form === "1065" && k.partner_type === "general")
      .flatMap((k: any) => (k.coded?.["14"] ?? []).filter((x: any) => x.code === "A").map((x: any) => x.amount)))
    - (halfSe[who] ?? 0));
  const line4 = earned("taxpayer"), line5 = joint ? earned("spouse") : line4;
  const line6 = Math.min(line3, line4, line5);
  const steps = (over: number, per: number) => (over > 0 ? Math.ceil(over / per) : 0);
  const rate = year < 2026 ? Math.max(20, 35 - steps(agi - 15000, 2000))
    : Math.max(20, Math.max(35, 50 - steps(agi - 15000, 2000)) - steps(agi - (joint ? 150000 : 75000), joint ? 4000 : 2000));
  return { line3, line4, line5, line6, rate: rate / 100, line9a: Math.round(line6 * rate) / 100 };
}

test("Form 2441: the skill's arithmetic on dependent_care gives our lines 3 to 9a, in 2025 and 2026", () => {
  let checked = 0;
  const years = new Set<number>();
  for (const year of [2025, 2026]) {
    for (const name of PROFILES) {
      for (const seed of Array.from({ length: 30 }, (_, i) => 100 + i)) {
        const t = loadProfile(name)(seed, year);
        const r = computeReturn(t);
        const { profile: p, notCarried } = toWorkpaperProfile(t, r);
        if (!r.form2441) continue;
        const at = `${name} ${year} seed ${seed}`;
        assert.ok(p.dependent_care, `${at}: no dependent_care`);
        if (notCarried.some((x) => /Form 2441/.test(x))) continue;
        // Schedule C line 31 and the half-SE deduction already tie (tested above); use ours for them here.
        p.schedule_c.forEach((s: any, i: number) => { s._line31 = r.scheduleC[i].netProfit; });
        const halfSe = Object.fromEntries((r.scheduleSE ?? []).map((s: any) => [s.owner === "spouse" ? "spouse" : "taxpayer", s.deduction]));
        const s = skill2441(p, r.agi, halfSe);
        for (const l of ["3", "4", "5", "6", "9a"] as const) {
          near((s as any)[`line${l}`], r.form2441[`line${l}`], `${at} line ${l}`);
          near(p.return_targets[`2441.${l}`], r.form2441[`line${l}`], `${at} 2441.${l} target`);
        }
        checked++;
        years.add(year);
      }
    }
  }
  assert.ok(checked >= 10, `only ${checked} households with Form 2441`);
  assert.deepEqual([...years].sort(), [2025, 2026]);
});

test("Form 2441 rate: the skill's table matches ours at every AGI step, 2025 and 2026, joint or not", () => {
  const p = (year: number, fs: string) => ({ meta: { tax_year: year }, household: { filing_status: fs, dependents: [] }, dependent_care: { expenses: [] }, w2: [], schedule_c: [], k1: [] });
  for (const year of [2025, 2026]) for (const fs of ["S", "MFJ"]) for (let agi = 0; agi <= 260000; agi += 250) {
    assert.equal(skill2441(p(year, fs), agi, {}).rate, dependentCareRate(agi, year, fs === "MFJ"), `${year} ${fs} AGI ${agi}`);
  }
});

test("PTP K-1s: § 199A line marked PTP, units sold as box 20 code AB and a sales-schedule footnote, item L footing, final K-1", () => {
  const make = loadProfile("k1_investor");
  let sales = 0, entire = 0, ptps = 0;
  for (const seed of [4, 8, 9, 46, 92, 477]) {
    const t = make(seed, 2025), r = computeReturn(t);
    const { profile: p, notCarried } = toWorkpaperProfile(t, r);
    (t.k1s ?? []).forEach((k: any, i: number) => {
      const out = p.k1[i], at = `seed ${seed} ${k.entityName}`;
      assert.equal(out.entity.name, k.entityName, at);
      if (out.capital) near(out.capital.beginning + out.capital.contributed + out.capital.current_year + out.capital.other - out.capital.withdrawals, out.capital.ending, `${at}: item L foots`);
      if (!k.ptp) return;
      ptps++;
      const q = out.statement.sec199a;
      assert.equal(q.length, 1, at);
      assert.equal(q[0].ptp, true, at);
      assert.equal(q[0].w2_wages, 0, at);
      near(q[0].ordinary, k.ordinaryIncome + (k.ptpSale?.section751Gain ?? 0), `${at}: § 199A PTP income`);
      assert.equal(out.final, !!k.ptpSale?.entire, `${at}: final K-1`);
      const ab = (out.coded["20"] ?? []).filter((x: any) => x.code === "AB");
      if (!k.ptpSale) { assert.equal(ab.length, 0, at); assert.equal(out.statement.footnotes, undefined, at); return; }
      sales++; if (k.ptpSale.entire) entire++;
      const s = k.ptpSale;
      if (s.section751Gain) {
        assert.equal(ab.length, 1, at);
        near(ab[0].amount, s.section751Gain, `${at}: 20AB`);
        near(out.statement.code_detail["20AB"][0].amount, s.section751Gain, `${at}: 20AB detail`);
      }
      const note: string = out.statement.footnotes[0];
      const capital = s.proceeds - s.adjustedBasis - s.section751Gain;
      for (const v of [s.proceeds, s.cost, s.adjustedBasis, s.section751Gain, Math.abs(capital), Math.abs(s.cost - s.adjustedBasis - s.section751Gain)])
        assert.ok(note.includes(v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })), `${at}: ${v} in "${note}"`);
      assert.equal(note.includes("unrecaptured section 1250 gain"), !!s.unrecaptured1250Gain, at);
      // Liabilities: the year-end ones (the skill fills only item K's ending column).
      if (k.liabilitiesEnding) near(out.liabilities.nonrecourse, k.liabilitiesEnding.nonrecourse, `${at}: item K year-end`);
      // The 1099-B stays at the broker's basis, the original cost.
      const b = p.brokerage.flatMap((x: any) => x.sales).find((x: any) => x.sold === `${s.dateSold.slice(6)}-${s.dateSold.slice(0, 2)}-${s.dateSold.slice(3, 5)}` && x.proceeds === s.proceeds);
      assert.ok(b, `${at}: 1099-B sale`);
      near(b.basis, s.cost, `${at}: broker's basis`);
      assert.ok(notCarried.some((x) => /PTP units sold/.test(x)), at);
    });
    // Back from the profile: a PTP stays a PTP (no § 199A trade or business), and box 20 AB is named as not carried.
    const back = fromWorkpaperProfile(JSON.parse(JSON.stringify(p)));
    (t.k1s ?? []).forEach((k: any, i: number) => {
      assert.equal(!!back.taxpayer.k1s![i].ptp, !!k.ptp, `seed ${seed} ${k.entityName}: ptp back`);
      if (k.ptp) assert.equal(back.taxpayer.k1s![i].qbi, undefined);
      if (k.capitalAccount?.other) near(back.taxpayer.k1s![i].capitalAccount!.other!, k.capitalAccount.other, "item L other back");
    });
    if (t.k1s?.some((k: any) => k.ptpSale?.section751Gain)) assert.ok(back.notCarried.some((x) => /code AB/.test(x)), `seed ${seed}`);
  }
  assert.ok(sales >= 6 && entire >= 3 && ptps > sales, `${sales} sales, ${entire} entire, ${ptps} PTP K-1s`);
});
