/**
 * Labelled error returns: deliberately wrong packets whose answer key says exactly what is wrong,
 * so teams can test whether their tools catch the mistakes.
 *
 * `fill --errors <n|types>` fills the household's documents as usual (left unflattened), then
 * injects errors into them and flattens. Every error is recorded with its type, document, line,
 * fields, the correct value ("expected") and the printed one ("actual"). The household's computed
 * return in the answer key stays the correct one.
 *
 *   math              a Form 1040 total line (9, 11, 15, 22, 24 or 33) is off by a round amount,
 *                     so it no longer matches the lines it adds up
 *   transposition     two adjacent digits swapped in a 1040 amount copied from a source document
 *                     or schedule (lines 1a, 2b, 3b, 12, 16, 25a)
 *   source-mismatch   a W-2 or 1099 amount (W-2 box 1/2, 1099-INT box 1, 1099-DIV box 1a,
 *                     1099-R box 1/2a) differs from what the 1040 was prepared from, on every copy
 *   ssn-mismatch      the recipient's SSN on a W-2 or 1099 has one wrong digit, on every copy
 *   missing-document  a W-2, 1099, 1098 or 1095-A the 1040 relies on is left out of the packet
 *   missing-schedule  a schedule or form the 1040 relies on is left out of the packet
 */
import fs from "fs-extra";
import { PDFDocument, PDFTextField } from "pdf-lib";
import { FakeTaxpayer } from "../faker/taxpayer";
import { getFieldMap } from "../fieldmaps";
import { loadTemplate } from "../templates/store";
import { FillResult } from "../filler/index";

export const ERROR_TYPES = ["math", "transposition", "source-mismatch", "ssn-mismatch", "missing-document", "missing-schedule"] as const;
export type ErrorType = (typeof ERROR_TYPES)[number];

/** `--errors 2` → two different random types per household; `--errors math,ssn-mismatch` → exactly those. */
export type ErrorSpec = { count: number } | { types: ErrorType[] };

export interface InjectedError {
  id: string;
  /** An ErrorType here; entity packets have their own (src/entity/s-corp-errors.ts). */
  type: string;
  household: number;
  formId: string;
  document: string;
  /** The changed document's PDF; undefined for a document removed from the packet. */
  outputPath?: string;
  line?: string;
  key?: string;
  pdfFields: string[];
  expected: string;
  actual: string;
  description: string;
  /** For a removed document: its amounts by line, as they would have been printed. */
  removedAmounts?: Record<string, string>;
}

export type Doc = { submission: number; seed: number; docLabel: string } & FillResult;

const INFO_RETURN = /^(fw2|fw2g|f1099|f1098|f3921|f1095a|f5498)/;
const MATH_LINES = ["line9", "line11", "line15", "line22", "line24", "line33"];
const TRANSPOSE_LINES = ["line1a", "line2b", "line3b", "line12", "line16", "line25a"];
const SOURCE_LINES: Record<string, string[]> = { fw2: ["1", "2"], f1099int: ["1"], f1099div: ["1a"], f1099r: ["1", "2a"] };
const LINE_LABEL = (key: string) => key.replace(/^line/, "line ");

export function parseErrors(value: string | undefined): ErrorSpec | null {
  const v = (value ?? "").trim();
  if (!v || v === "0" || v.toLowerCase() === "none") return null;
  if (/^\d+$/.test(v)) return { count: Math.min(parseInt(v, 10), ERROR_TYPES.length) };
  const types = v.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const bad = types.filter((t) => !(ERROR_TYPES as readonly string[]).includes(t));
  if (bad.length) throw new Error(`--errors: unknown type(s) ${bad.join(", ")}; use a number or any of ${ERROR_TYPES.join(", ")}`);
  return { types: types as ErrorType[] };
}

/** Small seeded generator, so the same seed always injects the same errors. */
export function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0 || 1;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, pick: <T>(xs: T[]): T => xs[Math.floor(next() * xs.length)], shuffle: <T>(xs: T[]): T[] => xs.map((x) => [next(), x] as const).sort((p, q) => p[0] - q[0]).map(([, x]) => x) };
}

export const num = (s: string) => parseFloat(s.replace(/[,$\s]/g, ""));
export const isAmount = (s: string | undefined) => !!s && /^-?[\d,]+(\.\d+)?$/.test(s.trim()) && num(s) !== 0;

/** Field names in `doc` holding the given map key or IRS line, with a non-empty value. */
export async function fieldsFor(doc: Doc, taxYear: number, by: { key?: string; line?: string }): Promise<string[]> {
  const map = doc.unmapped ? undefined : getFieldMap(doc.formId, taxYear);
  let defs: Array<{ pdfFieldName: string; lineNumber?: string }> = [];
  try { defs = (await loadTemplate(doc.formId)).fields; } catch { defs = []; }
  return defs
    .filter((d) => (by.key ? map?.fields[d.pdfFieldName]?.key === by.key : d.lineNumber === by.line))
    .map((d) => d.pdfFieldName)
    .filter((n) => (doc.fieldValues[n] ?? "") !== "" && doc.fieldValues[n] !== "Off");
}

