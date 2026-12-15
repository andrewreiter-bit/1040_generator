/**
 * Schedules K-1 (Forms 1065, 1120-S and 1041) and Form 7203, 2025 PDFs.
 *
 * One K-1 document per K-1 on the return (view.document.k1Index, an index into includedK1s); one
 * Form 7203 per S corporation that needs it (view.document.form7203Index). The K-1 PDFs have no
 * field tooltips, so every field below was placed from its widget position next to the printed
 * label (Part III boxes in the right-hand columns; boxes with codes are code + amount rows filled
 * in order).
 */
import { FakeTaxpayer, ScheduleK1 } from "../faker/taxpayer";
import { computeReturn } from "../tax/compute";
import { Form7203Lines, includedK1s } from "../tax/k1";
import { partnershipFor } from "../entity/partnership";
import { reportsForeign } from "../entity/k2";
import { BLANK, CHECK, FieldMap, MappedField, OFF, checkIf, money } from "./types";

const source = (t: FakeTaxpayer) => t.document?.source ?? t;
const amt = (n: number | undefined) => (!n ? BLANK : money(n));
const pct = (n: number) => (Math.round(n * 1000) / 1000).toFixed(3).replace(/\.?0+$/, "");
/** The K-1 has a § 199A statement (box 20 code Z, box 17 code V, box 14 code I): a trade or business, § 199A dividends or a PTP. */
const has199a = (k: ScheduleK1) => !!k.qbi || !!k.section199aDividends || !!k.ptp;

/** The K-1 this document shows. */
export function k1Of(t: FakeTaxpayer): ScheduleK1 | undefined {
  const i = t.document?.k1Index;
  return i == null ? undefined : includedK1s(source(t))[i];
}

/** Whether this partnership K-1 comes with a Schedule K-3: from the 1065 being filled, or the household's partnership. */
function filesK3(t: FakeTaxpayer): boolean {
  if (!reportsForeign(source(t).taxYear)) return false;
  const c = t.document?.partnership ?? (t.document?.k1Index == null ? undefined : partnershipFor(source(t), t.document.k1Index));
  return !!c?.foreign && "k2" in c.foreign;
}

/** Indexes (into includedK1s) of the return's K-1s of one type. */
export function k1Indexes(t: FakeTaxpayer, type: ScheduleK1["type"]): number[] {
  return includedK1s(t).map((k, i) => (k.type === type ? i : -1)).filter((i) => i >= 0);
}

/** The owner's name, identifying number and address block for Part II. */
function ownerBlock(t: FakeTaxpayer, k: ScheduleK1) {
  const s = source(t);
  const spouse = k.owner === "spouse";
  const name = spouse ? `${s.spouseFirstName ?? ""} ${s.spouseLastName ?? s.lastName}` : `${s.firstName} ${s.middleInitial ? s.middleInitial + " " : ""}${s.lastName}`;
  return {
    tin: (spouse ? s.spouseSSN : s.ssn) ?? "",
    block: `${name.replace(/\s+/g, " ").trim()}\n${s.streetAddress}\n${s.city}, ${s.state} ${s.zipCode}`,
  };
}

/** "Name\nstreet\ncity, ST zip" from "street, City, ST zip". */
const entityBlock = (k: ScheduleK1) => {
  const [street, ...rest] = k.entityAddress.split(", ");
  return `${k.entityName}\n${street}\n${rest.join(", ")}`;
};

/** A code whose amounts are on the attached statement (§ 199A information): the box reads "STMT". */
const STMT = Number.NaN;
type CodeEntry = { code: string; amount: number };
/** Fill a box's code / amount rows in order. */
function codeRows(add: (name: string, key: string, v: (k: ScheduleK1) => string, text?: boolean) => void, box: string,
  rows: Array<[string, string]>, entries: (k: ScheduleK1) => CodeEntry[]) {
  rows.forEach(([code, amount], i) => {
    add(code, `box${box}.${i + 1}.code`, (k) => entries(k)[i]?.code ?? BLANK, true);
    add(amount, `box${box}.${i + 1}.amount`, (k) => (entries(k)[i] ? (Number.isNaN(entries(k)[i].amount) ? "STMT" : money(entries(k)[i].amount)) : BLANK), true);
  });
}
const nonzero = (xs: CodeEntry[]) => xs.filter((e) => e.amount !== 0);   // keeps STMT (NaN) rows

