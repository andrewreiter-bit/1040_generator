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
 * Not built here yet (a corporation that needs one is skipped, with the reason):
 *   - rental real estate (K-1 box 2): Form 8825
 * And not attached yet: Schedule D (Form 1120-S) behind Schedule K lines 7 and 8a, Schedules L, M-1 and
 * M-2, Form 1125-E. Page 1 avoids lines that need an attachment (cost of goods sold, depreciation,
 * other deductions).
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer, ScheduleK1 } from "../faker/taxpayer";
import { validSsn } from "../faker/tin";
import { zipInState } from "../faker/zip";
import { includedK1s } from "../tax/k1";

const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (f: Faker, min: number, max: number) => round2(f.number.float({ min, max, fractionDigits: 2 }));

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
  k1: ScheduleK1;
}

export interface Page1 {
  grossReceipts: number; returns: number; balance: number;
  totalIncome: number;
  officers: number; salaries: number; repairs: number; badDebts: number; rents: number; taxes: number; interest: number;
  advertising: number; pension: number; benefits: number;
  totalDeductions: number;
  /** Line 22: ordinary business income (loss). */
  ordinary: number;
}

/** Schedule K: the corporation's totals of the K-1 boxes we draw. */
export interface ScheduleK {
  line1: number; line2: number; line4: number; line5a: number; line5b: number; line7: number; line8a: number;
  line12a: number; line12c: number; line16d: number;
  /** § 199A totals behind code V (box 17 statement). */
  qbi?: { qbi: number; w2Wages: number; ubia: number; sstb: boolean };
  /** Line 18: income (loss) reconciliation. */
  line18: number;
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
  /** Item F (and Schedule L line 15 when it's added). */
  totalAssets: number;
  accounting: "cash" | "accrual";
  shareholders: Shareholder[];
  page1: Page1;
  k: ScheduleK;
  /** Schedule B question 11: receipts and assets both under $250,000. */
  smallCorporation: boolean;
  /** Paid any amount that needs a Form 1099 (Schedule B question 14a). */
  files1099s: boolean;
}

export type SCorpResult = { corp: SCorpReturn } | { k1Index: number; entityName: string; skipped: string };

/** Non-specified service trades (no cost of goods sold), and specified ones for an SSTB K-1. */
const ACTIVITIES = {
  service: [
    ["238220", "Construction", "Plumbing, heating and air-conditioning"],
    ["561720", "Administrative services", "Janitorial services"],
    ["541512", "Professional services", "Computer systems design"],
    ["561730", "Administrative services", "Landscaping services"],
    ["541330", "Professional services", "Engineering services"],
    ["812990", "Personal services", "Event planning"],
  ],
  sstb: [
    ["541211", "Professional services", "Accounting"],
    ["541611", "Professional services", "Management consulting"],
    ["621111", "Health care", "Physician services"],
    ["541110", "Legal services", "Legal services"],
  ],
} as const;

/** Each made-up figure: the K-1 amount scaled to the corporation, then the remainder split among the others. */
function split(total: number, household: number, weights: number[]): number[] {
  let left = round2(total - household);
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w, i) => {
    if (i === weights.length - 1) return left;
    const v = round2(((total - household) * w) / sum);
    left = round2(left - v);
    return v;
  });
}

