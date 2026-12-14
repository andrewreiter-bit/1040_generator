/**
 * S corporations behind a household's Schedules K-1 (Form 1120-S), 2025 and later.
 *
 * The household's K-1 is the fixed point: every corporation total is the household's K-1 amount divided
 * by its ownership share, and the household's K-1 prints exactly as it does on the 1040 packet. The rest
 * of the stock belongs to one to three made-up shareholders. An S corporation has one class of stock, so
 * their K-1s are the remainder of each total split by their shares (the last shareholder takes the
 * rounding), and Schedule K is the sum of all the K-1s to the cent.
 *
 * Page 1 is built backward from the ordinary business income (box 1): payroll comes from the K-1's
 * § 199A W-2 wages (officer pay is the household owner's W-2 from the corporation plus any made-up
 * officers'), the other deductions are drawn, and gross receipts are what's left to reach box 1.
 *
 * Everything is drawn from the corporation's own seeded stream, so nothing in the household changes.
 *
 * The books (Schedules L, M-1 and M-2) are drawn from a second stream so page 1's draws stay put:
 *   - About half the business corporations placed property in service during the year, so they attach
 *     Form 4562 (an S corporation files it only then); the rest depreciate older property only. Tax
 *     depreciation is page 1 line 14 (Form 4562 line 22); the books' straight-line depreciation differs,
 *     and the difference is the only Schedule M-1 item.
 *     Nothing else can differ between books and return: any other item (nondeductible expenses,
 *     tax-exempt income) would reach box 16 of the household's K-1, which is fixed.
 *   - The accumulated adjustments account (M-2 column (a)) moves by Schedule K line 18 less
 *     distributions; retained earnings (Schedule L line 24) by book income less distributions. They
 *     differ by the cumulative book-tax depreciation difference. A corporation that was a C corporation
 *     before its election (item A after item E) is taken to have no accumulated earnings and profits left,
 *     so M-2 column (c) and Schedule K line 17c are blank (earnings and profits would bring the passive
 *     investment income tax, which would reach the household's K-1).
 *   - The balance sheet balances at both dates: year-end cash is what makes total assets reach item F,
 *     and the beginning-of-year cash is the plug at January 1.
 *
 * A rental corporation (K-1 box 2) has no trade or business: page 1 is blank down to line 22 (zero), and
 * its one to four properties (up to eight when four would each be worth over $2 million) are on Form 8825,
 * whose line 23 is Schedule K line 2 (with any Form 4797 gain on furnishings sold, line 21). Each property's rents
 * are what it takes to reach its share of that net income after its expenses (drawn from the property's
 * value). An owner who works in it is paid from the rental activity: Form 8825 line 13, with Form 1125-E
 * line 3 saying so. The made-up shareholders are passive investors. The employer's social security and
 * Medicare tax on those wages is Schedule A (Form 8825) line 14, which with any drawn other deductions
 * (drawOtherDeductions) is Form 8825 line 17. About
 * three in ten with two or more properties bought the last during the year: it has a part year's costs, no
 * mortgage, and its own Form 4562 (buildRentalForm4562), and Schedule L has it only at year end.
 *
 * Not built here yet (a corporation that needs one is skipped, with the reason):
 *   - total assets of $10 million or more: Schedule M-3
 * Schedule K's capital gains (lines 7 and 8a) are behind Schedule D (Form 1120-S). A product business has
 * cost of goods sold on Form 1125-A (see below); page 1 avoids other deductions, which need a statement.
 */
import { selfRentPaidBy } from "../faker/self-rental";
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer, K1Qbi, ScheduleK1 } from "../faker/taxpayer";
import { validSsn } from "../faker/tin";
import { zipInState } from "../faker/zip";
import { includedK1s } from "../tax/k1";
import { BuildingSaleDraw, drawBuildingSale } from "../faker/k1";
import { ACTIVITIES, CogsDraw, OtherDeductionsDraw, SaleDraw, Form1125A, Form4562, Form8825, Purchase, RentalProperty, ScheduleD, bookOnAdditions, buildForm1125A, buildForm4562, buildRentalForm4562, buildRentals, buildScheduleD, dateIn, drawAdditions, drawBooks, drawCogs, drawOtherDeductions, drawPurchase, drawSale, money, propertyLabel, productOf, rentalQbiOf, rentalQbiTotals, round2, split } from "./common";

export type { Form1125A, Form4562, Form8825, RentalProperty } from "./common";


/** Shares outstanding: the 1120-S K-1 map prints 1,000 in item D and the owner's share of them in item H. */
export const SHARES_OUTSTANDING = 1000;

export interface Shareholder {
  firstName: string;
  lastName: string;
  ssn: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  shares: number;
  /** Percentage of stock owned (item G), three decimals at most. */
  pct: number;
  /** The household member this is, if any (their K-1 is the household's). */
  household?: "primary" | "spouse";
  /** Works in the business and is paid as an officer (Form 1120-S line 7). */
  officer: boolean;
  /** Officer pay for the year (W-2 box 1). */
  wages: number;
  /** Percent of time devoted to the business (Form 1125-E column (c)); 0 for a shareholder who isn't an officer. */
  timePct: number;
  k1: ScheduleK1;
}

