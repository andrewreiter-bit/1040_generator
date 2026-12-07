/**
 * Tax engine: Form 1040 arithmetic holds for every profile, year and a spread of seeds, households are
 * reproducible from their seed, and the key 1040 lines match a stored snapshot (tests/golden).
 *
 * After an intended change to the engine or a profile, refresh the snapshot with
 *   UPDATE_GOLDEN=1 npm test
 * and review the diff of tests/golden/engine-summary.json.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { computeReturn } from "../../src/tax/compute";
import { listProfiles, loadProfile } from "../../src/faker/profiles";

const YEARS = [2023, 2024, 2025, 2026];
const SEEDS = Array.from({ length: 15 }, (_, i) => 1 + i * 37);
const PROFILES = ["(random)", ...listProfiles()];
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 0.011, `${what}: ${a} vs ${b}`);

for (const profile of PROFILES) {
  const create = loadProfile(profile === "(random)" ? undefined : profile);
  test(`1040 arithmetic holds: ${profile}`, () => {
    for (const year of YEARS) for (const seed of SEEDS) {
      const at = `${profile} ${year} seed ${seed}`;
      const r = computeReturn(create(seed, year));
      near(r.agi, r.totalIncome - r.adjustments, `${at} line 11 = 9 − 10`);
      near(r.taxableIncome, Math.max(0, r.agi - r.deduction - r.charitableDeduction - r.qbiDeduction - r.additionalDeductions), `${at} line 15 = 11 − 12e − 12f − 13 − 13b`);
      near(r.totalTax, r.taxAfterCredits + r.otherTaxes, `${at} line 24 = 22 + 23`);
      assert.ok(r.taxBeforeCredits >= r.tax - 0.011, `${at}: line 18 below line 16`);
      near(r.taxAfterCredits, Math.max(0, r.taxBeforeCredits - r.totalCredits), `${at} line 22 = 18 − 21`);
      assert.ok(r.refund === 0 || r.amountOwed === 0, `${at}: both a refund and an amount owed`);
      near(r.refund - r.amountOwed, r.totalPayments - r.totalTax, `${at} refund / owed = 33 − 24`);
      for (const [k, v] of Object.entries({ taxableIncome: r.taxableIncome, totalTax: r.totalTax, refund: r.refund, amountOwed: r.amountOwed })) {
        assert.ok(Number.isFinite(v) && v >= 0, `${at}: ${k} is ${v}`);
      }
    }
  });
}

test("the same seed gives the same household and return", () => {
  for (const profile of PROFILES) {
    const create = loadProfile(profile === "(random)" ? undefined : profile);
    for (const year of YEARS) {
      const a = create(4242, year);
      const b = create(4242, year);
      assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), `${profile} ${year} household`);
      assert.deepEqual(computeReturn(a), computeReturn(b), `${profile} ${year} return`);
    }
  }
});

test("child care providers are in the household's city, state and ZIP", () => {
  let providers = 0;
  for (const profile of PROFILES) {
    const create = loadProfile(profile === "(random)" ? undefined : profile);
    for (const year of YEARS) for (const seed of SEEDS) {
      const t = create(seed, year);
      for (const p of t.dependentCare?.providers ?? []) {
        assert.equal(p.city, `${t.city}, ${t.state} ${t.zipCode}`, `${profile} ${year} seed ${seed} ${p.name}`);
        providers++;
      }
    }
  }
  assert.ok(providers >= 20, `only ${providers} care providers drawn`);
});

test("filers are at least 18 when their oldest child was born", () => {
  let checked = 0;
  for (const profile of PROFILES) {
    const create = loadProfile(profile === "(random)" ? undefined : profile);
    for (const year of YEARS) for (const seed of SEEDS) {
      const t = create(seed, year);
      const kids = t.dependents.filter((d) => d.relationship === "Child" || d.relationship === "Stepchild");
      if (!kids.length) continue;
      const oldest = Math.min(...kids.map((d) => d.birthYear));
      for (const dob of [t.dateOfBirth, t.spouseDateOfBirth]) {
        if (!dob) continue;
        assert.ok(oldest - Number(dob.split("/")[2]) >= 18, `${profile} ${year} seed ${seed}: born ${dob}, oldest child ${oldest}`);
        checked++;
      }
    }
  }
  assert.ok(checked >= 50, `only ${checked} parents checked`);
});

test("W-2s withhold for the home state, and nothing for a state with no wage tax", () => {
  const { NO_WAGE_TAX_STATES } = require("../../src/faker/state-tax");
  let blank = 0, taxed = 0, elsewhere = 0;
  for (const profile of PROFILES) {
    const create = loadProfile(profile === "(random)" ? undefined : profile);
    for (const year of YEARS) for (const seed of SEEDS) {
      const t = create(seed, year);
      for (const w of t.w2Records) {
        const at = `${profile} ${year} seed ${seed} ${w.employerName} (${w.employerState}, home ${t.state})`;
        if (w.employerState !== t.state) elsewhere++;
        if (NO_WAGE_TAX_STATES.has(t.state)) {
          assert.ok(w.stateCode === "" && w.stateWages === 0 && w.stateWithheld === 0, at);
          blank++;
        } else if (w.stateCode) {
          assert.equal(w.stateCode, t.state, at);
          taxed++;
        }
      }
      for (const r of t.retirement1099Rs ?? []) {
        if (r.stateWithheld) assert.ok(!NO_WAGE_TAX_STATES.has(t.state), `${profile} ${year} seed ${seed}: 1099-R withholds for ${t.state}`);
      }
    }
  }
  assert.ok(blank >= 10 && taxed >= 100 && elsewhere >= 5, `${blank} blank, ${taxed} with state boxes, ${elsewhere} from another state`);
});

test("dependents are a son or daughter whose name fits", () => {
  const { relationshipLabel } = require("../../src/faker/relationship");
  const { en } = require("@faker-js/faker");
  const names = { female: new Set<string>(en.person.female_first_name), male: new Set<string>(en.person.male_first_name) };
  const seen: Record<string, number> = {};
  for (const profile of PROFILES) {
    const create = loadProfile(profile === "(random)" ? undefined : profile);
    for (const year of YEARS) for (const seed of SEEDS) {
      for (const d of create(seed, year).dependents) {
        const at = `${profile} ${year} seed ${seed} ${d.firstName}`;
        assert.ok(d.sex, `${at}: no sex`);
        const other = d.sex === "female" ? "male" : "female";
        assert.ok(!(names[other].has(d.firstName) && !names[d.sex as "female" | "male"].has(d.firstName)), `${at}: a ${other} name for a ${d.sex} child`);
        const label = relationshipLabel(d);
        assert.notEqual(label, d.relationship, `${at}: still "${d.relationship}"`);
        seen[label] = (seen[label] ?? 0) + 1;
      }
    }
  }
  assert.ok((seen.Son ?? 0) >= 50 && (seen.Daughter ?? 0) >= 50, JSON.stringify(seen));
});

test("2026: itemize only when Schedule A after the § 68 limit beats the standard deduction", () => {
  // k1_investor seed 100 (single, 37% bracket) with state tax withheld: Schedule A is 17,142.69 before § 68,
  // above 16,100 + the 1,000 line 12f charity, but 16,216.06 after the 2/37 reduction, below it.
  const t = loadProfile("k1_investor")(100, 2026);
  t.w2Records.forEach((w) => { w.stateCode = t.state; w.stateWages = w.wages; w.stateWithheld = Math.round(w.wages * 0.04 * 100) / 100; });
  const std = computeReturn(t);
  assert.equal(std.itemizes, false);
  assert.equal(std.itemizedLimitation, 0);
  assert.ok(std.charitableDeduction > 0, "line 12f charity taken with the standard deduction");
  const elected = structuredClone(t);
  elected.itemized = { ...elected.itemized!, electToItemize: true };
  const it = computeReturn(elected);
  assert.ok(it.itemizes && it.itemizedLimitation > 0, "electing to itemize still itemizes, with the limit");
  assert.ok(it.scheduleA!.line17 > std.deduction + std.charitableDeduction, "Schedule A beats the standard deduction before § 68");
  assert.ok(it.deduction < std.deduction + std.charitableDeduction, "but not after it");
  assert.ok(it.taxableIncome > std.taxableIncome, "so the standard deduction leaves less taxable income");

  // Every 2026 return that itemizes without electing to keeps more than the standard deduction after § 68.
  for (const profile of PROFILES) {
    const create = loadProfile(profile === "(random)" ? undefined : profile);
    for (const seed of SEEDS) {
      const r = computeReturn(create(seed, 2026));
      if (!r.itemizes || r.scheduleA?.electToItemize) continue;
      assert.ok(r.deduction > r.standardDeductionAmount, `${profile} seed ${seed}: itemizes ${r.deduction} after § 68`);
    }
  }
});

test("key 1040 lines match the stored snapshot", () => {
  const file = path.join(__dirname, "..", "golden", "engine-summary.json");
  const current: Record<string, unknown> = {};
  for (const profile of PROFILES) {
    const create = loadProfile(profile === "(random)" ? undefined : profile);
    for (const year of YEARS) for (const seed of [100, 101, 102, 103]) {
      const t = create(seed, year);
      const r = computeReturn(t);
      current[`${profile}/${year}/${seed}`] = {
        filingStatus: t.filingStatus, totalIncome: r.totalIncome, agi: r.agi, deduction: r.deduction, itemizes: r.itemizes,
        qbiDeduction: r.qbiDeduction, additionalDeductions: r.additionalDeductions, taxableIncome: r.taxableIncome, tax: r.tax,
        totalCredits: r.totalCredits, otherTaxes: r.otherTaxes, totalTax: r.totalTax, totalPayments: r.totalPayments,
        refund: r.refund, amountOwed: r.amountOwed,
      };
    }
  }
  if (process.env.UPDATE_GOLDEN === "1" || !fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(current, null, 1) + "\n");
    return;
  }
  const golden = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const k of Object.keys({ ...golden, ...current })) {
    assert.deepEqual(current[k], golden[k], `${k} changed (run UPDATE_GOLDEN=1 npm test if intended)`);
  }
});

test("Social Security worksheet: line 10 is $9,000 ($12,000 joint), the § 86(c) adjusted base less the base", () => {
  const { socialSecurityWorksheet } = require("../../src/tax/social-security");
  const R = (n: number) => Math.round(n * 100) / 100;
  const base = loadProfile("retired_single")(1, 2026);
  const single = { ...base, filingStatus: "Single", ssa1099s: [{ recipient: "primary", benefitsPaid: 21600, benefitsRepaid: 0, netBenefits: 21600, federalWithheld: 0 }] };
  // $26,000 wages + half of $21,600: provisional income $36,800; 85% × $2,800 over $34,000 + $4,500 = $6,880.
  const w = socialSecurityWorksheet(single, 26000, 0, R);
  assert.equal(w.line10, 9000);
  assert.equal(w.taxable, 6880);
  const joint = { ...single, filingStatus: "MFJ" };
  // Joint: $36,800 − $32,000 = $4,800, all under the $12,000 second tier: half of it, $2,400.
  assert.equal(socialSecurityWorksheet(joint, 26000, 0, R).taxable, 2400);
});
