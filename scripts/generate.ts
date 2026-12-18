#!/usr/bin/env ts-node
/**
 * scripts/generate.ts — compute returns without filling any PDFs, for a person or an AI agent
 * (Codex, Claude Code) to read. Only the result goes to stdout; messages go to stderr.
 *
 *   npm run -s generate -- k1_investor --seed 4
 *   npm run -s generate -- young_family --seed 101 --count 3 --format md
 *   npm run -s generate -- --spec '{"match":{"filingStatus":"HOH","forms":["f1040sei"]}}' --seed 7
 *   npm run -s generate -- --spec-file my_spec.json --seed 1 --full
 *   npm run -s generate -- k1_investor --topic ptpSale,unrecaptured1250 --count 2
 *   npm run -s generate -- --topics
 *
 * A profile is a name from profiles/ (a .ts profile or a JSON spec); `--spec` / `--spec-file` take a spec
 * (docs/profiles.md) without saving it. Households are the same ones `fill --profile <name> --seed <n>`
 * makes, and `summary` is the answer key's summary for them, so the PDFs can follow with the `fill`
 * command printed for each (a spec has to be saved as profiles/<name>.json first).
 *
 * --format json (default): { profile, year, households: [{ seed, household, summary, forms, outsideModel, fill }] }.
 * --full adds each household's whole `taxpayer` and `return` (large: a K-1 investor runs to megabytes).
 * --format md: the same summary as markdown tables.
 * --topic a,b: only households with every named topic (src/faker/topics.ts), trying seeds from --seed up (at
 * most --max-scan of them) until --count are found. Each household lists the topics it has.
 */
import { Command } from "commander";
import fs from "fs";
import path from "path";
import { listProfiles, loadProfile, loadSpec, profileName } from "../src/faker/profiles";
import { ProfileSpec, specHousehold, validateSpec } from "../src/faker/profile-spec";
import { computeReturn } from "../src/tax/compute";
import { documentsFor } from "../src/tax/documents";
import { useYearFolders } from "../src/config/paths";
import { FORM_TAX_YEARS, SUPPORTED_TAX_YEARS } from "../src/config/tax-year";
import { summary } from "../src/packet/answer-key";
import type { FakeTaxpayer } from "../src/faker/taxpayer";
import { TOPICS, topicsOf } from "../src/faker/topics";

const program = new Command();
program
  .argument("[profile]", "Profile name from profiles/ (e.g. k1_investor, young_family)")
  .option("--spec <json>", "A profile spec as JSON, instead of a profile name")
  .option("--spec-file <file>", "A profile spec in a JSON file, instead of a profile name")
  .option("-s, --seed <n>", "First seed", "1")
  .option("-n, --count <n>", "Households (seeds seed, seed+1, …)", "1")
  .option("-y, --year <n>", "Tax year", "2025")
  .option("--format <fmt>", "json or md", "json")
  .option("--full", "Include each household's whole taxpayer and return (json only)")
  .option("--topic <names>", "Only households with these topics (comma-separated; see --topics)")
  .option("--max-scan <n>", "Seeds to try for --topic", "300")
  .option("--topics", "List the topics and exit")
  .parse(process.argv);
const opts = program.opts();

const fail = (msg: string): never => { process.stderr.write(`${msg}\n`); process.exit(1); };
const CHILD = new Set(["Child", "Stepchild", "Foster child"]);

