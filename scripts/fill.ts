#!/usr/bin/env ts-node
/**
 * scripts/fill.ts — fill forms with fake taxpayer data
 *
 * Usage:
 *   npx ts-node scripts/fill.ts                               # all forms, 1 submission
 *   npx ts-node scripts/fill.ts --count 5                     # 5 unique submissions, all forms
 *   npx ts-node scripts/fill.ts --forms f1040,fw2             # specific forms, 1 each
 *   npx ts-node scripts/fill.ts --forms f1040:3,fw2:5         # 3 copies of 1040, 5 of W-2
 *   npx ts-node scripts/fill.ts --seed 42 --count 3           # reproducible batch
 *   npx ts-node scripts/fill.ts --forms f1040,fw2 --merge     # merge all output into one PDF
 *   npx ts-node scripts/fill.ts --forms f1040:1,fw2:20 --same-taxpayer --merge --clean
 *   npx ts-node scripts/fill.ts --forms f1040,fw2,f1099int --merge --copies B   # W-2/1099: Copy B page only
 *   npx ts-node scripts/fill.ts --forms f1040,f1040sb,fw2,f1099int --merge --errors 2   # 2 labelled errors per return
 *   npx ts-node scripts/fill.ts --forms f1040,fw2 --merge --scan office   # scan-like, image-only packet
 *   npx ts-node scripts/fill.ts --forms f1040,fw2 --profile rivera_mfj -y 2024 --seed 102 --merge   # a profile and year
 */
import { Command } from "commander";
import chalk from "chalk";
import path from "path";
import fs from "fs-extra";
import { PDFDocument } from "pdf-lib";
import { runBatch, parseFormSpecs } from "../src/pipeline/batch";
import { mergePdfs } from "../src/merger/index";
import { outputDir, useYearFolders } from "../src/config/paths";
import { profileName } from "../src/faker/profiles";
import { buildAnswerKey, saveAnswerKey } from "../src/packet/answer-key";
import { appendManifest, manifestRow } from "../src/packet/manifest";
import { parseCopies, pagesForCopies, keepPages } from "../src/packet/copies";
import { parseErrors, injectErrors, flattenPdf, InjectedError } from "../src/packet/errors";
import { parseScan, scanPdf, ScanInfo } from "../src/packet/scan";
import { appendK1Statements, k1Statements, prependK1Letter } from "../src/packet/k1-statements";
import { includedK1s } from "../src/tax/k1";
import { addStatementPages } from "../src/packet/statement-pages";
import { scheduleESafeHarbor } from "../src/packet/rental-safe-harbor";
import { partnershipFor } from "../src/entity/partnership";
import { reportsForeign, translationStatement } from "../src/entity/k2";
import { returnSummary, worksheetHeader, worksheetsFor } from "../src/packet/worksheets";
import { consolidatedBrokers, consolidatedStatement, form8949Statement, writeStatementDocument } from "../src/packet/capital-statements";
import { scheduleCDepreciation, scheduleEDepreciation } from "../src/packet/depreciation";
import { form8949Summary } from "../src/fieldmaps/capital";
import { filingInstructions, incomeDocuments } from "../src/packet/front-matter";
import { runForm } from "../src/pipeline/runner";

/**
 * IRS assembly order priority:
 *   0 — Core 1040
 *   1 — Numbered Schedules (1, 2, 3)
 *   2 — Lettered Schedules (A–SE)
 *   3 — Supporting Forms (1116, 4562, 5471, 6251, 8949, etc.)
 *   4 — Schedule K-1s
 *   5 — Source / Information Returns (W-2, 1098, 1099, 1095, 5498)
 */
function irsSortPriority(formId: string): number {
  const id = formId.toLowerCase();
  if (id === "f8879") return -1;   // e-file signature authorization (with its front matter) comes first
  if (id === "f1040" || id === "f1040sr" || id === "f1040nr" || id === "f1040x") return 0;
  if (/^f1040s[1-9]/.test(id)) return 1;
  if (/^f1040s[a-z]/.test(id)) return 2;
  if (id.endsWith("sk1")) return 4;
  if (/^(fw2|f1095|f1098|f1099|f5498)/.test(id)) return 5;
  return 3;
}

