/**
 * Schedule A (Form 8825) (December 2025), rental real estate other deductions, for an S corporation or
 * partnership whose Form 8825 has line 17 amounts (src/entity/common.ts, buildRentals). Its columns are
 * Form 8825's: property A's other deductions go in column A, and line 31 for each property is that
 * property's Form 8825 line 17. Only the lines used here are ever filled (4, 9, 11, 13, 14 and 20); the
 * others, and a property's column when it has nothing to report, stay blank.
 *
 * Filled from view.document.sCorp or view.document.partnership. The column headings are the property
 * letters, printed over every column that has a property, as on Form 8825.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { Form8825, ScheduleALine } from "../entity/common";
import { BLANK, FieldMap, MappedField, money } from "./types";

type Lessor = { name: string; ein: string; form8825?: Form8825 };
const lessor = (t: FakeTaxpayer): Lessor | undefined => t.document?.sCorp ?? t.document?.partnership;
const full = (path: string) => `topmostSubform[0].${path.split(".").map((p) => (/\[\d+\]$/.test(p) ? p : `${p}[0]`)).join(".")}`;
const amt = (n: number | undefined) => (!n ? BLANK : money(n));

function f8825sa(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (path: string, key: string, value: (f: Form8825, c: Lessor) => string, text = false) => {
    fields[full(path)] = { key, value: (t) => { const c = lessor(t); return c?.form8825 ? value(c.form8825, c) : BLANK; }, ...(text ? { text } : {}) };
  };
  const COL = ["A", "B", "C", "D"];
  add("Page1.f1_1", "name", (_, c) => c.name, true);
  add("Page1.f1_2", "ein", (_, c) => c.ein, true);
  COL.forEach((col, i) => add(`Page1.Table.Header_Row.Col_${i + 1}.f1_${3 + i}`, `property.${col}`, (f) => (f.properties[i] ? col : BLANK), true));
  // Lines 1 to 31, four fields each (columns A to D), starting at f1_7.
  for (let line = 1; line <= 31; line++) COL.forEach((col, i) => {
    const n = 7 + 4 * (line - 1) + i;
    add(`Page1.Table.Row${line}.f1_${n}`, `line${line}.${col}`, (f) => {
      const p = f.properties[i];
      if (!p) return BLANK;
      return line === 31 ? amt(p.other) : amt(p.scheduleA?.[String(line) as ScheduleALine]);
    });
  });
  return { formId: "f8825sa", taxYear: 2025, strict: true, fields };
}

export const F8825SA_MAPS: FieldMap[] = [f8825sa()];
