/**
 * Answer-key sidecar for a merged return packet: one JSON file beside the PDF that says what's in it,
 * so test and data-science teams can score extraction automatically.
 *
 *   packet       file name, page count, tax year, profile, seeds, git commit, generation time
 *   flags        taxConsistent (false for --same-taxpayer page-tier packets: their W-2/1099 amounts come
 *                from per-copy payers and don't flow to the 1040), itemizedForced (FORCE_ITEMIZE=1),
 *                copies ("all", or e.g. "B" with --copies B: information returns hold only those copies'
 *                pages, and only those copies' fields are listed), errors (number injected by --errors)
 *   scan         fill --scan: packet.scan has the preset, dpi and each page's tilt and shift; each field's
 *                rect is where it lands on the scanned page (rectUnscanned is the original)
 *   statements   on each K-1 document: its supplemental statements (§ 199A information, box detail, capital
 *                account, footnotes), each with its packet page; every line has flowsTo (where it goes on
 *                the return) or informational: true. statementPages counts the pages added.
 *   worksheets   fill --worksheets: on Form 1040, Schedule 1 and Schedule 8812, the computation worksheets
 *                behind them (Qualified Dividends and Capital Gain Tax, Social Security Benefits, Student
 *                Loan Interest, Credit Limit Worksheet A), each with its packet page; returnSummary (top
 *                level) is the summary page in front of Form 1040.
 *   frontMatter  fill --worksheets: on Form 8879 (first in the packet), the filing instructions and the
 *                income-document list printed in front of it, each with its page.
 *   errors       fill --errors: each injected error with its type, document, line, expected and actual
 *                values, description and packet pages; a removed document has inPacket false and its
 *                amounts. Affected fields carry `error` and `expected`. `households[].return` stays correct.
 *   households   the household's input facts and, when tax-consistent, the computed return (every line
 *                the engine produces) plus a short summary of the key Form 1040 lines
 *   documents    each document in packet order: form, title, which household, its 1-based page range in
 *                the merged PDF, and every field that was filled (checkboxes only when checked) with its
 *                field-map key, IRS line, label, value, packet page and rectangle
 *                (the line is the one printed beside the box: every Form 8949 sale is on line 1; boxes with
 *                no line number on the form have none; see line-label.ts)
 *
 * Rectangles are PDF points [x0, y0, x1, y1] with the origin at the page's bottom-left; `pageSizes`
 * gives each packet page's width and height in the same units. Geometry is read from the blank form
 * (forms/<id>.pdf), whose widgets sit where the merged (flattened) values are drawn.
 */
import fs from "fs-extra";
import path from "path";
import { execSync } from "child_process";
import { PDFDocument, PDFDict, PDFRef } from "pdf-lib";
import { FakeTaxpayer } from "../faker/taxpayer";
import { computeReturn } from "../tax/compute";
import { getFieldMap } from "../fieldmaps";
import { loadTemplate } from "../templates/store";
import { formsDir } from "../config/paths";
import { FillResult } from "../filler/index";
import type { InjectedError } from "./errors";
import { ScanInfo, scanRect } from "./scan";
import { lineLabel } from "./line-label";

export const ANSWER_KEY_SCHEMA_VERSION = 1;

export interface PacketDocument extends FillResult {
  submission: number;
  seed: number;
  docIndex: number;
  docCount: number;
  docLabel: string;
}

interface FieldGeometry { page: number; rect: [number, number, number, number] }

const geometryCache = new Map<string, Promise<Map<string, FieldGeometry>>>();

/** Field name → page index and rectangle of its first widget, from the blank form PDF. */
function formGeometry(formId: string): Promise<Map<string, FieldGeometry>> {
  const key = path.join(formsDir(), `${formId}.pdf`);
  if (!geometryCache.has(key)) {
    geometryCache.set(key, (async () => {
      const out = new Map<string, FieldGeometry>();
      if (!(await fs.pathExists(key))) return out;
      const doc = await PDFDocument.load(await fs.readFile(key), { ignoreEncryption: true });
      // Widget dictionary → page index, from each page's /Annots.
      const pageOf = new Map<PDFDict, number>();
      doc.getPages().forEach((page, i) => {
        const annots = page.node.Annots();
        if (!annots) return;
        for (let k = 0; k < annots.size(); k++) {
          const ref = annots.get(k);
          const dict = ref instanceof PDFRef ? doc.context.lookup(ref, PDFDict) : ref;
          if (dict instanceof PDFDict) pageOf.set(dict, i);
        }
      });
      for (const field of doc.getForm().getFields()) {
        const widget = field.acroField.getWidgets()[0];
        if (!widget) continue;
        const r = widget.getRectangle();
        const round = (n: number) => Math.round(n * 100) / 100;
        out.set(field.getName(), { page: pageOf.get(widget.dict) ?? 0, rect: [round(r.x), round(r.y), round(r.x + r.width), round(r.y + r.height)] });
      }
      return out;
    })());
  }
  return geometryCache.get(key)!;
}