const program = new Command();
program
  .option("-c, --count <n>",       "Number of unique submissions per form (default: 1)", "1")
  .option("-f, --forms <ids>",     "Forms to fill. Use 'id' or 'id:N' per-form count (e.g. f1040:3,fw2:5)")
  .option("-s, --seed <n>",        "Base seed for reproducible output")
  .option("-y, --year <n>",        "Tax year", "2025")
  .option("-j, --concurrency <n>", "Max parallel operations", "8")
  .option("-m, --merge",           "Merge all generated PDFs into a single bundled PDF")
  .option("--merge-name <name>",   "Output filename for the merged PDF (default: merged_<timestamp>.pdf)")
  .option("--clean",               "Delete individual PDFs after a successful --merge")
  .option("--no-answer-key",       "Don't write the <packet>.json answer key beside a merged PDF")
  .option("--no-manifest",         "Don't append the packet to manifest.csv / manifest.jsonl beside it")
  .option("-p, --profile <name>",   "Household profile from profiles/factory_<name>.ts (default: built-in random households)")
  .option("--same-taxpayer",       "Reuse one taxpayer across all forms with distinct payers per W-2/1099")
  .option("--errors <n|types>",     "Inject labelled errors per return: a count, or types (math,transposition,source-mismatch,ssn-mismatch,missing-document,missing-schedule) (env ERRORS)", process.env.ERRORS || "0")
  .option("--error-seed <n>",      "Vary which errors are injected without changing the households (default 0)", process.env.ERROR_SEED || "0")
  .option("--scan <preset>",       "Make the merged packet look scanned: light, office or fax (image-only; needs python3 with pypdfium2, Pillow, numpy) (env SCAN)", process.env.SCAN || "off")
  .option("--no-k1-statements",    "Don't append the supplemental statements (§ 199A, box detail, capital account, footnotes) to each K-1")
  .option("--worksheets",          "Print the computation worksheets behind the forms they support and a return summary in front of Form 1040 (on for the k1_investor profile; env WORKSHEETS=1, WORKSHEETS=0 turns them off)")
  .option("--k1-letters",          "Put the entity's cover letter in front of each K-1")
  .option("--copies <which>",      "Information-return copies to keep: 'all', or copy letters like 'B' or 'B,C' (env COPIES)", process.env.COPIES || "all")
  .parse(process.argv);

const opts = program.opts();

