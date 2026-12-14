/**
 * Schedules 1, 2, 3 and Forms 8995, 8959, 8960 field maps, 2023–2025.
 *
 * Field numbering moves between years, so each schedule has a small per-year
 * table of the fields it writes (names checked against each year's template
 * labels). Forms 8959 and 8960 keep identical field names in all three years.
 *
 * Only the lines the engine models are written; every other line is blank
 * (including subtotal lines the PDFs would otherwise compute as 0.00).
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import { computeReturn, ReturnLines } from "../tax/compute";
import { namesOnReturn } from "../tax/household";
import { BLANK, FieldMap, MappedField, OFF, checkIf, money } from "./types";
import { personSsn } from "./business";

const source = (t: FakeTaxpayer) => t.document?.source ?? t;
const r = (t: FakeTaxpayer) => computeReturn(source(t));
const moneyOrBlank = (n: number | undefined) => (n == null || n === 0 ? BLANK : money(n));

type Value = (r: ReturnLines, t: FakeTaxpayer) => string;

function mapBuilder(formId: string, taxYear: number) {
  const fields: Record<string, MappedField> = {};
  const add = (name: string, key: string, value: Value, text = false) => {
    fields[name] = { key, value: (t) => value(r(t), source(t)), ...(text ? { text } : {}) };
  };
  return { add, build: (): FieldMap => ({ formId, taxYear, strict: true, fields }) };
}

const names: Value = (_r, t) => namesOnReturn(t);
const ssn: Value = (_r, t) => t.ssn;

interface Schedule1Layout {
  root: string;
  line3: string; line5: string; line7: string; line8b: string; line8f: string; line8g: string; line8zType: string; line8z: string; line9: string; line10: string; line13: string;
  /** 2025 only: "repaid" checkbox and amount beside line 7. */
  repaidBox?: string; repaidAmount?: string;
  /** 2025 only (K-1s are 2025 and later): line 4 and its Form 4797 box. */
  line4?: string; line4Box4797?: string;
  line11: string; line15: string; line17: string; line18: string; line20: string; line21: string; line25: string; line26: string;
}

const S1: Record<number, Schedule1Layout> = {
  2023: { root: "form1[0]", line3: "P1.f1_06", line5: "P1.f1_08", line7: "P1.f1_10", line8b: "P1.f1_12", line8f: "P1.f1_16", line8g: "P1.f1_17", line8zType: "P1.Line8z_ReadOrder[0].f1_32", line8z: "P1.f1_34", line13: "P2.f2_03", line9: "P1.f1_35", line10: "P1.f1_36",
    line11: "P2.f2_01", line15: "P2.f2_05", line17: "P2.f2_07", line18: "P2.f2_08", line20: "P2.f2_12", line21: "P2.f2_13", line25: "P2.f2_30", line26: "P2.f2_31" },
  2024: { root: "form1[0]", line3: "P1.f1_07", line5: "P1.f1_09", line7: "P1.f1_11", line8b: "P1.f1_13", line8f: "P1.f1_17", line8g: "P1.f1_18", line8zType: "P1.Line8z_ReadOrder[0].f1_34", line8z: "P1.f1_36", line13: "P2.f2_03", line9: "P1.f1_37", line10: "P1.f1_38",
    line11: "P2.f2_01", line15: "P2.f2_05", line17: "P2.f2_07", line18: "P2.f2_08", line20: "P2.f2_12", line21: "P2.f2_13", line25: "P2.f2_30", line26: "P2.f2_31" },
  2025: { root: "topmostSubform[0]", line3: "P1.f1_07", line5: "P1.f1_09", line7: "P1.f1_12", line8b: "P1.f1_14", line8f: "P1.f1_18", line8g: "P1.f1_19", line8zType: "P1.Line8z_ReadOrder[0].f1_35", line8z: "P1.f1_36", line13: "P2.f2_03", line9: "P1.f1_37", line10: "P1.f1_38",
    repaidBox: "P1.Line7_ReadOrder[0].c1_3", repaidAmount: "P1.Line7_ReadOrder[0].f1_11", line4: "P1.f1_08", line4Box4797: "P1.c1_1",
    line11: "P2.f2_01", line15: "P2.f2_05", line17: "P2.f2_07", line18: "P2.f2_08", line20: "P2.f2_12", line21: "P2.f2_13", line25: "P2.f2_29", line26: "P2.f2_30" },
};

