/** Computation worksheets and the return summary: every worksheet adds up and ties to the form it supports. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeReturn } from "../../src/tax/compute";
import { loadProfile } from "../../src/faker/profiles";
import { returnSummary, worksheetsFor } from "../../src/packet/worksheets";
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
