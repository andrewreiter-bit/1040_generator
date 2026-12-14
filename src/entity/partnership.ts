/**
 * Partnerships behind a household's Schedules K-1 (Form 1065), 2025 and later.
 *
 * As with the S corporations (src/entity/s-corp.ts), the household's K-1 is the fixed point: every
 * partnership total is the household's K-1 amount divided by its share, and the household's K-1 prints
 * exactly as it does on the 1040 packet. The rest belongs to two or three made-up partners, none with
 * 50% or more. The household holds 50% or more only when it rents the partnership its building (a self-rental,
 * src/faker/self-rental.ts): Schedule B question 2b is then Yes, with Schedule B-1. Their K-1s are the remainder of each total split by
 * their shares, and Schedule K is the sum of all the K-1s to the cent. Two things are not pro rata:
 *   - Guaranteed payments are paid to a partner for their work, not by share: Schedule K line 4 is the
 *     household's plus any made-up general partner's, and page 1 line 10 is the same total. A rental
 *     partnership pays only the household's, and deducts them on Form 8825 (Schedule A line 30, "Other",
 *     split over the properties), not page 1; they're active income on the Analysis of Net Income.
 *   - Self-employment earnings (box 14, code A) follow each partner: a general partner's ordinary
 *     income plus guaranteed payments, a limited partner's guaranteed payments only.
 *
 * Page 1 is built backward from line 23 (box 1): salaries come from the K-1's § 199A W-2 wages (the
 * partners' own pay is guaranteed payments, never wages), other deductions are drawn, and gross receipts
 * are what's left. About half the business partnerships placed property in service during the year and
 * attach Form 4562 (as with the S corporations; see drawAdditions in src/entity/common.ts). A rental
 * partnership (box 2) has no trade or business: page 1 is blank and its properties are on Form 8825, as an
 * S corporation's are, with Form 4562 for a property bought during the year (bought for cash, so the debt
 * is spread over the others) and Schedule A (Form 8825) for other deductions (drawOtherDeductions).
 *
 * The books are on the tax basis, as item L of every K-1 is: book and tax depreciation are the same, so
 * Schedule M-1's only reconciling item is guaranteed payments (line 3), and Schedule M-2 is the sum of
 * the partners' item L. The partnership's debt is what the partners' item K says, unchanged through the
 * year (the household's K-1 prints the same item K at both dates): nonrecourse and qualified nonrecourse
 * loans on Schedule L line 18, the general partners' recourse debt on lines 16 and 19b. Interest is that
 * debt times a drawn rate. Cash is what makes the balance sheet balance at each date; when the property
 * needs more than the partners' capital and the debt cover, the made-up partners put in more capital
 * (a higher beginning balance).
 *
 * A partnership with total assets of $10 million or more (or total receipts of $35 million or more)
 * files Schedule M-3. Under $50 million of total assets it completes only Part I and keeps Schedule M-1
 * in place of Parts II and III: the books and records are on the tax basis, so Part I line 11 is Schedule
 * M-1 line 1. From $50 million it completes Parts II and III (ScheduleM3Parts) and Form 8916-A, and
 * Schedule M-1 is blank. Schedule C (Form 1065) goes with either, all No.
 *
 * Not built here yet (a partnership that needs one is skipped, with the reason):
 *   - gross receipts over $31 million with business interest: Form 8990
 * Schedule K's capital gains (lines 8 and 9a) are behind Schedule D (Form 1065), and its foreign taxes (line 21)
 * behind Schedules K-2 and K-3, or an exception to filing them (src/entity/k2.ts). A product business has cost of goods sold on Form 1125-A, as an S
 * corporation does; page 1 avoids other deductions, which need a statement.
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer, K1Qbi, K1RentalQbi, ScheduleK1 } from "../faker/taxpayer";
import { validSsn } from "../faker/tin";
import { zipInState } from "../faker/zip";
import { includedK1s } from "../tax/k1";
import { drawBuildingSale } from "../faker/k1";
import { selfRentPaidBy } from "../faker/self-rental";
import { ForeignReporting, foreignReporting } from "./k2";
import { ACTIVITIES, CogsDraw, OtherDeductionsDraw, SaleDraw, Form1125A, Form4562, Form8825, Purchase, RentalProperty, ScheduleD, buildForm1125A, buildForm4562, buildRentalForm4562, buildRentals, buildScheduleD, dateIn, drawAdditions, drawBooks, drawCogs, drawOtherDeductions, drawPurchase, drawSale, money, propertyLabel, productOf, rentalQbiOf, rentalQbiTotals, round2, split } from "./common";

export interface Partner {
  firstName: string;
  lastName: string;
  ssn: string;
  street: string; city: string; state: string; zip: string;
  phone: string;
  /** Percentage of profit, loss and capital (item J), three decimals at most. */
  pct: number;
  /** The household member this is, if any (their K-1 is the household's). */
  household?: "primary" | "spouse";
  /** General partner (or LLC member-manager), item G. */
  general: boolean;
  k1: ScheduleK1;
}

/** Partners holding 50% or more of profit, loss or capital (Schedule B question 2b, Schedule B-1 Part II). */
export const majorityPartners = (c: { partners: Partner[] }) => c.partners.filter((x) => x.pct >= 50);

export interface Page1 {
  grossReceipts: number; returns: number; balance: number;
  totalIncome: number;
  salaries: number;
  /** Line 10. */
  guaranteedPayments: number;
  repairs: number; badDebts: number; rents: number; taxes: number; interest: number;
  /** Lines 16a and 16c: depreciation (Form 4562 line 22 when there is one). */
  depreciation: number;
  retirement: number; benefits: number;
  totalDeductions: number;
  /** Line 23. */
  ordinary: number;
}

