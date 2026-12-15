/**
 * Schedule K-1 draws (2025 and later).
 *
 * Each household's K-1s come from their own Faker seeded from the household seed, so adding them
 * changes nothing else in the household, and the same seed always gives the same K-1s.
 *
 * Who gets them (unless K1S=0, see `k1DrawsEnabled`):
 *   - `addK1s`: about 10% of households with wages over $150,000 get 1–3 (the random profile).
 *   - `drawK1s(t, n)`: exactly n, for the K-1 investor profile and for tests.
 *
 * Mix: about 60% partnerships, 30% S corporations, 10% estates and trusts. Losses stay inside basis
 * (S corporation stock basis is drawn well above any loss and distribution), and foreign taxes stay
 * within the $300 / $600 election, so no carryovers or Form 1116 are needed.
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer, ScheduleK1 } from "./taxpayer";
import { fakeEin } from "./tin";
import { cityStateZip } from "./zip";
import { taxesWages } from "./state-tax";
import { ssWageBase } from "./tax-year";
import { form7203 } from "../tax/k1";
import { addPtpSales } from "./ptp-sale";

/** First tax year with K-1s (forward years only). */
export const K1_FIRST_YEAR = 2025;

/** K-1 draws are on by default (the K-1 forms, Schedule E page 2 and Form 7203 are mapped for 2025); K1S=0 switches them off. */
export const k1DrawsEnabled = () => process.env.K1S !== "0";

const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (f: Faker, min: number, max: number) => round2(f.number.float({ min, max, fractionDigits: 2 }));

const ENTITY_SUFFIX = {
  partnership: ["Partners LP", "Capital Partners LP", "Investors LLC", "Holdings LLC", "Ventures LP"],
  rental: ["Real Estate Fund LP", "Properties LLC", "Realty Partners LP", "Apartments LLC"],
  sCorp: ["Inc.", "Corp.", "Services Inc.", "Group Inc."],
  trust: ["Family Trust", "Estate", "Irrevocable Trust"],
};
/** A company name without its own legal suffix ("Paucek LLC" → "Paucek"), so ours isn't doubled. */
const baseName = (n: string) => n.replace(/,.*$/, "").replace(/\s+(LLC|Inc\.?|Group|and Sons)$/i, "").replace(/\s+-\s+/g, "-");

