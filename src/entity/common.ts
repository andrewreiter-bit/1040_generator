/**
 * Pieces shared by the entity returns built from a household's K-1s (Form 1120-S, Form 1065).
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer, K1RentalQbi } from "../faker/taxpayer";
import { zipInState } from "../faker/zip";
import type { BuildingSaleDraw } from "../faker/k1";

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
  /** When a property bought during the year was placed in service; it has its own Form 4562. */
  bought?: Purchase;
  /** Sold during the year (Form8825.buildingSale): rented and depreciated until then, and gone at year end. */
  sold?: boolean;
  /**
   * A commercial property leased triple net: the tenant pays the taxes, insurance, maintenance (repairs, cleaning,
   * common charges) and utilities, so those lines are empty. Not a § 199A trade or business (nor in a Rev. Proc.
   * 2019-38 enterprise).
   */
  tripleNet?: true;
  /** Line 17, other deductions, and their Schedule A (Form 8825) lines (by line number); absent when none. */
  other?: number;
  scheduleA?: ScheduleA;
}

/**
 * Schedule A (Form 8825) lines used here: common charges, HOA fee, landscaping, management fee, other taxes,
 * turnover, and other (a rental partnership's guaranteed payments to its partners).
 */
export type ScheduleALine = "4" | "9" | "11" | "13" | "14" | "20" | "30";
export type ScheduleA = Partial<Record<ScheduleALine, number>>;

/**
 * Other rental deductions (Schedule A (Form 8825)), from their own stream so an entity without them is
 * unchanged. Every slot is drawn whatever the property type, so the stream doesn't depend on it.
 */
export function drawOtherDeductions(t: FakeTaxpayer, k1Index: number) {
  const g = new Faker({ locale: [en] });
  g.seed(t.seed * 7919 + 239 + 13 * k1Index);
  const fl = (min: number, max: number) => g.number.float({ min, max, fractionDigits: 4 });
  const go = g.datatype.boolean({ probability: 0.6 });
  // Eight slots: the last four (properties E to H, Form 8825 page 2) are drawn after the first four.
  const properties = Array.from({ length: 8 }, () => ({
    /** Line 13: a property manager's fee, as a share of the property's rents. */
    managementGo: g.datatype.boolean({ probability: 0.7 }), management: fl(0.05, 0.1),
    /** Line 11: landscaping. */
    landscapingGo: g.datatype.boolean({ probability: 0.4 }), landscaping: money(g, 1200, 7000),
    /** Line 9: a single-family home's homeowner association fee. */
    hoaGo: g.datatype.boolean({ probability: 0.4 }), hoa: money(g, 900, 4800),
    /** Line 20: turnover between residential tenants. */
    turnoverGo: g.datatype.boolean({ probability: 0.35 }), turnover: money(g, 600, 4500),
    /** Line 4: a commercial property's common charges, per dollar of value. */
    commonGo: g.datatype.boolean({ probability: 0.5 }), common: fl(0.002, 0.006),
  }));
  return go ? properties : undefined;
}
export type OtherDeductionsDraw = NonNullable<ReturnType<typeof drawOtherDeductions>>;

/** Form 8825 for a rental corporation. */
export interface Form8825 {
  properties: RentalProperty[];
  /** Line 20a, 20b and 23 (= Schedule K line 2). */
  income: number; expenses: number; net: number;
  /** Line 21: the gain on Form 4797 (Part II, line 17) from furnishings sold out of one of the properties. */
  sale?: Sale4797;
  /** A property sold during the year (Form 4797 Parts I and III): its gain is Schedule K's, not line 21's. */
  buildingSale?: BuildingSale4797;
}

/**
 * A rental building and its land sold during the year (src/faker/k1.ts, drawBuildingSale): the building on
 * Form 4797 Part III (§ 1250 property: straight-line depreciation, so line 26g is zero and the whole gain goes
 * to line 32, then Part I line 6), the land on Part I line 2. Line 7, the net § 1231 gain, is Schedule K line
 * 10 (Form 1120-S line 9); the building's depreciation, all within its gain, is the unrecaptured § 1250 gain
 * (Form 1065 line 9c, Form 1120-S line 8c). The figures are the entity's, matching the household's K-1 ÷ its
 * share to the cent: the depreciation is the K-1's box 9c total, and the land's price takes up the rest.
 * Sold at a loss (`gain` < 0), the building and land each sold below their adjusted basis: both go on Part I
 * line 2 (src/fieldmaps/f4797.ts), there is no unrecaptured § 1250 gain, and the land's price again takes up
 * the cents.
 */
export interface BuildingSale4797 {
  /** Index into Form8825.properties. */
  property: number;
  /** MM/DD/YYYY. */
  acquired: string; sold: string;
  /** Building: line 20 (price), 21 (cost), 22 (depreciation allowed since bought, this year's included), 24 (gain). */
  buildingPrice: number; building: number; depreciation: number; buildingGain: number;
  /** This year's depreciation (Form 8825 line 14), within `depreciation`. */
  currentDepreciation: number;
  /** Land: Part I line 2, columns (d), (f) and (g). */
  landPrice: number; land: number; landGain: number;
  /** Line 7 (Schedule K line 10 / 9) and the unrecaptured § 1250 gain (line 9c / 8c). */
  gain: number; unrecaptured: number;
}

/**
 * Appliances and furnishings (§ 1245 property, 5-year MACRS) sold out of a residential property, bought six
 * or more years before (so fully depreciated, for the books too) and sold for less than they cost: the whole
 * gain is depreciation recapture (Form 4797 Part III line 25b, then Part II lines 13 and 17, Form 8825 line 21).
 */
export interface Sale4797 {
  /** Index into Form8825.properties of the property they came from. */
  property: number;
  description: string;
  /** MM/DD/YYYY. */
  acquired: string; sold: string;
  /** Line 20, gross sales price (the gain: the basis is zero); line 21, cost (= line 22, depreciation allowed). */
  price: number; cost: number;
}