/** Schedule K: the partnership's totals of the K-1 boxes we draw. */
export interface ScheduleK {
  line1: number; line2: number; line4a: number; line4c: number; line5: number; line6a: number; line6b: number;
  line8: number; line9a: number; line13a: number; line13c: number; line14a: number; line19a: number; line21: number;
  /** Lines 9c (unrecaptured § 1250 gain) and 10 (net § 1231 gain): a rental building sold (Form 4797). */
  line9c?: number; line10?: number;
  /** § 199A totals behind the box 20 code Z statements. */
  qbi?: K1Qbi;
}

/** Schedule L at one date. */
export interface BalanceSheet {
  cash: number;
  /** Lines 2a and 2b (accrual method only). */
  receivables: number; allowance: number;
  /** Line 3: a product business's inventory (Form 1125-A line 1 at January 1, line 7 at year end). */
  inventory?: number;
  /** Lines 9a and 9b. */
  depreciable: number; accumulatedDepreciation: number;
  /** Line 11: a rental partnership's land. */
  land: number;
  /** Line 14. */
  totalAssets: number;
  /** Line 16: the part of the general partners' recourse debt due within a year. */
  notesCurrent: number;
  /** Line 18: nonrecourse and qualified nonrecourse loans. */
  nonrecourse: number;
  /** Line 19b: the rest of the recourse debt. */
  notesLongTerm: number;
  /** Line 21: the partners' item L balances. */
  capital: number;
  /** Line 22. */
  totalLiabilitiesCapital: number;
}

export interface Books {
  begin: BalanceSheet;
  end: BalanceSheet;
  /** Schedule M-1 (tax basis): net income per books, guaranteed payments, and the total. */
  m1: { line1: number; line3: number; line5: number; line9: number };
  /** Schedule M-2: the partners' item L added up. */
  m2: { line1: number; line2a: number; line3: number; line5: number; line6a: number; line8: number; line9: number };
}

/**
 * Schedule M-3. Part I: the partnership has no SEC Form 10-K and no non-tax-basis income statement (lines
 * 1a to 1c are No), so lines 2 to 3b are skipped and line 4a is net income per its books and records, on
 * the tax basis (line 4b). Under $50 million of total assets it completes Schedule M-1 in place of Parts II
 * and III; from $50 million it completes them (`parts`) and files no Schedule M-1.
 */
export interface ScheduleM3 {
  /** Box A: total assets at the end of the year of $10 million or more. */
  boxA: boolean;
  /** Box C: total receipts of $35 million or more (entered beside it). */
  boxC: boolean;
  totalReceipts: number;
  /** Lines 4a and 11: Schedule M-1 line 1. */
  netIncome: number;
  /** Line 12a: the partnership's own total assets and liabilities (Schedule L lines 14 and 16 to 19b), end of year. */
  assets: number;
  liabilities: number;
  /** Parts II and III, when total assets are $50 million or more. */
  parts?: ScheduleM3Parts;
}

/** One line of Schedule M-3 Part II or III: (a) per income statement, (b) temporary and (c) permanent differences, (d) per return. */
export type M3Line = { a?: number; b?: number; c?: number; d?: number };
/**
 * Schedule M-3 Parts II and III, on tax-basis books: book and tax are the same, so each item's amount is in
 * columns (a) and (d), except
 *   - guaranteed payments (Part III line 9): a book expense in (a); income on Schedule K line 4, so (c) is
 *     its negative and (d), the page 1 or Form 8825 deduction less Schedule K line 4, is zero;
 *   - capital gains (lines 21a to 21c): the book gain on line 21a column (a), reversed in column (b), and the
 *     gross gains and losses from Schedule D on lines 21b and 21c, in columns (b) and (d); a rental
 *     partnership's Form 4797 gain (furnishings sold) in line 21a's book gain and on line 21d.
 * Part II line 25 holds everything else (receipts, rents and the other expenses, and foreign taxes, which
 * are withholding), so line 26 column (d) is the Analysis of Net Income line 1 and column (a) is Part I line 11.
 * Part II income is positive; Part III expenses are positive, and line 31 enters Part II line 24 negated.
 */
export interface ScheduleM3Parts {
  part2: Partial<Record<"6" | "11" | "15" | "21a" | "21b" | "21c" | "21d" | "21g" | "23" | "24" | "25" | "26", M3Line>>;
  part3: Partial<Record<"9" | "13" | "25" | "26" | "27" | "31", M3Line>>;
}

/** Analysis of Net Income (Loss) per Return: line 1, and line 2 by partner type (all partners are individuals). */
export interface Analysis {
  line1: number;
  general: { active: number; passive: number };
  limited: { active: number; passive: number };
}

