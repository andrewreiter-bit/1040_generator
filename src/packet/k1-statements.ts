/**
 * Supplemental statements for Schedules K-1: the pages real K-1s carry behind "STMT" and "*See attached
 * statement". Each K-1 document gets them appended after its own page(s):
 *
 *   A  Section 199A information (1065 box 20 code Z, 1120-S box 17 code V, 1041 box 14 code I): QBI,
 *      W-2 wages, UBIA of qualified property, SSTB. On the K-1 the box reads "STMT", so these amounts
 *      are only here. → Form 8995 line 1 / Form 8995-A.
 *   B  Box detail for coded deductions and distributions (cash gifts → Schedule A line 11, investment
 *      interest → Form 4952 line 1, distributions → basis only).
 *   C  Partnerships: capital account analysis (tax basis) and share of liabilities, as on items L / K.
 *   Footnotes (0–3 per K-1, drawn from the household seed): Schedule K-3 domestic filing exception,
 *      passive activity grouping, material participation, state apportionment, § 704(c) and
 *      at-risk notes. All are informational: none changes the return.
 *
 * Every line is recorded for the answer key with what it affects (`flowsTo`) or `informational`.
 */
import { ForeignReporting, exceptionNotice } from "../entity/k2";
import fs from "fs-extra";
import { Faker, en } from "@faker-js/faker";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { FakeTaxpayer, ScheduleK1 } from "../faker/taxpayer";
import { k1QbiBusinesses } from "../tax/k1";

export type { Statement, StatementLine } from "./statement-pages";
import { Statement, StatementLine, addStatementPages, wrap } from "./statement-pages";

export interface K1Statements {
  entityName: string;
  ein: string;
  form: string;        // "Schedule K-1 (Form 1065)"
  recipient: string;
  recipientTin: string;
  statements: Statement[];
}

const FORM = { partnership: "Schedule K-1 (Form 1065)", sCorp: "Schedule K-1 (Form 1120-S)", trust: "Schedule K-1 (Form 1041)" } as const;
const OWNER = { partnership: "Partner", sCorp: "Shareholder", trust: "Beneficiary" } as const;
const QBI_BOX = { partnership: "Box 20, Code Z", sCorp: "Box 17, Code V", trust: "Box 14, Code I" } as const;

function recipient(t: FakeTaxpayer, k: ScheduleK1) {
  const spouse = k.owner === "spouse";
  const name = spouse ? `${t.spouseFirstName ?? ""} ${t.spouseLastName ?? t.lastName}` : `${t.firstName} ${t.middleInitial ? t.middleInitial + " " : ""}${t.lastName}`;
  return { name: name.replace(/\s+/g, " ").trim(), tin: (spouse ? t.spouseSSN : t.ssn) ?? "" };
}

/** The footnotes a K-1 carries: drawn from the household seed and the K-1's position. */
function footnotes(t: FakeTaxpayer, k: ScheduleK1, index: number, foreign?: ForeignReporting): StatementLine[] {
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 101 + index * 13);
  const state = /,\s*([A-Z]{2})\s+\d{5}/.exec(k.entityAddress)?.[1] ?? "";
  const pool: Array<[number, string]> = [];
  if (k.type === "partnership") {
    pool.push([0.6, "The partnership meets the domestic filing exception for 2025 and is not providing Schedule K-3. Contact the partnership if you need it to figure a foreign tax credit."]);
    pool.push([0.3, "The partnership has no property with built-in gain or loss under section 704(c); item N is zero."]);
  }
  if (k.type === "sCorp") pool.push([0.5, "The corporation meets the domestic filing exception for 2025 and is not providing Schedule K-3."]);
  if (k.type !== "trust") {
    pool.push([0.4, "All of the entity's trade or business activities are treated as a single activity for passive activity and at-risk purposes (Regulations section 1.469-4)."]);
    pool.push([0.3, k.materialParticipation
      ? "The entity reports that this owner worked in the business during 2025. The owner determines material participation (section 469(h))."
      : "The entity has no information about this owner's participation in its activities. The owner determines whether the activities are passive."]);
    pool.push([0.25, "All amounts are at risk for section 465 purposes; no qualified nonrecourse financing is excluded."]);
  }
  if (state) pool.push([0.35, `State information: 100% of the entity's income is apportioned to ${state}. A state K-1 equivalent is provided separately.`]);
  if (k.type === "trust") pool.push([0.5, "Amounts shown are the beneficiary's share of distributable net income; no excess deductions on termination."]);
  // With foreign taxes the partnership's own reporting decides: the exception notice the instructions
  // require (always, and first), or none at all when it files Schedule K-3 (or can't explain the taxes).
  const DFE = pool[0]?.[1].startsWith("The partnership meets the domestic filing exception") ? pool[0][1] : undefined;
  let picked = pool.filter(([p]) => f.datatype.boolean({ probability: p })).map(([, text]) => text);
  if (foreign && DFE) picked = picked.filter((x) => x !== DFE);
  if (foreign && "exception" in foreign) picked.unshift(exceptionNotice(foreign.exception, t.taxYear));
  return picked.slice(0, 3).map((text) => ({ label: text, informational: true }));
}

