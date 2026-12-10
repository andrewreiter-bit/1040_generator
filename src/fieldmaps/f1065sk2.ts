/**
 * Schedule K-2 (Form 1065) and Schedule K-3 (Form 1065), 2025, from src/entity/k2.ts (see there for what's
 * filled and why). K-2 is filled from view.document.partnership; each K-3 also from view.document.partnerIndex.
 *
 * Only the parts that apply are attached (item C on K-2, item E on K-3): Part I (box 4, foreign tax
 * translation), Part II and Part III. The packets keep K-2's pages 1 to 8 and K-3's pages 1 to 9.
 * Amounts: Part II Section 1's country rows (A to C) give the country code in the description column, then
 * columns (a), (c), (f) and (g); Section 2 and Part III Section 2 rows give (a), (c), (f) and (g); Part III
 * Section 4 rows give the country and type of tax, then the passive category's Foreign cell and the total.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { PartnershipReturn } from "../entity/partnership";
import type { Cells, Col, CountryRow, K2Data } from "../entity/k2";
import { BLANK, FieldMap, MappedField, OFF, checkIf, money } from "./types";

/** Each row's container and its first field, from the 2025 templates (fields run on from it in order). */
const ROWS: Record<"f1065sk2" | "f1065sk3", Record<string, string>> = {
  f1065sk2: {"inc:1A": "Page1[0].Table_Section1[0].Row1A[0]|f1_6", "inc:1B": "Page1[0].Table_Section1[0].Row1B[0]|f1_14", "inc:1C": "Page1[0].Table_Section1[0].Row1C[0]|f1_22", "inc:2A": "Page1[0].Table_Section1[0].Row2A[0]|f1_30", "inc:2B": "Page1[0].Table_Section1[0].Row2B[0]|f1_38", "inc:2C": "Page1[0].Table_Section1[0].Row2C[0]|f1_46", "inc:3A": "Page1[0].Table_Section1[0].Row3A[0]|f1_54", "inc:3B": "Page1[0].Table_Section1[0].Row3B[0]|f1_62", "inc:3C": "Page1[0].Table_Section1[0].Row3C[0]|f1_70", "inc:5": "Page2[0].Table_Section1[0].Row5[0]|f2_4", "inc:6A": "Page2[0].Table_Section1[0].Row6A[0]|f2_11", "inc:6B": "Page2[0].Table_Section1[0].Row6B[0]|f2_19", "inc:6C": "Page2[0].Table_Section1[0].Row6C[0]|f2_27", "inc:7A": "Page2[0].Table_Section1[0].Row7A[0]|f2_35", "inc:7B": "Page2[0].Table_Section1[0].Row7B[0]|f2_43", "inc:7C": "Page2[0].Table_Section1[0].Row7C[0]|f2_51", "inc:8A": "Page2[0].Table_Section1[0].Row8A[0]|f2_59", "inc:8B": "Page2[0].Table_Section1[0].Row8B[0]|f2_67", "inc:8C": "Page2[0].Table_Section1[0].Row8C[0]|f2_75", "inc:11A": "Page2[0].Table_Section1[0].Row11A[0]|f2_114", "inc:11B": "Page2[0].Table_Section1[0].Row11B[0]|f2_122", "inc:11C": "Page2[0].Table_Section1[0].Row11C[0]|f2_130", "inc:12A": "Page2[0].Table_Section1[0].Row12A[0]|f2_138", "inc:12B": "Page2[0].Table_Section1[0].Row12B[0]|f2_146", "inc:12C": "Page2[0].Table_Section1[0].Row12C[0]|f2_154", "inc:15A": "Page3[0].Table_Section1[0].Row15A[0]|f3_4", "inc:15B": "Page3[0].Table_Section1[0].Row15B[0]|f3_12", "inc:15C": "Page3[0].Table_Section1[0].Row15C[0]|f3_20", "inc:24": "Page3[0].Table_Section1[0].Row24[0]|f3_169", "inc:24A": "Page3[0].Table_Section1[0].Row24A[0]|f3_176", "inc:24B": "Page3[0].Table_Section1[0].Row24B[0]|f3_184", "inc:24C": "Page3[0].Table_Section1[0].Row24C[0]|f3_192", "ded:25": "Page4[0].Table_Section2[0].Row25[0]|f4_4", "ded:26": "Page4[0].Table_Section2[0].Row26[0]|f4_11", "ded:27": "Page4[0].Table_Section2[0].Row27[0]|f4_18", "ded:28": "Page4[0].Table_Section2[0].Row28[0]|f4_25", "ded:30": "Page4[0].Table_Section2[0].Row30[0]|f4_39", "ded:33": "Page4[0].Table_Section2[0].Row33[0]|f4_78", "ded:34": "Page4[0].Table_Section2[0].Row34[0]|f4_85", "ded:37": "Page4[0].Table_Section2[0].Row37[0]|f4_106", "ded:38": "Page4[0].Table_Section2[0].Row38[0]|f4_113", "ded:41": "Page4[0].Table_Section2[0].Row41[0]|f4_134", "ded:42": "Page4[0].Table_Section2[0].Row42[0]|f4_141", "ded:43": "Page4[0].Table_Section2[0].Row43[0]|f4_148", "ded:54": "Page5[0].Table_Section2-Deductions[0].Row54[0]|f5_60", "ded:55": "Page5[0].Table_Section2-Deductions[0].Row55[0]|f5_67", "ast:1": "Page6[0].Table_Section2[0].Row1[0]|f6_5", "ast:6a": "Page6[0].Table_Section2[0].Row6a[0]|f6_40", "ast:6b": "Page6[0].Table_Section2[0].Row6b[0]|f6_47", "ast:6c": "Page6[0].Table_Section2[0].Row6c[0]|f6_54", "ast:6d": "Page6[0].Table_Section2[0].Row6d[0]|f6_61", "taxL:1A": "Page7[0].Tabe_Section4[0].Row1A[0]|f7_3", "taxL:1B": "Page7[0].Tabe_Section4[0].Row1B[0]|f7_10", "taxL:1C": "Page7[0].Tabe_Section4[0].Row1C[0]|f7_17", "taxL:1D": "Page7[0].Tabe_Section4[0].Row1D[0]|f7_24", "taxL:1E": "Page7[0].Tabe_Section4[0].Row1E[0]|f7_31", "taxL:1F": "Page7[0].Tabe_Section4[0].Row1F[0]|f7_38", "taxR:1A": "Page8[0].Table_Section4_ColsD-G[0].Row1A[0]|f8_4", "taxR:1B": "Page8[0].Table_Section4_ColsD-G[0].Row1B[0]|f8_12", "taxR:1C": "Page8[0].Table_Section4_ColsD-G[0].Row1C[0]|f8_20", "taxR:1D": "Page8[0].Table_Section4_ColsD-G[0].Row1D[0]|f8_28", "taxR:1E": "Page8[0].Table_Section4_ColsD-G[0].Row1E[0]|f8_36", "taxR:1F": "Page8[0].Table_Section4_ColsD-G[0].Row1F[0]|f8_44"},
  f1065sk3: {"inc:1A": "Page2[0].Table_Section1[0].Row1A[0]|f2_06", "inc:1B": "Page2[0].Table_Section1[0].Row1B[0]|f2_14", "inc:1C": "Page2[0].Table_Section1[0].Row1C[0]|f2_22", "inc:2A": "Page2[0].Table_Section1[0].Row2A[0]|f2_30", "inc:2B": "Page2[0].Table_Section1[0].Row2B[0]|f2_38", "inc:2C": "Page2[0].Table_Section1[0].Row2C[0]|f2_46", "inc:3A": "Page2[0].Table_Section1[0].Row3A[0]|f2_54", "inc:3B": "Page2[0].Table_Section1[0].Row3B[0]|f2_62", "inc:3C": "Page2[0].Table_Section1[0].Row3C[0]|f2_70", "inc:5": "Page2[0].Table_Section1[0].Row5[0]|f2_102", "inc:6A": "Page2[0].Table_Section1[0].Row6A[0]|f2_109", "inc:6B": "Page2[0].Table_Section1[0].Row6B[0]|f2_117", "inc:6C": "Page2[0].Table_Section1[0].Row6C[0]|f2_125", "inc:7A": "Page2[0].Table_Section1[0].Row7A[0]|f2_133", "inc:7B": "Page2[0].Table_Section1[0].Row7B[0]|f2_141", "inc:7C": "Page2[0].Table_Section1[0].Row7C[0]|f2_149", "inc:8A": "Page3[0].Table_Section1[0].Row8A[0]|f3_05", "inc:8B": "Page3[0].Table_Section1[0].Row8B[0]|f3_13", "inc:8C": "Page3[0].Table_Section1[0].Row8C[0]|f3_21", "inc:11A": "Page3[0].Table_Section1[0].Row11A[0]|f3_60", "inc:11B": "Page3[0].Table_Section1[0].Row11B[0]|f3_68", "inc:11C": "Page3[0].Table_Section1[0].Row11C[0]|f3_76", "inc:12A": "Page3[0].Table_Section1[0].Row12A[0]|f3_84", "inc:12B": "Page3[0].Table_Section1[0].Row12B[0]|f3_92", "inc:12C": "Page3[0].Table_Section1[0].Row12C[0]|f3_100", "inc:15A": "Page3[0].Table_Section1[0].Row15A[0]|f3_156", "inc:15B": "Page3[0].Table_Section1[0].Row15B[0]|f3_164", "inc:15C": "Page3[0].Table_Section1[0].Row15C[0]|f3_172", "inc:24": "Page4[0].Table_Section1[0].Row24[0]|f4_146", "inc:24A": "Page4[0].Table_Section1[0].Row24A[0]|f4_153", "inc:24B": "Page4[0].Table_Section1[0].Row24B[0]|f4_161", "inc:24C": "Page4[0].Table_Section1[0].Row24C[0]|f4_169", "ded:25": "Page5[0].Table_Section2[0].Row25[0]|f5_06", "ded:26": "Page5[0].Table_Section2[0].Row26[0]|f5_13", "ded:27": "Page5[0].Table_Section2[0].Row27[0]|f5_20", "ded:28": "Page5[0].Table_Section2[0].Row28[0]|f5_27", "ded:30": "Page5[0].Table_Section2[0].Row30[0]|f5_41", "ded:33": "Page5[0].Table_Section2[0].Row33[0]|f5_79", "ded:34": "Page5[0].Table_Section2[0].Row34[0]|f5_86", "ded:37": "Page5[0].Table_Section2[0].Row37[0]|f5_107", "ded:38": "Page5[0].Table_Section2[0].Row38[0]|f5_114", "ded:41": "Page5[0].Table_Section2[0].Row41[0]|f5_135", "ded:42": "Page5[0].Table_Section2[0].Row42[0]|f5_142", "ded:43": "Page5[0].Table_Section2[0].Row43[0]|f5_149", "ded:54": "Page6[0].Table_Section2-Deductions[0].Row54[0]|f6_62", "ded:55": "Page6[0].Table_Section2-Deductions[0].Row55[0]|f6_69", "ast:1": "Page7[0].Table_Section2[0].Row1[0]|f7_07", "ast:6a": "Page7[0].Table_Section2[0].Row6a[0]|f7_42", "ast:6b": "Page7[0].Table_Section2[0].Row6b[0]|f7_49", "ast:6c": "Page7[0].Table_Section2[0].Row6c[0]|f7_56", "ast:6d": "Page7[0].Table_Section2[0].Row6d[0]|f7_63", "taxL:1A": "Page8[0].Tabe_Section3[0].Row1A[0]|f8_05", "taxL:1B": "Page8[0].Tabe_Section3[0].Row1B[0]|f8_12", "taxL:1C": "Page8[0].Tabe_Section3[0].Row1C[0]|f8_19", "taxL:1D": "Page8[0].Tabe_Section3[0].Row1D[0]|f8_26", "taxL:1E": "Page8[0].Tabe_Section3[0].Row1E[0]|f8_33", "taxL:1F": "Page8[0].Tabe_Section3[0].Row1F[0]|f8_40", "taxR:1A": "Page9[0].Table_Section3_ColsD-F[0].Row1A[0]|f9_07", "taxR:1B": "Page9[0].Table_Section3_ColsD-F[0].Row1B[0]|f9_15", "taxR:1C": "Page9[0].Table_Section3_ColsD-F[0].Row1C[0]|f9_23", "taxR:1D": "Page9[0].Table_Section3_ColsD-F[0].Row1D[0]|f9_31", "taxR:1E": "Page9[0].Table_Section3_ColsD-F[0].Row1E[0]|f9_39", "taxR:1F": "Page9[0].Table_Section3_ColsD-F[0].Row1F[0]|f9_47"},
};

