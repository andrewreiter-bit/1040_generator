/**
 * Computation worksheets and the return summary, as tax software prints them (`fill --worksheets`; on
 * for the large presets). Every amount comes from computeReturn, so each worksheet ties to the form
 * it supports.
 *
 *   in front of Form 1040   Federal return summary
 *   behind Form 1040        Qualified Dividends and Capital Gain Tax Worksheet (line 16), or the
 *                           Schedule D Tax Worksheet when Schedule D line 19 has an amount,
 *                           Social Security Benefits Worksheet (lines 6a / 6b)
 *   behind Schedule D       Unrecaptured Section 1250 Gain Worksheet (line 19)
 *   behind Form 4797        Section 1231 loss recapture statement (line 8), by year, when there are
 *                           prior-year § 1231 losses
 *   behind Schedule 1       Student Loan Interest Deduction Worksheet (line 21)
 *   behind Schedule 8812    Credit Limit Worksheet A (line 13)
 *   behind Form 1040, last  Federal Carryover Worksheet (amounts carried to next year), with the
 *                           Capital Loss Carryover Worksheet when there is a capital loss carryover;
 *                           printed only when something carries over
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import { computeReturn, ScheduleDTaxWorksheetLines } from "../tax/compute";
import { IraDeductionLines } from "../tax/ira";
import { namesOnReturn } from "../tax/household";
import { PageHeader, Statement, StatementLine } from "./statement-pages";

const STATUS: Record<string, string> = { Single: "Single", MFJ: "Married filing jointly", MFS: "Married filing separately", HOH: "Head of household", QSS: "Qualifying surviving spouse" };
const masked = (ssn: string) => `XXX-XX-${ssn.replace(/\D/g, "").slice(-4)}`;

export function worksheetHeader(t: FakeTaxpayer, subtitle: string): PageHeader {
  return { title: namesOnReturn(t), titleRight: `SSN ${masked(t.ssn)}`, subtitle: `${subtitle}`, detail: undefined };
}

const L = (line: string, label: string, amount: number, extra: Partial<StatementLine> = {}): StatementLine =>
  ({ line, label, amount: Math.round(amount * 100) / 100 + 0, informational: !extra.flowsTo, ...extra });

/**
 * IRA Deduction Worksheet (Form 1040 instructions, Schedule 1 line 20): a column per person on a joint
 * return. Lines 2–6 apply only when someone on the return is covered by a retirement plan at work;
 * otherwise line 7 is the contribution limit.
 */
function iraWorksheet(t: FakeTaxpayer, w: IraDeductionLines): Statement {
  const joint = t.filingStatus === "MFJ";
  const any = w.covered[0] || w.covered[1];
  const yesNo = (b: boolean) => (b ? "Yes" : "No");
  const pair = (line: string, label: string, a: number | string | undefined, b?: number | string) =>
    ({ line, label, you: a, ...(joint ? { spouse: b } : {}) });
  const skip = "—";
  const rows = [
    pair("1a", "Covered by a retirement plan at work (W-2 box 13)?", yesNo(w.covered[0]), yesNo(w.covered[1])),
    pair("2", "Phase-out end for your filing status", any ? w.line2[0] : skip, any ? w.line2[1] : skip),
    pair("5", "Modified AGI (Form 1040 line 9 less Schedule 1 lines 11–19a, 23 and 25)", any ? w.line5 : skip, any ? w.line5 : skip),
    pair("6", "Subtract line 5 from line 2", any ? Math.max(0, w.line2[0] - w.line5) : skip, any ? Math.max(0, w.line2[1] - w.line5) : skip),
    pair("7", any ? "Deduction limit (full, reduced, or zero from line 6)" : "Contribution limit (no one covered by a plan at work)", w.line7[0], w.line7[1]),
    pair("10", "Compensation: wages plus net self-employment earnings", w.line10, w.line10),
    pair("11", "Traditional IRA contributions for the year", w.line11[0], w.line11[1]),
    pair("12", "Deductible: smallest of lines 7, 10 and 11", w.line12[0], w.line12[1]),
  ];
  return {
    id: "IRA", title: "IRA Deduction Worksheet — Schedule 1, Line 20", lines: [],
    table: {
      columns: [
        { key: "line", label: "Line", width: 6 }, { key: "label", label: "", width: joint ? 58 : 74 },
        { key: "you", label: "Your IRA", width: 18, money: true },
        ...(joint ? [{ key: "spouse", label: "Spouse's IRA", width: 18, money: true }] : []),
      ],
      rows,
      totals: { line: "13", label: "IRA deduction: add line 12 amounts", you: w.deduction },
      totalsFlowTo: "Schedule 1 line 20",
    },
  };
}

