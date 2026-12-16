/**
 * Section 199A dividends (src/faker/reit-dividends.ts): Form 1099-DIV box 5, and the REIT/PTP component on
 * Form 8995 lines 6–10 and 17 and Form 8995-A lines 28–32 and 40.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { computeReturn } from "../../src/tax/compute";
import { addSection199aDividends } from "../../src/faker/reit-dividends";
import { FakeTaxpayer } from "../../src/faker/taxpayer";
import { includedK1s, k1Activities, ptpReporting } from "../../src/tax/k1";
import { partnerships } from "../../src/entity/partnership";

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const box5 = (t: FakeTaxpayer) => round2(t.dividend1099s.reduce((a, d) => a + (d.section199aDividends ?? 0), 0));
/** Form 8995 line 6: box 5, the K-1s' § 199A dividends and the PTPs' allowed net. */
const line6 = (t: FakeTaxpayer) => round2(box5(t) + includedK1s(t).reduce((a, k) => a + (k.section199aDividends ?? 0) + (k.ptp ? ptpReporting(k, round2).qbi : 0), 0));
const jordan = Array.from({ length: 150 }, (_, i) => loadProfile("jordan_single")(i + 1, 2025));
const investors = Array.from({ length: 60 }, (_, i) => loadProfile("k1_investor")(i + 1, 2025));

test("box 5: part of the nonqualified ordinary dividends, on about 45% of payers, drawn once", () => {
  let payers = 0, with5 = 0;
  for (const t of [...jordan, ...investors]) for (const d of t.dividend1099s) {
    payers++;
    assert.notEqual(d.section199aDividends, undefined, `seed ${t.seed}: every payer is drawn`);
    if (d.section199aDividends) with5++;
    assert.ok(d.section199aDividends! >= 0 && d.section199aDividends! <= round2(d.ordinaryDividends - d.qualifiedDividends) + 0.005, `seed ${t.seed} ${d.payerName}`);
  }
  assert.ok(with5 / payers > 0.3 && with5 / payers < 0.6, `${with5} of ${payers}`);
  // Drawing again leaves the amounts alone.
  const t = structuredClone(jordan[0]);
  const before = t.dividend1099s.map((d) => d.section199aDividends);
  addSection199aDividends(t);
  assert.deepEqual(t.dividend1099s.map((d) => d.section199aDividends), before);
});

test("Form 8995: box 5 alone brings the form, and 20% of it is the deduction up to the income limit", () => {
  const only = jordan.filter((t) => box5(t) > 0 && !computeReturn(t).form8995?.rows.length && !computeReturn(t).form8995?.overThreshold);
  assert.ok(only.length >= 10, `${only.length} households with only REIT dividends`);
  for (const t of only) {
    const q = computeReturn(t).form8995!;
    assert.equal(q.reitPtp, box5(t));
    assert.equal(q.reitPtpCarryforward, 0);
    assert.equal(q.reitPtpTotal, q.reitPtp);
    assert.equal(q.reitPtpComponent, round2(q.reitPtp * 0.2));
    assert.equal(q.combinedComponent, round2(q.qbiComponent + q.reitPtpComponent));
    assert.equal(q.deduction, Math.min(q.combinedComponent, q.incomeLimitation));
    assert.equal(q.reitPtpLossCarryforward, 0);
  }
});

test("Form 8995: a prior-year REIT/PTP loss nets against box 5 and carries forward what's left", () => {
  const base = jordan.find((t) => box5(t) > 100 && !computeReturn(t).form8995?.overThreshold)!;
  const loss = round2(box5(base) + 250);
  const q = computeReturn({ ...base, priorYearReitPtpLoss: loss }).form8995!;
  assert.equal(q.reitPtpCarryforward, -loss);
  assert.equal(q.reitPtpTotal, 0);
  assert.equal(q.reitPtpComponent, 0);
  assert.equal(q.reitPtpLossCarryforward, -250);
  // A smaller loss leaves part of the dividends.
  const q2 = computeReturn({ ...base, priorYearReitPtpLoss: 50 }).form8995!;
  assert.equal(q2.reitPtpTotal, round2(box5(base) - 50));
  assert.equal(q2.reitPtpLossCarryforward, 0);
});

test("Form 8995-A: lines 28–31 add the REIT component to line 27, outside the W-2 wage and UBIA limit", () => {
  let n = 0;
  for (const t of investors) {
    const a = computeReturn(t).form8995A;
    if (!a || !line6(t)) continue;
    n++;
    assert.equal(a.line28, line6(t), `seed ${t.seed}`);
    assert.equal(a.line29, 0);
    assert.equal(a.line30, a.line28);
    assert.equal(a.line31, round2(a.line30 * 0.2));
    assert.equal(a.line32, round2(a.line27 + a.line31));
    assert.equal(a.line37, Math.min(a.line32, a.line36));
    assert.equal(a.line40, 0);
  }
  assert.ok(n >= 20, `${n} Form 8995-A returns with box 5`);
});

