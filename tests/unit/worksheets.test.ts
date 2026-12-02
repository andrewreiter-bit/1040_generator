/** Computation worksheets and the return summary: every worksheet adds up and ties to the form it supports. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeReturn } from "../../src/tax/compute";
import { loadProfile } from "../../src/faker/profiles";
import { returnSummary, worksheetsFor } from "../../src/packet/worksheets";
import { incomeDocuments } from "../../src/packet/front-matter";
import { StatementLine } from "../../src/packet/statement-pages";

const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 0.011, `${what}: ${a} vs ${b}`);
const amt = (lines: StatementLine[], n: string) => lines.find((l) => l.line === n)!.amount!;

test("the worksheets tie to the return across profiles and years", () => {
  let qdcg = 0, ssb = 0, clwa = 0;
  for (const p of ["original_random", "rivera_mfj", "jordan_single", "retired_single", "k1_investor"]) {
    for (const year of [2024, 2025]) for (let seed = 1; seed <= 25; seed++) {
      const t = loadProfile(p)(seed, year);
      const r = computeReturn(t);
      const at = `${p} ${year} seed ${seed}`;
      for (const st of worksheetsFor("f1040", t)) {
        if (st.id === "QDCG") {
          qdcg++;
          const L = (n: number) => amt(st.lines, String(n));
          near(L(25), r.tax, `${at} QDCG 25 = 1040 line 16`);
          near(L(1), r.taxableIncome, `${at} QDCG 1 = line 15`);
          near(L(4), L(2) + L(3), `${at} QDCG 4`);
          near(L(5), Math.max(0, L(1) - L(4)), `${at} QDCG 5`);
          near(L(9), L(7) - L(8), `${at} QDCG 9`);
          near(L(23), L(18) + L(21) + L(22), `${at} QDCG 23`);
          near(L(25), Math.min(L(23), L(24)), `${at} QDCG 25`);
        }
        if (st.id === "SSB") {
          ssb++;
          near(amt(st.lines, "1"), r.socialSecurity.line1, `${at} SSB 1 = line 6a`);
          near(amt(st.lines, "18"), r.socialSecurity.taxable, `${at} SSB 18 = line 6b`);
          near(amt(st.lines, "5"), amt(st.lines, "2") + amt(st.lines, "3") + amt(st.lines, "4"), `${at} SSB 5`);
        }
        for (const l of st.lines) assert.ok(l.informational || l.flowsTo, `${at} ${st.id} line ${l.line}`);
      }
      for (const st of worksheetsFor("f1040s8", t)) {
        clwa++;
        near(amt(st.lines, "3"), Math.max(0, amt(st.lines, "1") - amt(st.lines, "2")), `${at} CLWA 3`);
        near(amt(st.lines, "3"), r.schedule8812.taxLimit, `${at} CLWA 3 = Schedule 8812 line 13`);
      }
      const summary = returnSummary(t).flatMap((s) => s.lines);
      const v = (label: RegExp) => summary.find((l) => label.test(l.label))?.amount;
      near(v(/^Adjusted gross income/)!, r.agi, `${at} summary AGI`);
      near(v(/^Total tax/)!, r.totalTax, `${at} summary total tax`);
      near(v(/^(Refund|Amount you owe)$/)!, r.refund || r.amountOwed, `${at} summary result`);
    }
  }
  assert.ok(qdcg > 20 && ssb > 5 && clwa > 20, `exercised: QDCG ${qdcg}, SSB ${ssb}, CLWA ${clwa}`);
});

test("the student loan interest worksheet (no profile draws student loans yet)", () => {
  let checked = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const t = loadProfile("original_random")(seed, 2025);
    if (t.filingStatus === "MFS") continue;
    t.studentLoanInterestPaid = 2400;
    const r = computeReturn(t);
    const [w] = worksheetsFor("f1040s1", t);
    assert.ok(w && w.id === "SLI", `seed ${seed}: no worksheet`);
    near(amt(w.lines, "9"), r.schedule1.studentLoanInterest, `seed ${seed} SLI 9 = Schedule 1 line 21`);
    near(amt(w.lines, "4"), amt(w.lines, "2") - amt(w.lines, "3"), `seed ${seed} SLI 4`);
    near(amt(w.lines, "9"), amt(w.lines, "1") - amt(w.lines, "8"), `seed ${seed} SLI 9`);
    checked++;
  }
  assert.ok(checked > 10);
});

test("carryover worksheet: capital loss carryovers follow the Capital Loss Carryover Worksheet", async () => {
  const { capitalLossCarryover, carryoverWorksheets } = await import("../../src/packet/worksheets");
  const base = loadProfile("jordan_single");
  const sale = (term: "short" | "long", loss: number) => ({
    owner: "primary" as const, brokerName: "Test Securities", brokerTin: "12-3456789", description: `${term} sale`,
    dateAcquired: term === "short" ? "02/01/2025" : "02/01/2020", dateSold: "11/01/2025", proceeds: 1000, costBasis: 1000 + loss, reporting: "basisReported" as const,
  });
  // Short-term loss only: $10,000 loss, $3,000 allowed → $7,000 short-term carryover.
  let t = base(7, 2025);
  t.capitalSales = [sale("short", 10000)]; t.dividend1099s = t.dividend1099s.map((d) => ({ ...d, totalCapitalGain: 0 })); t.capitalLossCarryover = undefined;
  let c = capitalLossCarryover(t)!;
  assert.ok(c, "a carryover");
  near(c.shortTerm, 7000, "short-term carryover");
  near(c.longTerm, 0, "long-term carryover");
  // Short-term $2,000 and long-term $8,000 losses: the $3,000 allowed uses the short-term loss first,
  // so nothing short-term carries over and $7,000 long-term does.
  t = base(7, 2025);
  t.capitalSales = [sale("short", 2000), sale("long", 8000)]; t.dividend1099s = t.dividend1099s.map((d) => ({ ...d, totalCapitalGain: 0 })); t.capitalLossCarryover = undefined;
  c = capitalLossCarryover(t)!;
  near(c.shortTerm, 0, "mixed: short-term");
  near(c.longTerm, 7000, "mixed: long-term");
  const ws = carryoverWorksheets(t);
  assert.deepEqual(ws.map((w) => w.id), ["CLCW", "CARRY"]);
  const carry = ws[1].lines.find((l) => /Long-term capital loss/.test(l.label))!;
  near(carry.amount!, 7000, "worksheet line");
  assert.match(carry.flowsTo!, /Schedule D line 14/);
});

test("carryover worksheet: passive, QBI and adoption carryovers match the return; nothing → no worksheet", async () => {
  const { carryoverWorksheets } = await import("../../src/packet/worksheets");
  let shown = 0, none = 0;
  for (const p of ["original_random", "k1_investor"]) for (let seed = 1; seed <= 150; seed++) {
    const t = loadProfile(p)(seed, 2025);
    const r = computeReturn(t);
    const ws = carryoverWorksheets(t);
    const lines = ws.find((w) => w.id === "CARRY")?.lines ?? [];
    const passive = lines.filter((l) => /^Passive activity loss/.test(l.label)).reduce((a, l) => a + (l.amount ?? 0), 0);
    near(passive, r.form8582?.unallowedCarryforward ?? 0, `${p} ${seed}: passive carryover`);
    const qbi = lines.find((l) => /business loss/.test(l.label))?.amount ?? 0;
    near(qbi, -(r.form8995A?.lossCarryforward ?? r.form8995?.lossCarryforward ?? 0), `${p} ${seed}: QBI`);
    near(lines.find((l) => /Adoption/.test(l.label))?.amount ?? 0, r.form8839?.carryforward ?? 0, `${p} ${seed}: adoption`);
    for (const l of lines) assert.ok(l.flowsTo && l.from && (l.amount ?? 0) > 0, `${p} ${seed}: ${l.label}`);
    if (ws.length) shown++; else none++;
  }
  assert.ok(shown > 5 && none > 100, `${shown} with carryovers, ${none} without`);
});

test("front matter: the income-document list covers every document, and Form 8879 ties to the return", async () => {
  const { filingInstructions } = await import("../../src/packet/front-matter");
  const { getFieldMap } = await import("../../src/fieldmaps");
  const { includedW2s } = await import("../../src/tax/household");
  for (const p of ["original_random", "k1_investor", "retired_single"]) for (let seed = 1; seed <= 20; seed++) {
    const t = loadProfile(p)(seed, 2025);
    const r = computeReturn(t);
    const rows = incomeDocuments(t)[0]?.table?.rows ?? [];
    const count = (doc: RegExp) => rows.filter((x) => doc.test(String(x.doc))).length;
    assert.equal(count(/^W-2$/), includedW2s(t).length, `${p} ${seed} W-2s`);
    assert.equal(count(/^1099-INT$/), t.interest1099s.filter((x) => !x.consolidated).length, `${p} ${seed} 1099-INTs`);
    assert.equal(count(/^K-1/), (t.k1s ?? []).filter((k) => k.owner !== "spouse" || t.filingStatus === "MFJ").length, `${p} ${seed} K-1s`);
    const result = filingInstructions(t)[0].lines.find((l) => /^(Refund|Balance due)$/.test(l.label));
    if (r.refund > 0) near(result!.amount!, r.refund, `${p} ${seed} refund`); else if (r.amountOwed > 0) near(result!.amount!, r.amountOwed, `${p} ${seed} owed`);
    const m = getFieldMap("f8879", 2025)!;
    const val = (key: string) => Object.values(m.fields).find((f) => f.key === key)!.value!(t);
    assert.equal(val("line1"), String(Math.round(r.agi)), `${p} ${seed} 8879 line 1`);
    assert.equal(val("line2"), String(Math.round(r.totalTax)), `${p} ${seed} 8879 line 2`);
    assert.equal(val("line3"), String(Math.round(r.w2Withholding + r.form1099Withholding)), `${p} ${seed} 8879 line 3`);
  }
});

test("student loan interest: drawn for some younger households, deducted with its worksheet, listed as a 1098-E", () => {
  let drawn = 0, deducted = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const t = loadProfile("rivera_mfj")(seed, 2025);
    assert.equal(loadProfile("rivera_mfj")(seed, 2024).studentLoanInterestPaid, undefined, "not before 2025");
    if (!t.studentLoanInterestPaid) continue;
    drawn++;
    assert.ok(t.studentLoanInterestPaid >= 200 && t.studentLoanInterestPaid <= 3200);
    assert.ok(incomeDocuments(t)[0].table!.rows.some((x) => x.doc === "1098-E" && x.from === t.studentLoanLender!.name));
    const r = computeReturn(t);
    if (r.schedule1.studentLoanInterest <= 0) continue;
    deducted++;
    assert.ok(r.schedule1.studentLoanInterest <= 2500);
    const ws = worksheetsFor("f1040s1", t).find((w) => w.id === "SLI")!;
    assert.equal(ws.lines.find((l) => l.line === "9")!.amount, r.schedule1.studentLoanInterest);
  }
  assert.ok(drawn >= 10 && deducted >= 3, `drawn ${drawn}, deducted ${deducted}`);
});

test("IRA deduction worksheet: printed behind Schedule 1, line 13 ties to line 20", () => {
  let seen = 0;
  for (const p of ["original_random", "rivera_mfj", "jordan_single"]) for (let seed = 1; seed <= 150; seed++) {
    const t = loadProfile(p)(seed, 2025);
    const r = computeReturn(t);
    const ws = worksheetsFor("f1040s1", t).find((w) => w.id === "IRA");
    assert.equal(!!ws, !!r.schedule1.iraWorksheet, `${p} ${seed}`);
    if (!ws) continue;
    seen++;
    assert.equal(ws.table!.totals!.you, r.schedule1.iraDeduction);
    const rows = ws.table!.rows;
    const twelve = rows.find((x) => x.line === "12")!;
    assert.equal(Math.round((Number(twelve.you) + Number(twelve.spouse ?? 0)) * 100) / 100, r.schedule1.iraDeduction);
    assert.equal("spouse" in rows[0], t.filingStatus === "MFJ");
  }
  assert.ok(seen >= 5, `${seen} IRA worksheets`);
});
