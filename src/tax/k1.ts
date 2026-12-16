/**
 * Schedules K-1 on the individual return (2025 forms and instructions):
 *
 *   - Schedule E Part II (partnerships and S corporations, line 28 columns (a)–(k), lines 29a–32)
 *     and Part III (estates and trusts, line 33 columns (a)–(f), lines 34a–37); line 41 → Schedule 1
 *     line 5.
 *   - Passive activity classes for Form 8582: a business the owner materially participates in is
 *     nonpassive (§ 469(h)); rental real estate is passive (line 1 with active participation, line 2
 *     without; nonpassive for a real estate professional who materially participates, § 469(c)(7)).
 *     A limited partner can't actively participate (§ 469(i)(6)(C)).
 *   - Form 7203 (S corporation stock basis) for each S corporation K-1: required when the
 *     shareholder claims a loss or deduction or receives a non-dividend distribution.
 *   - Portfolio items (interest, dividends, capital gains, investment interest, charity, foreign tax)
 *     are totalled here and added by computeReturn to the lines they belong on.
 *
 * Not modelled: basis- or at-risk-suspended losses carried to later years (draws keep losses inside
 * basis; a limited loss is reported as unsupported), debt basis (Form 7203 Part II), § 179, sales of an interest, and 1041 final-year deductions.
 */
import { FakeTaxpayer, ScheduleK1 } from "../faker/taxpayer";
import { PassiveClass } from "./passive";
import { Rounder, sumWith } from "./rounding";

/** K-1s on this return: a spouse's count only on a joint return. */
/**
 * A rental K-1's trades or businesses in the owner's share (its § 199A statement): each of the entity's, by the
 * owner's percentage, the last taking what makes them add up to the statement's totals. One, or the two an entity
 * aggregated. Empty for a K-1 without a rental § 199A record.
 */
export function k1QbiBusinesses(k: ScheduleK1): Array<{ name: string; qbi: number; w2Wages: number; ubia: number }> {
  const bs = k.qbi?.rental?.businesses ?? [];
  const r2 = (x: number) => Math.round(x * 100) / 100 + 0;
  const share = (key: "qbi" | "w2Wages" | "ubia") => {
    let left = k.qbi![key];
    return bs.map((b, i) => {
      const v = i === bs.length - 1 ? r2(left) : r2(b[key] * k.ownershipPct / 100);
      left = r2(left - v);
      return v;
    });
  };
  const q = share("qbi"), w = share("w2Wages"), u = share("ubia");
  return bs.map((b, i) => ({ name: b.name, qbi: q[i], w2Wages: w[i], ubia: u[i] }));
}

export function includedK1s(t: FakeTaxpayer): ScheduleK1[] {
  return (t.k1s ?? []).filter((k) => k.owner !== "spouse" || t.filingStatus === "MFJ");
}

/** One Form 8582 / Schedule E activity: a K-1's business items or its rental real estate. */
export interface K1Activity {
  k1: number;                     // index into includedK1s
  kind: "business" | "rental";
  net: number;
  cls: PassiveClass;
}

export function k1Activities(t: FakeTaxpayer, k1s: ScheduleK1[]): K1Activity[] {
  const together = t.filingStatus === "MFS" && t.mfsLivedWithSpouse !== false;
  const out: K1Activity[] = [];
  k1s.forEach((k, i) => {
    if (k.ptp) return;   // § 469(k): on its own, not on Form 8582 (ptpReporting)
    if (k.ordinaryIncome) {
      out.push({ k1: i, kind: "business", net: k.ordinaryIncome, cls: k.materialParticipation ? "nonpassive" : "line2" });
    }
    if (k.rentalRealEstate) {
      const limited = k.type === "partnership" && !k.generalPartner;
      const cls: PassiveClass = t.realEstateProfessional && k.materialParticipation ? "nonpassive"
        : together || limited || !k.activeParticipation ? "line2" : "line1";
      out.push({ k1: i, kind: "rental", net: k.rentalRealEstate, cls });
    }
  });
  return out;
}

