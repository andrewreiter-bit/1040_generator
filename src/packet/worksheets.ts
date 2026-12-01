/**
 * Computation worksheets and the return summary, as tax software prints them (`fill --worksheets`; on
 * for the large presets). Every amount comes from computeReturn, so each worksheet ties to the form
 * it supports.
 *
 *   in front of Form 1040   Federal return summary
 *   behind Form 1040        Qualified Dividends and Capital Gain Tax Worksheet (line 16),
 *                           Social Security Benefits Worksheet (lines 6a / 6b)
 *   behind Schedule 1       Student Loan Interest Deduction Worksheet (line 21)
 *   behind Schedule 8812    Credit Limit Worksheet A (line 13)
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import { computeReturn } from "../tax/compute";
import { namesOnReturn } from "../tax/household";
import { PageHeader, Statement, StatementLine } from "./statement-pages";

const STATUS: Record<string, string> = { Single: "Single", MFJ: "Married filing jointly", MFS: "Married filing separately", HOH: "Head of household", QSS: "Qualifying surviving spouse" };
const masked = (ssn: string) => `XXX-XX-${ssn.replace(/\D/g, "").slice(-4)}`;

export function worksheetHeader(t: FakeTaxpayer, subtitle: string): PageHeader {
  return { title: namesOnReturn(t), titleRight: `SSN ${masked(t.ssn)}`, subtitle: `${subtitle}`, detail: undefined };
}

const L = (line: string, label: string, amount: number, extra: Partial<StatementLine> = {}): StatementLine =>
  ({ line, label, amount: Math.round(amount * 100) / 100, informational: !extra.flowsTo, ...extra });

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
