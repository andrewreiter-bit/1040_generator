/**
 * Form 4562 (2025) for an S corporation or partnership that placed property in service during the year
 * (src/entity/common.ts): a business's additions (drawAdditions) on Part II line 14 (the special
 * allowance), Part III line 17 (older property's MACRS) and Section B rows 19b, 19c and 19e; a rental
 * property bought during the year (buildRentalForm4562) on row 19i (residential rental) or 19j
 * (nonresidential real property); and Part IV line 22. Part I (§ 179) and Parts V and VI stay blank;
 * nothing here needs them.
 *
 * Filled from view.document.sCorp or view.document.partnership. Column (b), the month and year placed in
 * service, is shaded on the half-year rows 19a–19f and filled on the real property rows. Rows 19i and 19j
 * print their recovery period, convention and method on the form; their fields for those columns are
 * read-only slivers, left alone.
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

  // A rental property's Form 4562 has neither (it takes no special allowance and had no earlier assets).
  add("Page1.f1_22", "line14", (f) => (f.line14 ? money(f.line14) : BLANK));
  add("Page1.f1_25", "line17", (f) => (f.line17 ? money(f.line17) : BLANK));
  // Section B: [row, first field (column (b)), line].
  const rows: Array<[string, number, Form4562Row["line"]]> = [
    ["Line19b", 32, "19b"], ["Line19c", 38, "19c"], ["Line19e", 50, "19e"], ["Line19i_1", 74, "19i"], ["Line19j_1", 86, "19j"],
  ];
  for (const [row, n, line] of rows) {
    const r = (f: Form4562) => f.rows.find((x) => x.line === line);
    const cell = (i: number, col: string, v: (x: Form4562Row) => string, text = true) =>
      add(`Page1.SectionBTable.${row}.f1_${n + i}`, `line${line}.${col}`, (f) => { const x = r(f); return x ? v(x) : BLANK; }, text);
    const real = line === "19i" || line === "19j";
    if (real) cell(0, "b", (x) => x.placed ?? BLANK);
    cell(1, "c", (x) => money(x.basis), false);
    if (!real) {
      cell(2, "d", (x) => x.recovery);
      cell(3, "e", (x) => x.convention);
      cell(4, "f", (x) => x.method);
    }
    cell(5, "g", (x) => money(x.deduction), false);
  }
  add("Page2.f2_2", "line22", (f) => money(f.line22));
  return { formId: "f4562", taxYear: 2025, strict: true, fields };
}

export const F4562_MAPS: FieldMap[] = [f4562()];