function k1Builder(formId: string) {
  const fields: Record<string, MappedField> = {};
  const add = (name: string, key: string, value: (k: ScheduleK1, t: FakeTaxpayer) => string, text = false) => {
    fields[name] = { key, value: (t) => { const k = k1Of(t); return k ? value(k, t) : BLANK; }, ...(text ? { text } : {}) };
  };
  return { add, build: (): FieldMap => ({ formId, taxYear: 2025, strict: true, fields }) };
}

// ── Schedule K-1 (Form 1065) ─────────────────────────────────────────────────

function k1_1065(): FieldMap {
  const P = "topmostSubform[0].Page1[0].";
  const L = `${P}LeftCol[0].`, R1 = `${P}RightCol[0].RightCol1[0].`, R2 = `${P}RightCol[0].RightCol2[0].`;
  const { add, build } = k1Builder("f1065sk1");
  const box = (n: string, field: string, v: (k: ScheduleK1) => number) => add(`${R1}${field}[0]`, `box${n}`, (k) => amt(v(k)));
  const gp = (k: ScheduleK1) => k.guaranteedPayments;
  box("1", "f1_34", (k) => k.ordinaryIncome);
  box("2", "f1_35", (k) => k.rentalRealEstate);
  box("4a", "f1_37", gp);
  box("4c", "f1_39", gp);
  box("5", "f1_40", (k) => k.interest);
  box("6a", "f1_41", (k) => k.ordinaryDividends);
  box("6b", "f1_42", (k) => k.qualifiedDividends);
  box("8", "f1_45", (k) => k.shortTermGain);
  box("9a", "f1_46", (k) => k.longTermGain);
  box("9c", "f1_48", (k) => k.unrecaptured1250Gain ?? 0);
  box("10", "f1_49", (k) => k.section1231Gain ?? 0);
  const addC = (name: string, key: string, v: (k: ScheduleK1) => string, text = false) => add(name, key, (k) => v(k), text);
  codeRows(addC, "13", [[`${R1}Line13[0]`, `${R1}f1_55[0]`], [`${R1}f1_56[0]`, `${R1}f1_57[0]`], [`${R1}f1_58[0]`, `${R1}f1_59[0]`]],
    (k) => nonzero([{ code: "A", amount: k.charitableCash }, { code: "H", amount: k.investmentInterest }]));
  codeRows(addC, "14", [[`${R2}Line14[0]`, `${R2}f1_60[0]`], [`${R2}f1_61[0]`, `${R2}f1_62[0]`]],
    (k) => nonzero([{ code: "A", amount: k.selfEmploymentEarnings }]));
  codeRows(addC, "19", [[`${R2}Line19[0]`, `${R2}f1_89[0]`], [`${R2}f1_90[0]`, `${R2}f1_91[0]`]],
    (k) => nonzero([{ code: "A", amount: k.distributions }]));
  codeRows(addC, "20", [[`${R2}Line20[0]`, `${R2}f1_92[0]`], [`${R2}f1_93[0]`, `${R2}f1_94[0]`], [`${R2}f1_95[0]`, `${R2}f1_96[0]`], [`${R2}f1_97[0]`, `${R2}f1_98[0]`]],
    // Code AB: the § 751 gain on PTP units sold (their sales schedule is a statement).
    (k) => [...(has199a(k) ? [{ code: "Z", amount: STMT }] : []), ...(k.ptpSale ? [{ code: "AB", amount: k.ptpSale.section751Gain }] : [])]);
  add(`${R2}f1_66[0]`, "box21", (k) => amt(k.foreignTaxPaid));
  // Schedule K-3 attached: the partnership files Schedules K-2 and K-3 (src/entity/k2.ts).
  add(`${R2}c1_12[0]`, "box16.k3", (_k, t) => checkIf(filesK3(t)));
  add(`${P}RightCol[0].c1_13[0]`, "box22", () => OFF);
  add(`${P}RightCol[0].c1_14[0]`, "box23", () => OFF);
  add(`${P}Pg1Header[0].c1_1[0]`, "finalK1", (k) => checkIf(!!k.finalK1));
  add(`${P}Pg1Header[0].c1_2[0]`, "amendedK1", () => OFF);
  // Part I
  add(`${L}f1_6[0]`, "A.ein", (k) => k.ein, true);
  add(`${L}f1_7[0]`, "B.partnership", (k) => entityBlock(k), true);
  add(`${L}f1_8[0]`, "C.irsCenter", () => "e-file", true);
  add(`${L}c1_3[0]`, "D.ptp", (k) => checkIf(!!k.ptp));
  // Part II
  add(`${L}f1_9[0]`, "E.tin", (k, t) => ownerBlock(t, k).tin, true);
  add(`${L}f1_10[0]`, "F.partner", (k, t) => ownerBlock(t, k).block, true);
  add(`${L}c1_4[0]`, "G.general", (k) => checkIf(!!k.generalPartner));
  add(`${L}c1_4[1]`, "G.limited", (k) => checkIf(!k.generalPartner));
  add(`${L}c1_5[0]`, "H1.domestic", () => CHECK);
  add(`${L}c1_5[1]`, "H1.foreign", () => OFF);
  add(`${L}f1_13[0]`, "I1.entityType", () => "Individual", true);
  for (const [row, a, b] of [["Profit", "f1_14", "f1_15"], ["Loss", "f1_16", "f1_17"], ["Capital", "f1_18", "f1_19"]] as const) {
    add(`${L}LineJTable[0].${row}[0].${a}[0]`, `J.${row.toLowerCase()}.beginning`, (k) => pct(k.ownershipPct), true);
    add(`${L}LineJTable[0].${row}[0].${b}[0]`, `J.${row.toLowerCase()}.ending`, (k) => pct(k.ownershipPctEnding ?? k.ownershipPct), true);
  }
  // "Check if decrease is due to": the partner sold units (a PTP sale); never an exchange.
  add(`${L}c1_8[0]`, "J.decrease.sale", (k) => checkIf(!!k.ptpSale));
  add(`${L}c1_8[1]`, "J.decrease.exchange", () => OFF);
  const K = `${L}LineK1Table[0].LineK1Table[0].`;
  for (const [row, a, b, key] of [
    ["Nonrecourse", "f1_20", "f1_21", "nonrecourse"], ["QualifiedNonrecourse", "f1_22", "f1_23", "qualifiedNonrecourse"], ["Recourse", "f1_24", "f1_25", "recourse"],
  ] as const) {
    add(`${K}${row}[0].${a}[0]`, `K1.${row}.beginning`, (k) => amt(k.liabilities?.[key]));
    // Units sold: the end-of-year share is what's left (none when every unit was sold, printed as 0 then).
    add(`${K}${row}[0].${b}[0]`, `K1.${row}.ending`, (k) => (k.liabilitiesEnding && k.liabilities?.[key] ? money(k.liabilitiesEnding[key]) : amt(k.liabilities?.[key])));
  }
  const LT = `${L}LIneLTable[0].LineLTable[0].`;
  const ca = (k: ScheduleK1) => k.capitalAccount;
  add(`${LT}Row1[0].f1_26[0]`, "L.beginning", (k) => (ca(k) ? money(ca(k)!.beginning) : BLANK));
  add(`${LT}Row2[0].f1_27[0]`, "L.contributed", (k) => amt(ca(k)?.contributed));
  add(`${LT}Row3[0].f1_28[0]`, "L.currentYear", (k) => (ca(k) ? money(ca(k)!.currentYear) : BLANK));
  add(`${LT}Row4[0].f1_29[0]`, "L.other", (k) => amt(ca(k)?.other));
  add(`${LT}Row5[0].f1_30[0]`, "L.withdrawals", (k) => amt(ca(k)?.withdrawals));
  add(`${LT}Row6[0].f1_31[0]`, "L.ending", (k) => (ca(k) ? money(ca(k)!.ending) : BLANK));
  add(`${L}c1_11[0]`, "M.yes", () => OFF);
  add(`${L}c1_11[1]`, "M.no", () => CHECK);
  return build();
}