/** The statements for one K-1 (empty when it needs none). */
export function k1Statements(t: FakeTaxpayer, k: ScheduleK1, index: number, foreign?: ForeignReporting): K1Statements {
  const who = recipient(t, k);
  const statements: Statement[] = [];
  // § 199A dividends and PTP income go on line 6 of Form 8995 (line 28 of Form 8995-A), with or without a trade or business.
  const reitPtp: StatementLine[] = [
    ...(k.section199aDividends ? [{ label: "Section 199A dividends (qualified REIT dividends), included in ordinary dividends", amount: k.section199aDividends,
      flowsTo: "Form 8995 line 6 / Form 8995-A line 28 (REIT/PTP)", informational: false }] : []),
    ...(k.ptp ? [
      { label: "Publicly traded partnership", text: "Yes (item D). Not a specified service trade or business", informational: true },
      { label: "Section 199A PTP income (loss): ordinary business income (loss), box 1", amount: k.ordinaryIncome,
        flowsTo: "Form 8995 line 6 / Form 8995-A line 28 (REIT/PTP), as allowed under section 469(k)", informational: false },
      ...(k.ptpSale ? [{ label: "Section 199A PTP income: section 751 gain on units sold (box 20, code AB; Statement D)", amount: k.ptpSale.section751Gain,
        flowsTo: "Form 8995 line 6 / Form 8995-A line 28 (REIT/PTP)", informational: false }] : []),
    ] : []),
  ];
  if (!k.qbi && reitPtp.length) statements.push({ id: "A", title: `${QBI_BOX[k.type]} — Section 199A Information`, lines: reitPtp });
  if (k.qbi) {
    const rental = k.qbi.rental, kind = k.type === "sCorp" ? "corporation" : "partnership";
    const businesses = k1QbiBusinesses(k), aggregated = businesses.length > 1;
    statements.push({
      id: "A", title: `${QBI_BOX[k.type]} — Section 199A Information`,
      lines: [
        { label: "Trade or business", text: aggregated ? `${k.entityName}: aggregation of ${businesses.length} trades or businesses (Statement A-1)`
          : rental ? `${k.entityName}: ${businesses[0].name.toLowerCase()}` : k.entityName, informational: true },
        { label: "Qualified business income (loss)", amount: k.qbi.qbi, flowsTo: "Form 8995 line 1 / Form 8995-A line 1 (QBI)", informational: false },
        { label: "W-2 wages", amount: k.qbi.w2Wages, flowsTo: "Form 8995-A line 4 (only above the threshold)", informational: false },
        { label: "Unadjusted basis immediately after acquisition (UBIA) of qualified property", amount: k.qbi.ubia, flowsTo: "Form 8995-A line 7 (only above the threshold)", informational: false },
        { label: "Specified service trade or business", text: k.qbi.sstb ? "Yes" : "No", flowsTo: k.qbi.sstb ? "Schedule A (Form 8995-A)" : undefined, informational: !k.qbi.sstb },
        ...(rental ? [{ label: "Rental real estate trade or business", text: rental.safeHarbor ? "Rev. Proc. 2019-38 safe harbor" : "Section 162", informational: true }] : []),
        { label: "Aggregation", text: aggregated ? `Aggregated by the ${kind} (Reg. 1.199A-4); see Statement A-1` : "None", informational: true },
        ...reitPtp,
      ],
    });
    // Reg. 1.199A-4(c)(3): an entity that aggregates trades or businesses identifies them on each owner's K-1, and the
    // owner reports the aggregation as one (Form 8995 / 8995-A line 1, and Schedule B (Form 8995-A)).
    if (aggregated) statements.push({
      id: "A-1", title: "Aggregation of Trades or Businesses (Regulations Section 1.199A-4)",
      lines: [
        { label: `The ${kind} aggregates its residential and its commercial rental real estate enterprises (Rev. Proc. 2019-38) into a single trade or business. `
          + `It owns all of both for the whole year; they have the same tax year; neither is a specified service trade or business; and they share centralized `
          + `management, accounting and leasing staff and are operated in coordination (Reg. 1.199A-4(b)(1)(v)(B) and (C)). The aggregation is unchanged from the prior year. `
          + `You may not separate these trades or businesses; attach this statement to your Schedule B (Form 8995-A).`, informational: true },
        ...businesses.flatMap((b) => [
          { label: `${b.name} (${k.entityName}, EIN ${k.ein}): qualified business income (loss)`, amount: b.qbi, flowsTo: "Schedule B (Form 8995-A) line 3(c)", informational: false },
          { label: `${b.name}: W-2 wages`, amount: b.w2Wages, flowsTo: "Schedule B (Form 8995-A) line 3(d)", informational: false },
          { label: `${b.name}: UBIA of qualified property`, amount: b.ubia, flowsTo: "Schedule B (Form 8995-A) line 3(e)", informational: false },
        ]),
      ],
    });
  }
  const detail: StatementLine[] = [];
  const dBox = k.type === "partnership" ? "13" : "12";
  if (k.charitableCash) detail.push({ label: `Box ${dBox}, Code A — Cash contributions (60%)`, amount: k.charitableCash, flowsTo: "Schedule A line 11 (if itemizing)", informational: false });
  if (k.investmentInterest) detail.push({ label: `Box ${dBox}, Code H — Investment interest expense`, amount: k.investmentInterest, flowsTo: "Form 4952 line 1", informational: false });
  if (k.distributions) detail.push({ label: `Box ${k.type === "partnership" ? "19, Code A" : "16, Code D"} — Cash and marketable securities distributed`, amount: k.distributions, informational: true });
  if (k.foreignTaxPaid) {
    const k3 = !!foreign && "k2" in foreign;
    detail.push({ label: `${k.type === "trust" ? "Box 14, Code B" : "Box 21"} — Foreign taxes paid (passive category, ${k3 ? "by country on Schedule K-3, Part III, Section 4" : "all reported on this statement"})`, amount: k.foreignTaxPaid, flowsTo: "Schedule 3 line 1", informational: false });
  }
  if (detail.length) statements.push({ id: "B", title: "Deductions, Distributions and Foreign Taxes — Detail", lines: detail });
  if (k.capitalAccount) {
    const c = k.capitalAccount;
    const lines: StatementLine[] = [
      { label: "Method", text: "Tax basis", informational: true },
      { label: "Beginning capital account", amount: c.beginning, informational: true },
      { label: "Capital contributed during the year", amount: c.contributed, informational: true },
      { label: "Current year net income (loss)", amount: c.currentYear, informational: true },
      ...(c.other ? [{ label: "Other increase (decrease): capital of units sold (Statement D)", amount: c.other, informational: true }] : []),
      { label: "Withdrawals and distributions", amount: -c.withdrawals, informational: true },
      { label: "Ending capital account", amount: c.ending, informational: true },
    ];
    const end = k.liabilitiesEnding ?? k.liabilities;
    if (end) {
      lines.push(
        { label: "Share of nonrecourse liabilities (end of year)", amount: end.nonrecourse, informational: true },
        { label: "Share of qualified nonrecourse financing (end of year)", amount: end.qualifiedNonrecourse, informational: true },
        { label: "Share of recourse liabilities (end of year)", amount: end.recourse, informational: true },
      );
    }
    statements.push({ id: "C", title: "Item L — Capital Account Analysis and Item K — Liabilities", lines });
  }
  // A PTP's sales schedule: the units sold, the partnership's adjusted basis for them and the § 751 gain. The
  // broker's Form 1099-B reports the cost as basis; the partner corrects it on Form 8949 (code B).
  if (k.ptpSale) {
    const s = k.ptpSale, capital = Math.round((s.proceeds - s.adjustedBasis - s.section751Gain) * 100) / 100 + 0;
    statements.push({
      id: "D", title: "Sales Schedule — Units Sold During the Year",
      lines: [
        { label: "Units held at the beginning of the year", text: s.unitsHeld.toLocaleString("en-US"), informational: true },
        { label: "Units sold", text: `${s.unitsSold.toLocaleString("en-US")}${s.entire ? " (entire interest; final K-1)" : ""}`, informational: true },
        { label: "Date acquired", text: s.dateAcquired, informational: true },
        { label: "Date sold", text: s.dateSold, informational: true },
        { label: "Gross sales proceeds (Form 1099-B box 1d)", amount: s.proceeds, informational: true },
        { label: "Original cost of units sold (Form 1099-B box 1e)", amount: s.cost, informational: true },
        { label: "Cumulative adjustments to basis (income, losses and distributions since purchase)", amount: Math.round((s.adjustedBasis - s.cost) * 100) / 100 + 0, informational: true },
        { label: "Adjusted basis of units sold", amount: s.adjustedBasis, informational: true },
        { label: "Total gain", amount: Math.round((s.proceeds - s.adjustedBasis) * 100) / 100 + 0, informational: true },
        { label: "Ordinary gain, section 751 (box 20, code AB)", amount: s.section751Gain, flowsTo: "Form 4797 Part II line 10", informational: false },
        { label: capital < 0 ? "Capital loss" : "Capital gain", amount: capital, flowsTo: "Form 8949 Part II, box D (basis adjusted in column (g), code B)", informational: false },
        ...(s.unrecaptured1250Gain ? [{ label: "Unrecaptured section 1250 gain included in the capital gain (Regulations section 1.1(h)-1)", amount: s.unrecaptured1250Gain,
          flowsTo: "Unrecaptured Section 1250 Gain Worksheet line 10", informational: false }] : []),
      ],
    });
  }
  const notes = footnotes(t, k, index, foreign);
  if (notes.length) statements.push({ id: "Footnotes", title: "Additional Information", lines: notes, footnotes: true });
  return { entityName: k.entityName, ein: k.ein, form: FORM[k.type], recipient: who.name, recipientTin: who.tin, statements };
}

