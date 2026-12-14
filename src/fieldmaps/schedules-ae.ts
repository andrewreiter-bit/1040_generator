/**
 * Schedule A and Schedule E (Part I) field maps, 2023–2025.
 *
 * Schedule A: 2023/2024 share one layout (topmostSubform root, two-line boxes for
 * lines 6 and 16); 2025 moves to a form1 root with one-line 6/16 boxes, so the
 * fields after line 7 are renumbered. Only filed when the household itemizes.
 *
 * Schedule E: identical field names in all three years. Part I holds up to three
 * properties (columns A–C); expense line L in column c is f1_(22 + 3·(L−5) + c).
 * Parts II–V (partnerships, estates, REMICs, farm rental) are not modelled.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import { RENTAL_EXPENSE_LINES, RentalColumn } from "../tax/rental";
import { computeReturn, ReturnLines } from "../tax/compute";
import { namesOnReturn } from "../tax/household";
import { BLANK, FieldMap, MappedField, OFF, checkIf, money } from "./types";
import { F8582_INDEX, shortFieldName } from "./f8582.index";

const source = (t: FakeTaxpayer) => t.document?.source ?? t;
const moneyOrBlank = (n: number | undefined) => (n == null || n === 0 ? BLANK : money(n));
/** `view` is the document's own taxpayer view (for which copy it is); `t` is the household. */
type Value = (r: ReturnLines, t: FakeTaxpayer, view: FakeTaxpayer) => string;

function builder(formId: string, taxYear: number) {
  const fields: Record<string, MappedField> = {};
  const add = (name: string, key: string, value: Value, text = false) => {
    fields[name] = { key, value: (t) => value(computeReturn(source(t)), source(t), t), ...(text ? { text } : {}) };
  };
  return { add, build: (): FieldMap => ({ formId, taxYear, strict: true, fields }) };
}

// ── Schedule A ────────────────────────────────────────────────────────────────

/** Line → field (number), per layout. */
const SA_2023_2024: Record<string, string> = {
  "1": "f1_3", "2": "f1_4", "3": "f1_5", "4": "f1_6", "5a": "f1_7", "5b": "f1_8", "5c": "f1_9", "5d": "f1_10",
  "5e": "f1_11", "6.type1": "f1_12", "6.type2": "f1_13", "6": "f1_14", "7": "f1_15", "8a": "f1_16",
  "8b.payee1": "f1_17", "8b.payee2": "f1_18", "8b": "f1_19", "8c": "f1_20", "8d": "f1_21", "8e": "f1_22",
  "9": "f1_23", "10": "f1_24", "11": "f1_25", "12": "f1_26", "13": "f1_27", "14": "f1_28", "15": "f1_29",
  "16.type1": "f1_30", "16.type2": "f1_31", "16.type3": "f1_32", "16": "f1_33", "17": "f1_34",
};
const SA_2025: Record<string, string> = {
  "1": "f1_3", "2": "Line2_ReadOrder[0].f1_4", "3": "f1_5", "4": "f1_6", "5a": "f1_7", "5b": "f1_8", "5c": "f1_9",
  "5d": "f1_10", "5e": "f1_11", "6.type1": "f1_12", "6": "f1_13", "7": "f1_14", "8a": "f1_15",
  "8b.payee1": "Line8b_ReadOrder[0].f1_16", "8b": "f1_17", "8c": "f1_18", "8d": "f1_19", "8e": "f1_20",
  "9": "f1_21", "10": "f1_22", "11": "f1_23", "12": "f1_24", "13": "f1_25", "14": "f1_26", "15": "f1_27",
  "16.type1": "f1_28", "16": "f1_29", "17": "f1_30",
};

function scheduleA(taxYear: number): FieldMap {
  const y25 = taxYear >= 2025;
  const P1 = y25 ? "form1[0].Page1[0]." : "topmostSubform[0].Page1[0].";
  const L = y25 ? SA_2025 : SA_2023_2024;
  const { add, build } = builder("f1040sa", taxYear);
  const a = (r: ReturnLines) => r.scheduleA;
  const values: Record<string, Value> = {
    "1": (r) => moneyOrBlank(a(r)?.line1),
    "2": (r) => (a(r)?.line1 ? money(a(r)!.line2) : BLANK),
    "3": (r) => (a(r)?.line1 ? money(a(r)!.line3) : BLANK),
    "4": (r) => (a(r)?.line1 ? money(a(r)!.line4) : BLANK),
    "5a": (r) => moneyOrBlank(a(r)?.line5a),
    "5b": (r) => moneyOrBlank(a(r)?.line5b),
    "5c": (r) => moneyOrBlank(a(r)?.line5c),
    "5d": (r) => moneyOrBlank(a(r)?.line5d),
    "5e": (r) => moneyOrBlank(a(r)?.line5e),
    "7": (r) => moneyOrBlank(a(r)?.line7),
    "8a": (r) => moneyOrBlank(a(r)?.line8a),
    "8c": (r) => moneyOrBlank(a(r)?.line8c),
    "8d": (r) => moneyOrBlank(a(r)?.line8d),
    "8e": (r) => moneyOrBlank(a(r)?.line8e),
    "9": (r) => moneyOrBlank(a(r)?.line9),
    "10": (r) => moneyOrBlank(a(r)?.line10),
    "11": (r) => moneyOrBlank(a(r)?.line11),
    "12": (r) => moneyOrBlank(a(r)?.line12),
    "13": (r) => moneyOrBlank(a(r)?.line13),
    "14": (r) => moneyOrBlank(a(r)?.line14),
    "15": (r) => moneyOrBlank(a(r)?.line15),
    "16.type1": (r) => (a(r)?.line16 ? [a(r)!.gamblingLosses ? "Gambling losses" : "", a(r)!.qualifiedDisasterLoss ? "Net qualified disaster loss" : ""].filter(Boolean).join("; ") : BLANK),
    "16": (r) => moneyOrBlank(a(r)?.line16),
    "17": (r) => (a(r) ? money(a(r)!.line17) : BLANK),
  };
  add(`${P1}f1_1[0]`, "names", (_r, t) => namesOnReturn(t));
  add(`${P1}f1_2[0]`, "ssn", (_r, t) => t.ssn);
  for (const [line, field] of Object.entries(L)) {
    add(`${P1}${field}[0]`, `line${line}`, values[line] ?? (() => BLANK), /type|payee/.test(line));
  }
  add(`${P1}c1_1[0]`, "line5a.salesTax", (r) => checkIf(!!a(r)?.salesTaxElected));
  add(`${P1}Line8_ReadOrder[0].c1_2[0]`, "line8.notAllForHome", () => OFF);
  add(`${P1}Line18_ReadOrder[0].c1_3[0]`, "line18.electToItemize", (r) => checkIf(!!a(r)?.electToItemize && r.itemizes && (a(r)?.line17 ?? 0) < r.standardDeductionAmount));
  return build();
}

