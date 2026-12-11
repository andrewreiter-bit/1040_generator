/**
 * Capital-asset statements for large returns:
 *
 *   - The transaction statement behind Form 8949 in summary form (Exception 2): every row the summary
 *     rows stand for, by box, with the box totals and where they go on Schedule D.
 *   - The broker's consolidated statement (one per broker) for trades marked `consolidated`, in place
 *     of a Form 1099-B per sale: a summary by category, then the trades with their 1099-B boxes and
 *     where each one is reported on the return.
 */
import fs from "fs-extra";
import { PDFDocument } from "pdf-lib";
import { FakeTaxpayer } from "../faker/taxpayer";
import { computeReturn } from "../tax/compute";
import { Form8949Row } from "../tax/capital";
import { namesOnReturn } from "../tax/household";
import { PageHeader, Statement, StatementLine, TableColumn, addStatementPages } from "./statement-pages";

const SCHED_D_LINE: Record<string, string> = { A: "Schedule D line 1b", B: "Schedule D line 2", C: "Schedule D line 3", D: "Schedule D line 8b", E: "Schedule D line 9", F: "Schedule D line 10" };
const BOX_TEXT: Record<string, string> = {
  A: "Box A — short-term, basis reported to the IRS", B: "Box B — short-term, basis not reported to the IRS", C: "Box C — short-term, no Form 1099-B",
  D: "Box D — long-term, basis reported to the IRS", E: "Box E — long-term, basis not reported to the IRS", F: "Box F — long-term, no Form 1099-B",
};
const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (rows: Form8949Row[], pick: (r: Form8949Row) => number) => round2(rows.reduce((a, r) => a + pick(r), 0));

const COLS_8949: TableColumn[] = [
  { key: "a", label: "(a) Description of property", width: 28 },
  { key: "b", label: "(b) Date acquired", width: 10 },
  { key: "c", label: "(c) Date sold", width: 10 },
  { key: "d", label: "(d) Proceeds", width: 12, money: true },
  { key: "e", label: "(e) Cost or other basis", width: 12, money: true },
  { key: "f", label: "(f) Code", width: 7 },
  { key: "g", label: "(g) Adjustment", width: 10, money: true },
  { key: "h", label: "(h) Gain or (loss)", width: 12, money: true },
];
const row8949 = (r: Form8949Row) => ({ a: r.sale.description, b: r.sale.dateAcquired, c: r.sale.dateSold, d: r.proceeds, e: r.basis, f: r.codes || undefined, g: r.adjustment || undefined, h: r.gain });

/** The statement attached to Form 8949 in summary form: one table per box. */
export function form8949Statement(t: FakeTaxpayer): Statement[] {
  const rows = computeReturn(t).capital.rows.filter((r) => !r.directToScheduleD);
  return (["A", "B", "C", "D", "E", "F"] as const).filter((b) => rows.some((r) => r.box === b)).map((box) => {
    const rs = rows.filter((r) => r.box === box);
    return {
      id: `8949-${box}`, title: `Form 8949 Statement — ${BOX_TEXT[box]}`, lines: [],
      table: {
        columns: COLS_8949, rows: rs.map(row8949),
        totals: { a: `Totals (${rs.length} transactions)`, d: sum(rs, (r) => r.proceeds), e: sum(rs, (r) => r.basis), g: sum(rs, (r) => r.adjustment) || undefined, h: sum(rs, (r) => r.gain) },
        totalsFlowTo: `Form 8949 box ${box} summary row → ${SCHED_D_LINE[box]}`,
      },
    };
  });
}

/** Brokers with consolidated trades on this return, in statement order. */
export function consolidatedBrokers(t: FakeTaxpayer): string[] {
  return [...new Set(computeReturn(t).capital.rows.filter((r) => r.sale.consolidated).map((r) => r.sale.brokerName))];
}

const where = (r: Form8949Row) => (r.directToScheduleD ? (r.term === "short" ? "Sch D line 1a" : "Sch D line 8a") : `Form 8949 box ${r.box}`);