// ── Drawing ───────────────────────────────────────────────────────────────────

const PAGE: [number, number] = [612, 792];
const M = 54;

/**
 * Append the statement pages to a filled K-1 PDF. Returns, for each statement, the 0-based page index
 * (within that PDF) it starts on, or an empty array when there is nothing to add.
 */
export async function appendK1Statements(pdfPath: string, s: K1Statements, taxYear: number): Promise<number[]> {
  const sections = s.statements.map((st) => (st.id === "Footnotes" ? st : { ...st, title: `Statement ${st.id} — ${st.title}` }));
  const { startPages } = await addStatementPages(pdfPath, { title: s.entityName, titleRight: `EIN ${s.ein}`, subtitle: `${s.form} ${taxYear} — Supplemental Information`, detail: `${s.recipient}   ${s.recipientTin}` }, sections);
  return startPages;
}

// ── Cover letter ──────────────────────────────────────────────────────────────

/**
 * Insert a one-page cover letter before a filled K-1 (fill --k1-letters), the way K-1 packages arrive
 * from the entity. Informational only. Returns the number of pages inserted (1).
 */
export async function prependK1Letter(pdfPath: string, s: K1Statements, k: ScheduleK1, taxYear: number): Promise<number> {
  const doc = await PDFDocument.load(await fs.readFile(pdfPath), { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.1, 0.1);
  const page = doc.insertPage(0, PAGE);
  const [street, ...rest] = k.entityAddress.split(", ");
  let y = PAGE[1] - M - 10;
  const line = (text: string, f = font, size = 10, gap = 14) => { page.drawText(text, { x: M, y, size, font: f, color: ink }); y -= gap; };
  line(k.entityName, bold, 13, 16);
  line(street);
  line(rest.join(", "), font, 10, 30);
  const due = k.type === "trust" ? `April 15, ${taxYear + 1}` : `March 16, ${taxYear + 1}`;
  line(due, font, 10, 26);
  line(s.recipient);
  line(`Re: ${taxYear} ${s.form}`, font, 10, 26);
  const role = k.type === "partnership" ? "Partner" : k.type === "sCorp" ? "Shareholder" : "Beneficiary";
  line(`Dear ${role}:`, font, 10, 22);
  const paras = [
    `Enclosed is your ${taxYear} ${s.form} from ${k.entityName.replace(/\.$/, "")}. It reports your share of the ${k.type === "trust" ? "estate's or trust's" : "entity's"} income, deductions and credits for the year. Please give it to the person who prepares your income tax return.`,
    s.statements.length ? "Some amounts are reported on the attached supplemental statement rather than on the K-1 itself (for example, the section 199A information). Please keep the statement with your K-1." : "",
    k.type === "trust" ? "Amounts shown are your share of the trust's distributable net income. This is not a statement of cash you received." : "The amounts shown are not the cash you received; distributions are reported separately and generally reduce your basis.",
    "We are unable to give tax advice. If you have questions about how to report these amounts, please consult your tax advisor.",
  ].filter(Boolean);
  for (const para of paras) {
    for (const row of wrap(para, font, 10, PAGE[0] - 2 * M)) line(row);
    y -= 8;
  }
  y -= 10;
  line("Sincerely,", font, 10, 30);
  line(k.type === "trust" ? "Fiduciary" : k.type === "sCorp" ? "Tax Department" : "General Partner");
  line(k.entityName);
  await fs.writeFile(pdfPath, await doc.save());
  return 1;
}
