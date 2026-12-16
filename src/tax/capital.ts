/**
 * Capital gains: Form 8949 rows and Schedule D (2023–2025 layout).
 *
 * - Term comes from the dates: long-term only when sold after the first
 *   anniversary of the acquisition date (§ 1222; the holding period starts the
 *   day after acquisition). `sale.term` decides only for "VARIOUS" / missing dates.
 * - Adjustments (column g): a disallowed wash-sale loss is added back (code W);
 *   accrued market discount is ordinary income up to the gain (code D, § 1276),
 *   reported as interest instead.
 * - Exception 1: a box A / D sale with no adjustments goes straight to Schedule D
 *   line 1a / 8a instead of Form 8949.
 * - Net capital gain (§ 1(h)(11)/(3)) for the QDCG worksheet and Form 8995: the
 *   smaller of Schedule D lines 15 and 16 when both are gains, otherwise zero.
 * - Net § 1231 gain or loss from Schedules K-1 (1065 box 10, 1120-S box 9): Form 4797 Part I line 2, one row
 *   a K-1 (a passive loss at the amount Form 8582 allows, src/tax/compute.ts), and line 7. A net gain is a
 *   long-term capital gain on Schedule D line 11, less the nonrecaptured net § 1231 losses of the five prior
 *   years (line 8, `nonrecaptured1231Losses`): that part is ordinary (line 12, then lines 17 and 18b to
 *   Schedule 1 line 4), and line 9 goes to Schedule D. A net loss is ordinary: line 11, then Part II line 17
 *   and line 18b, to Schedule 1 line 4.
 * - Unrecaptured § 1250 gain (1065 box 9c, 1120-S box 8c): the Unrecaptured Section 1250 Gain Worksheet
 *   (Schedule D instructions) when Schedule D line 17 is "Yes", to Schedule D line 19, which sends the tax to
 *   the Schedule D Tax Worksheet instead of the QDCG worksheet. A PTP's sales schedule's unrecaptured § 1250 gain
 *   on units sold (part of their capital gain, Reg. 1.1(h)-1(b)(3)) is the worksheet's line 10.
 */
import { CapitalAssetSale, FakeTaxpayer } from "../faker/taxpayer";
import { CAPITAL_LOSS_LIMIT } from "../config/tax-year";
import { Rounder, sumWith } from "./rounding";

export type Form8949Box = "A" | "B" | "C" | "D" | "E" | "F";

export interface Form8949Row {
  sale: CapitalAssetSale;
  term: "short" | "long";
  box: Form8949Box;
  proceeds: number;          // (d)
  basis: number;             // (e)
  codes: string;             // (f), alphabetical
  adjustment: number;        // (g)
  gain: number;              // (h)
  /** Recognized accrued market discount (reported as interest). */
  marketDiscount: number;
  /** Exception 1: reported directly on Schedule D line 1a / 8a. */
  directToScheduleD: boolean;
}

export interface LineTotals { proceeds: number; basis: number; adjustment: number; gain: number }

export interface ScheduleDLines {
  line1a: LineTotals; line1b: LineTotals; line2: LineTotals; line3: LineTotals;
  line5: number;             // net short-term gain (loss) from Schedules K-1
  line6: number;             // short-term carryover (≤ 0)
  line7: number;             // net short-term
  line8a: LineTotals; line8b: LineTotals; line9: LineTotals; line10: LineTotals;
  line11: number;            // gain from Form 4797 Part I (K-1 § 1231 gain)
  line12: number;            // net long-term gain (loss) from Schedules K-1
  line13: number;            // capital gain distributions
  line14: number;            // long-term carryover (≤ 0)
  line15: number;            // net long-term
  line16: number;
  line21: number;            // allowed loss (≤ 0) when line 16 is a loss
  /** Line 19: unrecaptured § 1250 gain (the worksheet's line 18), when line 17 is "Yes". */
  line19: number;
  unrecaptured1250?: Unrecaptured1250Worksheet;
  /** Line 20 "Yes" path: both line 15 and 16 are gains. */
  bothGains: boolean;
  toForm1040: number;        // line 16 gain, or line 21 loss → Form 1040 line 7
}

/**
 * Form 4797, as an individual files it: K-1 § 1231 gains and losses on line 2, and line 7 to Schedule D line 11
 * (a gain) or to line 11, then lines 17 and 18b and Schedule 1 line 4 (a loss, as a negative amount).
 */