export interface PartnershipReturn {
  /** Index into includedK1s(household): the K-1 this partnership is derived from. */
  k1Index: number;
  name: string;
  ein: string;
  street: string; city: string; state: string; zip: string;
  /** Schedule B question 1, from the name. */
  entityType: "LP" | "LLC";
  started: string;
  activityCode: string; activity: string; product: string;
  /** Item F: Schedule L line 14, end of year. */
  totalAssets: number;
  /** Total receipts as Schedule B question 4 defines them. */
  totalReceipts: number;
  /** Schedule B question 4 (the form is still completed in full: it may be, and item L is on every K-1). */
  smallPartnership: boolean;
  form8825?: Form8825;
  /** Form 4562, when property was placed in service during the year (a business partnership only). */
  form4562?: Form4562;
  /** Form 1125-A, for a product business (page 1 line 2). */
  form1125A?: Form1125A;
  /** Schedule D, behind Schedule K's capital gains (src/entity/common.ts, buildScheduleD). */
  scheduleD?: ScheduleD;
  /** Schedules K-2 and K-3, or the exception to filing them, when Schedule K line 21 has foreign taxes. */
  foreign?: ForeignReporting;
  /** Schedule M-3 Part I (with Schedule C (Form 1065)), when total assets or receipts call for it. */
  m3?: ScheduleM3;
  books: Books;
  accounting: "cash" | "accrual";
  partners: Partner[];
  /** Index into partners: the partnership representative (a general partner where there is one). */
  representative: number;
  page1: Page1;
  k: ScheduleK;
  analysis: Analysis;
  files1099s: boolean;
}

export type PartnershipResult = { partnership: PartnershipReturn } | { k1Index: number; entityName: string; skipped: string };

/** The K-1's item L increase: income items less deductions, tax basis (as src/faker/k1.ts figures it). */
const currentYearOf = (k: ScheduleK1) => round2(k.ordinaryIncome + k.rentalRealEstate + k.interest + k.ordinaryDividends + k.shortTermGain
  + k.longTermGain + (k.section1231Gain ?? 0) - k.charitableCash - k.investmentInterest - k.foreignTaxPaid);