export async function setText(doc: Doc, names: string[], value: (old: string) => string): Promise<void> {
  const pdf = await PDFDocument.load(await fs.readFile(doc.outputPath), { ignoreEncryption: true });
  const form = pdf.getForm();
  for (const n of names) {
    const f = form.getField(n);
    if (!(f instanceof PDFTextField)) continue;
    const v = value(doc.fieldValues[n]);
    f.setText(v);
    doc.fieldValues[n] = v;
  }
  await fs.writeFile(doc.outputPath, await pdf.save());
}

/** Flatten a PDF left editable by `fill --errors`. */
export async function flattenPdf(pdfPath: string): Promise<void> {
  const pdf = await PDFDocument.load(await fs.readFile(pdfPath), { ignoreEncryption: true });
  try { pdf.getForm().flatten(); } catch { return; }
  await fs.writeFile(pdfPath, await pdf.save());
}

type Attempt = () => Promise<Omit<InjectedError, "id" | "household" | "type"> | null>;

/** Inject errors into each household's documents. Removed documents are taken out of `docs` and deleted. */
export async function injectErrors(args: {
  docs: Doc[];
  households: Array<{ submission: number; seed: number; taxpayer: FakeTaxpayer }>;
  taxYear: number;
  spec: ErrorSpec;
  errorSeed?: number;
}): Promise<{ errors: InjectedError[]; warnings: string[] }> {
  const { docs, households, taxYear, spec } = args;
  const errors: InjectedError[] = [];
  const warnings: string[] = [];

  for (const h of households) {
    const r = rng((args.errorSeed ?? 0) * 7919 + h.seed * 31 + 7);
    const mine = () => docs.filter((d) => d.submission === h.submission);
    const f1040 = () => mine().find((d) => d.formId === "f1040");
    const ssns = [h.taxpayer.ssn, (h.taxpayer as any).spouseSsn].filter(Boolean).map((s: string) => s.replace(/\D/g, ""));

    const remove = async (d: Doc): Promise<Omit<InjectedError, "id" | "household" | "type">> => {
      // The amounts it would have shown, by IRS line (first copy wins; copies repeat the same values).
      const map = d.unmapped ? undefined : getFieldMap(d.formId, taxYear);
      let defs: Array<{ pdfFieldName: string; lineNumber?: string }> = [];
      try { defs = (await loadTemplate(d.formId)).fields; } catch { defs = []; }
      const amounts: Record<string, string> = {};
      for (const def of defs) {
        const v = d.fieldValues[def.pdfFieldName];
        const line = map?.fields[def.pdfFieldName]?.key ?? def.lineNumber;
        if (line && isAmount(v) && v !== String(taxYear) && !(line in amounts)) amounts[line] = v; // skip the form's calendar-year box
      }
      docs.splice(docs.indexOf(d), 1);
      await fs.remove(d.outputPath);
      // Generic labels ("f1040sb", "f1040sb #2 of 3") read better as the form's title.
      let title = d.docLabel;
      if (title.startsWith(d.formId)) { try { title = (await loadTemplate(d.formId)).displayName || title; } catch { /* keep label */ } }
      return { formId: d.formId, document: title, pdfFields: [], expected: "present", actual: "missing", description: "", removedAmounts: amounts };
    };

    // A document that already carries an error is never removed, so every recorded error stays in the packet.
    const edited = (d: Doc) => errors.some((e) => e.outputPath === d.outputPath);

    const attempts: Record<ErrorType, Attempt> = {
      math: async () => {
        const d = f1040(); if (!d) return null;
        const options: Array<{ key: string; names: string[] }> = [];
        for (const key of MATH_LINES) {
          const names = await fieldsFor(d, taxYear, { key });
          if (names.length && isAmount(d.fieldValues[names[0]])) options.push({ key, names });
        }
        if (!options.length) return null;
        const { key, names } = r.pick(options);
        const before = d.fieldValues[names[0]];
        const delta = r.pick([10, 100, 1000, 90, 900]) * (num(before) > 1000 && r.next() < 0.5 ? -1 : 1);
        const after = (num(before) + delta).toFixed(2);
        await setText(d, names, () => after);
        return { formId: d.formId, document: d.docLabel, outputPath: d.outputPath, key, pdfFields: names, expected: before, actual: after,
          description: `Arithmetic error: Form 1040 ${LINE_LABEL(key)} shows ${after}, but the lines it is figured from give ${before}.` };
      },
      transposition: async () => {
        const d = f1040(); if (!d) return null;
        const options: Array<{ key: string; names: string[]; after: string; before: string }> = [];
        for (const key of TRANSPOSE_LINES) {
          const names = await fieldsFor(d, taxYear, { key });
          const before = names.length ? d.fieldValues[names[0]] : "";
          if (!isAmount(before)) continue;
          const [int, dec] = before.split(".");
          const spots = [...int].map((_, i) => i).filter((i) => i + 1 < int.length && /\d/.test(int[i]) && /\d/.test(int[i + 1]) && int[i] !== int[i + 1] && !(i === 0 && int[1] === "0"));
          if (!spots.length) continue;
          const i = r.pick(spots);
          const swapped = int.slice(0, i) + int[i + 1] + int[i] + int.slice(i + 2);
          options.push({ key, names, before, after: dec !== undefined ? `${swapped}.${dec}` : swapped });
        }
        if (!options.length) return null;
        const o = r.pick(options);
        await setText(d, o.names, () => o.after);
        return { formId: d.formId, document: d.docLabel, outputPath: d.outputPath, key: o.key, pdfFields: o.names, expected: o.before, actual: o.after,
          description: `Transposed digits: Form 1040 ${LINE_LABEL(o.key)} shows ${o.after} instead of ${o.before}.` };
      },
      "source-mismatch": async () => {
        const options: Array<{ d: Doc; line: string; names: string[] }> = [];
        for (const d of mine()) for (const line of SOURCE_LINES[d.formId] ?? []) {
          const names = await fieldsFor(d, taxYear, { line });
          if (names.length && isAmount(d.fieldValues[names[0]])) options.push({ d, line, names });
        }
        if (!options.length) return null;
        const { d, line, names } = r.pick(options);
        const before = d.fieldValues[names[0]];
        const factor = 1 + (r.next() < 0.5 ? -1 : 1) * (0.05 + r.next() * 0.2);
        const after = (Math.round(num(before) * factor * 100) / 100).toFixed(2);
        await setText(d, names, (old) => (old === before ? after : old));
        return { formId: d.formId, document: d.docLabel, outputPath: d.outputPath, line, pdfFields: names, expected: before, actual: after,
          description: `Source document disagrees with the return: ${d.docLabel} box ${line} shows ${after}, but the return was prepared from ${before}.` };
      },
      "ssn-mismatch": async () => {
        const options = mine().filter((d) => INFO_RETURN.test(d.formId))
          .map((d) => ({ d, names: Object.keys(d.fieldValues).filter((n) => ssns.includes(d.fieldValues[n].replace(/\D/g, "")) && /\d{3}.?\d{2}.?\d{4}/.test(d.fieldValues[n])) }))
          .filter((o) => o.names.length);
        if (!options.length) return null;
        const { d, names } = r.pick(options);
        const before = d.fieldValues[names[0]];
        const digitIdx = [...before].map((c, i) => (/\d/.test(c) ? i : -1)).filter((i) => i >= 0);
        const at = r.pick(digitIdx.slice(3));
        const newDigit = String((Number(before[at]) + 1 + Math.floor(r.next() * 8)) % 10);
        const wrong = (v: string) => { const target = v.replace(/\D/g, ""); if (target !== before.replace(/\D/g, "")) return v; const di = digitIdx.indexOf(at); let k = -1; return [...v].map((c) => (/\d/.test(c) && ++k === di ? newDigit : c)).join(""); };
        const after = wrong(before);
        await setText(d, names, wrong);
        return { formId: d.formId, document: d.docLabel, outputPath: d.outputPath, pdfFields: names, expected: before, actual: after,
          description: `Wrong SSN: ${d.docLabel} shows recipient SSN ${after}, but the return's SSN is ${before}.` };
      },
      "missing-document": async () => {
        const options = mine().filter((d) => INFO_RETURN.test(d.formId) && !edited(d)
          && Object.values(d.fieldValues).some((v) => isAmount(v) && v !== String(taxYear)));
        if (!options.length) return null;
        const e = await remove(r.pick(options));
        return { ...e, description: `Missing source document: ${e.document} is not in the packet, but its amounts are on the return.` };
      },
      "missing-schedule": async () => {
        const options = mine().filter((d) => d.formId !== "f1040" && d.formId !== "fw4" && !INFO_RETURN.test(d.formId) && !d.formId.endsWith("sk1") && !edited(d));
        if (!options.length) return null;
        const e = await remove(r.pick(options));
        return { ...e, description: `Missing schedule: ${e.document} is not in the packet, but the return relies on it.` };
      },
    };

    const wanted: ErrorType[] = "types" in spec ? spec.types : r.shuffle([...ERROR_TYPES]);
    const target = "types" in spec ? spec.types.length : spec.count;
    let applied = 0;
    for (const type of wanted) {
      if (applied >= target) break;
      const e = await attempts[type]();
      if (!e) {
        if ("types" in spec) warnings.push(`household ${h.submission}: no place for a ${type} error (the household has no matching document or line)`);
        continue;
      }
      errors.push({ id: "", type, household: h.submission, ...e });
      applied++;
    }
    if ("count" in spec && applied < target) warnings.push(`household ${h.submission}: only ${applied} of ${target} errors could be injected`);
  }
  errors.forEach((e, i) => (e.id = `E${i + 1}`));
  return { errors, warnings };
}
