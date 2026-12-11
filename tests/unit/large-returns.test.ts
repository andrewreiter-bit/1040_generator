/** Large-return statements: consolidated trades, Form 8949 in summary form, depreciation reports. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeReturn } from "../../src/tax/compute";
import { form8949Row } from "../../src/tax/capital";
import { cents } from "../../src/tax/rounding";
import { loadProfile } from "../../src/faker/profiles";
import { addBusinessDepreciation, addTrades } from "../../src/faker/trades";
import { documentsFor } from "../../src/tax/documents";
import { form8949Copies, form8949Summary, SUMMARY_8949_ROWS } from "../../src/fieldmaps/capital";
import { consolidatedBrokers, consolidatedStatement, form8949Statement } from "../../src/packet/capital-statements";
import { scheduleCDepreciation, scheduleEDepreciation } from "../../src/packet/depreciation";
import { validateSpec } from "../../src/faker/profile-spec";

const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 0.011, `${what}: ${a} vs ${b}`);
const round2 = (n: number) => Math.round(n * 100) / 100;
const investor = loadProfile("k1_investor");

test("investor trades: consolidated, no per-sale 1099-Bs, and the household's net gain matches", () => {
  for (let seed = 1; seed <= 15; seed++) {
    const t = investor(seed, 2025);
    const n = t.capitalSales?.length ?? 0;
    assert.ok(n >= 20 && n <= 60, `seed ${seed}: ${n} trades`);
    assert.ok(t.capitalSales!.every((s) => s.consolidated && s.account && s.cusip));
    near(t.capitalGains!, round2(t.capitalSales!.reduce((a, s) => a + form8949Row(s, cents).gain, 0)), `seed ${seed} net gain`);
    assert.equal(documentsFor("f1099b", t).length, 0, `seed ${seed}: no per-sale 1099-Bs`);
    const r = computeReturn(t);
    const brokers = consolidatedBrokers(t);
    assert.ok(brokers.length >= 1 && brokers.length <= 3);
    let proceeds = 0;
    for (const b of brokers) {
      const { sections } = consolidatedStatement(t, b);
      proceeds += sections.find((x) => x.id === "Summary")!.lines.filter((l) => /proceeds \(box 1d\)$/.test(l.label)).reduce((a, l) => a + (l.amount ?? 0), 0);
      for (const st of sections.filter((x) => x.table)) for (const row of st.table!.rows) assert.match(String(row.on), /^(Sch D line (1a|8a)|Form 8949 box [A-F])$/);
    }
    near(round2(proceeds), round2(r.capital.rows.filter((x) => x.sale.consolidated).reduce((a, x) => a + x.proceeds, 0)), `seed ${seed} statement proceeds`);
  }
});

test("Form 8949 in summary form: one row per box with its totals; the statement ties to Schedule D", () => {
  const prev = process.env.WORKSHEETS;
  try {
    let seen = 0;
    for (let seed = 1; seed <= 200 && seen < 3; seed++) {
      const t = investor(seed, 2025);
      const r = computeReturn(t);
      const rows = r.capital.rows.filter((x) => !x.directToScheduleD);
      const crowded = (["A", "B", "C", "D", "E", "F"] as const).some((b) => rows.filter((x) => x.box === b).length > SUMMARY_8949_ROWS);
      delete process.env.WORKSHEETS;
      assert.equal(form8949Summary(t), false, "off without statements");
      process.env.WORKSHEETS = "1";
      assert.equal(form8949Summary(t), crowded);
      if (!crowded) continue;
      seen++;
      const parts = form8949Copies(t).flatMap((c) => [c.short, c.long]).filter(Boolean);
      for (const p of parts) {
        assert.equal(p!.rows.length, 1);
        const row = p!.rows[0];
        assert.equal(row.sale.description, "See attached statement");
        const box = rows.filter((x) => x.box === p!.box);
        near(row.gain, round2(box.reduce((a, x) => a + x.gain, 0)), `seed ${seed} box ${p!.box} gain`);
        near(row.proceeds, round2(box.reduce((a, x) => a + x.proceeds, 0)), `seed ${seed} box ${p!.box} proceeds`);
      }
      const d = r.capital.scheduleD!;
      const line: Record<string, number> = { A: d.line1b.gain, B: d.line2.gain, C: d.line3.gain, D: d.line8b.gain, E: d.line9.gain, F: d.line10.gain };
      for (const st of form8949Statement(t)) near(Number(st.table!.totals!.h), line[st.id.slice(-1)], `seed ${seed} ${st.id} → Schedule D`);
    }
    assert.ok(seen >= 1, "no investor household with a crowded Form 8949 box in 200 seeds");
  } finally {
    if (prev === undefined) delete process.env.WORKSHEETS; else process.env.WORKSHEETS = prev;
  }
});

test("depreciation reports add up to Schedule E line 18 and Schedule C line 13", () => {
  let e = 0, c = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const t = loadProfile("original_random")(seed, 2025);
    const before = computeReturn(loadProfile("original_random")(seed, 2025));
    addBusinessDepreciation(t);
    const r = computeReturn(t);
    r.scheduleC.forEach((sc, i) => {
      near(sc.netProfit, before.scheduleC[i].netProfit, `seed ${seed}: net profit unchanged`);
      for (const st of scheduleCDepreciation(t, i)) {
        c++;
        near(Number(st.table!.totals!.current), sc.expenseLines["13"], `seed ${seed} Schedule C ${i + 1}`);
        for (const a of st.table!.rows) assert.ok(Number(a.accum) <= Number(a.cost) + 0.01, `seed ${seed} ${a.description}`);
      }
    });
    for (const st of scheduleEDepreciation(t)) {
      e++;
      const i = st.id.charCodeAt(st.id.length - 1) - 65;   // DEPR-E-A, -B, … (column letters run on past C across copies)
      near(Number(st.table!.totals!.current), r.scheduleE!.columns[i].expenseLines["18"], `seed ${seed} Schedule E ${st.id}`);
      for (const a of st.table!.rows) assert.ok(Number(a.accum) <= Number(a.cost) + 0.01, `seed ${seed} ${a.description}`);
    }
  }
  assert.ok(e > 10 && c > 10, `reports: Schedule E ${e}, Schedule C ${c}`);
});

test("profile specs accept add.trades and add.depreciation", () => {
  assert.deepEqual(validateSpec({ name: "x", add: { trades: [10, 30], depreciation: true } }), []);
  assert.ok(validateSpec({ name: "x", add: { trades: [30, 10] } }).length > 0);
  const t = loadProfile("original_random")(5, 2025);
  addTrades(t, 12);
  assert.equal(t.capitalSales!.length, 12);
});

test("investor estimated payments: four equal \$100-rounded payments leave a small balance either way", async () => {
  const { addEstimatedPayments } = await import("../../src/faker/trades");
  let paid = 0;
  for (let seed = 1; seed <= 15; seed++) {
    const t = investor(seed, 2025);
    const again = investor(seed, 2025);
    assert.equal(t.estimatedTaxPayments ?? 0, again.estimatedTaxPayments ?? 0, "deterministic");
    if (!t.estimatedPaymentsQuarterly) continue;
    paid++;
    assert.equal(t.estimatedPaymentsQuarterly % 100, 0);
    const before = computeReturn({ ...t, estimatedTaxPayments: 0 }).amountOwed;
    const r = computeReturn(t);
    const net = r.refund - r.amountOwed;
    assert.ok(Math.abs(net) <= before * 0.16 + 400, `seed ${seed}: before ${before}, after ${net}`);
  }
  assert.ok(paid >= 5, `${paid} investor households made estimated payments`);
  const t = loadProfile("original_random")(3, 2025);
  addEstimatedPayments(t);
  assert.ok(computeReturn(t).amountOwed < 1000 || !!t.estimatedPaymentsQuarterly);
  assert.deepEqual(validateSpec({ name: "x", add: { estimatedPayments: true } }), []);
});

test("broker dividends and interest: on the consolidated statement, not separate 1099s, and in the totals", () => {
  for (let seed = 1; seed <= 10; seed++) {
    const t = investor(seed, 2025);
    const brokers = consolidatedBrokers(t);
    const div = t.dividend1099s.filter((d) => d.consolidated), int = t.interest1099s.filter((d) => d.consolidated);
    assert.deepEqual(div.map((d) => d.payerName).sort(), [...brokers].sort(), `seed ${seed} DIV per broker`);
    assert.deepEqual(int.map((d) => d.payerName).sort(), [...brokers].sort(), `seed ${seed} INT per broker`);
    assert.equal(documentsFor("f1099div", t).length, t.dividend1099s.length - div.length);
    assert.equal(documentsFor("f1099int", t).length, t.interest1099s.length - int.length);
    near(t.totalDividends, round2(t.dividend1099s.reduce((a, d) => a + d.ordinaryDividends, 0)), `seed ${seed} dividends total`);
    for (const d of div) assert.ok(d.qualifiedDividends <= d.ordinaryDividends);
    for (const b of brokers) {
      const { sections } = consolidatedStatement(t, b);
      const d = sections.find((x) => x.id === "1099DIV")!, i = sections.find((x) => x.id === "1099INT")!;
      near(d.lines.find((l) => l.line === "1a")!.amount!, div.find((x) => x.payerName === b)!.ordinaryDividends, `seed ${seed} ${b} 1a`);
      near(i.lines.find((l) => l.line === "1")!.amount!, int.find((x) => x.payerName === b)!.interestIncome, `seed ${seed} ${b} INT 1`);
    }
    const again = investor(seed, 2025);
    assert.deepEqual(again.dividend1099s, t.dividend1099s, "deterministic");
  }
});
