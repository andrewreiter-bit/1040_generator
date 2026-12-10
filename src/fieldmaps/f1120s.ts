/**
 * Form 1120-S, 2025 PDF: page 1, Schedule B (pages 2–3), Schedule K, Schedules L, M-1 and M-2; Form
 * 1125-E; and Form 8825 (Rev. December 2025) for a rental corporation or partnership.
 *
 * Filled from view.document.sCorp (src/entity/s-corp.ts). Text fields were placed from the form's XFA
 * labels; checkboxes, which have none, from their positions beside the printed questions (Yes is the
 * left box of each pair). A small corporation (Schedule B question 11 Yes) leaves Schedules L and M-1
 * blank, as the form allows; Schedule M-2 is filled for every corporation.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { BalanceSheet, SCorpReturn } from "../entity/s-corp";
import { otherInformation, propertyLabel, type Form8825 } from "../entity/common";
import { BLANK, FieldMap, MappedField, OFF, checkIf, money } from "./types";

const corp = (t: FakeTaxpayer): SCorpReturn | undefined => t.document?.sCorp;
const amt = (n: number | undefined) => (!n ? BLANK : money(n));
/** "Page1.ABC.f1_11" → "topmostSubform[0].Page1[0].ABC[0].f1_11[0]"; "c1_2[1]" keeps its index. */
const full = (path: string) => `topmostSubform[0].${path.split(".").map((p) => (/\[\d+\]$/.test(p) ? p : `${p}[0]`)).join(".")}`;

