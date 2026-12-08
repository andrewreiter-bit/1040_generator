/**
 * Form 1120-S, 2025 PDF: page 1, Schedule B (pages 2–3), Schedule K and item F.
 *
 * Filled from view.document.sCorp (src/entity/s-corp.ts). Text fields were placed from the form's XFA
 * labels; checkboxes, which have none, from their positions beside the printed questions (Yes is the
 * left box of each pair). Schedules L, M-1 and M-2 come in a later stage, so the map leaves them blank.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { SCorpReturn } from "../entity/s-corp";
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
  line(21, "line3", (c) => c.page1.balance);
  line(24, "line6", (c) => c.page1.totalIncome);
  line(25, "line7", (c) => c.page1.officers);
  line(26, "line8", (c) => c.page1.salaries);
  line(27, "line9", (c) => c.page1.repairs);
  line(28, "line10", (c) => c.page1.badDebts);
  line(29, "line11", (c) => c.page1.rents);
  line(30, "line12", (c) => c.page1.taxes);
  line(31, "line13", (c) => c.page1.interest);
  line(34, "line16", (c) => c.page1.advertising);
  line(35, "line17", (c) => c.page1.pension);
  line(36, "line18", (c) => c.page1.benefits);
  line(39, "line21", (c) => c.page1.totalDeductions);
  add("Page1.f1_40", "line22", (c) => money(c.page1.ordinary));
  for (const n of [20, 22, 23, 32, 33, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53]) add(`Page1.f1_${n}`, `page1.f1_${n}`, () => BLANK);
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
  k(20, "K12a", (c) => c.k.line12a);
  k(22, "K12c", (c) => c.k.line12c);
  k(46, "K16d", (c) => c.k.line16d);
  // 17a: investment income (interest and dividends); line 18: the reconciliation.
  k(1, "K17a", (c) => c.k.line4 + c.k.line5a, 4);
  add("Page4.f4_4", "K18", (c) => money(c.k.line18));
  // The template's own formulas (line 3c, Schedules M-1 and M-2 totals) would print figures from fields this
  // map leaves blank: blank them until those schedules are built.
  for (const p of ["Page3.f3_7", "Page5.SchM-1_Left.f5_10", "Page5.SchM-1_Right.f5_17", "Page5.SchM-1_Right.f5_18",
    "Page5.Table_SchM-2.Line8.f5_47", "Page5.Table_SchM-2.Line8.f5_48", "Page5.Table_SchM-2.Line8.f5_49", "Page5.Table_SchM-2.Line8.f5_50"]) {
    add(p, `formula.${p.split(".").pop()}`, () => BLANK);
  }
  add("Page3.c3_7[2]", "K.internationalItems", () => OFF);
  add("Page3.c3_8", "K.k2Exception", () => OFF);

  return { formId: "f1120s", taxYear: 2025, strict: true, fields };
}

export const F1120S_MAPS: FieldMap[] = [f1120s()];