/** Whether a rental entity sold furnishings during the year, from its own stream (drawn in full either way). */
export function drawSale(t: FakeTaxpayer, k1Index: number) {
  const g = new Faker({ locale: [en] });
  g.seed(t.seed * 7919 + 263 + 13 * k1Index);
  const go = g.datatype.boolean({ probability: 0.3 });
  const price = money(g, 2500, 40000);
  const costShare = g.number.float({ min: 0.15, max: 0.6, fractionDigits: 3 });
  const which = g.number.float({ min: 0, max: 0.9999, fractionDigits: 4 });
  const age = g.number.float({ min: 0, max: 0.9999, fractionDigits: 4 });
  const acquiredDay = g.number.int({ min: 1, max: 360 });
  const soldDay = g.number.int({ min: 15, max: 345 });
  const what = g.helpers.arrayElement(["Appliances and furnishings", "Kitchen appliances", "Furniture and fixtures", "Washers and dryers"]);
  return go ? { price, costShare, which, age, acquiredDay, soldDay, what } : undefined;
}
export type SaleDraw = NonNullable<ReturnType<typeof drawSale>>;

/**
 * A property's label on Form 8825: A to D on page 1, and 5 to 8 on page 2, whose rows and columns are
 * numbered (two digits) rather than lettered.
 */
export const propertyLabel = (i: number) => (i < 4 ? String.fromCharCode(65 + i) : String(i + 1));

/**
 * Form 8825 line 1 column (c), "other information" (December 2025 revision), which only an entity that files
 * Schedule M-3 must give: C (taxable acquisition, § 1012) for the property bought during the year and G
 * (taxable disposition, § 1001) for the one furnishings were sold out of (Form 4797). The form asks for a
 * description with each code, on Form 8825 or a statement: see otherInformationStatement.
 */
export function otherInformation(f: Form8825): Array<{ property: number; code: "C" | "G"; text: string }> {
  const out: Array<{ property: number; code: "C" | "G"; text: string }> = [];
  const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  f.properties.forEach((p, i) => {
    if (p.bought) out.push({ property: i, code: "C", text: `Taxable acquisition (section 1012). Bought for cash and placed in service in ${MONTHS[p.bought.month - 1]} ${p.bought.year}; cost basis ${usd(round2(p.building + p.land))} (building ${usd(p.building)}, depreciated on Form 4562; land ${usd(p.land)}).` });
    const s = f.sale;
    if (s && s.property === i) out.push({ property: i, code: "G", text: `Taxable disposition (section 1001 gain). ${s.description.split(", property ")[0]} acquired ${s.acquired} and sold ${s.sold} for ${usd(s.price)}; cost ${usd(s.cost)}, fully depreciated. The gain is depreciation recapture (Form 4797, Part III), on line 21.` });
  });
  return out;
}

/** The statement describing each column (c) code, appended to Form 8825 (no amounts: they're the forms'). */
export function otherInformationStatement(f: Form8825): import("../packet/statement-pages").Statement {
  return {
    id: "Line 1, column (c)", title: "Other Information",
    lines: otherInformation(f).map((x) => ({
      label: `Property ${propertyLabel(x.property)}, ${f.properties[x.property].address}. ${x.text}`, text: `Code ${x.code}`, informational: true,
    })),
  };
}

const CATEGORY: Record<number, string> = { 1: "residential (single family)", 2: "residential (multi-family)", 4: "commercial" };

/**
 * The Rev. Proc. 2019-38 § 3.03(D) statement, behind Form 8825 of an entity relying on the safe harbor: each rental
 * real estate enterprise's properties (address and rental category), the properties acquired and disposed of during
 * the year, and the representation that the requirements were met. Properties leased triple net are excluded from
 * the safe harbor (§ 3.05(B)) and listed as such.
 */
export function safeHarborStatement(f: Form8825, taxYear: number, kind: "partnership" | "corporation"): import("../packet/statement-pages").Statement {
  const p = f.properties;
  const name = (i: number) => `Property ${propertyLabel(i)}, ${p[i].address} (${CATEGORY[p[i].type] ?? "residential"})`;
  const ents = rentalEnterprises(f, true);
  const bought = p.map((x, i) => i).filter((i) => p[i].bought), sold = p.map((x, i) => i).filter((i) => p[i].sold);
  const nnn = p.map((x, i) => i).filter((i) => p[i].tripleNet);
  const line = (label: string) => ({ label, informational: true as const });
  return {
    id: "Rev. Proc. 2019-38", title: "Statement — Rental Real Estate Enterprise Safe Harbor (Rev. Proc. 2019-38)",
    lines: [
      line(`The ${kind} relies on the safe harbor of Rev. Proc. 2019-38 for ${taxYear}. It treats all its similar properties as a single rental real estate enterprise; `
        + `each enterprise below is a separate trade or business for section 199A.`),
      ...ents.flatMap((e, j) => [
        line(`Enterprise ${j + 1}: ${e.category} rental real estate. Properties included:`),
        ...e.properties.map((i) => line(`    ${name(i)}`)),
      ]),
      line(`Acquired during ${taxYear}: ${bought.length ? bought.map((i) => `${name(i)}, placed in service ${String(p[i].bought!.month).padStart(2, "0")}/${p[i].bought!.year}`).join("; ") : "none"}.`),
      line(`Disposed of during ${taxYear}: ${sold.length ? sold.map((i) => `${name(i)}, sold${f.buildingSale ? ` ${f.buildingSale.sold}` : ""}`).join("; ") : "none"}.`),
      ...(nnn.length ? [line(`Not included (leased under a triple net lease, Rev. Proc. 2019-38 section 3.05(B)): ${nnn.map(name).join("; ")}.`)] : []),
      line(`Representation: the requirements of Rev. Proc. 2019-38 have been satisfied for each enterprise. Separate books and records are kept for each; `
        + `250 or more hours of rental services were performed for each, in at least three of the five years ending with ${taxYear} for an enterprise in existence four years or more; `
        + `and contemporaneous records of those services (hours, description, dates and who performed them) are kept.`),
    ],
  };
}