function deriveOne(t: FakeTaxpayer, k: ScheduleK1, k1Index: number): PartnershipResult {
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 101 + 13 * k1Index);
  const p = k.ownershipPct / 100;
  const skip = (why: string): PartnershipResult => ({ k1Index, entityName: k.entityName, skipped: why });

  // ── Draws, in a fixed order whatever the partnership turns out to be ──
  const others = Math.max(2, f.number.int({ min: 1, max: 3 }));
  const weights = Array.from({ length: 3 }, () => f.number.float({ min: 0.5, max: 2, fractionDigits: 3 }));
  const people = Array.from({ length: 3 }, () => ({
    sex: f.helpers.arrayElement(["female", "male"] as const),
    area: f.number.int({ min: 100, max: 665 }), group: f.string.numeric(2), serial: f.string.numeric(4),
    street: f.location.streetAddress(), city: f.location.city(), zipDraw: f.location.zipCode("#####"),
    phone: f.string.numeric(3) + f.string.numeric(4),
    general: f.datatype.boolean({ probability: 0.3 }), active: f.datatype.boolean({ probability: 0.5 }),
    gpGo: f.datatype.boolean({ probability: 0.6 }), gp: money(f, 12000, 90000),
  }));
  const names = people.map((x) => ({ first: f.person.firstName(x.sex), last: f.person.lastName() }));
  const nearby = f.datatype.boolean({ probability: 0.7 });
  const activity = f.number.int({ min: 0, max: 99 });
  const started = dateIn(f, 2004, 2021);
  const accrual0 = f.datatype.boolean({ probability: 0.35 });
  const r = {
    licenses: money(f, 400, 6000), retirementGo: f.datatype.boolean({ probability: 0.5 }), retirement: f.number.float({ min: 0.02, max: 0.06, fractionDigits: 3 }),
    benefitsGo: f.datatype.boolean({ probability: 0.7 }), benefits: f.number.float({ min: 0.03, max: 0.12, fractionDigits: 3 }),
    rents: f.number.float({ min: 0.04, max: 0.15, fractionDigits: 3 }), repairs: f.number.float({ min: 0.005, max: 0.03, fractionDigits: 3 }),
    badDebtsGo: f.datatype.boolean({ probability: 0.2 }), badDebts: f.number.float({ min: 0.001, max: 0.01, fractionDigits: 4 }),
    returnsGo: f.datatype.boolean({ probability: 0.3 }), returns: f.number.float({ min: 0.003, max: 0.02, fractionDigits: 4 }),
    files1099s: f.datatype.boolean({ probability: 0.8 }),
    recourseGo: f.datatype.boolean({ probability: 0.5 }), recourseShare: f.number.float({ min: 0.05, max: 0.2, fractionDigits: 3 }),
  };
  const b = drawBooks(t, k1Index);

  const rental = k.rentalRealEstate !== 0;
  if (!rental && !k.qbi) return skip("no § 199A statement to take the partnership's W-2 wages from");
  const entityType: "LP" | "LLC" = / LP$/.test(k.entityName) ? "LP" : "LLC";

  // ── Partners: the household member, then the others; their percentages make 100%, none of the others at 50% or more ──
  let w = weights.slice(0, others);
  const pctSplit = (ws: number[]) => {
    const x = split(100, k.ownershipPct, ws).map((v) => Math.round(v * 1000) / 1000);
    x[others - 1] = Math.round((100 - k.ownershipPct - x.slice(0, -1).reduce((a, v) => a + v, 0)) * 1000) / 1000;
    return x;
  };
  let otherPct = pctSplit(w);
  if (otherPct.some((x) => x >= 50)) { w = w.map(() => 1); otherPct = pctSplit(w); }

  // General partners: an LP needs at least one; the household's K-1 says whether it is one.
  const general = people.slice(0, others).map((x) => x.general);
  if (entityType === "LP" && !k.generalPartner && !general.some(Boolean)) general[0] = true;
  const material = people.slice(0, others).map((x, i) => general[i] && x.active);
  const gpPaid = people.slice(0, others).map((x, i) => (!rental && material[i] && x.gpGo ? x.gp : 0));

  // ── Each pro-rata item: the partnership total, the household's share as its K-1 prints, the rest split ──
  const total = (x: number) => round2(x / p);
  const L = k.liabilities ?? { nonrecourse: 0, qualifiedNonrecourse: 0, recourse: 0 };
  const C = k.capitalAccount!;
  const items = {
    ordinaryIncome: k.ordinaryIncome, rentalRealEstate: k.rentalRealEstate, interest: k.interest, ordinaryDividends: k.ordinaryDividends,
    qualifiedDividends: k.qualifiedDividends, shortTermGain: k.shortTermGain, longTermGain: k.longTermGain, charitableCash: k.charitableCash,
    investmentInterest: k.investmentInterest, distributions: k.distributions, foreignTaxPaid: k.foreignTaxPaid,
    qbi: k.qbi?.qbi ?? 0, w2Wages: k.qbi?.w2Wages ?? 0, ubia: k.qbi?.ubia ?? 0, section199aDividends: k.section199aDividends ?? 0,
    section1231Gain: k.section1231Gain ?? 0, unrecaptured1250Gain: k.unrecaptured1250Gain ?? 0,
    nonrecourse: L.nonrecourse, qualifiedNonrecourse: L.qualifiedNonrecourse, beginning: C.beginning, contributed: C.contributed,
  };
  const totals = Object.fromEntries(Object.entries(items).map(([key, v]) => [key, total(v)])) as typeof items;
  const shares = Object.fromEntries(Object.entries(items).map(([key, v]) => [key, split(totals[key as keyof typeof items], v, w)])) as Record<keyof typeof items, number[]>;

  // Recourse debt is the general partners' alone, shared by their percentages. If the household is a
  // general partner its K-1 fixes the total; otherwise it is drawn (a share of the nonrecourse debt).
  const gpPct = otherPct.reduce((a, x, i) => a + (general[i] ? x : 0), k.generalPartner ? k.ownershipPct : 0);
  const recourseTotal = k.generalPartner ? (L.recourse ? round2(L.recourse * gpPct / k.ownershipPct) : 0)
    : r.recourseGo && general.some(Boolean) ? round2((totals.nonrecourse + totals.qualifiedNonrecourse) * r.recourseShare) : 0;
  const recourse = general.map(() => 0);
  {
    const gps = general.map((g, i) => (g ? i : -1)).filter((i) => i >= 0);
    let left = round2(recourseTotal - (k.generalPartner ? L.recourse : 0));
    gps.forEach((i, j) => {
      const v = j === gps.length - 1 ? left : round2((recourseTotal * otherPct[i]) / gpPct);
      recourse[i] = v; left = round2(left - v);
    });
  }

  const owner = k.owner === "spouse" ? "spouse" : "primary";
  const household: Partner = {
    firstName: owner === "spouse" ? (t.spouseFirstName ?? "") : t.firstName,
    lastName: owner === "spouse" ? (t.spouseLastName ?? t.lastName) : t.lastName,
    ssn: (owner === "spouse" ? t.spouseSSN : t.ssn) ?? "",
    street: t.streetAddress, city: t.city, state: t.state, zip: t.zipCode, phone: t.phone,
    pct: k.ownershipPct, household: owner, general: !!k.generalPartner, k1: k,
  };
  const [pStreet, pCity = "", pStZip = ""] = k.entityAddress.split(", ");
  const [pState = t.state, pZip = ""] = pStZip.split(" ");
  const made0: Partner[] = people.slice(0, others).map((x, i): Partner => {
    const state = nearby ? pState : t.state;
    const pick = (key: keyof typeof items) => shares[key][i];
    const k1: ScheduleK1 = {
      type: "partnership", owner: "primary", entityName: k.entityName, ein: k.ein, entityAddress: k.entityAddress,
      ownershipPct: otherPct[i], generalPartner: general[i], materialParticipation: material[i],
      ...(rental && general[i] ? { activeParticipation: x.active } : {}),
      ordinaryIncome: pick("ordinaryIncome"), rentalRealEstate: pick("rentalRealEstate"), guaranteedPayments: gpPaid[i],
      interest: pick("interest"), ordinaryDividends: pick("ordinaryDividends"), qualifiedDividends: pick("qualifiedDividends"),
      shortTermGain: pick("shortTermGain"), longTermGain: pick("longTermGain"),
      ...(totals.section1231Gain ? { section1231Gain: pick("section1231Gain"), unrecaptured1250Gain: pick("unrecaptured1250Gain") } : {}),
      charitableCash: pick("charitableCash"), investmentInterest: pick("investmentInterest"),
      selfEmploymentEarnings: round2((general[i] ? pick("ordinaryIncome") : 0) + gpPaid[i]),
      distributions: pick("distributions"), foreignTaxPaid: pick("foreignTaxPaid"),
      ...(k.qbi ? { qbi: { qbi: pick("qbi"), w2Wages: pick("w2Wages"), ubia: pick("ubia"), sstb: k.qbi.sstb } } : {}),
      ...(totals.section199aDividends ? { section199aDividends: pick("section199aDividends") } : {}),
      liabilities: { nonrecourse: pick("nonrecourse"), qualifiedNonrecourse: pick("qualifiedNonrecourse"), recourse: recourse[i] },
    };
    // Item L as the faker figures it: the beginning balance covers the year's withdrawals.
    const cy = currentYearOf(k1), contributed = pick("contributed"), withdrawals = k1.distributions;
    const beginning = Math.max(pick("beginning"), round2(withdrawals - cy - contributed + 1000));
    k1.capitalAccount = { beginning, contributed, currentYear: cy, withdrawals, ending: round2(beginning + contributed + cy - withdrawals) };
    return {
      firstName: names[i].first, lastName: names[i].last, ssn: validSsn(x.area, x.group, x.serial),
      street: x.street, city: x.city, state, zip: zipInState(state, x.zipDraw), phone: `(${t.phone.slice(1, 4)}) ${x.phone.slice(0, 3)}-${x.phone.slice(3)}`,
      pct: otherPct[i], general: general[i], k1,
    };
  });

  // A product business (about a third of the partnerships that aren't specified service trades) has cost of
  // goods sold on Form 1125-A and keeps its books on the accrual method. If its gross receipts would pass
  // $31 million (no longer a small business taxpayer, so § 263A would apply) or it would be skipped, it's
  // built as a service business instead, so the partnerships built and skipped don't change.
  const cogsDraw = drawCogs(t, k1Index);
  if (!rental && cogsDraw.go && !k.qbi!.sstb) {
    const built = build(cogsDraw);
    if ("partnership" in built && built.partnership.page1.grossReceipts <= 31_000_000) return built;
  }
  if (!rental) return build(undefined);
  // A rental partnership that bought one of its properties during the year attaches Form 4562 for it; if
  // that one would be skipped, it's built as though it owned them all at January 1 instead. Other
  // deductions (Schedule A (Form 8825)) are dropped first, the same way.
  const purchase = drawPurchase(t, k1Index);
  const other = drawOtherDeductions(t, k1Index);
  const sale = drawSale(t, k1Index);
  // A building sold (the K-1's boxes 10 and 9c): the same draw as the household's K-1, in the partnership's figures (a
  // gain on the K-1 means the draw's gain, even where a loss was drawn and didn't fit the household's basis).
  const buildingDraw = k.section1231Gain ? drawBuildingSale(t, k1Index, k.section1231Gain > 0) : undefined;
  if (k.section1231Gain && !buildingDraw) return skip("a section 1231 gain on the K-1 that isn't a building sale drawn for it");
  const building = buildingDraw && { draw: buildingDraw, gain: totals.section1231Gain, unrecaptured: totals.unrecaptured1250Gain };
  let built: PartnershipResult | undefined;
  for (const p of purchase && b.properties >= 2 ? [purchase, undefined] : [undefined]) {
    for (const o of other ? [other, undefined] : [undefined]) {
      built = build(undefined, p, o);
      if ("partnership" in built) return built;
    }
  }
  return built!;

  /** Page 1 (or Form 8825), Schedule K and the books. Works on copies of the made-up partners, whose capital it may raise. */
  function build(cogs: CogsDraw | undefined, bought?: Purchase, other?: OtherDeductionsDraw): PartnershipResult {
  const made = made0.map((x) => ({ ...x, k1: { ...x.k1, capitalAccount: { ...x.k1.capitalAccount! } } }));
  const partners = [household, ...made];
  const accrual = accrual0 || !!cogs;
  let rentalQbi: (K1Qbi & { rental: K1RentalQbi }) | undefined;
  let form1125A: Form1125A | undefined;

  const sum = (fn: (x: ScheduleK1) => number) => round2(partners.reduce((a, x) => a + fn(x.k1), 0));
  const gpTotal = sum((x) => x.guaranteedPayments);
  const debt = round2(totals.nonrecourse + totals.qualifiedNonrecourse + recourseTotal);
  const ordinary = totals.ordinaryIncome;

  let page1: Page1;
  let form8825: Form8825 | undefined;
  let form4562: Form4562 | undefined;
  let depreciable: number, accEnd: number, land = 0, landB = 0, depreciation: number, receiptsBase: number, additions = 0;
  let act: readonly [string, string, string];
  if (rental) {
    // A property bought during the year was bought for cash: the debt (item K) is the same at both dates.
    form8825 = buildRentals(b, totals.rentalRealEstate, 0, pState, debt, bought,
      { other, guaranteedPayments: gpTotal, ...(sale ? { sale: { draw: sale, taxYear: t.taxYear } } : {}), ...(building ? { building } : {}) });
    page1 = {
      grossReceipts: 0, returns: 0, balance: 0, totalIncome: 0, salaries: 0, guaranteedPayments: 0, repairs: 0, badDebts: 0, rents: 0,
      taxes: 0, interest: 0, depreciation: 0, retirement: 0, benefits: 0, totalDeductions: 0, ordinary: 0,
    };
    const props = form8825.properties;
    const add = (fn: (x: RentalProperty) => number) => round2(props.reduce((a, x) => a + fn(x), 0));
    // At year end: the properties still owned (a building sold is on the books at January 1 only).
    const kept = props.filter((x) => !x.sold);
    depreciable = round2(kept.reduce((a, x) => a + x.building, 0));
    // § 199A: the partnership's trades or businesses exactly (src/entity/rental-qbi.ts), shared like the other items.
    const rq = k.qbi?.rental && rentalQbiOf(form8825, k.qbi.rental.safeHarbor);
    if (rq) {
      const rt = rentalQbiTotals(rq);
      rentalQbi = { ...rt, sstb: false, rental: rq };
      const q = split(rt.qbi, k.qbi!.qbi, w), wg = split(rt.w2Wages, k.qbi!.w2Wages, w), u = split(rt.ubia, k.qbi!.ubia, w);
      made.forEach((x, j) => { x.k1.qbi = { ...x.k1.qbi!, qbi: q[j], w2Wages: wg[j], ubia: u[j], rental: rq }; });
    }
    accEnd = round2(kept.reduce((a, x) => a + Math.min(x.building, round2(x.depreciation * (x.yearsHeld + 1))), 0));
    land = round2(kept.reduce((a, x) => a + x.land, 0));
    const i = props.findIndex((x) => x.bought);
    if (i >= 0) {
      form4562 = buildRentalForm4562(props[i], propertyLabel(i));
      additions = props[i].building;
    }
    landB = round2((i >= 0 ? land - props[i].land : land) + (form8825.buildingSale?.land ?? 0));
    depreciation = add((x) => x.depreciation);
    receiptsBase = form8825.income;
    act = props.filter((x) => x.type === 4).length * 2 > props.length ? ["531120", "Real estate", "Commercial rentals"]
      : ["531110", "Real estate", props.some((x) => x.type === 4) ? "Residential and commercial rentals" : "Residential rentals"];
  } else {
    // ── Page 1, backward from line 23 ──
    // A manufacturer's production payroll moves from line 9 to Form 1125-A line 3 (guaranteed payments never do).
    const product = cogs && productOf(cogs);
    const wages = totals.w2Wages;
    const labor = product?.manufacturing ? round2(wages * cogs!.labor) : 0;
    const salaries = round2(wages - labor);
    const scale = (x: number) => round2(wages * x);
    // Rent covers at least what the household's self-rental charges (its building).
    let rents = Math.max(scale(r.rents), selfRentPaidBy(t, k.ein)), repairs = scale(r.repairs);
    const taxes = round2(wages * 0.0765 + r.licenses);
    const retirement = r.retirementGo ? scale(r.retirement) : 0;
    const benefits = r.benefitsGo ? scale(r.benefits) : 0;
    // Property placed in service this year is part of the UBIA too: Form 4562 has its special allowance and
    // MACRS, and line 17 the older property's.
    const ubia = totals.ubia;
    const list = k.qbi!.sstb ? ACTIVITIES.sstb : ACTIVITIES.service;
    act = product?.activity ?? list[activity % list.length];
    depreciable = ubia > 0 ? round2(ubia * (1 + b.older)) : 0;
    const assets = drawAdditions(t, k1Index, ubia);
    additions = round2(assets.reduce((a, x) => a + x.cost, 0));
    const oldTax = round2((ubia - additions) * b.taxRate);
    form4562 = buildForm4562(assets, oldTax, act[1]);
    depreciation = form4562?.line22 ?? oldTax;
    accEnd = depreciable > 0 ? round2(depreciable - ubia + Math.max((ubia - additions) * b.accumulated, oldTax) + depreciation - oldTax) : 0;
    const interest = round2(debt * b.loanRate);
    const sumDeductions = () => round2(salaries + gpTotal + repairs + rents + taxes + interest + depreciation + retirement + benefits);
    // Receipts must at least cover a share of costs: a large loss means larger costs (rent, repairs).
    const d0 = sumDeductions();
    if (ordinary + d0 < 0.3 * d0) {
      const extra = round2(-ordinary / 0.7 - d0);
      rents = round2(rents + extra * 0.6); repairs = round2(repairs + extra * 0.4);
    }
    const before = sumDeductions();
    const badDebts = r.badDebtsGo && accrual ? round2((ordinary + before) * r.badDebts) : 0;
    const totalDeductions = round2(before + badDebts);
    form1125A = cogs ? buildForm1125A(cogs, round2(ordinary + totalDeductions), labor) : undefined;
    const totalIncome = round2(ordinary + totalDeductions);
    const balance = round2(totalIncome + (form1125A?.line8 ?? 0));
    const returns = r.returnsGo ? round2(balance * r.returns) : 0;
    page1 = {
      grossReceipts: round2(balance + returns), returns, balance, totalIncome, salaries, guaranteedPayments: gpTotal,
      repairs, badDebts, rents, taxes, interest, depreciation, retirement, benefits, totalDeductions, ordinary,
    };
    receiptsBase = page1.grossReceipts;
  }

  // ── Schedule K ──
  const kk: ScheduleK = {
    line1: page1.ordinary, line2: totals.rentalRealEstate, line4a: gpTotal, line4c: gpTotal, line5: totals.interest,
    line6a: totals.ordinaryDividends, line6b: totals.qualifiedDividends, line8: totals.shortTermGain, line9a: totals.longTermGain,
    line13a: totals.charitableCash, line13c: totals.investmentInterest, line14a: sum((x) => x.selfEmploymentEarnings),
    line19a: totals.distributions, line21: totals.foreignTaxPaid,
    ...(totals.section1231Gain ? { line9c: totals.unrecaptured1250Gain, line10: totals.section1231Gain } : {}),
    ...(k.qbi ? { qbi: rentalQbi ?? { qbi: totals.qbi, w2Wages: totals.w2Wages, ubia: totals.ubia, sstb: k.qbi.sstb } } : {}),
  };
  const totalReceipts = round2(receiptsBase + kk.line5 + kk.line6a + Math.max(0, kk.line8) + Math.max(0, kk.line9a) + Math.max(0, kk.line10 ?? 0));
  if (page1.grossReceipts > 31_000_000 && page1.interest > 0) return skip(`gross receipts of ${page1.grossReceipts} with business interest need Form 8990, which isn't built`);

  // ── Books (tax basis) ──
  const ar = accrual ? round2(receiptsBase * b.receivables) : 0;
  const allowance = accrual && page1.badDebts > 0 ? round2(ar * b.allowance) : 0;
  const notesCurrent = round2(recourseTotal * b.currentPart);
  const notesLongTerm = round2(recourseTotal - notesCurrent);
  const nonrecourse = round2(totals.nonrecourse + totals.qualifiedNonrecourse);
  const arB = round2(ar * b.beginAr), allowanceB = round2(allowance * b.beginAr);
  // Furnishings sold during the year (Form 4797) were fully depreciated: on the books at January 1 only. A
  // building sold was too, with its depreciation to January 1 (this year's is in `depreciation`).
  const bsold = form8825?.buildingSale;
  const disposed = round2((form8825?.sale?.cost ?? 0) + (bsold?.building ?? 0));
  const accB = round2(accEnd - depreciation + (form8825?.sale?.cost ?? 0) + (bsold?.depreciation ?? 0));
  const capital = (key: "beginning" | "ending") => round2(partners.reduce((a, x) => a + x.k1.capitalAccount![key], 0));
  const [invB, invE] = form1125A ? [form1125A.line1, form1125A.line7] : [0, 0];
  const noncashEnd = round2(ar - allowance + invE + depreciable - accEnd + land);
  const depreciableB = round2(depreciable - additions + disposed);
  const noncashB = round2(arB - allowanceB + invB + depreciableB - accB + landB);
  // More capital from the made-up partners when the property needs more than capital and debt provide.
  const short = round2(Math.max(0, b.minCash - (debt + capital("ending") - noncashEnd), b.minCash - (debt + capital("beginning") - noncashB)));
  if (short > 0) {
    split(short, 0, w).forEach((extra, i) => {
      const ca = made[i].k1.capitalAccount!;
      ca.beginning = round2(ca.beginning + extra); ca.ending = round2(ca.ending + extra);
    });
  }
  const sheet = (x: Omit<BalanceSheet, "totalAssets" | "totalLiabilitiesCapital">): BalanceSheet => ({
    ...x,
    totalAssets: round2(x.cash + x.receivables - x.allowance + (x.inventory ?? 0) + x.depreciable - x.accumulatedDepreciation + x.land),
    totalLiabilitiesCapital: round2(x.notesCurrent + x.nonrecourse + x.notesLongTerm + x.capital),
  });
  const end = sheet({
    cash: round2(debt + capital("ending") - noncashEnd), receivables: ar, allowance, ...(form1125A ? { inventory: invE } : {}), depreciable, accumulatedDepreciation: accEnd, land,
    notesCurrent, nonrecourse, notesLongTerm, capital: capital("ending"),
  });
  const begin = sheet({
    cash: round2(debt + capital("beginning") - noncashB), receivables: arB, allowance: allowanceB, ...(form1125A ? { inventory: invB } : {}), depreciable: depreciableB, accumulatedDepreciation: accB, land: landB,
    notesCurrent, nonrecourse, notesLongTerm, capital: capital("beginning"),
  });
  const netIncome = sum(currentYearOf);
  const m1 = { line1: netIncome, line3: gpTotal, line5: round2(netIncome + gpTotal), line9: round2(netIncome + gpTotal) };
  const m2line5 = round2(capital("beginning") + sum((x) => x.capitalAccount!.contributed) + netIncome);
  const m2 = {
    line1: capital("beginning"), line2a: sum((x) => x.capitalAccount!.contributed), line3: netIncome, line5: m2line5,
    line6a: sum((x) => x.capitalAccount!.withdrawals), line8: sum((x) => x.capitalAccount!.withdrawals), line9: capital("ending"),
  };

  // ── Analysis of Net Income: each partner's income and guaranteed payments, by partner type ──
  const analysis: Analysis = { line1: m1.line9, general: { active: 0, passive: 0 }, limited: { active: 0, passive: 0 } };
  for (const x of partners) {
    const row = x.general ? analysis.general : analysis.limited;
    const v = round2(currentYearOf(x.k1) + x.k1.guaranteedPayments);
    // A rental partnership's guaranteed payments are for services, not rental income, so they're active.
    if (x.k1.materialParticipation && !rental) row.active = round2(row.active + v);
    else {
      const gp = rental ? x.k1.guaranteedPayments : 0;
      if (gp) row.active = round2(row.active + gp);
      row.passive = round2(row.passive + v - gp);
    }
  }

  const totalAssets = end.totalAssets;
  const m3Required = totalAssets >= 10_000_000 || totalReceipts >= 35_000_000;
  const m3: ScheduleM3 | undefined = m3Required ? {
    boxA: totalAssets >= 10_000_000, boxC: totalReceipts >= 35_000_000, totalReceipts, netIncome: m1.line1,
    assets: totalAssets, liabilities: round2(end.notesCurrent + end.nonrecourse + end.notesLongTerm),
    ...(totalAssets >= 50_000_000 ? { parts: m3Parts() } : {}),
  } : undefined;

  /** Schedule M-3 Parts II and III (see ScheduleM3Parts). */
  function m3Parts(): ScheduleM3Parts {
    const props = form8825?.properties ?? [];
    const addP = (fn: (x: RentalProperty) => number) => round2(props.reduce((a, x) => a + fn(x), 0));
    const same = (v: number): M3Line | undefined => (v ? { a: v, d: v } : undefined);
    const part3: ScheduleM3Parts["part3"] = {};
    const put3 = (line: keyof ScheduleM3Parts["part3"], v: M3Line | undefined) => { if (v) part3[line] = v; };
    put3("9", gpTotal ? { a: gpTotal, c: round2(-gpTotal), d: 0 } : undefined);
    put3("13", same(kk.line13a));
    put3("25", same(round2(page1.depreciation + addP((x) => x.depreciation))));
    put3("26", same(page1.badDebts));
    put3("27", same(round2(page1.interest + addP((x) => x.interest) + kk.line13c)));
    const col = (k: "a" | "b" | "c" | "d", lines: Record<string, M3Line>) => round2(Object.values(lines).reduce((acc, l) => acc + (l[k] ?? 0), 0));
    part3["31"] = { a: col("a", part3), b: col("b", part3), c: col("c", part3), d: col("d", part3) };

    const part2: ScheduleM3Parts["part2"] = {};
    const put2 = (line: keyof ScheduleM3Parts["part2"], v: M3Line | undefined) => { if (v) part2[line] = v; };
    put2("6", same(kk.line6a));
    put2("11", same(kk.line5));
    const cogs = form1125A?.line8 ?? 0;
    put2("15", cogs ? { a: round2(-cogs), d: round2(-cogs) } : undefined);
    const gains = [kk.line8, kk.line9a];
    // Furnishings sold out of a rental property (Form 4797 line 17, on Form 8825 line 21): the same gain on the books.
    const sold = form8825?.sale?.price ?? 0;
    // A building sold: the net § 1231 gain (Form 4797 line 7, Schedule K line 10), neither Schedule D's nor
    // line 17's, so line 21g (other gain on disposition of assets); the same gain on the (tax-basis) books.
    const s1231 = kk.line10 ?? 0;
    const book = round2(gains[0] + gains[1] + sold + s1231);
    const gross = round2(gains.filter((g) => g > 0).reduce((a, g) => a + g, 0));
    const losses = round2(gains.filter((g) => g < 0).reduce((a, g) => a + g, 0));
    if (gains.some((g) => g) || sold || s1231) {
      put2("21a", book ? { a: book, b: round2(-book) } : undefined);
      put2("21b", gross ? { b: gross, d: gross } : undefined);
      put2("21c", losses ? { b: losses, d: losses } : undefined);
      put2("21d", sold ? { b: sold, d: sold } : undefined);
      put2("21g", s1231 ? { b: s1231, d: s1231 } : undefined);
    }
    const items = { ...part2 };
    part2["23"] = { a: col("a", items), b: col("b", items), c: col("c", items), d: col("d", items) };
    const t31 = part3["31"]!;
    part2["24"] = { a: round2(-(t31.a ?? 0)), b: round2(-(t31.b ?? 0)), c: round2(-(t31.c ?? 0)), d: round2(-(t31.d ?? 0)) };
    const rest = round2(analysis.line1 - part2["23"].d! - part2["24"].d!);
    part2["25"] = { a: rest, d: rest };
    const t = (k: "a" | "b" | "c" | "d") => round2((part2["23"]![k] ?? 0) + (part2["24"]![k] ?? 0) + (part2["25"]![k] ?? 0));
    part2["26"] = { a: t("a"), b: t("b"), c: t("c"), d: t("d") };
    return { part2, part3 };
  }
  const representative = Math.max(0, partners.findIndex((x) => x.general));
  const [activityCode, activityName, product] = act;
  return {
    partnership: {
      k1Index, name: k.entityName, ein: k.ein, street: pStreet, city: pCity, state: pState, zip: pZip, entityType, started,
      activityCode, activity: activityName, product, totalAssets, totalReceipts,
      smallPartnership: totalReceipts < 250_000 && totalAssets < 1_000_000,
      ...(form8825 ? { form8825 } : {}),
      ...(form4562 ? { form4562 } : {}),
      ...(form1125A ? { form1125A } : {}),
      ...((d) => (d ? { scheduleD: d } : {}))(buildScheduleD(t, k1Index, kk.line8, kk.line9a)),
      ...(m3 ? { m3 } : {}),
      books: { begin, end, m1, m2 }, accounting: accrual ? "accrual" : "cash",
      partners, representative, page1, k: kk, analysis, files1099s: r.files1099s,
    },
  };
  }
}

