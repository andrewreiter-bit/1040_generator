/**
 * Form 4562 (2025) for an S corporation or partnership that placed property in service during the year
 * (src/entity/common.ts, drawAdditions): Part II line 14 (the special allowance), Part III line 17 (older
 * property's MACRS) and Section B rows 19b, 19c and 19e, and Part IV line 22. Part I (§ 179) and Parts V
 * and VI stay blank; nothing here needs them.
 *
 * Filled from view.document.sCorp or view.document.partnership. Rows 19a–19h take a month and year only
 * for 25-year property, so column (b) is blank on the half-year rows.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { Form4562, Form4562Row } from "../entity/common";
import { BLANK, FieldMap, MappedField, money } from "./types";

type Filer = { name: string; ein: string; form4562?: Form4562 };
const filer = (t: FakeTaxpayer): Filer | undefined => t.document?.sCorp ?? t.document?.partnership;
const full = (path: string) => `topmostSubform[0].${path.split(".").map((p) => (/\[\d+\]$/.test(p) ? p : `${p}[0]`)).join(".")}`;

function f4562(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (path: string, key: string, value: (f: Form4562, c: Filer) => string, text = false) => {
    fields[full(path)] = { key, value: (t) => { const c = filer(t); return c?.form4562 ? value(c.form4562, c) : BLANK; }, ...(text ? { text } : {}) };
  };
  add("Page1.f1_1", "name", (_, c) => c.name, true);
  add("Page1.f1_2", "activity", (f) => f.activity, true);
  add("Page1.f1_3", "ein", (_, c) => c.ein, true);
  // The template's formulas (Part I's lines 4, 5, 7, 9, 12 and 13, line 21 and line 33) would print zeros.
  for (const n of [7, 8, 15, 17, 20, 21]) add(`Page1.f1_${n}`, `formula.f1_${n}`, () => BLANK);
  add("Page2.f2_1", "formula.f2_1", () => BLANK);
  for (let n = 77; n <= 82; n++) add(`Page2.Table_Ln30-33.Line33.f2_${n}`, `formula.f2_${n}`, () => BLANK);

  add("Page1.f1_22", "line14", (f) => money(f.line14));
  add("Page1.f1_25", "line17", (f) => money(f.line17));
  // Section B: [row, first field (column (b)), line].
  const rows: Array<[string, number, Form4562Row["line"]]> = [["Line19b", 32, "19b"], ["Line19c", 38, "19c"], ["Line19e", 50, "19e"]];
  for (const [row, n, line] of rows) {
    const r = (f: Form4562) => f.rows.find((x) => x.line === line);
    const cell = (i: number, col: string, v: (x: Form4562Row) => string, text = true) =>
      add(`Page1.SectionBTable.${row}.f1_${n + i}`, `line${line}.${col}`, (f) => { const x = r(f); return x ? v(x) : BLANK; }, text);
    cell(1, "c", (x) => money(x.basis), false);
    cell(2, "d", (x) => x.recovery);
    cell(3, "e", (x) => x.convention);
    cell(4, "f", (x) => x.method);
    cell(5, "g", (x) => money(x.deduction), false);
  }
  add("Page2.f2_2", "line22", (f) => money(f.line22));
  return { formId: "f4562", taxYear: 2025, strict: true, fields };
}

export const F4562_MAPS: FieldMap[] = [f4562()];