type Ctx = { c: PartnershipReturn; d: K2Data; partner?: number };
const ctxOf = (t: FakeTaxpayer, k3: boolean): Ctx | undefined => {
  const c = t.document?.partnership;
  const f = c?.foreign;
  if (!c || !f || !("k2" in f)) return undefined;
  if (!k3) return { c, d: f.k2 };
  const i = t.document?.partnerIndex;
  return i === undefined ? undefined : { c, d: f.k3[i], partner: i };
};
const amt = (v: number | undefined) => (v ? money(v) : BLANK);
/** The partner's name as their K-1 prints it (the household's primary taxpayer with a middle initial). */
const partnerName = (t: FakeTaxpayer, c: PartnershipReturn, i: number) => {
  const x = c.partners[i], s = t.document?.source ?? t;
  return x.household === "primary" && s.middleInitial ? `${x.firstName} ${s.middleInitial} ${x.lastName}` : `${x.firstName} ${x.lastName}`;
};
const ROW_LETTERS = ["A", "B", "C"];
/** Every amount column, (a) to (g): the ones never used are mapped blank too, so no template formula fills them. */
const COLS = ["a", "b", "c", "d", "e", "f", "g"];

function schedule(formId: "f1065sk2" | "f1065sk3"): FieldMap {
  const k3 = formId === "f1065sk3";
  const fields: Record<string, MappedField> = {};
  const add = (name: string, key: string, value: (x: Ctx, t: FakeTaxpayer) => string, text = false) => {
    fields[`topmostSubform[0].${name}`] = { key, value: (t) => { const x = ctxOf(t, k3); return x ? value(x, t) : BLANK; }, ...(text ? { text } : {}) };
  };
  /** The n-th field (0-based) of a row: its first field's number plus n, keeping the template's zero padding. */
  const cell = (row: string, n: number) => {
    const [container, first] = ROWS[formId][row].split("|");
    const m = first.match(/^(f\d+_)(\d+)$/)!;
    return `${container}.${m[1]}${String(Number(m[2]) + n).padStart(m[2].startsWith("0") ? m[2].length : 0, "0")}[0]`;
  };
  // Header: the partnership's name and EIN on every page (and the partner's on K-3's).
  const pages = k3 ? 9 : 8;
  for (let p = 2; p <= pages; p++) {
    const f = (n: number) => `Page${p}[0].f${p}_${k3 ? `0${n}` : n}[0]`;
    add(f(1), `page${p}.name`, ({ c }) => c.name, true);
    add(f(2), `page${p}.ein`, ({ c }) => c.ein, true);
    if (k3) {
      add(f(3), `page${p}.partner`, ({ c, partner }, t) => partnerName(t, c, partner!), true);
      add(f(4), `page${p}.partnerSsn`, ({ c, partner }) => c.partners[partner!].ssn, true);
    }
  }
  const applies = [true, true, true, false, false, false, false, false, false, false, false, false, ...(k3 ? [false] : [])];
  if (!k3) {
    add("Page1[0].f1_1[0]", "name", ({ c }) => c.name, true);
    add("Page1[0].f1_2[0]", "ein", ({ c }) => c.ein, true);
    add("Page1[0].LineA_ReadOrder[0].c1_1[0]", "A.yes", () => OFF);
    add("Page1[0].LineA_ReadOrder[0].c1_1[1]", "A.no", () => checkIf(true));
    add("Page1[0].c1_2[0]", "B.yes", () => OFF);
    add("Page1[0].c1_2[1]", "B.no", () => checkIf(true));
    applies.forEach((yes, i) => {
      const box = `Page1[0].Table_LineC_${i < 6 ? "1-6" : "7-12"}[0].Line${i + 1}[0].c1_${i + 3}`;
      add(`${box}[0]`, `C${i + 1}.yes`, () => checkIf(yes));
      add(`${box}[1]`, `C${i + 1}.no`, () => checkIf(!yes));
    });
    add("Page1[0].Checkboxes1-4_ReadOrder[0].c1_20[0]", "partI.box4", () => checkIf(true));
  } else {
    add("Page1[0].InfoPartnership_ReadOrder[0].f1_06[0]", "A.ein", ({ c }) => c.ein, true);
    add("Page1[0].InfoPartnership_ReadOrder[0].f1_07[0]", "B.partnership", ({ c }) => `${c.name}, ${c.street}, ${c.city}, ${c.state} ${c.zip}`, true);
    add("Page1[0].f1_08[0]", "C.ssn", ({ c, partner }) => c.partners[partner!].ssn, true);
    add("Page1[0].f1_09[0]", "D.partner", ({ c, partner }, t) => {
      const x = c.partners[partner!];
      return `${partnerName(t, c, partner!)}, ${x.street}, ${x.city}, ${x.state} ${x.zip}`;
    }, true);
    applies.forEach((yes, i) => {
      const box = `Page1[0].Table_LineE[0].Line${i + 1}[0].c1_${i + 1}`;
      add(`${box}[0]`, `E${i + 1}.yes`, () => checkIf(yes));
      add(`${box}[1]`, `E${i + 1}.no`, () => checkIf(!yes));
    });
    add("Page2[0].Checkboxes1-3_ReadOrder[0].c2_4[0]", "partI.box4", () => checkIf(true));
  }

  // Part II Section 1: rows A to C of each line, then line 5 and line 24's total row.
  const lettered = (line: string, rows: (d: K2Data) => CountryRow[] | undefined) => {
    ROW_LETTERS.forEach((L, j) => {
      const row = (d: K2Data) => rows(d)?.[j];
      const key = `partII.line${line}.${L}`;
      add(cell(`inc:${line}${L}`, 0), `${key}.country`, ({ d }) => row(d)?.country ?? BLANK, true);
      COLS.forEach((col, n) => add(cell(`inc:${line}${L}`, n + 1), `${key}.${col}`, ({ d }) => amt(row(d)?.cells[col as Col])));
    });
  };
  const plain = (row: string, key: string, cells: (d: K2Data) => Cells | undefined) => {
    COLS.forEach((col, n) => add(cell(row, n), `${key}.${col}`, ({ d }) => amt(cells(d)?.[col as Col])));
  };
  for (const line of ["1", "2", "3", "6", "7", "8", "11", "12", "15"] as const) lettered(line, (d) => d.income[line]);
  plain("inc:5", "partII.line5", (d) => d.line5);
  plain("inc:24", "partII.line24", (d) => d.line24);
  lettered("24", (d) => d.line24Rows);
  // Part II Section 2.
  for (const line of ["25", "26", "27", "28", "30", "33", "34", "37", "38", "41", "42", "43"] as const) plain(`ded:${line}`, `partII.line${line}`, (d) => d.deductions[line]);
  plain("ded:54", "partII.line54", (d) => d.line54);
  plain("ded:55", "partII.line55", (d) => d.line55);
  // Part III Section 2.
  for (const line of ["1", "6a", "6b", "6c", "6d"] as const) plain(`ast:${line}`, `partIII.s2.line${line}`, (d) => d.assets?.[line]);
  // Part III Section 4, line 1: paid or accrued, then a row per country and type of tax.
  const box = k3 ? "Page8[0].Tabe_Section3[0].Row1[0].DirectCheckboxes[0].c8_1" : "Page7[0].Tabe_Section4[0].Row1[0].DirectCheckboxes[0].c7_1";
  add(`${box}[0]`, "partIII.s4.paid", ({ d }) => checkIf(!d.accrued));
  add(`${box}[1]`, "partIII.s4.accrued", ({ d }) => checkIf(d.accrued));
  ["A", "B", "C", "D", "E", "F"].forEach((L, j) => {
    const key = `partIII.s4.line1.${L}`;
    add(cell(`taxL:1${L}`, 0), `${key}.country`, ({ d }) => d.taxes[j]?.country ?? BLANK, true);
    add(cell(`taxL:1${L}`, 1), `${key}.type`, ({ d }) => d.taxes[j]?.type ?? BLANK, true);
    add(cell(`taxR:1${L}`, 1), `${key}.d.foreign`, ({ d }) => amt(d.taxes[j]?.amount));
    add(cell(`taxR:1${L}`, 7), `${key}.g`, ({ d }) => amt(d.taxes[j]?.amount));
  });
  return { formId, taxYear: 2025, strict: true, fields };
}

export const K2_MAPS: FieldMap[] = [schedule("f1065sk2"), schedule("f1065sk3")];