export interface Page1 {
  grossReceipts: number; returns: number; balance: number;
  totalIncome: number;
  officers: number; salaries: number; repairs: number; badDebts: number; rents: number; taxes: number; interest: number;
  /** Line 14: tax depreciation (Form 4562 line 22 when there is one). */
  depreciation: number;
  advertising: number; pension: number; benefits: number;
  totalDeductions: number;
  /** Line 22: ordinary business income (loss). */
  ordinary: number;
}

/** Schedule K: the corporation's totals of the K-1 boxes we draw. */
export interface ScheduleK {
  line1: number; line2: number; line4: number; line5a: number; line5b: number; line7: number; line8a: number;
  line12a: number; line12c: number; line16d: number;
  /** Lines 8c (unrecaptured § 1250 gain) and 9 (net § 1231 gain): a rental building sold (Form 4797). */
  line8c?: number; line9?: number;
  /** § 199A totals behind code V (box 17 statement). */
  qbi?: K1Qbi;
  /** Line 18: income (loss) reconciliation. */
  line18: number;
}

/** Schedule L at one date. Cash-method corporations carry no receivables or payables. */
export interface BalanceSheet {
  cash: number;
  /** Line 2a and 2b (accrual method only). */
  receivables: number; allowance: number;
  /** Line 3: a product business's inventory (Form 1125-A line 1 at January 1, line 7 at year end). */
  inventory?: number;
  /** Lines 10a and 10b, per books. */
  depreciable: number; accumulatedDepreciation: number;
  /** Line 12: a rental corporation's land. */
  land: number;
  /** Line 15. */
  totalAssets: number;
  /** Line 16 (accrual method only). */
  payables: number;
  /** Line 17: the current part of the loan behind the interest (page 1 line 13, or Form 8825 line 8). */
  notesCurrent: number;
  /** Line 19. */
  shareholderLoans: number;
  /** Line 20: the rest of the bank loan. */
  notesLongTerm: number;
  capitalStock: number; paidInCapital: number; retainedEarnings: number;
  /** Line 27. */
  totalLiabilitiesEquity: number;
}


export interface Books {
  begin: BalanceSheet;
  end: BalanceSheet;
  /** Straight-line depreciation per books (the change in line 10b); page 1 line 14 is the tax figure. */
  bookDepreciation: number;
  /** Schedule M-1: book depreciation above tax goes on line 3a, below tax on line 6a. */
  m1: { line1: number; line3a: number; line4: number; line6a: number; line7: number; line8: number };
  /** Schedule M-2, column (a), the accumulated adjustments account. */
  m2: { line1: number; line2: number; line3: number; line4: number; line5: number; line6: number; line7: number; line8: number };
}

export interface SCorpReturn {
  /** Index into includedK1s(household): the K-1 this corporation is derived from. */
  k1Index: number;
  name: string;
  ein: string;
  street: string; city: string; state: string; zip: string;
  incorporated: string;
  electionDate: string;
  activityCode: string;
  activity: string;
  product: string;
  /** Item F: Schedule L line 15, end of year. */
  totalAssets: number;
  /** Total receipts as Form 1125-E and Schedule B question 11 define them (page 1 line 1a plus Schedule K income and net gains). */
  totalReceipts: number;
  /** Form 1125-E is attached: total receipts of $500,000 or more and at least one paid officer. */
  form1125E: boolean;
  /** Officer pay deducted elsewhere than page 1 line 7 (Form 1125-E line 3): a rental corporation's, on Form 8825 line 13. */
  officersElsewhere: number;
  /** A rental corporation's Form 8825. */
  form8825?: Form8825;
  /** Form 4562, when property was placed in service during the year (a business corporation only). */
  form4562?: Form4562;
  /** Form 1125-A, for a product business (page 1 line 2). */
  form1125A?: Form1125A;
  /** Schedule D, behind Schedule K's capital gains (src/entity/common.ts, buildScheduleD). */
  scheduleD?: ScheduleD;
  books: Books;
  accounting: "cash" | "accrual";
  shareholders: Shareholder[];
  page1: Page1;
  k: ScheduleK;
  /** Schedule B question 11: receipts and assets both under $250,000 (Schedules L and M-1 are then left blank). */
  smallCorporation: boolean;
  /** Paid any amount that needs a Form 1099 (Schedule B question 14a). */
  files1099s: boolean;
}

export type SCorpResult = { corp: SCorpReturn } | { k1Index: number; entityName: string; skipped: string };