/**
 * Schedule D Tax Worksheet (Schedule D instructions), in place of the Qualified Dividends and Capital Gain Tax
 * Worksheet when Schedule D line 19 has unrecaptured § 1250 gain. Lines the worksheet says to skip aren't printed.
 */
function scheduleDTaxWorksheet(w: ScheduleDTaxWorksheetLines): Statement {
  const LABELS: Array<[number, string, Partial<StatementLine>?]> = [
    [1, "Taxable income", { from: "Form 1040 line 15" }], [2, "Qualified dividends", { from: "Form 1040 line 3a" }],
    [3, "Form 4952, line 4g", { from: "Form 4952" }], [4, "Form 4952, line 4e", { from: "Form 4952" }],
    [5, "Subtract line 4 from line 3 (not less than zero)"], [6, "Subtract line 5 from line 2 (not less than zero)"],
    [7, "The smaller of Schedule D line 15 or line 16", { from: "Schedule D" }], [8, "The smaller of line 3 or line 4"],
    [9, "Subtract line 8 from line 7 (not less than zero)"], [10, "Add lines 6 and 9"],
    [11, "Add Schedule D lines 18 and 19", { from: "Schedule D line 19" }], [12, "The smaller of line 9 or line 11"],
    [13, "Subtract line 12 from line 10"], [14, "Subtract line 13 from line 1 (not less than zero)"],
    [15, "Maximum zero-rate amount for your filing status"], [16, "The smaller of line 1 or line 15"],
    [17, "The smaller of line 14 or line 16"], [18, "Subtract line 10 from line 1 (not less than zero)"],
    [19, "The smaller of line 1 or the top of the 24% bracket for your filing status"], [20, "The smaller of line 14 or line 19"],
    [21, "The larger of line 18 or line 20"], [22, "Subtract line 17 from line 16. This amount is taxed at 0%"],
    [23, "The smaller of line 1 or line 13"], [24, "The amount from line 22"], [25, "Subtract line 24 from line 23 (not less than zero)"],
    [26, "Maximum 15%-rate amount for your filing status"], [27, "The smaller of line 1 or line 26"], [28, "Add lines 21 and 22"],
    [29, "Subtract line 28 from line 27 (not less than zero)"], [30, "The smaller of line 25 or line 29"], [31, "Multiply line 30 by 15%"],
    [32, "Add lines 24 and 30"], [33, "Subtract line 32 from line 23"], [34, "Multiply line 33 by 20%"],
    [35, "The smaller of line 9 or Schedule D line 19"], [36, "Add lines 10 and 21"], [37, "The amount from line 1"],
    [38, "Subtract line 37 from line 36 (not less than zero)"], [39, "Subtract line 38 from line 35 (not less than zero)"],
    [40, "Multiply line 39 by 25%"], [44, "Tax on the amount on line 21 (Tax Table or Tax Computation Worksheet)"],
    [45, "Add lines 31, 34, 40, 43 and 44"], [46, "Tax on the amount on line 1 (Tax Table or Tax Computation Worksheet)"],
    [47, "Tax on all taxable income: the smaller of line 45 or line 46", { flowsTo: "Form 1040 line 16" }],
  ];
  const lines = LABELS.flatMap(([n, label, extra]) => {
    const v = w[`line${n}`];
    return v === undefined ? [] : [L(String(n), label, v, extra)];
  });
  return { id: "SDTW", title: "Schedule D Tax Worksheet — Line 16", lines };
}