function oneK1(f: Faker, t: FakeTaxpayer): ScheduleK1 {
  const roll = f.number.float({ min: 0, max: 1, fractionDigits: 4 });
  const type: ScheduleK1["type"] = roll < 0.6 ? "partnership" : roll < 0.9 ? "sCorp" : "trust";
  const owner = t.filingStatus === "MFJ" && f.datatype.boolean({ probability: 0.35 }) ? "spouse" : "primary";
  const surname = f.person.lastName();
  const company = baseName(f.company.name());
  const ein = fakeEin(f);
  const entityAddress = `${f.location.streetAddress()}, ${cityStateZip(f)}`;

  // Draws in a fixed order (every draw happens whatever the type, so later K-1s don't shift).
  const generalPartner = f.datatype.boolean({ probability: 0.25 });
  const activeOwner = f.datatype.boolean({ probability: 0.5 });
  const isRental = f.datatype.boolean({ probability: type === "trust" ? 0.15 : 0.35 });
  const lossGo = f.datatype.boolean({ probability: 0.25 });
  const scale = money(f, 5000, 80000);
  const lossAmt = money(f, 2000, 25000);
  const gpGo = f.datatype.boolean({ probability: 0.5 });
  const gp = money(f, 12000, 90000);
  const interestGo = f.datatype.boolean({ probability: 0.6 });
  const interest = money(f, 20, 2000);
  const divGo = f.datatype.boolean({ probability: 0.4 });
  const div = money(f, 50, 3000);
  const qualShare = f.number.float({ min: 0.7, max: 1, fractionDigits: 3 });
  const ltGo = f.datatype.boolean({ probability: 0.3 });
  const lt = money(f, 500, 20000);
  const stGo = f.datatype.boolean({ probability: 0.1 });
  const st = money(f, -3000, 6000);
  const charityGo = f.datatype.boolean({ probability: 0.3 });
  const charity = money(f, 100, 3000);
  const invIntGo = f.datatype.boolean({ probability: 0.1 });
  const invInt = money(f, 200, 4000);
  const distGo = f.datatype.boolean({ probability: 0.7 });
  const distShare = f.number.float({ min: 0.3, max: 1, fractionDigits: 3 });
  const foreignGo = f.datatype.boolean({ probability: 0.15 });
  const foreign = money(f, 10, 140);
  const w2Wages = money(f, 20000, 400000);
  const ubia = money(f, 0, 500000);
  const sstb = f.datatype.boolean({ probability: 0.15 });
  const ownership = round2(f.number.float({ min: 0.5, max: type === "sCorp" ? 50 : 15, fractionDigits: 3 }));
  const capBegin = money(f, 10000, 300000);
  const contribGo = f.datatype.boolean({ probability: 0.2 });
  const contrib = money(f, 5000, 50000);
  const liab = [money(f, 0, 50000), money(f, 0, 200000), money(f, 0, 30000)];
  const basisBegin = money(f, 60000, 400000);
  const acquired = f.helpers.arrayElement(["original", "original", "purchased", "inherited", "gift"] as const);

  const name = type === "trust" ? `${surname} ${f.helpers.arrayElement(ENTITY_SUFFIX.trust)}`
    : `${company} ${f.helpers.arrayElement(isRental && type === "partnership" ? ENTITY_SUFFIX.rental : ENTITY_SUFFIX[type])}`;
  const partner = type === "partnership";
  const isGp = partner && generalPartner;
  // Material participation: S corporation owner-operators and general partners about half the
  // time; limited partners and trust beneficiaries never.
  const materialParticipation = (type === "sCorp" || isGp) && activeOwner;
  const result = lossGo ? -lossAmt : scale;
  const ordinaryIncome = isRental ? 0 : result;
  const rentalRealEstate = isRental ? result : 0;
  const guaranteedPayments = isGp && materialParticipation && gpGo ? gp : 0;
  const ordinaryDividends = divGo ? div : 0;
  const k: ScheduleK1 = {
    type, owner, entityName: name, ein, entityAddress,
    ownershipPct: type === "trust" ? 0 : ownership,
    generalPartner: partner ? isGp : undefined,
    materialParticipation,
    activeParticipation: isRental && (type === "sCorp" || isGp) ? activeOwner : undefined,
    ordinaryIncome, rentalRealEstate, guaranteedPayments,
    interest: interestGo ? interest : 0,
    ordinaryDividends, qualifiedDividends: round2(ordinaryDividends * qualShare),
    shortTermGain: stGo ? st : 0, longTermGain: ltGo ? lt : 0,
    charitableCash: type !== "trust" && charityGo ? charity : 0,
    investmentInterest: type !== "trust" && invIntGo ? invInt : 0,
    // 1065 box 14 code A: a general partner's ordinary income plus guaranteed payments; a limited
    // partner's guaranteed payments for services only (§ 1402(a)(13)).
    selfEmploymentEarnings: partner ? round2((isGp ? ordinaryIncome : 0) + guaranteedPayments) : 0,
    distributions: 0,
    // The 1120-S K-1 has no foreign-tax box since 2021 (Schedule K-3 only), so S corporations get none.
    foreignTaxPaid: foreignGo && type !== "sCorp" ? foreign : 0,
  };
  const positive = Math.max(0, ordinaryIncome) + Math.max(0, rentalRealEstate) + k.interest + k.ordinaryDividends + Math.max(0, k.longTermGain);
  k.distributions = distGo && type !== "trust" ? round2(positive * distShare) : 0;
  if (!isRental && type !== "trust") {
    k.qbi = { qbi: ordinaryIncome, w2Wages: round2(w2Wages * Math.max(0.05, ownership / 100) * 4), ubia: round2(ubia * Math.max(0.05, ownership / 100) * 4), sstb };
  } else if (!isRental && type === "trust" && ordinaryIncome) {
    k.qbi = { qbi: ordinaryIncome, w2Wages: 0, ubia: 0, sstb: false };
  }
  if (partner) {
    // Item L: the year's increase is the K-1's income items less its deductions (tax basis).
    const currentYear = round2(ordinaryIncome + rentalRealEstate + k.interest + k.ordinaryDividends + k.shortTermGain + k.longTermGain
      - k.charitableCash - k.investmentInterest - k.foreignTaxPaid);
    const contributed = contribGo ? contrib : 0;
    const withdrawals = k.distributions;
    const begin = Math.max(capBegin, round2(withdrawals - currentYear - contributed + 1000));
    k.capitalAccount = { beginning: begin, contributed, currentYear, withdrawals, ending: round2(begin + contributed + currentYear - withdrawals) };
    k.liabilities = { nonrecourse: liab[0], qualifiedNonrecourse: liab[1], recourse: isGp ? liab[2] : 0 };
  }
  if (type === "sCorp") {
    const needed = round2(k.distributions + Math.max(0, -ordinaryIncome) + Math.max(0, -rentalRealEstate) + k.charitableCash + k.investmentInterest + k.foreignTaxPaid);
    k.stockBasis = { beginning: Math.max(basisBegin, round2(needed * 1.5)), contributions: contribGo ? contrib : 0, acquired };
  }
  return k;
}