export interface Form4797Individual {
  rows: Array<{ k1: number; description: string; gain: number }>;
  line7: number;
  /** Part II line 10: § 751 ordinary gain on PTP units sold (the 1099-B sale's `ptp`). Lines 17 and 18b include it. */
  line10?: Array<{ description: string; dateAcquired: string; dateSold: string; gain: number }>;
  /** A net loss: line 11 (positive, printed in parentheses), and lines 17 and 18b (negative). */
  line11?: number; line17?: number; line18b?: number;
  /** A net gain with prior-year § 1231 losses: line 8 (≤ line 7), line 9 (to Schedule D line 11) and line 12 (ordinary). */
  line8?: number; line9?: number; line12?: number;
}

/** Unrecaptured Section 1250 Gain Worksheet (Schedule D instructions, line 19): lines 5–18 (no own sales). */
export interface Unrecaptured1250Worksheet {
  line5: number; line6: number; line7: number; line8: number; line9: number;
  /** Gain on partnership interests sold attributable to unrecaptured § 1250 gain (PTP units). */
  line10: number;
  line13: number;
  line15: number; line16: number; line17: number; line18: number;
}

/** K-1 items behind Schedule D: lines 5 and 12, Form 4797's line 2 rows, and box 9c / 8c. */
export interface K1Gains {
  shortTerm: number; longTerm: number;
  section1231?: Array<{ k1: number; description: string; gain: number }>;
  unrecaptured1250?: number;
  /** Unrecaptured § 1250 gain on partnership interests sold (PTP units' sales schedules): worksheet line 10. */
  partnershipInterest1250?: number;
  /** Nonrecaptured net § 1231 losses from prior years, by year (Form 4797 line 8; only the five years before count). */
  lookback?: Array<{ year: number; loss: number }>;
}

/**
 * The § 1231(c) lookback by year: each of the five prior years' nonrecaptured net § 1231 loss, the part this year's
 * line 8 recaptures (oldest first) and what is left. Carried to next year: what is left of the four latest years,
 * and this year's net § 1231 loss (Form 4797 line 7); the oldest year's rest expires.
 */
export interface Section1231Lookback {
  rows: Array<{ year: number; loss: number; recaptured: number; left: number }>;
  line8: number;
  expired: number;
  currentLoss: number;
  carryforward: Array<{ year: number; loss: number }>;
  carryforwardTotal: number;
}

export function section1231Lookback(taxYear: number, losses: Array<{ year: number; loss: number }>, line7: number, R: Rounder): Section1231Lookback | undefined {
  const inWindow = losses.filter((x) => x.loss > 0 && x.year >= taxYear - 5 && x.year < taxYear).sort((a, b) => a.year - b.year);
  const currentLoss = line7 < 0 ? R(-line7) : 0;
  if (!inWindow.length && !currentLoss) return undefined;
  let gain = line7 > 0 ? line7 : 0;
  const rows = inWindow.map((x) => {
    const recaptured = R(Math.min(x.loss, gain));
    gain = R(gain - recaptured);
    return { year: x.year, loss: R(x.loss), recaptured, left: R(x.loss - recaptured) };
  });
  const line8 = R(rows.reduce((a, x) => a + x.recaptured, 0));
  const expired = R(rows.filter((x) => x.year < taxYear - 4).reduce((a, x) => a + x.left, 0));
  const carryforward = [
    ...rows.filter((x) => x.year >= taxYear - 4 && x.left > 0).map((x) => ({ year: x.year, loss: x.left })),
    ...(currentLoss ? [{ year: taxYear, loss: currentLoss }] : []),
  ];
  return { rows, line8, expired, currentLoss, carryforward, carryforwardTotal: R(carryforward.reduce((a, x) => a + x.loss, 0)) };
}

export interface CapitalResult {
  rows: Form8949Row[];
  scheduleD?: ScheduleDLines;   // undefined when Schedule D isn't required
  /** Form 1040 line 7. */
  capitalGain: number;
  /** § 1(h) net capital gain (before qualified dividends). */
  netCapitalGain: number;
  /** Recognized market discount, added to taxable interest. */
  marketDiscountInterest: number;
  federalWithheld: number;
  /** Line 7 box: only capital gain distributions, no Schedule D. */
  distributionsOnly: boolean;
  /** Form 4797, when a K-1 has a § 1231 gain. */
  form4797?: Form4797Individual;
  /** The § 1231 lookback by year and its carryforward, when there are prior-year losses or a net loss this year. */
  section1231Lookback?: Section1231Lookback;
  unsupported: string[];
}

const parse = (d: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d ?? "");
  return m ? { m: Number(m[1]), d: Number(m[2]), y: Number(m[3]) } : null;
};

/** Long-term when sold after the first anniversary of the acquisition date. */
export function holdingTerm(sale: CapitalAssetSale): "short" | "long" {
  const a = parse(sale.dateAcquired), s = parse(sale.dateSold);
  if (!a || !s) return sale.term ?? "short";
  const anniversary = [a.y + 1, a.m, a.d];
  const sold = [s.y, s.m, s.d];
  for (let i = 0; i < 3; i++) if (sold[i] !== anniversary[i]) return sold[i] > anniversary[i] ? "long" : "short";
  return "short"; // sold on the anniversary: held exactly one year
}

