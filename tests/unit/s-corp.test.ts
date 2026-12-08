/**
 * S corporations derived from a household's Schedules K-1 (src/entity/s-corp.ts) and the Form 1120-S map.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { includedK1s } from "../../src/tax/k1";
import { SCorpReturn, SHARES_OUTSTANDING, sCorporations } from "../../src/entity/s-corp";
import { getFieldMap } from "../../src/fieldmaps";

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));

function corporations() {
  const out: Array<{ seed: number; profile: string; c: SCorpReturn; t: ReturnType<ReturnType<typeof loadProfile>> }> = [];
  let skipped = 0;
  for (const profile of ["k1_investor", "original_random"]) {
    const make = loadProfile(profile);
    for (let seed = 100; seed < 160; seed++) {
      const t = make(seed, 2025);
      for (const r of sCorporations(t)) "corp" in r ? out.push({ seed, profile, c: r.corp, t }) : skipped++;
    }
  }
  return { out, skipped };
}
const { out: CORPS, skipped } = corporations();

test("S corporations: enough are built to test", () => {
  assert.ok(CORPS.length >= 100, `${CORPS.length} built, ${skipped} skipped`);
});

test("S corporations: the household's K-1 is the one on its 1040, unchanged", () => {
  for (const { t, c, seed } of CORPS) {
    const hh = c.shareholders.filter((s) => s.household);
    assert.equal(hh.length, 1, `seed ${seed}`);
    assert.equal(hh[0].k1, includedK1s(t)[c.k1Index], `seed ${seed} ${c.name}: the same K-1 object`);
    // Officer pay is the owner's W-2 from the corporation.
    const w2 = round2((t.w2Records ?? []).filter((w) => w.employerEin === c.ein).reduce((a, w) => a + w.wages, 0));
    assert.equal(hh[0].wages, w2, `seed ${seed} ${c.name}`);
  }
});

test("S corporations: Schedule K is the sum of the K-1s, to the cent, and allocations are pro rata", () => {
  for (const { c, seed } of CORPS) {
    const at = `seed ${seed} ${c.name}`;
    const k1s = c.shareholders.map((s) => s.k1);
    const of = (key: keyof (typeof k1s)[number]) => sum(k1s.map((k) => Number(k[key] ?? 0)));
    assert.equal(of("ordinaryIncome"), c.k.line1, `${at}: line 1`);
    assert.equal(of("interest"), c.k.line4, `${at}: line 4`);
    assert.equal(of("ordinaryDividends"), c.k.line5a, `${at}: line 5a`);
    assert.equal(of("qualifiedDividends"), c.k.line5b, `${at}: line 5b`);
    assert.equal(of("shortTermGain"), c.k.line7, `${at}: line 7`);
    assert.equal(of("longTermGain"), c.k.line8a, `${at}: line 8a`);
    assert.equal(of("charitableCash"), c.k.line12a, `${at}: line 12a`);
    assert.equal(of("investmentInterest"), c.k.line12c, `${at}: line 12c`);
    assert.equal(of("distributions"), c.k.line16d, `${at}: line 16d`);
    assert.equal(sum(k1s.map((k) => k.qbi!.w2Wages)), c.k.qbi!.w2Wages, `${at}: § 199A W-2 wages`);
    assert.equal(round2(c.k.line18), round2(c.k.line1 + c.k.line2 + c.k.line4 + c.k.line5a + c.k.line7 + c.k.line8a - c.k.line12a - c.k.line12c), `${at}: line 18`);
    // Percentages make 100%, shares make 1,000, and each K-1's share of a sizable total is near its percentage.
    assert.equal(Math.round(sum(c.shareholders.map((s) => s.pct)) * 1000) / 1000, 100, at);
    assert.equal(c.shareholders.reduce((a, s) => a + s.shares, 0), SHARES_OUTSTANDING, at);
    for (const s of c.shareholders) {
      assert.ok(s.pct > 0 && s.shares > 0, at);
      if (Math.abs(c.k.line1) > 1000) assert.ok(Math.abs(s.k1.ordinaryIncome / c.k.line1 - s.pct / 100) < 0.002, `${at}: ${s.lastName}'s box 1 share`);
    }
  }
});

test("S corporations: page 1 adds up and its payroll is the corporation's W-2 wages", () => {
  for (const { c, seed } of CORPS) {
    const p = c.page1, at = `seed ${seed} ${c.name}`;
    assert.equal(round2(p.grossReceipts - p.returns), p.balance, `${at}: 1c`);
    assert.equal(p.totalIncome, p.balance, at);
    assert.equal(p.totalDeductions, sum([p.officers, p.salaries, p.repairs, p.badDebts, p.rents, p.taxes, p.interest, p.advertising, p.pension, p.benefits]), `${at}: line 21`);
    assert.equal(round2(p.totalIncome - p.totalDeductions), p.ordinary, `${at}: line 22`);
    assert.equal(p.ordinary, c.k.line1, at);
    assert.ok(p.grossReceipts > 0 && p.salaries >= 0, at);
    assert.equal(round2(p.officers + p.salaries), c.k.qbi!.w2Wages, `${at}: officers + salaries = W-2 wages`);
  }
});

test("S corporations: rental corporations are skipped with a reason; the 1120-S map fills from the corporation", () => {
  const t = loadProfile("k1_investor")(103, 2025);
  const results = sCorporations(t);
  const rentals = includedK1s(t).filter((k) => k.type === "sCorp" && k.rentalRealEstate).length;
  assert.equal(results.filter((r) => "skipped" in r && /Form 8825/.test(r.skipped)).length, rentals);
  const c = results.find((r): r is { corp: SCorpReturn } => "corp" in r)!.corp;
  const map = getFieldMap("f1120s", 2025)!;
  const view = { ...t, document: { source: t, sCorp: c } };
  const value = (key: string) => Object.values(map.fields).find((f) => f.key === key)!.value!(view);
  assert.equal(value("name"), c.name);
  assert.equal(value("line22"), c.page1.ordinary.toFixed(2));
  assert.equal(value("K1"), c.k.line1.toFixed(2));
  assert.equal(value("I.shareholders"), String(c.shareholders.length));
  assert.equal(value("formula.f5_47"), "", "Schedule M-2 stays blank until it's built");
  assert.equal(value("line1a"), c.page1.grossReceipts.toFixed(2));
});