/** The worksheets printed behind one form (empty when it needs none). */
export function worksheetsFor(formId: string, t: FakeTaxpayer): Statement[] {
  const r = computeReturn(t);
  const out: Statement[] = [];
  if (formId === "f1040") {
    const q = r.worksheets.qdcg;
    if (q) {
      out.push({ id: "QDCG", title: "Qualified Dividends and Capital Gain Tax Worksheet — Line 16", lines: [
        L("1", "Taxable income", q.line1, { from: "Form 1040 line 15" }),
        L("2", "Qualified dividends", q.line2, { from: "Form 1040 line 3a (less any Form 4952 line 4g election)" }),
        L("3", "Net capital gain: the smaller of Schedule D line 15 or 16 (or Form 1040 line 7 without Schedule D)", q.line3, { from: "Schedule D" }),
        L("4", "Add lines 2 and 3", q.line4),
        L("5", "Subtract line 4 from line 1 (not less than zero)", q.line5),
        L("6", "Maximum zero-rate amount for your filing status", q.line6),
        L("7", "The smaller of line 1 or line 6", q.line7),
        L("8", "The smaller of line 5 or line 7", q.line8),
        L("9", "Subtract line 8 from line 7. This amount is taxed at 0%", q.line9),
        L("10", "The smaller of line 1 or line 4", q.line10),
        L("11", "The amount from line 9", q.line11),
        L("12", "Subtract line 11 from line 10", q.line12),
        L("13", "Maximum 15%-rate amount for your filing status", q.line13),
        L("14", "The smaller of line 1 or line 13", q.line14),
        L("15", "Add lines 5 and 9", q.line15),
        L("16", "Subtract line 15 from line 14 (not less than zero)", q.line16),
        L("17", "The smaller of line 12 or line 16", q.line17),
        L("18", "Multiply line 17 by 15%", q.line18),
        L("19", "Add lines 9 and 17", q.line19),
        L("20", "Subtract line 19 from line 10", q.line20),
        L("21", "Multiply line 20 by 20%", q.line21),
        L("22", "Tax on the amount on line 5 (Tax Table or Tax Computation Worksheet)", q.line22),
        L("23", "Add lines 18, 21 and 22", q.line23),
        L("24", "Tax on the amount on line 1 (Tax Table or Tax Computation Worksheet)", q.line24),
        L("25", "Tax on all taxable income: the smaller of line 23 or line 24", q.line25, { flowsTo: "Form 1040 line 16" }),
      ] });
    }
    const s = r.worksheets.scheduleDTax;
    if (s) out.push(scheduleDTaxWorksheet(s));
    const ss = r.socialSecurity;
    if (ss.line1 > 0) {
      const joint = t.filingStatus === "MFJ";
      out.push({ id: "SSB", title: "Social Security Benefits Worksheet — Lines 6a and 6b", lines: [
        L("1", "Total net benefits (box 5 of all Forms SSA-1099)", ss.line1, { flowsTo: "Form 1040 line 6a" }),
        L("2", "Multiply line 1 by 50%", ss.line2),
        L("3", "Other income: Form 1040 lines 1z, 2b, 3b, 4b, 5b, 7 and 8", ss.line3, { from: "Form 1040" }),
        L("4", "Tax-exempt interest", ss.line4, { from: "Form 1040 line 2a" }),
        L("5", "Combine lines 2, 3 and 4", ss.line5),
        L("6", "Adjustments: Schedule 1 lines 11 through 20, 23 and 25", ss.line6, { from: "Schedule 1" }),
        L("7", "Subtract line 6 from line 5 (not less than zero)", ss.line7),
        L("8", `Base amount (${joint ? "married filing jointly" : "your filing status"})`, ss.line8),
        L("9", "Subtract line 8 from line 7 (not less than zero)", ss.line9),
        L("10", `Additional amount (${joint ? "married filing jointly" : "your filing status"})`, ss.line10),
        L("11", "Subtract line 10 from line 9 (not less than zero)", ss.line11),
        L("12", "The smaller of line 9 or line 10", ss.line12),
        L("13", "One-half of line 12", ss.line13),
        L("14", "The smaller of line 2 or line 13", ss.line14),
        L("15", "Multiply line 11 by 85%", ss.line15),
        L("16", "Add lines 14 and 15", ss.line16),
        L("17", "Multiply line 1 by 85%", ss.line17),
        L("18", "Taxable Social Security benefits: the smaller of line 16 or line 17", ss.taxable, { flowsTo: "Form 1040 line 6b" }),
      ] });
    }
  }
  const u = r.capital.scheduleD?.unrecaptured1250;
  if (formId === "f1040sd" && u) {
    out.push({ id: "U1250", title: "Unrecaptured Section 1250 Gain Worksheet — Schedule D Line 19", lines: [
      L("5", "Unrecaptured section 1250 gain reported on Schedules K-1 from partnerships and S corporations", u.line5, { from: "Schedules K-1 (Form 1065 box 9c, Form 1120-S box 8c)" }),
      L("6", "Add lines 3 through 5", u.line6),
      L("7", "The smaller of line 6 or the gain from Form 4797, line 7", u.line7, { from: "Form 4797 line 7" }),
      L("8", "The amount, if any, from Form 4797, line 8", u.line8),
      L("9", "Subtract line 8 from line 7 (not less than zero)", u.line9),
      ...(u.line10 ? [L("10", "Gain from the sale of an interest in a partnership attributable to unrecaptured section 1250 gain", u.line10,
        { from: "PTP sales schedules (Schedule K-1 Statement D)" })] : []),
      L("13", "Add lines 9 through 12", u.line13),
      L("15", "The loss, if any, from Schedule D, line 7", u.line15, { from: "Schedule D line 7" }),
      L("16", "Long-term capital loss carryover (loss), from Schedule D, line 14", u.line16, { from: "Schedule D line 14" }),
      L("17", "Combine lines 14 through 16 (a loss as a positive amount; otherwise zero)", u.line17),
      L("18", "Unrecaptured section 1250 gain: subtract line 17 from line 13 (not less than zero)", u.line18, { flowsTo: "Schedule D line 19" }),
    ] });
  }
  const lb = r.capital.section1231Lookback;
  if (formId === "f4797" && lb?.rows.length) {
    const next = t.taxYear + 1;
    out.push({ id: "S1231", title: "Nonrecaptured Net Section 1231 Losses — Form 4797 Line 8", lines: [
      ...lb.rows.flatMap((x) => [
        L(String(x.year), `${x.year} net section 1231 loss not yet recaptured`, x.loss, { from: `${x.year} Form 4797` }),
        L("", `${x.year}: recaptured this year (oldest first)`, x.recaptured),
        L("", `${x.year}: left`, x.left),
      ]),
      L("8", "Recaptured this year: the smaller of the losses or the gain on line 7", lb.line8, { flowsTo: "Form 4797 line 8" }),
      ...(lb.expired ? [L("", `Expired: left from ${t.taxYear - 5}, more than four years before ${next}`, lb.expired)] : []),
      ...(lb.currentLoss ? [L("", `${t.taxYear} net section 1231 loss`, lb.currentLoss, { from: "Form 4797 line 7" })] : []),
      L("", `Carried to ${next}`, lb.carryforwardTotal, { flowsTo: `${next} Form 4797 line 8` }),
    ] });
  }
  if (formId === "f1040") out.push(...carryoverWorksheets(t));
  if (formId === "f1040s1" && r.schedule1.iraWorksheet) out.push(iraWorksheet(t, r.schedule1.iraWorksheet));
  if (formId === "f1040s1" && r.worksheets.studentLoan) {
    const w = r.worksheets.studentLoan;
    out.push({ id: "SLI", title: "Student Loan Interest Deduction Worksheet — Schedule 1, Line 21", lines: [
      L("1", "Interest paid on qualified student loans (not more than $2,500)", w.line1),
      L("2", "Total income", w.line2, { from: "Form 1040 line 9" }),
      L("3", "Adjustments: Schedule 1 lines 11 through 20, 23 and 25", w.line3, { from: "Schedule 1" }),
      L("4", "Modified AGI: subtract line 3 from line 2", w.line4),
      L("5", "Phase-out start for your filing status", w.line5),
      L("6", "Subtract line 5 from line 4 (not less than zero)", w.line6),
      { line: "7", label: "Divide line 6 by the phase-out range (to three places; not more than 1.000)", text: w.line7.toFixed(3), informational: true },
      L("8", "Multiply line 1 by line 7", w.line8),
      L("9", "Student loan interest deduction: subtract line 8 from line 1", w.line9, { flowsTo: "Schedule 1 line 21" }),
    ] });
  }
  if (formId === "f1040s8" && r.worksheets.creditLimitA) {
    const c = r.worksheets.creditLimitA;
    out.push({ id: "CLWA", title: "Credit Limit Worksheet A — Schedule 8812, Line 13", lines: [
      L("1", "Tax before credits", c.line1, { from: "Form 1040 line 18" }),
      L("2", "Schedule 3 lines 1, 2, 3, 4, 5b, 6d, 6f, 6l and 6m", c.line2, { from: "Schedule 3" }),
      L("3", "Subtract line 2 from line 1 (not less than zero)", c.line3, { flowsTo: "Schedule 8812 line 13" }),
    ] });
  }
  return out;
}

