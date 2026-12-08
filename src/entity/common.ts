/**
 * Pieces shared by the entity returns built from a household's K-1s (Form 1120-S, Form 1065).
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer } from "../faker/taxpayer";
import { zipInState } from "../faker/zip";

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const money = (f: Faker, min: number, max: number) => round2(f.number.float({ min, max, fractionDigits: 2 }));

/** A rental property on Form 8825, line 1 (address and type) and lines 2–19 (its column). */
export interface RentalProperty {
  address: string;
  /** Column (b): 1 single-family, 2 multi-family, 4 commercial. */
  type: 1 | 2 | 4;
  fairRentalDays: number;
  rents: number;
  advertising: number; cleaning: number; insurance: number; interest: number; legal: number;
  taxes: number; repairs: number; utilities: number; wages: number; depreciation: number;
  /** Line 18. */
  expenses: number;
  /** Line 19. */
  net: number;
  /** For the books: the building's cost (depreciated straight-line over 27.5 or 39 years) and the land's. */
  building: number; land: number;
  /** Mortgage principal at year end (the interest on line 8 is on it). */
  mortgage: number;
  /** Years the building has been in service (accumulated depreciation at January 1). */
  yearsHeld: number;
}

/** Form 8825 for a rental corporation. */
export interface Form8825 {
  properties: RentalProperty[];
  /** Line 20a, 20b and 23 (= Schedule K line 2). */
  income: number; expenses: number; net: number;
}

/** Each made-up figure: the K-1 amount scaled to the corporation, then the remainder split among the others. */
export function split(total: number, household: number, weights: number[]): number[] {
  let left = round2(total - household);
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w, i) => {
    if (i === weights.length - 1) return left;
    const v = round2(((total - household) * w) / sum);
    left = round2(left - v);
    return v;
  });
}

export const dateIn = (f: Faker, from: number, to: number) => {
  const d = f.date.between({ from: new Date(`${from}-01-01T12:00:00Z`), to: new Date(`${to}-12-31T12:00:00Z`) });
  return `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/${d.getUTCFullYear()}`;
};

/** The books' draws, from their own stream (so page 1's draws don't move), in a fixed order. */
export function drawBooks(t: FakeTaxpayer, k1Index: number) {
  const g = new Faker({ locale: [en] });
  g.seed(t.seed * 7919 + 211 + 13 * k1Index);
  const fl = (min: number, max: number, fractionDigits = 3) => g.number.float({ min, max, fractionDigits });
  return {
    older: fl(0, 0.3), taxRate: fl(0.06, 0.14), bookSame: g.datatype.boolean({ probability: 0.35 }), bookFactor: fl(0.7, 1.3),
    accumulated: fl(0.3, 0.75), gapYears: g.number.int({ min: 1, max: 4 }),
    receivables: fl(0.06, 0.15), allowance: fl(0.02, 0.06), payables: fl(0.02, 0.06), loanRate: fl(0.06, 0.09), currentPart: fl(0.15, 0.25),
    loansGo: g.datatype.boolean({ probability: 0.25 }), loans: money(g, 10000, 100000),
    par: g.helpers.arrayElement([1, 10]), apicGo: g.datatype.boolean({ probability: 0.6 }), apic: money(g, 5000, 100000),
    beginAr: fl(0.8, 1.2), beginAp: fl(0.8, 1.2), beginNotes: fl(1.1, 1.3), beginLoans: fl(0.8, 1.2),
    minCash: money(g, 3000, 15000),
    time: Array.from({ length: 4 }, () => g.helpers.arrayElement([50, 60, 75, 80, 90, 100, 100, 100])),
    // Rental properties (Form 8825), drawn whether or not the corporation is a rental one.
    properties: g.number.int({ min: 1, max: 4 }),
    rental: Array.from({ length: 4 }, () => ({
      street: g.location.streetAddress(), city: g.location.city(), zipDraw: g.location.zipCode("#####"),
      type: g.helpers.arrayElement([1, 1, 2, 2, 2, 4] as const), value: money(g, 250000, 1800000), landShare: fl(0.15, 0.3),
      yearsHeld: g.number.int({ min: 2, max: 18 }), mortgageGo: g.datatype.boolean({ probability: 0.7 }), ltv: fl(0.3, 0.7), rate: fl(0.045, 0.075),
      insurance: fl(0.003, 0.008, 6), taxes: fl(0.008, 0.02, 6), repairs: fl(0.004, 0.015, 6), cleaning: fl(0, 0.006, 6), utilities: fl(0.002, 0.01, 6),
      advertisingGo: g.datatype.boolean({ probability: 0.4 }), advertising: money(g, 150, 2500), legal: money(g, 400, 4000),
      vacancy: g.number.int({ min: 0, max: 45 }), weight: fl(0.5, 2),
    })),
  };
}