const BOX: Record<"short" | "long", Record<CapitalAssetSale["reporting"], Form8949Box>> = {
  short: { basisReported: "A", basisNotReported: "B", noForm1099B: "C" },
  long:  { basisReported: "D", basisNotReported: "E", noForm1099B: "F" },
};

/** Sales on this return: a spouse's count only on a joint return. */
export function includedSales(t: FakeTaxpayer): CapitalAssetSale[] {
  return (t.capitalSales ?? []).filter((s) => s.owner !== "spouse" || t.filingStatus === "MFJ");
}

export function form8949Row(sale: CapitalAssetSale, R: Rounder): Form8949Row {
  const term = holdingTerm(sale);
  const box = BOX[term][sale.reporting];
  const proceeds = R(sale.proceeds);
  const basis = R(sale.costBasis);
  const before = R(proceeds - basis);
  const wash = R(sale.washSaleDisallowed ?? 0);
  const marketDiscount = before > 0 ? Math.min(R(sale.accruedMarketDiscount ?? 0), before) : 0;
  // PTP units: the broker's basis is their cost; the right basis here is the adjusted basis plus the § 751 gain
  // (reported on Form 4797), code B.
  const ptp = sale.ptp ? R(basis - R(sale.ptp.adjustedBasis) - R(sale.ptp.section751Gain)) : 0;
  const adjustment = R(wash - marketDiscount + ptp);
  const codes = [sale.ptp ? "B" : "", marketDiscount ? "D" : "", wash ? "W" : ""].join("");
  const gain = R(before + adjustment);
  const directToScheduleD = (box === "A" || box === "D") && !codes;
  return { sale, term, box, proceeds, basis, codes, adjustment, gain, marketDiscount, directToScheduleD };
}

