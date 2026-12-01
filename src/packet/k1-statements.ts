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
import fs from "fs-extra";
import { Faker, en } from "@faker-js/faker";
import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import { FakeTaxpayer, ScheduleK1 } from "../faker/taxpayer";

export interface StatementLine {
  label: string;
  /** Dollar amount, when the line has one. */
  amount?: number;
  /** Non-dollar value ("Yes", "None", a percentage). */
  text?: string;
  /** Where the amount goes on the return; absent when informational. */
  flowsTo?: string;
  informational: boolean;
}

export interface Statement {
  id: string;          // "A", "B", "C", "Footnotes"
  title: string;
  lines: StatementLine[];
}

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
function footnotes(t: FakeTaxpayer, k: ScheduleK1, index: number): StatementLine[] {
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
  const picked = pool.filter(([p]) => f.datatype.boolean({ probability: p })).slice(0, 3);
  return picked.map(([, text]) => ({ label: text, informational: true }));
}

/** The statements for one K-1 (empty when it needs none). */
export function k1Statements(t: FakeTaxpayer, k: ScheduleK1, index: number): K1Statements {
  const who = recipient(t, k);
  const statements: Statement[] = [];
  if (k.qbi) {
    statements.push({
      id: "A", title: `${QBI_BOX[k.type]} — Section 199A Information`,
      lines: [
        { label: "Trade or business", text: k.entityName, informational: true },
        { label: "Qualified business income (loss)", amount: k.qbi.qbi, flowsTo: "Form 8995 line 1 / Form 8995-A line 1 (QBI)", informational: false },
        { label: "W-2 wages", amount: k.qbi.w2Wages, flowsTo: "Form 8995-A line 4 (only above the threshold)", informational: false },
        { label: "Unadjusted basis immediately after acquisition (UBIA) of qualified property", amount: k.qbi.ubia, flowsTo: "Form 8995-A line 7 (only above the threshold)", informational: false },
        { label: "Specified service trade or business", text: k.qbi.sstb ? "Yes" : "No", flowsTo: k.qbi.sstb ? "Schedule A (Form 8995-A)" : undefined, informational: !k.qbi.sstb },
        { label: "Aggregation", text: "None", informational: true },
      ],
    });
  }
  const detail: StatementLine[] = [];
  const dBox = k.type === "partnership" ? "13" : "12";
  if (k.charitableCash) detail.push({ label: `Box ${dBox}, Code A — Cash contributions (60%)`, amount: k.charitableCash, flowsTo: "Schedule A line 11 (if itemizing)", informational: false });
  if (k.investmentInterest) detail.push({ label: `Box ${dBox}, Code H — Investment interest expense`, amount: k.investmentInterest, flowsTo: "Form 4952 line 1", informational: false });
  if (k.distributions) detail.push({ label: `Box ${k.type === "partnership" ? "19, Code A" : "16, Code D"} — Cash and marketable securities distributed`, amount: k.distributions, informational: true });
  if (k.foreignTaxPaid) detail.push({ label: `${k.type === "trust" ? "Box 14, Code B" : "Box 21"} — Foreign taxes paid (passive category, all reported on this statement)`, amount: k.foreignTaxPaid, flowsTo: "Schedule 3 line 1", informational: false });
  if (detail.length) statements.push({ id: "B", title: "Deductions, Distributions and Foreign Taxes — Detail", lines: detail });
  if (k.capitalAccount) {
    const c = k.capitalAccount;
    const lines: StatementLine[] = [
      { label: "Method", text: "Tax basis", informational: true },
      { label: "Beginning capital account", amount: c.beginning, informational: true },
      { label: "Capital contributed during the year", amount: c.contributed, informational: true },
      { label: "Current year net income (loss)", amount: c.currentYear, informational: true },
      { label: "Withdrawals and distributions", amount: -c.withdrawals, informational: true },
      { label: "Ending capital account", amount: c.ending, informational: true },
    ];
    if (k.liabilities) {
      lines.push(
        { label: "Share of nonrecourse liabilities (end of year)", amount: k.liabilities.nonrecourse, informational: true },
        { label: "Share of qualified nonrecourse financing (end of year)", amount: k.liabilities.qualifiedNonrecourse, informational: true },
        { label: "Share of recourse liabilities (end of year)", amount: k.liabilities.recourse, informational: true },
      );
    }
    statements.push({ id: "C", title: "Item L — Capital Account Analysis and Item K — Liabilities", lines });
  }
  const notes = footnotes(t, k, index);
  if (notes.length) statements.push({ id: "Footnotes", title: "Additional Information", lines: notes });
  return { entityName: k.entityName, ein: k.ein, form: FORM[k.type], recipient: who.name, recipientTin: who.tin, statements };
}