function f1120s(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (path: string, key: string, value: (c: SCorpReturn) => string, text = false) => {
    fields[full(path)] = { key, value: (t) => { const c = corp(t); return c ? value(c) : BLANK; }, ...(text ? { text } : {}) };
  };
  const yesNo = (path: string, key: string, yes: (c: SCorpReturn) => boolean) => {
    add(`${path}[0]`, `${key}.yes`, (c) => checkIf(yes(c)));
    add(`${path}[1]`, `${key}.no`, (c) => checkIf(!yes(c)));
  };

  // ── Header (a calendar-year return leaves the fiscal-year boxes blank) ──
  for (const n of [1, 2, 3, 6, 9]) add(`Page1.Date_Name_ReadOrder.f1_${n}`, `header.f1_${n}`, () => BLANK, true);
  add("Page1.Date_Name_ReadOrder.f1_4", "name", (c) => c.name, true);
  add("Page1.Date_Name_ReadOrder.f1_5", "street", (c) => c.street, true);
  add("Page1.Date_Name_ReadOrder.f1_7", "city", (c) => c.city, true);
  add("Page1.Date_Name_ReadOrder.f1_8", "state", (c) => c.state, true);
  add("Page1.Date_Name_ReadOrder.f1_10", "zip", (c) => c.zip, true);
  add("Page1.ABC.f1_11", "A.electionDate", (c) => c.electionDate, true);
  add("Page1.ABC.f1_12", "B.activityCode", (c) => c.activityCode, true);
  add("Page1.ABC.c1_1", "C.scheduleM3", () => OFF);
  add("Page1.f1_13", "D.ein", (c) => c.ein, true);
  add("Page1.f1_14", "E.incorporated", (c) => c.incorporated, true);
  add("Page1.f1_15", "F.totalAssets", (c) => money(c.totalAssets));
  yesNo("Page1.c1_2", "G.electingThisYear", () => false);
  for (const [n, what] of [[3, "final"], [4, "nameChange"], [5, "addressChange"], [6, "amended"], [7, "electionTermination"]] as const) {
    add(`Page1.c1_${n}`, `H.${what}`, () => OFF);
  }
  add("Page1.f1_16", "I.shareholders", (c) => String(c.shareholders.length), true);
  add("Page1.c1_8[0]", "J.aggregated465", () => OFF);
  add("Page1.c1_8[1]", "J.grouped469", () => OFF);

  // ── Income and deductions ──
  const line = (n: number, key: string, v: (c: SCorpReturn) => number) => add(`Page1.f1_${n}`, key, (c) => amt(v(c)));
  line(17, "line1a", (c) => c.page1.grossReceipts);
  line(18, "line1b", (c) => c.page1.returns);
  line(19, "line1c", (c) => c.page1.balance);
  line(20, "line2", (c) => c.form1125A?.line8 ?? 0);
  line(21, "line3", (c) => c.page1.totalIncome);
  line(24, "line6", (c) => c.page1.totalIncome);
  line(25, "line7", (c) => c.page1.officers);
  line(26, "line8", (c) => c.page1.salaries);
  line(27, "line9", (c) => c.page1.repairs);
  line(28, "line10", (c) => c.page1.badDebts);
  line(29, "line11", (c) => c.page1.rents);
  line(30, "line12", (c) => c.page1.taxes);
  line(31, "line13", (c) => c.page1.interest);
  line(32, "line14", (c) => c.page1.depreciation);
  line(34, "line16", (c) => c.page1.advertising);
  line(35, "line17", (c) => c.page1.pension);
  line(36, "line18", (c) => c.page1.benefits);
  line(39, "line21", (c) => c.page1.totalDeductions);
  add("Page1.f1_40", "line22", (c) => money(c.page1.ordinary));
  for (const n of [22, 23, 33, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53]) add(`Page1.f1_${n}`, `page1.f1_${n}`, () => BLANK);
  add("Page1.c1_9", "line25.form2220", () => OFF);
  // Sign here: may the IRS discuss this return with the preparer (no preparer: left blank); the signer's title.
  add("Page1.c1_11[0]", "discuss.yes", () => OFF);
  add("Page1.c1_11[1]", "discuss.no", () => OFF);
  add("Page1.f1_56", "signer.title", () => "President", true);

  // ── Schedule B ──
  add("Page2.c2_1[0]", "B1.cash", (c) => checkIf(c.accounting === "cash"));
  add("Page2.c2_1[1]", "B1.accrual", (c) => checkIf(c.accounting === "accrual"));
  add("Page2.c2_1[2]", "B1.other", () => OFF);
  add("Page2.f2_2", "B2a.activity", (c) => c.activity, true);
  add("Page2.f2_3", "B2b.product", (c) => c.product, true);
  yesNo("Page2.c2_2", "B3.nomineeShareholder", () => false);
  yesNo("Page2.c2_3", "B4a.ownsCorporation", () => false);
  yesNo("Page2.c2_4", "B4b.ownsPartnership", () => false);
  yesNo("Page2.c2_5", "B5a.restrictedStock", () => false);
  yesNo("Page2.c2_6", "B5b.options", () => false);
  add("Page2.f2_46", "B5b.sharesOutstanding", () => BLANK, true);
  yesNo("Page2.c2_7", "B6.reportableTransaction", () => false);
  add("Page2.c2_8", "B7.oid", () => OFF);
  yesNo("Page2.c2_9", "B9.163jElection", () => false);
  yesNo("Page2.c2_10", "B10.163jRequired", () => false);
  yesNo("Page2.c2_11", "B11.smallCorporation", (c) => c.smallCorporation);
  yesNo("Page3.c3_1", "B12.debtModified", () => false);
  yesNo("Page3.c3_2", "B13.qsubTerminated", () => false);
  yesNo("Page3.c3_3", "B14a.payments1099", (c) => c.files1099s);
  add("Page3.c3_4[0]", "B14b.filed1099s.yes", (c) => checkIf(c.files1099s));
  add("Page3.c3_4[1]", "B14b.filed1099s.no", () => OFF);
  yesNo("Page3.c3_5", "B15.qof", () => false);
  yesNo("Page3.c3_6", "B16.digitalAssets", () => false);

  // ── Schedule K ──
  const k = (n: number, key: string, v: (c: SCorpReturn) => number, page = 3) => add(`Page${page}.f${page}_${n}`, key, (c) => amt(v(c)));
  k(3, "K1", (c) => c.k.line1);
  k(4, "K2", (c) => c.k.line2);
  k(8, "K4", (c) => c.k.line4);
  k(9, "K5a", (c) => c.k.line5a);
  k(10, "K5b", (c) => c.k.line5b);
  k(12, "K7", (c) => c.k.line7);
  k(13, "K8a", (c) => c.k.line8a);
  // A rental building sold (Form 4797): 8c within line 9's net § 1231 gain.
  k(15, "K8c", (c) => c.k.line8c ?? 0);
  k(16, "K9", (c) => c.k.line9 ?? 0);
  k(20, "K12a", (c) => c.k.line12a);
  k(22, "K12c", (c) => c.k.line12c);
  k(46, "K16d", (c) => c.k.line16d);
  // 17a (investment income) stays blank: no K-1 reports box 17 code A, and the household's can't change.
  add("Page4.f4_1", "K17a", () => BLANK);
  // Line 18: the reconciliation.
  add("Page4.f4_4", "K18", (c) => money(c.k.line18));
  // The template's formula for line 3c would print a figure from fields this map leaves blank.
  add("Page3.f3_7", "formula.f3_7", () => BLANK);

  // ── Schedule L: rows print in columns (b) and (d), except the gross amounts of the "less" pairs, in (a) and (c) ──
  const showL = (c: SCorpReturn) => !c.smallCorporation;
  const rows: Array<[string, number, string, ((x: BalanceSheet) => number) | null, ((x: BalanceSheet) => number) | null]> = [];
  // [table.row, first field number, line, gross (a)/(c), net (b)/(d)]
  const A = "Table_Assets", Lb = "Table_Liabilities";
  rows.push([`${A}.Line1`, 5, "1", null, (x) => x.cash]);
  rows.push([`${A}.Line2a`, 9, "2a", (x) => x.receivables, null]);
  rows.push([`${A}.Line2b`, 13, "2b", (x) => x.allowance, (x) => x.receivables - x.allowance]);
  rows.push([`${A}.Line3`, 17, "3", null, (x) => x.inventory ?? 0]);
  for (const [row, n, l] of [["Line4", 21, "4"], ["Line5", 25, "5"], ["Line6", 29, "6"], ["Line7", 33, "7"], ["Line8", 37, "8"], ["Line9", 41, "9"]] as const) rows.push([`${A}.${row}`, n, l, null, null]);
  rows.push([`${A}.Line10a`, 45, "10a", (x) => x.depreciable, null]);
  rows.push([`${A}.Line10b`, 49, "10b", (x) => x.accumulatedDepreciation, (x) => x.depreciable - x.accumulatedDepreciation]);
  for (const [row, n, l] of [["Line11a", 53, "11a"], ["Line11b", 57, "11b"]] as const) rows.push([`${A}.${row}`, n, l, null, null]);
  rows.push([`${A}.Line12`, 61, "12", null, (x) => x.land]);
  for (const [row, n, l] of [["Line13a", 65, "13a"], ["Line13b", 69, "13b"], ["Line14", 73, "14"]] as const) rows.push([`${A}.${row}`, n, l, null, null]);
  rows.push([`${A}.Line15`, 77, "15", null, (x) => x.totalAssets]);
  rows.push([`${Lb}.Line16`, 81, "16", null, (x) => x.payables]);
  rows.push([`${Lb}.Line17`, 85, "17", null, (x) => x.notesCurrent]);
  rows.push([`${Lb}.Line18`, 89, "18", null, null]);
  rows.push([`${Lb}.Line19`, 93, "19", null, (x) => x.shareholderLoans]);
  rows.push([`${Lb}.Line20`, 97, "20", null, (x) => x.notesLongTerm]);
  rows.push([`${Lb}.Line21`, 101, "21", null, null]);
  rows.push([`${Lb}.Line22`, 105, "22", null, (x) => x.capitalStock]);
  rows.push([`${Lb}.Line23`, 109, "23", null, (x) => x.paidInCapital]);
  rows.push([`${Lb}.Line24`, 113, "24", null, (x) => x.retainedEarnings]);
  rows.push([`${Lb}.Line25`, 117, "25", null, null]);
  rows.push([`${Lb}.Line26`, 121, "26", null, null]);
  rows.push([`${Lb}.Line27`, 125, "27", null, (x) => x.totalLiabilitiesEquity]);
  for (const [row, n, l, gross, net] of rows) {
    const cell = (i: number, col: string, v: ((x: BalanceSheet) => number) | null, end: boolean) =>
      add(`Page4.${row}.f4_${n + i}`, `L${l}.${col}`, (c) => (v && showL(c) ? amt(v(end ? c.books.end : c.books.begin)) : BLANK));
    cell(0, "a", gross, false); cell(1, "b", net, false); cell(2, "c", gross, true); cell(3, "d", net, true);
  }

  // ── Schedule M-1: book and tax depreciation are the only difference ──
  const m1 = (n: number, key: string, v: (c: SCorpReturn) => number, side = "Left") =>
    add(`Page5.SchM-1_${side}.f5_${n}`, key, (c) => (showL(c) ? amt(v(c)) : BLANK));
  m1(1, "M1.line1", (c) => c.books.m1.line1);
  for (const n of [2, 3, 4, 6, 7, 8]) add(`Page5.SchM-1_Left.f5_${n}`, `M1.f5_${n}`, () => BLANK);
  m1(5, "M1.line3a.depreciation", (c) => c.books.m1.line3a);
  m1(9, "M1.line3", (c) => c.books.m1.line3a);
  add("Page5.SchM-1_Left.f5_10", "M1.line4", (c) => (showL(c) ? money(c.books.m1.line4) : BLANK));
  for (const n of [11, 12, 13, 15]) add(`Page5.SchM-1_Right.f5_${n}`, `M1.f5_${n}`, () => BLANK);
  m1(14, "M1.line6a.depreciation", (c) => c.books.m1.line6a, "Right");
  m1(16, "M1.line6", (c) => c.books.m1.line6a, "Right");
  m1(17, "M1.line7", (c) => c.books.m1.line7, "Right");
  add("Page5.SchM-1_Right.f5_18", "M1.line8", (c) => (showL(c) ? money(c.books.m1.line8) : BLANK));

  // ── Schedule M-2: column (a), the accumulated adjustments account; (b) to (d) stay blank ──
  const m2: Array<[number, keyof SCorpReturn["books"]["m2"]]> = [[1, "line1"], [2, "line2"], [3, "line3"], [4, "line4"], [5, "line5"], [6, "line6"], [7, "line7"], [8, "line8"]];
  for (const [line, key] of m2) {
    const first = 19 + (line - 1) * 4;
    add(`Page5.Table_SchM-2.Line${line}.f5_${first}`, `M2.${key}.a`, (c) => {
      const v = c.books.m2[key];
      return line === 1 || line === 6 || line === 8 ? money(v) : amt(v);
    });
    for (const [i, col] of [[1, "b"], [2, "c"], [3, "d"]] as const) add(`Page5.Table_SchM-2.Line${line}.f5_${first + i}`, `M2.${key}.${col}`, () => BLANK);
  }
  add("Page3.c3_7[2]", "K.internationalItems", () => OFF);
  add("Page3.c3_8", "K.k2Exception", () => OFF);

  return { formId: "f1120s", taxYear: 2025, strict: true, fields };
}