/**
 * A PTP's passive activity rules (§ 469(k); Form 8582 instructions, "Passive activity loss rules for partners in PTPs"):
 * its income and losses, with its losses suspended from earlier years, are netted apart from every other activity and
 * aren't on Form 8582. Its income is box 1 and, when units were sold (`ptpSale`), the gain on the sale: the § 751
 * ordinary gain (Form 4797 line 10) and the capital gain (Form 8949), both income from the PTP (Reg. 1.469-2T(c)(2)).
 * Its losses are the current box 1 loss and those suspended from earlier years. They're allowed up to the income,
 * all of them when every unit was sold (§ 469(g), (k)(3)); the rest is carried forward for that PTP. An overall gain
 * is nonpassive income (column (k)).
 *
 * On Schedule E the box 1 income the losses use up is passive income (h), the rest nonpassive (k); a current loss
 * allowed is (g) on the PTP's row, a prior-year loss allowed (g) on its own "PYA" row. When only part of the losses is
 * allowed, it's shared between the two by their amounts. The sale's gains are on Forms 4797 and 8949, not Schedule E.
 * Selling every unit may end in an overall loss, counting a capital loss on the units: every loss is still allowed
 * (§ 469(g)(1)(A); Form 8582 instructions, partners in PTPs), the Schedule E losses in column (g) as above (the PYA row
 * is where the Schedule E instructions put prior-year losses freed by an entire disposition), the capital loss on
 * Form 8949.
 *
 * § 199A PTP income (Form 8995 line 6) is box 1 income, plus the § 751 gain (§ 199A(e)(4)(B)), less the losses allowed
 * (qualified PTP losses when allowed: Reg. 1.199A-3(c)(3)(ii)); the capital gain isn't.
 */
export function ptpReporting(k: ScheduleK1, R: Rounder) {
  const income = R(k.ordinaryIncome), prior = R(k.priorYearPtpLoss ?? 0), s = k.ptpSale;
  const section751Gain = R(s?.section751Gain ?? 0);
  const capitalGain = s ? R(s.proceeds - s.adjustedBasis - s.section751Gain) : 0;
  const currentLoss = Math.max(0, -income), losses = R(prior + currentLoss);
  const gains = R(Math.max(0, income) + section751Gain + Math.max(0, capitalGain));
  const allowed = s?.entire ? losses : Math.min(losses, gains);
  const currentLossAllowed = losses ? R(allowed * currentLoss / losses) : 0;
  // Box 1 income is passive (h) as far as the losses use it up, a capital loss on units all sold included; only an
  // overall gain is nonpassive (k).
  const passiveIncome = Math.min(Math.max(0, income), R(allowed + (s?.entire ? Math.max(0, -capitalGain) : 0)));
  const scheduleE = R(Math.max(0, income) - allowed) + 0;
  return {
    /** Schedule E: the PTP's row ((h), (k), and (g) for a current loss allowed) and the PYA row ((g)). */
    passiveIncome, nonpassiveIncome: R(Math.max(0, income) - passiveIncome), currentLossAllowed,
    priorLossAllowed: R(allowed - currentLossAllowed) + 0,
    /** The rows' net on Schedule E ((k) + (h) − (g)): in modified AGI and net investment income (the sale's gains are there already). */
    scheduleE,
    /** The sale: Form 4797 line 10 and the Form 8949 capital gain. */
    section751Gain, capitalGain,
    /** § 199A PTP income (Form 8995 line 6): negative when the losses allowed are more than the income. */
    qbi: R(scheduleE + section751Gain) + 0,
    /** Net passive income for Form 4952 line 4a (Notice 88-75): the § 199A amount less a capital loss on the units. */
    netIncome: Math.max(0, R(scheduleE + section751Gain + Math.min(0, capitalGain))) + 0,
    carryforward: R(losses - allowed) + 0,
  };
}

