/**
 * Front matter tax software prints ahead of the return (with worksheets on), in front of Form 8879:
 *
 *   Filing instructions   the result (refund or balance due), how the refund arrives or how and by
 *                         when to pay, signing Form 8879, and keeping records
 *   Income documents      every W-2, 1099, SSA-1099, W-2G, broker statement, K-1 and 1095-A on the
 *                         return: who issued it, to whom, the main amount, withholding, and where
 *                         it's reported
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import { computeReturn } from "../tax/compute";
import { includedW2s, namesOnReturn } from "../tax/household";
import { includedK1s } from "../tax/k1";
import { reportedSales } from "../fieldmaps/f1099b";
import { eroFor } from "../fieldmaps/f8879";
import { Statement, StatementLine } from "./statement-pages";

const round2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => `$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The filing instructions (a letter-style page). */
export function filingInstructions(t: FakeTaxpayer): Statement[] {
  const r = computeReturn(t);
  const next = t.taxYear + 1;
  const ero = eroFor(t);
  const joint = t.filingStatus === "MFJ";
  const L = (label: string): StatementLine => ({ label, informational: true });
  const result: StatementLine[] = r.refund > 0
    ? [
      { label: "Refund", amount: round2(r.refund), from: "Form 1040 line 35a", informational: true },
      L(t.accountNumber
        ? `Your return will be filed electronically. Your refund of ${fmt(r.refund)} will be deposited directly to your ${t.accountType === "Savings" ? "savings" : "checking"} account ending in ${t.accountNumber.slice(-4)} (routing number ${t.routingNumber}). Most refunds arrive within 21 days of the IRS accepting the return.`
        : `Your return will be filed electronically. The IRS will mail your refund of ${fmt(r.refund)} to the address on the return.`),
    ]
    : r.amountOwed > 0
      ? [
        { label: "Balance due", amount: round2(r.amountOwed), from: "Form 1040 line 37", informational: true },
        L(`Your return will be filed electronically. Pay the balance due of ${fmt(r.amountOwed)} by April 15, ${next} to avoid interest and penalties: online with IRS Direct Pay (irs.gov/payments), through the Electronic Federal Tax Payment System (EFTPS), or by debit or credit card. If you pay by check, make it payable to "United States Treasury" and send it with Form 1040-V; don't send it with Form 8879.`),
      ]
      : [L("Your return shows no refund and no balance due. It will be filed electronically.")];
  return [
    { id: "Result", title: `${t.taxYear} Federal Income Tax Return — Filing Instructions`, lines: [
      { label: "Prepared for", text: namesOnReturn(t), informational: true },
      { label: "Prepared by", text: ero.firm, informational: true },
      { label: "Adjusted gross income", amount: round2(r.agi), from: "Form 1040 line 11", informational: true },
      { label: "Total tax", amount: round2(r.totalTax), from: "Form 1040 line 24", informational: true },
      ...(t.estimatedTaxPayments ? [{ label: "Estimated tax payments", amount: round2(t.estimatedTaxPayments), from: "Form 1040 line 26", informational: true } as StatementLine] : []),
      ...result,
      ...(t.estimatedPaymentsQuarterly ? [L(`Your ${t.taxYear} estimated tax payments (four payments of ${fmt(t.estimatedPaymentsQuarterly)}) have been applied on line 26. Make your ${next} estimated payments with Form 1040-ES; the first is due April 15, ${next}.`)] : []),
    ] },
    { id: "Sign", title: "Before we can file", lines: [
      L(`Review the return, then sign and date Form 8879, IRS e-file Signature Authorization${joint ? " (both of you)" : ""}, and return it to ${ero.firm}. Your signature authorizes us to enter your PIN and file the return. Don't send Form 8879 to the IRS.`),
      L(`Your return can't be filed until we receive the signed Form 8879. The filing deadline is April 15, ${next}.`),
    ] },
    { id: "Records", title: "Keep for your records", lines: [
      L("Keep a copy of this return, Form 8879 and every document listed under Income Documents Received (W-2s, 1099s, K-1s and statements) for at least three years from the date you file."),
    ] },
  ];
}

type Row = { doc: string; from: string; tin?: string; to: string; amount: number; withheld?: number; on: string };