test("K-1s: § 199A dividends are part of the nonqualified dividends, carried by the entity to every owner, and on line 6", () => {
  let n = 0;
  for (const t of investors) {
    for (const k of includedK1s(t)) {
      if (!k.section199aDividends) continue;
      n++;
      assert.ok(k.section199aDividends > 0 && k.section199aDividends <= round2(k.ordinaryDividends - k.qualifiedDividends) + 0.005, `seed ${t.seed} ${k.entityName}`);
    }
    for (const x of partnerships(t)) {
      if (!("partnership" in x)) continue;
      const hh = x.partnership.partners.find((p) => p.household)!.k1;
      if (!hh.section199aDividends) assert.ok(x.partnership.partners.every((p) => !p.k1.section199aDividends), `seed ${t.seed}`);
      else assert.ok(x.partnership.partners.every((p) => p.k1.section199aDividends! > 0
        && p.k1.section199aDividends! <= round2(p.k1.ordinaryDividends - p.k1.qualifiedDividends) + 0.01), `seed ${t.seed}: every partner's statement has them, within its nonqualified dividends`);
    }
    const q = computeReturn(t).form8995;
    if (line6(t)) assert.equal(q?.reitPtp, line6(t), `seed ${t.seed}`);
  }
  assert.ok(n >= 30, `${n} K-1s with § 199A dividends`);
});

test("PTPs: § 469(k) on their own (not Form 8582), Schedule E Part II by the overall result, no entity return", () => {
  let gain = 0, freed = 0, suspended = 0, sold = 0;
  for (const t of investors) {
    const ks = includedK1s(t);
    const r = computeReturn(t);
    ks.forEach((k, i) => {
      if (!k.ptp) return;
      const at = `seed ${t.seed} ${k.entityName}`;
      assert.ok(k.type === "partnership" && !k.generalPartner && !k.materialParticipation && !k.qbi, at);
      assert.ok(!k1Activities(t, ks).some((a) => a.k1 === i), `${at}: not a Form 8582 activity`);
      const row = r.k1!.partII.find((x) => x.k1 === i && !x.priorYearAllowed)!;
      const pya = r.k1!.partII.find((x) => x.k1 === i && x.priorYearAllowed);
      const prior = k.priorYearPtpLoss ?? 0, income = Math.max(0, k.ordinaryIncome), losses = round2(prior + Math.max(0, -k.ordinaryIncome));
      const p = r.k1!.ptps.find((x) => x.k1 === i)!;
      // A sale's gain is the PTP's income too (Forms 4797 and 8949, not Schedule E).
      const s = k.ptpSale, saleGain = s ? round2(s.proceeds - s.adjustedBasis) : 0;
      const allowed = s?.entire ? losses : Math.min(losses, round2(income + saleGain));
      if (s) sold++;
      if (!losses) gain++; else if (allowed === losses) freed++; else suspended++;
      assert.equal(p.carryforward, round2(losses - allowed), at);
      // The PTP's row is box 1's income, (h) what the losses use up (a capital loss on units all sold included); the
      // losses allowed are (g): this year's on the row, the prior years' on a "PYA" row.
      assert.equal(round2(row.passiveIncome + row.nonpassiveIncome), income, at);
      const capitalLoss = s?.entire ? Math.max(0, round2(s.adjustedBasis + s.section751Gain - s.proceeds)) : 0;
      assert.equal(row.passiveIncome, Math.min(income, round2(allowed + capitalLoss)), at);
      assert.equal(round2(row.passiveLossAllowed + (pya?.passiveLossAllowed ?? 0)), allowed, at);
      assert.ok(row.passiveLossAllowed <= Math.max(0, -k.ordinaryIncome) && (pya?.passiveLossAllowed ?? 0) <= prior, at);
      if (pya) assert.ok(pya.name === `PYA ${k.entityName}` && !pya.passiveIncome && !pya.nonpassiveIncome, at);
      assert.equal(row.nonpassiveLoss, 0, at);
    });
    assert.ok(partnerships(t).every((x) => !("partnership" in x) || !includedK1s(t)[x.partnership.k1Index].ptp), `seed ${t.seed}`);
  }
  assert.ok(gain >= 5 && freed >= 1 && suspended >= 1 && sold >= 3, `${gain} with no losses, ${freed} losses all freed, ${suspended} partly suspended, ${sold} sales`);
});
