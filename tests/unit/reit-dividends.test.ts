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

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const box5 = (t: FakeTaxpayer) => round2(t.dividend1099s.reduce((a, d) => a + (d.section199aDividends ?? 0), 0));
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
    if (!a || !box5(t)) continue;
    n++;
    assert.equal(a.line28, box5(t), `seed ${t.seed}`);
    assert.equal(a.line29, 0);
    assert.equal(a.line30, a.line28);
    assert.equal(a.line31, round2(a.line30 * 0.2));
    assert.equal(a.line32, round2(a.line27 + a.line31));
    assert.equal(a.line37, Math.min(a.line32, a.line36));
    assert.equal(a.line40, 0);
  }
  assert.ok(n >= 20, `${n} Form 8995-A returns with box 5`);
});
