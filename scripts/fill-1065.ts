/**
 * npm run fill:1065 -- --profile k1_investor --seed 103 [-y 2025]
 *
 * Form 1065 returns for the partnerships behind a household's Schedules K-1: one packet per partnership
 * (the 1065, Form 8825 for a rental partnership, then every partner's K-1 with its statements) and an
 * answer key beside it in the same structure as a 1040 packet's, with an `entity` section holding the
 * partnership's figures and where it came from (the household's seed and K-1). The household's own K-1
 * prints exactly as it does in the household's 1040 packet. See src/entity/partnership.ts for what is
 * built and what is skipped.
 *
 * --errors <n|types> plants labelled errors (src/entity/partnership-errors.ts) and records them in the key.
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
import { Partner, PartnershipReturn, majorityPartners, partnerships, partnerView } from "../src/entity/partnership";
import { K2Data, translationStatement } from "../src/entity/k2";
import { otherInformation, otherInformationStatement, safeHarborStatement } from "../src/entity/common";
import { addStatementPages } from "../src/packet/statement-pages";
import { PARTNERSHIP_ERROR_TYPES, PartnershipErrorSpec, injectPartnershipErrors, parsePartnershipErrors } from "../src/entity/partnership-errors";
import { InjectedError, flattenPdf } from "../src/packet/errors";
import { keepPages } from "../src/packet/copies";
import { files8916A } from "../src/fieldmaps/f8916a";

const program = new Command()
  .option("-p, --profile <name>", "Household profile (default: the built-in random households)")
  .option("-s, --seed <n>", "Household seed", "1")
  .option("-y, --year <n>", "Tax year (2025 only for now)", "2025")
  .option("--errors <n|types>", `Plant labelled errors in each packet: a count, or types (${PARTNERSHIP_ERROR_TYPES.join(",")})`, "0")
  .option("--keep", "Keep the individual PDFs after merging")
  .parse(process.argv);
const opts = program.opts();

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Keep a K-2 or K-3's first pages (Parts I to III) and append its Part I box 4 statement. */
async function attachK2(d: PacketDocument, c: PartnershipReturn, data: K2Data, taxYear: number, pages: number, form: string, partner?: Partner) {
  const keep = Array.from({ length: pages }, (_, i) => i);
  await keepPages(d.outputPath, keep);
  d.keptPages = keep;
  const sections = [translationStatement(data, data.accrued, taxYear)];
  const added = await addStatementPages(d.outputPath, { title: c.name, titleRight: `EIN ${c.ein}`, subtitle: `${form} — Statement`, ...(partner ? { detail: `${partner.firstName} ${partner.lastName}   ${partner.ssn}` } : {}) }, sections);
  d.generatedStatements = { statements: sections, ...added };
}