/** One broker's consolidated statement: header, a summary by category, then the trades by category. */
export function consolidatedStatement(t: FakeTaxpayer, broker: string): { header: PageHeader; sections: Statement[] } {
  const rows = computeReturn(t).capital.rows.filter((r) => r.sale.consolidated && r.sale.brokerName === broker);
  const s0 = rows[0].sale;
  const header: PageHeader = {
    title: broker, titleRight: `Payer's TIN ${s0.brokerTin}`,
    subtitle: `${t.taxYear} Consolidated Form 1099 — Forms 1099-DIV, 1099-INT and 1099-B`,
    detail: `${namesOnReturn(t)}   Recipient's TIN XXX-XX-${t.ssn.replace(/\D/g, "").slice(-4)}   Account ${s0.account ?? ""}`,
  };
  const CATS: Array<[string, string, (r: Form8949Row) => boolean]> = [
    ["Short-term transactions for which basis is reported to the IRS (box 12 checked)", "Short-term, basis reported", (r) => r.term === "short" && r.sale.reporting === "basisReported"],
    ["Long-term transactions for which basis is reported to the IRS (box 12 checked)", "Long-term, basis reported", (r) => r.term === "long" && r.sale.reporting === "basisReported"],
    ["Short-term transactions for which basis is not reported to the IRS", "Short-term, basis not reported", (r) => r.term === "short" && r.sale.reporting === "basisNotReported"],
    ["Long-term transactions for which basis is not reported to the IRS", "Long-term, basis not reported", (r) => r.term === "long" && r.sale.reporting === "basisNotReported"],
  ];
  const div = t.dividend1099s.find((d) => d.consolidated && d.payerName === broker);
  const int = t.interest1099s.find((d) => d.consolidated && d.payerName === broker);
  const L = (line: string, label: string, amount: number, flowsTo?: string): StatementLine => ({ line, label, amount: round2(amount), flowsTo, informational: true });
  const sections: Statement[] = [];
  if (div) sections.push({ id: "1099DIV", title: "Form 1099-DIV — Dividends and Distributions", lines: [
    L("1a", "Total ordinary dividends", div.ordinaryDividends, "Schedule B line 5"),
    L("1b", "Qualified dividends", div.qualifiedDividends, "Form 1040 line 3a"),
    L("2a", "Total capital gain distributions", div.totalCapitalGain, div.totalCapitalGain ? "Schedule D line 13" : undefined),
    L("4", "Federal income tax withheld", div.federalWithheld ?? 0),
    ...(div.section199aDividends ? [L("5", "Section 199A dividends", div.section199aDividends, "Form 8995 line 6 / Form 8995-A line 28")] : []),
  ] });
  if (int) sections.push({ id: "1099INT", title: "Form 1099-INT — Interest Income", lines: [
    L("1", "Interest income (money market and cash sweep)", int.interestIncome, "Schedule B line 1"),
    L("4", "Federal income tax withheld", int.federalWithheld ?? 0),
  ] });
  sections.push({
    id: "Summary", title: "Form 1099-B — Summary of Proceeds, Gains and Losses", lines: CATS.flatMap(([, short, pick]) => {
      const rs = rows.filter(pick);
      if (!rs.length) return [];
      const net = round2(rs.reduce((a, r) => a + r.proceeds - r.basis, 0));
      return [
        { label: `${short} — proceeds (box 1d)`, amount: sum(rs, (r) => r.proceeds), informational: true },
        { label: `${short} — cost basis (box 1e)`, amount: sum(rs, (r) => r.basis), informational: true },
        ...(rs.some((r) => r.sale.washSaleDisallowed) ? [{ label: `${short} — wash sale loss disallowed (box 1g)`, amount: round2(rs.reduce((a, r) => a + (r.sale.washSaleDisallowed ?? 0), 0)), informational: true }] : []),
        { label: `${short} — net gain or (loss) before adjustments`, amount: net, informational: true },
      ];
    }).concat([{ label: "Federal income tax withheld (box 4)", amount: 0, informational: true }]),
  });
  CATS.forEach(([label, , pick], i) => {
    const rs = rows.filter(pick);
    if (!rs.length) return;
    sections.push({
      id: `1099B-${i + 1}`, title: label, lines: [],
      table: {
        columns: [
          { key: "desc", label: "1a Description", width: 22 }, { key: "cusip", label: "CUSIP", width: 10 },
          { key: "acq", label: "1b Acquired", width: 9 }, { key: "sold", label: "1c Sold", width: 9 },
          { key: "proceeds", label: "1d Proceeds", width: 11, money: true }, { key: "basis", label: "1e Cost basis", width: 11, money: true },
          { key: "wash", label: "1g Wash sale", width: 9, money: true }, { key: "gain", label: "Gain/(loss)", width: 11, money: true },
          { key: "on", label: "Reported on", width: 14 },
        ],
        rows: rs.map((r) => ({ desc: r.sale.description, cusip: r.sale.cusip, acq: r.sale.dateAcquired, sold: r.sale.dateSold, proceeds: r.proceeds, basis: r.basis, wash: r.sale.washSaleDisallowed, gain: round2(r.proceeds - r.basis), on: where(r) })),
        totals: { desc: `Totals (${rs.length})`, proceeds: sum(rs, (r) => r.proceeds), basis: sum(rs, (r) => r.basis), wash: round2(rs.reduce((a, r) => a + (r.sale.washSaleDisallowed ?? 0), 0)) || undefined, gain: round2(rs.reduce((a, r) => a + r.proceeds - r.basis, 0)) },
      },
    });
  });
  return { header, sections };
}

/** Write a statement-only document (no IRS form) to `file`. */
export async function writeStatementDocument(file: string, header: PageHeader, sections: Statement[]): Promise<{ startPages: number[]; pagesAdded: number }> {
  const doc = await PDFDocument.create();
  await fs.writeFile(file, await doc.save({ addDefaultPage: false }));   // no blank first page
  return addStatementPages(file, header, sections);
}
