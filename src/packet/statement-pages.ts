/**
 * Supporting pages in a generic tax-software style (no product's layout or branding): a header (who
 * and what), then titled sections of lines. Used for K-1 supplemental statements, computation
 * worksheets and the return summary.
 *
 * A line can carry a worksheet line number, an amount or a short text value, where it comes from on
 * the return (`from`, e.g. "Form 1040 line 15") and where it goes (`flowsTo`). Those are recorded in
 * the answer key; `from` is also printed, small, under the label.
 */
import fs from "fs-extra";
import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";

export interface StatementLine {
  /** Worksheet line number ("1", "12a"), when the section is a worksheet. */
  line?: string;
  label: string;
  amount?: number;
  text?: string;
  /** Where the value is taken from on the return. */
  from?: string;
  /** Where the value goes on the return; absent when informational. */
  flowsTo?: string;
  informational: boolean;
}

export interface Statement {
  id: string;
  title: string;
  lines: StatementLine[];
  /** Footnotes render as a numbered list, without amounts. */
  footnotes?: boolean;
}

export interface PageHeader {
  /** Bold first line, e.g. the entity or the taxpayer. */
  title: string;
  /** Right-aligned on the first line, e.g. "EIN 12-3456789" or "SSN XXX-XX-1234". */
  titleRight?: string;
  /** Second line, e.g. "Form 1040 2025 — Worksheets". */
  subtitle: string;
  /** Third line, e.g. the recipient's name and number. */
  detail?: string;
}

const PAGE: [number, number] = [612, 792];
const M = 54;
export const fmtMoney = (n: number) => (n < 0 ? `(${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > width && line) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/**
 * Draw the sections as new pages, appended after the PDF's pages or inserted before them. Returns each
 * section's starting page (0-based, within this PDF as it will be after insertion) and the pages added.
 */
export async function addStatementPages(pdfPath: string, header: PageHeader, sections: Statement[], where: "append" | "prepend" = "append"): Promise<{ startPages: number[]; pagesAdded: number }> {
  if (!sections.length) return { startPages: [], pagesAdded: 0 };
  const doc = await PDFDocument.load(await fs.readFile(pdfPath), { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.1, 0.1), grey = rgb(0.4, 0.4, 0.4), rule = rgb(0.55, 0.55, 0.55);
  const before = doc.getPageCount();
  const added: PDFPage[] = [];
  const starts: number[] = [];   // index into `added`
  let page!: PDFPage;
  let y = 0;
  const newPage = () => {
    page = where === "append" ? doc.addPage(PAGE) : doc.insertPage(added.length, PAGE);
    added.push(page);
    y = PAGE[1] - M;
    page.drawText(header.title, { x: M, y, size: 11, font: bold, color: ink });
    if (header.titleRight) page.drawText(header.titleRight, { x: PAGE[0] - M - font.widthOfTextAtSize(header.titleRight, 9), y, size: 9, font, color: ink });
    y -= 14;
    page.drawText(header.subtitle, { x: M, y, size: 9, font, color: ink });
    const pg = `Page ${added.length}`;
    page.drawText(pg, { x: PAGE[0] - M - font.widthOfTextAtSize(pg, 9), y, size: 9, font, color: ink });
    y -= 12;
    if (header.detail) { page.drawText(header.detail, { x: M, y, size: 9, font, color: ink }); y -= 8; } else y += 4;
    page.drawLine({ start: { x: M, y }, end: { x: PAGE[0] - M, y }, thickness: 0.8, color: rule });
    y -= 20;
  };
  newPage();
  const amountX = PAGE[0] - M;
  for (const st of sections) {
    if (y < M + 80) newPage();
    starts.push(added.length - 1);
    page.drawText(st.title, { x: M, y, size: 10, font: bold, color: ink });
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: PAGE[0] - M, y }, thickness: 0.4, color: rule });
    y -= 14;
    const numbered = st.lines.some((l) => l.line);
    const labelX = M + (numbered ? 28 : 0);
    const labelW = PAGE[0] - M - labelX - 110;
    st.lines.forEach((ln, i) => {
      const text = st.footnotes ? `${i + 1}. ${ln.label}` : ln.label;
      const rows = wrap(text, font, 9, st.footnotes ? PAGE[0] - 2 * M : labelW);
      const extra = ln.from && !st.footnotes ? 10 : 0;
      if (y - rows.length * 12 - extra < M) newPage();
      if (ln.line) page.drawText(ln.line, { x: M, y, size: 9, font: bold, color: ink });
      rows.forEach((row, r) => {
        page.drawText(row, { x: (st.footnotes ? M : labelX) + (st.footnotes && r ? 12 : 0), y, size: 9, font, color: ink });
        if (r === 0 && !st.footnotes) {
          const v = ln.amount != null ? fmtMoney(ln.amount) : ln.text ?? "";
          if (v) page.drawText(v, { x: amountX - font.widthOfTextAtSize(v, 9), y, size: 9, font, color: ink });
        }
        y -= 12;
      });
      if (extra) { page.drawText(`(${ln.from})`, { x: labelX, y: y + 2, size: 7, font, color: grey }); y -= extra; }
      y -= 3;
    });
    y -= 16;
  }
  await fs.writeFile(pdfPath, await doc.save());
  const offset = where === "append" ? before : 0;
  return { startPages: starts.map((s) => offset + s), pagesAdded: added.length };
}