// ── Drawing ───────────────────────────────────────────────────────────────────

const PAGE: [number, number] = [612, 792];
const M = 54;
const money = (n: number) => (n < 0 ? `(${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > width && line) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/**
 * Append the statement pages to a filled K-1 PDF. Returns, for each statement, the 0-based page index
 * (within that PDF) it starts on, or an empty array when there is nothing to add.
 */
export async function appendK1Statements(pdfPath: string, s: K1Statements, taxYear: number): Promise<number[]> {
  if (!s.statements.length) return [];
  const doc = await PDFDocument.load(await fs.readFile(pdfPath), { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.1, 0.1), rule = rgb(0.55, 0.55, 0.55);
  const starts: number[] = [];
  let page!: PDFPage;
  let y = 0;
  let pageNo = 0;
  const newPage = () => {
    page = doc.addPage(PAGE);
    pageNo++;
    y = PAGE[1] - M;
    page.drawText(`${s.entityName}`, { x: M, y, size: 11, font: bold, color: ink });
    page.drawText(`EIN ${s.ein}`, { x: PAGE[0] - M - font.widthOfTextAtSize(`EIN ${s.ein}`, 9), y, size: 9, font, color: ink });
    y -= 14;
    page.drawText(`${s.form} ${taxYear} — Supplemental Information`, { x: M, y, size: 9, font, color: ink });
    const pg = `Page ${pageNo}`;
    page.drawText(pg, { x: PAGE[0] - M - font.widthOfTextAtSize(pg, 9), y, size: 9, font, color: ink });
    y -= 12;
    page.drawText(`${s.recipient}   ${s.recipientTin}`, { x: M, y, size: 9, font, color: ink });
    y -= 8;
    page.drawLine({ start: { x: M, y }, end: { x: PAGE[0] - M, y }, thickness: 0.8, color: rule });
    y -= 20;
  };
  newPage();
  const amountX = PAGE[0] - M;
  const labelW = PAGE[0] - 2 * M - 110;
  for (const st of s.statements) {
    if (y < M + 80) newPage();
    starts.push(doc.getPageCount() - 1);
    const title = st.id === "Footnotes" ? st.title : `Statement ${st.id} — ${st.title}`;
    page.drawText(title, { x: M, y, size: 10, font: bold, color: ink });
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: PAGE[0] - M, y }, thickness: 0.4, color: rule });
    y -= 14;
    st.lines.forEach((ln, i) => {
      const text = st.id === "Footnotes" ? `${i + 1}. ${ln.label}` : ln.label;
      const rows = wrap(text, font, 9, st.id === "Footnotes" ? PAGE[0] - 2 * M : labelW);
      if (y - rows.length * 12 < M) newPage();
      rows.forEach((row, r) => {
        page.drawText(row, { x: M + (st.id === "Footnotes" && r ? 12 : 0), y, size: 9, font, color: ink });
        if (r === 0) {
          const v = ln.amount != null ? money(ln.amount) : ln.text ?? "";
          if (v && st.id !== "Footnotes") page.drawText(v, { x: amountX - font.widthOfTextAtSize(v, 9), y, size: 9, font, color: ink });
        }
        y -= 12;
      });
      y -= 3;
    });
    y -= 16;
  }
  await fs.writeFile(pdfPath, await doc.save());
  return starts;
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
