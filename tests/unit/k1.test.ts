/**
 * Schedules K-1 in the engine: every K-1 amount lands where the 2025 forms say, Schedule E Parts II
 * and III add up, Form 7203 and the capital account reconcile, and the draws stay inside the limits
 * the engine models (no basis carryovers, no Form 1116). Households are the regular profiles with
 * K-1s drawn on top (drawK1s), for single, joint and separate filers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeReturn } from "../../src/tax/compute";
import { loadProfile } from "../../src/faker/profiles";
import { addK1s, drawK1s } from "../../src/faker/k1";
import { includedK1s } from "../../src/tax/k1";
import { FakeTaxpayer } from "../../src/faker/taxpayer";

const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 0.02, `${what}: ${a} vs ${b}`);
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Households with and without K-1s (same seed), across profiles, years and filing statuses. */
function cases(): Array<{ at: string; plain: FakeTaxpayer; withK1: FakeTaxpayer }> {
  const out = [];
  for (const profile of ["original_random", "rivera_mfj", "jordan_single"]) {
    const create = loadProfile(profile);
    for (const year of [2025, 2026]) for (let seed = 1; seed <= 40; seed++) {
      const n = 1 + (seed % 8);
      const withK1 = create(seed, year);
      withK1.k1s = drawK1s(withK1, n);
      const plain = create(seed, year);
      plain.k1s = undefined;   // the random profile draws its own K-1s; the baseline has none
      out.push({ at: `${profile} ${year} seed ${seed} (${n} K-1s, ${withK1.filingStatus})`, plain, withK1 });
    }
  }
  return out;
}
const CASES = cases();

test("K-1 portfolio items land on the right lines", () => {
  for (const { at, plain, withK1 } of CASES) {
    const a = computeReturn(plain), b = computeReturn(withK1);
    const ks = includedK1s(withK1);
    near(b.taxableInterest - a.taxableInterest, total(ks.map((k) => k.interest)), `${at} 2b`);
    near(b.ordinaryDividends - a.ordinaryDividends, total(ks.map((k) => k.ordinaryDividends)), `${at} 3b`);
    near(b.qualifiedDividends - a.qualifiedDividends, total(ks.map((k) => k.qualifiedDividends)), `${at} 3a`);
    near(b.capital.scheduleD?.line5 ?? 0, total(ks.map((k) => k.shortTermGain)), `${at} Schedule D line 5`);
    near(b.capital.scheduleD?.line12 ?? 0, total(ks.map((k) => k.longTermGain)), `${at} Schedule D line 12`);
    for (const se of b.scheduleSE) {
      near(se.partnershipEarnings, total(ks.filter((k) => k.type === "partnership" && (k.owner ?? "primary") === se.owner).map((k) => k.selfEmploymentEarnings)), `${at} SE line 2 (${se.owner})`);
    }
    const foreign = total(ks.map((k) => k.foreignTaxPaid));
    assert.ok(foreign <= (withK1.filingStatus === "MFJ" ? 600 : 300) + 0.01, `${at}: foreign tax ${foreign} over the election`);
    near(b.schedule3.foreignTaxCredit, Math.min(foreign, b.taxBeforeCredits), `${at} Schedule 3 line 1`);
  }
});

test("Schedule E Parts II and III add up to Schedule 1 line 5", () => {
  for (const { at, withK1 } of CASES) {
    const r = computeReturn(withK1);
    const k1 = r.k1;
    if (!includedK1s(withK1).length) { assert.equal(k1, undefined, at); continue; }
    assert.ok(k1, at);
    near(k1.line30, k1.line29a.h + k1.line29a.k, `${at} line 30`);
    near(k1.line31, k1.line29b.g + k1.line29b.i + k1.line29b.j, `${at} line 31`);
    near(k1.line32, k1.line30 - k1.line31, `${at} line 32`);
    near(k1.line37, k1.line34a.d + k1.line34a.f - k1.line34b.c - k1.line34b.e, `${at} line 37`);
    near(r.schedule1.rentalIncome, (r.scheduleE?.line26 ?? 0) + k1.line32 + k1.line37, `${at} line 41 → Schedule 1 line 5`);
    // Each row: what the K-1 put on the return (income less allowed losses, plus guaranteed payments).
    k1.partII.filter((row) => !row.priorYearAllowed).forEach((row) => {
      const k = k1.k1s[row.k1];
      const net = row.passiveIncome - row.passiveLossAllowed + row.nonpassiveIncome - row.nonpassiveLoss;
      const raw = k.ordinaryIncome + k.rentalRealEstate + k.guaranteedPayments;
      const incomeOnly = Math.max(0, k.ordinaryIncome) + Math.max(0, k.rentalRealEstate) + k.guaranteedPayments;
      // Form 8582 can suspend part of a passive loss, so the row is between the K-1 and its income items.
      assert.ok(net >= raw - 0.02 && net <= incomeOnly + 0.02, `${at} ${row.name}: row ${net}, K-1 ${raw}, income items ${incomeOnly}`);
      if (k.ordinaryIncome >= 0 && k.rentalRealEstate >= 0) near(net, raw, `${at} ${row.name} income row`);
      assert.equal(row.type, k.type === "sCorp" ? "S" : "P");
    });
    assert.equal(k1.partII.filter((row) => !row.priorYearAllowed).length + k1.partIII.length, includedK1s(withK1).length, `${at} one row per K-1`);
  }
});

