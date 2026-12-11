/**
 * npm run fill:1120s -- --profile k1_investor --seed 103 [-y 2025]
 *
 * Form 1120-S returns for the S corporations behind a household's Schedules K-1: one packet per
 * corporation (the 1120-S, Form 1125-E when total receipts reach $500,000, Form 8825 for a rental corporation, then every shareholder's K-1 with its statements) and an answer key beside it
 * in the same structure as a 1040 packet's, with an `entity` section holding the corporation's figures
 * and where it came from (the household's seed and K-1). The household's own K-1 prints exactly as it
 * does in the household's 1040 packet. See src/entity/s-corp.ts for what is built and what is skipped.
 *
 * --errors <n|types> plants labelled errors (src/entity/s-corp-errors.ts) and records them in the key.
 */
import { Command } from "commander";
import chalk from "chalk";
import fs from "fs-extra";
import path from "path";
import { PDFDocument } from "pdf-lib";
import { loadProfile, profileName } from "../src/faker/profiles";
import { FakeTaxpayer } from "../src/faker/taxpayer";
import { useYearFolders, outputDir } from "../src/config/paths";
import { runForm } from "../src/pipeline/runner";
import { mergePdfs } from "../src/merger/index";
import { PacketDocument, buildAnswerKey, saveAnswerKey } from "../src/packet/answer-key";
import { appendK1Statements, k1Statements } from "../src/packet/k1-statements";
import { SCorpReturn, sCorporations, shareholderView } from "../src/entity/s-corp";
import { SCORP_ERROR_TYPES, SCorpErrorSpec, injectSCorpErrors, parseSCorpErrors } from "../src/entity/s-corp-errors";
import { InjectedError, flattenPdf } from "../src/packet/errors";
import { keepPages } from "../src/packet/copies";
import { safeHarborStatement } from "../src/entity/common";
import { addStatementPages } from "../src/packet/statement-pages";

const program = new Command()
  .option("-p, --profile <name>", "Household profile (default: the built-in random households)")
  .option("-s, --seed <n>", "Household seed", "1")
  .option("-y, --year <n>", "Tax year (2025 only for now)", "2025")
  .option("--errors <n|types>", `Plant labelled errors in each packet: a count, or types (${SCORP_ERROR_TYPES.join(",")})`, "0")
  .option("--keep", "Keep the individual PDFs after merging")
  .parse(process.argv);
const opts = program.opts();

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

