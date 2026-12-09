/**
 * Schedule M-3 (Form 1065) (Rev. December 2021), page 1 only: the boxes saying why it's filed and Part I.
 * The partnerships built here have less than $50 million of total assets, so they complete Part I and
 * keep Schedule M-1 in place of Parts II and III (src/entity/partnership.ts, ScheduleM3); the packet
 * keeps only page 1. They file no SEC Form 10-K and prepare no non-tax-basis income statement, so lines
 * 1a to 1c are No, lines 2 to 3b are skipped, and line 4a is net income per the books and records (tax
 * basis on line 4b). Lines 5a to 10 are blank, line 11 is line 4a, and line 12a is the partnership's own
 * total assets and liabilities. Schedule C (Form 1065) goes with it (src/fieldmaps/f1065sc.ts).
 *
 * Filled from view.document.partnership. Checkboxes were placed from their positions beside the printed
 * boxes and questions (Yes is the upper box of each pair; line 4b's five boxes run GAAP to Other).
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { PartnershipReturn, ScheduleM3 } from "../entity/partnership";
import { BLANK, FieldMap, MappedField, OFF, checkIf, money } from "./types";

type Filer = { c: PartnershipReturn; m3: ScheduleM3 };
const filer = (t: FakeTaxpayer): Filer | undefined => {
  const c = t.document?.partnership;
  return c?.m3 ? { c, m3: c.m3 } : undefined;
};
const full = (path: string) => `topmostSubform[0].${path.split(".").map((p) => (/\[\d+\]$/.test(p) ? p : `${p}[0]`)).join(".")}`;

function f1065sm3(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (path: string, key: string, value: (x: Filer) => string, text = false) => {
    fields[full(path)] = { key, value: (t) => { const x = filer(t); return x ? value(x) : BLANK; }, ...(text ? { text } : {}) };
  };
  add("Page1.f1_01", "name", ({ c }) => c.name, true);
  add("Page1.f1_02", "ein", ({ c }) => c.ein, true);
  add("Page1.c1_1", "A.totalAssets", ({ m3 }) => checkIf(m3.boxA));
  add("Page1.c1_2", "B.adjustedTotalAssets", () => OFF);
  add("Page1.f1_03", "B.amount", () => BLANK);
  add("Page1.c1_3", "C.totalReceipts", ({ m3 }) => checkIf(m3.boxC));
  add("Page1.f1_04", "C.amount", ({ m3 }) => (m3.boxC ? money(m3.totalReceipts) : BLANK));
  add("Page1.c1_4", "D.reportableEntityPartner", () => OFF);
  add("Page1.c1_5", "E.voluntary", () => OFF);
  // Lines 1a to 1c: No (books and records only).
  for (const [n, line] of [[6, "1a"], [7, "1b"], [8, "1c"]] as const) {
    add(`Page1.c1_${n}[0]`, `line${line}.yes`, () => OFF);
    add(`Page1.c1_${n}[1]`, `line${line}.no`, () => checkIf(true));
  }
  add("Page1.f1_17", "line4a", ({ m3 }) => money(m3.netIncome));
  (["gaap", "ifrs", "704b", "taxBasis", "other"] as const).forEach((std, i) => add(`Page1.c1_11[${i}]`, `line4b.${std}`, () => checkIf(std === "taxBasis")));
  add("Page1.f1_28", "line11", ({ m3 }) => money(m3.netIncome));
  add("Page1.Table_Line12.Line12a.f1_29", "line12a.assets", ({ m3 }) => money(m3.assets));
  add("Page1.Table_Line12.Line12a.f1_30", "line12a.liabilities", ({ m3 }) => money(m3.liabilities));
  return { formId: "f1065sm3", taxYear: 2025, strict: true, fields };
}

export const F1065SM3_MAPS: FieldMap[] = [f1065sm3()];