async function packet(t: FakeTaxpayer, c: PartnershipReturn, n: number, profile: string | undefined, spec: PartnershipErrorSpec | null): Promise<string> {
  const taxYear = t.taxYear;
  const docs: PacketDocument[] = [];
  const fill = async (formId: string, view: FakeTaxpayer, label: string, suffix: string, docIndex: number, docCount: number) => {
    const r = await runForm({ formId, taxpayer: view, docSuffix: suffix, flatten: !spec });
    const doc: PacketDocument = { ...r, submission: 0, seed: t.seed, docIndex, docCount, docLabel: label };
    docs.push(doc);
    return doc;
  };
  let householdK1 = "";
  await fill("f1065", { ...t, document: { source: t, partnership: c } }, `Form 1065 (${c.name})`, `p${n}`, 1, 1);
  const b1 = majorityPartners(c).length ? await fill("f1065sb1", { ...t, document: { source: t, partnership: c } }, `Schedule B-1 (Form 1065) (${c.name})`, `p${n}_b1`, 1, 1) : undefined;
  const m3 = c.m3 ? await fill("f1065sm3", { ...t, document: { source: t, partnership: c } }, `Schedule M-3 (Form 1065) (${c.name})`, `p${n}_m3`, 1, 1) : undefined;
  const f8916a = files8916A(c) ? await fill("f8916a", { ...t, document: { source: t, partnership: c } }, `Form 8916-A (${c.name})`, `p${n}_ia`, 1, 1) : undefined;
  if (c.m3) await fill("f1065sc", { ...t, document: { source: t, partnership: c } }, `Schedule C (Form 1065) (${c.name})`, `p${n}_sc`, 1, 1);
  const f1125a = c.form1125A ? await fill("f1125a", { ...t, document: { source: t, partnership: c } }, `Form 1125-A (${c.name})`, `p${n}_a`, 1, 1) : undefined;
  const f8825 = c.form8825 ? await fill("f8825", { ...t, document: { source: t, partnership: c } }, `Form 8825 (${c.name})`, `p${n}_r`, 1, 1) : undefined;
  // Schedule A (Form 8825): a second copy for properties 5–8 (Form 8825 page 2) when they have other deductions.
  const saPages = [0, 1].filter((k) => c.form8825?.properties.slice(4 * k, 4 * k + 4).some((x) => x.other));
  for (const [j, k] of saPages.entries()) await fill("f8825sa", { ...t, document: { source: t, partnership: c, propertyPage: k } },
    `Schedule A (Form 8825) (${c.name})${k ? " (properties 5–8)" : ""}`, `p${n}_ra${k ? "2" : ""}`, j + 1, saPages.length);
  if (c.form8825?.sale || c.form8825?.buildingSale) await fill("f4797", { ...t, document: { source: t, partnership: c } }, `Form 4797 (${c.name})`, `p${n}_s`, 1, 1);
  if (c.scheduleD) await fill("f1065sd", { ...t, document: { source: t, partnership: c } }, `Schedule D (Form 1065) (${c.name})`, `p${n}_sd`, 1, 1);
  if (c.form4562) await fill("f4562", { ...t, document: { source: t, partnership: c } }, `Form 4562 (${c.name})`, `p${n}_d`, 1, 1);
  // Schedule K-2, then each partner's K-3 behind its K-1 (src/entity/k2.ts).
  const k2 = c.foreign && "k2" in c.foreign ? c.foreign : undefined;
  const k2doc = k2 ? await fill("f1065sk2", { ...t, document: { source: t, partnership: c } }, `Schedule K-2 (Form 1065) (${c.name})`, `p${n}_k2`, 1, 1) : undefined;
  const k3docs: PacketDocument[] = [];
  for (const [j, s] of c.partners.entries()) {
    // The household's K-1 is filled from the household (as in its 1040 packet); the others from a record holding only theirs.
    const source = s.household ? t : partnerView(t, s);
    const index = s.household ? c.k1Index : 0;
    const d = await fill("f1065sk1", { ...source, document: { source, k1Index: index, partnership: c } },
      `K-1 (1065) #${j + 1} (${s.firstName} ${s.lastName})`, `p${n}_k${j + 1}`, j + 1, c.partners.length);
    const st = k1Statements(source, s.k1, index, c.foreign);
    const before = (await PDFDocument.load(await fs.readFile(d.outputPath), { ignoreEncryption: true })).getPageCount();
    const startPages = await appendK1Statements(d.outputPath, st, taxYear);
    const pagesAdded = (await PDFDocument.load(await fs.readFile(d.outputPath), { ignoreEncryption: true })).getPageCount() - before;
    d.k1Statements = { statements: st, startPages, pagesAdded };
    if (s.household) householdK1 = d.outputPath;
    if (k2) k3docs.push(await fill("f1065sk3", { ...t, document: { source: t, partnership: c, partnerIndex: j } },
      `Schedule K-3 (Form 1065) #${j + 1} (${s.firstName} ${s.lastName})`, `p${n}_k3_${j + 1}`, j + 1, c.partners.length));
  }
  let errors: InjectedError[] | undefined;
  if (spec) {
    const r = await injectPartnershipErrors({ docs, partnership: c, household: householdK1, seed: t.seed, taxYear, spec });
    errors = r.errors;
    for (const w of r.warnings) console.log(chalk.yellow(`  ! ${w}`));
    for (const d of docs) await flattenPdf(d.outputPath);
  }
  // Form 1125-A's second and third pages are its instructions. Form 8825's page 2 lists properties 5 to 8; with
  // four or fewer it isn't attached. (Trimmed once flattened: copying the page out drops the form's fields.)
  if (b1) { await keepPages(b1.outputPath, [0]); b1.keptPages = [0]; }   // page 2 is the instructions
  if (f1125a) { await keepPages(f1125a.outputPath, [0]); f1125a.keptPages = [0]; }
  // Form 8825 page 2 only for properties 5–8.
  if (f8825) { const keep = c.form8825!.properties.length > 4 ? [0, 1] : [0]; await keepPages(f8825.outputPath, keep); f8825.keptPages = keep; }
  // With Schedule M-3, Form 8825 line 1 column (c)'s codes are described on a statement after it; relying on the
  // Rev. Proc. 2019-38 safe harbor, the partnership's statement for it follows.
  const sections8825 = [
    ...(c.m3 && otherInformation(c.form8825!).length ? [otherInformationStatement(c.form8825!)] : []),
    ...(c.k.qbi?.rental?.safeHarbor ? [safeHarborStatement(c.form8825!, taxYear, "partnership")] : []),
  ];
  if (f8825 && sections8825.length) {
    const sections = sections8825;
    const added = await addStatementPages(f8825.outputPath, { title: c.name, titleRight: `EIN ${c.ein}`, subtitle: `Form 8825 ${taxYear} — Statement` }, sections);
    f8825.generatedStatements = { statements: sections, ...added };
  }
  // Under $50 million of assets Schedule M-1 replaces Parts II and III, so only page 1 is kept.
  if (m3 && !c.m3?.parts) { await keepPages(m3.outputPath, [0]); m3.keptPages = [0]; }
  // Form 8916-A's last two pages are its instructions.
  if (f8916a) { await keepPages(f8916a.outputPath, [0, 1]); f8916a.keptPages = [0, 1]; }
  // Schedules K-2 and K-3: only the parts that apply (I to III), then the Part I box 4 statement.
  if (k2doc && k2) await attachK2(k2doc, c, k2.k2, taxYear, 8, `Schedule K-2 (Form 1065) ${taxYear}`);
  // (A planted missing K-1 takes its K-3 with it.)
  for (const [j, d] of k3docs.entries()) if (docs.includes(d)) await attachK2(d, c, k2!.k3[j], taxYear, 9, `Schedule K-3 (Form 1065) ${taxYear}`, c.partners[j]);
  const name = `${profile ?? "random"}_${taxYear}_seed${t.seed}_1065_${slug(c.name)}.pdf`;
  const merged = await mergePdfs(docs.map((d) => d.outputPath), name);
  const key = await buildAnswerKey({ packetPath: merged, documents: docs, households: [{ submission: 0, seed: t.seed, taxpayer: t }], taxYear, sameTaxpayer: false, errors });
  const k1 = c.partners.find((s) => s.household)!;
  (key.packet as Record<string, unknown>).returnType = "1065";
  key.entity = {
    type: "1065",
    derivedFrom: {
      household: { profile: profile ?? null, seed: t.seed, taxYear },
      k1Index: c.k1Index,
      note: `Every pro-rata total is the household's K-1 amount divided by its ${k1.pct}% share; guaranteed payments and self-employment earnings follow each partner. The household's K-1 prints as it does in its 1040 packet.`,
    },
    partnership: c,
  };
  await saveAnswerKey(merged, key);
  if (!opts.keep) for (const d of docs) if (path.resolve(d.outputPath) !== path.resolve(merged)) await fs.remove(d.outputPath);
  return merged;
}