/** Schedule E line 28 (Part II) row. */
export interface PartIIRow {
  k1: number;
  name: string;                   // (a)
  type: "P" | "S";                // (b)
  foreign: boolean;               // (c)
  ein: string;                    // (d)
  basisRequired: boolean;         // (e) basis computation required
  notAtRisk: boolean;             // (f)
  passiveLossAllowed: number;     // (g) (≥ 0, shown as a loss)
  passiveIncome: number;          // (h)
  nonpassiveLoss: number;         // (i) (≥ 0)
  section179: number;             // (j)
  nonpassiveIncome: number;       // (k)
  /** A prior-year unallowed loss allowed now that isn't on Form 8582 (a PTP's, § 469(k)): its own row, "PYA" in column (a), only (g). */
  priorYearAllowed?: true;
}

/** Schedule E line 33 (Part III) row. */
export interface PartIIIRow {
  k1: number;
  name: string;                   // (a)
  ein: string;                    // (b)
  passiveLossAllowed: number;     // (c) (≥ 0)
  passiveIncome: number;          // (d)
  nonpassiveLoss: number;         // (e) (≥ 0)
  otherIncome: number;            // (f)
}

export interface Form7203Lines {
  k1: number;
  entityName: string; ein: string; acquired: string;
  line1: number; line2: number;
  line3a: number; line3b: number; line3d: number; line3e: number; line3g: number; line3h: number;
  line4: number; line5: number; line6: number; line7: number; line9: number; line10: number;
  /** Part III, columns (a) current-year amount and (c) allowed from stock basis. */
  partIII: Array<{ line: number; label: string; current: number; allowed: number }>;
  line47: { current: number; allowed: number };
  line11: number; line14: number; line15: number;
  /** Distributions over basis (taxable as capital gain): not modelled. */
  distributionsOverBasis: number;
  lossLimited: boolean;
}

export interface K1Lines {
  k1s: ScheduleK1[];
  activities: K1Activity[];
  partII: PartIIRow[];
  /** Line 29a (h) and (k); 29b (g), (i) and (j); lines 30–32. */
  line29a: { h: number; k: number }; line29b: { g: number; i: number; j: number };
  line30: number; line31: number; line32: number;
  partIII: PartIIIRow[];
  line34a: { d: number; f: number }; line34b: { c: number; e: number };
  line35: number; line36: number; line37: number;
  forms7203: Form7203Lines[];
  /** Each PTP's § 469(k) result (Part II), with its loss carried forward to next year for that PTP only. */
  ptps: Array<{ k1: number; entityName: string } & ReturnType<typeof ptpReporting>>;
  /** Portfolio and other items for the rest of the return. */
  interest: number; ordinaryDividends: number; qualifiedDividends: number;
  shortTermGain: number; longTermGain: number;
  charitableCash: number; investmentInterest: number; foreignTaxPaid: number;
  /** Schedule SE line 2 additions (1065 box 14 code A), per person. */
  selfEmployment: { primary: number; spouse: number };
  unsupported: string[];
}

