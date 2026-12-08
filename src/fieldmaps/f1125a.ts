/**
 * Form 1125-A (Rev. November 2024), cost of goods sold, for an S corporation or partnership with a product
 * business (src/entity/common.ts, buildForm1125A). Line 9a checks cost or lower of cost or market; 9b and
 * 9c (writedowns, LIFO) stay unchecked; 9e is No (every such entity is a small business taxpayer, outside
 * § 263A) and 9f is No (no change in valuing inventory).
 *
 * Filled from view.document.sCorp or view.document.partnership. Checkboxes were placed from their
 * positions beside the printed lines (Yes is the left box of each pair).
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { Form1125A } from "../entity/common";
import { BLANK, FieldMap, MappedField, OFF, checkIf, money } from "./types";

type Filer = { name: string; ein: string; form1125A?: Form1125A };
const filer = (t: FakeTaxpayer): Filer | undefined => t.document?.sCorp ?? t.document?.partnership;
const full = (path: string) => `topmostSubform[0].${path.split(".").map((p) => (/\[\d+\]$/.test(p) ? p : `${p}[0]`)).join(".")}`;
const amt = (n: number) => (!n ? BLANK : money(n));

function f1125a(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (path: string, key: string, value: (f: Form1125A, c: Filer) => string, text = false) => {
    fields[full(path)] = { key, value: (t) => { const c = filer(t); return c?.form1125A ? value(c.form1125A, c) : BLANK; }, ...(text ? { text } : {}) };
  };
  add("Page1.f1_1", "name", (_, c) => c.name, true);
  add("Page1.f1_2", "ein", (_, c) => c.ein, true);
  const lines: Array<[number, number, keyof Form1125A]> = [[3, 1, "line1"], [5, 2, "line2"], [7, 3, "line3"], [9, 4, "line4"], [11, 5, "line5"], [13, 6, "line6"], [15, 7, "line7"], [17, 8, "line8"]];
  for (const [n, , key] of lines) add(`Page1.f1_${n}`, key, (f) => (key === "line6" || key === "line8" ? money(f[key] as number) : amt(f[key] as number)));
  add("Page1.c1_1", "line9a.cost", (f) => checkIf(f.method === "cost"));
  add("Page1.c1_2", "line9a.lcm", (f) => checkIf(f.method === "lcm"));
  for (const n of [3, 4, 5, 6, 7, 8]) add(`Page1.c1_${n}`, `line9.c1_${n}`, () => OFF);
  for (const n of [19, 20, 22]) add(`Page1.f1_${n}`, `line9.f1_${n}`, () => BLANK);
  add("Page1.c1_9[0]", "line9e.yes", () => OFF);
  add("Page1.c1_9[1]", "line9e.no", () => checkIf(true));
  add("Page1.c1_10[0]", "line9f.yes", () => OFF);
  add("Page1.c1_10[1]", "line9f.no", () => checkIf(true));
  return { formId: "f1125a", taxYear: 2025, strict: true, fields };
}

export const F1125A_MAPS: FieldMap[] = [f1125a()];