/** Form 1125-E, Compensation of Officers: every paid officer, attached when total receipts reach $500,000. */
function f1125e(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (path: string, key: string, value: (c: SCorpReturn) => string, text = false) => {
    fields[full(path)] = { key, value: (t) => { const c = corp(t); return c ? value(c) : BLANK; }, ...(text ? { text } : {}) };
  };
  const officers = (c: SCorpReturn) => c.shareholders.filter((s) => s.officer);
  const pct = (n: number) => (Math.round(n * 1000) / 1000).toFixed(3).replace(/\.?0+$/, "");
  add("Page1.f1_1", "name", (c) => c.name, true);
  add("Page1.f1_2", "ein", (c) => c.ein, true);
  for (let i = 0; i < 20; i++) {
    const n = 3 + i * 6;
    const row = `Page1.Line1Table.BodyRow${i + 1}`;
    const o = (c: SCorpReturn) => officers(c)[i];
    add(`${row}.f1_${n}`, `officer${i + 1}.name`, (c) => (o(c) ? `${o(c).firstName} ${o(c).lastName}` : BLANK), true);
    add(`${row}.f1_${n + 1}`, `officer${i + 1}.ssn`, (c) => o(c)?.ssn ?? BLANK, true);
    add(`${row}.f1_${n + 2}`, `officer${i + 1}.timePct`, (c) => (o(c) ? String(o(c).timePct) : BLANK), true);
    add(`${row}.f1_${n + 3}`, `officer${i + 1}.commonPct`, (c) => (o(c) ? pct(o(c).pct) : BLANK), true);
    add(`${row}.f1_${n + 4}`, `officer${i + 1}.preferredPct`, () => BLANK, true);
    add(`${row}.f1_${n + 5}`, `officer${i + 1}.compensation`, (c) => (o(c) ? money(o(c).wages) : BLANK));
  }
  // Line 3: a rental corporation's officer pay is on Form 8825 line 13, not page 1 line 7.
  add("Page1.f1_123", "line2", (c) => money(c.page1.officers + c.officersElsewhere));
  add("Page1.f1_124", "line3", (c) => amt(c.officersElsewhere));
  add("Page1.f1_125", "line4", (c) => money(c.page1.officers));
  return { formId: "f1125e", taxYear: 2025, strict: true, fields };
}