async function packet(t: FakeTaxpayer, c: SCorpReturn, n: number, profile: string | undefined, spec: SCorpErrorSpec | null): Promise<string> {
  const taxYear = t.taxYear;
  const docs: PacketDocument[] = [];
  const fill = async (formId: string, view: FakeTaxpayer, label: string, suffix: string, docIndex: number, docCount: number) => {
    const r = await runForm({ formId, taxpayer: view, docSuffix: suffix, flatten: !spec });
    const doc: PacketDocument = { ...r, submission: 0, seed: t.seed, docIndex, docCount, docLabel: label };
    docs.push(doc);
    return doc;
  };
  let householdK1 = "";
  await fill("f1120s", { ...t, document: { source: t, sCorp: c } }, `Form 1120-S (${c.name})`, `c${n}`, 1, 1);
  const f1125a = c.form1125A ? await fill("f1125a", { ...t, document: { source: t, sCorp: c } }, `Form 1125-A (${c.name})`, `c${n}_a`, 1, 1) : undefined;
  if (c.form1125E) await fill("f1125e", { ...t, document: { source: t, sCorp: c } }, `Form 1125-E (${c.name})`, `c${n}_e`, 1, 1);
  const f8825 = c.form8825 ? await fill("f8825", { ...t, document: { source: t, sCorp: c } }, `Form 8825 (${c.name})`, `c${n}_r`, 1, 1) : undefined;
  // Schedule A (Form 8825): a second copy for properties 5–8 (Form 8825 page 2) when they have other deductions.
  const saPages = [0, 1].filter((k) => c.form8825?.properties.slice(4 * k, 4 * k + 4).some((x) => x.other));
  for (const [j, k] of saPages.entries()) await fill("f8825sa", { ...t, document: { source: t, sCorp: c, propertyPage: k } },
    `Schedule A (Form 8825) (${c.name})${k ? " (properties 5–8)" : ""}`, `c${n}_ra${k ? "2" : ""}`, j + 1, saPages.length);
  if (c.form8825?.sale || c.form8825?.buildingSale) await fill("f4797", { ...t, document: { source: t, sCorp: c } }, `Form 4797 (${c.name})`, `c${n}_s`, 1, 1);
  const sd = c.scheduleD ? await fill("f1120ssd", { ...t, document: { source: t, sCorp: c } }, `Schedule D (Form 1120-S) (${c.name})`, `c${n}_sd`, 1, 1) : undefined;
  if (c.form4562) await fill("f4562", { ...t, document: { source: t, sCorp: c } }, `Form 4562 (${c.name})`, `c${n}_d`, 1, 1);
  for (const [j, s] of c.shareholders.entries()) {
    // The household's K-1 is filled from the household (as in its 1040 packet); the others from a record holding only theirs.
    const source = s.household ? t : shareholderView(t, s);
    const index = s.household ? c.k1Index : 0;
    const d = await fill("f1120ssk1", { ...source, document: { source, k1Index: index } },
      `K-1 (1120-S) #${j + 1} (${s.firstName} ${s.lastName})`, `c${n}_k${j + 1}`, j + 1, c.shareholders.length);
    const st = k1Statements(source, s.k1, index);
    const before = (await PDFDocument.load(await fs.readFile(d.outputPath), { ignoreEncryption: true })).getPageCount();
    const startPages = await appendK1Statements(d.outputPath, st, taxYear);
    const pagesAdded = (await PDFDocument.load(await fs.readFile(d.outputPath), { ignoreEncryption: true })).getPageCount() - before;
    d.k1Statements = { statements: st, startPages, pagesAdded };
    if (s.household) householdK1 = d.outputPath;
  }
  let errors: InjectedError[] | undefined;
  if (spec) {
    const r = await injectSCorpErrors({ docs, corp: c, household: householdK1, seed: t.seed, taxYear, spec });
    errors = r.errors;
    for (const w of r.warnings) console.log(chalk.yellow(`  ! ${w}`));
    for (const d of docs) await flattenPdf(d.outputPath);
  }
  // Form 1125-A's second and third pages are its instructions. Form 8825's page 2 lists properties 5 to 8; with
  // four or fewer it isn't attached. (Trimmed once flattened: copying the page out drops the form's fields.)
  if (f1125a) { await keepPages(f1125a.outputPath, [0]); f1125a.keptPages = [0]; }
  // Form 8825 page 2 only for properties 5–8.
  if (f8825) { const keep = c.form8825!.properties.length > 4 ? [0, 1] : [0]; await keepPages(f8825.outputPath, keep); f8825.keptPages = keep; }
  // Relying on the Rev. Proc. 2019-38 safe harbor, the corporation's statement for it follows Form 8825.
  if (f8825 && c.k.qbi?.rental?.safeHarbor) {
    const sections = [safeHarborStatement(c.form8825!, taxYear, "corporation")];
    const added = await addStatementPages(f8825.outputPath, { title: c.name, titleRight: `EIN ${c.ein}`, subtitle: `Form 8825 ${taxYear} — Statement` }, sections);
    f8825.generatedStatements = { statements: sections, ...added };
  }
  // Schedule D's page 2 is Part III, the built-in gains tax, which none of these corporations owes.
  if (sd) { await keepPages(sd.outputPath, [0]); sd.keptPages = [0]; }
  const name = `${profile ?? "random"}_${taxYear}_seed${t.seed}_1120s_${slug(c.name)}.pdf`;
  const merged = await mergePdfs(docs.map((d) => d.outputPath), name);
  const key = await buildAnswerKey({ packetPath: merged, documents: docs, households: [{ submission: 0, seed: t.seed, taxpayer: t }], taxYear, sameTaxpayer: false, errors });
  const k1 = c.shareholders.find((s) => s.household)!;
  (key.packet as Record<string, unknown>).returnType = "1120-S";
  key.entity = {
    type: "1120-S",
    derivedFrom: {
      household: { profile: profile ?? null, seed: t.seed, taxYear },
      k1Index: c.k1Index,
      note: `Every total is the household's K-1 amount divided by its ${k1.pct}% share; the household's K-1 prints as it does in its 1040 packet.`,
    },
    corporation: c,
  };
  await saveAnswerKey(merged, key);
  if (!opts.keep) for (const d of docs) if (path.resolve(d.outputPath) !== path.resolve(merged)) await fs.remove(d.outputPath);
  return merged;
}

(async () => {
  const taxYear = parseInt(opts.year, 10);
  if (taxYear !== 2025) { console.error(chalk.red("Form 1120-S is mapped for 2025 only.")); process.exit(1); }
  const profile = opts.profile ? profileName(String(opts.profile)) : undefined;
  if (profile) process.env.PACKET_PROFILE = profile;
  const folders = useYearFolders(taxYear);
  const t = loadProfile(profile)(parseInt(opts.seed, 10), taxYear);
  const spec = parseSCorpErrors(String(opts.errors));
  const results = sCorporations(t);
  console.log(chalk.gray(`\nTax year ${taxYear}: forms from ${folders.forms}/; household seed ${t.seed}${profile ? ` (${profile})` : ""}: ${results.length} S corporation K-1(s)\n`));
  if (!results.length) { console.log("  This household has no S corporation K-1s."); return; }
  let n = 0;
  for (const r of results) {
    if ("skipped" in r) { console.log(chalk.yellow(`  – ${r.entityName}: skipped (${r.skipped})`)); continue; }
    n++;
    const out = await packet(t, r.corp, n, profile, spec);
    const pages = (await PDFDocument.load(await fs.readFile(out), { ignoreEncryption: true })).getPageCount();
    console.log(chalk.green(`  ✓ ${r.corp.name}: ${path.relative(process.cwd(), out)} (${pages} pages, ${r.corp.shareholders.length} shareholders)`));
  }
  console.log(chalk.gray(`\n${n} packet(s) in ${path.relative(process.cwd(), outputDir())}/`));
})().catch((e) => { console.error(chalk.red(e?.stack ?? e)); process.exit(1); });
