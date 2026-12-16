/**
 * PTP unit sales (src/faker/ptp-sale.ts): § 469(k) netting with the sale's gain, the § 751 gain on Form 4797 line 10,
 * the capital gain on Form 8949 (code B), and the K-1's sales schedule, items J, K and L and the final K-1 box.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { computeReturn } from "../../src/tax/compute";
import { includedK1s, ptpReporting } from "../../src/tax/k1";
import { form4952 } from "../../src/tax/investment-interest";
import { k1Statements } from "../../src/packet/k1-statements";
import { getFieldMap } from "../../src/fieldmaps";
import { specHousehold } from "../../src/faker/profile-spec";
import type { FakeTaxpayer, ScheduleK1 } from "../../src/faker/taxpayer";
import type { ProfileSpec } from "../../src/faker/profile-spec";

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const ptp = (over: Partial<ScheduleK1>): ScheduleK1 => ({
  type: "partnership", entityName: "Test Energy LP", ein: "12-3456789", entityAddress: "1 Main St, Town, TX 75001", ownershipPct: 0.01,
  generalPartner: false, materialParticipation: false, ordinaryIncome: 0, rentalRealEstate: 0, guaranteedPayments: 0, interest: 0,
  ordinaryDividends: 0, qualifiedDividends: 0, shortTermGain: 0, longTermGain: 0, charitableCash: 0, investmentInterest: 0,
  selfEmploymentEarnings: 0, distributions: 0, foreignTaxPaid: 0, ptp: true, ...over,
});
const sale = (entire: boolean, section751Gain: number, capitalGain: number) =>
  ({ unitsHeld: 100, unitsSold: entire ? 100 : 40, dateAcquired: "01/02/2020", dateSold: "06/01/2025", proceeds: round2(1000 + section751Gain + capitalGain),
    cost: 1800, adjustedBasis: 1000, section751Gain, entire });

test("ptpReporting: a partial sale's gain frees losses up to it, shared between this year's and the prior years'", () => {
  const p = ptpReporting(ptp({ ordinaryIncome: -1000, priorYearPtpLoss: 2000, ptpSale: sale(false, 500, 300) }), round2);
  // Losses 3,000; income 800 (the sale's gain): 800 allowed, a third of it this year's loss.
  assert.deepEqual([p.currentLossAllowed, p.priorLossAllowed, p.carryforward], [266.67, 533.33, 2200]);
  assert.deepEqual([p.passiveIncome, p.nonpassiveIncome, p.scheduleE, p.section751Gain, p.capitalGain, p.qbi], [0, 0, -800, 500, 300, -300]);
});

test("ptpReporting: selling every unit frees every loss (§ 469(g)); box 1 income is used up first", () => {
  const p = ptpReporting(ptp({ ordinaryIncome: 1000, priorYearPtpLoss: 2000, ptpSale: sale(true, 3000, 500) }), round2);
  assert.deepEqual([p.passiveIncome, p.nonpassiveIncome, p.currentLossAllowed, p.priorLossAllowed, p.carryforward], [1000, 0, 0, 2000, 0]);
  assert.deepEqual([p.scheduleE, p.qbi], [-1000, 2000]);
  // No sale: the box 1 income alone frees the prior loss (as before).
  const q = ptpReporting(ptp({ ordinaryIncome: 1000, priorYearPtpLoss: 2000 }), round2);
  assert.deepEqual([q.passiveIncome, q.priorLossAllowed, q.carryforward, q.scheduleE, q.qbi], [1000, 1000, 1000, 0, 0]);
});

const val = (formId: string, key: string, t: FakeTaxpayer) =>
  Object.values(getFieldMap(formId, 2025)!.fields).find((f) => f.key === key)!.value!(t);

test("PTP sales: the 1099-B, Form 8949 (code B), Form 4797 line 10 and the K-1", () => {
  let n = 0, entire = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const t = loadProfile("k1_investor")(seed, 2025);
    const ks = includedK1s(t);
    const sold = ks.map((k, i) => ({ k, i })).filter(({ k }) => k.ptpSale);
    if (!sold.length) continue;
    const r = computeReturn(t);
    for (const { k, i } of sold) {
      const s = k.ptpSale!, at = `seed ${seed} ${k.entityName}`;
      n++; if (s.entire) entire++;
      // The draw: a partial sale's gain covers the losses with no capital loss; selling every unit may be at a loss.
      const losses = round2((k.priorYearPtpLoss ?? 0) + Math.max(0, -k.ordinaryIncome));
      const capital = round2(s.proceeds - s.adjustedBasis - s.section751Gain);
      assert.ok(s.cost > s.adjustedBasis && s.proceeds > 0, at);
      if (!s.entire) assert.ok(s.section751Gain >= losses && capital >= 0, at);
      assert.equal(ptpReporting(k, round2).carryforward, 0, at);
      // The broker's 1099-B and its Form 8949 row: box D, code B, the capital gain only.
      const row = r.capital.rows.find((x) => x.sale.ptp?.ein === k.ein)!;
      assert.ok(row, at);
      assert.deepEqual([row.sale.proceeds, row.sale.costBasis, row.sale.reporting, row.box, row.codes], [s.proceeds, s.cost, "basisReported", "D", "B"], at);
      assert.equal(row.adjustment, round2(s.cost - s.adjustedBasis - s.section751Gain), at);
      assert.equal(row.gain, capital, at);
      // Form 4797 line 10, then lines 17 and 18b.
      const f = r.capital.form4797!;
      const l10 = f.line10!.find((x) => x.dateSold === s.dateSold && x.gain === s.section751Gain);
      assert.ok(l10 && l10.description.startsWith("§ 751 "), at);
      assert.ok((f.line18b ?? 0) >= round2(f.line10!.reduce((a, x) => a + x.gain, 0)) - Math.abs(f.line11 ?? 0) - 0.005, at);
      // The K-1: item L's other decrease is the units' capital; items J and K drop; the final K-1 for every unit.
      const c = k.capitalAccount!;
      assert.equal(c.other, -s.adjustedBasis, at);
      assert.equal(c.ending, round2(c.beginning + c.contributed + c.currentYear + c.other! - c.withdrawals), at);
      if (s.entire) assert.ok(c.ending === 0 && k.finalK1 && k.ownershipPctEnding === 0 && k.liabilitiesEnding!.nonrecourse === 0, at);
      else assert.ok(!k.finalK1 && k.ownershipPctEnding! < k.ownershipPct && k.ownershipPctEnding! > 0, at);
      const view = { ...t, document: { source: t, k1Index: i } } as FakeTaxpayer;
      assert.equal(val("f1065sk1", "finalK1", view) === "Off", !s.entire, at);
      const codes = [1, 2, 3, 4].map((j) => [val("f1065sk1", `box20.${j}.code`, view), val("f1065sk1", `box20.${j}.amount`, view)]);
      assert.ok(codes.some(([code, amt]) => code === "AB" && !!amt && !amt.includes("STMT")), `${at}: box 20 code AB`);
      assert.notEqual(val("f1065sk1", "L.other", view), "", at);
      assert.notEqual(val("f1065sk1", "J.decrease.sale", view), "Off", `${at}: item J, decrease due to a sale`);
    }
  }
  assert.ok(n >= 8 && entire >= 3 && n - entire >= 3, `${n} sales, ${entire} of every unit`);
});

test("ptpReporting: selling every unit at an overall loss allows every loss, the capital loss on Form 8949 (§ 469(g))", () => {
  // A box 1 loss and a prior-year loss, a small § 751 gain and a capital loss on the units.
  const p = ptpReporting(ptp({ ordinaryIncome: -1000, priorYearPtpLoss: 2000, ptpSale: sale(true, 500, -3000) }), round2);
  assert.deepEqual([p.currentLossAllowed, p.priorLossAllowed, p.carryforward, p.passiveIncome, p.nonpassiveIncome], [1000, 2000, 0, 0, 0]);
  assert.deepEqual([p.scheduleE, p.section751Gain, p.capitalGain, p.qbi, p.netIncome], [-3000, 500, -3000, -2500, 0]);
  // Box 1 income: with the capital loss there's no overall gain, so all of it is passive (h); no net passive income
  // for Form 4952.
  const q = ptpReporting(ptp({ ordinaryIncome: 1000, priorYearPtpLoss: 500, ptpSale: sale(true, 800, -4000) }), round2);
  assert.deepEqual([q.passiveIncome, q.nonpassiveIncome, q.priorLossAllowed, q.scheduleE, q.qbi, q.netIncome], [1000, 0, 500, 500, 1300, 0]);
  // A smaller capital loss leaves an overall gain of 300, but the losses (1,500) still use up all of box 1: none in (k).
  const g = ptpReporting(ptp({ ordinaryIncome: 1000, priorYearPtpLoss: 500, ptpSale: sale(true, 800, -1000) }), round2);
  assert.deepEqual([g.passiveIncome, g.nonpassiveIncome, g.netIncome], [1000, 0, 300]);
  // Form 4952 line 4a: without the capital loss the PTP would add 1,300.
  assert.equal(ptpReporting(ptp({ ordinaryIncome: 1000, priorYearPtpLoss: 500, ptpSale: sale(true, 800, 0) }), round2).netIncome, 1300);
});

test("PTP sales at an overall loss: Schedule E column (g), Form 8949, Form 8995 and Form 4952 in sampled returns", () => {
  let overall = 0, negativeQbi = 0;
  for (const seed of [8, 92, 275, 419]) {
    const t = loadProfile("k1_investor")(seed, 2025);
    const r = computeReturn(t);
    includedK1s(t).forEach((k, i) => {
      const s = k.ptpSale;
      if (!s?.entire || s.proceeds - s.adjustedBasis - s.section751Gain >= 0) return;
      const at = `seed ${seed} ${k.entityName}`, p = ptpReporting(k, round2);
      const losses = round2((k.priorYearPtpLoss ?? 0) + Math.max(0, -k.ordinaryIncome));
      if (round2(Math.max(0, k.ordinaryIncome) + p.section751Gain + p.capitalGain - losses) < 0) overall++;
      if (p.qbi < 0) negativeQbi++;
      // Every Schedule E loss allowed in column (g) (the PTP's row and the PYA row), none carried forward.
      const rows = r.k1!.partII.filter((x) => x.k1 === i);
      assert.equal(round2(rows.reduce((a, x) => a + x.passiveLossAllowed, 0)), losses, at);
      assert.ok(rows.every((x) => x.nonpassiveLoss === 0) && p.carryforward === 0, at);
      // The capital loss on Form 8949, code B.
      const row = r.capital.rows.find((x) => x.sale.ptp?.ein === k.ein)!;
      assert.deepEqual([row.gain, row.codes], [p.capitalGain, "B"], at);
      // A negative § 199A amount reaches Form 8995 line 6 (the only REIT/PTP item here when nothing else is).
      if (r.form8995 && p.qbi < 0) assert.ok(r.form8995.reitPtp <= round2(p.qbi + t.dividend1099s.reduce((a, d) => a + (d.section199aDividends ?? 0), 0)
        + includedK1s(t).reduce((a, x) => a + (x.section199aDividends ?? 0) + (x.ptp && x !== k ? Math.max(0, ptpReporting(x, round2).qbi) : 0), 0)) + 0.005, at);
      assert.equal(p.netIncome, Math.max(0, round2(p.scheduleE + p.section751Gain + p.capitalGain)), at);
    });
  }
  assert.ok(overall >= 3 && negativeQbi >= 1, `${overall} overall losses, ${negativeQbi} negative § 199A amounts`);
});

test("PTP units' unrecaptured § 1250 gain: Unrecaptured Section 1250 Gain Worksheet line 10, Schedule D line 19 and Statement D", () => {
  let fromPtpOnly = 0, cut = 0;
  for (const seed of [4, 9, 68, 203, 327, 477]) {
    const t = loadProfile("k1_investor")(seed, 2025), at = `seed ${seed}`;
    const ks = includedK1s(t), r = computeReturn(t), d = r.capital.scheduleD!, w = d.unrecaptured1250!;
    const fromPtps = round2(ks.reduce((a, k) => a + (k.ptpSale?.unrecaptured1250Gain ?? 0), 0));
    const fromK1s = round2(ks.reduce((a, k) => a + (k.unrecaptured1250Gain ?? 0), 0));
    assert.ok(fromPtps > 0 && d.bothGains && w, at);
    ks.forEach((k, i) => {
      const s = k.ptpSale;
      if (!s?.unrecaptured1250Gain) return;
      // Part of the units' capital gain, on the sales schedule.
      assert.ok(s.unrecaptured1250Gain < round2(s.proceeds - s.adjustedBasis - s.section751Gain), at);
      const line = k1Statements(t, k, i).statements.find((x) => x.id === "D")!.lines.find((l) => l.label.startsWith("Unrecaptured section 1250"));
      assert.equal(line?.amount, s.unrecaptured1250Gain, at);
    });
    // Line 10 is added after the Form 4797 limit on lines 5–9, then lines 13–18 as before.
    assert.deepEqual([w.line5, w.line10, w.line13], [fromK1s, fromPtps, round2(w.line9 + w.line10)], at);
    assert.equal(d.line19, Math.max(0, round2(w.line13 - w.line17)), at);
    if (!fromK1s) fromPtpOnly++;
    if (w.line17 && d.line19 < w.line13) cut++;
    if (d.line19 > 0 && r.taxableIncome > 0) assert.equal(r.worksheets.scheduleDTax?.line11, d.line19, `${at}: Schedule D Tax Worksheet`);
  }
  assert.ok(fromPtpOnly >= 3 && cut >= 1, `${fromPtpOnly} from PTP units only, ${cut} cut by line 17`);
});

test("PTP sales: every sales schedule has exactly one 1099-B sale, and every PTP sale its K-1, whatever the profile ran", () => {
  const k1 = loadProfile("k1_investor"), random = loadProfile("original_random");
  const households: FakeTaxpayer[] = [
    ...Array.from({ length: 200 }, (_, i) => k1(i + 1, 2025)),
    ...Array.from({ length: 300 }, (_, i) => random(i + 1, 2025)),
    // Spec add-ons on a base that already drew PTPs: trades replace the sales, K-1s are drawn again, or both.
    ...[{ trades: [20, 30] }, { k1s: [3, 6] }, { trades: [20, 30], k1s: [3, 6] }, { k1s: [0, 0] }].flatMap((add) =>
      Array.from({ length: 40 }, (_, i) => specHousehold({ name: "t", base: "k1_investor", add: add as ProfileSpec["add"] }, k1, i + 1, 2025).taxpayer)),
  ];
  let sold = 0;
  for (const t of households) {
    const at = `seed ${t.seed}`;
    const sales = (t.capitalSales ?? []).filter((s) => s.ptp);
    for (const k of t.k1s ?? []) {
      if (!k.ptpSale) continue;
      sold++;
      const mine = sales.filter((s) => s.ptp!.ein === k.ein);
      assert.equal(mine.length, 1, `${at} ${k.entityName}: one 1099-B sale`);
      assert.deepEqual([mine[0].proceeds, mine[0].costBasis, mine[0].ptp!.section751Gain], [k.ptpSale.proceeds, k.ptpSale.cost, k.ptpSale.section751Gain], at);
    }
    for (const s of sales) assert.ok((t.k1s ?? []).some((k) => k.ptpSale && k.ein === s.ptp!.ein), `${at}: ${s.description} has its K-1`);
  }
  assert.ok(sold >= 20, `${sold} sales`);
});

test("Form 4952 line 4a counts each PTP's net passive income as investment income (Notice 88-75)", () => {
  const R = (n: number) => Math.round(n * 100) / 100;
  const base = { taxableInterest: 1000, ordinaryDividends: 500, qualifiedDividends: 200, scheduleDLine16: 0, netCapitalGain: 0 };
  const f = form4952({ paid: 3000 }, { ...base, ptpNetIncome: 1800 }, R);
  assert.deepEqual([f.line4a, f.line4c, f.line6, f.line8], [3300, 3100, 3100, 3000]);
  // The filing exception looks at interest and dividends only.
  assert.equal(form4952({ paid: 2000 }, { ...base, ptpNetIncome: 1800 }, R).required, true);   // 1,300 of interest and nonqualified dividends is under 2,000

  let seen = 0, withIncome = 0;
  for (const seed of [35, 70, 77, 251, 355, 411]) {
    const t = loadProfile("k1_investor")(seed, 2025);
    const r = computeReturn(t) as any;
    if (!r.form4952) continue;
    seen++;
    const ptp = (t.k1s ?? []).filter((k) => k.ptp).reduce((a, k) => a + Math.max(0, ptpReporting(k, R).qbi), 0);
    if (ptp > 0) withIncome++;
    assert.equal(r.form4952.line4a, R(r.taxableInterest + r.ordinaryDividends + ptp), `seed ${seed}`);
  }
  assert.ok(seen >= 3 && withIncome >= 1, `${seen} returns with Form 4952, ${withIncome} with PTP net income`);
});