function deriveOne(t: FakeTaxpayer, k: ScheduleK1, k1Index: number): SCorpResult {
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 101 + 13 * k1Index);
  const p = k.ownershipPct / 100;
  const skip = (why: string): SCorpResult => ({ k1Index, entityName: k.entityName, skipped: why });

  // ── Draws, in a fixed order whatever the corporation turns out to be ──
  const others = f.number.int({ min: 1, max: 3 });
  const weights = Array.from({ length: 3 }, () => f.number.float({ min: 0.5, max: 2, fractionDigits: 3 }));
  const people = Array.from({ length: 3 }, () => ({
    sex: f.helpers.arrayElement(["female", "male"] as const),
    area: f.number.int({ min: 100, max: 665 }), group: f.string.numeric(2), serial: f.string.numeric(4),
    street: f.location.streetAddress(), city: f.location.city(), zipDraw: f.location.zipCode("#####"),
    officer: f.datatype.boolean({ probability: 0.5 }), wages: money(f, 45000, 160000),
  }));
  const names = people.map((x) => ({ first: f.person.firstName(x.sex), last: f.person.lastName() }));
  const nearby = f.datatype.boolean({ probability: 0.7 });
  const activity = f.number.int({ min: 0, max: 99 });
  const incorporated = dateIn(f, 2004, 2021);
  const electLater = f.datatype.boolean({ probability: 0.25 });
  const accrual = f.datatype.boolean({ probability: 0.35 });
  const r = {
    licenses: money(f, 400, 6000), pensionGo: f.datatype.boolean({ probability: 0.5 }), pension: f.number.float({ min: 0.02, max: 0.06, fractionDigits: 3 }),
    benefitsGo: f.datatype.boolean({ probability: 0.7 }), benefits: f.number.float({ min: 0.03, max: 0.12, fractionDigits: 3 }),
    rents: f.number.float({ min: 0.04, max: 0.15, fractionDigits: 3 }), repairs: f.number.float({ min: 0.005, max: 0.03, fractionDigits: 3 }),
    advertising: f.number.float({ min: 0.005, max: 0.04, fractionDigits: 3 }), interestGo: f.datatype.boolean({ probability: 0.4 }),
    interest: f.number.float({ min: 0.002, max: 0.015, fractionDigits: 4 }), badDebtsGo: f.datatype.boolean({ probability: 0.2 }),
    badDebts: f.number.float({ min: 0.001, max: 0.01, fractionDigits: 4 }), returnsGo: f.datatype.boolean({ probability: 0.3 }),
    returns: f.number.float({ min: 0.003, max: 0.02, fractionDigits: 4 }), assets: f.number.float({ min: 0.25, max: 0.9, fractionDigits: 3 }),
    files1099s: f.datatype.boolean({ probability: 0.8 }),
  };

  const b = drawBooks(t, k1Index);

  const rental = k.rentalRealEstate !== 0;
  if (!rental && !k.qbi) return skip("no § 199A statement to take the corporation's W-2 wages from");

  // ── Shareholders: the household member, then the others; their shares and percentages make 100% ──
  const hhShares = Math.round(p * SHARES_OUTSTANDING);
  const w = weights.slice(0, others);
  const otherShares = split(SHARES_OUTSTANDING, hhShares, w).map((x) => Math.round(x));
  otherShares[others - 1] = SHARES_OUTSTANDING - hhShares - otherShares.slice(0, -1).reduce((a, b) => a + b, 0);
  const otherPct = split(100, k.ownershipPct, w).map((x) => Math.round(x * 1000) / 1000);
  otherPct[others - 1] = Math.round((100 - k.ownershipPct - otherPct.slice(0, -1).reduce((a, b) => a + b, 0)) * 1000) / 1000;
  if (otherShares.some((s) => s <= 0) || otherPct.some((x) => x <= 0)) return skip("the household owns nearly all the stock");

  // Officer pay: the household owner's W-2 from this corporation (when they work in it), then the others'.
  const owner = k.owner === "spouse" ? "spouse" : "primary";
  const hhWages = round2((t.w2Records ?? []).filter((x) => x.employerEin === k.ein).reduce((a, x) => a + x.wages, 0));
  // A rental corporation's only payroll is the working owner's; its other shareholders are investors.
  const w2Total = rental ? hhWages : round2(k.qbi!.w2Wages / p);
  if (hhWages > w2Total) return skip(`the owner's W-2 wages (${hhWages}) are more than the corporation's W-2 wages (${w2Total}) implied by the K-1`);
  const room = round2((w2Total - hhWages) * 0.6);
  const drawn = people.slice(0, others).map((x) => (x.officer && !rental ? x.wages : 0));
  const drawnSum = drawn.reduce((a, b) => a + b, 0);
  const otherWages = drawn.map((x) => (drawnSum > room ? round2((x * room) / drawnSum) : x));

  // ── Each item: the corporation total, the household's share as its K-1 prints, the rest split ──
  const total = (x: number) => round2(x / p);
  const items = {
    ordinaryIncome: k.ordinaryIncome, rentalRealEstate: k.rentalRealEstate, interest: k.interest, ordinaryDividends: k.ordinaryDividends, qualifiedDividends: k.qualifiedDividends,
    shortTermGain: k.shortTermGain, longTermGain: k.longTermGain, charitableCash: k.charitableCash, investmentInterest: k.investmentInterest,
    distributions: k.distributions, qbi: k.qbi?.qbi ?? 0, w2Wages: k.qbi?.w2Wages ?? 0, ubia: k.qbi?.ubia ?? 0,
    section199aDividends: k.section199aDividends ?? 0,
    section1231Gain: k.section1231Gain ?? 0, unrecaptured1250Gain: k.unrecaptured1250Gain ?? 0,
  };
  const totals = Object.fromEntries(Object.entries(items).map(([key, v]) => [key, total(v)])) as typeof items;
  const shares = Object.fromEntries(Object.entries(items).map(([key, v]) => [key, split(totals[key as keyof typeof items], v, w)])) as Record<keyof typeof items, number[]>;

  const household: Shareholder = {
    firstName: owner === "spouse" ? (t.spouseFirstName ?? "") : t.firstName,
    lastName: owner === "spouse" ? (t.spouseLastName ?? t.lastName) : t.lastName,
    ssn: (owner === "spouse" ? t.spouseSSN : t.ssn) ?? "",
    street: t.streetAddress, city: t.city, state: t.state, zip: t.zipCode,
    shares: hhShares, pct: k.ownershipPct, household: owner, officer: hhWages > 0, wages: hhWages, timePct: hhWages > 0 ? b.time[0] : 0, k1: k,
  };
  const [cStreet, cCity = "", cStZip = ""] = k.entityAddress.split(", ");
  const [cState = t.state, cZip = ""] = cStZip.split(" ");
  const shareholders: Shareholder[] = [household, ...people.slice(0, others).map((x, i): Shareholder => {
    const state = nearby ? cState : t.state;
    const pick = (key: keyof typeof items) => shares[key][i];
    const officer = otherWages[i] > 0;
    return {
      firstName: names[i].first, lastName: names[i].last, ssn: validSsn(x.area, x.group, x.serial),
      street: x.street, city: x.city, state, zip: zipInState(state, x.zipDraw),
      shares: otherShares[i], pct: otherPct[i], officer, wages: otherWages[i], timePct: officer ? b.time[i + 1] : 0,
      k1: {
        type: "sCorp", owner: "primary", entityName: k.entityName, ein: k.ein, entityAddress: k.entityAddress,
        ownershipPct: otherPct[i], shares: otherShares[i], materialParticipation: officer,
        ...(rental ? { activeParticipation: false } : {}),
        ordinaryIncome: pick("ordinaryIncome"), rentalRealEstate: pick("rentalRealEstate"), guaranteedPayments: 0,
        interest: pick("interest"), ordinaryDividends: pick("ordinaryDividends"), qualifiedDividends: pick("qualifiedDividends"),
        shortTermGain: pick("shortTermGain"), longTermGain: pick("longTermGain"),
        ...(totals.section1231Gain ? { section1231Gain: pick("section1231Gain"), unrecaptured1250Gain: pick("unrecaptured1250Gain") } : {}),
        charitableCash: pick("charitableCash"), investmentInterest: pick("investmentInterest"), selfEmploymentEarnings: 0,
        distributions: pick("distributions"), foreignTaxPaid: 0,
        ...(k.qbi ? { qbi: { qbi: pick("qbi"), w2Wages: pick("w2Wages"), ubia: pick("ubia"), sstb: k.qbi.sstb } } : {}),
        ...(totals.section199aDividends ? { section199aDividends: pick("section199aDividends") } : {}),
      },
    };
  })];

  const officerPay = round2(shareholders.reduce((a, s) => a + s.wages, 0));
  // Drawn here, before either path, so trying a corporation two ways doesn't move it.
  const electionDate = electLater ? dateIn(f, Number(incorporated.slice(-4)) + 1, Math.max(Number(incorporated.slice(-4)) + 1, 2022)) : incorporated;
  if (rental) {
    // A rental corporation that bought one of its properties during the year attaches Form 4562 for it. If
    // that one would be skipped, it's built as though it owned them all at January 1 instead, so the
    // corporations built and skipped don't change.
    // Other deductions (Schedule A (Form 8825)) are dropped first, the same way.
    const purchase = drawPurchase(t, k1Index);
    const other = drawOtherDeductions(t, k1Index);
    const sale = drawSale(t, k1Index);
    // A building sold (the K-1's boxes 9 and 8c): the same draw as the household's K-1, in the corporation's figures.
    const buildingDraw = k.section1231Gain ? drawBuildingSale(t, k1Index, k.section1231Gain > 0) : undefined;
    if (k.section1231Gain && !buildingDraw) return skip("a section 1231 gain on the K-1 that isn't a building sale drawn for it");
    const building = buildingDraw && { draw: buildingDraw, gain: totals.section1231Gain, unrecaptured: totals.unrecaptured1250Gain };
    let built: SCorpResult | undefined;
    for (const p of purchase && b.properties >= 2 ? [purchase, undefined] : [undefined]) {
      for (const o of other ? [other, undefined] : [undefined]) {
        built = rentalCorp(p, o, sale, building);
        if ("corp" in built) return built;
      }
    }
    return built!;
  }

  /** A rental corporation: Form 8825 (Schedule A, and Form 4562 for a property bought during the year), Schedule K and the books. */
  function rentalCorp(bought: Purchase | undefined, other: OtherDeductionsDraw | undefined, sale: SaleDraw | undefined,
    building: { draw: BuildingSaleDraw; gain: number; unrecaptured: number } | undefined): SCorpResult {
    // The employer's share of social security and Medicare tax on the working owner's wages (W-2 boxes 3 and 5).
    const w2s = (t.w2Records ?? []).filter((x) => x.employerEin === k.ein);
    const payrollTax = round2(w2s.reduce((a, x) => a + 0.062 * x.socialSecurityWages + 0.0145 * x.medicareWages, 0));
    const form8825 = buildRentals(b, totals.rentalRealEstate, officerPay, cState, undefined, bought,
      { other, payrollTax, ...(sale ? { sale: { draw: sale, taxYear: t.taxYear } } : {}), ...(building ? { building } : {}) });
    const page1: Page1 = {
      grossReceipts: 0, returns: 0, balance: 0, totalIncome: 0, officers: 0, salaries: 0, repairs: 0, badDebts: 0, rents: 0, taxes: 0,
      interest: 0, depreciation: 0, advertising: 0, pension: 0, benefits: 0, totalDeductions: 0, ordinary: 0,
    };
    const props = form8825.properties;
    const sum = (fn: (x: RentalProperty) => number) => round2(props.reduce((a, x) => a + fn(x), 0));
    // At year end: the properties still owned (a building sold is on the books at January 1 only).
    const keep = (fn: (x: RentalProperty) => number) => round2(props.reduce((a, x) => a + (x.sold ? 0 : fn(x)), 0));
    const depreciable = keep((x) => x.building);
    const accEnd = keep((x) => Math.min(x.building, round2(x.depreciation * (x.yearsHeld + 1))));
    const i = props.findIndex((x) => x.bought);
    const fresh = props[i];
    const bsold = form8825.buildingSale;
    const land = keep((x) => x.land);
    const landBegin = round2(land - (fresh?.land ?? 0) + (bsold?.land ?? 0));
    return finish({
      page1, form8825, officersElsewhere: officerPay, ubia: 0, depreciable, accEnd, land,
      ...(fresh ? { form4562: buildRentalForm4562(fresh, propertyLabel(i)), additions: fresh.building } : {}),
      ...(landBegin !== land ? { landBegin } : {}),
      taxDepreciation: form8825.properties.reduce((a, x) => round2(a + x.depreciation), 0), bookDepreciation: sum((x) => x.depreciation),
      mortgage: sum((x) => x.mortgage), receiptsBase: form8825.income,
      ...(form8825.sale || bsold ? { disposed: round2((form8825.sale?.cost ?? 0) + (bsold?.building ?? 0)), disposedDepreciation: round2((form8825.sale?.cost ?? 0) + (bsold?.depreciation ?? 0)) } : {}),
      // Lessors of residential buildings (531110) or of nonresidential ones (531120), by most of the properties.
      activity: props.filter((x) => x.type === 4).length * 2 > props.length ? ["531120", "Real estate", "Commercial rentals"]
        : ["531110", "Real estate", props.some((x) => x.type === 4) ? "Residential and commercial rentals" : "Residential rentals"],
    });
  }

  // A product business (about a third of the corporations that aren't specified service trades) has cost of
  // goods sold on Form 1125-A and keeps its books on the accrual method. If its gross receipts would pass
  // $31 million (no longer a small business taxpayer, so § 263A would apply) or it would be skipped, it's
  // built as a service business instead, so the corporations built and skipped don't change.
  const cogs = drawCogs(t, k1Index);
  if (cogs.go && !k.qbi!.sstb) {
    const built = business(cogs);
    if ("corp" in built && built.corp.page1.grossReceipts <= 31_000_000) return built;
  }
  return business(undefined);

  /** Page 1, backward from line 22, then Schedule K and the books. */
  function business(cogs: CogsDraw | undefined): SCorpResult {
  const product = cogs && productOf(cogs);
  const officers = officerPay;
  // A manufacturer's production payroll moves from line 8 to Form 1125-A line 3; officers stay on line 7.
  const labor = product?.manufacturing ? round2((w2Total - officers) * cogs!.labor) : 0;
  const salaries = round2(w2Total - officers - labor);
  const scale = (x: number) => round2(w2Total * x);
  // Rent covers at least what the household's self-rental charges (its building).
  let rents = Math.max(scale(r.rents), selfRentPaidBy(t, k.ein)), repairs = scale(r.repairs), advertising = scale(r.advertising);
  const taxes = round2(w2Total * 0.0765 + r.licenses);
  const pension = r.pensionGo ? scale(r.pension) : 0;
  const benefits = r.benefitsGo ? scale(r.benefits) : 0;
  // Depreciable property: the § 199A UBIA (qualified property still in its depreciable period) plus older,
  // fully depreciated property. Tax depreciation is page 1 line 14; book depreciation is straight-line.
  // Property placed in service this year is part of the UBIA too: Form 4562 has its special allowance and
  // MACRS, and line 17 the older property's. Book depreciation on it is straight-line.
  const ubia = totals.ubia;
  const depreciable = ubia > 0 ? round2(ubia * (1 + b.older)) : 0;
  const list = k.qbi!.sstb ? ACTIVITIES.sstb : ACTIVITIES.service;
  const [activityCode, act, productName] = product?.activity ?? list[activity % list.length];
  const assets = drawAdditions(t, k1Index, ubia);
  const additions = round2(assets.reduce((a, x) => a + x.cost, 0));
  const oldTax = round2((ubia - additions) * b.taxRate);
  const oldBook = b.bookSame ? oldTax : round2(oldTax * b.bookFactor);
  const form4562 = buildForm4562(assets, oldTax, act);
  const depreciation = form4562?.line22 ?? oldTax;
  const bookDepreciation = round2(oldBook + (b.bookSame ? depreciation - oldTax : bookOnAdditions(assets)));
  const ordinary = totals.ordinaryIncome;
  const sumDeductions = () => round2(officers + salaries + repairs + rents + taxes + depreciation + advertising + pension + benefits);
  // Receipts must at least cover a share of costs: a large loss means larger costs (rent, repairs, advertising).
  const d0 = sumDeductions();
  if (ordinary + d0 < 0.3 * d0) {
    const extra = round2(-ordinary / 0.7 - d0);
    rents = round2(rents + extra * 0.5); repairs = round2(repairs + extra * 0.3); advertising = round2(advertising + extra * 0.2);
  }
  // Interest and bad debts scale with receipts; no business interest above $25 million (Form 8990, question 10).
  const before = sumDeductions();
  const balanceGuess = ordinary + before;
  const interest = r.interestGo && balanceGuess < 25_000_000 ? round2(balanceGuess * r.interest) : 0;
  const onAccrual = accrual || !!cogs;
  const badDebts = r.badDebtsGo && onAccrual ? round2(balanceGuess * r.badDebts) : 0;
  const totalDeductions = round2(before + interest + badDebts);
  const form1125A = cogs ? buildForm1125A(cogs, round2(ordinary + totalDeductions), labor) : undefined;
  const totalIncome = round2(ordinary + totalDeductions);
  const balance = round2(totalIncome + (form1125A?.line8 ?? 0));
  const returns = r.returnsGo ? round2(balance * r.returns) : 0;
  const page1: Page1 = {
    grossReceipts: round2(balance + returns), returns, balance, totalIncome,
    officers, salaries, repairs, badDebts, rents, taxes, interest, depreciation, advertising, pension, benefits, totalDeductions, ordinary,
  };

  return finish({
    page1, form4562, form1125A, officersElsewhere: 0, ubia, depreciable, accEnd: undefined, land: 0, taxDepreciation: depreciation, bookDepreciation,
    additions, oldTax, oldBook, accrual: onAccrual,
    mortgage: page1.interest > 0 ? round2(page1.interest / b.loanRate) : 0, receiptsBase: page1.grossReceipts,
    assetsTarget: page1.grossReceipts * r.assets, activity: [activityCode, act, productName],
  });
  }

  /** Schedule K, the books and the return, for a business or a rental corporation. */
  function finish(x: {
    page1: Page1; form8825?: Form8825; form4562?: Form4562; form1125A?: Form1125A; accrual?: boolean; officersElsewhere: number; ubia: number; depreciable: number; accEnd: number | undefined; land: number;
    /** Land at January 1, when a property was bought during the year. */
    landBegin?: number;
    taxDepreciation: number; bookDepreciation: number; mortgage: number; receiptsBase: number; assetsTarget?: number;
    /** The year's additions (Form 4562), and the older property's tax and book depreciation. */
    additions?: number; oldTax?: number; oldBook?: number;
    /** Property sold during the year (Form 4797): its cost and its depreciation to the day sold, on the books at January 1 only. */
    disposed?: number; disposedDepreciation?: number;
    activity: readonly [string, string, string];
  }): SCorpResult {
    // A rental corporation's § 199A figures are its trades or businesses' exactly (src/entity/rental-qbi.ts), shared by stock.
    const rq = x.form8825 && k.qbi?.rental ? rentalQbiOf(x.form8825, k.qbi.rental.safeHarbor) : undefined;
    const rt = rq && rentalQbiTotals(rq);
    const holders = !rq || !rt ? shareholders : ((q: number[], wg: number[], u: number[]) => shareholders.map((s, i) => (i === 0 ? s
      : { ...s, k1: { ...s.k1, qbi: { ...s.k1.qbi!, qbi: q[i - 1], w2Wages: wg[i - 1], ubia: u[i - 1], rental: rq } } })))(
      split(rt.qbi, k.qbi!.qbi, w), split(rt.w2Wages, k.qbi!.w2Wages, w), split(rt.ubia, k.qbi!.ubia, w));
    const kk: ScheduleK = {
      line1: x.page1.ordinary, line2: totals.rentalRealEstate, line4: totals.interest, line5a: totals.ordinaryDividends, line5b: totals.qualifiedDividends,
      line7: totals.shortTermGain, line8a: totals.longTermGain, line12a: totals.charitableCash, line12c: totals.investmentInterest,
      line16d: totals.distributions,
      ...(totals.section1231Gain ? { line8c: totals.unrecaptured1250Gain, line9: totals.section1231Gain } : {}),
      ...(k.qbi ? { qbi: rt ? { ...rt, sstb: false, rental: rq } : { qbi: totals.qbi, w2Wages: totals.w2Wages, ubia: totals.ubia, sstb: k.qbi.sstb } } : {}),
      line18: 0,
    };
    kk.line18 = round2(kk.line1 + kk.line2 + kk.line4 + kk.line5a + kk.line7 + kk.line8a + (kk.line9 ?? 0) - kk.line12a - kk.line12c);
    // Total receipts (Form 1125-E and Schedule B question 11): line 1a, Form 8825's rents, Schedule K income and net gains.
    const totalReceipts = round2(x.receiptsBase + kk.line4 + kk.line5a + Math.max(0, kk.line7) + Math.max(0, kk.line8a) + Math.max(0, kk.line9 ?? 0));
    const onAccrual = x.accrual ?? accrual;
    const books = buildBooks({ b, page1: x.page1, k: kk, accrual: onAccrual, inventory: x.form1125A && [x.form1125A.line1, x.form1125A.line7], depreciable: x.depreciable, ubia: x.ubia, accEnd: x.accEnd, land: x.land, landBegin: x.landBegin,
      taxDepreciation: x.taxDepreciation, bookDepreciation: x.bookDepreciation, mortgage: x.mortgage, receipts: x.receiptsBase,
      additions: x.additions ?? 0, oldTax: x.oldTax ?? x.taxDepreciation, oldBook: x.oldBook ?? x.bookDepreciation,
      assetsTarget: x.assetsTarget, mortgages: !!x.form8825, disposed: x.disposed, disposedDepreciation: x.disposedDepreciation });
    const totalAssets = books.end.totalAssets;
    if (totalAssets >= 10_000_000) return skip(`total assets of ${totalAssets} need Schedule M-3, which isn't built`);
    const [activityCode, act, product] = x.activity;
    return {
      corp: {
        k1Index, name: k.entityName, ein: k.ein, street: cStreet, city: cCity, state: cState, zip: cZip,
        incorporated, electionDate,
        activityCode, activity: act, product, totalAssets, totalReceipts,
        form1125E: totalReceipts >= 500_000 && officerPay > 0, officersElsewhere: x.officersElsewhere,
        ...(x.form8825 ? { form8825: x.form8825 } : {}),
        ...(x.form4562 ? { form4562: x.form4562 } : {}),
        ...(x.form1125A ? { form1125A: x.form1125A } : {}),
        ...((d) => (d ? { scheduleD: d } : {}))(buildScheduleD(t, k1Index, kk.line7, kk.line8a)),
        books, accounting: onAccrual ? "accrual" : "cash",
        shareholders: holders, page1: x.page1, k: kk,
        smallCorporation: totalReceipts < 250000 && totalAssets < 250000,
        files1099s: r.files1099s,
      },
    };
  }
}