/** "P1.f1_07" → "<root>.Page1[0].f1_07[0]". */
const fieldIn = (root: string) => (short: string) =>
  `${root}.${short.replace(/^P1\./, "Page1[0].").replace(/^P2\./, "Page2[0].")}[0]`;

function schedule1(taxYear: number): FieldMap {
  const L = S1[taxYear];
  const F = fieldIn(L.root);
  const { add, build } = mapBuilder("f1040s1", taxYear);
  add(F("P1.f1_01"), "names", names);
  add(F("P1.f1_02"), "ssn", ssn);
  add(F(L.line3), "line3", (x) => moneyOrBlank(x.schedule1.businessIncome));
  // Line 4: a net § 1231 loss from Form 4797 (line 18b), with the Form 4797 box checked.
  if (L.line4) add(F(L.line4), "line4", (x) => moneyOrBlank(x.schedule1.otherGains));
  if (L.line4Box4797) add(F(L.line4Box4797), "line4.f4797", (x) => checkIf(x.schedule1.otherGains !== 0));
  add(F(L.line5), "line5", (x) => moneyOrBlank(x.schedule1.rentalIncome));
  if (L.repaidBox && L.repaidAmount) {
    add(F(L.repaidBox), "line7.repaid", (x) => checkIf(x.schedule1.unemploymentRepaid > 0));
    add(F(L.repaidAmount), "line7.repaidAmount", (x) => moneyOrBlank(x.schedule1.unemploymentRepaid));
  }
  // 2023/2024 have no repaid box: line 7 is simply the net amount.
  add(F(L.line7), "line7", (x) => moneyOrBlank(x.schedule1.unemployment));
  add(F(L.line8b), "line8b", (x) => moneyOrBlank(x.schedule1.gamblingWinnings));
  add(F(L.line8f), "line8f", (x) => moneyOrBlank(x.schedule1.hsaDistributions));
  add(F(L.line8g), "line8g", (x) => moneyOrBlank(x.schedule1.alaskaPfd));
  add(F(L.line8zType), "line8z.type", (x) => (x.schedule1.otherIncome8z ? x.schedule1.otherIncome8zType || "Other income" : BLANK));
  add(F(L.line8z), "line8z", (x) => moneyOrBlank(x.schedule1.otherIncome8z));
  add(F(L.line9), "line9", (x) => moneyOrBlank(x.schedule1.otherIncome));
  add(F(L.line10), "line10", (x) => money(x.schedule1.additionalIncome));
  add(F(L.line11), "line11", (x) => moneyOrBlank(x.schedule1.educatorExpenses));
  add(F(L.line13), "line13", (x) => moneyOrBlank(x.schedule1.hsaDeduction));
  add(F(L.line15), "line15", (x) => moneyOrBlank(x.schedule1.seTaxDeduction));
  add(F(L.line17), "line17", (x) => moneyOrBlank(x.schedule1.healthInsurance));
  add(F(L.line18), "line18", (x) => moneyOrBlank(x.schedule1.earlyWithdrawalPenalty));
  add(F(L.line20), "line20", (x) => moneyOrBlank(x.schedule1.iraDeduction));
  add(F(L.line21), "line21", (x) => moneyOrBlank(x.schedule1.studentLoanInterest));
  add(F(L.line25), "line25", () => BLANK);
  add(F(L.line26), "line26", (x) => money(x.schedule1.adjustments));
  return build();
}

