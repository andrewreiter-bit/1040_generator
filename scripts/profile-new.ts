#!/usr/bin/env ts-node
/**
 * profile:new — a short question-and-answer wizard that writes a JSON profile spec
 * (profiles/<name>.json, see docs/profiles.md) and previews it.
 *
 *   npm run profile:new
 *   npm run profile:new -- --force          # allow replacing an existing spec
 *
 * Every question but the name can be skipped with Enter ("any"). Ranges are typed as "2", "1-3",
 * "80k-150k" or "50k+". Answers can also be piped in, one per line (used by the tests).
 */
import { Command } from "commander";
import chalk from "chalk";
import fs from "fs";
import path from "path";
import readline from "readline";
import { execFileSync } from "child_process";
import { ProfileSpec, mismatch, validateSpec } from "../src/faker/profile-spec";
import { listProfiles, loadProfile } from "../src/faker/profiles";
import { useYearFolders } from "../src/config/paths";

const program = new Command();
program
  .option("--force", "Replace an existing spec with the same name")
  .option("--no-preview", "Don't preview the spec after writing it")
  .option("--preview-seeds <n>", "Households to preview", "5")
  .parse(process.argv);
const opts = program.opts();

const ROOT = path.join(__dirname, "..");
type Range = [number, number];

/** Common "must include" choices, shown as a numbered list. */
const FORM_CHOICES: Array<[string, string]> = [
  ["f1040sc", "Self-employment business (Schedule C)"],
  ["f1040se", "Rental property or K-1s (Schedule E)"],
  ["f1099b", "Stock sales (1099-B, Form 8949, Schedule D)"],
  ["f1099int", "Interest income (1099-INT)"],
  ["f1099div", "Dividends (1099-DIV)"],
  ["f1099r", "Pension or IRA distributions (1099-R)"],
  ["f8863", "Education credit (Form 8863, 1098-T)"],
  ["f2441", "Child and dependent care credit (Form 2441)"],
  ["f8889", "Health savings account (Form 8889)"],
  ["f8962", "Marketplace health insurance (Form 8962, 1095-A)"],
  ["fw2g", "Gambling winnings (W-2G)"],
];
const STATUSES = ["Single", "MFJ", "MFS", "HOH", "QSS"];

// ── Input: a terminal, or answers piped in one per line ────────────────────────
let piped: string[] | undefined;
let rl: readline.Interface | undefined;
async function ask(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    if (!piped) piped = fs.readFileSync(0, "utf8").split(/\r?\n/);
    const a = piped.shift() ?? "";
    console.log(`${question}${a}`);
    return a.trim();
  }
  rl ??= readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) => rl!.question(question, (a) => res(a.trim())));
}

/** Ask until `parse` accepts the answer (it returns the value, or throws a message to show). */
async function askUntil<T>(question: string, parse: (a: string) => T): Promise<T> {
  for (let tries = 0; ; tries++) {
    const a = await ask(question);
    try { return parse(a); } catch (e) {
      console.log(chalk.yellow(`  ${(e as Error).message}`));
      if (!process.stdin.isTTY && tries > 0) throw e;   // piped answers: don't loop forever
    }
  }
}

const amount = (s: string): number => {
  const m = /^\$?([\d,.]+)\s*([km]?)$/i.exec(s.trim());
  if (!m) throw new Error(`"${s}" isn't an amount (try 80000, 80k or 1.2m)`);
  return Math.round(parseFloat(m[1].replace(/,/g, "")) * (m[2].toLowerCase() === "k" ? 1e3 : m[2].toLowerCase() === "m" ? 1e6 : 1));
};
/** "" → undefined; "2" → [2, 2]; "1-3"; "80k-150k"; "50k+" → [50000, 1e9]. */
function range(a: string, opts: { money?: boolean; lo?: number; hi?: number } = {}): Range | undefined {
  if (!a || /^any$/i.test(a)) return undefined;
  const num = opts.money ? amount : (s: string) => { const n = Number(s.trim()); if (!Number.isInteger(n)) throw new Error(`"${s}" isn't a whole number`); return n; };
  let r: Range;
  if (/\+$/.test(a)) r = [num(a.slice(0, -1)), opts.hi ?? 1e9];
  else if (a.includes("-")) { const [x, y] = a.split("-"); r = [num(x), num(y)]; }
  else { const n = num(a); r = [n, n]; }
  if (r[0] > r[1]) throw new Error(`the first number must not be larger than the second`);
  if (opts.lo !== undefined && r[0] < opts.lo) throw new Error(`must be at least ${opts.lo}`);
  if (opts.hi !== undefined && r[1] > opts.hi) throw new Error(`must be at most ${opts.hi}`);
  return r;
}

