/**
 * Schedule M-3 (Form 1065) (Rev. December 2021): the boxes saying why it's filed and Part I, and for a
 * partnership with $50 million or more of total assets Parts II and III (src/entity/partnership.ts,
 * ScheduleM3Parts). One with less completes Schedule M-1 in place of Parts II and III, and the packet keeps
 * only page 1. They file no SEC Form 10-K and prepare no non-tax-basis income statement, so lines
 * 1a to 1c are No, lines 2 to 3b are skipped, and line 4a is net income per the books and records (tax
 * basis on line 4b). Lines 5a to 10 are blank, line 11 is line 4a, and line 12a is the partnership's own
 * total assets and liabilities. Schedule C (Form 1065) goes with it (src/fieldmaps/f1065sc.ts).
 *
 * Filled from view.document.partnership. Checkboxes were placed from their positions beside the printed
 * boxes and questions (Yes is the upper box of each pair; line 4b's five boxes run GAAP to Other).
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { M3Line, PartnershipReturn, ScheduleM3 } from "../entity/partnership";
import { BLANK, FieldMap, MappedField, OFF, checkIf, money } from "./types";

type Filer = { c: PartnershipReturn; m3: ScheduleM3 };
const filer = (t: FakeTaxpayer): Filer | undefined => {
  const c = t.document?.partnership;
  return c?.m3 ? { c, m3: c.m3 } : undefined;
};
/** Shaded (read-only) cells of Parts II and III. */
const RO: Record<2 | 3, Set<string>> = {
  2: new Set(["f2_06", "f2_11", "f2_18", "f2_22", "f2_67", "f2_86", "f2_87", "f2_91", "f2_95", "f2_99", "f2_103", "f2_107", "f2_124", "f2_125"]),
  3: new Set(["f3_87", "f3_88", "f3_89", "f3_90", "f3_94"]),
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

  // ── Parts II and III: four columns per line, (a) to (d); shaded cells (the _RO fields) stay blank ──
  const parts = (page: 2 | 3) => {
    add(`Page${page}.f${page}_01`, `page${page}.name`, ({ c, m3 }) => (m3.parts ? c.name : BLANK), true);
    add(`Page${page}.f${page}_02`, `page${page}.ein`, ({ c, m3 }) => (m3.parts ? c.ein : BLANK), true);
  };
  parts(2); parts(3);
  const cols = ["a", "b", "c", "d"] as const;
  const rows = (page: 2 | 3, table: string, lines: string[], part: "part2" | "part3") => {
    let n = 3;
    for (const line of lines) {
      cols.forEach((k) => {
        const name = `f${page}_${String(n).padStart(2, "0")}`;
        n++;
        if (RO[page].has(name)) return;
        add(`Page${page}.${table}.Line${line}.${name}`, `${part}.line${line}.${k}`, ({ m3 }) => {
          const v: M3Line | undefined = (m3.parts?.[part] as Record<string, M3Line> | undefined)?.[line];
          if (!v || v[k] === undefined) return BLANK;
          // Zero differences stay blank; line 15's columns (a) and (d) print their parentheses, so the amount goes in without its sign.
          if ((k === "b" || k === "c") && !v[k]) return BLANK;
          return money(part === "part2" && line === "15" ? Math.abs(v[k]!) : v[k]!);
        });
      });
    }
  };
  rows(2, "Table_Part2", ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20",
    "21a", "21b", "21c", "21d", "21e", "21f", "21g", "22", "23", "24", "25", "26"], "part2");
  rows(3, "Table_Part3", ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20",
    "21", "22", "23a", "23b", "24", "25", "26", "27", "28", "29", "30", "31"], "part3");
  return { formId: "f1065sm3", taxYear: 2025, strict: true, fields };
}

export const F1065SM3_MAPS: FieldMap[] = [f1065sm3()];