/**
 * Form 8825: one to four properties whose lines 19 add up to `net` (Schedule K line 2). Expenses come from
 * each property's value; its rents are its expenses plus its share of the net. A large loss means more
 * property (expenses), so rents still cover at least half of expenses.
 *
 * `debt`, when given, is the mortgage principal in total (a partnership's, from its partners' item K): it is
 * spread over the properties by value, at no more than 75% of their value, instead of each property's own draw.
 */
export function buildRentals(b: ReturnType<typeof drawBooks>, net: number, wages: number, state: string, debt?: number): Form8825 {
  const draws = b.rental.slice(0, b.properties);
  const given = debt !== undefined;
  const debtSplit = given ? split(debt, 0, draws.map((d) => d.value)) : [];
  // Annual expense per dollar of value, before rents: the drawn rates, depreciation and interest.
  const perDollar = (d: (typeof draws)[number]) => {
    const life = d.type === 4 ? 39 : 27.5;
    return d.insurance + d.taxes + d.repairs + d.cleaning + d.utilities + (1 - d.landShare) / life + (!given && d.mortgageGo ? d.ltv * d.rate : 0);
  };
  const givenInterest = draws.map((d, i) => (given ? round2(debtSplit[i] * d.rate) : 0));
  const fixed = draws.reduce((a, d, i) => a + (d.advertisingGo ? d.advertising : 0) + d.legal + givenInterest[i], 0) + wages;
  const variable = draws.reduce((a, d) => a + d.value * perDollar(d), 0);
  // Expenses E must satisfy E + net >= 0.5 E (a loss), and rents at most 2.5 times expenses (a profit): more
  // property means more expenses.
  const need = net < 0 ? -2.2 * net : net / 1.5;
  const scale0 = fixed + variable < need ? (need - fixed) / variable : 1;
  const scale = given ? Math.max(scale0, debt / (0.75 * draws.reduce((a, d) => a + d.value, 0))) : scale0;
  const wageSplit = split(wages, 0, draws.map((d) => d.weight));
  // A loss is shared by expenses, so every property's rents cover half its costs; a profit half by expenses, half by weight.
  const expense = draws.map((d, i) => d.value * scale * perDollar(d) + (d.advertisingGo ? d.advertising : 0) + d.legal + wageSplit[i] + givenInterest[i]);
  const eSum = expense.reduce((a, x) => a + x, 0), wSum = draws.reduce((a, d) => a + d.weight, 0);
  const netSplit = split(net, 0, draws.map((d, i) => (net < 0 ? expense[i] / eSum : 0.5 * expense[i] / eSum + 0.5 * d.weight / wSum)));
  const properties = draws.map((d, i): RentalProperty => {
    const value = round2(d.value * scale);
    const land = round2(value * d.landShare);
    const building = round2(value - land);
    const life = d.type === 4 ? 39 : 27.5;
    const depreciation = round2(building / life);
    const yearsHeld = Math.min(d.yearsHeld, Math.floor(life) - 1);
    const mortgage = given ? debtSplit[i] : d.mortgageGo ? round2(value * d.ltv) : 0;
    const e = {
      advertising: d.advertisingGo ? d.advertising : 0, cleaning: round2(value * d.cleaning), insurance: round2(value * d.insurance),
      interest: given ? givenInterest[i] : round2(mortgage * d.rate), legal: d.legal, taxes: round2(value * d.taxes), repairs: round2(value * d.repairs),
      utilities: round2(value * d.utilities), wages: wageSplit[i], depreciation,
    };
    const expenses = round2(Object.values(e).reduce((a, v) => a + v, 0));
    const rents = round2(expenses + netSplit[i]);
    return {
      address: `${d.street}, ${d.city}, ${state} ${zipInState(state, d.zipDraw)}`, type: d.type, fairRentalDays: 365 - d.vacancy,
      rents, ...e, expenses, net: netSplit[i], building, land, mortgage, yearsHeld,
    };
  });
  const income = round2(properties.reduce((a, x) => a + x.rents, 0));
  const expenses = round2(properties.reduce((a, x) => a + x.expenses, 0));
  return { properties, income, expenses, net: round2(income - expenses) };
}

/** Non-specified service trades (no cost of goods sold), and specified ones for an SSTB K-1. */
export const ACTIVITIES = {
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