// ── Schedule E ────────────────────────────────────────────────────────────────

/** Form 8582 copies: each worksheet part (IV–VIII) holds five activities per copy. */
export function form8582Copies(r: ReturnLines): number {
  const x = r.form8582;
  if (!x?.required) return 1;
  const acts = x.activities;
  const n = (k: (a: (typeof acts)[number]) => boolean) => Math.ceil(acts.filter(k).length / 5);
  return Math.max(1, n((a) => a.cls === "line1"), n((a) => a.cls === "line2"), n((a) => a.cls !== "nonpassive" && a.loss > 0));
}

/** Schedule E copies: Part I holds 3 properties (columns A–C), Part II 4 K-1s (rows A–D) and Part III 2 (rows A–B) per copy. */
export function scheduleECopies(r: ReturnLines): number {
  return Math.max(1, Math.ceil((r.scheduleE?.columns.length ?? 0) / 3), Math.ceil((r.k1?.partII.length ?? 0) / 4), Math.ceil((r.k1?.partIII.length ?? 0) / 2));
}

/** A Schedule E property's letter, with its copy past the first ("A", or "D (Schedule E #2)", that copy's column A). */
export function scheduleEPropertyLabel(i: number, count: number): string {
  const letter = String.fromCharCode(65 + i);
  return count <= 3 || i < 3 ? letter : `${letter} (Schedule E #${Math.floor(i / 3) + 1})`;
}
const copyOf = (view: FakeTaxpayer) => view.document?.scheduleECopy ?? 0;