/**
 * A rental building (and its land) sold by a rental partnership or S corporation during the year, from the
 * K-1's own stream (drawn in full either way), in the entity's figures: the household's K-1 carries its share
 * (box 10 / 9, box 9c / 8c), and the entity return (src/entity) draws the same sale to build Form 4797 and the
 * sold property's part year on Form 8825.
 *
 * Bought 3 to 20 years before and depreciated straight line with the mid-month convention (27.5 years
 * residential, 39 commercial), so there is no additional depreciation (§ 1250(b)) and nothing recaptured as
 * ordinary income; sold for 5% to 45% more than it cost, so the building's gain covers its depreciation and
 * all of that depreciation is unrecaptured § 1250 gain (taxed at up to 25%). The rest of the gain, and the
 * land's, is plain § 1231 gain.
 */
export function drawBuildingSale(t: FakeTaxpayer, k1Index: number, gainOnly = false) {
  const g = new Faker({ locale: [en] });
  g.seed(t.seed * 7919 + 307 + 13 * k1Index);
  const go = g.datatype.boolean({ probability: 0.12 });
  const building = money(g, 250000, 1500000);
  const landShare = g.number.float({ min: 0.15, max: 0.3, fractionDigits: 3 });
  const type = g.helpers.arrayElement([1, 2, 2, 4] as const);
  const yearsAgo = g.number.int({ min: 3, max: 20 });
  const acquiredMonth = g.number.int({ min: 1, max: 12 });
  const acquiredDay = g.number.int({ min: 1, max: 28 });
  const soldMonth = g.number.int({ min: 2, max: 11 });
  const soldDay = g.number.int({ min: 1, max: 28 });
  const appreciation = g.number.float({ min: 1.05, max: 1.45, fractionDigits: 3 });
  const which = g.number.float({ min: 0, max: 0.9999, fractionDigits: 4 });
  // Drawn after the rest, so a sale at a gain keeps the figures it had before losses were added.
  const lossDraw = g.number.float({ min: 0, max: 0.9999, fractionDigits: 4 });
  const lossFactor = g.number.float({ min: 0.7, max: 0.95, fractionDigits: 3 });
  if (!go) return undefined;
  // A building bought within the last ten years may sell for less than its adjusted basis (building and land
  // each at the same fraction of it): a net § 1231 loss, with no unrecaptured § 1250 gain.
  const loss = !gainOnly && yearsAgo <= 10 && lossDraw < 0.4;
  const life = type === 4 ? 39 : 27.5;
  const land = round2((building * landShare) / (1 - landShare));
  const date = (y: number, m: number, d: number) => `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}/${y}`;
  // Mid-month: half of the month bought, every month between, and half of the month sold.
  const months = 12 * yearsAgo - acquiredMonth + soldMonth;
  const depreciation = round2((building * months) / (12 * life));
  const currentDepreciation = round2((building * (soldMonth - 0.5)) / (12 * life));
  const buildingPrice = round2(loss ? (building - depreciation) * lossFactor : building * appreciation);
  const landPrice = round2(land * (loss ? lossFactor : appreciation));
  const buildingGain = round2(buildingPrice - (building - depreciation)), landGain = round2(landPrice - land);
  return {
    type, life, building, land, which, soldMonth, loss,
    acquired: date(t.taxYear - yearsAgo, acquiredMonth, acquiredDay), sold: date(t.taxYear, soldMonth, soldDay),
    buildingPrice, landPrice, depreciation, currentDepreciation, buildingGain, landGain,
    gain: round2(buildingGain + landGain), unrecaptured: loss ? 0 : depreciation,
  };
}
export type BuildingSaleDraw = NonNullable<ReturnType<typeof drawBuildingSale>>;