// ── Schedule K-1 (Form 1120-S) ───────────────────────────────────────────────

function k1_1120s(): FieldMap {
  const P = "topmostSubform[0].Page1[0].";
  const L = `${P}LeftCol[0].`, R1 = `${P}RightCol[0].Lines1-12[0].`, R2 = `${P}RightCol[0].Lines13-17[0].`;
  const { add, build } = k1Builder("f1120ssk1");
  const box = (n: string, field: string, v: (k: ScheduleK1) => number) => add(`${R1}${field}[0]`, `box${n}`, (k) => amt(v(k)));
  box("1", "f1_21", (k) => k.ordinaryIncome);
  box("2", "f1_22", (k) => k.rentalRealEstate);
  box("4", "f1_24", (k) => k.interest);
  box("5a", "f1_25", (k) => k.ordinaryDividends);
  box("5b", "f1_26", (k) => k.qualifiedDividends);
  box("7", "f1_28", (k) => k.shortTermGain);
  box("8a", "f1_29", (k) => k.longTermGain);
  box("8c", "f1_31", (k) => k.unrecaptured1250Gain ?? 0);
  box("9", "f1_32", (k) => k.section1231Gain ?? 0);
  const pair = (base: string, a: number) => [`${base}f1_${a}[0]`, `${base}f1_${a + 1}[0]`] as [string, string];
  const addC = (name: string, key: string, v: (k: ScheduleK1) => string, text = false) => add(name, key, (k) => v(k), text);
  codeRows(addC, "12", [pair(R1, 44), pair(R1, 46), pair(R1, 48)],
    (k) => nonzero([{ code: "A", amount: k.charitableCash }, { code: "H", amount: k.investmentInterest }]));
  codeRows(addC, "16", [pair(R2, 82), pair(R2, 84)], (k) => nonzero([{ code: "D", amount: k.distributions }]));
  codeRows(addC, "17", [pair(R2, 90), pair(R2, 92), pair(R2, 94)], (k) => (has199a(k) ? [{ code: "V", amount: STMT }] : []));
  add(`${R2}c1_03[0]`, "box14.k3", () => OFF);
  add(`${P}RightCol[0].c1_04[0]`, "box18", () => OFF);
  add(`${P}RightCol[0].c1_05[0]`, "box19", () => OFF);
  add(`${P}c1_01[0]`, "finalK1", () => OFF);
  add(`${P}c1_02[0]`, "amendedK1", () => OFF);
  // Part I
  add(`${L}f1_06[0]`, "A.ein", (k) => k.ein, true);
  add(`${L}f1_07[0]`, "B.corporation", (k) => entityBlock(k), true);
  add(`${L}f1_08[0]`, "C.irsCenter", () => "e-file", true);
  // D: the corporation's shares (a round number consistent with the ownership percentage).
  const totalShares = 1000;
  add(`${L}f1_09[0]`, "D.sharesBeginning", () => String(totalShares), true);
  add(`${L}f1_10[0]`, "D.sharesEnd", () => String(totalShares), true);
  // Part II
  add(`${L}f1_11[0]`, "E.tin", (k, t) => ownerBlock(t, k).tin, true);
  add(`${L}f1_12[0]`, "F1.shareholder", (k, t) => ownerBlock(t, k).block, true);
  add(`${L}f1_15[0]`, "F3.entityType", () => "Individual", true);
  add(`${L}f1_16[0]`, "G.allocationPct", (k) => pct(k.ownershipPct), true);
  const shares = (k: ScheduleK1) => String(k.shares ?? Math.round((k.ownershipPct / 100) * totalShares));
  add(`${L}f1_17[0]`, "H.sharesBeginning", (k) => shares(k), true);
  add(`${L}f1_18[0]`, "H.sharesEnd", (k) => shares(k), true);
  return build();
}