function gitCommit(): string | undefined {
  try { return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return undefined; }
}

/** The key Form 1040 lines, for a quick look without walking the whole return. */
export function summary(r: ReturnType<typeof computeReturn>) {
  return {
    filingStatus: undefined as string | undefined,
    wages: r.wages, totalIncome: r.totalIncome, agi: r.agi, deduction: r.deduction, itemizes: r.itemizes,
    qbiDeduction: r.qbiDeduction, additionalDeductions: r.additionalDeductions, taxableIncome: r.taxableIncome,
    tax: r.tax, totalCredits: r.totalCredits, otherTaxes: r.otherTaxes, totalTax: r.totalTax,
    totalWithholding: r.totalWithholding, refundableCredits: r.refundableCredits, totalPayments: r.totalPayments,
    refund: r.refund, amountOwed: r.amountOwed,
  };
}

export async function buildAnswerKey(args: {
  packetPath: string;
  documents: PacketDocument[];          // in merge order
  households: Array<{ submission: number; seed: number; taxpayer: FakeTaxpayer }>;
  taxYear: number;
  sameTaxpayer: boolean;
  /** `fill --copies`: the information-return copies kept, or null/undefined for all. */
  copies?: string[] | null;
  /** `fill --errors`: the injected errors (undefined when none were asked for). */
  errors?: InjectedError[];
  /** `fill --scan`: each page's tilt and shift, to move the rectangles onto the scanned pages. */
  scan?: ScanInfo;
}): Promise<Record<string, unknown>> {
  const { packetPath, documents, households, taxYear, sameTaxpayer, copies, errors, scan } = args;
  const errorPages = new Map<string, number[]>();
  const pageSizes: Array<[number, number]> = [];
  const docsOut: Array<Record<string, unknown>> = [];
  let nextPage = 1;
  for (const d of documents) {
    const pdf = await PDFDocument.load(await fs.readFile(d.outputPath), { ignoreEncryption: true });
    const pages = pdf.getPageCount();
    pdf.getPages().forEach((p) => { const { width, height } = p.getSize(); pageSizes.push([Math.round(width * 100) / 100, Math.round(height * 100) / 100]); });
    const start = nextPage;
    nextPage += pages;
    const geometry = await formGeometry(d.formId);
    const map = d.unmapped ? undefined : getFieldMap(d.formId, taxYear);
    let template: Awaited<ReturnType<typeof loadTemplate>> | undefined;
    try { template = await loadTemplate(d.formId); } catch { template = undefined; }
    const defs = new Map((template?.fields ?? []).map((f) => [f.pdfFieldName, f]));
    // With --copies, keep only fields on the kept pages and renumber their pages within the document.
    const kept = d.keptPages;
    const lead = d.leadingPages ?? 0;   // a cover letter in front of the form
    const fields = Object.entries(d.fieldValues)
      .filter(([, v]) => v !== "" && v !== "Off")
      .filter(([name]) => { const g = geometry.get(name); return !kept || !g || kept.includes(g.page); })
      .map(([name, value]) => {
        const g = geometry.get(name);
        const def = defs.get(name);
        const err = errors?.find((e) => e.outputPath === d.outputPath && e.pdfFields.includes(name));
        const page = g ? start + lead + (kept ? kept.indexOf(g.page) : g.page) : undefined;
        if (err && page !== undefined) errorPages.set(err.id, [...(errorPages.get(err.id) ?? []), page]);
        return {
          pdfField: name,
          key: map?.fields[name]?.key,
          line: lineLabel({ formId: d.formId, key: map?.fields[name]?.key, line: def?.lineNumber, label: def?.labelHint }),
          label: def?.labelHint,
          type: def?.fieldType,
          value,
          page,
          rect: g && page !== undefined && scan?.pages[page - 1] ? scanRect(g.rect, scan.pages[page - 1], pageSizes[page - 1]) : g?.rect,
          ...(scan && g ? { rectUnscanned: g.rect } : {}),
          ...(err ? { error: err.id, expected: err.expected } : {}),
        };
      });
    docsOut.push({
      formId: d.formId,
      title: template?.displayName ?? d.title,
      household: sameTaxpayer ? 0 : d.submission,
      document: d.docLabel,
      copy: sameTaxpayer ? d.docIndex : undefined,
      pages: { start, end: nextPage - 1 },
      ...(lead && !d.returnSummary && !d.frontMatter ? { coverLetterPage: start } : {}),
      // Form 8879 with worksheets on: the filing instructions and income-document list in front of it.
      ...(d.frontMatter ? {
        frontMatterPages: d.frontMatter.pagesAdded,
        frontMatter: d.frontMatter.statements.map((st, i) => ({ id: st.id, title: st.title, page: start + (d.frontMatter!.startPages[i] ?? 0), lines: st.lines, ...(st.table ? { table: st.table } : {}) })),
      } : {}),
      ...(d.returnSummary ? { returnSummaryPage: start } : {}),
      // Computation worksheets behind the form: each with its packet page; every line says where it comes
      // from (`from`) and where its result goes (`flowsTo`).
      ...(d.worksheets?.statements.length ? {
        worksheetPages: d.worksheets.pagesAdded,
        worksheets: d.worksheets.statements.map((st, i) => ({ id: st.id, title: st.title, page: start + lead + (d.worksheets!.startPages[i] ?? 0), lines: st.lines, ...(st.table ? { table: st.table } : {}) })),
      } : {}),
      fieldsFilled: fields.length,
      fields,
      // A statement-only document (a broker's consolidated statement): its sections and tables.
      ...(d.generatedStatements ? {
        statementPages: d.generatedStatements.pagesAdded,
        statements: d.generatedStatements.statements.map((st, i) => ({ id: st.id, title: st.title, page: start + (d.generatedStatements!.startPages[i] ?? 0), lines: st.lines, ...(st.table ? { table: st.table } : {}) })),
      } : {}),
      // Schedules K-1: the attached statements, each with its packet page and every line's effect.
      ...(d.k1Statements?.statements.statements.length ? {
        statementPages: d.k1Statements.pagesAdded,
        statements: d.k1Statements.statements.statements.map((st, i) => ({
          id: st.id, title: st.title, page: start + lead + (d.k1Statements!.startPages[i] ?? 0), lines: st.lines,
        })),
      } : {}),
    });
  }
  return {
    schemaVersion: ANSWER_KEY_SCHEMA_VERSION,
    packet: {
      file: path.basename(packetPath),
      pageCount: nextPage - 1,
      taxYear,
      profile: process.env.PACKET_PROFILE ?? null,
      seeds: households.map((h) => h.seed),
      gitCommit: gitCommit() ?? null,
      generatedAt: new Date().toISOString(),
      units: "rect = PDF points [x0, y0, x1, y1], origin at the page's bottom-left; pageSizes[i] = [width, height] of packet page i + 1",
      ...(scan ? { scan: { preset: scan.preset, dpi: scan.dpi, seed: scan.seed, textLayer: false,
        transform: "page content rotated `angle` degrees counter-clockwise about the page centre, then moved (dx, dy) points; rect is the bounding box of the moved field, rectUnscanned the original",
        pages: scan.pages } } : {}),
    },
    flags: { taxConsistent: !sameTaxpayer, itemizedForced: process.env.FORCE_ITEMIZE === "1", copies: copies?.length ? copies.join(",") : "all", errors: errors?.length ?? 0, scan: scan?.preset ?? null },
    households: households.map((h) => {
      const r = sameTaxpayer ? undefined : computeReturn(h.taxpayer);
      const s = r ? { ...summary(r), filingStatus: h.taxpayer.filingStatus } : undefined;
      return { household: sameTaxpayer ? 0 : h.submission, seed: h.seed, taxpayer: h.taxpayer, summary: s, return: r };
    }),
    // fill --worksheets: the federal return summary in front of Form 1040.
    ...(() => {
      const f = docsOut.find((x) => x.returnSummaryPage !== undefined);
      const src = documents.find((x) => x.returnSummary);
      return f && src ? { returnSummary: { page: f.returnSummaryPage, pages: src.returnSummary!.pagesAdded, sections: src.returnSummary!.statements } } : {};
    })(),
    errors: (errors ?? []).map((e) => ({
      id: e.id, type: e.type, household: e.household, formId: e.formId, document: e.document,
      line: e.line ?? e.key, expected: e.expected, actual: e.actual, description: e.description,
      pages: [...new Set(errorPages.get(e.id) ?? [])].sort((a, b) => a - b),
      inPacket: !!e.outputPath && documents.some((d) => d.outputPath === e.outputPath),
      ...(e.removedAmounts ? { removedAmounts: e.removedAmounts } : {}),
    })),
    pageSizes,
    documents: docsOut,
  };
}

/** Save an answer key as `<packet>.json` beside the merged PDF; returns its path. */
export async function saveAnswerKey(packetPath: string, key: Record<string, unknown>): Promise<string> {
  const out = packetPath.replace(/\.pdf$/i, "") + ".json";
  await fs.writeFile(out, JSON.stringify(key, null, 1));
  return out;
}

/** Build and write `<packet>.json` beside the merged PDF; returns its path. */
export async function writeAnswerKey(args: Parameters<typeof buildAnswerKey>[0]): Promise<string> {
  return saveAnswerKey(args.packetPath, await buildAnswerKey(args));
}