interface Schedule2Layout {
  /** Part I: the excess advance PTC repayment line (2023 line 2, 2024+ line 1a), the line 1
   * subtotal (2024+ line 1z, same amount), and line 3. */
  excessAptc: string; partISubtotal?: string; amt: string; line3: string;
  line4: string; line4Boxes: string[];
  line7: string; line8: string; line8Box: string; line11: string; line12: string; line13: string; line17c: string; line18: string; line21: string;
}

const S2: Record<number, Schedule2Layout> = {
  // 2023: line 1 AMT, 2 excess APTC, 3 = 1 + 2.
  2023: { excessAptc: "P1.f1_04", amt: "P1.f1_03", line3: "P1.f1_05", line4: "P1.f1_06", line4Boxes: [],
    line7: "P1.f1_09", line8: "P1.f1_10", line8Box: "P1.Line8_ReadOrder[0].c1_1", line11: "P1.f1_13", line12: "P1.f1_14", line13: "P1.f1_15", line17c: "P2.f2_04", line18: "P2.f2_22", line21: "P2.f2_25" },
  2024: { excessAptc: "P1.Line1a_ReadOrder[0].f1_03", partISubtotal: "P1.f1_11", amt: "P1.f1_12", line3: "P1.f1_13", line4: "P1.f1_14", line4Boxes: [],
    line7: "P1.f1_17", line8: "P1.f1_18", line8Box: "P1.Line8_ReadOrder[0].c1_3", line11: "P1.f1_21", line12: "P1.f1_22", line13: "P1.f1_23", line17c: "P2.f2_04", line18: "P2.f2_22", line21: "P2.f2_25" },
  2025: { excessAptc: "P1.Line1a_ReadOrder[0].f1_03", partISubtotal: "P1.f1_11", amt: "P1.f1_12", line3: "P1.f1_13", line4: "P1.f1_15",
    line4Boxes: ["P1.Line4_ReadOrder[0].c1_3", "P1.Line4_ReadOrder[0].c1_4", "P1.Line4_ReadOrder[0].c1_5"],
    line7: "P1.f1_18", line8: "P1.f1_19", line8Box: "P1.Line8_ReadOrder[0].c1_6", line11: "P1.f1_22", line12: "P1.f1_23", line13: "P1.f1_24", line17c: "P2.f2_04", line18: "P2.f2_21", line21: "P2.f2_24" },
};

function schedule2(taxYear: number): FieldMap {
  const L = S2[taxYear];
  const F = fieldIn("form1[0]");
  const { add, build } = mapBuilder("f1040s2", taxYear);
  add(F("P1.f1_01"), "names", names);
  add(F("P1.f1_02"), "ssn", ssn);
  add(F(L.excessAptc), "excessAptc", (x) => moneyOrBlank(x.excessAdvancePtc));
  if (L.partISubtotal) add(F(L.partISubtotal), "line1z", (x) => moneyOrBlank(x.excessAdvancePtc));
  // AMT: Form 6251 line 11 (2023 line 1, 2024–2025 line 2).
  add(F(L.amt), "amt", (x) => moneyOrBlank(x.alternativeMinimumTax));
  add(F(L.line3), "line3", (x) => moneyOrBlank(x.scheduleTwoPartOne));
  L.line4Boxes.forEach((f, i) => add(F(f), `line4.box${i + 1}`, () => OFF));
  add(F(L.line4), "line4", (x) => moneyOrBlank(x.schedule2.seTax));
  add(F(L.line7), "line7", () => BLANK);
  // Line 8: 10% of code 1 early distributions; the box says Form 5329 isn't required.
  add(F(L.line8), "line8", (x) => moneyOrBlank(x.schedule2.earlyDistributionTax));
  add(F(L.line8Box), "line8.noForm5329", (x) => checkIf(x.schedule2.earlyDistributionTax > 0));
  add(F(L.line11), "line11", (x) => moneyOrBlank(x.schedule2.additionalMedicareTax));
  add(F(L.line12), "line12", (x) => moneyOrBlank(x.schedule2.niit));
  add(F(L.line13), "line13", (x) => moneyOrBlank(x.schedule2.uncollectedTax));
  // Line 17c (HSA additional tax) is the only modelled line 17 item, so line 18 equals it.
  add(F(L.line17c), "line17c", (x) => moneyOrBlank(x.schedule2.hsaAdditionalTax));
  add(F(L.line18), "line18", (x) => moneyOrBlank(x.schedule2.hsaAdditionalTax));
  add(F(L.line21), "line21", (x) => money(x.schedule2.otherTaxes));
  return build();
}