const dateIn = (f: Faker, from: number, to: number) => {
  const d = f.date.between({ from: new Date(`${from}-01-01T12:00:00Z`), to: new Date(`${to}-12-31T12:00:00Z`) });
  return `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/${d.getUTCFullYear()}`;
};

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

  if (k.rentalRealEstate) return skip("rental real estate (box 2) is reported on Form 8825, which isn't built yet");
  if (!k.qbi) return skip("no § 199A statement to take the corporation's W-2 wages from");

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
  const w2Total = round2(k.qbi.w2Wages / p);
  if (hhWages > w2Total) return skip(`the owner's W-2 wages (${hhWages}) are more than the corporation's W-2 wages (${w2Total}) implied by the K-1`);
  const room = round2((w2Total - hhWages) * 0.6);
  const drawn = people.slice(0, others).map((x) => (x.officer ? x.wages : 0));
  const drawnSum = drawn.reduce((a, b) => a + b, 0);
  const otherWages = drawn.map((x) => (drawnSum > room ? round2((x * room) / drawnSum) : x));

  // ── Each item: the corporation total, the household's share as its K-1 prints, the rest split ──
  const total = (x: number) => round2(x / p);
  const items = {
    ordinaryIncome: k.ordinaryIncome, interest: k.interest, ordinaryDividends: k.ordinaryDividends, qualifiedDividends: k.qualifiedDividends,
    shortTermGain: k.shortTermGain, longTermGain: k.longTermGain, charitableCash: k.charitableCash, investmentInterest: k.investmentInterest,
    distributions: k.distributions, qbi: k.qbi.qbi, w2Wages: k.qbi.w2Wages, ubia: k.qbi.ubia,
  };
  const totals = Object.fromEntries(Object.entries(items).map(([key, v]) => [key, total(v)])) as typeof items;
  const shares = Object.fromEntries(Object.entries(items).map(([key, v]) => [key, split(totals[key as keyof typeof items], v, w)])) as Record<keyof typeof items, number[]>;

  const household: Shareholder = {
    firstName: owner === "spouse" ? (t.spouseFirstName ?? "") : t.firstName,
    lastName: owner === "spouse" ? (t.spouseLastName ?? t.lastName) : t.lastName,
    ssn: (owner === "spouse" ? t.spouseSSN : t.ssn) ?? "",
    street: t.streetAddress, city: t.city, state: t.state, zip: t.zipCode,
    shares: hhShares, pct: k.ownershipPct, household: owner, officer: hhWages > 0, wages: hhWages, k1: k,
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
      shares: otherShares[i], pct: otherPct[i], officer, wages: otherWages[i],
      k1: {
        type: "sCorp", owner: "primary", entityName: k.entityName, ein: k.ein, entityAddress: k.entityAddress,
        ownershipPct: otherPct[i], shares: otherShares[i], materialParticipation: officer,
        ordinaryIncome: pick("ordinaryIncome"), rentalRealEstate: 0, guaranteedPayments: 0,
        interest: pick("interest"), ordinaryDividends: pick("ordinaryDividends"), qualifiedDividends: pick("qualifiedDividends"),
        shortTermGain: pick("shortTermGain"), longTermGain: pick("longTermGain"),
        charitableCash: pick("charitableCash"), investmentInterest: pick("investmentInterest"), selfEmploymentEarnings: 0,
        distributions: pick("distributions"), foreignTaxPaid: 0,
        qbi: { qbi: pick("qbi"), w2Wages: pick("w2Wages"), ubia: pick("ubia"), sstb: k.qbi!.sstb },
      },
    };
  })];

  // ── Page 1, backward from line 22 ──
  const officers = round2(shareholders.reduce((a, s) => a + s.wages, 0));
  const salaries = round2(w2Total - officers);
  const scale = (x: number) => round2(w2Total * x);
  let rents = scale(r.rents), repairs = scale(r.repairs), advertising = scale(r.advertising);
  const taxes = round2(w2Total * 0.0765 + r.licenses);
  const pension = r.pensionGo ? scale(r.pension) : 0;
  const benefits = r.benefitsGo ? scale(r.benefits) : 0;
  const ordinary = totals.ordinaryIncome;
  const sumDeductions = () => round2(officers + salaries + repairs + rents + taxes + advertising + pension + benefits);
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
  const badDebts = r.badDebtsGo && accrual ? round2(balanceGuess * r.badDebts) : 0;
  const totalDeductions = round2(before + interest + badDebts);
  const balance = round2(ordinary + totalDeductions);
  const returns = r.returnsGo ? round2(balance * r.returns) : 0;
  const page1: Page1 = {
    grossReceipts: round2(balance + returns), returns, balance, totalIncome: balance,
    officers, salaries, repairs, badDebts, rents, taxes, interest, advertising, pension, benefits, totalDeductions, ordinary,
  };

  const kk: ScheduleK = {
    line1: ordinary, line2: 0, line4: totals.interest, line5a: totals.ordinaryDividends, line5b: totals.qualifiedDividends,
    line7: totals.shortTermGain, line8a: totals.longTermGain, line12a: totals.charitableCash, line12c: totals.investmentInterest,
    line16d: totals.distributions,
    qbi: { qbi: totals.qbi, w2Wages: totals.w2Wages, ubia: totals.ubia, sstb: k.qbi.sstb },
    line18: 0,
  };
  kk.line18 = round2(kk.line1 + kk.line2 + kk.line4 + kk.line5a + kk.line7 + kk.line8a - kk.line12a - kk.line12c);

  const list = k.qbi.sstb ? ACTIVITIES.sstb : ACTIVITIES.service;
  const [activityCode, act, product] = list[activity % list.length];
  const totalAssets = round2(Math.max(page1.grossReceipts * r.assets, totals.ubia + 25000));
  const receiptsForB = page1.grossReceipts + kk.line4 + kk.line5a + Math.max(0, kk.line7) + Math.max(0, kk.line8a);
  return {
    corp: {
      k1Index, name: k.entityName, ein: k.ein, street: cStreet, city: cCity, state: cState, zip: cZip,
      incorporated, electionDate: electLater ? dateIn(f, Number(incorporated.slice(-4)) + 1, Math.max(Number(incorporated.slice(-4)) + 1, 2022)) : incorporated,
      activityCode, activity: act, product, totalAssets, accounting: accrual ? "accrual" : "cash",
      shareholders, page1, k: kk,
      smallCorporation: receiptsForB < 250000 && totalAssets < 250000,
      files1099s: r.files1099s,
    },
  };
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