/** The partnerships behind the household's 1065 K-1s (one result per K-1, built or skipped with a reason). */
export function partnerships(t: FakeTaxpayer): PartnershipResult[] {
  // A publicly traded partnership's return isn't built (thousands of partners).
  return includedK1s(t).map((k, i) => ({ k, i })).filter(({ k }) => k.type === "partnership" && !k.ptp).map(({ k, i }) => {
    const r = deriveOne(t, k, i);
    if (!("partnership" in r)) return r;
    // Schedules K-2 and K-3 (or the exception to filing them), behind foreign taxes: src/entity/k2.ts.
    const foreign = foreignReporting(t, i, r.partnership);
    return foreign ? { partnership: { ...r.partnership, foreign } } : r;
  });
}

const built = new WeakMap<FakeTaxpayer, Map<number, PartnershipReturn>>();
/** The partnership built behind one of the household's K-1s (by its index into includedK1s), if it was built. */
export function partnershipFor(t: FakeTaxpayer, k1Index: number): PartnershipReturn | undefined {
  let m = built.get(t);
  if (!m) {
    m = new Map();
    for (const r of partnerships(t)) if ("partnership" in r) m.set(r.partnership.k1Index, r.partnership);
    built.set(t, m);
  }
  return m.get(k1Index);
}

/** A taxpayer record for a made-up partner, holding only their K-1 (so the K-1 map and statements can fill it). */
export function partnerView(t: FakeTaxpayer, x: Partner): FakeTaxpayer {
  return {
    ...t, firstName: x.firstName, middleInitial: "", lastName: x.lastName, ssn: x.ssn,
    streetAddress: x.street, city: x.city, state: x.state, zipCode: x.zip, phone: x.phone,
    filingStatus: "Single", spouseFirstName: undefined, spouseLastName: undefined, spouseSSN: undefined,
    k1s: [x.k1], w2Records: [], document: undefined,
  } as unknown as FakeTaxpayer;
}