const S3: Record<number, { line2: string; line3: string; line4: string; line9: string; line7: string; line8: string; line11: string; line14: string; line15: string }> = {
  2023: { line2: "P1.f1_04", line3: "P1.f1_05", line4: "P1.f1_06", line9: "P2.f2_01", line7: "P1.f1_25", line8: "P1.f1_26", line11: "P2.f2_03", line14: "P2.f2_16", line15: "P2.f2_17" },
  2024: { line2: "P1.f1_04", line3: "P1.f1_05", line4: "P1.f1_06", line9: "P1.f1_27", line7: "P1.f1_25", line8: "P1.f1_26", line11: "P1.f1_29", line14: "P1.f1_38", line15: "P1.f1_39" },
  2025: { line2: "P1.f1_04", line3: "P1.f1_05", line4: "P1.f1_06", line9: "P1.f1_26", line7: "P1.f1_24", line8: "P1.f1_25", line11: "P1.f1_28", line14: "P1.f1_36", line15: "P1.f1_37" },
};

function schedule3(taxYear: number): FieldMap {
  const L = S3[taxYear];
  const F = fieldIn("topmostSubform[0]");
  const { add, build } = mapBuilder("f1040s3", taxYear);
  add(F("P1.f1_01"), "names", names);
  add(F("P1.f1_02"), "ssn", ssn);
  // Line 1: foreign tax credit without Form 1116 (K-1 foreign taxes, 2025 on).
  if (taxYear >= 2025) add(F("P1.f1_03"), "line1", (x) => moneyOrBlank(x.schedule3.foreignTaxCredit));
  add(F(L.line2), "line2", (x) => moneyOrBlank(x.schedule3.dependentCareCredit));
  add(F(L.line3), "line3", (x) => moneyOrBlank(x.schedule3.educationCredit));
  add(F(L.line4), "line4", (x) => moneyOrBlank(x.schedule3.saversCredit));
  // 6c: adoption credit (Form 8839 line 18, 2025 on); 6d: Schedule R; line 7 totals lines 6a–6z (6c and 6d are modelled).
  if (taxYear >= 2025) add(F("P1.f1_11"), "line6c", (x) => moneyOrBlank(x.schedule3.adoptionCredit));
  add(F("P1.f1_12"), "line6d", (x) => moneyOrBlank(x.schedule3.elderlyCredit));
  add(F(L.line7), "line7", (x) => moneyOrBlank(x.schedule3.elderlyCredit + x.schedule3.adoptionCredit));
  add(F(L.line8), "line8", (x) => moneyOrBlank(x.scheduleThreeCredits));
  add(F(L.line9), "line9", (x) => moneyOrBlank(x.schedule3.netPremiumTaxCredit));
  add(F(L.line11), "line11", (x) => moneyOrBlank(x.schedule3.excessSocialSecurity));
  add(F(L.line14), "line14", () => BLANK);
  add(F(L.line15), "line15", (x) => money(x.schedule3.otherPayments));
  return build();
}

export const FORM_8995_ROWS = 5;

/**
 * Form 8995: 2025 names the line-1 rows Row1i…Row1v with zero-padded fields
 * (f1_01, f1_03 …) and puts line 2 under Line2_ReadOrder; 2023/2024 use
 * Ln1A_Row1…Ln1E_Row5, unpadded f1_1…f1_9 and ReadOrderSubForm. Lines 3–17 match.
 */
