/**
 * Copy selection for information returns (W-2, W-2G, 1099s, 1098s, 3921, 5498, ...).
 *
 * The IRS PDFs hold every copy of the form on its own page (Copy A, 1, B, C, 2, D) plus cover and
 * instruction pages. Each copy's fields sit in their own subform ("...CopyB[0]..."), so the blank
 * form's field names say which page is which copy. `--copies B` keeps only the Copy B page, which is
 * what a taxpayer receives and attaches.
 *
 * Forms without copy subforms (1040 and its schedules, 1095-A/B, K-1s, W-4) are always kept whole.
 */
import fs from "fs-extra";
import path from "path";
import { PDFDocument, PDFDict, PDFRef } from "pdf-lib";
import { formsDir } from "../config/paths";

/** A copy subform segment of a field name: "CopyB" or "CopyB[0]" (not "CopyHeader" / "CopyBHeader"). */
const COPY_SEGMENT = /^Copy([A-Z0-9])(?:\[\d+\])?$/;

const layoutCache = new Map<string, Promise<Map<string, number[]>>>();

/** Copy label ("A", "1", "B", ...) → 0-based page indices of the blank form. Empty for forms without copies. */
export function copyLayout(formId: string): Promise<Map<string, number[]>> {
  const file = path.join(formsDir(), `${formId}.pdf`);
  if (!layoutCache.has(file)) {
    layoutCache.set(file, (async () => {
      const out = new Map<string, number[]>();
      if (!(await fs.pathExists(file))) return out;
      const doc = await PDFDocument.load(await fs.readFile(file), { ignoreEncryption: true });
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
        const copy = field.getName().split(".").map((s) => COPY_SEGMENT.exec(s)?.[1]).find(Boolean);
        if (!copy) continue;
        for (const w of field.acroField.getWidgets()) {
          const page = pageOf.get(w.dict);
          if (page === undefined) continue;
          const pages = out.get(copy) ?? [];
          if (!pages.includes(page)) pages.push(page);
          out.set(copy, pages);
        }
      }
      for (const pages of out.values()) pages.sort((a, b) => a - b);
      return out;
    })());
  }
  return layoutCache.get(file)!;
}

/** Parse `--copies`: "all" → null (keep everything), "B" or "B,C" → ["B", "C"]. */
export function parseCopies(value: string | undefined): string[] | null {
  const v = (value ?? "all").trim();
  if (!v || v.toLowerCase() === "all") return null;
  const copies = v.split(",").map((s) => s.trim().toUpperCase().replace(/^COPY\s*/, "")).filter(Boolean);
  const bad = copies.filter((c) => !/^[A-Z0-9]$/.test(c));
  if (bad.length) throw new Error(`--copies: expected "all" or copy letters like "B" or "B,C", got "${value}"`);
  return copies;
}

/**
 * Pages of `formId` to keep for the requested copies, or null to keep the whole form (no copy
 * subforms, or none of the requested copies on this form).
 */
export async function pagesForCopies(formId: string, copies: string[] | null): Promise<number[] | null> {
  if (!copies) return null;
  const layout = await copyLayout(formId);
  if (layout.size === 0) return null;
  const keep = [...new Set(copies.flatMap((c) => layout.get(c) ?? []))].sort((a, b) => a - b);
  return keep.length ? keep : null;
}

/** Rewrite a filled PDF in place with only the given pages (0-based). */
export async function keepPages(pdfPath: string, pages: number[]): Promise<void> {
  const src = await PDFDocument.load(await fs.readFile(pdfPath), { ignoreEncryption: true });
  const out = await PDFDocument.create();
  (await out.copyPages(src, pages)).forEach((p) => out.addPage(p));
  await fs.writeFile(pdfPath, await out.save());
}