/** Exactly `n` K-1s for this household, from its own seeded stream. */
export function drawK1s(t: FakeTaxpayer, n: number): ScheduleK1[] {
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 29);
  const k1s = Array.from({ length: n }, () => oneK1(f, t));
  // A rental partnership or S corporation may have sold a building: the household's share of the gain or loss
  // (boxes 10 and 9c, or 9 and 8c), also in item L's current-year increase. A loss the household's capital
  // account or stock basis couldn't absorb is drawn again as a gain (the entity return reads the same choice
  // from the K-1's sign), so no loss is limited by basis.
  k1s.forEach((k, i) => {
    let s = k.type !== "trust" && k.rentalRealEstate !== 0 ? drawBuildingSale(t, i) : undefined;
    if (!s) return;
    const p = k.ownershipPct / 100;
    if (s.loss) {
      const share = round2(s.gain * p);
      const absorbs = k.type === "sCorp" ? !form7203({ ...k, section1231Gain: share }, i, round2).lossLimited
        : (k.capitalAccount?.ending ?? 0) + share >= 0;
      if (!absorbs) s = drawBuildingSale(t, i, true)!;
    }
    k.section1231Gain = round2(s.gain * p);
    if (s.unrecaptured) k.unrecaptured1250Gain = round2(s.unrecaptured * p);
    const ca = k.capitalAccount;
    if (ca) { ca.currentYear = round2(ca.currentYear + k.section1231Gain); ca.ending = round2(ca.ending + k.section1231Gain); }
  });
  // Keep foreign taxes within the § 904(j) election ($300, $600 joint).
  const limit = t.filingStatus === "MFJ" ? 600 : 300;
  const foreign = k1s.reduce((a, k) => a + k.foreignTaxPaid, 0);
  if (foreign > limit) k1s.forEach((k) => {
    const scaled = round2(k.foreignTaxPaid * (limit / foreign));
    // Item L's current-year increase is net of foreign taxes, so it moves by what was taken off.
    const ca = k.capitalAccount;
    if (ca) { const d = round2(k.foreignTaxPaid - scaled); ca.currentYear = round2(ca.currentYear + d); ca.ending = round2(ca.ending + d); }
    k.foreignTaxPaid = scaled;
  });
  // § 199A dividends: about 25% of the K-1s with nonqualified dividends hold REIT shares, 30–100% of their
  // nonqualified dividends (own stream, drawn for every K-1).
  const g = new Faker({ locale: [en] });
  g.seed(t.seed * 7919 + 613);
  for (const k of k1s) {
    const go = g.datatype.boolean({ probability: 0.25 });
    const share = g.number.float({ min: 0.3, max: 1, fractionDigits: 3 });
    const nonqualified = round2(k.ordinaryDividends - k.qualifiedDividends);
    if (go && nonqualified > 0) k.section199aDividends = round2(nonqualified * share);
  }
  return k1s;
}

const PTP_SUFFIX = ["Midstream Partners LP", "Energy Partners LP", "Pipeline Partners LP", "Resources LP", "Energy Transfer LP"];

/**
 * Publicly traded partnership units (energy MLPs): about 15% of households with K-1s also get one or two PTP K-1s
 * (own stream). A limited partner with no participation: box 1 income (about 70%) or a loss, some interest,
 * distributions well above the income, a tiny percentage, and for about 35% a loss suspended in earlier years
 * (§ 469(k)). No entity return is built for them.
 */