(async () => {
  const taxYear = parseInt(opts.year, 10);
  if (taxYear !== 2025) { console.error(chalk.red("Form 1065 is mapped for 2025 only.")); process.exit(1); }
  const profile = opts.profile ? profileName(String(opts.profile)) : undefined;
  if (profile) process.env.PACKET_PROFILE = profile;
  const folders = useYearFolders(taxYear);
  const t = loadProfile(profile)(parseInt(opts.seed, 10), taxYear);
  const spec = parsePartnershipErrors(String(opts.errors));
  const results = partnerships(t);
  console.log(chalk.gray(`\nTax year ${taxYear}: forms from ${folders.forms}/; household seed ${t.seed}${profile ? ` (${profile})` : ""}: ${results.length} partnership K-1(s)\n`));
  if (!results.length) { console.log("  This household has no partnership K-1s."); return; }
  let n = 0;
  for (const r of results) {
    if ("skipped" in r) { console.log(chalk.yellow(`  – ${r.entityName}: skipped (${r.skipped})`)); continue; }
    n++;
    const out = await packet(t, r.partnership, n, profile, spec);
    const pages = (await PDFDocument.load(await fs.readFile(out), { ignoreEncryption: true })).getPageCount();
    console.log(chalk.green(`  ✓ ${r.partnership.name}: ${path.relative(process.cwd(), out)} (${pages} pages, ${r.partnership.partners.length} partners)`));
  }
  console.log(chalk.gray(`\n${n} packet(s) in ${path.relative(process.cwd(), outputDir())}/`));
})().catch((e) => { console.error(chalk.red(e?.stack ?? e)); process.exit(1); });