// ── Schedule K-1 (Form 1041) ─────────────────────────────────────────────────

function k1_1041(): FieldMap {
  const P = "topmostSubform[0].Page1[0].";
  const L = `${P}LeftCol[0].`, R1 = `${P}RightCol[0].Lines1-10[0].`, R2 = `${P}RightCol[0].Lines11-14[0].`;
  const { add, build } = k1Builder("f1041sk1");
  const box = (n: string, field: string, v: (k: ScheduleK1) => number) => add(`${R1}${field}[0]`, `box${n}`, (k) => amt(v(k)));
  box("1", "f1_12", (k) => k.interest);
  box("2a", "f1_13", (k) => k.ordinaryDividends);
  box("2b", "f1_14", (k) => k.qualifiedDividends);
  box("3", "f1_15", (k) => k.shortTermGain);
  box("4a", "f1_16", (k) => k.longTermGain);
  box("6", "f1_20", (k) => k.ordinaryIncome);
  box("7", "f1_21", (k) => k.rentalRealEstate);
  const pair = (a: number) => [`${R2}f1_${a}[0]`, `${R2}f1_${a + 1}[0]`] as [string, string];
  const addC = (name: string, key: string, v: (k: ScheduleK1) => string, text = false) => add(name, key, (k) => v(k), text);
  codeRows(addC, "14", [pair(56), pair(58), pair(60)],
    (k) => nonzero([{ code: "B", amount: k.foreignTaxPaid }, ...(has199a(k) ? [{ code: "I", amount: STMT }] : [])]));
  add(`${P}PageHeader[0].c1_1[0]`, "finalK1", () => OFF);
  add(`${P}PageHeader[0].c1_1[1]`, "amendedK1", () => OFF);
  // Part I
  add(`${L}f1_6[0]`, "A.ein", (k) => k.ein, true);
  add(`${L}f1_7[0]`, "B.estateOrTrust", (k) => k.entityName, true);
  add(`${L}f1_8[0]`, "C.fiduciary", (k) => {
    const [street, ...rest] = k.entityAddress.split(", ");
    const family = k.entityName.replace(/ (Estate|Family Trust|Irrevocable Trust)$/, "");
    const fiduciary = / Estate$/.test(k.entityName) ? `${family} Estate Services, Executor` : `${family} Trust Co., Trustee`;
    return `${fiduciary}\n${street}\n${rest.join(", ")}`;
  }, true);
  add(`${L}c1_2[0]`, "D.form1041T", () => OFF);
  add(`${L}c1_3[0]`, "E.finalReturn", () => OFF);
  // Part II
  add(`${L}f1_10[0]`, "F.tin", (k, t) => ownerBlock(t, k).tin, true);
  add(`${L}f1_11[0]`, "G.beneficiary", (k, t) => ownerBlock(t, k).block, true);
  add(`${L}c1_4[0]`, "H.domestic", () => CHECK);
  add(`${L}c1_4[1]`, "H.foreign", () => OFF);
  return build();
}