export function addPtps(t: FakeTaxpayer): void {
  if (!t.k1s?.length) return;
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 617);
  if (!f.datatype.boolean({ probability: 0.15 })) return;
  const n = f.number.int({ min: 1, max: 2 });
  for (let i = 0; i < n; i++) {
    const owner = t.filingStatus === "MFJ" && f.datatype.boolean({ probability: 0.35 }) ? "spouse" : "primary";
    const name = `${baseName(f.company.name())} ${f.helpers.arrayElement(PTP_SUFFIX)}`;
    const ein = fakeEin(f);
    const entityAddress = `${f.location.streetAddress()}, ${cityStateZip(f)}`;
    // At least 0.005%, so a partial sale's ending item J (three decimals) is still below the beginning.
    const ownershipPct = Math.round(f.number.float({ min: 0.005, max: 0.05, fractionDigits: 4 }) * 1000) / 1000;
    const ordinaryIncome = f.datatype.boolean({ probability: 0.7 }) ? money(f, 300, 9000) : -money(f, 200, 5000);
    const interest = f.datatype.boolean({ probability: 0.5 }) ? money(f, 5, 150) : 0;
    const distributions = money(f, 800, 12000);
    const prior = f.datatype.boolean({ probability: 0.35 }) ? money(f, 300, 6000) : 0;
    const capBegin = money(f, 5000, 60000);
    const nonrecourse = money(f, 500, 8000);
    const currentYear = round2(ordinaryIncome + interest);
    const beginning = Math.max(capBegin, round2(distributions - currentYear + 1000));
    t.k1s.push({
      type: "partnership", owner, entityName: name, ein, entityAddress, ownershipPct, generalPartner: false, materialParticipation: false,
      ordinaryIncome, rentalRealEstate: 0, guaranteedPayments: 0, interest, ordinaryDividends: 0, qualifiedDividends: 0,
      shortTermGain: 0, longTermGain: 0, charitableCash: 0, investmentInterest: 0, selfEmploymentEarnings: 0, distributions, foreignTaxPaid: 0,
      ptp: true, ...(prior ? { priorYearPtpLoss: prior } : {}),
      capitalAccount: { beginning, contributed: 0, currentYear, withdrawals: distributions, ending: round2(beginning + currentYear - distributions) },
      liabilities: { nonrecourse, qualifiedNonrecourse: 0, recourse: 0 },
    });
  }
}

/**
 * An S corporation owner who works in the business is paid wages by it (reasonable compensation),
 * so each S corporation K-1 with material participation comes with a W-2 from that corporation
 * (same name, EIN and address), for the K-1's owner. Own seeded stream.
 */
export function addOwnerW2s(t: FakeTaxpayer): void {
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 43);
  for (const k of t.k1s ?? []) {
    const wages = money(f, 40000, 150000);
    const fedRate = f.number.float({ min: 0.12, max: 0.22, fractionDigits: 3 });
    const stateRate = f.number.float({ min: 0.02, max: 0.06, fractionDigits: 3 });
    if (k.type !== "sCorp" || !k.materialParticipation) continue;
    const [street, city = "", stZip = ""] = k.entityAddress.split(", ");
    const [state = t.state, zip = ""] = stZip.split(" ");
    const ssWages = Math.min(wages, ssWageBase(t.taxYear));
    // The owner works from home, and wages are generally taxed where the work is done, so the corporation
    // withholds for the owner's home state, not its own; none in a state with no wage tax. The rate is drawn either way.
    const taxed = taxesWages(t.state);
    t.w2Records.push({
      employerName: k.entityName, employerEin: k.ein, employerStreet: street, employerCity: city, employerState: state, employerZip: zip,
      wages, federalWithheld: round2(wages * fedRate),
      socialSecurityWages: ssWages, ssWithheld: round2(ssWages * 0.062),
      medicareWages: wages, medicareWithheld: round2(wages * 0.0145),
      stateWages: taxed ? wages : 0, stateWithheld: taxed ? round2(wages * stateRate) : 0, stateCode: taxed ? t.state : "",
      employee: k.owner === "spouse" ? "spouse" : undefined,
    });
  }
  t.totalWages = round2(t.w2Records.reduce((a, w) => a + w.wages, 0));   // as the profiles figure it
}

/**
 * Nonrecaptured net § 1231 losses from the five prior years (Form 4797 line 8): about 30% of households whose K-1s
 * give a net § 1231 gain had net § 1231 losses in one to three of those years, 20% to 150% of this year's gain in
 * all (so some of the gain, or all of it, is ordinary). Its own seeded stream, drawn after the K-1s; the years
 * are drawn after the total, so the total is what it was before they were.
 */