function scheduleE(taxYear: number): FieldMap {
  const P1 = "topmostSubform[0].Page1[0].";
  const { add: addAny, build } = builder("f1040se", taxYear);
  // Lines A–B and every total (23a–26, page 2's) go on the first copy only. Part I's property columns continue on
  // later copies (properties D–F on the second, and so on: the instructions' "as many Schedules E as you need"),
  // as do Parts II and III.
  const add = (name: string, key: string, value: Value, text = false) =>
    addAny(name, key, (r, t, view) => { const v = value(r, t, view); return copyOf(view) === 0 ? v : v === "Yes" || v === OFF ? OFF : BLANK; }, text);
  const addCol: Adder = addAny;
  const f = (n: number) => `f1_${n}[0]`;
  const col = (r: ReturnLines, c: number, view: FakeTaxpayer): RentalColumn | undefined => r.scheduleE?.columns[copyOf(view) * 3 + c];
  const COL = ["A", "B", "C"];

  addAny(`${P1}f1_1[0]`, "names", (_r, t) => namesOnReturn(t));
  addAny(`${P1}f1_2[0]`, "ssn", (_r, t) => t.ssn);
  // A: payments requiring Forms 1099 → No (B then not answered).
  // A: payments requiring Forms 1099; B (only after "Yes"): were they all filed?
  const req = (t: FakeTaxpayer) => t.scheduleE1099?.required === true;
  add(`${P1}c1_1[0]`, "A.yes", (r, t) => checkIf(!!r.scheduleE && req(t)));
  add(`${P1}c1_1[1]`, "A.no", (r, t) => checkIf(!!r.scheduleE && !req(t)));
  add(`${P1}c1_2[0]`, "B.yes", (r, t) => checkIf(!!r.scheduleE && req(t) && t.scheduleE1099?.filed === true));
  add(`${P1}c1_2[1]`, "B.no", (r, t) => checkIf(!!r.scheduleE && req(t) && t.scheduleE1099?.filed !== true));
  for (let c = 0; c < 3; c++) {
    const k = COL[c];
    addCol(`${P1}Table_Line1a[0].Row${k}[0].${f(3 + c)}`, `line1a.${k}`, (r, _t, v) => col(r, c, v)?.property.address ?? BLANK, true);
    addCol(`${P1}Table_Line1b[0].Row${k}[0].${f(6 + c)}`, `line1b.${k}`, (r, _t, v) => (col(r, c, v) ? String(col(r, c, v)!.property.propertyType) : BLANK), true);
    const row2 = `${P1}Table_Line2[0].Row${k}[0].`;
    // Line 2 is left blank for royalty property (code 6).
    const rental = (r: ReturnLines, v: FakeTaxpayer) => (col(r, c, v) && col(r, c, v)!.property.propertyType !== 6 ? col(r, c, v) : undefined);
    addCol(`${row2}${f(9 + c * 2)}`, `line2.${k}.fairRentalDays`, (r, _t, v) => (rental(r, v) ? String(rental(r, v)!.property.fairRentalDays) : BLANK), true);
    addCol(`${row2}${f(10 + c * 2)}`, `line2.${k}.personalUseDays`, (r, _t, v) => (rental(r, v) ? String(rental(r, v)!.property.personalUseDays) : BLANK), true);
    addCol(`${row2}c1_${3 + c}[0]`, `line2.${k}.qjv`, (r, _t, v) => checkIf(!!col(r, c, v)?.property.qualifiedJointVenture));
    addCol(`${P1}Table_Income[0].Line3[0].${f(16 + c)}`, `line3.${k}`, (r, _t, v) => (rental(r, v) ? money(rental(r, v)!.rents) : col(r, c, v)?.rents ? money(col(r, c, v)!.rents) : BLANK));
    addCol(`${P1}Table_Income[0].Line4[0].${f(19 + c)}`, `line4.${k}`, (r, _t, v) => moneyOrBlank(col(r, c, v)?.royalties));
    for (const [line] of RENTAL_EXPENSE_LINES) {
      const L = Number(line);
      const n = L <= 18 ? 22 + 3 * (L - 5) + c : 65 + c;
      addCol(`${P1}Table_Expenses[0].Line${L}[0].${f(n)}`, `line${L}.${k}`, (r, _t, v) => moneyOrBlank(col(r, c, v)?.expenseLines[line]));
    }
    addCol(`${P1}Table_Expenses[0].Line20[0].${f(68 + c)}`, `line20.${k}`, (r, _t, v) => (col(r, c, v) ? money(col(r, c, v)!.totalExpenses) : BLANK));
    addCol(`${P1}Table_Expenses[0].Line21[0].${f(71 + c)}`, `line21.${k}`, (r, _t, v) => (col(r, c, v) ? money(col(r, c, v)!.net) : BLANK));
    addCol(`${P1}Table_Expenses[0].Line22[0].${f(74 + c)}`, `line22.${k}`, (r, _t, v) => (rental(r, v)?.deductibleLoss ? money(-rental(r, v)!.deductibleLoss) : BLANK));   // printed in parentheses; not for royalties
  }
  add(`${P1}f1_15[0]`, "type8.describe", () => BLANK, true);
  add(`${P1}Table_Expenses[0].Line19[0].${f(64)}`, "line19.describe", () => BLANK, true);
  const e = (r: ReturnLines) => r.scheduleE;
  add(`${P1}${f(77)}`, "line23a", (r) => (e(r) ? money(e(r)!.line23a) : BLANK));
  add(`${P1}${f(78)}`, "line23b", (r) => moneyOrBlank(e(r)?.line23b));
  add(`${P1}${f(79)}`, "line23c", (r) => moneyOrBlank(e(r)?.line23c));
  add(`${P1}${f(80)}`, "line23d", (r) => moneyOrBlank(e(r)?.line23d));
  add(`${P1}${f(81)}`, "line23e", (r) => (e(r) ? money(e(r)!.line23e) : BLANK));
  add(`${P1}${f(82)}`, "line24", (r) => (e(r) ? money(e(r)!.line24) : BLANK));
  add(`${P1}${f(83)}`, "line25", (r) => moneyOrBlank(e(r)?.line25 ? -e(r)!.line25 : 0));   // printed in parentheses
  add(`${P1}${f(84)}`, "line26", (r) => (e(r) ? money(e(r)!.line26) : BLANK));
  // Page 2, line 43: a real estate professional's net from materially participated rentals.
  add("topmostSubform[0].Page2[0].f2_80[0]", "line43", (r) => (r.scheduleELine43 != null ? money(r.scheduleELine43) : BLANK));
  if (taxYear >= 2025) scheduleEPage2(addAny, add);
  return build();
}

type Adder = (name: string, key: string, value: Value, text?: boolean) => void;

/**
 * Schedule E page 2 (2025): Part II (partnerships and S corporations, line 28 rows A–D) and Part III
 * (estates and trusts, line 33 rows A–B) with each copy's rows; line 27 and the totals (29a–32,
 * 34a–37, 41) on the first copy only. Losses in columns (g), (i), (c) and (e) and lines 31 and 36
 * are entered as positive amounts (the form prints them in parentheses).
 */