/** Form 7203 for one S corporation K-1 (Parts I and III; no debt basis). */
export function form7203(k: ScheduleK1, index: number, R: Rounder): Form7203Lines {
  const sum = (xs: number[]) => sumWith(R, xs);
  const sb = k.stockBasis ?? { beginning: 0, contributions: 0, acquired: "original" as const };
  const line1 = R(sb.beginning);
  const line2 = R(sb.contributions);
  const line3a = Math.max(0, R(k.ordinaryIncome));
  const line3b = Math.max(0, R(k.rentalRealEstate));
  const line3d = R(k.interest);
  const line3e = R(k.ordinaryDividends);
  const line3g = sum([Math.max(0, k.shortTermGain), Math.max(0, k.longTermGain)]);
  const line3h = Math.max(0, R(k.section1231Gain ?? 0));
  const line4 = sum([line3a, line3b, line3d, line3e, line3g, line3h]);
  const line5 = sum([line1, line2, line4]);
  const line6 = R(k.distributions);
  const distributionsOverBasis = Math.max(0, R(line6 - line5));
  const line7 = Math.max(0, R(line5 - line6));
  const line9 = 0;
  const line10 = Math.max(0, R(line7 - line9));
  // Part III column (a): this year's losses and deductions. Basis limits them before § 469 does
  // (Form 8582 sees only what Form 7203 allows), so column (a) is the full K-1 amount.
  const rows: Array<[number, string, number]> = [
    [35, "Ordinary business loss", Math.max(0, -R(k.ordinaryIncome))],
    [36, "Net rental real estate loss", Math.max(0, -R(k.rentalRealEstate))],
    [38, "Net capital loss", sum([Math.max(0, -k.shortTermGain), Math.max(0, -k.longTermGain)])],
    [39, "Net section 1231 loss", Math.max(0, -R(k.section1231Gain ?? 0))],
    [42, "Charitable contributions", R(k.charitableCash)],
    [43, "Investment interest expense", R(k.investmentInterest)],
    [46, "Foreign taxes paid or accrued", R(k.foreignTaxPaid)],
  ];
  const total = sum(rows.map((r) => r[2]));
  // § 1366(d)(1): losses and deductions are allowed up to stock basis; when limited, pro rata
  // (Reg. 1.1366-2(a)(4)).
  const lossLimited = total > line10;
  const ratio = total > 0 ? Math.min(1, line10 / total) : 1;
  const partIII = rows.filter((r) => r[2] > 0).map(([line, label, current]) => ({ line, label, current, allowed: R(current * ratio) }));
  const allowedTotal = sum(partIII.map((r) => r.allowed));
  const line11 = allowedTotal;
  const line14 = line11;
  const line15 = Math.max(0, R(line10 - line14));
  return {
    k1: index, entityName: k.entityName, ein: k.ein, acquired: sb.acquired,
    line1, line2, line3a, line3b, line3d, line3e, line3g, line3h, line4, line5, line6, line7, line9, line10,
    partIII, line47: { current: total, allowed: allowedTotal }, line11, line14, line15, distributionsOverBasis, lossLimited,
  };
}

/**
 * Schedule E Parts II and III from the K-1 activities and each activity's allowed loss (from Form
 * 8582; a nonpassive loss is allowed in full).
 */