function form8995(taxYear: number): FieldMap {
  const P1 = "topmostSubform[0].Page1[0].";
  const y25 = taxYear >= 2025;
  const fn = (n: number) => `f1_${y25 ? String(n).padStart(2, "0") : n}[0]`;
  const { add, build } = mapBuilder("f8995", taxYear);
  const q = (x: ReturnLines) => x.form8995;
  add(`${P1}${fn(1)}`, "names", names);
  add(`${P1}${fn(2)}`, "ssn", ssn);
  const ROW = y25 ? ["Row1i", "Row1ii", "Row1iii", "Row1iv", "Row1v"] : ["Ln1A_Row1", "Ln1B_Row2", "Ln1C_Row3", "Ln1D_Row4", "Ln1E_Row5"];
  for (let i = 0; i < FORM_8995_ROWS; i++) {
    const row = `${P1}Table[0].${ROW[i]}[0].`;
    const n = 3 + i * 3;
    const biz = (x: ReturnLines) => q(x)?.rows[i];
    add(`${row}${fn(n)}`, `line1.${i + 1}.name`, (x) => biz(x)?.name ?? BLANK, true);
    add(`${row}${fn(n + 1)}`, `line1.${i + 1}.tin`, (x) => biz(x)?.tin ?? BLANK, true);
    add(`${row}${fn(n + 2)}`, `line1.${i + 1}.qbi`, (x) => (biz(x) ? money(biz(x)!.qbi) : BLANK));
  }
  add(`${P1}${y25 ? "Line2_ReadOrder" : "ReadOrderSubForm"}[0].f1_18[0]`, "line2", (x) => money(q(x)!.totalQbi));
  add(`${P1}f1_19[0]`, "line3", (x) => moneyOrBlank(q(x)!.priorYearLoss), true);
  add(`${P1}f1_20[0]`, "line4", (x) => money(q(x)!.netQbi));
  add(`${P1}f1_21[0]`, "line5", (x) => money(q(x)!.qbiComponent));
  // Lines 6–9: qualified REIT dividends and PTP income (never an SSTB PTP), blank when there are none.
  const rp = (x: ReturnLines) => !!(q(x)!.reitPtp || q(x)!.reitPtpCarryforward);
  add(`${P1}Line6_ReadOrder[0].f1_22[0]`, "line6", (x) => (rp(x) ? money(q(x)!.reitPtp) : BLANK));
  add(`${P1}f1_23[0]`, "line7", (x) => moneyOrBlank(q(x)!.reitPtpCarryforward), true);
  add(`${P1}f1_24[0]`, "line8", (x) => (rp(x) ? money(q(x)!.reitPtpTotal) : BLANK));
  add(`${P1}f1_25[0]`, "line9", (x) => (rp(x) ? money(q(x)!.reitPtpComponent) : BLANK));
  add(`${P1}f1_26[0]`, "line10", (x) => money(q(x)!.combinedComponent));
  add(`${P1}f1_27[0]`, "line11", (x) => money(q(x)!.taxableIncomeBeforeQbi));
  add(`${P1}f1_28[0]`, "line12", (x) => money(q(x)!.netCapitalGain));
  add(`${P1}f1_29[0]`, "line13", (x) => money(q(x)!.reducedTaxableIncome));
  add(`${P1}f1_30[0]`, "line14", (x) => money(q(x)!.incomeLimitation));
  add(`${P1}f1_31[0]`, "line15", (x) => money(q(x)!.deduction));
  add(`${P1}f1_32[0]`, "line16", (x) => moneyOrBlank(q(x)!.lossCarryforward));
  add(`${P1}f1_33[0]`, "line17", (x) => moneyOrBlank(q(x)!.reitPtpLossCarryforward), true);
  return build();
}

