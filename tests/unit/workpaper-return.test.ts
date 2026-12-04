/**
 * The reverse direction (src/workpaper/from-profile.ts): a Tax Workpaper Builder profile becomes one of
 * our households, and its return ties to the skill's lines through AGI and the payments. The skill lives
 * outside the repo, so this checks a round trip through our own profiles plus a small hand-written one
 * whose amounts are worked out below the way the skill's engine counts them.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { computeReturn } from "../../src/tax/compute";
import { loadProfile, profileName } from "../../src/faker/profiles";
import { assetDepreciation, fromWorkpaperProfile, linesNamed } from "../../src/workpaper/from-profile";
import { toWorkpaperProfile } from "../../src/workpaper/profile";
import { listPackets, locatePacket } from "../../src/workpaper/return";

const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 0.02, `${what}: ${a} vs ${b}`);
/** Notes that don't touch any line through AGI or the payments (as in workpaper-profile.test.ts). */
const AGI_NEUTRAL = /Form 2441|Schedule A|Incentive stock options|Numbers the skill will replace|Household SSNs|IRA basis|Real estate professional/;

test("round trip: our household → profile → household files the same lines through AGI and the payments", () => {
  let checked = 0;
  for (const name of ["original_random", "jordan_single", "rivera_mfj", "retired_single", "k1_investor", "young_family"]) {
    const make = loadProfile(name);
    for (let seed = 100; seed < 108; seed++) {
      const t = make(seed, 2025);
      const { profile, notCarried } = toWorkpaperProfile(t, computeReturn(t));
      if (!notCarried.every((x) => AGI_NEUTRAL.test(x))) continue;
      const back = fromWorkpaperProfile(JSON.parse(JSON.stringify(profile)));
      const again = toWorkpaperProfile(back.taxpayer, computeReturn(back.taxpayer)).profile.return_targets;
      for (const [k, v] of Object.entries(profile.return_targets as Record<string, number>)) {
        assert.ok(Math.abs(v - (again[k] ?? 0)) <= 1, `${name} seed ${seed} ${k}: ${v} vs ${again[k]}`);
      }
      assert.equal(back.taxpayer.ssn, t.ssn, `${name} seed ${seed} SSN`);
      assert.equal(back.taxpayer.dependents.length, t.dependents.length, `${name} seed ${seed} dependents`);
      checked++;
    }
  }
  assert.ok(checked >= 30, `only ${checked} households checked`);
});

test("depreciation as the skill computes it: MACRS half-year and straight-line mid-month", () => {
  near(assetDepreciation({ cost: 5000, method: "200DB", convention: "HY", life: 5, placed_in_service: "2025-03-10" }, 2026)!, 1600, "5-year, year 2");
  near(assetDepreciation({ cost: 5000, method: "200DB", convention: "HY", life: 5, placed_in_service: "2019-03-10" }, 2026)!, 0, "fully depreciated");
  near(assetDepreciation({ cost: 150000, land: 40000, method: "SL", convention: "MM", life: 27.5, placed_in_service: "2026-01-15" }, 2026)!, 3833.33, "27.5-year, first year");
  near(assetDepreciation({ cost: 150000, land: 40000, method: "SL", convention: "MM", life: 27.5, placed_in_service: "2024-07-01" }, 2026)!, 4000, "27.5-year, full year");
  assert.equal(assetDepreciation({ cost: 1, method: "150DB", convention: "MQ", life: 5, placed_in_service: "2026-01-01" }, 2026), null);
  assert.equal(assetDepreciation({ cost: 1, method: "SL", convention: "MM", life: 39, placed_in_service: "2027-01-01" }, 2026), 0);
});

