#!/usr/bin/env ts-node
/**
 * Check a JSON profile spec: is it valid, how often do base households match, and is maxAttempts big
 * enough? Prints JSON with --json (used by the profile-from-english skill).
 *
 *   npm run profile:check -- retired_couple_fl
 *   npm run profile:check -- retired_couple_fl --fix     # write the recommended maxAttempts
 */
import { Command } from "commander";
import chalk from "chalk";
import fs from "fs";
import path from "path";
import { estimateMatch } from "../src/faker/profile-spec";
import { loadProfile, loadSpec, profileName } from "../src/faker/profiles";
import { useYearFolders } from "../src/config/paths";

const program = new Command();
program
  .argument("<profile>", "Spec name (profiles/<name>.json)")
  .option("--fix", "Write the recommended maxAttempts into the spec")
  .option("--sample <n>", "Sample households", "400")
  .option("--json", "Print the result as JSON")
  .parse(process.argv);
const opts = program.opts();

(() => {
  const name = profileName(program.args[0]);
  let spec;
  try { spec = loadSpec(name); } catch (e) {
    if (opts.json) console.log(JSON.stringify({ ok: false, errors: String((e as Error).message).split("\n").slice(1).map((l) => l.replace(/^\s*- /, "")) }));
    else console.error(chalk.red((e as Error).message));
    process.exit(1);
  }
  if (!spec) { console.error(chalk.red(`No spec profiles/${name}.json`)); process.exit(1); }
  useYearFolders(2025);
  const est = estimateMatch(spec, loadProfile(spec.base ?? "original_random"), parseInt(opts.sample, 10));
  const current = spec.maxAttempts ?? 500;
  const enough = est.hits > 0 && current >= est.recommendedMaxAttempts;
  if (opts.fix && est.hits && !enough) {
    const file = path.join(__dirname, "..", "profiles", `${name}.json`);
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    raw.maxAttempts = est.recommendedMaxAttempts;
    fs.writeFileSync(file, JSON.stringify(raw, null, 2) + "\n");
  }
  const result = { ok: est.hits > 0, valid: true, matchRate: est.rate, sample: est.sample, mostRestrictive: est.top,
    maxAttempts: opts.fix && est.hits ? Math.max(current, est.recommendedMaxAttempts) : current, recommendedMaxAttempts: est.recommendedMaxAttempts };
  if (opts.json) { console.log(JSON.stringify(result)); return; }
  console.log(chalk.green(`✓ profiles/${name}.json is valid`));
  console.log(`  Match rate: ${(est.rate * 100).toFixed(est.rate < 0.01 ? 2 : 1)}% of ${est.sample} sample households`);
  console.log(`  Most restrictive: ${est.top.map((x) => `${x.condition} rules out ${Math.round(x.share * 100)}%`).join(", ") || "none"}`);
  if (!est.hits) console.log(chalk.red("  Nothing matched: loosen the most restrictive conditions."));
  else if (enough || opts.fix) console.log(`  maxAttempts: ${result.maxAttempts}${opts.fix && !enough ? " (updated)" : ""} (recommended ${est.recommendedMaxAttempts})`);
  else console.log(chalk.yellow(`  maxAttempts is ${current}; ${est.recommendedMaxAttempts} recommended. Run with --fix to set it.`));
  if (!est.hits) process.exitCode = 1;
})();
