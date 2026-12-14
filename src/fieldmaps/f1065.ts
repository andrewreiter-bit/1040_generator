/**
 * Form 1065, 2025 PDF: page 1, Schedule B (pages 2–4) with the partnership representative, Schedule K,
 * the Analysis of Net Income (Loss) per Return, and Schedules L, M-1 and M-2. A rental partnership's
 * Form 8825 is the 1120-S one (src/fieldmaps/f1120s.ts), which reads either entity.
 *
 * Filled from view.document.partnership (src/entity/partnership.ts). Text fields were placed from the
 * form's XFA labels; checkboxes, which have none, from their positions beside the printed questions (Yes
 * is the left box of each pair). Fields the template computes (lines 3, 23, 28, Schedule K 3c and 4c,
 * M-1 lines 5, 8 and 9, M-2 lines 5, 8 and 9) are mapped so the return's own figures print.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import { majorityPartners, type BalanceSheet, type PartnershipReturn } from "../entity/partnership";
import { BLANK, FieldMap, MappedField, OFF, checkIf, money } from "./types";

const partnership = (t: FakeTaxpayer): PartnershipReturn | undefined => t.document?.partnership;
const amt = (n: number | undefined) => (!n ? BLANK : money(n));
/** "Page1.ABC.f1_11" → "topmostSubform[0].Page1[0].ABC[0].f1_11[0]"; "c1_2[1]" keeps its index. */
const full = (path: string) => `topmostSubform[0].${path.split(".").map((p) => (/\[\d+\]$/.test(p) ? p : `${p}[0]`)).join(".")}`;