/** A 2026 single filer with an ITIN, written for this test (no skill example is copied here). */
function fixture() {
  const payer = (name: string) => ({ name, tin: "12-3456789", street: "1 Main St", city: "Springfield", state: "IL", zip: "62701" });
  return {
    meta: { scenario_id: "TEST-2026-001", tax_year: 2026 },
    household: {
      filing_status: "S",
      taxpayer: { first: "Ana", last: "Ortiz", ssn: "912-70-1234", itin: true, dob: "1985-02-14", occupation: "Designer" },
      dependents: [{ first: "Luis", last: "Ortiz", ssn: "456-78-9012", dob: "2006-05-01", relationship: "Son", student: true }],
      address: { street: "12 Elm St", city: "Springfield", state: "IL", zip: "62704" },
    },
    w2: [{ employer: payer("Acme Corp"), owner: "taxpayer", box1: 40000, box2: 3000, box3: 40000, box4: 2480, box5: 40000, box6: 580,
      state: [{ state: "IL", box16: 40000, box17: 1980 }] }],
    f1099_misc: [{ id: "M1", payer: payer("Pages Press"), box2: 2000, box4: 150 }],
    f1099_nec: [
      { id: "N1", payer: payer("Client A"), box1: 10000, schedule_c: "SC1" },
      { id: "N2", payer: payer("Client B"), box1: 700 },
    ],
    f1099_g: [{ payer: payer("Illinois Dept of Revenue"), box2: 500 }],
    f1098_t: [{ id: "T1", filer: payer("State University"), student: "Luis Ortiz", box1: 6000, box5: 1000, box8_half_time: true }],
    schedule_c: [{
      id: "SC1", owner: "taxpayer", business_name: "Ortiz Design", principal_business: "Graphic design", naics: "541430",
      receipts_detail: [{ amount: 10000 }, { amount: 5000 }],
      expenses: { supplies: 1000, meals_total: 400 }, assets: ["A1"],
      vehicle: { method: "standard", business_miles: 1000, commute_miles: 0, other_miles: 4000, placed_in_service: "2022-01-01" },
      home_office: { method: "simplified", sq_ft: 100, home_sq_ft: 1200 },
    }],
    royalties: [{ source: "M1", treatment: "Schedule E", description: "Book royalties", owner: "taxpayer" }],
    rentals: [{ address: "9 Oak Ave, Springfield, IL", type: "single_family", fair_rental_days: 365, rents: 18000, owner: "taxpayer",
      active_participation: true, expenses: { taxes: 3000, insurance: 1200 }, assets: ["B1"] }],
    fixed_assets: [
      { id: "A1", desc: "Computer", cost: 5000, method: "200DB", convention: "HY", life: 5, placed_in_service: "2025-03-10" },
      { id: "B1", desc: "Rental house", cost: 150000, land: 40000, method: "SL", convention: "MM", life: 27.5, placed_in_service: "2024-07-01" },
    ],
    estimated_payments: { federal: [
      { date: "2026-04-15", amount: 1000, applied_year: 2026 }, { date: "2026-06-15", amount: 1000, applied_year: 2026 },
      { date: "2026-01-15", amount: 800, applied_year: 2025 },
    ] },
    prior_year: { itemized: true, salt_paid: { state_income: 9000 }, salt_cap: 10000 },
    planted_issues: [{ id: "P1", category: "missing_document", description: "A 1099-NEC isn't on any Schedule C" }],
  };
}

