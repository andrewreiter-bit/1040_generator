/**
 * Form 8916-A (Rev. December 2026), supplemental attachment to Schedule M-3: the detail behind Schedule M-3
 * (Form 1065) Part II line 15 (cost of goods sold), Part II line 11 (interest income) and Part III line 27
 * (interest expense). Filed by a partnership that completes Parts II and III ($50 million or more of total
 * assets; src/entity/partnership.ts, ScheduleM3Parts). One with less need not file it, and doesn't here.
 *
 * On tax-basis books nothing differs, so each amount goes on the form's no-difference line, in columns (a)
 * and (d), and its total line: cost of goods sold on Part I line 7 (line 8), interest income on Part II
 * line 6, "Other interest income" (line 7), interest expense on Part III line 4, "Other interest expense"
 * (line 5). Part I's columns are expenses, so cost of goods sold is positive here (negative on Schedule
 * M-3). The partnership's name and EIN go in the common parent's boxes; the subsidiary's stay blank.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { M3Line, PartnershipReturn, ScheduleM3Parts } from "../entity/partnership";
import { BLANK, FieldMap, MappedField, money } from "./types";

type Filer = { c: PartnershipReturn; parts: ScheduleM3Parts };
const filer = (t: FakeTaxpayer): Filer | undefined => {
  const c = t.document?.partnership;
  return c?.m3?.parts ? { c, parts: c.m3.parts } : undefined;
};
const full = (path: string) => `topmostSubform[0].${path.split(".").map((p) => `${p}[0]`).join(".")}`;
const COLS = ["a", "b", "c", "d"] as const;

/** Whether a partnership's packet has Form 8916-A: Parts II and III with cost of goods sold or interest. */
export const files8916A = (c: PartnershipReturn): boolean => {
  const p = c.m3?.parts;
  return !!p && !!(p.part2["15"] || p.part2["11"] || p.part3["27"]);
};

function f8916a(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (path: string, key: string, value: (x: Filer) => string, text = false) => {
    fields[full(path)] = { key, value: (t) => { const x = filer(t); return x ? value(x) : BLANK; }, ...(text ? { text } : {}) };
  };
  add("Page1.f1_1", "name", ({ c }) => c.name, true);
  add("Page1.f1_2", "ein", ({ c }) => c.ein, true);
  add("Page1.f1_3", "subsidiary.name", () => BLANK, true);
  add("Page1.f1_4", "subsidiary.ein", () => BLANK, true);
  /** A no-difference line and its total, from a Schedule M-3 line (cost of goods sold unsigned). */
  const pair = (rows: Array<[string, string, number]>, key: string, from: (p: ScheduleM3Parts) => M3Line | undefined, unsign = false) => {
    for (const [path, row, first] of rows) COLS.forEach((k, i) => {
      add(`${path}.f${path.startsWith("Page1") ? 1 : 2}_${first + i}`, `${key}.line${row}.${k}`, ({ parts }) => {
        const v = from(parts)?.[k];
        if (v === undefined || ((k === "b" || k === "c") && !v)) return BLANK;
        return money(unsign ? Math.abs(v) : v);
      });
    });
  };
  pair([["Page1.Pg1Table.Line7", "7", 81], ["Page1.Pg1Table.Line8", "8", 85]], "part1", (p) => p.part2["15"], true);
  pair([["Page2.Table_PartII.Line6", "6", 25], ["Page2.Table_PartII.Line7", "7", 29]], "part2", (p) => p.part2["11"]);
  pair([["Page2.Table_PartIII.Line4", "4", 49], ["Page2.Table_PartIII.Line5", "5", 53]], "part3", (p) => p.part3["27"]);
  return { formId: "f8916a", taxYear: 2025, strict: true, fields };
}

export const F8916A_MAPS: FieldMap[] = [f8916a()];