/** The entity a Form 8825 is for: a rental S corporation or a rental partnership. */
type Lessor = { name: string; ein: string; form8825?: Form8825; m3?: unknown };
const lessor = (t: FakeTaxpayer): Lessor | undefined => t.document?.sCorp ?? t.document?.partnership;

/**
 * Form 8825: a rental corporation's or partnership's properties, A–D on page 1 and 5–8 on page 2 (whose rows
 * and columns are numbered: the property number goes in each row's and column's two-digit box). Page 2 is
 * kept only when there are more than four properties (scripts/fill-1065.ts, fill-1120s.ts). Line 21 is the
 * gain from Form 4797 on furnishings sold out of a property; line 22a is never used here. Line 1 column (c)
 * carries codes C and G for an entity that files Schedule M-3 (otherInformation).
 */
function f8825(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (path: string, key: string, value: (c: Lessor) => string, text = false) => {
    fields[full(path)] = { key, value: (t) => { const c = lessor(t); return c?.form8825 ? value(c) : BLANK; }, ...(text ? { text } : {}) };
  };
  type P = Form8825["properties"][number];
  const prop = (c: Lessor, i: number): P | undefined => c.form8825!.properties[i];
  add("Page1.f1_1", "name", (c) => c.name, true);
  add("Page1.f1_2", "ein", (c) => c.ein, true);
  // [row, first field on page 1, line, value]; line 14's column A field is named f1_99 in the PDF, like line 19's.
  // On page 2 the lines run in the same order, four fields each from f2_29.
  const lines: Array<[string, number, string, ((x: P) => number) | null]> = [
    ["Line2a", 23, "2a", (x) => x.rents], ["Line2b", 27, "2b", null], ["Line2c", 31, "2c", (x) => x.rents],
    ["Line3", 35, "3", (x) => x.advertising], ["Line4", 39, "4", null], ["Line5", 43, "5", (x) => x.cleaning], ["Line6", 47, "6", null],
    ["Line7", 51, "7", (x) => x.insurance], ["Line8", 55, "8", (x) => x.interest], ["Line9", 59, "9", (x) => x.legal],
    ["Line10", 63, "10", (x) => x.taxes], ["Line11", 67, "11", (x) => x.repairs], ["Line12", 71, "12", (x) => x.utilities],
    ["Line13", 75, "13", (x) => x.wages], ["Line14", 79, "14", (x) => x.depreciation], ["Line15", 83, "15", null], ["Line16", 87, "16", null],
    ["Line17", 91, "17", (x) => x.other ?? 0], ["Line18", 95, "18", (x) => x.expenses], ["Line19", 99, "19", (x) => x.net],
  ];
  for (let i = 0; i < 8; i++) {
    const label = propertyLabel(i), page2 = i >= 4, j = i % 4;
    const has = (c: Lessor) => !!prop(c, i);
    let row: string, cols: string[];
    if (!page2) {
      const n = 3 + j * 5;
      row = `Page1.Table_Line1.Row${label}`;
      cols = [0, 1, 2, 3, 4].map((k) => `f1_${n + k}`);
    } else {
      const n = 1 + j * 6;
      row = `Page2.Table_Line1.Row${j + 1}`;
      // The row's property number, and the column heading over lines 2a to 19.
      add(`${row}.f2_${n}`, `line1.${label}.number`, (c) => (has(c) ? label : BLANK), true);
      add(`Page2.Table_Lines2-17.HeaderRow.f2_${25 + j}`, `property.${label}`, (c) => (has(c) ? label : BLANK), true);
      cols = [1, 2, 3, 4, 5].map((k) => `f2_${n + k}`);
    }
    add(`${row}.Col_a.${cols[0]}`, `line1.${label}.address`, (c) => prop(c, i)?.address ?? BLANK, true);
    add(`${row}.Col_b.${cols[1]}`, `line1.${label}.type`, (c) => (has(c) ? String(prop(c, i)!.type) : BLANK), true);
    // Column (c): only an entity that files Schedule M-3 gives it (see otherInformation).
    add(`${row}.Col_c.${cols[2]}`, `line1.${label}.otherInfo`, (c) => (c.m3 ? otherInformation(c.form8825!).find((x) => x.property === i)?.code ?? BLANK : BLANK), true);
    add(`${row}.Col_d.${cols[3]}`, `line1.${label}.fairRentalDays`, (c) => (has(c) ? String(prop(c, i)!.fairRentalDays) : BLANK), true);
    add(`${row}.Col_e.${cols[4]}`, `line1.${label}.personalUseDays`, (c) => (has(c) ? "0" : BLANK), true);
    lines.forEach(([name, first, line, v], k) => {
      const field = page2 ? `Page2.Table_Lines2-17.${name}.f2_${29 + 4 * k + j}` : `Page1.Table_Lines2-17.${name}.f1_${line === "14" && j === 0 ? 99 : first + j}`;
      add(field, `line${line}.${label}`, (c) => {
        const x = prop(c, i);
        if (!x || !v) return BLANK;
        return line === "19" ? money(v(x)) : amt(v(x));
      });
    });
  }
  add("Page1.f1_103", "line20a", (c) => money(c.form8825!.income));
  add("Page1.f1_104", "line20b", (c) => money(c.form8825!.expenses));
  add("Page1.f1_105", "line21", (c) => (c.form8825!.sale ? money(c.form8825!.sale.price) : BLANK));
  for (const n of [106, 107, 108, 109, 110, 111, 112]) add(`Page1.f1_${n}`.replace(/f1_(10[7-9]|11[0-2])$/, (m) => {
    const k = Number(m.slice(3)); const item = Math.floor((k - 107) / 2) + 1;
    return `Table_Line22b.Item${item}.${m}`;
  }), `page1.f1_${n}`, () => BLANK, true);
  add("Page1.f1_113", "line23", (c) => money(c.form8825!.net));
  return { formId: "f8825", taxYear: 2025, strict: true, fields };
}

export const F1120S_MAPS: FieldMap[] = [f1120s(), f1125e(), f8825()];