function form8959(taxYear: number): FieldMap {
  const P1 = "topmostSubform[0].Page1[0].";
  const { add, build } = mapBuilder("f8959", taxYear);
  const m = (x: ReturnLines) => x.form8959;
  const f = (n: number) => `${P1}f1_${n}[0]`;
  add(f(1), "names", names);
  add(f(2), "ssn", ssn);
  add(f(3), "line1", (x) => money(m(x).medicareWages));
  add(f(4), "line2", () => BLANK);
  add(f(5), "line3", () => BLANK);
  add(f(6), "line4", (x) => money(m(x).medicareWages));
  add(f(7), "line5", (x) => money(m(x).threshold));
  add(f(8), "line6", (x) => money(m(x).wagesOverThreshold));
  add(f(9), "line7", (x) => money(m(x).wageTax));
  const se = (x: ReturnLines) => x.scheduleSE.some((s) => !s.belowMinimum);
  add(f(10), "line8", (x) => (se(x) ? money(m(x).seIncome) : BLANK));
  add(f(11), "line9", (x) => (se(x) ? money(m(x).threshold) : BLANK));
  add(f(12), "line10", (x) => (se(x) ? money(m(x).medicareWages) : BLANK));
  add(f(13), "line11", (x) => (se(x) ? money(m(x).remainingThreshold) : BLANK));
  add(f(14), "line12", (x) => (se(x) ? money(m(x).seOverThreshold) : BLANK));
  add(f(15), "line13", (x) => (se(x) ? money(m(x).seTax) : BLANK));
  for (const n of [16, 17, 18, 19]) add(f(n), `partIII.f1_${n}`, () => BLANK);   // RRTA: none
  add(f(20), "line18", (x) => money(m(x).totalTax));
  add(f(21), "line19", (x) => money(m(x).medicareWithheld));
  add(f(22), "line20", (x) => money(m(x).medicareWages));
  add(f(23), "line21", (x) => money(m(x).regularMedicareWithheld));
  add(f(24), "line22", (x) => money(m(x).additionalWithheld));
  add(f(25), "line23", () => BLANK);
  add(f(26), "line24", (x) => money(m(x).additionalWithheld));
  return build();
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function form8960(taxYear: number): FieldMap {
  const P1 = "topmostSubform[0].Page1[0].";
  const { add, build } = mapBuilder("f8960", taxYear);
  const m = (x: ReturnLines) => x.form8960;
  const f = (n: number) => `${P1}f1_${n}[0]`;
  add(f(1), "names", names);
  add(f(2), "ssn", ssn);
  for (const n of [1, 2, 3]) add(`${P1}PartI[0].c1_${n}[0]`, `partI.election${n}`, () => OFF);
  add(f(3), "line1", (x) => moneyOrBlank(x.taxableInterest));
  add(f(4), "line2", (x) => moneyOrBlank(x.ordinaryDividends));
  add(f(5), "line3", () => BLANK);                                        // annuities: none
  add(f(6), "line4a", (x) => moneyOrBlank(m(x).rentalIncome));             // rental real estate (Schedule E)
  add(f(7), "line4b", (x) => moneyOrBlank(m(x).rentalAdjustment));      // non-section 1411 trade or business
  add(f(8), "line4c", (x) => moneyOrBlank(m(x).line4c));
  // Line 5a: Form 1040 line 7 plus Schedule 1 line 4 (Form 4797); 5b a real estate professional's rental's § 1231 amount.
  add(f(9), "line5a", (x) => moneyOrBlank(m(x).line5a));
  add(f(10), "line5b", (x) => moneyOrBlank(m(x).line5b));
  add(f(11), "line5c", () => BLANK);
  add(f(12), "line5d", (x) => moneyOrBlank(m(x).line5d));
  add(f(13), "line6", () => BLANK);
  add(f(14), "line7", () => BLANK);
  add(f(15), "line8", (x) => money(x.taxableInterest + x.ordinaryDividends + m(x).line4c + m(x).line5d));
  add(f(16), "line9a", (x) => moneyOrBlank(m(x).investmentInterest));       // Form 4952 line 8
  add(f(17), "line9b", (x) => moneyOrBlank(m(x).stateIncomeTax));          // state/local income tax
  add(f(18), "partII.f1_18", () => BLANK);                                 // 9c misc. investment expenses
  add(f(19), "line9d", (x) => moneyOrBlank(round2(m(x).investmentInterest + m(x).stateIncomeTax)));
  add(f(20), "line10", (x) => moneyOrBlank(m(x).additionalModifications));
  add(f(21), "line11", (x) => moneyOrBlank(m(x).totalDeductions));
  add(f(22), "line12", (x) => money(m(x).netInvestmentIncome));
  add(f(23), "line13", (x) => money(m(x).modifiedAgi));
  add(f(24), "line14", (x) => money(m(x).threshold));
  add(f(25), "line15", (x) => money(m(x).agiOverThreshold));
  add(f(26), "line16", (x) => money(Math.min(m(x).netInvestmentIncome, m(x).agiOverThreshold)));
  add(f(27), "line17", (x) => money(m(x).tax));
  for (let n = 28; n <= 35; n++) add(f(n), `estatesTrusts.f1_${n}`, () => BLANK);
  return build();
}

/**
 * 2025 Schedule 1-A (Additional Deductions): Part I (modified AGI), Part II (tips: lines 4a–13),
 * Part III (overtime: 14a–21), Part IV (car loan interest: two VIN rows on line 22, then 23–30),
 * Part V (enhanced deduction for seniors) and Part VI (line 38 → Form 1040 line 13b). Each part is
 * filled only when it applies; on lines 10, 18 and 27 a result of zero leaves the next two lines blank.
 * More than two VINs would need an attached statement (not produced).
 */
function schedule1A_2025(): FieldMap {
  const F = fieldIn("form1[0]");
  const { add, build } = mapBuilder("f1040s1a", 2025);
  const a = (x: ReturnLines) => x.schedule1A;
  const amt = (pick: (s: NonNullable<ReturnLines["schedule1A"]>) => number) => (x: ReturnLines) => (a(x) ? money(pick(a(x)!)) : BLANK);
  add(F("P1.f1_01"), "names", names);
  add(F("P1.f1_02"), "ssn", ssn);
  add(F("P1.f1_03"), "line1", amt((s) => s.magi));
  for (const n of [4, 5, 6, 7, 8]) add(F(`P1.f1_0${n}`), `line2.f1_0${n}`, () => BLANK);   // 2a–2e: no exclusions
  add(F("P1.f1_09"), "line3", amt((s) => s.magi));
  // Part II, tips (lines 4a–13) and Part III, overtime (14a–21): one field per line, in form order.
  const tips = (x: ReturnLines) => a(x)?.tips;
  const ot = (x: ReturnLines) => a(x)?.overtime;
  const tipLines: Array<[string, (v: NonNullable<ReturnType<typeof tips>>) => number | undefined]> = [
    ["line4a", (v) => (v.employers === 1 ? v.line4a : undefined)], ["line4b", () => undefined], ["line4c", (v) => v.line4c], ["line5", () => undefined],
    ["line6", (v) => v.line6], ["line7", (v) => v.line7], ["line8", (v) => v.line8], ["line9", (v) => v.line9], ["line10", (v) => v.line10],
    ["line11", (v) => (v.line10 > 0 ? v.line11 : undefined)], ["line12", (v) => (v.line10 > 0 ? v.line12 : undefined)], ["line13", (v) => v.line13],
  ];
  tipLines.forEach(([key, pick], i) => add(F(`P1.f1_${10 + i}`), key, (x) => {
    const v = tips(x); const n = v ? pick(v) : undefined;
    return n === undefined ? BLANK : key === "line11" ? String(n) : money(n);
  }, key === "line11"));
  const otLines: Array<[string, (v: NonNullable<ReturnType<typeof ot>>) => number | undefined]> = [
    ["line14a", (v) => v.line14a], ["line14b", () => undefined], ["line14c", (v) => v.line14c], ["line15", (v) => v.line15], ["line16", (v) => v.line16],
    ["line17", (v) => v.line17], ["line18", (v) => v.line18], ["line19", (v) => (v.line18 > 0 ? v.line19 : undefined)],
    ["line20", (v) => (v.line18 > 0 ? v.line20 : undefined)], ["line21", (v) => v.line21],
  ];
  otLines.forEach(([key, pick], i) => add(F(`P1.f1_${22 + i}`), key, (x) => {
    const v = ot(x); const n = v ? pick(v) : undefined;
    return n === undefined ? BLANK : key === "line19" ? String(n) : money(n);
  }, key === "line19"));
  // Part IV, car loan interest: line 22 rows a and b — (i) VIN, (ii) deducted elsewhere, (iii) Schedule 1-A.
  const car = (x: ReturnLines) => a(x)?.carLoan;
  const p4: Array<[string, string, (r: NonNullable<ReturnType<typeof car>>["rows"][number]) => string]> = [];
  for (const [row, vinField, ii, iii] of [[0, "Line22a[0].VIN-1_Comb[0].f2_01", "Line22a[0].f2_02", "Line22a[0].f2_03"], [1, "Line22b[0].VIN-2_Comb[0].f2_04", "Line22b[0].f2_05", "Line22b[0].f2_06"]] as const) {
    const ab = row === 0 ? "a" : "b";
    p4.push([`Table_Line22[0].${vinField}`, `line22${ab}.vin`, (r) => r.vin]);
    p4.push([`Table_Line22[0].${ii}`, `line22${ab}.deductedElsewhere`, (r) => moneyOrBlank(r.deductedElsewhere)]);
    p4.push([`Table_Line22[0].${iii}`, `line22${ab}.schedule1A`, (r) => money(r.schedule1A)]);
    for (const [f, key, pick] of p4.slice(-3)) add(F(`P2.${f}`), key, (x) => { const r = car(x)?.rows[row]; return r ? pick(r) : BLANK; }, key.endsWith(".vin"));
  }
  const carLines: Array<[string, (v: NonNullable<ReturnType<typeof car>>) => number | undefined]> = [
    ["line23", (v) => v.line23], ["line24", (v) => v.line24], ["line25", (v) => v.line25], ["line26", (v) => v.line26], ["line27", (v) => v.line27],
    ["line28", (v) => (v.line27 > 0 ? v.line28 : undefined)], ["line29", (v) => (v.line27 > 0 ? v.line29 : undefined)], ["line30", (v) => v.line30],
  ];
  carLines.forEach(([key, pick], i) => add(F(`P2.f2_${String(7 + i).padStart(2, "0")}`), key, (x) => {
    const v = car(x); const n = v ? pick(v) : undefined;
    return n === undefined ? BLANK : key === "line28" ? String(n) : money(n);
  }, key === "line28"));
  // Part V, seniors (lines 31–37): only when the senior deduction applies.
  const sen = (x: ReturnLines) => (a(x)?.seniorApplies ? a(x) : undefined);
  const samt = (pick: (s: NonNullable<ReturnLines["schedule1A"]>) => number) => (x: ReturnLines) => (sen(x) ? money(pick(sen(x)!)) : BLANK);
  add(F("P2.f2_15"), "line31", samt((s) => s.magi));
  add(F("P2.f2_16"), "line32", (x, t) => (sen(x) ? money(t.filingStatus === "MFJ" ? 150000 : 75000) : BLANK));
  add(F("P2.f2_17"), "line33", samt((s) => s.line33));
  add(F("P2.f2_18"), "line34", (x) => (sen(x)?.line33 ? money(sen(x)!.line34) : BLANK));
  add(F("P2.f2_19"), "line35", samt((s) => s.line35));
  add(F("P2.f2_20"), "line36a", (x) => moneyOrBlank(sen(x)?.line36a));
  add(F("P2.f2_21"), "line36b", (x) => moneyOrBlank(sen(x)?.line36b));
  add(F("P2.f2_22"), "line37", samt((s) => s.line37));
  add(F("P2.f2_23"), "line38", amt((s) => s.line38));
  return build();
}

export const SCHEDULE_1_2_3_MAPS: FieldMap[] = [
  ...[2023, 2024, 2025].flatMap((y) => [schedule1(y), schedule2(y), schedule3(y), form8995(y), form8959(y), form8960(y)]),
  schedule1A_2025(),
];