test("passive K-1 losses follow Form 8582", () => {
  for (const { at, withK1 } of CASES) {
    const r = computeReturn(withK1);
    if (!r.k1 || !r.form8582) continue;
    const f = r.form8582;
    const offset = r.scheduleE?.columns.length ?? 0;
    const k1s = includedK1s(withK1);
    r.k1.activities.forEach((a, j) => {
      const act = f.activities[offset + j];
      // A passive rental's § 1231 gain (a building the entity sold) is that activity's income on Form 8582.
      const gain = a.kind === "rental" && a.cls !== "nonpassive" ? (k1s[a.k1].section1231Gain ?? 0) : 0;
      near(act.net, a.net + gain, `${at} activity ${j}`);
      if (a.cls === "nonpassive") assert.equal(act.allowed, a.net < 0 ? -a.net : 0, `${at} nonpassive loss allowed in full`);
      assert.ok(act.allowed <= act.loss + 0.01, `${at} allowed over loss`);
    });
    near(f.unallowedCarryforward, total(f.activities.map((x) => x.unallowed)), `${at} carryforward`);
  }
});

test("Form 7203 and the capital account reconcile", () => {
  for (const { at, withK1 } of CASES) {
    const r = computeReturn(withK1);
    for (const f of r.k1?.forms7203 ?? []) {
      near(f.line4, f.line3a + f.line3b + f.line3d + f.line3e + f.line3g + f.line3h, `${at} 7203 line 4`);
      near(f.line5, f.line1 + f.line2 + f.line4, `${at} 7203 line 5`);
      near(f.line7, Math.max(0, f.line5 - f.line6), `${at} 7203 line 7`);
      near(f.line15, Math.max(0, f.line10 - f.line14), `${at} 7203 line 15`);
      assert.equal(f.lossLimited, false, `${at} ${f.entityName}: loss limited by basis`);
      assert.equal(f.distributionsOverBasis, 0, `${at} ${f.entityName}: distributions over basis`);
    }
    for (const k of includedK1s(withK1)) {
      if (!k.capitalAccount) continue;
      const c = k.capitalAccount;
      near(c.ending, c.beginning + c.contributed + c.currentYear - c.withdrawals, `${at} ${k.entityName} item L`);
      assert.ok(c.ending >= 0, `${at} ${k.entityName}: negative capital account`);
    }
  }
});

test("K-1 businesses enter the QBI deduction", () => {
  for (const { at, withK1 } of CASES) {
    const r = computeReturn(withK1);
    const rows = (r.form8995A?.businesses.map((b) => b.row) ?? r.form8995?.rows ?? []).filter((x) => x.source.kind === "k1");
    const expected = includedK1s(withK1).filter((k) => k.qbi && k.ordinaryIncome !== 0).length;
    assert.equal(rows.length, expected, `${at} QBI rows`);
  }
});

test("K-1 households: the 1040 adds up and nothing falls outside the model", () => {
  for (const { at, withK1 } of CASES) {
    const r = computeReturn(withK1);
    near(r.agi, r.totalIncome - r.adjustments, `${at} line 11`);
    near(r.taxableIncome, Math.max(0, r.agi - r.deduction - r.charitableDeduction - r.qbiDeduction - r.additionalDeductions), `${at} line 15`);
    near(r.taxAfterCredits, Math.max(0, r.taxBeforeCredits - r.totalCredits), `${at} line 22`);
    near(r.refund - r.amountOwed, r.totalPayments - r.totalTax, `${at} refund / owed`);
    const k1Notes = r.unsupported.filter((u) => /S corporation|Form 1116/.test(u));
    assert.deepEqual(k1Notes, [], `${at} ${k1Notes.join("; ")}`);
  }
});

