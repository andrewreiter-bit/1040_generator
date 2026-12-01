#!/usr/bin/env ts-node
/**
 * Preview what a profile produces before generating packets:
 *
 *   npm run profile:preview -- young_family_ca
 *   npm run profile:preview -- young_family_ca --seeds 40 --base-seed 200 -y 2025
 *   npm run profile:preview -- jordan_single            (works for .ts profiles too)
 *
 * For each seed: the household (filing status, children, age, state, wages) and its return (AGI,
 * total tax, refund or amount owed, number of documents). Then a summary: how many households
 * matched, how many candidates a spec needed per match, how often each form appears, and the AGI
 * range. Nothing is written.
 */
import { Command } from "commander";
import chalk from "chalk";
import fs from "fs";
import path from "path";
import { listProfiles, loadProfile, loadSpec, profileName } from "../src/faker/profiles";
import { specHousehold } from "../src/faker/profile-spec";
import { computeReturn } from "../src/tax/compute";
import { documentsFor } from "../src/tax/documents";
import { useYearFolders } from "../src/config/paths";
import { FakeTaxpayer } from "../src/faker/taxpayer";

const program = new Command();
program
  .argument("<profile>", "Profile name: a JSON spec (profiles/<name>.json) or a .ts profile")
  .option("-n, --seeds <n>", "Households to preview", "20")
  .option("-s, --base-seed <n>", "First seed", "100")
  .option("-y, --year <n>", "Tax year", "2025")
  .parse(process.argv);
const opts = program.opts();

const money = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
const pad = (s: string, n: number) => (s.length >= n ? s.slice(0, n) : s + " ".repeat(n - s.length));
const lpad = (s: string, n: number) => (s.length >= n ? s : " ".repeat(n - s.length) + s);

(() => {
  const name = profileName(program.args[0]);
  if (!listProfiles().includes(name)) {
    console.error(chalk.red(`No profile "${name}". Available: ${listProfiles().join(", ")}`));
    process.exit(1);
  }
  const year = parseInt(opts.year, 10);
  const n = parseInt(opts.seeds, 10);
  const first = parseInt(opts.baseSeed, 10);
  useYearFolders(year);
  let spec;
  try { spec = loadSpec(name); } catch (e) { console.error(chalk.red((e as Error).message)); process.exit(1); }
  const base = spec ? loadProfile(spec.base ?? "original_random") : loadProfile(name);
  const common = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")).scripts["fill:common"].match(/--forms (\S+)/)[1].split(",") as string[];

  console.log(chalk.bold(`\nProfile ${name}${spec ? " (JSON spec)" : ""}, ${year}, seeds ${first}–${first + n - 1}`));
  if (spec?.description) console.log(chalk.gray(spec.description));
  console.log(chalk.gray(`\n${pad("seed", 6)}${lpad("tries", 6)}  ${pad("status", 7)}${lpad("kids", 5)}${lpad("age", 5)}  ${pad("st", 3)}${lpad("wages", 11)}${lpad("AGI", 11)}${lpad("total tax", 11)}${lpad("refund/owed", 13)}${lpad("docs", 6)}`));
  const formCount: Record<string, number> = {};
  const agis: number[] = [];
  const unsupported: Record<string, number> = {};
  let matched = 0, tries = 0;
  const failures: string[] = [];
  for (let seed = first; seed < first + n; seed++) {
    let t: FakeTaxpayer, attempts = 1;
    try {
      if (spec) { const res = specHousehold(spec, base, seed, year); t = res.taxpayer; attempts = res.attempts; }
      else t = base(seed, year);
    } catch (e) {
      failures.push(`${seed}: ${(e as Error).message}`);
      console.log(`${pad(String(seed), 6)}${chalk.red("  no match")}`);
      continue;
    }
    matched++; tries += attempts;
    const r = computeReturn(t);
    agis.push(r.agi);
    let docs = 0;
    for (const id of common) { const k = documentsFor(id, t).length; if (k) { formCount[id] = (formCount[id] ?? 0) + 1; docs += k; } }
    for (const u of r.unsupported) unsupported[u] = (unsupported[u] ?? 0) + 1;
    const kids = t.dependents.filter((d) => ["Child", "Stepchild", "Foster child"].includes(d.relationship)).length;
    const wages = t.w2Records.filter((w) => w.employee !== "spouse" || t.filingStatus === "MFJ").reduce((a, w) => a + w.wages, 0);
    const result = r.refund ? chalk.green(`+${money(r.refund)}`) : r.amountOwed ? chalk.yellow(`-${money(r.amountOwed)}`) : "$0";
    console.log(`${pad(String(seed), 6)}${lpad(String(attempts), 6)}  ${pad(t.filingStatus, 7)}${lpad(String(kids), 5)}${lpad(String(year - Number(t.dateOfBirth.split("/")[2])), 5)}  ${pad(t.state, 3)}${lpad(money(wages), 11)}${lpad(money(r.agi), 11)}${lpad(money(r.totalTax), 11)}${lpad(result, 13 + (result.length - result.replace(/\x1b\[[0-9;]*m/g, "").length))}${lpad(String(docs), 6)}`);
  }

  console.log(chalk.bold("\nSummary"));
  console.log(`  Households: ${matched} of ${n}${failures.length ? chalk.red(` (${failures.length} without a match)`) : ""}`);
  if (spec && matched) {
    const avg = tries / matched;
    const rate = (100 / avg).toFixed(avg > 100 ? 2 : 1);
    console.log(`  Candidates per household: ${avg.toFixed(1)} on average (about ${rate}% of base households match)${avg > (spec.maxAttempts ?? 500) / 4 ? chalk.yellow(" — close to maxAttempts; loosen \"match\" or raise it") : ""}`);
  }
  if (agis.length) {
    const s = [...agis].sort((a, b) => a - b);
    console.log(`  AGI: ${money(s[0])} to ${money(s[s.length - 1])}, median ${money(s[Math.floor(s.length / 2)])}`);
    const forms = Object.entries(formCount).sort((a, b) => b[1] - a[1]).map(([f, c]) => `${f} ${c}/${matched}`);
    console.log(`  Forms (households that get each): ${forms.join(", ")}`);
  }
  const notes = Object.entries(unsupported);
  if (notes.length) console.log(chalk.yellow(`  Outside the model (reported by the validator): ${notes.map(([u, c]) => `${u} (${c})`).join("; ")}`));
  for (const f of failures.slice(0, 3)) console.log(chalk.red(`  ${f}`));
  if (failures.length) process.exitCode = 1;
  console.log("");
})();