(() => {
  if (opts.topics) {
    process.stdout.write(`${JSON.stringify(Object.fromEntries(Object.entries(TOPICS).map(([k, v]) => [k, v.description])), null, 2)}\n`);
    return;
  }
  const wanted: string[] = opts.topic ? String(opts.topic).split(",").map((x) => x.trim()).filter(Boolean) : [];
  const unknown = wanted.filter((x) => !(x in TOPICS));
  if (unknown.length) fail(`Unknown topic(s): ${unknown.join(", ")}. Topics: ${Object.keys(TOPICS).join(", ")}`);
  const maxScan = parseInt(opts.maxScan, 10);
  const year = parseInt(opts.year, 10), first = parseInt(opts.seed, 10), count = parseInt(opts.count, 10);
  if (!SUPPORTED_TAX_YEARS.includes(year)) fail(`No ${year} rules (supported: ${SUPPORTED_TAX_YEARS.join(", ")}).`);
  if (!(count >= 1 && count <= 50)) fail("--count must be 1 to 50.");
  if (!["json", "md"].includes(opts.format)) fail('--format must be "json" or "md".');
  if ([program.args[0], opts.spec, opts.specFile].filter(Boolean).length !== 1) fail("Give one of: a profile name, --spec or --spec-file.");
  useYearFolders(year);

  // The profile: a name, or a spec given inline.
  let name: string, spec: ProfileSpec | undefined;
  if (program.args[0]) {
    name = profileName(program.args[0]);
    if (!listProfiles().includes(name)) fail(`No profile "${name}". Available: ${listProfiles().join(", ")}`);
    try { spec = loadSpec(name); } catch (e) { fail((e as Error).message); }
  } else {
    let raw: any;
    try { raw = JSON.parse(opts.spec ?? fs.readFileSync(path.resolve(opts.specFile), "utf8")); } catch (e) { fail(`The spec isn't valid JSON: ${(e as Error).message}`); }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("The spec must be a JSON object.");
    raw.name ??= "inline_spec";
    const errs = validateSpec(raw, "spec");
    if (errs.length) fail(errs.join("\n"));
    spec = raw as ProfileSpec;
    name = spec.name;
  }
  const base = spec ? loadProfile(spec.base ?? "original_random") : loadProfile(name);
  const common = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")).scripts["fill:common"].match(/--forms (\S+)/)[1].split(",") as string[];
  const saved = !!program.args[0];

  const households: any[] = [];
  let scanned = 0;
  for (let seed = first; wanted.length ? households.length < count && scanned < maxScan : seed < first + count; seed++) {
    scanned++;
    let t: FakeTaxpayer;
    try { t = spec ? specHousehold(spec, base, seed, year).taxpayer : base(seed, year); }
    catch (e) { if (!wanted.length) households.push({ seed, error: (e as Error).message }); continue; }
    const r = computeReturn(t);
    const topics = topicsOf(t, r);
    if (!wanted.every((x) => topics.includes(x))) continue;
    const forms = common.map((id) => [id, documentsFor(id, t).length] as const).filter(([, n]) => n).map(([id, n]) => (n > 1 ? `${id}:${n}` : id));
    const fill = !FORM_TAX_YEARS.includes(year) ? `No ${year} PDFs yet: the IRS hasn't published the final ${year} forms.`
      : saved ? `npm run fill:common -- --profile ${name} -y ${year} --seed ${seed} --merge --merge-name ${name}_${year}_${seed}.pdf`
        : `Save the spec as profiles/<name>.json, then: npm run fill:common -- --profile <name> -y ${year} --seed ${seed} --merge`;
    households.push({
      seed,
      household: {
        name: `${t.firstName} ${t.lastName}${t.filingStatus === "MFJ" && t.spouseFirstName ? ` and ${t.spouseFirstName} ${t.spouseLastName ?? t.lastName}` : ""}`,
        filingStatus: t.filingStatus, state: t.state, age: year - Number(t.dateOfBirth.split("/")[2]),
        children: t.dependents.filter((d) => CHILD.has(d.relationship)).length, dependents: t.dependents.length,
        k1s: t.k1s?.length ?? 0,
      },
      summary: { ...summary(r), filingStatus: t.filingStatus },
      forms,
      topics,
      outsideModel: r.unsupported,
      fill,
      ...(opts.full ? { taxpayer: t, return: r } : {}),
    });
  }
  if (!households.length || households.every((h) => h.error)) process.exitCode = 1;
  const search = wanted.length ? { topic: wanted, seedsTried: scanned, found: households.length,
    ...(households.length < count ? { note: `Found ${households.length} of ${count} in ${scanned} seeds from ${first}. Try another profile (K-1 topics need k1_investor), a higher --max-scan or another --seed.` } : {}) } : undefined;
  if (search?.note) process.stderr.write(`${search.note}\n`);

  if (opts.format === "json") {
    process.stdout.write(`${JSON.stringify({ profile: name, ...(spec?.description ? { description: spec.description } : {}), year, ...(search ? { search } : {}), households }, null, 2)}\n`);
    return;
  }
  const money = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const out = [`# ${name}, ${year}${spec?.description ? `\n\n${spec.description}` : ""}${search ? `\n\nTopics ${wanted.join(", ")}: ${search.found} found in ${search.seedsTried} seeds from ${first}.` : ""}`];
  for (const h of households) {
    if (h.error) { out.push(`## Seed ${h.seed}\n\nNo household: ${h.error}`); continue; }
    const s = h.summary, p = h.household;
    out.push([
      `## Seed ${h.seed}: ${p.name}`,
      "",
      `${p.filingStatus}, ${p.state}, age ${p.age}, ${plural(p.children, "child", "children")}, ${plural(p.dependents, "dependent", "dependents")}${p.k1s ? `, ${plural(p.k1s, "K-1", "K-1s")}` : ""}`,
      "",
      "| Line | Amount |",
      "|---|---:|",
      ...([["Wages (1a)", s.wages], ["Total income (9)", s.totalIncome], ["AGI (11)", s.agi], [`${s.itemizes ? "Itemized" : "Standard"} deduction (12)`, s.deduction],
        ["QBI deduction (13a)", s.qbiDeduction], ...(s.additionalDeductions ? [["Schedule 1-A deductions (13b)", s.additionalDeductions]] : []),
        ["Taxable income (15)", s.taxableIncome], ["Tax (16)", s.tax], ["Credits (21)", s.totalCredits],
        ["Other taxes (23)", s.otherTaxes], ["Total tax (24)", s.totalTax], ["Payments (33)", s.totalPayments],
        ["Refund (34)", s.refund], ["Amount owed (37)", s.amountOwed]] as [string, number][]).map(([l, v]) => `| ${l} | ${money(v)} |`),
      "",
      `Forms: ${h.forms.join(", ")}`,
      ...(h.topics.length ? ["", `Topics: ${h.topics.join(", ")}`] : []),
      ...(h.outsideModel.length ? ["", `Outside the model: ${h.outsideModel.join("; ")}`] : []),
      "",
      `PDFs: \`${h.fill}\``,
    ].join("\n"));
  }
  process.stdout.write(`${out.join("\n\n")}\n`);
})();