export function computeCapital(t: FakeTaxpayer, capitalGainDistributions: number, R: Rounder, k1Gains: K1Gains = { shortTerm: 0, longTerm: 0 }): CapitalResult {
  const sum = (xs: number[]) => sumWith(R, xs);
  const sales = includedSales(t);
  const rows = sales.map((s) => form8949Row(s, R));
  const carry = t.capitalLossCarryover;
  const lossLimit = t.filingStatus === "MFS" ? CAPITAL_LOSS_LIMIT.mfs : CAPITAL_LOSS_LIMIT.other;
  const federalWithheld = sum(sales.map((s) => s.federalWithheld ?? 0));
  const marketDiscountInterest = sum(rows.map((r) => r.marketDiscount));
  const unsupported: string[] = [];
  const f4797Rows = (k1Gains.section1231 ?? []).filter((x) => x.gain !== 0);
  const line7of4797 = sum(f4797Rows.map((x) => x.gain));
  // A net gain: line 8 recaptures the prior years' § 1231 losses as ordinary income (line 12, then 17 and 18b).
  const lookback = section1231Lookback(t.taxYear, k1Gains.lookback ?? [], line7of4797, R);
  const line8of4797 = lookback?.line8 ?? 0;
  const line9of4797 = line7of4797 > 0 ? R(line7of4797 - line8of4797) : 0;
  const form4797: Form4797Individual | undefined = !f4797Rows.length ? undefined
    : line7of4797 < 0 ? { rows: f4797Rows, line7: line7of4797, line11: -line7of4797, line17: line7of4797, line18b: line7of4797 }
    : line8of4797 > 0 ? { rows: f4797Rows, line7: line7of4797, line8: line8of4797, line9: line9of4797, line12: line8of4797, line17: line8of4797, line18b: line8of4797 }
    : { rows: f4797Rows, line7: line7of4797 };
  // Part II line 10: the § 751 gain on PTP units sold, with lines 17 and 18b (to Schedule 1 line 4).
  const f4797line10 = sales.filter((s) => s.ptp?.section751Gain).map((s) => ({
    description: `§ 751 ${s.ptp!.name}`, dateAcquired: s.dateAcquired, dateSold: s.dateSold, gain: R(s.ptp!.section751Gain),
  }));
  const line10Total = sum(f4797line10.map((x) => x.gain));
  const form4797b: Form4797Individual | undefined = !f4797line10.length ? form4797
    : { ...(form4797 ?? { rows: [], line7: 0 }), line10: f4797line10, line17: R((form4797?.line17 ?? 0) + line10Total), line18b: R((form4797?.line18b ?? 0) + line10Total) };
  const withForm = { ...(form4797b ? { form4797: form4797b } : {}), ...(lookback ? { section1231Lookback: lookback } : {}) };

  // No sales and no carryover: line 7 is the capital gain distributions alone (no Schedule D). A net § 1231
  // loss is ordinary (Schedule 1 line 4), and so is a gain the prior years' losses recapture: only line 9 needs Schedule D.
  if (!rows.length && !carry?.shortTerm && !carry?.longTerm && !k1Gains.shortTerm && !k1Gains.longTerm && !(line9of4797 > 0)) {
    if (t.capitalGains != null) {
      // Legacy bare net figure: line 7 only, no detail (reported unsupported by computeReturn).
      const net = R(t.capitalGains + capitalGainDistributions);
      const capitalGain = net >= 0 ? net : Math.max(net, -lossLimit);
      return { rows, capitalGain, netCapitalGain: Math.max(0, capitalGain), marketDiscountInterest: 0, federalWithheld: 0, distributionsOnly: false, ...withForm, unsupported };
    }
    const capitalGain = R(capitalGainDistributions);
    return { rows, capitalGain, netCapitalGain: Math.max(0, capitalGain), marketDiscountInterest: 0, federalWithheld: 0, distributionsOnly: capitalGain !== 0, ...withForm, unsupported };
  }

  const totals = (pick: (r: Form8949Row) => boolean): LineTotals => {
    const rs = rows.filter(pick);
    return {
      proceeds: sum(rs.map((r) => r.proceeds)), basis: sum(rs.map((r) => r.basis)),
      adjustment: sum(rs.map((r) => r.adjustment)), gain: sum(rs.map((r) => r.gain)),
    };
  };
  const line1a = totals((r) => r.box === "A" && r.directToScheduleD);
  const line1b = totals((r) => r.box === "A" && !r.directToScheduleD);
  const line2 = totals((r) => r.box === "B");
  const line3 = totals((r) => r.box === "C");
  const line5 = R(k1Gains.shortTerm);
  const line6 = -R(carry?.shortTerm ?? 0);
  const line7 = sum([line1a.gain, line1b.gain, line2.gain, line3.gain, line5, line6]);
  const line8a = totals((r) => r.box === "D" && r.directToScheduleD);
  const line8b = totals((r) => r.box === "D" && !r.directToScheduleD);
  const line9 = totals((r) => r.box === "E");
  const line10 = totals((r) => r.box === "F");
  const line11 = line9of4797;
  const line12 = R(k1Gains.longTerm);
  const line13 = R(capitalGainDistributions);
  const line14 = -R(carry?.longTerm ?? 0);
  const line15 = sum([line8a.gain, line8b.gain, line9.gain, line10.gain, line11, line12, line13, line14]);
  const line16 = R(line7 + line15);
  const line21 = line16 < 0 ? Math.max(line16, -lossLimit) : 0;
  const bothGains = line15 > 0 && line16 > 0;
  const toForm1040 = line16 > 0 ? line16 : line21;
  // Line 17 "Yes": the Unrecaptured Section 1250 Gain Worksheet (lines 1–4, 11 and 12 are for one's own sales,
  // installment sales and REIT and fund distributions, none modelled; line 14 for 28% gain, none). Line 10 is PTP
  // units sold.
  let unrecaptured1250: Unrecaptured1250Worksheet | undefined;
  if (bothGains && ((k1Gains.unrecaptured1250 ?? 0) > 0 || (k1Gains.partnershipInterest1250 ?? 0) > 0)) {
    const l5 = R(k1Gains.unrecaptured1250 ?? 0), l6 = l5;
    const l7 = Math.min(l6, Math.max(0, form4797?.line7 ?? 0)), l8 = line8of4797, l9 = Math.max(0, R(l7 - l8));
    const l10 = R(k1Gains.partnershipInterest1250 ?? 0), l13 = R(l9 + l10);
    const l15 = Math.min(0, line7), l16 = line14;   // (losses, ≤ 0)
    const l17 = Math.max(0, -R(l15 + l16)), l18 = Math.max(0, R(l13 - l17));
    unrecaptured1250 = { line5: l5, line6: l6, line7: l7, line8: l8, line9: l9, line10: l10, line13: l13, line15: l15, line16: l16, line17: l17, line18: l18 };
  }
  const line19 = unrecaptured1250?.line18 ?? 0;
  return {
    rows,
    scheduleD: { line1a, line1b, line2, line3, line5, line6, line7, line8a, line8b, line9, line10, line11, line12, line13, line14, line15, line16, line21, line19, ...(unrecaptured1250 ? { unrecaptured1250 } : {}), bothGains, toForm1040 },
    capitalGain: toForm1040,
    netCapitalGain: bothGains ? Math.min(line15, line16) : 0,
    marketDiscountInterest,
    federalWithheld,
    distributionsOnly: false,
    ...withForm,
    unsupported,
  };
}