(async () => {
  console.log(chalk.bold("\nNew profile spec") + chalk.gray("  (Enter skips a question = any)\n"));
  const existing = listProfiles();
  const name = await askUntil("Profile name (lowercase, e.g. retired_couple_fl): ", (a) => {
    if (!/^[a-z0-9_]+$/.test(a)) throw new Error("Use lowercase letters, digits and underscores only");
    if (existing.includes(a) && !(opts.force && fs.existsSync(path.join(ROOT, "profiles", `${a}.json`)))) {
      throw new Error(fs.existsSync(path.join(ROOT, "profiles", `${a}.json`)) ? `profiles/${a}.json exists (use --force to replace it)` : `"${a}" is a built-in profile; pick another name`);
    }
    return a;
  });
  const description = await ask("Description (one sentence): ");
  const statuses = await askUntil(`Filing status (${STATUSES.join(", ")}; several with commas): `, (a) => {
    if (!a) return undefined;
    const list = a.split(",").map((s) => s.trim()).map((s) => STATUSES.find((x) => x.toLowerCase() === s.toLowerCase()) ?? s);
    const bad = list.filter((s) => !STATUSES.includes(s));
    if (bad.length) throw new Error(`Not a filing status: ${bad.join(", ")}`);
    return list;
  });
  const children = await askUntil("Number of children (e.g. 2 or 1-3): ", (a) => range(a, { lo: 0, hi: 10 }));
  const age = await askUntil("Age of the primary filer (e.g. 30-45 or 65+): ", (a) => range(a, { lo: 14, hi: 110 }));
  const states = await askUntil("States (2-letter codes, e.g. CA, NY — each one narrows the search a lot): ", (a) => {
    if (!a) return undefined;
    const list = a.split(/[,\s]+/).filter(Boolean).map((s) => s.toUpperCase());
    const bad = list.filter((s) => !/^[A-Z]{2}$/.test(s));
    if (bad.length) throw new Error(`Not a state code: ${bad.join(", ")}`);
    return list;
  });
  const wages = await askUntil("Total W-2 wages (e.g. 80k-150k or 200k+): ", (a) => range(a, { money: true, lo: 0 }));
  console.log(chalk.gray("\nForms the return must include:"));
  FORM_CHOICES.forEach(([, label], i) => console.log(chalk.gray(`  ${String(i + 1).padStart(2)}. ${label}`)));
  const forms = await askUntil("Numbers, separated by commas: ", (a) => {
    if (!a) return undefined;
    const picks = a.split(/[,\s]+/).filter(Boolean).map(Number);
    const bad = picks.filter((n) => !Number.isInteger(n) || n < 1 || n > FORM_CHOICES.length);
    if (bad.length) throw new Error(`Pick numbers from 1 to ${FORM_CHOICES.length}`);
    return [...new Set(picks)].map((n) => FORM_CHOICES[n - 1][0]);
  });
  const itemize = await askUntil("Every return itemizes (Schedule A)? (y/N): ", (a) => {
    if (!a || /^n(o)?$/i.test(a)) return false;
    if (/^y(es)?$/i.test(a)) return true;
    throw new Error("Answer y or n");
  });
  const k1s = await askUntil("Schedules K-1 to add, 2025 on (e.g. 2-5; Enter for none): ", (a) => range(a, { lo: 0, hi: 40 }));
  const lastName = await askUntil("Family surname (Enter keeps the drawn one): ", (a) => {
    if (a && !/^[A-Za-z][A-Za-z' -]*$/.test(a)) throw new Error("Use letters, spaces, hyphens or apostrophes");
    return a || undefined;
  });
  rl?.close();

  const spec: ProfileSpec = { name };
  if (description) spec.description = description;
  const match: NonNullable<ProfileSpec["match"]> = {};
  if (statuses) match.filingStatus = (statuses.length === 1 ? statuses[0] : statuses) as never;
  if (children) match.children = children;
  if (age) match.age = age;
  if (states) match.state = states;
  if (wages) match.wages = wages;
  if (forms?.length) match.forms = forms;
  if (Object.keys(match).length) spec.match = match;
  if (lastName) spec.identity = { lastName };
  if (itemize || k1s) spec.add = { ...(itemize ? { itemize: true } : {}), ...(k1s ? { k1s } : {}) };
  const errs = validateSpec(spec, `profiles/${name}.json`);
  if (errs.length) {
    console.error(chalk.red(`\nThe spec has problems:\n  - ${errs.join("\n  - ")}`));
    process.exit(1);
  }

  // How often do base households match? Sample 400 and size maxAttempts so a household is almost
  // always found (a miss chance of about e^-8 per household), or warn when nothing matches.
  useYearFolders(2025);
  const base = loadProfile("original_random");
  const SAMPLE = 400;
  let hits = 0;
  const failed: Record<string, number> = {};
  for (let i = 1; i <= SAMPLE; i++) {
    const why = mismatch(spec, base(900000 + i, 2025));
    if (!why.length) hits++;
    for (const w of why) failed[w] = (failed[w] ?? 0) + 1;
  }
  const rate = hits / SAMPLE;
  const top = Object.entries(failed).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} (${Math.round((100 * n) / SAMPLE)}%)`).join(", ");
  if (!hits) {
    console.log(chalk.yellow(`\n! None of ${SAMPLE} sample households matched. The conditions that rule out the most: ${top}. The spec is saved anyway; loosen those in profiles/${name}.json.`));
    spec.maxAttempts = 20000;
  } else {
    const needed = Math.min(20000, Math.max(500, Math.ceil(8 / rate)));
    if (needed > 500) spec.maxAttempts = needed;
    console.log(chalk.gray(`\nAbout ${(rate * 100).toFixed(rate < 0.01 ? 2 : 1)}% of households match${needed > 500 ? `, so maxAttempts is set to ${needed}` : ""}.${rate < 0.002 ? ` That's narrow; the conditions that rule out the most: ${top}.` : ""}`));
  }
  const file = path.join(ROOT, "profiles", `${name}.json`);
  fs.writeFileSync(file, JSON.stringify(spec, null, 2) + "\n");
  console.log(chalk.green(`\n✓ Wrote profiles/${name}.json`));
  console.log(chalk.gray(JSON.stringify(spec, null, 2).split("\n").map((l) => `  ${l}`).join("\n")));

  if (opts.preview !== false) {
    console.log(chalk.bold("\nPreview"));
    try {
      execFileSync(process.execPath, ["--require", "ts-node/register/transpile-only", path.join(__dirname, "profile-preview.ts"), name, "--seeds", String(opts.previewSeeds)],
        { cwd: ROOT, stdio: "inherit" });
    } catch {
      console.log(chalk.yellow(`Some households found no match. Loosen a condition (a state code, a narrow range) in profiles/${name}.json, or raise "maxAttempts", then run: npm run profile:preview -- ${name}`));
    }
  }
  console.log(chalk.bold("Next:"));
  console.log(`  npm run profile:preview -- ${name} --seeds 20`);
  console.log(`  npm run fill:common -- --profile ${name} -y 2025 --seed 101 --merge`);
  console.log(`  ./generate_returns.sh ${name} 100\n`);
})();