/** A day of the year (1–365) as MM/DD/YYYY. */
const dayOf = (year: number, day: number) => {
  const d = new Date(Date.UTC(year, 0, day, 12));
  return `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/${year}`;
};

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
  // Triple-net leases, one draw per property slot from a stream of their own (so the rest are as they were); only a
  // commercial property's counts. About 35% of commercial properties.
  const nn = new Faker({ locale: [en] });
  nn.seed(t.seed * 7919 + 443 + 13 * k1Index);
  const tripleNet = Array.from({ length: 8 }, () => nn.datatype.boolean({ probability: 0.35 }));
  return { ...drawBooksOf(t, k1Index), tripleNet };
}

function drawBooksOf(t: FakeTaxpayer, k1Index: number) {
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
    // Rental properties (Form 8825), drawn whether or not the corporation is a rental one: one to four, and up
    // to eight (page 2) when four would each be too large (see buildRentals). The last four slots are drawn
    // after the first four, so those are as they were.
    properties: g.number.int({ min: 1, max: 4 }),
    rental: Array.from({ length: 8 }, () => ({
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
 * The § 199A trades or businesses in a rental entity's Form 8825, in the entity's totals. Under the Rev. Proc. 2019-38
 * safe harbor, residential and commercial properties are separate rental real estate enterprises (the entity treats
 * all similar properties as one); relying on § 162 instead, its rentals are one trade or business. A triple-net
 * property is in neither. Each property's QBI is its line 19 net plus a share, by rents, of what line 23 adds to the
 * properties' nets (line 21's ordinary gain, other income and deductions); W-2 wages are its line 13 wages; UBIA is
 * its building's cost if held at year end.
 */
export interface RentalEnterprise {
  category: "residential" | "commercial" | "all";
  /** Indices into Form8825.properties. */
  properties: number[];
  qbi: number; w2Wages: number; ubia: number;
}

export function rentalEnterprises(f: Form8825, safeHarbor: boolean): RentalEnterprise[] {
  const props = f.properties;
  const rents = props.reduce((a, p) => a + p.rents, 0);
  const rest = f.net - props.reduce((a, p) => a + p.net, 0);
  const of = (category: RentalEnterprise["category"], keep: (p: RentalProperty) => boolean): RentalEnterprise[] => {
    const idx = props.map((p, i) => i).filter((i) => !props[i].tripleNet && keep(props[i]));
    if (!idx.length) return [];
    const add = (fn: (p: RentalProperty) => number) => round2(idx.reduce((a, i) => a + fn(props[i]), 0));
    return [{ category, properties: idx, qbi: add((p) => p.net + (rents ? (rest * p.rents) / rents : 0)), w2Wages: add((p) => p.wages), ubia: add((p) => (p.sold ? 0 : p.building)) }];
  };
  return safeHarbor ? [...of("residential", (p) => p.type !== 4), ...of("commercial", (p) => p.type === 4)] : of("all", () => true);
}

const NAME: Record<RentalEnterprise["category"], string> = {
  residential: "Residential rental real estate enterprise",
  commercial: "Commercial rental real estate enterprise",
  all: "Rental real estate",
};

/** The § 199A record of a rental entity (its totals), from its Form 8825; undefined when nothing is a trade or business. */
export function rentalQbiOf(f: Form8825, safeHarbor: boolean): K1RentalQbi | undefined {
  const businesses = rentalEnterprises(f, safeHarbor).map((e) => ({ name: NAME[e.category], qbi: e.qbi, w2Wages: e.w2Wages, ubia: e.ubia }));
  return businesses.length ? { safeHarbor, businesses, ...(f.properties.some((p) => p.sold && p.tripleNet) ? { saleNotQbi: true as const } : {}) } : undefined;
}


/** A rental entity's § 199A totals and the owners' shares: the household's share as its K-1 has it, the rest split. */
export function rentalQbiTotals(rq: K1RentalQbi) {
  const add = (fn: (b: K1RentalQbi["businesses"][number]) => number) => round2(rq.businesses.reduce((a, b) => a + fn(b), 0));
  return { qbi: add((b) => b.qbi), w2Wages: add((b) => b.w2Wages), ubia: add((b) => b.ubia) };
}

/** Above this average value (land and building), four properties become five to eight (Form 8825 page 2). */
export const LARGE_PROPERTY = 2_000_000;

/**
 * Form 8825 for `net` (Schedule K line 2): one to four properties (see buildRentalsOf), or five to eight when
 * the drawn four would average more than LARGE_PROPERTY, as many as bring the average under it (or eight).
 * With a sale (drawSale), appliances and furnishings come out of an eligible property: residential, not bought
 * this year and in service for six years or more. The gain (Form 4797, on Form 8825 line 21) comes out of the
 * properties' net, so line 23 is still `net`.
 */
export function buildRentals(
  b: ReturnType<typeof drawBooks>, net: number, wages: number, state: string, debt?: number, bought?: Purchase,
  extra?: {
    other?: OtherDeductionsDraw; payrollTax?: number; guaranteedPayments?: number; sale?: { draw: SaleDraw; taxYear: number };
    /** A building sold (the K-1's box 10 / 9): the draw, and the entity's totals of its gain and unrecaptured § 1250 gain. */
    building?: { draw: BuildingSaleDraw; gain: number; unrecaptured: number };
  },
): Form8825 {
  const bs = extra?.building;
  const make = (n: number) => {
    const s = extra?.sale?.draw;
    const draws = b.rental.slice(0, n);
    const last = bought && n >= 2 ? n - 1 : -1;
    const soldIndex = bs ? soldIndexOf(b, n, bought, bs.draw) : -1;
    const sold = bs ? soldOf(bs, soldIndex) : undefined;
    const held = (d: (typeof draws)[number]) => Math.min(d.yearsHeld, Math.floor(d.type === 4 ? 39 : 27.5) - 1);
    const eligible = draws.map((d, i) => i).filter((i) => i !== last && i !== soldIndex && draws[i].type !== 4 && held(draws[i]) >= 6);
    const withBuilding = (f: Form8825): Form8825 => (sold ? { ...f, buildingSale: sold } : f);
    if (!s || !eligible.length) return withBuilding(buildRentalsOf(b, n, net, wages, state, debt, bought, extra, sold && bs!.draw));
    const property = eligible[Math.floor(s.which * eligible.length)];
    const f = withBuilding(buildRentalsOf(b, n, round2(net - s.price), wages, state, debt, bought, extra, sold && bs!.draw));
    const taxYear = extra!.sale!.taxYear;
    const ago = 6 + Math.floor(s.age * (held(draws[property]) - 5));
    const sale: Sale4797 = {
      property, description: `${s.what}, property ${propertyLabel(property)}`,
      acquired: dayOf(taxYear - ago, s.acquiredDay), sold: dayOf(taxYear, s.soldDay),
      price: s.price, cost: round2(s.price / s.costShare),
    };
    return { ...f, sale, net: round2(f.income - f.expenses + s.price) };
  };
  const avg = (f: Form8825) => f.properties.reduce((a, x) => a + x.building + x.land, 0) / f.properties.length;
  // With a building sold, at least one other property (not bought this year) keeps the debt.
  let f = make(Math.max(b.properties, bs ? (bought ? 3 : 2) : 1));
  if (b.properties === 4) for (let n = 5; n <= 8 && avg(f) > LARGE_PROPERTY; n++) f = make(n);
  return f;
}

/** The sale's figures for Form 4797, matching the entity's totals (see BuildingSale4797). */
function soldOf(bs: { draw: BuildingSaleDraw; gain: number; unrecaptured: number }, property: number): BuildingSale4797 {
  const d = bs.draw;
  const depreciation = bs.gain < 0 ? d.depreciation : bs.unrecaptured;
  const buildingGain = round2(d.buildingPrice - (d.building - depreciation));
  const landGain = round2(bs.gain - buildingGain);
  return {
    property, acquired: d.acquired, sold: d.sold,
    buildingPrice: d.buildingPrice, building: d.building, depreciation, buildingGain, currentDepreciation: d.currentDepreciation,
    landPrice: round2(d.land + landGain), land: d.land, landGain, gain: bs.gain, unrecaptured: bs.unrecaptured,
  };
}
/**
 * Form 8825 with `n` properties whose lines 19 add up to `net`. Expenses come from
 * each property's value; its rents are its expenses plus its share of the net. A large loss means more
 * property (expenses), so rents still cover at least half of expenses.
 *
 * `debt`, when given, is the mortgage principal in total (a partnership's, from its partners' item K): it is
 * spread over the properties by value, at no more than 75% of their value, instead of each property's own draw.
 */
function buildRentalsOf(
  b: ReturnType<typeof drawBooks>, n: number, net: number, wages: number, state: string, debt?: number, bought?: Purchase,
  extra?: { other?: OtherDeductionsDraw; payrollTax?: number; guaranteedPayments?: number }, soldDraw?: BuildingSaleDraw,
): Form8825 {
  // A property sold during the year takes the sale's building, land and type (its value isn't scaled).
  const soldIndex = soldDraw ? soldIndexOf(b, n, bought, soldDraw) : -1;
  const draws0 = b.rental.slice(0, n).map((d, i) => (i === soldIndex ? { ...d, type: soldDraw!.type, landShare: soldDraw!.land / (soldDraw!.building + soldDraw!.land) } : d));
  // A commercial property leased triple net: the tenant pays its taxes, insurance, maintenance and utilities.
  const nnn = draws0.map((d, i) => d.type === 4 && b.tripleNet[i]);
  const draws = draws0.map((d, i) => (nnn[i] ? { ...d, insurance: 0, taxes: 0, repairs: 0, cleaning: 0, utilities: 0 } : d));
  // The last property, when bought during the year: held from the middle of its month (the mid-month
  // convention), so its costs are that part of a year's; bought for cash, so no mortgage or interest.
  // A property sold during the year: held until the middle of the month it was sold, its mortgage paid off then.
  const last = bought && draws.length >= 2 ? draws.length - 1 : -1;
  const held = (i: number) => (i === last ? (12.5 - bought!.month) / 12 : i === soldIndex ? (soldDraw!.soldMonth - 0.5) / 12 : 1);
  const given = debt !== undefined;
  const carries = (i: number) => i !== last && i !== soldIndex;
  const debtIdx = draws.map((_, i) => i).filter(carries);
  const debtShares = given ? split(debt, 0, debtIdx.map((i) => draws[i].value)) : [];
  const debtSplit = draws.map((_, i) => (given && carries(i) ? debtShares[debtIdx.indexOf(i)] : 0));
  // Annual expense per dollar of value, before rents: the drawn rates, depreciation and interest.
  const perDollar = (d: (typeof draws)[number], i: number) => {
    const life = d.type === 4 ? 39 : 27.5;
    if (i === last) return held(i) * (d.insurance + d.taxes + d.repairs + d.cleaning + d.utilities) + (1 - d.landShare) * firstYearReal(life, bought!.month);
    if (i === soldIndex) return held(i) * (d.insurance + d.taxes + d.repairs + d.cleaning + d.utilities);
    return d.insurance + d.taxes + d.repairs + d.cleaning + d.utilities + (1 - d.landShare) / life + (!given && d.mortgageGo ? d.ltv * d.rate : 0);
  };
  // The sold property's value is the sale's, not scaled; its depreciation is the sale's for the part year.
  const soldValue = soldDraw ? round2(soldDraw.building + soldDraw.land) : 0;
  const valueOf = (d: (typeof draws)[number], i: number, scale: number) => (i === soldIndex ? soldValue : d.value * scale);
  const givenInterest = draws.map((d, i) => (given ? round2(debtSplit[i] * d.rate) : 0));
  const advertising = draws.map((d, i) => (d.advertisingGo ? (held(i) < 1 ? round2(d.advertising * held(i)) : d.advertising) : 0));
  const legal = draws.map((d, i) => (held(i) < 1 ? round2(d.legal * held(i)) : d.legal));
  // Schedule A (Form 8825): drawn items by property type (fixed amounts, and rates per dollar of value),
  // for a bought property the part of the year it was owned, the employer's payroll taxes on the wages, and
  // a rental partnership's guaranteed payments (line 30, "Other": § 707(c) payments are never rental income,
  // and Schedule A has no line of their own). Both are split by weight, for the whole year.
  const od = (i: number) => extra?.other?.[i];
  const residential = (d: (typeof draws)[number]) => d.type !== 4;
  const fixedA = draws.map((d, i) => {
    const o = od(i), h = held(i);
    if (!o) return {};
    const v: ScheduleA = {};
    if (o.landscapingGo && !nnn[i]) v["11"] = round2(o.landscaping * h);
    if (o.hoaGo && d.type === 1) v["9"] = round2(o.hoa * h);
    if (o.turnoverGo && residential(d)) v["20"] = round2(o.turnover * h);
    return v;
  });
  const rateA = draws.map((d, i) => {
    const o = od(i);
    return o?.commonGo && !residential(d) && !nnn[i] ? o.common : 0;
  });
  const payrollSplit = extra?.payrollTax ? split(extra.payrollTax, 0, draws.map((d) => d.weight)) : [];
  const gpSplit = extra?.guaranteedPayments ? split(extra.guaranteedPayments, 0, draws.map((d) => d.weight)) : [];
  const fixedSum = (i: number) => Object.values(fixedA[i]).reduce((a, x) => a + (x ?? 0), 0) + (payrollSplit[i] ?? 0) + (gpSplit[i] ?? 0);
  const soldFixed = soldDraw ? soldValue * (perDollar(draws[soldIndex], soldIndex) + rateA[soldIndex] * held(soldIndex)) + soldDraw.currentDepreciation : 0;
  const fixed = draws.reduce((a, d, i) => a + advertising[i] + legal[i] + givenInterest[i] + fixedSum(i), 0) + wages + soldFixed;
  const variable = draws.reduce((a, d, i) => a + (i === soldIndex ? 0 : d.value * (perDollar(d, i) + rateA[i] * held(i))), 0);
  // Expenses E must satisfy E + net >= 0.5 E (a loss), and rents at most 2.5 times expenses (a profit): more
  // property means more expenses.
  const need = net < 0 ? -2.2 * net : net / 1.5;
  const scale0 = fixed + variable < need ? (need - fixed) / variable : 1;
  const scale = given ? Math.max(scale0, debt / (0.75 * draws.reduce((a, d, i) => a + (carries(i) ? d.value : 0), 0))) : scale0;
  const wageSplit = split(wages, 0, draws.map((d) => d.weight));
  // A loss is shared by expenses, so every property's rents cover half its costs; a profit half by expenses, half by weight.
  const expense = draws.map((d, i) => valueOf(d, i, scale) * (perDollar(d, i) + rateA[i] * held(i)) + (i === soldIndex ? soldDraw!.currentDepreciation : 0)
    + advertising[i] + legal[i] + wageSplit[i] + givenInterest[i] + fixedSum(i));
  const eSum = expense.reduce((a, x) => a + x, 0), wSum = draws.reduce((a, d) => a + d.weight, 0);
  const netSplit = split(net, 0, draws.map((d, i) => (net < 0 ? expense[i] / eSum : 0.5 * expense[i] / eSum + 0.5 * d.weight / wSum)));
  const properties = draws.map((d, i): RentalProperty => {
    const isSold = i === soldIndex;
    const value = isSold ? soldValue : round2(d.value * scale);
    const land = isSold ? soldDraw!.land : round2(value * d.landShare);
    const building = isSold ? soldDraw!.building : round2(value - land);
    const life = d.type === 4 ? 39 : 27.5;
    const isNew = i === last;
    const depreciation = isSold ? soldDraw!.currentDepreciation : round2(building * (isNew ? firstYearReal(life, bought!.month) : 1 / life));
    const yearsHeld = isNew ? 0 : isSold ? Number(soldDraw!.sold.slice(-4)) - Number(soldDraw!.acquired.slice(-4)) : Math.min(d.yearsHeld, Math.floor(life) - 1);
    const mortgage = isNew || isSold ? 0 : given ? debtSplit[i] : d.mortgageGo ? round2(value * d.ltv) : 0;
    const h = held(i);
    const e = {
      advertising: advertising[i], cleaning: round2(value * d.cleaning * h), insurance: round2(value * d.insurance * h),
      interest: given ? givenInterest[i] : round2(mortgage * d.rate), legal: legal[i], taxes: round2(value * d.taxes * h), repairs: round2(value * d.repairs * h),
      utilities: round2(value * d.utilities * h), wages: wageSplit[i], depreciation,
    };
    const o = od(i);
    const scheduleA: ScheduleA = { ...fixedA[i] };
    if (o?.commonGo && !residential(d) && !nnn[i]) scheduleA["4"] = round2(value * o.common * h);
    if (payrollSplit[i]) scheduleA["14"] = payrollSplit[i];
    if (gpSplit[i]) scheduleA["30"] = gpSplit[i];
    // The management fee is a share of rents, which are the expenses (the fee among them) plus the net:
    // rents = (other expenses + net) / (1 − share). It adds the same to rents and expenses, so rents still
    // cover at least half of expenses.
    if (o?.managementGo) {
      const before = Object.values(e).reduce((a, v) => a + v, 0) + Object.values(scheduleA).reduce((a, x) => a + (x ?? 0), 0);
      scheduleA["13"] = round2(((before + netSplit[i]) * o.management) / (1 - o.management));
    }
    const other = round2(Object.values(scheduleA).reduce((a, x) => a + (x ?? 0), 0));
    const expenses = round2(Object.values(e).reduce((a, v) => a + v, 0) + other);
    const rents = round2(expenses + netSplit[i]);
    // Days owned: from the middle of the month bought to December 31, or from January 1 to the day sold.
    const [sm, sd, sy] = isSold ? soldDraw!.sold.split("/").map(Number) : [0, 0, 0];
    const owned = isNew ? Math.round((Date.UTC(bought!.year, 11, 31) - Date.UTC(bought!.year, bought!.month - 1, 15)) / 86_400_000) + 1
      : isSold ? Math.round((Date.UTC(sy, sm - 1, sd) - Date.UTC(sy, 0, 1)) / 86_400_000) + 1 : 365;
    return {
      address: `${d.street}, ${d.city}, ${state} ${zipInState(state, d.zipDraw)}`, type: d.type, fairRentalDays: Math.min(365 - d.vacancy, owned),
      rents, ...e, expenses, net: netSplit[i], building, land, mortgage, yearsHeld, ...(isNew ? { bought } : {}), ...(isSold ? { sold: true } : {}),
      ...(nnn[i] ? { tripleNet: true as const } : {}),
      ...(other ? { other, scheduleA: sortLines(scheduleA) } : {}),
    };
  });
  const income = round2(properties.reduce((a, x) => a + x.rents, 0));
  const expenses = round2(properties.reduce((a, x) => a + x.expenses, 0));
  return { properties, income, expenses, net: round2(income - expenses) };
}

/** The property sold: as buildRentals picks it (any but one bought this year). */
function soldIndexOf(b: ReturnType<typeof drawBooks>, n: number, bought: Purchase | undefined, d: BuildingSaleDraw): number {
  const last = bought && n >= 2 ? n - 1 : -1;
  const others = Array.from({ length: n }, (_, i) => i).filter((i) => i !== last);
  return others[Math.floor(d.which * others.length)];
}

/** Schedule A's lines in line order. */
const sortLines = (a: ScheduleA): ScheduleA => Object.fromEntries(Object.entries(a).sort(([x], [y]) => Number(x) - Number(y)));

/** A rental property bought during the year: the month it was placed in service. */
export interface Purchase { month: number; year: number }

/**
 * Whether a rental entity bought one of its properties during the year (its last, when it has two or
 * more, so it owned property at January 1), from its own stream so an entity without one is unchanged.
 * January to November: a December purchase would have barely a fortnight of rent.
 */
export function drawPurchase(t: FakeTaxpayer, k1Index: number): Purchase | undefined {
  const g = new Faker({ locale: [en] });
  g.seed(t.seed * 7919 + 233 + 13 * k1Index);
  const go = g.datatype.boolean({ probability: 0.3 });
  const month = g.number.int({ min: 1, max: 11 });
  return go ? { month, year: t.taxYear } : undefined;
}

/**
 * First-year MACRS for residential rental (27.5-year) and nonresidential real (39-year) property, straight
 * line with the mid-month convention, by month placed in service (Pub. 946, Tables A-6 and A-7a). Buildings
 * don't take the special allowance (§ 168(k)(2)(A)), and real property placed in service after 1998 has no
 * AMT depreciation adjustment, so the K-1s' AMT items stay blank.
 */
const REAL_FIRST_YEAR: Record<27.5 | 39, number[]> = {
  27.5: [3.485, 3.182, 2.879, 2.576, 2.273, 1.97, 1.667, 1.364, 1.061, 0.758, 0.455, 0.152],
  39: [2.461, 2.247, 2.033, 1.819, 1.605, 1.391, 1.177, 0.963, 0.749, 0.535, 0.321, 0.107],
};
export const firstYearReal = (life: 27.5 | 39, month: number) => REAL_FIRST_YEAR[life][month - 1] / 100;

/**
 * Form 4562 for a rental property bought during the year: its building on line 19i (residential, 27.5
 * years) or 19j (nonresidential, 39 years). A separate Form 4562 goes with each activity, and each Form
 * 8825 property is its own; the others were placed in service earlier, so need none. Line 17 is blank
 * (this property had no earlier assets) and line 22 is the property's Form 8825 line 14.
 */
export function buildRentalForm4562(p: RentalProperty, letter: string): Form4562 {
  const commercial = p.type === 4;
  const row: Form4562Row = {
    line: commercial ? "19j" : "19i", placed: `${String(p.bought!.month).padStart(2, "0")}/${p.bought!.year}`,
    basis: p.building, recovery: commercial ? "39 yrs." : "27.5 yrs.", convention: "MM", method: "S/L", deduction: p.depreciation,
  };
  return { activity: `Rental real estate, Form 8825 property ${letter}`, assets: [], line14: 0, line17: 0, rows: [row], line22: p.depreciation };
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

/** An asset placed in service during the year (Form 4562), by recovery class. */
export interface Asset {
  description: string;
  /** MACRS recovery period: 5- and 7-year property (200% declining balance), 15-year qualified improvement property (straight line). */
  recovery: 5 | 7 | 15;
  /** Month placed in service (1–12) in the tax year. */
  month: number;
  /** Acquired before January 20, 2025 (a binding contract before then): 40% special allowance, not 100%. */
  acquiredBefore: boolean;
  cost: number;
  /** Form 4562 line 14: the special depreciation allowance (§ 168(k)). */
  bonus: number;
  /** Line 19 column (g): MACRS on what the allowance leaves, half-year convention. */
  macrs: number;
}

/** A line 19 row of Form 4562 (Part III, Section B): one recovery class, added up. */
export interface Form4562Row {
  line: "19b" | "19c" | "19e" | "19i" | "19j";
  /** Column (b), month and year placed in service: real property's rows only. */
  placed?: string;
  basis: number; recovery: string; convention: "HY" | "MM"; method: "200DB" | "S/L"; deduction: number;
}

/**
 * Form 4562 for a business entity (an S corporation or partnership files one only for property placed in
 * service during the year, § 179, listed property or new amortization; only the first applies here).
 */
export interface Form4562 {
  /** "Business or activity to which this form relates". */
  activity: string;
  assets: Asset[];
  /** Line 14: special depreciation allowance. */
  line14: number;
  /** Line 17: MACRS on assets placed in service before the year. */
  line17: number;
  rows: Form4562Row[];
  /** Line 22: the total (page 1's depreciation line). */
  line22: number;
}

/** First-year MACRS rates, half-year convention (Pub. 946, Tables A-1 and A-8 for 15-year straight line). */
const FIRST_YEAR: Record<Asset["recovery"], number> = { 5: 0.2, 7: 0.1429, 15: 0.0333 };
const DESCRIPTIONS: Record<Asset["recovery"], string[]> = {
  5: ["Computer equipment", "Office equipment", "Testing equipment"],
  7: ["Office furniture and fixtures", "Machinery and equipment"],
  15: ["Qualified improvement property"],
};

/**
 * The year's additions for a business entity: none, or one to three assets whose cost comes out of the
 * § 199A UBIA on the K-1 (property placed in service this year is qualified property, so it is already
 * in that figure). Drawn from their own stream, so an entity with no additions is unchanged.
 *
 * The rules kept so nothing reaches the household's K-1, which is fixed:
 *   - No § 179 expense (it passes through on Schedule K and every K-1).
 *   - Every asset takes the special allowance, 100% if acquired after January 19, 2025, else 40% with
 *     MACRS on the rest. Property that takes the allowance has no AMT depreciation adjustment
 *     (§ 168(k)(2)(G)), so Schedule K's AMT line stays blank.
 *   - The half-year convention holds: no more than 40% of the cost is placed in service in October to
 *     December (the mid-quarter test, § 168(d)(3)).
 */
export function drawAdditions(t: FakeTaxpayer, k1Index: number, ubia: number): Asset[] {
  const g = new Faker({ locale: [en] });
  g.seed(t.seed * 7919 + 227 + 13 * k1Index);
  const go = g.datatype.boolean({ probability: 0.5 });
  const share = g.number.float({ min: 0.05, max: 0.4, fractionDigits: 3 });
  const n = g.number.int({ min: 1, max: 3 });
  const draws = Array.from({ length: 3 }, () => ({
    recovery: g.helpers.arrayElement([5, 5, 7, 7, 7, 15] as const), pick: g.number.int({ min: 0, max: 9 }),
    early: g.datatype.boolean({ probability: 0.2 }), month: g.number.int({ min: 1, max: 12 }), earlyMonth: g.number.int({ min: 1, max: 4 }),
    weight: g.number.float({ min: 0.5, max: 2, fractionDigits: 3 }),
  })).slice(0, n);
  if (!go || ubia <= 0) return [];
  const early = t.taxYear === 2025;
  const costs = split(round2(ubia * share), 0, draws.map((d) => d.weight));
  const assets = draws.map((d, i): Asset => {
    const acquiredBefore = early && d.early;
    return {
      description: DESCRIPTIONS[d.recovery][d.pick % DESCRIPTIONS[d.recovery].length], recovery: d.recovery,
      month: acquiredBefore ? d.earlyMonth : d.month, acquiredBefore, cost: costs[i], bonus: 0, macrs: 0,
    };
  });
  // Mid-quarter test: move the largest fourth-quarter assets back a quarter until 40% or less is left there.
  const total = assets.reduce((a, x) => a + x.cost, 0);
  const q4 = () => assets.filter((x) => x.month >= 10).reduce((a, x) => a + x.cost, 0);
  for (const x of [...assets].sort((a, b) => b.cost - a.cost)) if (x.month >= 10 && q4() > 0.4 * total) x.month -= 3;
  for (const x of assets) {
    x.bonus = round2(x.cost * (x.acquiredBefore ? 0.4 : 1));
    x.macrs = round2((x.cost - x.bonus) * FIRST_YEAR[x.recovery]);
  }
  return assets;
}

/** Form 4562 from the year's additions and the older property's MACRS (line 17); undefined with no additions. */
export function buildForm4562(assets: Asset[], line17: number, activity: string): Form4562 | undefined {
  if (!assets.length) return undefined;
  const sum = (xs: Asset[], fn: (x: Asset) => number) => round2(xs.reduce((a, x) => a + fn(x), 0));
  const line14 = sum(assets, (x) => x.bonus);
  const rows: Form4562Row[] = ([[5, "19b"], [7, "19c"], [15, "19e"]] as const).flatMap(([rec, line]) => {
    const xs = assets.filter((x) => x.recovery === rec && x.cost > x.bonus);
    if (!xs.length) return [];
    const basis = sum(xs, (x) => x.cost - x.bonus);
    return [{ line, basis, recovery: `${rec} yrs.`, convention: "HY" as const, method: rec === 15 ? "S/L" as const : "200DB" as const, deduction: round2(basis * FIRST_YEAR[rec]) }];
  });
  const line22 = round2(line14 + line17 + rows.reduce((a, r) => a + r.deduction, 0));
  return { activity, assets, line14, line17, rows, line22 };
}

/** Straight-line book depreciation on the year's additions, half-year convention over the recovery period. */
export const bookOnAdditions = (assets: Asset[]) => round2(assets.reduce((a, x) => a + x.cost / x.recovery / 2, 0));

/** Product businesses (with cost of goods sold), for an entity that isn't a specified service trade. */
export const PRODUCTS = [
  ["332700", "Manufacturing", "Machined metal parts"],
  ["337000", "Manufacturing", "Custom furniture"],
  ["311800", "Manufacturing", "Baked goods"],
  ["423700", "Wholesale trade", "Plumbing and heating supplies"],
  ["424400", "Wholesale trade", "Grocery products"],
  ["444100", "Retail trade", "Building materials"],
  ["441300", "Retail trade", "Auto parts"],
] as const;

/** Form 1125-A, cost of goods sold (page 1 line 2). */
export interface Form1125A {
  /** Lines 1 to 8: beginning inventory, purchases, cost of labor, § 263A costs, other costs, total, ending inventory, cost of goods sold. */
  line1: number; line2: number; line3: number; line4: number; line5: number; line6: number; line7: number; line8: number;
  /** Line 9a: (i) cost, or (ii) lower of cost or market. */
  method: "cost" | "lcm";
}

/** The draws behind cost of goods sold, from their own stream (so an entity without it is unchanged). */
export function drawCogs(t: FakeTaxpayer, k1Index: number) {
  const g = new Faker({ locale: [en] });
  g.seed(t.seed * 7919 + 229 + 13 * k1Index);
  const fl = (min: number, max: number) => g.number.float({ min, max, fractionDigits: 3 });
  return {
    go: g.datatype.boolean({ probability: 0.35 }), product: g.number.int({ min: 0, max: 99 }),
    /** Cost of goods sold as a share of net sales (line 1c). */
    share: fl(0.35, 0.7),
    /** A manufacturer's production labor, as a share of its non-officer salaries. */
    labor: fl(0.25, 0.6),
    /** Ending inventory as a share of cost of goods sold, and beginning inventory as a share of ending. */
    turnover: fl(0.08, 0.25), begin: fl(0.85, 1.15),
    lcm: g.datatype.boolean({ probability: 0.3 }),
  };
}
export type CogsDraw = ReturnType<typeof drawCogs>;

/** A product business's activity (header) and whether it manufactures (so has production labor). */
export const productOf = (d: CogsDraw) => {
  const a = PRODUCTS[d.product % PRODUCTS.length];
  return { activity: a, manufacturing: a[1] === "Manufacturing" };
};

/**
 * Form 1125-A for a product business. `costs` is page 1's other deductions plus ordinary income (what the
 * gross profit must cover); `labor` is the production payroll moved off page 1 into line 3. Cost of goods
 * sold is the drawn share of net sales, and at least twice the labor; purchases are what's left after
 * labor and the change in inventory. No § 263A costs: every entity with cost of goods sold is a small
 * business taxpayer (gross receipts of $31 million or less), which the rules don't reach.
 */
export function buildForm1125A(d: CogsDraw, costs: number, labor: number): Form1125A {
  const line8 = round2(Math.max((costs * d.share) / (1 - d.share), 2 * labor));
  const line7 = round2(line8 * d.turnover);
  const line1 = round2(line7 * d.begin);
  const line2 = round2(line8 + line7 - line1 - labor);
  const line6 = round2(line1 + line2 + labor);
  return { line1, line2, line3: labor, line4: 0, line5: 0, line6, line7, line8: round2(line6 - line7), method: d.lcm ? "lcm" : "cost" };
}

/** A Schedule D line 1a or 8a: Form 1099-B sales with basis reported to the IRS and no adjustments. */
export interface CapitalLine { proceeds: number; cost: number; gain: number }
/**
 * Schedule D (Form 1120-S or 1065), behind Schedule K's short-term (1120-S line 7, 1065 line 8) and
 * long-term (1120-S line 8a, 1065 line 9a) gains. The entity's sales are securities through a broker that
 * reported their basis, with no adjustments, so each part is one line: 1a (short-term) and 8a (long-term),
 * with no Form 8949. Lines 7 and 15 are those gains, so Schedule K is unchanged.
 */
export interface ScheduleD { line1a?: CapitalLine; line7: number; line8a?: CapitalLine; line15: number }

/**
 * The proceeds behind each gain, from their own stream so nothing else changes: a gain is 6% to 45% of the
 * proceeds and a loss 4% to 30%. Undefined when the entity has neither gain.
 */
export function buildScheduleD(t: FakeTaxpayer, k1Index: number, short: number, long: number): ScheduleD | undefined {
  if (!short && !long) return undefined;
  const g = new Faker({ locale: [en] });
  g.seed(t.seed * 7919 + 241 + 13 * k1Index);
  const ratios = [0, 1].map(() => ({ gain: g.number.float({ min: 0.06, max: 0.45, fractionDigits: 4 }), loss: g.number.float({ min: 0.04, max: 0.3, fractionDigits: 4 }) }));
  const line = (gain: number, r: { gain: number; loss: number }): CapitalLine | undefined => {
    if (!gain) return undefined;
    const proceeds = round2(Math.abs(gain) / (gain > 0 ? r.gain : r.loss));
    return { proceeds, cost: round2(proceeds - gain), gain };
  };
  const line1a = line(short, ratios[0]), line8a = line(long, ratios[1]);
  return { ...(line1a ? { line1a } : {}), line7: short, ...(line8a ? { line8a } : {}), line15: long };
}
