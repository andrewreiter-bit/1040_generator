/**
 * Run manifest: one row per return packet, built from its answer key, so a batch of packets can be
 * filtered ("every 2025 packet with Schedule C") and reproduced (profile + seeds + git commit).
 *
 * `fill` appends a row to output/manifest.csv and output/manifest.jsonl after each merged packet;
 * `npm run manifest -- <folder>` rebuilds both files from the answer keys found in a folder.
 * The CSV holds the flat columns; the JSONL row also has per-form counts.
 */
import fs from "fs-extra";
import path from "path";

export interface ManifestRow {
  packet: string;
  answerKey: string | null;
  generatedAt: string;
  gitCommit: string | null;
  profile: string | null;
  taxYear: number;
  seeds: string;
  taxConsistent: boolean;
  itemizedForced: boolean;
  /** Information-return copies in the packet: "all", or e.g. "B" (fill --copies B). */
  copies: string;
  /** Injected error types, `;`-separated (fill --errors), blank when none. */
  errors: string;
  /** Scan preset (fill --scan), blank for a normal packet. */
  scan: string;
  /** Schedules K-1 in the packet, and the supplemental statement pages attached to them. */
  k1Count: number;
  k1StatementPages: number;
  /** Worksheet and return-summary pages (fill --worksheets). */
  worksheetPages: number;
  pageCount: number;
  sizeBytes: number | null;
  documentCount: number;
  /** Distinct forms in packet order, `;`-separated (e.g. "f1040;f1040s1;fw2"). */
  forms: string;
  filingStatus: string | null;
  agi: number | null;
  taxableIncome: number | null;
  totalTax: number | null;
  refund: number | null;
  amountOwed: number | null;
}

export const MANIFEST_COLUMNS: Array<keyof ManifestRow> = [
  "packet", "answerKey", "generatedAt", "gitCommit", "profile", "taxYear", "seeds", "taxConsistent", "itemizedForced",
  "pageCount", "sizeBytes", "documentCount", "forms", "filingStatus", "agi", "taxableIncome", "totalTax", "refund", "amountOwed",
  "copies", "errors", "scan", "k1Count", "k1StatementPages", "worksheetPages",
];

/** A manifest row (and the per-form counts for the JSONL) from an answer-key object. */
export function manifestRow(key: any, answerKeyFile: string | null, packetPath?: string): { row: ManifestRow; formCounts: Record<string, number> } {
  const docs: Array<{ formId: string }> = key.documents ?? [];
  const formCounts: Record<string, number> = {};
  for (const d of docs) formCounts[d.formId] = (formCounts[d.formId] ?? 0) + 1;
  const s = key.flags?.taxConsistent ? key.households?.[0]?.summary : undefined;
  let sizeBytes: number | null = null;
  try { if (packetPath) sizeBytes = fs.statSync(packetPath).size; } catch { sizeBytes = null; }
  const row: ManifestRow = {
    packet: key.packet.file,
    answerKey: answerKeyFile,
    generatedAt: key.packet.generatedAt,
    gitCommit: key.packet.gitCommit ?? null,
    profile: key.packet.profile ?? null,
    taxYear: key.packet.taxYear,
    seeds: (key.packet.seeds ?? []).join(";"),
    taxConsistent: !!key.flags?.taxConsistent,
    itemizedForced: !!key.flags?.itemizedForced,
    copies: key.flags?.copies ?? "all",
    scan: key.flags?.scan ?? "",
    k1Count: docs.filter((d) => /sk1$/.test(d.formId)).length,
    k1StatementPages: (key.documents ?? []).filter((d: { formId: string }) => /sk1$/.test(d.formId)).reduce((a: number, d: { statementPages?: number }) => a + (d.statementPages ?? 0), 0),
    worksheetPages: (key.documents ?? []).reduce((a: number, d: { worksheetPages?: number; frontMatterPages?: number }) => a + (d.worksheetPages ?? 0) + (d.frontMatterPages ?? 0), 0) + (key.returnSummary?.pages ?? 0),
    errors: (key.errors ?? []).map((e: { type: string }) => e.type).join(";"),
    pageCount: key.packet.pageCount,
    sizeBytes,
    documentCount: docs.length,
    forms: Object.keys(formCounts).join(";"),
    filingStatus: s?.filingStatus ?? null,
    agi: s?.agi ?? null,
    taxableIncome: s?.taxableIncome ?? null,
    totalTax: s?.totalTax ?? null,
    refund: s?.refund ?? null,
    amountOwed: s?.amountOwed ?? null,
  };
  return { row, formCounts };
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvLine = (row: ManifestRow) => MANIFEST_COLUMNS.map((c) => csvCell(row[c])).join(",");

/** Append one packet to `<dir>/manifest.csv` and `<dir>/manifest.jsonl` (writing the CSV header first if new). */
export async function appendManifest(dir: string, entry: { row: ManifestRow; formCounts: Record<string, number> }): Promise<string> {
  const csv = path.join(dir, "manifest.csv");
  const header = MANIFEST_COLUMNS.join(",");
  if (!(await fs.pathExists(csv))) await fs.writeFile(csv, header + "\n");
  else {
    // A manifest started before a column was added: update the header (older rows just lack the new trailing cells).
    const text = await fs.readFile(csv, "utf8");
    const nl = text.indexOf("\n");
    if (nl >= 0 && text.slice(0, nl) !== header) await fs.writeFile(csv, header + text.slice(nl));
  }
  await fs.appendFile(csv, csvLine(entry.row) + "\n");
  await fs.appendFile(path.join(dir, "manifest.jsonl"), JSON.stringify({ ...entry.row, formCounts: entry.formCounts }) + "\n");
  return csv;
}

/** Rebuild `<dir>/manifest.csv` and `<dir>/manifest.jsonl` from every answer key in `dir` (not recursive). */
export async function rebuildManifest(dir: string): Promise<{ csv: string; rows: number }> {
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  const entries: Array<{ row: ManifestRow; formCounts: Record<string, number> }> = [];
  for (const f of files) {
    let key: any;
    try { key = JSON.parse(await fs.readFile(path.join(dir, f), "utf8")); } catch { continue; }
    if (!key || typeof key !== "object" || !key.schemaVersion || !key.packet?.file) continue;
    const pdf = path.join(dir, key.packet.file);
    entries.push(manifestRow(key, f, (await fs.pathExists(pdf)) ? pdf : undefined));
  }
  const csv = path.join(dir, "manifest.csv");
  await fs.writeFile(csv, [MANIFEST_COLUMNS.join(","), ...entries.map((e) => csvLine(e.row))].join("\n") + "\n");
  await fs.writeFile(path.join(dir, "manifest.jsonl"), entries.map((e) => JSON.stringify({ ...e.row, formCounts: e.formCounts })).join("\n") + (entries.length ? "\n" : ""));
  return { csv, rows: entries.length };
}
