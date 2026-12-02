/**
 * 2026 cross-check: every in-scope IRS Tax Withholding Estimator UAT scenario must match the engine
 * within $2 on every compared line, except the known differences below (each one on the estimator's side).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "path";
import { compareTwe, readTweCsv, tweToTaxpayer } from "../../src/answerkey/twe";

const CSV = path.join(__dirname, "..", "fixtures", "twe", "twe-uat-split-withholdings-2026-04-30.csv");

/** Scenario column → lines allowed to differ, and why. */
const KNOWN: Record<number, { lines: string[]; why: string }> = {
  2: { lines: ["CTC + ODC", "Nonrefundable credits", "Total tax after refundable credits"], why: "no-SSN filer: children count for the credit for other dependents (Schedule 8812 instructions); the estimator gives none" },
  58: { lines: ["CTC + ODC", "Nonrefundable credits", "Total tax after refundable credits"], why: "same, married filing separately" },
  66: { lines: ["CTC + ODC", "Nonrefundable credits", "Total tax after refundable credits"], why: "same, married filing separately" },
  6: { lines: ["EITC", "Total tax after refundable credits"], why: "the EIC Table phases out from the middle of the $50 row; the estimator uses actual income ($6)" },
  36: { lines: ["NIIT", "Total tax after refundable credits"], why: "the estimator counts a pension as investment income; § 1411(c)(5) excludes qualified-plan distributions" },
};

test("TWE 2026 scenarios: in-scope scenarios match except the known differences", () => {
  const scenarios = readTweCsv(CSV);
  assert.equal(scenarios.length, 86);
  let inScope = 0;
  const problems: string[] = [];
  for (const s of scenarios) {
    const c = tweToTaxpayer(s);
    if (!c.taxpayer) continue;
    inScope++;
    const allowed = KNOWN[s.column]?.lines ?? [];
    for (const l of compareTwe(c)) {
      if (Math.abs(l.theirs - l.ours) > 2 && !allowed.includes(l.label)) problems.push(`column ${s.column} (${s.id}. ${s.feature}) ${l.label}: theirs ${l.theirs}, ours ${l.ours}`);
    }
  }
  assert.deepEqual(problems, []);
  assert.ok(inScope >= 60, `${inScope} scenarios in scope (was 60)`);
});