// ── Form 7203 ───────────────────────────────────────────────────────────────

/** The Form 7203 this document shows. */
export function form7203Of(t: FakeTaxpayer): Form7203Lines | undefined {
  const i = t.document?.form7203Index;
  return i == null ? undefined : computeReturn(source(t)).k1?.forms7203[i];
}

function f7203(): FieldMap {
  const P1 = "topmostSubform[0].Page1[0].", P2 = "topmostSubform[0].Page2[0].";
  const fields: Record<string, MappedField> = {};
  const add = (name: string, key: string, value: (f: Form7203Lines, t: FakeTaxpayer) => string, text = false) => {
    fields[name] = { key, value: (t) => { const f = form7203Of(t); return f ? value(f, t) : BLANK; }, ...(text ? { text } : {}) };
  };
  const k1 = (t: FakeTaxpayer, f: Form7203Lines) => includedK1s(source(t))[f.k1];
  add(`${P1}f1_01[0]`, "shareholderName", (f, t) => ownerBlock(t, k1(t, f)).block.split("\n")[0], true);
  add(`${P1}f1_02[0]`, "shareholderTin", (f, t) => ownerBlock(t, k1(t, f)).tin, true);
  add(`${P1}f1_03[0]`, "A.corporation", (f) => f.entityName, true);
  add(`${P1}f1_04[0]`, "B.ein", (f) => f.ein, true);
  add(`${P1}f1_05[0]`, "C.stockBlock", () => BLANK, true);
  ["original", "purchased", "inherited", "gift"].forEach((how, i) => add(`${P1}c1_${i + 1}[0]`, `D.${how}`, (f) => checkIf(f.acquired === how)));
  add(`${P1}c1_5[0]`, "D.other", () => OFF);
  add(`${P1}f1_06[0]`, "D.otherText", () => BLANK, true);
  add(`${P1}c1_6[0]`, "E.election", () => OFF);
  const line = (n: string, field: string, v: (f: Form7203Lines) => number, always = false) =>
    add(`${P1}${field}[0]`, `line${n}`, (f) => (always ? money(v(f)) : amt(v(f))));
  line("1", "f1_07", (f) => f.line1, true);
  line("2", "f1_08", (f) => f.line2);
  line("3a", "f1_09", (f) => f.line3a);
  line("3b", "f1_10", (f) => f.line3b);
  line("3d", "f1_12", (f) => f.line3d);
  line("3e", "f1_13", (f) => f.line3e);
  line("3g", "f1_15", (f) => f.line3g);
  line("3h", "f1_16", (f) => f.line3h);
  line("4", "f1_22", (f) => f.line4, true);
  line("5", "f1_23", (f) => f.line5, true);
  line("6", "f1_24", (f) => f.line6);
  line("7", "f1_25", (f) => f.line7, true);
  line("9", "f1_29", (f) => f.line9);
  line("10", "f1_30", (f) => f.line10, true);
  line("11", "f1_31", (f) => f.line11);
  line("14", "f1_34", (f) => f.line14);
  line("15", "f1_35", (f) => f.line15, true);
  // Part III: column (a) current year, (c) allowed from stock basis.
  const ROW: Record<number, [number, number]> = { 35: [57, 59], 36: [62, 64], 37: [67, 69], 38: [72, 74], 39: [77, 79], 40: [82, 84], 41: [87, 90], 42: [93, 95], 43: [98, 100], 44: [103, 105], 45: [108, 110], 46: [113, 115] };
  for (const [ln, [a, c]] of Object.entries(ROW)) {
    const row = (f: Form7203Lines) => f.partIII.find((p) => p.line === Number(ln));
    add(`${P2}Table_Part3[0].Line${ln}[0].f2_${a}[0]`, `line${ln}.a`, (f) => amt(row(f)?.current));
    add(`${P2}Table_Part3[0].Line${ln}[0].f2_${c}[0]`, `line${ln}.c`, (f) => amt(row(f)?.allowed));
  }
  // Every other line the template would figure by formula (debt basis, Part III columns (b), (d), (e))
  // stays blank: no debt basis or carryovers are modelled.
  const FORMULA_LINES = [
    "Page1[0].f1_22[0]",
    "Page1[0].f1_23[0]",
    "Page1[0].f1_25[0]",
    "Page1[0].f1_29[0]",
    "Page1[0].f1_30[0]",
    "Page1[0].f1_31[0]",
    "Page1[0].f1_34[0]",
    "Page1[0].f1_35[0]",
    "Page1[0].Table_SectionA[0].Line16[0].f2_39[0]",
    "Page1[0].Table_SectionA[0].Line18[0].f1_44[0]",
    "Page1[0].Table_SectionA[0].Line18[0].f1_45[0]",
    "Page1[0].Table_SectionA[0].Line18[0].f1_46[0]",
    "Page1[0].Table_SectionA[0].Line18[0].f1_47[0]",
    "Page1[0].Table_SectionA[0].Line20[0].f1_52[0]",
    "Page1[0].Table_SectionA[0].Line20[0].f1_53[0]",
    "Page1[0].Table_SectionA[0].Line20[0].f1_54[0]",
    "Page1[0].Table_SectionA[0].Line20[0].f1_55[0]",
    "Page2[0].Table_SectionB[0].Line24[0].f2_13[0]",
    "Page2[0].Table_SectionB[0].Line24[0].f2_14[0]",
    "Page2[0].Table_SectionB[0].Line24[0].f2_15[0]",
    "Page2[0].Table_SectionB[0].Line24[0].f2_16[0]",
    "Page2[0].Table_SectionB[0].Line25[0].f2_17[0]",
    "Page2[0].Table_SectionB[0].Line25[0].f2_18[0]",
    "Page2[0].Table_SectionB[0].Line25[0].f2_19[0]",
    "Page2[0].Table_SectionB[0].Line25[0].f2_20[0]",
    "Page2[0].Table_SectionB[0].Line26[0].f2_21[0]",
    "Page2[0].Table_SectionB[0].Line26[0].f2_22[0]",
    "Page2[0].Table_SectionB[0].Line26[0].f2_23[0]",
    "Page2[0].Table_SectionB[0].Line26[0].f2_24[0]",
    "Page2[0].Table_SectionB[0].Line27[0].f2_25[0]",
    "Page2[0].Table_SectionB[0].Line27[0].f2_26[0]",
    "Page2[0].Table_SectionB[0].Line27[0].f2_27[0]",
    "Page2[0].Table_SectionB[0].Line27[0].f2_28[0]",
    "Page2[0].Table_SectionB[0].Line29[0].f2_33[0]",
    "Page2[0].Table_SectionB[0].Line29[0].f2_34[0]",
    "Page2[0].Table_SectionB[0].Line29[0].f2_35[0]",
    "Page2[0].Table_SectionB[0].Line29[0].f2_36[0]",
    "Page2[0].Table_SectionB[0].Line30[0].f2_37[0]",
    "Page2[0].Table_SectionB[0].Line30[0].f2_38[0]",
    "Page2[0].Table_SectionB[0].Line30[0].f2_39[0]",
    "Page2[0].Table_SectionB[0].Line30[0].f2_40[0]",
    "Page2[0].Table_SectionB[0].Line31[0].f2_41[0]",
    "Page2[0].Table_SectionB[0].Line31[0].f2_42[0]",
    "Page2[0].Table_SectionB[0].Line31[0].f2_43[0]",
    "Page2[0].Table_SectionB[0].Line31[0].f2_44[0]",
    "Page2[0].Table_SectionC[0].Line32[0].f2_45[0]",
    "Page2[0].Table_SectionC[0].Line32[0].f2_46[0]",
    "Page2[0].Table_SectionC[0].Line32[0].f2_47[0]",
    "Page2[0].Table_SectionC[0].Line32[0].f2_48[0]",
    "Page2[0].Table_SectionC[0].Line33[0].f2_49[0]",
    "Page2[0].Table_SectionC[0].Line33[0].f2_50[0]",
    "Page2[0].Table_SectionC[0].Line33[0].f2_51[0]",
    "Page2[0].Table_SectionC[0].Line33[0].f2_52[0]",
    "Page2[0].Table_SectionC[0].Line34[0].f2_53[0]",
    "Page2[0].Table_SectionC[0].Line34[0].f2_54[0]",
    "Page2[0].Table_SectionC[0].Line34[0].f2_55[0]",
    "Page2[0].Table_SectionC[0].Line34[0].f2_56[0]",
    "Page2[0].Table_Part3[0].Line47[0].f2_118[0]",
    "Page2[0].Table_Part3[0].Line47[0].f2_119[0]",
    "Page2[0].Table_Part3[0].Line47[0].f2_120[0]",
    "Page2[0].Table_Part3[0].Line47[0].f2_121[0]",
    "Page2[0].Table_Part3[0].Line47[0].f2_122[0]",
  ];
  for (const n of FORMULA_LINES) if (!fields[`topmostSubform[0].${n}`]) fields[`topmostSubform[0].${n}`] = { key: `blank.${n}`, value: () => BLANK };
  add(`${P2}Table_Part3[0].Line47[0].f2_118[0]`, "line47.a", (f) => amt(f.line47.current));
  add(`${P2}Table_Part3[0].Line47[0].f2_120[0]`, "line47.c", (f) => amt(f.line47.allowed));
  return { formId: "f7203", taxYear: 2025, strict: true, fields };
}

export const K1_MAPS: FieldMap[] = [k1_1065(), k1_1120s(), k1_1041(), f7203()];