/** The federal return summary printed in front of Form 1040. */
export function returnSummary(t: FakeTaxpayer): Statement[] {
  const r = computeReturn(t);
  const S = (label: string, amount: number, from: string): StatementLine => ({ label, amount: Math.round(amount * 100) / 100, from, informational: true });
  const kids = t.dependents.length;
  const result = r.refund > 0 ? S("Refund", r.refund, "Form 1040 line 35a") : S("Amount you owe", r.amountOwed, "Form 1040 line 37");
  const effective = r.agi > 0 ? (r.totalTax / r.agi) * 100 : 0;
  return [
    { id: "Filing", title: "Filing Information", lines: [
      { label: "Filing status", text: STATUS[t.filingStatus] ?? t.filingStatus, informational: true },
      { label: "Taxpayer", text: `${t.firstName} ${t.lastName}`, informational: true },
      ...(t.filingStatus === "MFJ" && t.spouseFirstName ? [{ label: "Spouse", text: `${t.spouseFirstName} ${t.spouseLastName ?? t.lastName}`, informational: true }] : []),
      { label: "Dependents", text: String(kids), informational: true },
      { label: "State of residence", text: t.state, informational: true },
    ] },
    { id: "Income", title: "Income", lines: [
      S("Wages, salaries, tips", r.wages, "Form 1040 line 1a"),
      S("Taxable interest", r.taxableInterest, "Form 1040 line 2b"),
      S("Ordinary dividends", r.ordinaryDividends, "Form 1040 line 3b"),
      S("IRA distributions and pensions (taxable)", r.retirement.line4b + r.retirement.line5b, "Form 1040 lines 4b and 5b"),
      S("Social Security benefits (taxable)", r.socialSecurity.taxable, "Form 1040 line 6b"),
      S("Capital gain or (loss)", r.capitalGain, "Form 1040 line 7"),
      S("Additional income (Schedule 1)", r.additionalIncome, "Form 1040 line 8"),
      S("Total income", r.totalIncome, "Form 1040 line 9"),
    ].filter((l, i, all) => l.amount !== 0 || i === all.length - 1) },
    { id: "Deductions", title: "Adjustments and Deductions", lines: [
      S("Adjustments to income", r.adjustments, "Form 1040 line 10"),
      S("Adjusted gross income", r.agi, "Form 1040 line 11"),
      S(r.itemizes ? "Itemized deductions (Schedule A)" : "Standard deduction", r.deduction, "Form 1040 line 12"),
      S("Qualified business income deduction", r.qbiDeduction, "Form 1040 line 13"),
      S("Additional deductions (Schedule 1-A)", r.additionalDeductions, "Schedule 1-A line 38"),
      S("Taxable income", r.taxableIncome, "Form 1040 line 15"),
    ].filter((l) => l.amount !== 0 || /Adjusted gross|Taxable income/.test(l.label)) },
    { id: "Tax", title: "Tax, Credits and Payments", lines: [
      S("Tax", r.tax, "Form 1040 line 16"),
      ...(r.scheduleTwoPartOne ? [S("Alternative minimum tax and excess advance PTC (Schedule 2, Part I)", r.scheduleTwoPartOne, "Form 1040 line 17")] : []),
      S("Total credits", r.totalCredits, "Form 1040 line 21"),
      S("Other taxes (Schedule 2, Part II)", r.otherTaxes, "Form 1040 line 23"),
      S("Total tax", r.totalTax, "Form 1040 line 24"),
      S("Federal income tax withheld", r.totalWithholding, "Form 1040 line 25d"),
      ...(r.estimatedPayments ? [S("Estimated tax payments", r.estimatedPayments, "Form 1040 line 26")] : []),
      ...(r.refundableCredits ? [S("Refundable credits", r.refundableCredits, "Form 1040 line 32")] : []),
      S("Total payments", r.totalPayments, "Form 1040 line 33"),
      result,
    ] },
    { id: "Rates", title: "Rates", lines: [
      { label: "Effective tax rate (total tax ÷ AGI)", text: `${effective.toFixed(1)}%`, informational: true },
    ] },
  ];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Capital Loss Carryover Worksheet (Schedule D instructions), lines 1–13, or undefined without a carryover. */
export function capitalLossCarryover(t: FakeTaxpayer) {
  const r = computeReturn(t);
  const d = r.capital.scheduleD;
  if (!d || d.line16 >= 0 || d.line16 >= d.line21) return undefined;   // no loss, or all of it allowed
  const line1 = r2(r.agi - r.totalDeductions);                            // Form 1040 line 15 before the zero floor
  const line2 = -d.line21;
  const line3 = Math.max(0, r2(line1 + line2));
  const line4 = Math.min(line2, line3);
  const stLoss = d.line7 < 0;
  const line5 = stLoss ? -d.line7 : 0;
  const line6 = Math.max(0, d.line15);
  const line7 = r2(line4 + line6);
  const line8 = stLoss ? Math.max(0, r2(line5 - line7)) : 0;
  const ltLoss = d.line15 < 0;
  const line9 = ltLoss ? -d.line15 : 0;
  const line10 = Math.max(0, d.line7);
  const line11 = Math.max(0, r2(line4 - line5));
  const line12 = r2(line10 + line11);
  const line13 = ltLoss ? Math.max(0, r2(line9 - line12)) : 0;
  return { line1, line2, line3, line4, line5, line6, line7, line8, line9, line10, line11, line12, line13, shortTerm: line8, longTerm: line13 };
}

/** The activity a Form 8582 row is (a Schedule E rental, or a K-1 activity after the rental columns). */
function passiveName(r: ReturnType<typeof computeReturn>, i: number): string {
  const cols = r.scheduleE?.columns ?? [];
  if (i < cols.length) return `${cols[i].property.propertyType === 6 ? "Royalties" : "Rental"}: ${cols[i].property.address.split(",")[0]}`;
  const a = r.k1?.activities[i - cols.length];
  return a ? `${r.k1!.k1s[a.k1].entityName}${a.kind === "rental" ? " (rental real estate)" : ""}` : `Activity ${i + 1}`;
}

/** The Federal Carryover Worksheet (and the Capital Loss Carryover Worksheet), when anything carries over. */
export function carryoverWorksheets(t: FakeTaxpayer): Statement[] {
  const r = computeReturn(t);
  const next = t.taxYear + 1;
  const lines: StatementLine[] = [];
  const cap = capitalLossCarryover(t);
  if (cap?.shortTerm) lines.push({ label: "Short-term capital loss carryover", amount: cap.shortTerm, from: "Capital Loss Carryover Worksheet line 8", flowsTo: `${next} Schedule D line 6`, informational: false });
  if (cap?.longTerm) lines.push({ label: "Long-term capital loss carryover", amount: cap.longTerm, from: "Capital Loss Carryover Worksheet line 13", flowsTo: `${next} Schedule D line 14`, informational: false });
  (r.form8582?.activities ?? []).forEach((a, i) => {
    if (a.unallowed > 0) lines.push({
      label: `Passive activity loss not allowed: ${passiveName(r, i)}`, amount: a.unallowed, from: "Form 8582 Part VII, column (c)",
      flowsTo: `${next} Form 8582 line ${a.cls === "line1" ? "1c" : "2c"} (prior-year unallowed loss)`, informational: false,
    });
  });
  const qbiLoss = r.form8995A?.lossCarryforward ?? r.form8995?.lossCarryforward ?? 0;
  if (qbiLoss < 0) lines.push({ label: "Qualified business loss carryforward", amount: -qbiLoss, from: r.form8995A ? "Schedule C (Form 8995-A) line 6" : "Form 8995 line 16", flowsTo: `${next} Form 8995 line 3 (or Schedule C (Form 8995-A) line 2)`, informational: false });
  if ((r.form4952?.line7 ?? 0) > 0) lines.push({ label: "Disallowed investment interest expense", amount: r.form4952!.line7, from: "Form 4952 line 7", flowsTo: `${next} Form 4952 line 2`, informational: false });
  for (const x of r.capital.section1231Lookback?.carryforward ?? []) lines.push({
    label: `Nonrecaptured net section 1231 loss from ${x.year}`, amount: x.loss,
    from: x.year === t.taxYear ? "Form 4797 line 7" : "Nonrecaptured net section 1231 losses statement (Form 4797 line 8)",
    flowsTo: `${next} Form 4797 line 8 (through ${x.year + 5})`, informational: false,
  });
  if ((r.form8839?.carryforward ?? 0) > 0) lines.push({ label: "Adoption credit carryforward", amount: r.form8839!.carryforward, from: "Form 8839 (line 16 less line 18)", flowsTo: `${next} Form 8839 credit carryforward line`, informational: false });
  if (!lines.length) return [];
  const out: Statement[] = [];
  if (cap) {
    const L = (n: string, label: string, v: number, extra: Partial<StatementLine> = {}): StatementLine => ({ line: n, label, amount: v, informational: !extra.flowsTo, ...extra });
    out.push({ id: "CLCW", title: `Capital Loss Carryover Worksheet — ${t.taxYear} to ${next}`, lines: [
      L("1", "Taxable income (a loss is shown as a negative amount)", cap.line1, { from: "Form 1040 line 15, before the zero floor" }),
      L("2", "Loss on Schedule D line 21, as a positive amount", cap.line2, { from: "Schedule D line 21" }),
      L("3", "Combine lines 1 and 2 (not less than zero)", cap.line3),
      L("4", "The smaller of line 2 or line 3", cap.line4),
      L("5", "Loss on Schedule D line 7, as a positive amount", cap.line5, { from: "Schedule D line 7" }),
      L("6", "Gain on Schedule D line 15 (zero if a loss)", cap.line6, { from: "Schedule D line 15" }),
      L("7", "Add lines 4 and 6", cap.line7),
      L("8", "Short-term capital loss carryover: subtract line 7 from line 5", cap.line8, { flowsTo: `${next} Schedule D line 6` }),
      L("9", "Loss on Schedule D line 15, as a positive amount", cap.line9, { from: "Schedule D line 15" }),
      L("10", "Gain on Schedule D line 7 (zero if a loss)", cap.line10, { from: "Schedule D line 7" }),
      L("11", "Subtract line 5 from line 4 (not less than zero)", cap.line11),
      L("12", "Add lines 10 and 11", cap.line12),
      L("13", "Long-term capital loss carryover: subtract line 12 from line 9", cap.line13, { flowsTo: `${next} Schedule D line 14` }),
    ] });
  }
  out.push({ id: "CARRY", title: `Federal Carryover Worksheet — ${t.taxYear} to ${next}`, lines });
  return out;
}