function scheduleEPage2(addAny: Adder, addFirst: Adder) {
  const P2 = "topmostSubform[0].Page2[0].";
  const k1 = (r: ReturnLines) => r.k1;
  const amt = (x: number | undefined) => (!x ? BLANK : money(x));
  // Page 2's name line only when page 2 is used (K-1s); a rentals-only return leaves it blank as before.
  addAny(`${P2}f2_1[0]`, "page2.names", (r, t) => (r.k1 ? namesOnReturn(t) : BLANK));
  addAny(`${P2}f2_2[0]`, "page2.ssn", (r, t) => (r.k1 ? t.ssn : BLANK));
  // Line 27: Yes when a PTP's loss suspended in an earlier year is allowed now (a prior-year unallowed passive loss
  // that isn't reported on Form 8582, § 469(k)); otherwise No once there's a K-1.
  const ptpPriorAllowed = (r: ReturnLines) => !!k1(r)?.partII.some((x) => x.priorYearAllowed);
  addFirst(`${P2}c2_1[0]`, "line27.yes", (r) => checkIf(ptpPriorAllowed(r)));
  addFirst(`${P2}c2_1[1]`, "line27.no", (r) => checkIf(!ptpPriorAllowed(r) && (!!k1(r)?.partII.length || !!k1(r)?.partIII.length)));
  ["A", "B", "C", "D"].forEach((row, i) => {
    const pick = (r: ReturnLines, view: FakeTaxpayer) => k1(r)?.partII[copyOf(view) * 4 + i];
    const a = `${P2}Table_Line28a-f[0].Row${row}[0].`;
    const f0 = 3 + i * 3, c0 = 2 + i * 3;
    addAny(`${a}f2_${f0}[0]`, `line28.${row}.a`, (r, _t, v) => pick(r, v)?.name ?? BLANK, true);
    addAny(`${a}f2_${f0 + 1}[0]`, `line28.${row}.b`, (r, _t, v) => pick(r, v)?.type ?? BLANK, true);
    addAny(`${a}c2_${c0}[0]`, `line28.${row}.c`, (r, _t, v) => checkIf(!!pick(r, v)?.foreign));
    addAny(`${a}f2_${f0 + 2}[0]`, `line28.${row}.d`, (r, _t, v) => pick(r, v)?.ein ?? BLANK, true);
    addAny(`${a}c2_${c0 + 1}[0]`, `line28.${row}.e`, (r, _t, v) => checkIf(!!pick(r, v)?.basisRequired));
    addAny(`${a}c2_${c0 + 2}[0]`, `line28.${row}.f`, (r, _t, v) => checkIf(!!pick(r, v)?.notAtRisk));
    const g = `${P2}Table_Line28g-k[0].Row${row}[0].`;
    const n0 = 15 + i * 5;
    addAny(`${g}f2_${n0}[0]`, `line28.${row}.g`, (r, _t, v) => amt(pick(r, v)?.passiveLossAllowed));
    addAny(`${g}f2_${n0 + 1}[0]`, `line28.${row}.h`, (r, _t, v) => amt(pick(r, v)?.passiveIncome));
    addAny(`${g}f2_${n0 + 2}[0]`, `line28.${row}.i`, (r, _t, v) => amt(pick(r, v)?.nonpassiveLoss));
    addAny(`${g}f2_${n0 + 3}[0]`, `line28.${row}.j`, (r, _t, v) => amt(pick(r, v)?.section179));
    addAny(`${g}f2_${n0 + 4}[0]`, `line28.${row}.k`, (r, _t, v) => amt(pick(r, v)?.nonpassiveIncome));
  });
  const has2 = (r: ReturnLines) => !!k1(r)?.partII.length;
  const has3 = (r: ReturnLines) => !!k1(r)?.partIII.length;
  // Column totals are left blank when zero (lines 30, 32, 35, 37 and 41 always print).
  const tot = (key: string, field: string, v: (r: ReturnLines) => number, when: (r: ReturnLines) => boolean, always = false) =>
    addFirst(`${P2}${field}[0]`, key, (r) => (when(r) && (always || v(r) !== 0) ? money(v(r)) : BLANK));
  tot("line29a.h", "f2_36", (r) => k1(r)!.line29a.h, has2);
  tot("line29a.k", "f2_39", (r) => k1(r)!.line29a.k, has2);
  tot("line29b.g", "f2_40", (r) => k1(r)!.line29b.g, has2);
  tot("line29b.i", "f2_42", (r) => k1(r)!.line29b.i, has2);
  tot("line29b.j", "f2_43", (r) => k1(r)!.line29b.j, has2);
  tot("line30", "f2_45", (r) => k1(r)!.line30, has2, true);
  tot("line31", "f2_46", (r) => k1(r)!.line31, has2);
  tot("line32", "f2_47", (r) => k1(r)!.line32, has2, true);
  ["A", "B"].forEach((row, i) => {
    const pick = (r: ReturnLines, view: FakeTaxpayer) => k1(r)?.partIII[copyOf(view) * 2 + i];
    addAny(`${P2}Table_Line33a-b[0].Row${row}[0].f2_${48 + i * 2}[0]`, `line33.${row}.a`, (r, _t, v) => pick(r, v)?.name ?? BLANK, true);
    addAny(`${P2}Table_Line33a-b[0].Row${row}[0].f2_${49 + i * 2}[0]`, `line33.${row}.b`, (r, _t, v) => pick(r, v)?.ein ?? BLANK, true);
    const c = `${P2}Table_Line33c-f[0].Row${row}[0].`, n0 = 52 + i * 4;
    addAny(`${c}f2_${n0}[0]`, `line33.${row}.c`, (r, _t, v) => amt(pick(r, v)?.passiveLossAllowed));
    addAny(`${c}f2_${n0 + 1}[0]`, `line33.${row}.d`, (r, _t, v) => amt(pick(r, v)?.passiveIncome));
    addAny(`${c}f2_${n0 + 2}[0]`, `line33.${row}.e`, (r, _t, v) => amt(pick(r, v)?.nonpassiveLoss));
    addAny(`${c}f2_${n0 + 3}[0]`, `line33.${row}.f`, (r, _t, v) => amt(pick(r, v)?.otherIncome));
  });
  tot("line34a.d", "f2_61", (r) => k1(r)!.line34a.d, has3);
  tot("line34a.f", "f2_63", (r) => k1(r)!.line34a.f, has3);
  tot("line34b.c", "f2_64", (r) => k1(r)!.line34b.c, has3);
  tot("line34b.e", "f2_66", (r) => k1(r)!.line34b.e, has3);
  tot("line35", "f2_68", (r) => k1(r)!.line35, has3, true);
  tot("line36", "f2_69", (r) => k1(r)!.line36, has3);
  tot("line37", "f2_70", (r) => k1(r)!.line37, has3, true);
  // Line 41 = 26 + 32 + 37 + 39 + 40 → Schedule 1 line 5 (filled only with Parts II–V; otherwise line 26 goes there).
  tot("line41", "f2_78", (r) => r.schedule1.rentalIncome, (r) => !!k1(r), true);
}