function f1065(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (path: string, key: string, value: (c: PartnershipReturn) => string, text = false) => {
    fields[full(path)] = { key, value: (t) => { const c = partnership(t); return c ? value(c) : BLANK; }, ...(text ? { text } : {}) };
  };
  const yesNo = (path: string, key: string, yes: (c: PartnershipReturn) => boolean) => {
    add(`${path}[0]`, `${key}.yes`, (c) => checkIf(yes(c)));
    add(`${path}[1]`, `${key}.no`, (c) => checkIf(!yes(c)));
  };
  const no = (path: string, key: string) => yesNo(path, key, () => false);

  // ── Header (a calendar-year return leaves the fiscal-year boxes blank) ──
  const H = "Page1.HeaderAddress_ReadOrder.CalendarName_ReadOrder";
  for (const n of ["01", "02", "03", "06", "09"]) add(`${H}.f1_${n}`, `header.f1_${n}`, () => BLANK, true);
  add(`${H}.f1_04`, "name", (c) => c.name, true);
  add(`${H}.f1_05`, "street", (c) => c.street, true);
  add(`${H}.f1_07`, "city", (c) => c.city, true);
  add(`${H}.f1_08`, "state", (c) => c.state, true);
  add(`${H}.f1_10`, "zip", (c) => c.zip, true);
  add("Page1.LinesA-C.f1_11", "A.activity", (c) => c.activity, true);
  add("Page1.LinesA-C.f1_12", "B.product", (c) => c.product, true);
  add("Page1.LinesA-C.f1_13", "C.activityCode", (c) => c.activityCode, true);
  add("Page1.f1_14", "D.ein", (c) => c.ein, true);
  add("Page1.f1_15", "E.started", (c) => c.started, true);
  add("Page1.f1_16", "F.totalAssets", (c) => money(c.totalAssets));
  for (const [n, what] of [[1, "initial"], [2, "final"], [3, "nameChange"], [4, "addressChange"], [5, "amended"]] as const) add(`Page1.c1_${n}`, `G.${what}`, () => OFF);
  add("Page1.c1_6[0]", "H.cash", (c) => checkIf(c.accounting === "cash"));
  add("Page1.c1_6[1]", "H.accrual", (c) => checkIf(c.accounting === "accrual"));
  add("Page1.c1_6[2]", "H.other", () => OFF);
  add("Page1.f1_17", "H.otherSpecify", () => BLANK, true);
  add("Page1.f1_18", "I.k1Count", (c) => String(c.partners.length), true);
  add("Page1.c1_7", "J.schedulesCM3", (c) => checkIf(!!c.m3));
  add("Page1.c1_8", "K.aggregated465", () => OFF);
  add("Page1.c1_9", "K.grouped469", () => OFF);

  // ── Income and deductions ──
  const line = (n: number, key: string, v: (c: PartnershipReturn) => number) => add(`Page1.f1_${n}`, key, (c) => amt(v(c)));
  line(19, "line1a", (c) => c.page1.grossReceipts);
  line(20, "line1b", (c) => c.page1.returns);
  line(21, "line1c", (c) => c.page1.balance);
  line(22, "line2", (c) => c.form1125A?.line8 ?? 0);
  line(23, "line3", (c) => c.page1.totalIncome);
  line(28, "line8", (c) => c.page1.totalIncome);
  line(29, "line9", (c) => c.page1.salaries);
  line(30, "line10", (c) => c.page1.guaranteedPayments);
  line(31, "line11", (c) => c.page1.repairs);
  line(32, "line12", (c) => c.page1.badDebts);
  line(33, "line13", (c) => c.page1.rents);
  line(34, "line14", (c) => c.page1.taxes);
  line(35, "line15", (c) => c.page1.interest);
  line(36, "line16a", (c) => c.page1.depreciation);
  line(38, "line16c", (c) => c.page1.depreciation);
  line(40, "line18", (c) => c.page1.retirement);
  line(41, "line19", (c) => c.page1.benefits);
  line(44, "line22", (c) => c.page1.totalDeductions);
  add("Page1.f1_45", "line23", (c) => money(c.page1.ordinary));
  for (const n of [24, 25, 26, 27, 37, 39, 42, 43, 46, 47, 48, 49, 50, 51, 52, 53, 54]) add(`Page1.f1_${n}`, `page1.f1_${n}`, () => BLANK);
  add("Page1.RoutingNo.f1_55", "line32b.routing", () => BLANK, true);
  add("Page1.AccountNo.f1_56", "line32d.account", () => BLANK, true);
  add("Page1.c1_10[0]", "line32c.checking", () => OFF);
  add("Page1.c1_10[1]", "line32c.savings", () => OFF);
  // Sign here: may the IRS discuss this return with the preparer (no preparer: left blank).
  add("Page1.c1_11[0]", "discuss.yes", () => OFF);
  add("Page1.c1_11[1]", "discuss.no", () => OFF);

  // ── Schedule B ──
  add("Page2.c2_1[0]", "B1a.generalPartnership", () => OFF);
  add("Page2.c2_1[1]", "B1b.limitedPartnership", (c) => checkIf(c.entityType === "LP"));
  add("Page2.c2_1[2]", "B1c.llc", (c) => checkIf(c.entityType === "LLC"));
  for (const [i, what] of [[3, "B1d.llp"], [4, "B1e.foreign"], [5, "B1f.other"]] as const) add(`Page2.c2_1[${i}]`, what, () => OFF);
  // Question 2: every partner is an individual, and the made-up partners are kept under 50%. The household
  // partner holds 50% or more only when it rents the partnership its building (a self-rental): Schedule B-1.
  no("Page2.c2_2", "B2a.entityOwns50");
  yesNo("Page2.c2_3", "B2b.individualOwns50", (c) => majorityPartners(c).length > 0);
  no("Page2.c2_4", "B3a.ownsCorporation");
  no("Page2.c2_5", "B3b.ownsPartnership");
  yesNo("Page2.c2_6", "B4.smallPartnership", (c) => c.smallPartnership);
  no("Page2.c2_7", "B5.publiclyTraded");
  no("Page2.c2_8", "B6.debtCanceled");
  no("Page2.c2_9", "B7.form8918");
  no("Page2.c2_10", "B8.foreignAccount");
  no("Page2.c2_11", "B9.foreignTrust");
  no("Page2.c2_12", "B10a.section754");
  no("Page2.c2_13", "B10b.section743b");
  no("Page3.c3_1", "B10c.section734b");
  no("Page3.c3_2", "B10d.basisAdjustment");
  add("Page3.c3_4", "B11.likeKind", () => OFF);
  no("Page3.c3_5", "B12.undividedInterest");
  no("Page3.c3_6", "B14.foreignPartners");
  yesNo("Page3.c3_7", "B16a.payments1099", (c) => c.files1099s);
  add("Page3.c3_8[0]", "B16b.filed1099s.yes", (c) => checkIf(c.files1099s));
  add("Page3.c3_8[1]", "B16b.filed1099s.no", () => OFF);
  no("Page3.c3_9", "B19.forms1042");
  no("Page3.c3_10", "B20.form8938");
  no("Page3.c3_11", "B21.section721c");
  no("Page3.c3_12", "B22.section267A");
  no("Page3.c3_13", "B23.163jElection");
  no("Page3.c3_14", "B24.form8990");
  no("Page3.c3_15", "B25.qof");
  no("Page3.c3_16", "B27.disguisedSale");
  no("Page4.c4_1", "B28.inversion");
  no("Page4.c4_2", "B29a.form7208");
  no("Page4.c4_3", "B29b.form7208");
  no("Page4.c4_4", "B30.digitalAssets");
  add("Page4.c4_5", "B32.electOut761", () => OFF);
  no("Page4.c4_6", "B33.electOutBBA");
  // Designation of partnership representative: a general partner (or the household partner in an LLC with none).
  const pr = (c: PartnershipReturn) => c.partners[c.representative];
  add("Page4.f4_04", "PR.firstName", (c) => pr(c).firstName, true);
  add("Page4.f4_05", "PR.lastName", (c) => pr(c).lastName, true);
  add("Page4.f4_06", "PR.street", (c) => pr(c).street, true);
  add("Page4.f4_07", "PR.city", (c) => pr(c).city, true);
  add("Page4.f4_08", "PR.state", (c) => pr(c).state, true);
  add("Page4.f4_09", "PR.zip", (c) => pr(c).zip, true);
  add("Page4.f4_10", "PR.phone", (c) => pr(c).phone, true);

  // ── Schedule K ──
  const k = (n: string, key: string, v: (c: PartnershipReturn) => number) => add(`Page5.f5_${n}`, key, (c) => amt(v(c)));
  k("01", "K1", (c) => c.k.line1);
  k("02", "K2", (c) => c.k.line2);
  add("Page5.f5_05", "K3c", () => BLANK);
  k("06", "K4a", (c) => c.k.line4a);
  k("08", "K4c", (c) => c.k.line4c);
  k("09", "K5", (c) => c.k.line5);
  k("10", "K6a", (c) => c.k.line6a);
  k("11", "K6b", (c) => c.k.line6b);
  k("14", "K8", (c) => c.k.line8);
  k("15", "K9a", (c) => c.k.line9a);
  // A rental building sold (Form 4797): 9c within line 10's net § 1231 gain.
  k("17", "K9c", (c) => c.k.line9c ?? 0);
  k("18", "K10", (c) => c.k.line10 ?? 0);
  k("22", "K13a", (c) => c.k.line13a);
  k("24", "K13c", (c) => c.k.line13c);
  k("29", "K14a", (c) => c.k.line14a);
  k("50", "K19a", (c) => c.k.line19a);
  // 20a (investment income) stays blank: no K-1 reports box 20 code A, and the household's can't change.
  // 20c: the § 199A information, by statement (box 20 code Z on every K-1).
  add("Page5.f5_52", "K20a", () => BLANK);
  add("Page5.f5_54", "K20c", (c) => (c.k.qbi ? "STMT" : BLANK), true);
  k("55", "K21", (c) => c.k.line21);
  // 16a: Schedule K-2 attached; 16b: an exception to filing it (src/entity/k2.ts).
  add("Page5.c5_1", "K16a.k2Attached", (c) => checkIf(!!c.foreign && "k2" in c.foreign));
  add("Page5.c5_2", "K16b.exception", (c) => checkIf(!!c.foreign && "exception" in c.foreign));

  // ── Analysis of Net Income (Loss) per Return: every partner is an individual ──
  add("Page6.f6_01", "analysis.line1", (c) => money(c.analysis.line1));
  add("Page6.Table_Line2.BodyRowA.f6_03", "analysis.2a.active", (c) => amt(c.analysis.general.active));
  add("Page6.Table_Line2.BodyRowA.f6_04", "analysis.2a.passive", (c) => amt(c.analysis.general.passive));
  add("Page6.Table_Line2.BodyRowB.f6_09", "analysis.2b.active", (c) => amt(c.analysis.limited.active));
  add("Page6.Table_Line2.BodyRowB.f6_10", "analysis.2b.passive", (c) => amt(c.analysis.limited.passive));

  // ── Schedule L: rows print in columns (b) and (d), except the gross amounts of the "less" pairs, in (a) and (c) ──
  type V = ((x: BalanceSheet) => number) | null;
  const A = "Table_Assets", Lb = "Table_Liabilities";
  const rows: Array<[string, number, string, V, V]> = [
    [`${A}.Line1`, 14, "1", null, (x) => x.cash],
    [`${A}.Line2a`, 18, "2a", (x) => x.receivables, null],
    [`${A}.Line2b`, 22, "2b", (x) => x.allowance, (x) => x.receivables - x.allowance],
    [`${A}.Line3`, 26, "3", null, (x) => x.inventory ?? 0], [`${A}.Line4`, 30, "4", null, null], [`${A}.Line5`, 34, "5", null, null], [`${A}.Line6`, 38, "6", null, null],
    [`${A}.Line7a`, 42, "7a", null, null], [`${A}.Line7b`, 46, "7b", null, null], [`${A}.Line8`, 50, "8", null, null],
    [`${A}.Line9a`, 54, "9a", (x) => x.depreciable, null],
    [`${A}.Line9b`, 58, "9b", (x) => x.accumulatedDepreciation, (x) => x.depreciable - x.accumulatedDepreciation],
    [`${A}.Line10a`, 62, "10a", null, null], [`${A}.Line10b`, 66, "10b", null, null],
    [`${A}.Line11`, 70, "11", null, (x) => x.land],
    [`${A}.Line12a`, 74, "12a", null, null], [`${A}.Line12b`, 78, "12b", null, null], [`${A}.Line13`, 82, "13", null, null],
    [`${A}.Line14`, 86, "14", null, (x) => x.totalAssets],
    [`${Lb}.Line15`, 90, "15", null, null],
    [`${Lb}.Line16`, 94, "16", null, (x) => x.notesCurrent],
    [`${Lb}.Line17`, 98, "17", null, null],
    [`${Lb}.Line18`, 102, "18", null, (x) => x.nonrecourse],
    [`${Lb}.Line19a`, 106, "19a", null, null],
    [`${Lb}.Line19b`, 110, "19b", null, (x) => x.notesLongTerm],
    [`${Lb}.Line20`, 114, "20", null, null],
    [`${Lb}.Line21`, 118, "21", null, (x) => x.capital],
    [`${Lb}.Line22`, 122, "22", null, (x) => x.totalLiabilitiesCapital],
  ];
  for (const [row, n, l, gross, net] of rows) {
    const cell = (i: number, col: string, v: V, end: boolean) =>
      add(`Page6.${row}.f6_${n + i}`, `L${l}.${col}`, (c) => {
        if (!v) return BLANK;
        const x = v(end ? c.books.end : c.books.begin);
        // Partners' capital can be negative; it prints whatever its sign. Other rows print when nonzero.
        return l === "21" || l === "14" || l === "22" ? money(x) : amt(x);
      });
    cell(0, "a", gross, false); cell(1, "b", net, false); cell(2, "c", gross, true); cell(3, "d", net, true);
  }

  // ── Schedule M-1 (tax-basis books): guaranteed payments are the only reconciling item ──
  // Schedule M-1 is blank when Schedule M-3 Parts II and III take its place ($50 million or more of total assets).
  const m1 = (v: (c: PartnershipReturn) => string) => (c: PartnershipReturn) => (c.m3?.parts ? BLANK : v(c));
  add("Page6.SchM-1_Left.f6_126", "M1.line1", m1((c) => money(c.books.m1.line1)));
  for (const n of [127, 128, 130, 131, 132]) add(`Page6.SchM-1_Left.f6_${n}`, `M1.f6_${n}`, () => BLANK);
  add("Page6.SchM-1_Left.f6_129", "M1.line3", m1((c) => amt(c.books.m1.line3)));
  add("Page6.SchM-1_Left.f6_133", "M1.line5", m1((c) => money(c.books.m1.line5)));
  for (const n of [134, 135, 136, 137, 138, 139]) add(`Page6.SchM-1_Right.f6_${n}`, `M1.f6_${n}`, () => BLANK);
  add("Page6.SchM-1_Right.f6_140", "M1.line8", () => BLANK);
  add("Page6.SchM-1_Right.f6_141", "M1.line9", m1((c) => money(c.books.m1.line9)));

  // ── Schedule M-2: the partners' capital accounts ──
  add("Page6.SchM-2_Left.f6_142", "M2.line1", (c) => money(c.books.m2.line1));
  add("Page6.SchM-2_Left.f6_143", "M2.line2a", (c) => amt(c.books.m2.line2a));
  add("Page6.SchM-2_Left.f6_144", "M2.line2b", () => BLANK);
  add("Page6.SchM-2_Left.f6_145", "M2.line3", (c) => money(c.books.m2.line3));
  add("Page6.SchM-2_Left.f6_146", "M2.line4.text", () => BLANK, true);
  add("Page6.SchM-2_Left.f6_147", "M2.line4", () => BLANK);
  add("Page6.SchM-2_Left.f6_148", "M2.line5", (c) => money(c.books.m2.line5));
  add("Page6.f6_149", "M2.line6a", (c) => amt(c.books.m2.line6a));
  add("Page6.f6_150", "M2.line6b", () => BLANK);
  for (const n of [151, 152]) add(`Page6.f6_${n}`, `M2.line7.text${n - 150}`, () => BLANK, true);
  add("Page6.f6_153", "M2.line7", () => BLANK);
  add("Page6.f6_154", "M2.line8", (c) => amt(c.books.m2.line8));
  add("Page6.f6_155", "M2.line9", (c) => money(c.books.m2.line9));

  return { formId: "f1065", taxYear: 2025, strict: true, fields };
}

export const F1065_MAPS: FieldMap[] = [f1065()];