(async () => {
  const count        = parseInt(opts.count, 10);
  const taxYear      = parseInt(opts.year, 10);
  const concurrency  = parseInt(opts.concurrency, 10);
  const baseSeed     = opts.seed ? parseInt(opts.seed, 10) : undefined;
  const forms        = opts.forms ? parseFormSpecs(opts.forms) : undefined;
  const sameTaxpayer = Boolean(opts.sameTaxpayer);
  const clean        = Boolean(opts.clean);
  const profile      = opts.profile ? profileName(String(opts.profile)) : undefined;
  // Recorded in the answer key and manifest.
  if (profile) process.env.PACKET_PROFILE = profile;
  // Use forms_<year> / templates_<year> in place (no folder swapping) unless FORMS_DIR / TEMPLATES_DIR are set.
  const folders = useYearFolders(taxYear);
  let copies: string[] | null;
  try { copies = parseCopies(opts.copies); } catch (e) { console.error(chalk.red((e as Error).message)); process.exit(1); }
  let scan: ReturnType<typeof parseScan>;
  try { scan = parseScan(opts.scan); } catch (e) { console.error(chalk.red((e as Error).message)); process.exit(1); }
  if (scan && !opts.merge) console.log(chalk.yellow("  ! --scan applies to the merged packet; add --merge"));
  let errorSpec: ReturnType<typeof parseErrors>;
  try { errorSpec = parseErrors(opts.errors); } catch (e) { console.error(chalk.red((e as Error).message)); process.exit(1); }
  if (errorSpec && sameTaxpayer) {
    console.error(chalk.red("--errors needs tax-consistent returns; it can't be combined with --same-taxpayer"));
    process.exit(1);
  }

  const hasPerFormCounts = forms?.some((f) => f.count !== undefined);
  const desc = hasPerFormCounts
    ? forms!.map((f) => `${f.formId}×${f.count ?? count}`).join(", ")
    : `${count} submission(s)`;

  console.log(chalk.gray(`\nTax year ${taxYear}: forms from ${folders.forms}/, templates from ${folders.templates}/${profile ? `, profile ${profile}` : ""}`));
  console.log(chalk.blue(`\nGenerating ${desc}${sameTaxpayer ? " (same taxpayer)" : ""}${copies ? ` (Copy ${copies.join(", ")} only)` : ""}...\n`));

  // Worksheets and statements: decided before filling, because Form 8949 is filled in summary form
  // ("see attached statement") when they're on. Large presets (k1_investor) get them by default.
  const worksheetsOn = !sameTaxpayer && process.env.WORKSHEETS !== "0"
    && (!!opts.worksheets || process.env.WORKSHEETS === "1" || profile === "k1_investor");
  if (worksheetsOn) process.env.WORKSHEETS = "1";
  let result: Awaited<ReturnType<typeof runBatch>>;
  try {
    result = await runBatch({ forms, count, baseSeed, taxYear, concurrency, sameTaxpayer, profile, flatten: !errorSpec });
  } catch (e) { console.error(chalk.red((e as Error).message)); process.exit(1); }

  // ── Errors ─────────────────────────────────────────────────────────────────
  // Filled PDFs were left editable: inject the labelled errors, then flatten everything.
  let injected: InjectedError[] = [];
  if (errorSpec) {
    const { errors, warnings } = await injectErrors({
      docs: result.results, households: result.households, taxYear, spec: errorSpec, errorSeed: parseInt(opts.errorSeed, 10) || 0,
    });
    injected = errors;
    for (const r of result.results) await flattenPdf(r.outputPath);
    warnings.forEach((w) => console.log(chalk.yellow(`  ! ${w}`)));
  }

  // ── K-1 statements ─────────────────────────────────────────────────────────
  // Each K-1 gets the supplemental pages a real one carries ("STMT", "*See attached statement").
  let statementPages = 0;
  if (opts.k1Statements !== false || opts.k1Letters) {
    for (const r of result.results) {
      if (r.k1Index == null) continue;
      const h = result.households.find((x) => x.submission === r.submission)?.taxpayer;
      const k = h ? includedK1s(h)[r.k1Index] : undefined;
      if (!h || !k) continue;
      const s = k1Statements(h, k, r.k1Index, k.type === "partnership" && reportsForeign(h.taxYear) ? partnershipFor(h, r.k1Index)?.foreign : undefined);
      const before = (await PDFDocument.load(await fs.readFile(r.outputPath), { ignoreEncryption: true })).getPageCount();
      const startPages = opts.k1Statements !== false ? await appendK1Statements(r.outputPath, s, taxYear) : [];
      const pagesAdded = (await PDFDocument.load(await fs.readFile(r.outputPath), { ignoreEncryption: true })).getPageCount() - before;
      r.k1Statements = { statements: s, startPages, pagesAdded };
      statementPages += pagesAdded;
      if (opts.k1Letters) r.leadingPages = await prependK1Letter(r.outputPath, s, k, taxYear);
    }
  }

  // ── Schedules K-3 ──────────────────────────────────────────────────────────
  // A partnership that files Schedules K-2 and K-3 sends the household its K-3 with its K-1 (merged right
  // behind it), with the Part I box 4 statement (src/entity/k2.ts).
  // (Household packets only: the same-taxpayer size tiers ask for a set number of K-1s and nothing else.)
  const k3After = new Map<string, string>();
  for (const r of result.sameTaxpayer || !reportsForeign(taxYear) ? [] : [...result.results]) {
    if (r.formId !== "f1065sk1" || r.k1Index == null) continue;
    const h = result.households.find((x) => x.submission === r.submission)?.taxpayer;
    const c = h ? partnershipFor(h, r.k1Index) : undefined;
    if (!h || !c?.foreign || !("k2" in c.foreign)) continue;
    const i = c.partners.findIndex((x) => x.household);
    const f = await runForm({ formId: "f1065sk3", taxpayer: { ...h, document: { source: h, partnership: c, partnerIndex: i } }, runId: r.submission, docSuffix: `k3_${r.k1Index}` });
    const keep = Array.from({ length: 9 }, (_, j) => j);
    await keepPages(f.outputPath, keep);
    const sections = [translationStatement(c.foreign.k3[i], c.foreign.k3[i].accrued, taxYear)];
    const p = c.partners[i];
    const added = await addStatementPages(f.outputPath, { title: c.name, titleRight: `EIN ${c.ein}`, subtitle: `Schedule K-3 (Form 1065) ${taxYear} — Statement`, detail: `${p.firstName} ${p.lastName}   ${p.ssn}` }, sections);
    result.results.push({
      submission: r.submission, seed: r.seed, docIndex: r.docIndex, docCount: r.docCount, docLabel: `Schedule K-3 (Form 1065) (${c.name})`, ...f,
      keptPages: keep, generatedStatements: { statements: sections, ...added },
    });
    k3After.set(f.outputPath, r.outputPath);
  }

  // ── Worksheets and the return summary (tax-consistent returns only) ────────
  // Large presets get them by default (the k1_investor profile); others with --worksheets.
  let worksheetPages = 0;
  // ── Consolidated broker statements ─────────────────────────────────────────
  // Trades marked `consolidated` come on one statement per broker instead of a Form 1099-B each.
  const wants1099b = !forms || forms.some((x) => x.formId === "f1099b");
  if (!result.sameTaxpayer && wants1099b) {
    for (const hh of result.households) {
      const brokers = consolidatedBrokers(hh.taxpayer);
      for (const [i, broker] of brokers.entries()) {
        const { header, sections } = consolidatedStatement(hh.taxpayer, broker);
        const outputPath = path.join(outputDir(), `f1099bc_seed${hh.seed}${result.households.length > 1 ? `_${hh.submission}` : ""}_doc${i + 1}.pdf`);
        const added = await writeStatementDocument(outputPath, header, sections);
        result.results.push({
          submission: hh.submission, seed: hh.seed, docIndex: i + 1, docCount: brokers.length, docLabel: `Consolidated 1099 #${i + 1} (${broker})`,
          formId: "f1099bc", title: "Consolidated Form 1099 (broker statement)", outputPath,
          filledCount: 0, blankCount: 0, skippedCount: 0, calculatedCount: 0, mappedCount: 0, warnings: [], fieldValues: {},
          generatedStatements: { statements: sections, ...added },
        });
      }
    }
  }
  if (worksheetsOn) {
    for (const r of result.results) {
      if (!["f1040", "f1040s1", "f1040s8", "f1040sd", "f8949", "f1040se", "f1040sc", "f4797"].includes(r.formId)) continue;
      // Schedule E's attachments go behind its last copy (Part I can run to more than one).
      if (r.formId === "f1040se" ? r.docIndex !== (r.docCount ?? 1) : r.formId !== "f1040sc" && r.docIndex !== 1) continue;
      const h = result.households.find((x) => x.submission === r.submission)?.taxpayer;
      if (!h) continue;
      // Behind Form 8949 in summary form: the transaction statement. Behind Schedule E and each Schedule C:
      // the depreciation report.
      const ws = r.formId === "f8949" ? (form8949Summary(h) ? form8949Statement(h) : [])
        : r.formId === "f1040se" ? scheduleEDepreciation(h)
        : r.formId === "f1040sc" ? scheduleCDepreciation(h, r.docIndex - 1)
        : worksheetsFor(r.formId, h);
      if (ws.length) {
        const sub = r.formId === "f8949" ? `Form 8949 ${taxYear} — Attached Statement` : r.formId === "f1040se" || r.formId === "f1040sc" ? `${taxYear} Depreciation and Amortization Report` : `Form 1040 ${taxYear} — Worksheets`;
        const added = await addStatementPages(r.outputPath, worksheetHeader(h, sub), ws);
        r.worksheets = { statements: ws, ...added };
        worksheetPages += added.pagesAdded;
      }
      if (r.formId === "f1040") {
        // Inserted in front, after the worksheets were appended (their page numbers shift by leadingPages).
        const summary = returnSummary(h);
        const added = await addStatementPages(r.outputPath, worksheetHeader(h, `${taxYear} Federal Return Summary`), summary, "prepend");
        r.returnSummary = { statements: summary, pagesAdded: added.pagesAdded };
        r.leadingPages = (r.leadingPages ?? 0) + added.pagesAdded;
        worksheetPages += added.pagesAdded;
      }
    }
    // Form 8879 for each household, with the filing instructions and income-document list in front.
    for (const hh of result.households) {
      const f = await runForm({ formId: "f8879", taxpayer: hh.taxpayer, runId: result.households.length > 1 ? hh.submission : undefined });
      const front = [...filingInstructions(hh.taxpayer), ...incomeDocuments(hh.taxpayer)];
      const added = await addStatementPages(f.outputPath, worksheetHeader(hh.taxpayer, `${taxYear} Filing Instructions and Documents`), front, "prepend");
      result.results.push({
        submission: hh.submission, seed: hh.seed, docIndex: 1, docCount: 1, docLabel: "Form 8879", ...f,
        frontMatter: { statements: front, ...added }, leadingPages: added.pagesAdded,
      });
      worksheetPages += added.pagesAdded;
    }
  }

  // ── Rev. Proc. 2019-38 statement ──────────────────────────────────────────
  // Part of the return (not a worksheet): behind the last Schedule E, after any depreciation report.
  let safeHarborPages = 0;
  for (const r of result.results) {
    if (r.formId !== "f1040se" || r.docIndex !== (r.docCount ?? 1)) continue;   // behind the last copy
    const h = result.households.find((x) => x.submission === r.submission)?.taxpayer;
    const sh = h ? scheduleESafeHarbor(h) : [];
    if (!h || !sh.length) continue;
    const added = await addStatementPages(r.outputPath, worksheetHeader(h, `Schedule E ${taxYear} — Attached Statement`), sh);
    r.generatedStatements = { statements: sh, ...added };
    safeHarborPages += added.pagesAdded;
  }
  if (safeHarborPages) console.log(chalk.green(`  ✓ Rev. Proc. 2019-38 statements: ${safeHarborPages} page(s) attached`));

  // ── Copies ─────────────────────────────────────────────────────────────────
  // W-2/1099/1098 PDFs carry every copy (A, 1, B, C, 2, D) plus instructions; keep only the requested ones.
  let trimmedPages = 0;
  if (copies) {
    for (const r of result.results) {
      const keep = await pagesForCopies(r.formId, copies);
      if (!keep) continue;
      const before = (await PDFDocument.load(await fs.readFile(r.outputPath), { ignoreEncryption: true })).getPageCount();
      await keepPages(r.outputPath, keep);
      r.keptPages = keep;
      trimmedPages += before - keep.length;
    }
  }

  console.log(chalk.bold("\nSummary:"));
  console.log(chalk.green(`  ✓ ${result.totalSucceeded} PDFs filled`));
  if (errorSpec) {
    console.log(chalk.magenta(`  ✓ ${injected.length} labelled error(s) injected:`));
    injected.forEach((e) => console.log(chalk.magenta(`    ${e.id} [${e.type}] ${e.description}`)));
  }
  if (worksheetPages) console.log(chalk.green(`  ✓ Worksheets and return summary: ${worksheetPages} page(s)`));
  if (statementPages) console.log(chalk.green(`  ✓ K-1 statements: ${statementPages} page(s) attached`));
  if (copies) console.log(chalk.green(`  ✓ Copy ${copies.join(", ")} only: dropped ${trimmedPages.toLocaleString()} pages of other copies and instructions`));
  if (result.noDocuments.length > 0) {
    const ids = [...new Set(result.noDocuments.map((n) => n.formId))].join(", ");
    console.log(chalk.gray(`  – no document needed for: ${ids} (household has no matching records)`));
  }
  if (result.missingSchedules.length > 0) {
    const ids = [...new Set(result.missingSchedules.map((n) => n.formId))].join(", ");
    const year = result.missingSchedules[0].taxYear;
    console.log(chalk.yellow(`  ! NOT INCLUDED but the return needs: ${ids} — no ${year} field map (that year's PDF is missing or the wrong revision). The 1040 totals still include them.`));
  }
  if (result.totalFailed > 0) {
    console.log(chalk.red(`  ✗ ${result.totalFailed} failed`));
    result.errors.forEach((e) =>
      console.log(chalk.red(`    [sub ${e.submission}] ${e.formId}: ${e.error}`))
    );
  }

  // ── Merge ──────────────────────────────────────────────────────────────────
  if (opts.merge && result.results.length > 0) {
    // Sort in IRS assembly order, then form ID, then submission/doc index
    const sorted = [...result.results].filter((r) => !k3After.has(r.outputPath)).sort((a, b) =>
      irsSortPriority(a.formId) - irsSortPriority(b.formId) ||
      a.formId.localeCompare(b.formId) ||
      a.submission - b.submission ||
      a.docIndex - b.docIndex
    );
    // Each Schedule K-3 right behind its K-1.
    for (const r of result.results) {
      const k1 = k3After.get(r.outputPath);
      if (k1) sorted.splice(sorted.findIndex((x) => x.outputPath === k1) + 1, 0, r);
    }
    const paths = sorted.map((r) => r.outputPath);
    const name  = opts.mergeName ?? undefined;

    console.log(chalk.yellow(`\n  Merging ${paths.length} PDFs in IRS assembly order...`));
    try {
      const merged = await mergePdfs(paths, name);
      let scanInfo: ScanInfo | undefined;
      if (scan) {
        scanInfo = scanPdf(merged, scan, baseSeed ?? result.households[0]?.seed ?? 0);
        console.log(chalk.green(`  ✓ Scanned (${scan}, ${scanInfo.dpi} dpi, image-only)`));
      }
      const mergedBytes = await fs.readFile(merged);
      const mergedDoc = await PDFDocument.load(mergedBytes, { ignoreEncryption: true });
      const pageCount = mergedDoc.getPageCount();
      const sizeMb = (mergedBytes.length / (1024 * 1024)).toFixed(2);

      console.log(
        chalk.green(`  ✓ Merged → ${path.basename(merged)} (${pageCount.toLocaleString()} pages, ${sizeMb} MB)`)
      );

      // Answer key and manifest row (before --clean removes the individual PDFs the key reads).
      if (opts.answerKey !== false || opts.manifest !== false) {
        const key = await buildAnswerKey({
          packetPath: merged, documents: sorted, households: result.households, taxYear, sameTaxpayer: result.sameTaxpayer,
          copies,
          errors: errorSpec ? injected : undefined,
          scan: scanInfo,
        });
        let keyFile: string | null = null;
        if (opts.answerKey !== false) {
          keyFile = path.basename(await saveAnswerKey(merged, key));
          console.log(chalk.green(`  ✓ Answer key → ${keyFile}${result.sameTaxpayer ? " (not tax-consistent: --same-taxpayer)" : ""}`));
        }
        if (opts.manifest !== false) {
          const csv = await appendManifest(path.dirname(merged), manifestRow(key, keyFile, merged));
          console.log(chalk.green(`  ✓ Manifest → ${path.basename(csv)} (+1 row)`));
        }
      }

      if (clean) {
        let removed = 0;
        for (const p of paths) {
          if (path.resolve(p) !== path.resolve(merged) && (await fs.pathExists(p))) {
            await fs.remove(p);
            removed++;
          }
        }
        console.log(chalk.gray(`  ✓ Cleaned up ${removed} individual PDFs`));
      }
    } catch (err) {
      console.log(chalk.red(`  ✗ Merge failed: ${(err as Error).message}`));
    }
  }

  console.log(chalk.gray(`\n  Output → ${outputDir()}\n`));
})();