test("a hand-written profile: what's carried, how it's counted, and what's named", () => {
  const { taxpayer: t, notCarried, expectedDifferences, plantedIssues, scheduleCIds } = fromWorkpaperProfile(fixture());
  assert.equal(t.filingStatus, "Single");
  assert.equal(t.ssnValidForEmployment, false);                     // ITIN
  assert.equal(t.dependents[0].relationship, "Child");
  assert.equal(t.dependents[0].qualifiesOtherDependent, true);      // 20 at the end of 2026
  assert.equal(t.education!.students[0].student, 0);                // the 1098-T names the dependent
  assert.equal(t.estimatedTaxPayments, 2000);                       // the 2025 payment is left off
  assert.equal(t.otherForm1099Withholding, 150);
  assert.deepEqual(scheduleCIds, ["SC1"]);
  assert.deepEqual(plantedIssues.map((x) => x.id), ["P1"]);
  assert.equal(expectedDifferences.length, 0);

  const c = t.scheduleCs![0];
  assert.equal(c.grossReceipts, 15000);                             // receipts_detail, not the NEC
  assert.equal(c.expenses.depreciation, 1600);
  assert.equal(c.vehicle!.businessMilesSecondHalf, 500);            // 2026, split evenly
  const royalty = t.rentals!.find((r) => r.propertyType === 6)!;
  assert.equal(royalty.royalties, 2000);
  assert.equal(t.rentals![0].expenses.depreciation, 4000);

  for (const note of [/N2.*isn't tied to a Schedule C/, /^1040\.8, 1040\.9 and 1040\.11: taxable state refund.*\$500\.00/, /applied to another year/, /American opportunity credit/]) {
    assert.ok(notCarried.some((x) => note.test(x)), `notCarried should match ${note}`);
  }

  // Schedule C line 31: 15,000 − 1,000 supplies − 200 meals (50%) − 1,600 depreciation
  // − 742.50 mileage (500 × 72.5¢ + 500 × 76¢) − 500 home office (100 sq ft × $5) = 10,957.50
  const r = computeReturn(t);
  near(r.scheduleC[0].netProfit, 10957.5, "Schedule C line 31");
  near(r.w2Withholding, 3000, "line 25a");
  near(r.estimatedPayments, 2000, "line 26");
});

/** Each item the skill's engine leaves out, as a profile without it and with it (nothing else changes). */
const LEFT_OUT: [string, (p: any, on: boolean) => void][] = [
  ["unemployment", (p, on) => { p.f1099_g = [{ payer: P, box1: on ? 5000 : 0, box4: 500 }]; }],   // the skill counts box 4
  ["early withdrawal penalty", (p, on) => { p.f1099_int = [{ payer: P, box1: 300, box2: on ? 50 : 0 }]; }],
  ["broker withholding", (p, on) => { p.brokerage = [{ broker: P, int: { box1: 100, box4: on ? 30 : 0 }, sales: [] }]; }],
  ["guaranteed payments", (p, on) => { p.k1 = [{ form: "1065", owner: "taxpayer", entity: P, boxes: { "1": 1000, ...(on ? { "4c": 8000 } : {}) },
    coded: { "14": [{ code: "A", amount: on ? 9000 : 1000 }] } }]; }],
  ["K-1 self-employment earnings", (p, on) => { p.k1 = [{ form: "1065", owner: "taxpayer", entity: P, boxes: { "1": 6000 },
    coded: on ? { "14": [{ code: "A", amount: 6000 }] } : {} }]; }],
  ["estate/trust rental income", (p, on) => { p.k1 = [{ form: "1041", owner: "taxpayer", entity: P, boxes: { "1": 100, ...(on ? { "7": 3000 } : {}) } }]; }],
];
const P = { name: "Payer", tin: "12-3456789" };
function household(socialSecurity: boolean): any {
  return {
    meta: { scenario_id: "TEST-2025-002", tax_year: 2025 },
    household: { filing_status: "MFJ", taxpayer: { first: "Al", last: "Reed", ssn: "400-00-0001", dob: "1958-01-01" },
      spouse: { first: "Bo", last: "Reed", ssn: "400-00-0002", dob: "1958-01-01" }, dependents: [], address: { street: "1 A St", city: "Peoria", state: "IL", zip: "61602" } },
    w2: [{ employer: P, owner: "taxpayer", box1: socialSecurity ? 20000 : 60000, box2: 2000, box3: 20000, box4: 1240, box5: 20000, box6: 290, state: [] }],
    ...(socialSecurity ? { ssa1099: [{ owner: "spouse", box3: 24000, box5: 24000 }] } : {}),
  };
}
const targets = (p: any) => {
  const c = fromWorkpaperProfile(p);
  return { lines: toWorkpaperProfile(c.taxpayer, computeReturn(c.taxpayer)).profile.return_targets as Record<string, number>, c };
};

test("what the skill leaves out is counted here, and its note names every line it moves", () => {
  for (const ss of [false, true]) {
    for (const [what, set] of LEFT_OUT) {
      const without = household(ss), withIt = household(ss);
      set(without, false); set(withIt, true);
      const a = targets(without).lines, { lines: b, c } = targets(withIt);
      const moved = Object.keys({ ...a, ...b }).filter((k) => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) > 1);
      const named = linesNamed(c.expectedDifferences);
      assert.ok(moved.length, `${what}${ss ? " (with Social Security)" : ""} moves no line`);
      for (const k of moved) assert.ok(named.has(k), `${what}${ss ? " (with Social Security)" : ""} moves ${k}, which no note names: ${c.expectedDifferences.join(" | ")}`);
    }
  }
});