/**
 * Schedules L, M-1 and M-2. Year-end: receivables, property and the liabilities are drawn, the
 * accumulated adjustments account and retained earnings follow from the year's figures, and cash is
 * what's left to reach the target total assets (raised if the accounts would otherwise go negative).
 * January 1: the same accounts rolled back, with cash as the plug.
 */
function buildBooks(a: {
  b: ReturnType<typeof drawBooks>; page1: Page1; k: ScheduleK; accrual: boolean;
  /** A product business's inventory at January 1 and year end (Form 1125-A lines 1 and 7). */
  inventory?: [number, number];
  /** Depreciable property (line 10a), and its accumulated depreciation at year end if already known (rentals). */
  depreciable: number; ubia: number; accEnd: number | undefined; land: number;
  /** Land at January 1 if it differs (a rental property bought during the year). */
  landBegin?: number;
  taxDepreciation: number; bookDepreciation: number;
  /** Cost of property placed in service this year (line 10a's increase), and the older property's tax and book depreciation. */
  additions: number; oldTax: number; oldBook: number;
  /** Loan principal behind the year's interest. */
  mortgage: number;
  /** Property sold during the year: in line 10a (cost) and its accumulated depreciation (to the day sold) at January 1 only. */
  disposed?: number; disposedDepreciation?: number;
  /** Gross receipts or rents: receivables and payables scale with them. */
  receipts: number;
  /** Target total assets (a business's, from its receipts); a rental corporation's follow from its property. */
  assetsTarget: number | undefined;
  /** A rental corporation's loans are mortgages: a small current part, paid down slowly. */
  mortgages: boolean;
}): Books {
  const { b, page1, k, accrual, depreciable, ubia, bookDepreciation, receipts, land } = a;

  // M-1: book income differs from Schedule K line 18 only by book versus tax depreciation.
  const diff = round2(bookDepreciation - a.taxDepreciation);
  const bookIncome = round2(k.line18 - diff);
  const m1 = {
    line1: bookIncome, line3a: Math.max(0, diff), line4: round2(bookIncome + Math.max(0, diff)),
    line6a: Math.max(0, -diff), line7: Math.max(0, -diff), line8: 0,
  };
  m1.line8 = round2(m1.line4 - m1.line7);

  // M-2 column (a): line 8 = line 1 + Schedule K line 18 − distributions.
  const add = round2(Math.max(0, k.line2) + k.line4 + k.line5a + Math.max(0, k.line7) + Math.max(0, k.line8a) + Math.max(0, k.line9 ?? 0));
  const reduce = round2(Math.max(0, -k.line2) + k.line12a + k.line12c + Math.max(0, -k.line7) + Math.max(0, -k.line8a) + Math.max(0, -(k.line9 ?? 0)));
  const flow = { line2: Math.max(0, page1.ordinary), line3: add, line4: Math.max(0, -page1.ordinary), line5: reduce, line7: k.line16d };

  // Year-end accounts other than cash and equity.
  const ar = accrual ? round2(receipts * b.receivables) : 0;
  const allowance = accrual && page1.badDebts > 0 ? round2(ar * b.allowance) : 0;
  // Older property's accumulated depreciation, plus this year's book depreciation on the additions.
  const accEnd = a.accEnd ?? (depreciable > 0
    ? round2(depreciable - ubia + Math.max((ubia - a.additions) * b.accumulated, a.oldBook) + bookDepreciation - a.oldBook) : 0);
  const ap = accrual ? round2(receipts * b.payables) : 0;
  const principal = a.mortgage;
  const notesCurrent = round2(principal * (a.mortgages ? b.currentPart / 6 : b.currentPart));
  const notesLongTerm = round2(principal - notesCurrent);
  const loans = b.loansGo ? b.loans : 0;
  const capitalStock = SHARES_OUTSTANDING * b.par;
  const paidInCapital = b.apicGo ? b.apic : 0;
  const liabilities = round2(ap + notesCurrent + notesLongTerm + loans);
  const [invB, invE] = a.inventory ?? [0, 0];
  const noncash = round2(ar - allowance + invE + depreciable - accEnd + land);

  // Retained earnings and AAA differ by the cumulative book-tax depreciation difference: the older
  // property's for several years, the additions' for this one.
  const oldDiff = round2(a.oldBook - a.oldTax);
  const gapEnd = round2(-oldDiff * (b.gapYears + 1) - (diff - oldDiff));
  let cash = round2(Math.max((a.assetsTarget ?? noncash + receipts * b.receivables) - noncash, b.minCash));
  let reEnd = round2(noncash + cash - liabilities - capitalStock - paidInCapital);
  let aaaEnd = round2(reEnd - gapEnd);
  const aaaBegin = () => round2(aaaEnd - k.line18 + flow.line7);
  const short = Math.max(0, -aaaEnd, -aaaBegin(), -reEnd, -(reEnd - bookIncome + flow.line7));
  if (short > 0) { cash = round2(cash + short); reEnd = round2(reEnd + short); aaaEnd = round2(aaaEnd + short); }
  const m2line1 = aaaBegin();
  const m2line6 = round2(m2line1 + flow.line2 + flow.line3 - flow.line4 - flow.line5);
  const m2 = { line1: m2line1, ...flow, line6: m2line6, line8: round2(m2line6 - flow.line7) };

  const sheet = (x: Omit<BalanceSheet, "totalAssets" | "totalLiabilitiesEquity">): BalanceSheet => ({
    ...x,
    totalAssets: round2(x.cash + x.receivables - x.allowance + (x.inventory ?? 0) + x.depreciable - x.accumulatedDepreciation + x.land),
    totalLiabilitiesEquity: round2(x.payables + x.notesCurrent + x.shareholderLoans + x.notesLongTerm + x.capitalStock + x.paidInCapital + x.retainedEarnings),
  });
  const end = sheet({
    cash, receivables: ar, allowance, ...(a.inventory ? { inventory: invE } : {}), depreciable, accumulatedDepreciation: accEnd, land, payables: ap,
    notesCurrent, shareholderLoans: loans, notesLongTerm, capitalStock, paidInCapital, retainedEarnings: reEnd,
  });

  // January 1: the accounts rolled back; cash is the plug, with shareholder loans covering any shortfall.
  const reBegin = round2(reEnd - bookIncome + flow.line7);
  const arB = round2(ar * b.beginAr);
  const allowanceB = round2(allowance * b.beginAr);
  const accB = round2(accEnd - bookDepreciation + (a.disposedDepreciation ?? a.disposed ?? 0));
  const apB = round2(ap * b.beginAp);
  const paidDown = a.mortgages ? 1 + (b.beginNotes - 1) / 6 : b.beginNotes;
  const ncB = round2(notesCurrent * paidDown), nlB = round2(notesLongTerm * paidDown);
  let loansB = round2(loans * b.beginLoans);
  const depreciableB = round2(depreciable - a.additions + (a.disposed ?? 0));
  const landB = a.landBegin ?? land;
  const nonCashB = round2(arB - allowanceB + invB + depreciableB - accB + landB);
  const equityB = round2(capitalStock + paidInCapital + reBegin);
  let cashB = round2(apB + ncB + nlB + loansB + equityB - nonCashB);
  if (cashB < b.minCash) { loansB = round2(loansB + b.minCash - cashB); cashB = b.minCash; }
  const begin = sheet({
    cash: cashB, receivables: arB, allowance: allowanceB, ...(a.inventory ? { inventory: invB } : {}), depreciable: depreciableB, accumulatedDepreciation: accB, land: landB, payables: apB,
    notesCurrent: ncB, shareholderLoans: loansB, notesLongTerm: nlB, capitalStock, paidInCapital, retainedEarnings: reBegin,
  });
  return { begin, end, bookDepreciation, m1, m2 };
}

/** The S corporations behind the household's 1120-S K-1s (one result per K-1, built or skipped with a reason). */
export function sCorporations(t: FakeTaxpayer): SCorpResult[] {
  return includedK1s(t).map((k, i) => ({ k, i })).filter(({ k }) => k.type === "sCorp").map(({ k, i }) => deriveOne(t, k, i));
}

/** A taxpayer record for a made-up shareholder, holding only their K-1 (so the K-1 map and statements can fill it). */
export function shareholderView(t: FakeTaxpayer, s: Shareholder): FakeTaxpayer {
  return {
    ...t, firstName: s.firstName, middleInitial: "", lastName: s.lastName, ssn: s.ssn,
    streetAddress: s.street, city: s.city, state: s.state, zipCode: s.zip,
    filingStatus: "Single", spouseFirstName: undefined, spouseLastName: undefined, spouseSSN: undefined,
    k1s: [s.k1], w2Records: [], document: undefined,
  } as unknown as FakeTaxpayer;
}