/** Every income document on the return, as a table. */
export function incomeDocuments(t: FakeTaxpayer): Statement[] {
  const r = computeReturn(t);
  const joint = t.filingStatus === "MFJ";
  const who = (x?: string) => (x === "spouse" ? "Spouse" : "Taxpayer");
  const mine = <T extends { recipient?: string; employee?: string; owner?: string }>(x: T) => joint || (x.recipient ?? x.employee ?? x.owner ?? "primary") !== "spouse";
  const rows: Row[] = [];
  for (const w of includedW2s(t)) rows.push({ doc: "W-2", from: w.employerName, tin: w.employerEin, to: who(w.employee), amount: w.wages, withheld: w.federalWithheld, on: "Form 1040 line 1a" });
  for (const i of t.interest1099s.filter((x) => !x.consolidated)) rows.push({ doc: "1099-INT", from: i.payerName, tin: i.payerTin, to: "Taxpayer", amount: i.interestIncome, withheld: i.federalWithheld, on: "Schedule B line 1" });
  for (const d of t.dividend1099s.filter((x) => !x.consolidated)) rows.push({ doc: "1099-DIV", from: d.payerName, tin: d.payerTin, to: "Taxpayer", amount: d.ordinaryDividends, withheld: d.federalWithheld, on: "Schedule B line 5" });
  for (const s of reportedSales(t)) rows.push({ doc: "1099-B", from: s.sale.brokerName, tin: s.sale.brokerTin, to: who(s.sale.owner), amount: s.proceeds, withheld: s.sale.federalWithheld, on: s.directToScheduleD ? "Schedule D" : `Form 8949 box ${s.box}` });
  const brokers = new Map<string, { tin: string; proceeds: number; n: number }>();
  for (const x of r.capital.rows.filter((x) => x.sale.consolidated)) {
    const b = brokers.get(x.sale.brokerName) ?? { tin: x.sale.brokerTin, proceeds: 0, n: 0 };
    brokers.set(x.sale.brokerName, { tin: b.tin, proceeds: b.proceeds + x.proceeds, n: b.n + 1 });
  }
  for (const [name, b] of brokers) {
    const div = t.dividend1099s.find((d) => d.consolidated && d.payerName === name);
    const int = t.interest1099s.find((d) => d.consolidated && d.payerName === name);
    rows.push({ doc: "Broker statement", from: `${name} (${b.n} trades)`, tin: b.tin, to: "Taxpayer", amount: round2(b.proceeds), on: div || int ? "Sch B / 8949 / Sch D" : "Form 8949 / Schedule D" });
  }
  for (const x of (t.retirement1099Rs ?? []).filter(mine)) rows.push({ doc: "1099-R", from: x.payerName, tin: x.payerTin, to: who(x.recipient), amount: x.grossDistribution, withheld: x.federalWithheld, on: x.iraSepSimple ? "Form 1040 lines 4a–4b" : "Form 1040 lines 5a–5b" });
  for (const x of (t.ssa1099s ?? []).filter(mine)) rows.push({ doc: "SSA-1099", from: "Social Security Administration", to: who(x.recipient), amount: x.netBenefits, withheld: x.federalWithheld, on: "Form 1040 lines 6a–6b" });
  for (const x of (t.otherIncome8z ?? []).filter((x) => x.payerName && x.amount && mine({ recipient: x.recipient ?? "primary" })))
    rows.push({ doc: "1099-MISC", from: x.payerName!, tin: x.payerTin ?? "", to: who(x.recipient ?? "primary"), amount: x.amount, withheld: 0, on: "Schedule 1 line 8z" });
  for (const x of (t.gamblingWinnings ?? []).filter(mine)) rows.push({ doc: "W-2G", from: x.payerName, tin: x.payerTin, to: who(x.recipient), amount: x.winnings, withheld: x.federalWithheld, on: "Schedule 1 line 8b" });
  for (const x of (t.unemployment1099Gs ?? []).filter(mine)) rows.push({ doc: "1099-G", from: x.payerName, tin: x.payerTin, to: who(x.recipient), amount: x.compensation, withheld: x.federalWithheld, on: "Schedule 1 line 7" });
  for (const k of includedK1s(t)) rows.push({ doc: k.type === "partnership" ? "K-1 (1065)" : k.type === "sCorp" ? "K-1 (1120-S)" : "K-1 (1041)", from: k.entityName, tin: k.ein, to: who(k.owner), amount: k.ordinaryIncome + k.rentalRealEstate, on: k.type === "trust" ? "Schedule E Part III" : "Schedule E Part II" });
  if (t.studentLoanInterestPaid && t.studentLoanLender) rows.push({ doc: "1098-E", from: t.studentLoanLender.name, tin: t.studentLoanLender.tin, to: "Taxpayer", amount: t.studentLoanInterestPaid, on: "Schedule 1 line 21" });
  for (const x of t.marketplace1095As ?? []) rows.push({ doc: "1095-A", from: x.issuer, to: "Taxpayer", amount: x.annualPremium, on: "Form 8962" });
  if (!rows.length) return [];
  return [{
    id: "Documents", title: "Income Documents Received", lines: [],
    table: {
      columns: [
        { key: "doc", label: "Document", width: 13 }, { key: "from", label: "From", width: 27 }, { key: "tin", label: "Payer's TIN", width: 11 },
        { key: "to", label: "For", width: 8 }, { key: "amount", label: "Main amount", width: 12, money: true }, { key: "withheld", label: "Federal tax withheld", width: 11, money: true },
        { key: "on", label: "Reported on", width: 20 },
      ],
      rows: rows.map((x) => ({ ...x, amount: round2(x.amount), withheld: x.withheld ? round2(x.withheld) : undefined })),
      totals: { doc: `${rows.length} documents`, withheld: round2(rows.reduce((a, x) => a + (x.withheld ?? 0), 0)) || undefined },
    },
  }];
}