export function k1Lines(t: FakeTaxpayer, k1s: ScheduleK1[], activities: K1Activity[], allowedLoss: number[], R: Rounder): K1Lines {
  const sum = (xs: number[]) => sumWith(R, xs);
  const unsupported: string[] = [];
  const acts = (i: number) => activities.map((a, j) => ({ ...a, allowed: allowedLoss[j] ?? 0 })).filter((a) => a.k1 === i);
  const passiveIncome = (i: number) => sum(acts(i).filter((a) => a.cls !== "nonpassive" && a.net > 0).map((a) => a.net));
  const passiveLoss = (i: number) => sum(acts(i).filter((a) => a.cls !== "nonpassive" && a.net < 0).map((a) => a.allowed));
  const nonpassiveIncome = (i: number) => sum(acts(i).filter((a) => a.cls === "nonpassive" && a.net > 0).map((a) => a.net));
  const nonpassiveLoss = (i: number) => sum(acts(i).filter((a) => a.cls === "nonpassive" && a.net < 0).map((a) => -a.net));

  const forms7203: Form7203Lines[] = [];
  const partII: PartIIRow[] = [];
  const partIII: PartIIIRow[] = [];
  k1s.forEach((k, i) => {
    if (k.type === "trust") {
      partIII.push({ k1: i, name: k.entityName, ein: k.ein, passiveLossAllowed: passiveLoss(i), passiveIncome: passiveIncome(i),
        nonpassiveLoss: nonpassiveLoss(i), otherIncome: nonpassiveIncome(i) });
      return;
    }
    const hasLoss = k.ordinaryIncome < 0 || k.rentalRealEstate < 0 || (k.section1231Gain ?? 0) < 0;
    if (k.ptp) {
      const p = ptpReporting(k, R);
      // The PTP's row is its box 1 result ((h) and (k), or the current loss allowed in (g)); a loss suspended in
      // earlier years and allowed now is on a separate row in column (g) with "PYA" in column (a) (Schedule E
      // instructions, line 28). A current loss is allowed only against a sale's gain.
      const row = { k1: i, type: "P" as const, foreign: false, ein: k.ein, notAtRisk: false, nonpassiveLoss: 0, section179: 0 };
      partII.push({ ...row, name: k.entityName, basisRequired: hasLoss, passiveLossAllowed: p.currentLossAllowed, passiveIncome: p.passiveIncome, nonpassiveIncome: p.nonpassiveIncome });
      if (p.priorLossAllowed) partII.push({ ...row, name: `PYA ${k.entityName}`, basisRequired: false, passiveLossAllowed: p.priorLossAllowed, passiveIncome: 0, nonpassiveIncome: 0, priorYearAllowed: true });
      return;
    }
    if (k.type === "sCorp" && (hasLoss || k.distributions > 0 || k.charitableCash > 0 || k.investmentInterest > 0 || k.foreignTaxPaid > 0)) {
      const f = form7203(k, i, R);
      if (f.lossLimited) unsupported.push(`S corporation loss limited by stock basis (Form 7203 carryover): ${k.entityName}`);
      if (f.distributionsOverBasis > 0) unsupported.push(`S corporation distributions over stock basis (capital gain): ${k.entityName}`);
      forms7203.push(f);
    }
    partII.push({
      k1: i, name: k.entityName, type: k.type === "sCorp" ? "S" : "P", foreign: false, ein: k.ein,
      basisRequired: k.type === "sCorp" ? forms7203.some((f) => f.k1 === i) : hasLoss,
      notAtRisk: false,
      passiveLossAllowed: passiveLoss(i), passiveIncome: passiveIncome(i),
      nonpassiveLoss: nonpassiveLoss(i), section179: 0,
      nonpassiveIncome: R(nonpassiveIncome(i) + (k.type === "partnership" ? k.guaranteedPayments : 0)),
    });
  });

  const line29a = { h: sum(partII.map((r) => r.passiveIncome)), k: sum(partII.map((r) => r.nonpassiveIncome)) };
  const line29b = { g: sum(partII.map((r) => r.passiveLossAllowed)), i: sum(partII.map((r) => r.nonpassiveLoss)), j: sum(partII.map((r) => r.section179)) };
  const line30 = R(line29a.h + line29a.k);
  const line31 = sum([line29b.g, line29b.i, line29b.j]);
  const line32 = R(line30 - line31);
  const line34a = { d: sum(partIII.map((r) => r.passiveIncome)), f: sum(partIII.map((r) => r.otherIncome)) };
  const line34b = { c: sum(partIII.map((r) => r.passiveLossAllowed)), e: sum(partIII.map((r) => r.nonpassiveLoss)) };
  const line35 = R(line34a.d + line34a.f);
  const line36 = R(line34b.c + line34b.e);
  const line37 = R(line35 - line36);

  const by = (owner: "primary" | "spouse") => sum(k1s.filter((k) => (k.owner ?? "primary") === owner && k.type === "partnership").map((k) => k.selfEmploymentEarnings));
  return {
    k1s, activities, partII, line29a, line29b, line30, line31, line32, partIII, line34a, line34b, line35, line36, line37, forms7203,
    ptps: k1s.map((k, i) => ({ k, i })).filter(({ k }) => k.ptp).map(({ k, i }) => ({ k1: i, entityName: k.entityName, ...ptpReporting(k, R) })),
    interest: sum(k1s.map((k) => k.interest)),
    ordinaryDividends: sum(k1s.map((k) => k.ordinaryDividends)),
    qualifiedDividends: sum(k1s.map((k) => k.qualifiedDividends)),
    shortTermGain: sum(k1s.map((k) => k.shortTermGain)),
    longTermGain: sum(k1s.map((k) => k.longTermGain)),
    charitableCash: sum(k1s.filter((k) => k.type !== "trust").map((k) => k.charitableCash)),
    investmentInterest: sum(k1s.filter((k) => k.type !== "trust").map((k) => k.investmentInterest)),
    foreignTaxPaid: sum(k1s.map((k) => k.foreignTaxPaid)),
    selfEmployment: { primary: by("primary"), spouse: by("spouse") },
    unsupported,
  };
}

/** The passive items' combined net, for Form 8582 modified AGI and investment income. */
export function passiveNet(activities: K1Activity[], R: Rounder): number {
  return sumWith(R, activities.filter((a) => a.cls !== "nonpassive").map((a) => a.net));
}