export function addSection1231Lookback(t: FakeTaxpayer): void {
  const net = round2((t.k1s ?? []).reduce((a, k) => a + (k.section1231Gain ?? 0), 0));
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 409);
  const go = f.datatype.boolean({ probability: 0.3 });
  const share = f.number.float({ min: 0.2, max: 1.5, fractionDigits: 3 });
  const back = f.helpers.arrayElements([1, 2, 3, 4, 5], { min: 1, max: 3 }).sort((a, b) => b - a);
  const weights = back.map(() => f.number.float({ min: 0.2, max: 1, fractionDigits: 3 }));
  // Drawn again whenever the K-1s are (a profile may replace the base household's).
  delete t.nonrecaptured1231Losses;
  if (!go || net <= 0) return;
  const total = round2(net * share), w = weights.reduce((a, b) => a + b, 0);
  let left = total;
  t.nonrecaptured1231Losses = back.map((y, i) => {
    const loss = i === back.length - 1 ? left : round2(total * weights[i] / w);
    left = round2(left - loss);
    return { year: t.taxYear - y, loss };
  });
}

/**
 * A real estate professional (§ 469(c)(7)(B)): more than half of their working time, and more than 750 hours, in real
 * property businesses they materially participate in. One spouse must qualify alone, and an employee's hours count
 * only in a business they own 5% of, so the candidates are a person with a rental K-1 they materially participate in:
 *   - with outside wages (W-2s other than from their own rental entities) under $40,000, a part-time job at most:
 *     about 60% are real estate professionals;
 *   - a spouse on a joint return with a full-time outside job (none of it from the household's own entities):
 *     about 20% left it to run the rentals, so those W-2s are dropped.
 * Their occupation becomes a real estate investor's. Drawn after the K-1s and the owners' W-2s, from its own seeded
 * stream.
 */
export function addRealEstateProfessional(t: FakeTaxpayer): void {
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 439);
  const go = f.datatype.boolean({ probability: 0.6 });
  const quit = f.datatype.boolean({ probability: 0.2 });
  // Drawn again whenever the K-1s are (a profile may replace the base household's).
  if (t.realEstateProfessional && t.realEstateProfessionalDrawn) {
    delete t.realEstateProfessional;
    delete t.realEstateProfessionalDrawn;
  }
  const k1s = t.k1s ?? [];
  const rentalEins = new Set(k1s.filter((k) => k.rentalRealEstate).map((k) => k.ein));
  const people = (["primary", "spouse"] as const).filter((p) => (p === "primary" || t.filingStatus === "MFJ")
    && k1s.some((k) => (k.owner ?? "primary") === p && k.rentalRealEstate && k.materialParticipation));
  const outside = (p: "primary" | "spouse") => (t.w2Records ?? []).filter((w) => (w.employee ?? "primary") === p && !rentalEins.has(w.employerEin));
  const wagesOf = (p: "primary" | "spouse") => outside(p).reduce((a, w) => a + w.wages, 0);
  let who = go ? people.find((p) => wagesOf(p) < 40_000) : undefined;
  if (!who && quit && people.includes("spouse") && !outside("spouse").some((w) => k1s.some((k) => k.ein === w.employerEin))) {
    who = "spouse";
    const drop = new Set(outside("spouse"));
    t.w2Records = (t.w2Records ?? []).filter((w) => !drop.has(w));
  }
  if (!who) return;
  t.realEstateProfessional = true;
  t.realEstateProfessionalDrawn = true;
  if (who === "spouse") t.spouseOccupation = "Real estate investor";
  else t.occupation = "Real estate investor";
}

/** The random profile: about 10% of households with wages over $150,000 get 1–3 K-1s. */
export function addK1s(t: FakeTaxpayer): void {
  if (!k1DrawsEnabled() || t.taxYear < K1_FIRST_YEAR) return;
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 31);
  const go = f.datatype.boolean({ probability: 0.1 });
  const n = f.number.int({ min: 1, max: 3 });
  const wages = (t.w2Records ?? []).reduce((a, w) => a + w.wages, 0);
  if (!go || wages <= 150000) return;
  t.k1s = drawK1s(t, n);
  addPtps(t);
  addPtpSales(t);   // after the brokerage sales, which the base profile drew already
  addSection1231Lookback(t);
  addOwnerW2s(t);
  addRealEstateProfessional(t);
}