test("K-1 draws: same seed, same K-1s; on by default, K1S=0 turns them off; 2025 and later", () => {
  const create = loadProfile("original_random");
  const a = create(7, 2025), b = create(7, 2025);
  assert.deepEqual(drawK1s(a, 5), drawK1s(b, 5));
  const prev = process.env.K1S;
  try {
    process.env.K1S = "0";
    const off = create(7, 2025);
    addK1s(off);
    assert.equal(off.k1s, undefined);
    delete process.env.K1S;
    let got = 0, highEarners = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const t = create(seed, 2025);
      const wages = t.w2Records.reduce((s, w) => s + w.wages, 0);
      if (wages > 150000) highEarners++;
      if (t.k1s?.length) { got++; assert.ok(wages > 150000 && t.k1s.filter((k) => !k.ptp).length <= 3); }
      assert.equal(create(seed, 2024).k1s, undefined, "no K-1s before 2025");
    }
    assert.ok(got > 0 && got < highEarners * 0.25, `${got} of ${highEarners} high earners got K-1s`);
    for (const p of ["jordan_single", "rivera_mfj", "retired_single"]) {
      for (let seed = 1; seed <= 60; seed++) assert.equal(loadProfile(p)(seed, 2025).k1s, undefined, `${p} gets no K-1s`);
    }
  } finally {
    if (prev === undefined) delete process.env.K1S; else process.env.K1S = prev;
  }
});

test("K-1 statements match the K-1 and say what each line affects", async () => {
  const { k1Statements } = await import("../../src/packet/k1-statements");
  for (let seed = 1; seed <= 60; seed++) {
    const t = loadProfile("rivera_mfj")(seed, 2025);
    t.k1s = drawK1s(t, 1 + (seed % 6));
    includedK1s(t).forEach((k, i) => {
      const s = k1Statements(t, k, i);
      const at = `seed ${seed} ${k.entityName}`;
      const a = s.statements.find((x) => x.id === "A");
      assert.equal(!!a, !!k.qbi || !!k.section199aDividends || !!k.ptp, `${at}: § 199A statement iff the K-1 has QBI, § 199A dividends or is a PTP`);
      if (a && k.section199aDividends) assert.equal(a.lines.find((l) => /^Section 199A dividends/.test(l.label))?.amount, k.section199aDividends, at);
      if (a && k.qbi) {
        const amt = (label: RegExp) => a.lines.find((l) => label.test(l.label))?.amount;
        assert.equal(amt(/^Qualified business income/), k.qbi.qbi, at);
        assert.equal(amt(/^W-2 wages/), k.qbi.w2Wages, at);
        assert.equal(amt(/^Unadjusted basis/), k.qbi.ubia, at);
      }
      const c = s.statements.find((x) => x.id === "C");
      if (c && k.capitalAccount) {
        const v = (label: RegExp) => c.lines.find((l) => label.test(l.label))?.amount ?? 0;
        near(v(/^Ending/), v(/^Beginning/) + v(/^Capital contributed/) + v(/^Current year/) + v(/^Withdrawals/), `${at} item L`);
      }
      const notes = s.statements.find((x) => x.id === "Footnotes")?.lines ?? [];
      assert.ok(notes.length <= 3 && notes.every((n) => n.informational), at);
      for (const st of s.statements) for (const l of st.lines) assert.ok(l.informational || !!l.flowsTo, `${at}: "${l.label}" has neither flowsTo nor informational`);
      assert.deepEqual(k1Statements(t, k, i), s, `${at}: same seed, same statements`);
    });
  }
});

test("S corporation owners who work in the business get a W-2 from it", () => {
  let owners = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const t = loadProfile("k1_investor")(seed, 2025);
    assert.ok((t.k1s?.length ?? 0) >= 10 && (t.k1s?.length ?? 0) <= 25, `seed ${seed}: ${t.k1s?.length} K-1s`);
    for (const k of t.k1s ?? []) {
      const w2 = t.w2Records.filter((w) => w.employerEin === k.ein);
      const want = k.type === "sCorp" && k.materialParticipation ? 1 : 0;
      assert.equal(w2.length, want, `seed ${seed} ${k.entityName}`);
      if (w2[0]) {
        owners++;
        assert.equal(w2[0].employerName, k.entityName);
        assert.equal(w2[0].employee ?? "primary", k.owner ?? "primary");
      }
    }
    assert.equal(loadProfile("k1_investor")(seed, 2024).k1s, undefined, "no K-1s before 2025");
  }
  assert.ok(owners > 0, "no owner W-2s drawn");
});
