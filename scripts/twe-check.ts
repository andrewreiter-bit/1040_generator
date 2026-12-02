#!/usr/bin/env ts-node
/**
 * scripts/twe-check.ts — run the IRS Tax Withholding Estimator's 2026 UAT scenarios through
 * computeReturn and compare the annual computation (src/answerkey/twe.ts).
 *
 * The CSV is public domain (CC0). Fetch it once into cache/, pinned to the commit checked:
 *   mkdir -p cache/twe && curl -sL -o cache/twe/twe-uat-split-withholdings-2026-04-30.csv \
 *     https://raw.githubusercontent.com/IRS-Public/tax-withholding-estimator/31e040b58d57c68d17309f8c1942969d2dae93b4/src/test/resources/csv/twe-uat-split-withholdings-2026-04-30.csv
 *
 * Usage:
 *   npm run twe-check -- --csv cache/twe/twe-uat-split-withholdings-2026-04-30.csv
 *   npm run twe-check -- --csv … --scenario 7 --verbose
 */
import chalk from "chalk";
import { Command } from "commander";
import { compareTwe, readTweCsv, tweToTaxpayer } from "../src/answerkey/twe";
import { computeReturn } from "../src/tax/compute";

const opts = new Command()
  .option("--csv <file>", "The TWE UAT CSV", "tests/fixtures/twe/twe-uat-split-withholdings-2026-04-30.csv")
  .option("--scenario <ids>", "Only these scenario numbers (comma-separated)")
  .option("--tolerance <n>", "Allowed difference in dollars", "2")
  .option("--verbose", "Print every compared line, not only differences")
  .parse().opts<{ csv: string; scenario?: string; tolerance: string; verbose?: boolean }>();

const tol = Number(opts.tolerance);
const only = opts.scenario?.split(",").map((x) => x.trim());
const scenarios = readTweCsv(opts.csv).filter((s) => !only || only.includes(s.id));
let match = 0, differ = 0, skipped = 0, mapping = 0;
const byLine = new Map<string, number>();
for (const s of scenarios) {
  const c = tweToTaxpayer(s);
  const head = `${s.id.padStart(2)}. ${s.feature}`;
  if (!c.taxpayer) { skipped++; console.log(chalk.gray(`${head}\n    out of scope: ${c.outOfScope.join("; ")}`)); continue; }
  const inc = { ...c.incomeCheck! };
  try { inc.ours = Math.round(inc.ours + computeReturn(c.taxpayer).socialSecurity.taxable); } catch { /* reported below */ }
  const incomeOff = Math.abs(inc.theirs - inc.ours) > tol;
  let lines;
  try { lines = compareTwe(c); } catch (e) { differ++; console.log(chalk.red(`${head}\n    engine error: ${(e as Error).message}`)); continue; }
  const off = lines.filter((l) => Math.abs(l.theirs - l.ours) > tol);
  if (incomeOff) mapping++;
  if (!off.length && !incomeOff) match++; else differ++;
  for (const l of off) byLine.set(l.label, (byLine.get(l.label) ?? 0) + 1);
  const mark = !off.length && !incomeOff ? chalk.green("✓") : chalk.red("✗");
  console.log(`${mark} ${head}`);
  if (incomeOff) console.log(chalk.yellow(`    mapping: their pre-tax income ${inc.theirs}, ours ${inc.ours}`));
  for (const l of opts.verbose ? lines : off) console.log(`    ${l.label.padEnd(36)} theirs ${String(l.theirs).padStart(9)}  ours ${String(l.ours).padStart(9)}  ${l.ours - l.theirs ? `(${l.ours - l.theirs > 0 ? "+" : ""}${l.ours - l.theirs})` : ""}`);
}
console.log(`\n${scenarios.length} scenarios: ${chalk.green(`${match} match`)}, ${chalk.red(`${differ} differ`)} (${mapping} with an income-mapping gap), ${skipped} out of scope`);
if (byLine.size) console.log("Differences by line: " + [...byLine].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", "));