test("other income (1099-MISC box 3, broker substitute payments) goes on Schedule 1 line 8z, as in the skill", async () => {
  const p = household(false);
  p.f1099_misc = [{ id: "M1", owner: "spouse", payer: { name: "Quiz Show LLC", tin: "12-3456789" }, box3: 2000 }];
  p.brokerage = [{ broker: { name: "Big Broker", tin: "98-7654321" }, misc: { box8: 42.18 }, sales: [] }];
  const { taxpayer: t, notCarried } = fromWorkpaperProfile(p);
  assert.ok(!notCarried.some((x) => /other income/i.test(x)));
  const without = computeReturn(fromWorkpaperProfile(household(false)).taxpayer), r = computeReturn(t);
  near(r.schedule1.otherIncome8z, 2042.18, "line 8z");
  near(r.additionalIncome - without.additionalIncome, 2042.18, "line 8");
  near(r.agi - without.agi, 2042.18, "line 11");
  assert.equal(r.schedule1.otherIncome8zType, "Substitute payments (1099-MISC); Other income (1099-MISC)");

  const { getFieldMap } = await import("../../src/fieldmaps");
  for (const year of [2023, 2024, 2025]) {
    const m = getFieldMap("f1040s1", year)!;
    const val = (key: string) => Object.values(m.fields).find((f) => f.key === key)!.value!({ ...t, taxYear: year });
    assert.ok(Number(String(val("line8z")).replace(/,/g, "")) > 2042, `${year} line 8z`);
    assert.match(String(val("line8z.type")), /Other income/);
  }
  // Back to a profile: a 1099-MISC box 3 per item, which the skill counts on line 8z.
  const back = toWorkpaperProfile(t, r).profile;
  near(back.f1099_misc.reduce((a: number, m: any) => a + (m.box3 ?? 0), 0), 2042.18, "1099-MISC box 3 in the profile");
  near(back.return_targets["1040.8"], r.additionalIncome, "line 8 target");
});

test("not-carried items that change a line the skill checks say which lines", () => {
  const p = household(true);
  p.f1099_int = [{ payer: P, box8: 900 }];
  p.k1 = [{ form: "1041", owner: "taxpayer", entity: P, boxes: { "5": 400 } }];
  const named = linesNamed(fromWorkpaperProfile(p).notCarried);
  for (const k of ["1040.6b", "1040.8", "1040.9", "1040.11", "Sch1.5"]) assert.ok(named.has(k), k);
  assert.deepEqual([...linesNamed(["Fixed asset A1 ($2,000.00): no", "1099-NEC N2: not tied"])], []);
});

test("the profile loader takes workpaper:<file>, for the profile's tax year only", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wp-ret-"));
  const scenario = path.join(dir, "TEST-2026-001"), preparer = path.join(scenario, "preparer");
  fs.mkdirSync(preparer, { recursive: true });
  const file = path.join(preparer, "TEST-2026-001_profile.json");
  fs.writeFileSync(file, JSON.stringify(fixture()));

  const ref = `workpaper:${file}`;
  assert.equal(profileName(ref), ref);
  assert.equal(loadProfile(ref)(1, 2026).lastName, "Ortiz");
  assert.equal(loadProfile(ref)(2, 2026).phone, loadProfile(ref)(1, 2026).phone);   // the scenario fixes the made-up details
  assert.throws(() => loadProfile(ref)(1, 2025), /-y 2026/);

  // The script finds the profile from the scenario folder or the file, and the skill's answer key once built.
  assert.deepEqual(locatePacket(scenario), { profile: file, scenario, scenarioId: "TEST-2026-001", taxYear: 2026 });
  assert.deepEqual(listPackets(dir), [{ folder: scenario, scenarioId: "TEST-2026-001", taxYear: 2026, built: false }]);
  fs.writeFileSync(path.join(preparer, "TEST-2026-001_answer_key.json"), "{}");
  assert.equal(locatePacket(file).skillKey, path.join(preparer, "TEST-2026-001_answer_key.json"));
  assert.equal(listPackets(dir)[0].built, true);
  assert.throws(() => locatePacket(dir), /No \*_profile\.json/);
  assert.throws(() => locatePacket(path.join(dir, "nope")), /doesn't exist/);
});