export const SCHEDULE_A_E_MAPS: FieldMap[] = [2023, 2024, 2025].flatMap((y) => [scheduleA(y), scheduleE(y)]);

// ── Form 8582 ─────────────────────────────────────────────────────────────────

const ratio = (n: number) => n.toFixed(4);

/**
 * Form 8582 (2025 layout). Part I–III lines; Part IV one row per line-1 activity (rental
 * real estate with active participation) and Part V one per line-2 activity (other passive
 * activities), up to 5 each; nonpassive Schedule E columns aren't listed. Part VI (line-1
 * losses) only when Part II line 9 has an amount; Parts VII/VIII (every passive loss) only
 * when some loss is unallowed. Part IX for a K-1 rental activity whose § 1231 gain or loss is on Form 4797
 * (one activity; a second is reported unsupported by computeReturn), which Parts VII and VIII then point to.
 */
function form8582_2025(): FieldMap {
  const P1 = "topmostSubform[0].Page1[0].";
  const P2 = "topmostSubform[0].Page2[0].";
  const { add: addAny, build } = builder("f8582", 2025);
  // Parts I–III and every total go on the first copy only; continuation copies carry worksheet rows 6–10, 11–15, …
  const off = (v: FakeTaxpayer) => 5 * (v.document?.form8582Copy ?? 0);
  const add = (name: string, key: string, value: Value, text = false) =>
    addAny(name, key, (r, t, view) => { const v = value(r, t, view); return off(view) === 0 ? v : v === "Yes" || v === OFF ? OFF : BLANK; }, text);
  const f = (r: ReturnLines) => r.form8582;
  const live = (r: ReturnLines) => !!f(r)?.required;
  const limited = (r: ReturnLines) => live(r) && f(r)!.line3 < 0;
  const amt = (pick: (x: NonNullable<ReturnLines["form8582"]>) => number | undefined, when = live) => (r: ReturnLines) =>
    (when(r) && pick(f(r)!) != null ? money(pick(f(r)!)!) : BLANK);
  const n1 = (n: number) => `${P1}f1_${String(n).padStart(2, "0")}[0]`;
  const n2 = (n: number) => `${P2}f2_${String(n).padStart(2, "0")}[0]`;
  // Activities after the Schedule E rental columns are K-1 activities (r.k1.activities, same order).
  const k1Activity = (r: ReturnLines, i: number) => {
    const a = r.k1?.activities[i - (r.scheduleE?.columns.length ?? 0)];
    return a ? { a, k: r.k1!.k1s[a.k1] } : undefined;
  };
  const name = (r: ReturnLines, i: number) => {
    const k1 = k1Activity(r, i);
    if (k1) return `${k1.k.entityName}${k1.a.kind === "rental" ? " (rental real estate)" : ""}`;
    const c = r.scheduleE?.columns[i];
    if (!c) return BLANK;
    return c.property.propertyType === 6 ? `Royalties${c.property.address ? `: ${c.property.address.split(",")[0]}` : ""}` : `Rental: ${c.property.address.split(",")[0]}`;
  };
  // Schedule E line 22 isn't completed for royalty properties (their result stays on line 21).
  const formLine = (r: ReturnLines, i: number) => {
    const k1 = k1Activity(r, i);
    if (r.form8582?.partIX?.some((x) => x.activity === i)) return "See Part IX";
    if (k1 && k1.a.kind === "rental" && k1.a.net >= 0 && (k1.k.section1231Gain ?? 0) < 0) return "Form 4797, line 2";
    if (k1) return k1.k.type === "trust" ? "Sch E, line 33" : "Sch E, line 28";
    return r.scheduleE?.columns[i]?.property.propertyType === 6 ? "Sch E, line 21" : "Sch E, line 22";
  };
  const listed = (r: ReturnLines, cls: "line1" | "line2") => (f(r)?.activities ?? []).map((a, i) => ({ ...a, i })).filter((a) => a.cls === cls);
  const losses = (r: ReturnLines) => (f(r)?.activities ?? []).map((a, i) => ({ ...a, i })).filter((a) => a.cls !== "nonpassive" && a.loss > 0);
  const line1Losses = (r: ReturnLines) => losses(r).filter((a) => a.cls === "line1");

  addAny(n1(1), "names", (_r, t) => namesOnReturn(t));
  addAny(n1(2), "ssn", (_r, t) => (_r.form8582?.required ? t.ssn : BLANK), true);   // "Identifying number" (typed as an amount)
  add(n1(3), "line1a", amt((x) => x.line1a || undefined));
  add(n1(4), "line1b", amt((x) => (x.line1b ? -x.line1b : undefined)));   // printed in parentheses
  add(n1(5), "line1c", () => BLANK);
  add(n1(6), "line1d", amt((x) => x.line1d));
  add(n1(7), "line2a", amt((x) => x.line2a || undefined));
  add(n1(8), "line2b", amt((x) => (x.line2b ? -x.line2b : undefined)));
  add(n1(9), "line2c", () => BLANK);
  add(n1(10), "line2d", amt((x) => (x.line2a || x.line2b ? x.line2d : undefined)));
  add(n1(11), "line3", amt((x) => x.line3));
  add(n1(12), "line4", amt((x) => x.partII?.line4, limited));
  add(n1(13), "line5", amt((x) => x.partII?.line5, limited));
  add(n1(14), "line6", amt((x) => x.partII?.line6, limited));
  add(n1(15), "line7", amt((x) => x.partII?.line7, limited));
  add(n1(16), "line8", amt((x) => x.partII?.line8, limited));
  add(n1(17), "line9", amt((x) => x.partII?.line9, limited));
  add(n1(18), "line10", amt((x) => x.line10, limited));
  add(n1(19), "line11", amt((x) => x.line11, limited));

  // Part IV: rentals with active participation (line 1).
  for (let r = 0; r < 5; r++) {
    const base = 20 + 6 * r;
    const row = `${P1}Table_Part4[0].Row${r + 1}[0].`;
    const act = (x: ReturnLines, v: FakeTaxpayer) => (live(x) ? listed(x, "line1")[off(v) + r] : undefined);
    addAny(`${row}f1_${base}[0]`, `partIV.${r + 1}.name`, (x, _t, v) => (act(x, v) ? name(x, act(x, v)!.i) : BLANK), true);
    addAny(`${row}f1_${base + 1}[0]`, `partIV.${r + 1}.a`, (x, _t, v) => (act(x, v) && act(x, v)!.net > 0 ? money(act(x, v)!.net) : BLANK));
    addAny(`${row}f1_${base + 2}[0]`, `partIV.${r + 1}.b`, (x, _t, v) => (act(x, v) && act(x, v)!.net < 0 ? money(-act(x, v)!.net) : BLANK));
    addAny(`${row}f1_${base + 3}[0]`, `partIV.${r + 1}.c`, () => BLANK);
    addAny(`${row}f1_${base + 4}[0]`, `partIV.${r + 1}.d`, (x, _t, v) => (act(x, v) && act(x, v)!.net > 0 ? money(act(x, v)!.net) : BLANK));
    addAny(`${row}f1_${base + 5}[0]`, `partIV.${r + 1}.e`, (x, _t, v) => (act(x, v) && act(x, v)!.net < 0 ? money(-act(x, v)!.net) : BLANK));
  }
  const tot = `${P1}Table_Part4[0].Row6[0].`;
  add(`${tot}f1_50[0]`, "partIV.total.a", amt((x) => x.line1a || undefined));
  add(`${tot}f1_51[0]`, "partIV.total.b", amt((x) => (x.line1b ? -x.line1b : undefined)));
  add(`${tot}f1_52[0]`, "partIV.total.c", () => BLANK);
  add(`${tot}f1_53[0]`, "partIV.total.d", amt((x) => x.line1a || undefined));
  add(`${tot}f1_54[0]`, "partIV.total.e", amt((x) => (x.line1b ? -x.line1b : undefined)));
  // Part V: all other passive activities (line 2), the same columns as Part IV.
  for (let r = 0; r < 5; r++) {
    const row = `${P2}Table_Part5[0].Row${r + 1}[0].`;
    const n = (k: number) => `${row}f2_${String(1 + 6 * r + k).padStart(2, "0")}[0]`;
    const act = (x: ReturnLines, v: FakeTaxpayer) => (live(x) ? listed(x, "line2")[off(v) + r] : undefined);
    addAny(n(0), `partV.${r + 1}.name`, (x, _t, v) => (act(x, v) ? name(x, act(x, v)!.i) : BLANK), true);
    addAny(n(1), `partV.${r + 1}.a`, (x, _t, v) => (act(x, v) && act(x, v)!.net > 0 ? money(act(x, v)!.net) : BLANK));
    addAny(n(2), `partV.${r + 1}.b`, (x, _t, v) => (act(x, v) && act(x, v)!.net < 0 ? money(-act(x, v)!.net) : BLANK));
    addAny(n(3), `partV.${r + 1}.c`, () => BLANK);
    addAny(n(4), `partV.${r + 1}.d`, (x, _t, v) => (act(x, v) && act(x, v)!.net > 0 ? money(act(x, v)!.net) : BLANK));
    addAny(n(5), `partV.${r + 1}.e`, (x, _t, v) => (act(x, v) && act(x, v)!.net < 0 ? money(-act(x, v)!.net) : BLANK));
  }
  const tot5 = `${P2}Table_Part5[0].Total[0].`;
  const any2 = (x: ReturnLines) => live(x) && listed(x, "line2").length > 0;
  add(`${tot5}f2_31[0]`, "partV.total.a", (x) => (any2(x) ? money(f(x)!.line2a) : BLANK));
  add(`${tot5}f2_32[0]`, "partV.total.b", (x) => (any2(x) ? money(-f(x)!.line2b) : BLANK));
  add(`${tot5}f2_33[0]`, "partV.total.c", () => BLANK);
  add(`${tot5}f2_34[0]`, "partV.total.d", (x) => (any2(x) ? money(f(x)!.line2a) : BLANK));
  add(`${tot5}f2_35[0]`, "partV.total.e", (x) => (any2(x) ? money(-f(x)!.line2b) : BLANK));

  // Part VI: special allowance by loss (only when line 9 has an amount).
  const partVI = (x: ReturnLines) => limited(x) && !!f(x)!.partII?.line9;
  for (let r = 0; r < 5; r++) {
    const base = 36 + 6 * r;
    const row = `${P2}Table_Part6[0].Row${r + 1}[0].`;
    const a = (x: ReturnLines, v: FakeTaxpayer) => (partVI(x) ? line1Losses(x)[off(v) + r] : undefined);
    addAny(`${row}f2_${base}[0]`, `partVI.${r + 1}.name`, (x, _t, v) => (a(x, v) ? name(x, a(x, v)!.i) : BLANK), true);
    addAny(`${row}f2_${base + 1}[0]`, `partVI.${r + 1}.form`, (x, _t, v) => (a(x, v) ? formLine(x, a(x, v)!.i) : BLANK), true);
    addAny(`${row}f2_${base + 2}[0]`, `partVI.${r + 1}.a`, (x, _t, v) => (a(x, v) ? money(a(x, v)!.loss) : BLANK));
    addAny(`${row}f2_${base + 3}[0]`, `partVI.${r + 1}.b`, (x, _t, v) => (a(x, v) ? ratio(a(x, v)!.ratio) : BLANK), true);
    addAny(`${row}f2_${base + 4}[0]`, `partVI.${r + 1}.c`, (x, _t, v) => (a(x, v) ? money(a(x, v)!.specialAllowance) : BLANK));
    addAny(`${row}f2_${base + 5}[0]`, `partVI.${r + 1}.d`, (x, _t, v) => (a(x, v) ? money(a(x, v)!.afterAllowance) : BLANK));
  }
  const s = (x: ReturnLines, k: "loss" | "specialAllowance" | "afterAllowance" | "unallowed" | "allowed") =>
    losses(x).reduce((t, a) => t + a[k], 0);
  const s1 = (x: ReturnLines, k: "loss" | "specialAllowance" | "afterAllowance") => line1Losses(x).reduce((t, a) => t + a[k], 0);
  add(n2(66), "partVI.total.a", (x) => (partVI(x) ? money(s1(x, "loss")) : BLANK));
  add(n2(67), "partVI.total.ratio", () => BLANK, true);
  add(n2(68), "partVI.total.c", (x) => (partVI(x) ? money(s1(x, "specialAllowance")) : BLANK));
  add(n2(69), "partVI.total.d", (x) => (partVI(x) ? money(s1(x, "afterAllowance")) : BLANK));

  // Parts VII / VIII: unallowed and allowed losses (when some loss is unallowed).
  const partVII = (x: ReturnLines) => limited(x) && f(x)!.unallowedCarryforward > 0;
  const afterTotal = (x: ReturnLines) => s(x, "afterAllowance");
  for (let r = 0; r < 5; r++) {
    const a = (x: ReturnLines, v: FakeTaxpayer) => (partVII(x) ? losses(x)[off(v) + r] : undefined);
    const row7 = `${P2}Table_Part7[0].Row${r + 1}[0].`;
    const b7 = 70 + 5 * r;
    addAny(`${row7}f2_${b7}[0]`, `partVII.${r + 1}.name`, (x, _t, v) => (a(x, v) ? name(x, a(x, v)!.i) : BLANK), true);
    addAny(`${row7}f2_${b7 + 1}[0]`, `partVII.${r + 1}.form`, (x, _t, v) => (a(x, v) ? formLine(x, a(x, v)!.i) : BLANK), true);
    addAny(`${row7}f2_${b7 + 2}[0]`, `partVII.${r + 1}.a`, (x, _t, v) => (a(x, v) ? money(a(x, v)!.afterAllowance) : BLANK));
    addAny(`${row7}f2_${b7 + 3}[0]`, `partVII.${r + 1}.b`, (x, _t, v) => (a(x, v) ? ratio(afterTotal(x) ? a(x, v)!.afterAllowance / afterTotal(x) : 0) : BLANK), true);
    addAny(`${row7}f2_${b7 + 4}[0]`, `partVII.${r + 1}.c`, (x, _t, v) => (a(x, v) ? money(a(x, v)!.unallowed) : BLANK));
    const row8 = `${P2}Table_PartVIII[0].Row${r + 1}[0].`;
    const b8 = 98 + 5 * r;
    addAny(`${row8}f2_${b8}[0]`, `partVIII.${r + 1}.name`, (x, _t, v) => (a(x, v) ? name(x, a(x, v)!.i) : BLANK), true);
    addAny(`${row8}f2_${b8 + 1}[0]`, `partVIII.${r + 1}.form`, (x, _t, v) => (a(x, v) ? formLine(x, a(x, v)!.i) : BLANK), true);
    addAny(`${row8}f2_${b8 + 2}[0]`, `partVIII.${r + 1}.a`, (x, _t, v) => (a(x, v) ? money(a(x, v)!.loss) : BLANK));
    addAny(`${row8}f2_${b8 + 3}[0]`, `partVIII.${r + 1}.b`, (x, _t, v) => (a(x, v) ? money(a(x, v)!.unallowed) : BLANK));
    addAny(`${row8}f2_${b8 + 4}[0]`, `partVIII.${r + 1}.c`, (x, _t, v) => (a(x, v) ? money(a(x, v)!.allowed) : BLANK));
  }
  add(n2(95), "partVII.total.a", (x) => (partVII(x) ? money(afterTotal(x)) : BLANK));
  add(n2(96), "partVII.total.ratio", () => BLANK, true);
  add(n2(97), "partVII.total.c", (x) => (partVII(x) ? money(s(x, "unallowed")) : BLANK));
  // Part IX: one activity reported on two or more forms (a K-1 rental and its § 1231 gain or loss), a block
  // per form: lines 1a (loss), 1b (income) and 1c in column (a) and (b), then (c) ratio, (d) unallowed and
  // (e) allowed; totals below. On the first copy only.
  const P3 = "topmostSubform[0].Page3[0].";
  const ix = (x: ReturnLines) => (live(x) ? f(x)!.partIX?.[0] : undefined);
  add(`${P3}f3_01[0]`, "partIX.name", (x) => (ix(x) ? name(x, ix(x)!.activity) : BLANK), true);
  for (let b = 0; b < 3; b++) {
    const box = `${P3}Form${b + 1}_NotATable[0].`;
    const n = (k: number) => `f3_${String(2 + 7 * b + k).padStart(2, "0")}[0]`;
    const row = (x: ReturnLines) => ix(x)?.rows[b];
    const val = (pick: (r: NonNullable<ReturnType<typeof row>>) => string) => (x: ReturnLines) => (row(x) ? pick(row(x)!) : BLANK);
    add(`${box}Form${b + 1}_ReadOrder[0].${n(0)}`, `partIX.${b + 1}.form`, val((r) => r.form), true);
    add(`${box}${n(1)}`, `partIX.${b + 1}.1a`, val((r) => (r.loss ? money(r.loss) : BLANK)));
    add(`${box}${n(2)}`, `partIX.${b + 1}.1b`, val((r) => (r.income ? money(r.income) : BLANK)));
    add(`${box}${n(3)}`, `partIX.${b + 1}.1c`, val((r) => money(r.net)));
    add(`${box}${n(4)}`, `partIX.${b + 1}.ratio`, val((r) => ratio(r.ratio)), true);
    add(`${box}${n(5)}`, `partIX.${b + 1}.unallowed`, val((r) => money(r.unallowed)));
    add(`${box}${n(6)}`, `partIX.${b + 1}.allowed`, val((r) => money(r.allowed)));
  }
  const ixSum = (x: ReturnLines, k: "net" | "unallowed" | "allowed") => (ix(x) ? money(ix(x)!.rows.reduce((a, r) => a + r[k], 0)) : BLANK);
  add(`${P3}f3_23[0]`, "partIX.total.1c", (x) => ixSum(x, "net"));
  add(`${P3}f3_24[0]`, "partIX.total.ratio", () => BLANK, true);
  add(`${P3}f3_25[0]`, "partIX.total.unallowed", (x) => ixSum(x, "unallowed"));
  add(`${P3}f3_26[0]`, "partIX.total.allowed", (x) => ixSum(x, "allowed"));
  add(n2(123), "partVIII.total.a", (x) => (partVII(x) ? money(s(x, "loss")) : BLANK));
  add(n2(124), "partVIII.total.b", (x) => (partVII(x) ? money(s(x, "unallowed")) : BLANK));
  add(n2(125), "partVIII.total.c", (x) => (partVII(x) ? money(s(x, "allowed")) : BLANK));
  return build();
}

/**
 * 2023/2024: the same boxes carry the same short field numbers as 2025 (only the
 * table containers and zero-padding differ), so the 2025 map is translated by
 * short name through the generated index (scripts/gen-field-index.ts).
 */
function form8582ForYear(taxYear: number): FieldMap {
  const base = form8582_2025();
  if (taxYear === 2025) return base;
  const index = F8582_INDEX[taxYear];
  const fields: Record<string, MappedField> = {};
  for (const [name2025, entry] of Object.entries(base.fields)) {
    const target = index[shortFieldName(name2025)];
    if (!target) throw new Error(`Form 8582 ${taxYear}: no field for ${name2025}`);
    fields[target] = entry;
  }
  return { ...base, taxYear, fields };
}

export const FORM_8582_MAPS: FieldMap[] = [2023, 2024, 2025].map(form8582ForYear);
