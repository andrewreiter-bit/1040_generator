/**
 * FakeTaxpayer — the central identity model.
 * Every field on every form resolves from a single instance so SSN, name,
 * and address are consistent across the entire submission.
 */

export interface Dependent {
  firstName: string;
  lastName: string;
  ssn: string;
  relationship: "Child" | "Stepchild" | "Foster child" | "Grandchild" | "Sibling" | "Niece" | "Nephew" | "Parent" | "Other";
  /** Picks son or daughter (and so on) for the forms' relationship column; see relationshipLabel. */
  sex?: "female" | "male";
  birthYear: number;
  /** Months the dependent lived with the taxpayer in the U.S. */
  monthsInHome: number;
  /** Full-time student for some part of 5 months (qualifying child up to age 23). */
  fullTimeStudent?: boolean;
  /** Permanently and totally disabled (qualifying child at any age). */
  disabled?: boolean;
  /** SSN valid for employment, issued by the return due date. Omitted = valid. Needed for CTC and EIC. */
  ssnValidForEmployment?: boolean;
  qualifiesChildTaxCredit: boolean;
  qualifiesOtherDependent: boolean;
}

export interface W2Record {
  employerName: string;
  employerEin: string;
  employerStreet: string;
  employerCity: string;
  employerState: string;
  employerZip: string;
  wages: number;                  // Box 1
  federalWithheld: number;        // Box 2
  socialSecurityWages: number;    // Box 3
  ssWithheld: number;             // Box 4
  medicareWages: number;          // Box 5
  medicareWithheld: number;       // Box 6
  stateWages: number;             // Box 16
  stateWithheld: number;          // Box 17
  stateCode: string;              // Box 15
  /** Whose W-2 this is. Omitted = primary taxpayer. A spouse W-2 appears only on MFJ returns. */
  employee?: "primary" | "spouse";
  /**
   * Box 12 entries that change the return: elective deferrals (D, E, F, G, H, S, AA, BB, EE;
   * Form 8880 line 2), and A/B (uncollected Social Security / Medicare tax on tips) and M/N
   * (the same on group-term life insurance), which go to Schedule 2 line 13. Profiles draw
   * code D deferrals; A/B/M/N come only from the answer key.
   */
  box12?: Array<{ code: string; amount: number }>;
  /** Box 13 "Retirement plan": covered by a plan at work. Omitted = covered when box 12 shows an elective deferral. */
  retirementPlan?: boolean;
  /** Box 7, Social Security tips (included in boxes 1 and 5; box 3 excludes them, boxes 3 + 7 ≤ the wage base). */
  socialSecurityTips?: number;
  /**
   * Tips are qualified tips (§ 224): received in an occupation on Treasury's list of occupations that
   * customarily received tips, from an employer that isn't a specified service trade or business. For
   * 2025 the employee can use box 7 as the qualified amount (Schedule 1-A instructions, method 1).
   */
  tippedOccupation?: string;
  /**
   * Qualified overtime compensation (§ 225): the FLSA premium ("half" of time-and-a-half), included in
   * box 1. For 2025 the employer may report it in box 14; the model prints it there.
   */
  qualifiedOvertime?: number;
}

/**
 * A loan for a vehicle (Schedule 1-A Part IV, § 163(h)(4)). Interest is qualified passenger vehicle
 * loan interest only if the loan was originated after 2024 by the taxpayer, for personal use, secured
 * by a first lien, and the vehicle's original use began with the taxpayer and its final assembly was
 * in the United States (under 14,000 lbs; car, minivan, van, SUV, pickup or motorcycle).
 */
export interface VehicleLoan {
  vin: string;
  /** Loan origination date (MM/DD/YYYY). */
  originated: string;
  /** Interest paid or accrued this year. */
  interestPaid: number;
  /** Original use began with the taxpayer (a new vehicle). */
  newVehicle: boolean;
  /** Final assembly in the United States. */
  usAssembly: boolean;
  personalUse: boolean;
  firstLien: boolean;
  /** Part deducted elsewhere (Schedule C, E or F): line 22 column (ii). */
  deductedElsewhere?: number;
}

export interface Interest1099 {
  payerName: string;
  payerTin: string;
  interestIncome: number;
  earlyWithdrawalPenalty: number;
  usSavingsBondInterest: number;
  /** Box 4. Omitted = none. */
  federalWithheld?: number;
  /** Reported on the broker's consolidated statement instead of its own Form 1099-INT. */
  consolidated?: boolean;
}

export interface Dividend1099 {
  payerName: string;
  payerTin: string;
  ordinaryDividends: number;
  qualifiedDividends: number;
  totalCapitalGain: number;
  /** Box 4. Omitted = none. */
  federalWithheld?: number;
  /** Box 5: section 199A dividends (qualified REIT dividends; part of box 1a, none of 1b). Omitted = none. */
  section199aDividends?: number;
  /** Reported on the broker's consolidated statement instead of its own Form 1099-DIV. */
  consolidated?: boolean;
}

/** Schedule C lines 8–27a. Amounts are what goes on the line, except `mealsTotal` (line 24b is 50% of it). */
export interface ScheduleCExpenses {
  advertising?: number;          // 8
  commissionsFees?: number;      // 10
  contractLabor?: number;        // 11
  depletion?: number;            // 12
  depreciation?: number;         // 13
  employeeBenefits?: number;     // 14
  insurance?: number;            // 15
  mortgageInterest?: number;     // 16a
  otherInterest?: number;        // 16b
  legalProfessional?: number;    // 17
  officeExpense?: number;        // 18
  pensionPlans?: number;         // 19
  rentVehicles?: number;         // 20a
  rentOther?: number;            // 20b
  repairs?: number;              // 21
  supplies?: number;             // 22
  taxesLicenses?: number;        // 23
  travel?: number;               // 24a
  mealsTotal?: number;           // 24b = 50%
  utilities?: number;            // 25
  wages?: number;                // 26
  otherExpenses?: number;        // 27a (Part V total)
  /** Part V detail; when omitted, Part V shows one "Other" row for `otherExpenses`. */
  otherExpenseItems?: Array<{ description: string; amount: number }>;
}

/** One Schedule C (sole proprietorship). Losses are assumed fully at risk (line 32a). */
export interface ScheduleCBusiness {
  /** Omitted = primary taxpayer. A spouse business appears only on MFJ returns. */
  owner?: "primary" | "spouse";
  principalBusiness: string;     // line A
  businessCode: string;          // line B (6-digit NAICS-based code)
  businessName: string;          // line C ("" = none)
  ein: string;                   // line D ("" = none)
  accountingMethod: "Cash" | "Accrual";
  materiallyParticipated: boolean;
  grossReceipts: number;         // 1
  returnsAllowances: number;     // 2
  costOfGoodsSold: number;       // 4
  otherIncome: number;           // 6
  expenses: ScheduleCExpenses;
  /**
   * Business standard-mileage miles (line 9 = miles × rate + parkingTolls). The car loan
   * interest and personal property tax are for the whole year; their business share
   * (business ÷ total miles, Pub 463) goes on lines 16b and 23, not line 9.
   */
  vehicle?: {
    businessMiles: number; commutingMiles: number; otherMiles: number; placedInService: string; parkingTolls: number;
    /** 2026: business miles driven July 1–December 31 (the 76¢ rate); the rest use 72.5¢. */
    businessMilesSecondHalf?: number;
    loanInterest?: number; personalPropertyTax?: number;
  };
  /** Simplified-method home office: square feet used for business (line 30b) and of the whole home (30a). */
  homeOfficeSqFt?: number;
  homeTotalSqFt?: number;
  /** Line I: payments that require Forms 1099 (and line J: those 1099s were filed). */
  paid1099Payments?: boolean;
  /** Self-employed health insurance premiums for this business (Schedule 1 line 17). */
  healthInsurancePremiums?: number;
  /** § 199A: not a qualified trade or business (left out of Forms 8995 / 8995-A). Omitted = qualified. */
  notQualifiedForQbi?: boolean;
  /** § 199A: specified service trade or business (health, law, accounting, consulting, …). */
  sstb?: boolean;
  /** § 199A W-2 wages paid to employees (Form 8995-A line 4). */
  w2WagesPaid?: number;
  /** § 199A unadjusted basis immediately after acquisition of qualified property (line 7). */
  ubia?: number;
}

/** A PTP sales schedule (K-1 supplemental): the units sold and the partnership's figures for them. */
export interface PtpSale {
  unitsHeld: number;      // at the start of the year
  unitsSold: number;
  dateAcquired: string;   // MM/DD/YYYY
  dateSold: string;
  /** Gross proceeds (the broker's Form 1099-B box 1d). */
  proceeds: number;
  /** What the partner paid for the units (the broker's box 1e). */
  cost: number;
  /** The units' adjusted basis: the cost plus the income and less the losses and distributions since (their capital). */
  adjustedBasis: number;
  /** Ordinary gain under § 751(a) (box 20 code AB): Form 4797 Part II line 10. */
  section751Gain: number;
  /** All the units: § 469(g) frees every suspended loss, and it's the final K-1. */
  entire: boolean;
  /**
   * Part of the capital gain: the partner's share of the unrecaptured § 1250 gain the PTP would have on selling its
   * § 1250 property (Reg. 1.1(h)-1(b)(3)), from the sales schedule. Unrecaptured Section 1250 Gain Worksheet line 10.
   */
  unrecaptured1250Gain?: number;
}

/**
 * One sale of a capital asset: a Form 1099-B transaction and a Form 8949 row.
 * Dates are MM/DD/YYYY; `dateAcquired` may be "VARIOUS" (then `term` decides).
 */
export interface CapitalAssetSale {
  /** Omitted = primary taxpayer. A spouse's sale appears only on MFJ returns. */
  owner?: "primary" | "spouse";
  brokerName: string;
  brokerTin: string;
  description: string;
  dateAcquired: string;
  dateSold: string;
  proceeds: number;
  costBasis: number;
  /** Used only when the dates can't decide (VARIOUS / missing date). */
  term?: "short" | "long";
  /** 1099-B box 12 / Form 8949 box: basis reported to IRS (A/D), not reported (B/E), no 1099-B (C/F). */
  reporting: "basisReported" | "basisNotReported" | "noForm1099B";
  /** 1099-B box 1g: wash sale loss disallowed (added back, code W). */
  washSaleDisallowed?: number;
  /** 1099-B box 1f: accrued market discount (ordinary income up to the gain, code D). */
  accruedMarketDiscount?: number;
  /** 1099-B box 4. */
  federalWithheld?: number;
  /**
   * Units of a PTP (the K-1 with this EIN; its `ptpSale`): the broker's basis is the units' cost, so Form 8949 column (g)
   * (code B) corrects it to the adjusted basis plus the § 751 gain, leaving the capital gain only.
   */
  ptp?: { ein: string; name: string; adjustedBasis: number; section751Gain: number };
  /** Reported on the broker's consolidated statement (one per broker) instead of its own Form 1099-B. */
  consolidated?: boolean;
  /** Brokerage account number, CUSIP and quantity (consolidated statements). */
  account?: string;
  cusip?: string;
  quantity?: number;
}

/**
 * One personal casualty event (Form 4684 Section A). "federal": a federally declared disaster;
 * "qualified": a qualified disaster loss ($500 floor, no 10%-of-AGI limit); "other": not
 * attributable to a federally declared disaster (not deductible for 2018–2025 without gains).
 */
export interface CasualtyEvent {
  /** "state": a State declared disaster (deductible from 2026, § 165(h)(5)). */
  kind: "federal" | "qualified" | "state" | "other";
  description?: string;
  /** FEMA declaration number ("DR-…" or "EM-…") for a federally declared disaster. */
  femaNumber?: string;
  items: Array<{ basis: number; fmvBefore: number; fmvAfter: number; insurance: number;
    description?: string; location?: string; zip?: string; dateAcquired?: string }>;
}

/** Schedule A inputs (amounts paid, before any limit). */
export interface ItemizedDeductions {
  medicalExpenses?: number;          // 1 (before the 7.5%-of-AGI floor)
  /** 5a. Omitted = state/local income tax withheld on the return's W-2s (box 17). */
  stateLocalTax?: { kind: "income" | "sales"; amount: number };
  realEstateTax?: number;            // 5b
  personalPropertyTax?: number;      // 5c
  mortgageInterest1098?: number;     // 8a (home acquisition debt assumed within the limit)
  mortgagePoints?: number;           // 8c
  /** Qualified mortgage insurance premiums (line 8d, 2026 on; § 163(h)(3)(E)), before the AGI phase-out. */
  mortgageInsurancePremiums?: number;
  charityCash?: number;              // 11
  /** 12. Kept at $500 or less (no Form 8283). */
  charityNonCash?: number;
  /**
   * Lines 11–12 by Pub 526 limit category (percent of AGI). When present, charityCash and
   * charityNonCash are ignored: line 11 = cash60 + cash30, line 12 = the rest.
   */
  charityByLimit?: { cash60?: number; cash30?: number; nonCash50?: number; nonCash30?: number; capitalGain30?: number; capitalGain20?: number };
  /** Form 8283 Section A rows (noncash gifts); they make up line 12. */
  noncashGifts?: Array<{ donee: string; doneeAddress?: string; description: string; dateContributed: string;
    dateAcquired?: string; howAcquired?: string; cost?: number; fmv: number; method?: string }>;
  /** 13. Carryover from prior years (assumed within its 5 years). */
  charityCarryover?: number;
  /** Form 4684 Section A: personal-use casualty events (one form per event). */
  casualtyEvents?: CasualtyEvent[];
  /** 16. Gambling losses, deductible up to the gambling winnings on Schedule 1 line 8b. */
  gamblingLosses?: number;
  /** 18. Itemize even when smaller than the standard deduction. */
  electToItemize?: boolean;
}

/** One rental real estate property (Schedule E Part I column). */
export interface RentalProperty {
  address: string;                   // 1a, street, city, state and ZIP
  /** 1b property type code: 1 single family, 2 multi-family, 3 vacation/short-term, 4 commercial, 5 land, 6 royalties, 7 self-rental, 8 other. */
  propertyType: number;
  fairRentalDays: number;            // 2
  personalUseDays: number;
  qualifiedJointVenture: boolean;
  /** Actively participated (management decisions, ≥ 10% owner). Omitted = yes. */
  activeParticipation?: boolean;
  /** Materially participated (with `realEstateProfessional`, the rental isn't passive; § 469(c)(7)). */
  materialParticipation?: boolean;
  /** Royalties (code 6) from a trade or business: passive (Form 8582 line 2). Omitted = portfolio income. */
  royaltyPassive?: boolean;
  /** Treated as a § 199A trade or business: its allowed result is QBI (Form 8995 / 8995-A row). */
  qbi?: boolean;
  /** Leased triple net (the tenant pays the taxes, insurance, maintenance and utilities): not a § 199A trade or business here. */
  tripleNet?: true;
  /** § 199A UBIA: the depreciable cost of the building and improvements (land left out). Omitted = none. */
  ubia?: number;
  /** A self-rental's lessee (code 7): the household's commonly controlled business, by its K-1. */
  lessee?: { ein: string; name: string };
  /** A self-rental aggregated with its lessee's business under Reg. 1.199A-4 (one Form 8995 / 8995-A row, Schedule B). */
  aggregateWithLessee?: true;
  /** Whose property it is (joint: both spouses). Omitted = primary. */
  owner?: "primary" | "spouse" | "joint";
  /** Prior-year unallowed passive loss carried forward (Form 8582 line 1c), as a positive amount. */
  priorYearUnallowedLoss?: number;
  rents: number;                     // 3
  royalties: number;                 // 4
  expenses: {
    advertising?: number; autoTravel?: number; cleaningMaintenance?: number; commissions?: number;
    insurance?: number; legalProfessional?: number; managementFees?: number; mortgageInterest?: number;
    otherInterest?: number; repairs?: number; supplies?: number; taxes?: number; utilities?: number;
    depreciation?: number; other?: number;
  };
}

/** Form SSA-1099 (Social Security benefit statement). */
export interface SSA1099 {
  /** Omitted = primary taxpayer. A spouse's SSA-1099 appears only on MFJ returns. */
  recipient?: "primary" | "spouse";
  benefitsPaid: number;      // box 3
  benefitsRepaid: number;    // box 4
  netBenefits: number;       // box 5 = 3 − 4 (Form 1040 line 6a)
  federalWithheld: number;   // box 6
  /** Medicare premiums withheld (part of box 3; deductible only on Schedule A). */
  medicarePremiums?: number;
}

/** Form 1099-G box 1 unemployment compensation (Schedule 1 line 7). */
export interface Unemployment1099G {
  /** Omitted = primary taxpayer. A spouse's 1099-G appears only on MFJ returns. */
  recipient?: "primary" | "spouse";
  payerName: string;
  payerTin: string;
  compensation: number;         // box 1
  /** Benefits repaid in the same year (subtracted on line 7). */
  repaidThisYear: number;
  federalWithheld: number;      // box 4
}

/** Form 1099-R box 7 distribution codes the model supports. */
export type DistributionCode =
  | "1"   // early distribution, no known exception (10% additional tax)
  | "2"   // early distribution, exception applies
  | "3"   // disability
  | "4"   // death (beneficiary)
  | "7"   // normal distribution
  | "C"   // reportable death benefits under § 6050Y
  | "G"   // direct rollover to a qualified plan or IRA (box 2a = 0)
  | "Q";  // qualified Roth IRA distribution (not taxable)

/**
 * Form 1099-R: a distribution from a pension, annuity, 401(k) or IRA. The
 * IRA/SEP/SIMPLE box decides the 1040 line (4a/4b for IRAs, 5a/5b otherwise).
 */
export interface Retirement1099R {
  /** Omitted = primary taxpayer. A spouse's 1099-R appears only on MFJ returns. */
  recipient?: "primary" | "spouse";
  payerName: string;
  payerTin: string;
  payerStreet: string;
  /** "City, ST ZIP". */
  payerCity: string;
  accountNumber?: string;
  grossDistribution: number;          // box 1
  /** Box 2a. Code G: 0. Code Q: 0 (left blank by the payer, not taxable). */
  taxableAmount: number;
  taxableAmountNotDetermined: boolean; // box 2b
  totalDistribution: boolean;          // box 2b
  federalWithheld: number;            // box 4
  /** Box 5: employee contributions recovered tax free (box 1 − box 2a for a partly taxable pension). */
  employeeContributions?: number;
  distributionCode: DistributionCode; // box 7
  iraSepSimple: boolean;              // box 7 checkbox
  /** Code 3 received before minimum retirement age: wages (Form 1040 line 1h), not a pension. */
  disabilityBeforeRetirementAge?: boolean;
  /** Box 14–16 (one state). */
  stateWithheld?: number;
  stateCode?: string;
  statePayerNumber?: string;
}

/** A care provider for Form 2441 Part I. */
export interface CareProvider {
  name: string;
  street: string;
  /** "City, ST ZIP". */
  city: string;
  /** SSN for an individual, EIN for a daycare center. */
  tin: string;
  /** Household employee (e.g. a nanny): Schedule H territory, not modelled. Omitted = no. */
  householdEmployee?: boolean;
  amountPaid: number;
}

/** Child and dependent care (Form 2441). */
export interface DependentCare {
  providers: CareProvider[];
  /** Qualified expenses incurred and paid this year, per dependent (index into `dependents`). */
  expenses: Array<{ dependentIndex: number; amount: number }>;
  /** Prior-year expenses paid this year (Form 2441 line 9b / Worksheet A; not modelled). */
  priorYearExpensesPaid?: number;
}

/** An eligible educational institution (Form 8863 line 22, Form 1098-T filer). */
export interface EducationInstitution {
  name: string;
  street: string;
  /** "City, ST ZIP". */
  city: string;
  ein: string;
}

/** One student's education expenses for Form 8863 Part III (and their Form 1098-T). */
export interface EducationStudent {
  /** Whose education: the filer, the spouse, or a dependent (index into `dependents`). */
  student: "primary" | "spouse" | number;
  institution: EducationInstitution;
  /** 1098-T box 1: payments received for qualified tuition and related expenses. */
  tuitionPaid: number;
  /** 1098-T box 5: scholarships or grants (reduce qualified expenses). */
  scholarships: number;
  /** Required course materials bought elsewhere (count for the American opportunity credit only). */
  courseMaterials?: number;
  /** Got a 1098-T from the institution for the year (line 22a(2)). Omitted = yes. */
  received1098T?: boolean;
  /** At least half-time in a degree program (1098-T box 8; line 24). */
  halfTime: boolean;
  /** Graduate student (1098-T box 9). */
  graduate: boolean;
  /** Completed the first 4 years of postsecondary education before the year (line 25). */
  completedFirst4Years: boolean;
  /** Tax years the American opportunity credit was already claimed for the student (line 23: 4 → none). */
  aotcPriorYears: number;
  /** Felony drug conviction (line 26). Omitted = no. */
  felonyDrugConviction?: boolean;
}

/** Education credits (Form 8863). */
export interface Education {
  students: EducationStudent[];
  /** Line 7 box: the filer is under 24 and meets the conditions that make the AOTC nonrefundable only. */
  aotcNonrefundableOnly?: boolean;
}

/**
 * Form 1095-A, Health Insurance Marketplace Statement: one policy covering the household for
 * the whole year at the same monthly amounts (so Form 8962 line 11's annual calculation applies).
 */
export interface Marketplace1095A {
  marketplaceId: string;
  policyNumber: string;
  issuer: string;
  /** Annual totals (line 33, columns A–C). */
  annualPremium: number;           // A: enrollment premiums
  annualSlcsp: number;             // B: second lowest cost silver plan premium
  annualAdvancePayments: number;   // C: advance payment of the PTC
}

/**
 * Form 3921: exercise of an incentive stock option. The shares are held at year end, so
 * there's no regular-tax income; the spread is an AMT adjustment (Form 6251 line 2i).
 */
export interface IsoExercise {
  /** Omitted = primary taxpayer. A spouse's exercise appears only on MFJ returns. */
  employee?: "primary" | "spouse";
  corporation: { name: string; street: string; city: string; ein: string };
  dateGranted: string;        // box 1, MM/DD/YYYY
  dateExercised: string;      // box 2 (in the tax year)
  exercisePrice: number;      // box 3, per share
  fairMarketValue: number;    // box 4, per share on the exercise date
  shares: number;             // box 5
  account?: string;
}

/** One person's health savings account (Form 8889; Form 1099-SA for distributions). */
export interface HsaAccount {
  /** HDHP coverage type (Form 8889 line 1); with `months`, the type on December 1 or the last covered month. */
  coverage: "self" | "family";
  /**
   * Months the person was an eligible individual on the 1st of the month, by coverage type (Line 3
   * Limitation Chart). Omitted = eligible all 12 months with `coverage`.
   */
  months?: { self: number; family: number };
  /** Coverage on December 1, when the person was eligible then (last-month rule). */
  decemberCoverage?: "self" | "family";
  /**
   * Elects the last-month rule: eligible on December 1 → treated as eligible all year with that
   * coverage (2025 instructions: "you may consider yourself"). The testing period (Part III) isn't modelled.
   */
  lastMonthRule?: boolean;
  /** Contributions the person made (not through the employer or a cafeteria plan), line 2. */
  contributions: number;
  /** Form 1099-SA, when the HSA paid out during the year. */
  distribution?: {
    trustee: { name: string; street: string; city: string; tin: string };
    account?: string;
    gross: number;             // box 1 (distribution code 1)
    qualifiedMedical: number;  // Form 8889 line 15
  };
}

/** Form 8606 inputs for one person (traditional, SEP and SIMPLE IRAs). */
export interface Form8606Input {
  /** Line 1: nondeductible contributions for the year. */
  nondeductibleContributions?: number;
  /** Line 2: total basis in traditional IRAs from prior years. */
  priorBasis: number;
  /** Line 6: value of all traditional, SEP and SIMPLE IRAs on December 31. */
  yearEndValue: number;
  /** Line 7: distributions, excluding rollovers and Roth conversions. */
  distributions: number;
  /** Line 8: net amount converted to Roth IRAs. */
  conversions: number;
}

/** Investment interest (Form 4952). */
export interface InvestmentInterest {
  /** Line 1: investment interest paid or accrued this year. */
  paid: number;
  /** Line 2: disallowed investment interest carried from last year's line 7. */
  priorYearDisallowed?: number;
  /** Line 4g: qualified dividends and net capital gain elected as investment income (capped at 4b + 4e). */
  electedQdcg?: number;
}

/** Form W-2G, gambling winnings (Schedule 1 line 8b; box 4 withholding → Form 1040 line 25c). */
export interface OtherIncome8z {
  description: string;
  amount: number;
  recipient?: "primary" | "spouse";
  payerName?: string;
  payerTin?: string;
}

export interface GamblingWinnings {
  recipient: "primary" | "spouse";
  payerName: string;
  payerTin: string;
  payerStreet?: string;
  /** "City, ST ZIP". */
  payerCity?: string;
  dateWon?: string;        // box 2, MM/DD/YYYY
  wagerType?: string;      // box 3
  winnings: number;        // box 1
  federalWithheld: number; // box 4
}

export type FilingStatus = "Single" | "MFJ" | "MFS" | "HOH" | "QSS";

/**
 * Set on a per-document view by documentsFor (src/tax/documents.ts): the full
 * taxpayer the return is computed from, and which record this copy is for.
 */
export interface DocumentContext {
  source: FakeTaxpayer;
  /** Form 1120-S: the S corporation this return is for (src/entity/s-corp.ts). */
  sCorp?: import("../entity/s-corp").SCorpReturn;
  /** Form 1065: the partnership this return is for (src/entity/partnership.ts). */
  partnership?: import("../entity/partnership").PartnershipReturn;
  /** Schedule K-3 (Form 1065): which partner (index into partnership.partners) this copy is for. */
  partnerIndex?: number;
  /** Schedule A (Form 8825): 0 for properties A–D (Form 8825 page 1), 1 for properties 5–8 (page 2). */
  propertyPage?: number;
  /** Index into computeReturn(source).scheduleC. */
  scheduleCIndex?: number;
  /** Whose Schedule SE this is. */
  person?: "primary" | "spouse";
  /** Which Form 8949 copy (see form8949Copies). */
  form8949Copy?: number;
  /** Which reported sale a Form 1099-B is for (see reportedSales). */
  saleIndex?: number;
  /** Which Form 1099-R (index into computeReturn(source).retirement.records). */
  retirementIndex?: number;
  /** Which education student (index into source.education.students): Form 1098-T, Form 8863 page 2. */
  educationIndex?: number;
  /** Whose HSA (Form 8889, Form 1099-SA). */
  hsaPerson?: "primary" | "spouse";
  /** Form W-2G: index into the return's W-2Gs. */
  w2gIndex?: number;
  /** Form 8606: whose form. */
  form8606Person?: "primary" | "spouse";
  /** Form 4684: index into itemized.casualtyEvents. */
  casualtyIndex?: number;
  /** Form 8283: which copy (four Section A rows each). */
  form8283Copy?: number;
  /** Which ISO exercise (index into the included exercises): Form 3921. */
  isoIndex?: number;
  /** Which Marketplace policy (index into source.marketplace1095As): Form 1095-A. */
  policyIndex?: number;
  /** Schedules K-1 (Forms 1065, 1120-S, 1041): index into the K-1s on the return (includedK1s). */
  k1Index?: number;
  /** Schedule E: which copy (0 = the first, with Part I and every total; later copies continue Parts II/III). */
  scheduleECopy?: number;
  /** Form 7203: index into the return's Forms 7203. */
  form7203Index?: number;
  /** Form 8582: which copy (worksheet rows 5·copy + 1 … 5·copy + 5; Parts I–III on the first only). */
  form8582Copy?: number;
  /** Form 8995-A and its Schedules A and C: which copy (columns / rows 3·copy + 1 … 3·copy + 3). */
  qbiCopy?: number;
}

/**
 * Schedule K-1 from a partnership (Form 1065), S corporation (Form 1120-S) or estate or trust
 * (Form 1041). Amounts are this owner's share. Box numbers are given as 1065 / 1120-S / 1041.
 */
export interface ScheduleK1 {
  type: "partnership" | "sCorp" | "trust";
  /** Whose K-1 (a spouse's counts only on a joint return). Default primary. */
  owner?: "primary" | "spouse";
  entityName: string;
  ein: string;
  entityAddress: string;
  /** Profit / ownership share in percent (1065 item J, 1120-S item G). Not used for trusts. */
  ownershipPct: number;
  /** Partnership: a general partner (item I1). Limited partners don't materially participate. */
  generalPartner?: boolean;
  /** Materially participated (§ 469(h)): the business items aren't passive. */
  materialParticipation: boolean;
  /** Actively participated in the rental real estate (box 2 → Form 8582 line 1 instead of line 2). */
  activeParticipation?: boolean;
  /** Box 1 / 1 / 6: ordinary business income (loss). */
  ordinaryIncome: number;
  /** Box 2 / 2 / 7: net rental real estate income (loss). */
  rentalRealEstate: number;
  /** 1065 box 4c: guaranteed payments (nonpassive; self-employment income for any partner). */
  guaranteedPayments: number;
  /** Box 5 / 4 / 1: interest income. */
  interest: number;
  /** Box 6a / 5a / 2a and 6b / 5b / 2b. */
  ordinaryDividends: number;
  qualifiedDividends: number;
  /** Box 8 / 7 / 3 and 9a / 8a / 4a: net short- and long-term capital gain (loss). */
  shortTermGain: number;
  longTermGain: number;
  /** 1065 box 10 / 1120-S box 9: net section 1231 gain (a rental building the entity sold; see drawBuildingSale). */
  section1231Gain?: number;
  /** 1065 box 9c / 1120-S box 8c: unrecaptured section 1250 gain (the building's depreciation, within that gain). */
  unrecaptured1250Gain?: number;
  /** 1065 box 13 code A / 1120-S box 12 code A: cash contributions (60%). */
  charitableCash: number;
  /** 1065 box 13 code H / 1120-S box 12 code H: investment interest expense. */
  investmentInterest: number;
  /** 1065 box 14 code A: net earnings from self-employment. */
  selfEmploymentEarnings: number;
  /** 1065 box 19 code A / 1120-S box 16 code D: cash distributions. */
  distributions: number;
  /** 1065 box 21 / 1120-S box 14 / 1041 box 14 code B: foreign taxes paid (passive category). */
  foreignTaxPaid: number;
  /** 1065 box 20 code Z / 1120-S box 17 code V / 1041 box 14 code I: § 199A information. */
  qbi?: K1Qbi;
  /** In the same § 199A statement: section 199A dividends (qualified REIT dividends), part of box 6a / 5a and not qualified. */
  section199aDividends?: number;
  /**
   * A publicly traded partnership (1065 item D): a limited partner's units, its box 1 income its § 199A PTP income.
   * Passive under § 469(k), apart from every other activity: not on Form 8582 (src/tax/k1.ts ptpReporting).
   */
  ptp?: true;
  /** A PTP's losses suspended in prior years (§ 469(k): only its own income frees them), as a positive amount. */
  priorYearPtpLoss?: number;
  /**
   * Units of a PTP sold during the year (the K-1's sales schedule; src/faker/ptp-sale.ts). The broker's Form 1099-B
   * (a `capitalSales` entry with `ptp.ein` = this K-1's EIN) shows the proceeds and the units' original cost.
   */
  ptpSale?: PtpSale;
  /** 1065 header "Final K-1": the partner disposed of its entire interest during the year. */
  finalK1?: true;
  /**
   * 1065 item L: partner's capital account. ending = beginning + contributed + currentYear + other − withdrawals.
   * `other` (line "Other increase (decrease)") is the capital of PTP units sold, as a negative amount.
   */
  capitalAccount?: { beginning: number; contributed: number; currentYear: number; other?: number; withdrawals: number; ending: number };
  /** 1065 item K: share of liabilities at the beginning of the year (and at the end, unless `liabilitiesEnding`). */
  liabilities?: { nonrecourse: number; qualifiedNonrecourse: number; recourse: number };
  /** 1065 item K at year end, when it differs from the beginning (units sold). */
  liabilitiesEnding?: { nonrecourse: number; qualifiedNonrecourse: number; recourse: number };
  /** 1065 item J at year end, when it differs from `ownershipPct` (units sold). */
  ownershipPctEnding?: number;
  /** 1120-S item H: the shareholder's shares, when set (otherwise the percentage of 1,000 shares, rounded). */
  shares?: number;
  /** S corporation: Form 7203 inputs (stock basis at the start of the year; contributions this year). */
  stockBasis?: { beginning: number; contributions: number; acquired: "original" | "purchased" | "inherited" | "gift" };
}

export interface FakeTaxpayer {
  seed: number;
  taxYear: number;

  // Primary identity
  firstName: string;
  middleInitial: string;
  lastName: string;
  ssn: string;               // XXX-XX-XXXX
  dateOfBirth: string;       // MM/DD/YYYY
  occupation: string;
  phone: string;             // (XXX) XXX-XXXX

  // Address
  streetAddress: string;
  aptNumber: string | null;
  city: string;
  state: string;             // 2-letter
  zipCode: string;

  // Spouse
  filingStatus: FilingStatus;
  spouseFirstName: string | null;
  spouseLastName: string | null;
  spouseSSN: string | null;
  /**
   * Whether `ssn` / `spouseSSN` is an SSN valid for employment, issued by the return's due date.
   * Omitted = yes. `false` is a number that doesn't qualify (an ITIN, or an SSN not valid for work):
   * no child tax credit unless a spouse on a joint return has one (the children count for the credit
   * for other dependents instead), and no tips, overtime or senior deduction for that person.
   */
  ssnValidForEmployment?: boolean;
  spouseSsnValidForEmployment?: boolean;
  spouseDateOfBirth: string | null;
  spouseOccupation: string | null;

  // Dependents
  dependents: Dependent[];

  // Banking
  routingNumber: string;
  accountNumber: string;
  accountType: "Checking" | "Savings";

  // Income documents
  w2Records: W2Record[];
  interest1099s: Interest1099[];
  dividend1099s: Dividend1099[];

  // Computed income totals
  totalWages: number;
  totalInterest: number;
  totalDividends: number;
  totalQualifiedDividends: number;
  /** Net Schedule C profit/loss. Ignored by computeReturn when `scheduleCs` is present (then it should equal their sum). */
  businessIncome: number | null;
  scheduleCs?: ScheduleCBusiness[];
  rentalIncome: number | null;
  /** Net capital gain/loss as a bare figure (legacy); ignored when `capitalSales` is present. */
  capitalGains: number | null;
  /** Net Social Security benefits as a bare figure (legacy); ignored when `ssa1099s` is present. */
  socialSecurityBenefits: number | null;

  unemployment1099Gs?: Unemployment1099G[];
  /** Health savings accounts, per person (Form 8889). Employer contributions are W-2 box 12 code W. */
  hsa?: { primary?: HsaAccount; spouse?: HsaAccount };
  /** Retired on permanent and total disability (Schedule R), per person. */
  permanentlyDisabled?: { primary?: boolean; spouse?: boolean };
  /** Form 8606 Part I/II inputs, per person with traditional IRA basis. */
  form8606?: { primary?: Form8606Input; spouse?: Form8606Input };
  /** Investment interest expense (Form 4952 → Schedule A line 9). */
  investmentInterest?: InvestmentInterest;
  /** Forms W-2G (gambling winnings). */
  gamblingWinnings?: GamblingWinnings[];
  /** Incentive stock option exercises (Forms 3921 → Form 6251 line 2i). */
  isoExercises?: IsoExercise[];
  /**
   * Married filing separately: qualifies for the Form 8962 line A exception (domestic abuse or
   * spousal abandonment). Without it a separate filer can't take the PTC and repays the advance.
   */
  ptcMfsException?: boolean;
  /** Form 8960 line 9b: state, local and foreign income tax allocable to net investment income. */
  niitStateIncomeTax?: number;
  /** Form 8960 line 10: additional modifications to net investment income (positive reduces it). */
  niitAdditionalModifications?: number;
  /** Health Insurance Marketplace coverage (Forms 1095-A → Form 8962). */
  marketplace1095As?: Marketplace1095A[];
  /** Education credits: students, institutions and expenses (Form 8863, Forms 1098-T). */
  education?: Education;
  /** Child and dependent care expenses and providers (Form 2441). */
  dependentCare?: DependentCare;
  /** Traditional IRA contributions for the year, per person (IRA deduction, Schedule 1 line 20; Form 8880 line 1). */
  traditionalIraContributions?: { primary?: number; spouse?: number };
  /** Roth IRA contributions for the year, per person (Form 8880 line 1; not deductible). */
  rothIraContributions?: { primary?: number; spouse?: number };
  /** Full-time student for some part of 5 months of the year (no Saver's credit for that person). */
  fullTimeStudent?: { primary?: boolean; spouse?: boolean };
  /**
   * Other income on Schedule 1 line 8z, such as 1099-MISC box 3 (prizes, awards, substitute payments
   * from a broker). Not net investment income here (Form 8960 line 7 isn't modelled). A payer, when
   * given, is the 1099-MISC behind it.
   */
  otherIncome8z?: OtherIncome8z[];
  /** Alaska Permanent Fund dividends received (Schedule 1 line 8g), per person. */
  alaskaPermanentFundDividends?: { primary?: number; spouse?: number };
  /** Pension, annuity and IRA distributions (Form 1040 lines 4a–5b). */
  retirement1099Rs?: Retirement1099R[];
  /** Social Security benefits. When present, `socialSecurityBenefits` is ignored. */
  ssa1099s?: SSA1099[];
  /** MFS only: lived with the spouse at any time during the year (Social Security base amount $0). Omitted = yes. */
  mfsLivedWithSpouse?: boolean;
  /** Cash gifts to § 170(b)(1)(A) charities (not donor-advised funds or § 509(a)(3) organizations) by a filer who
   *  doesn't itemize: 2026 Form 1040 line 12f, up to $1,000 ($2,000 joint). Itemizers' cash gifts are in `itemized`. */
  charitableCashGifts?: number;
  /**
   * Adoptions (Form 8839 Part II, 2025 on). Each child is a dependent (`dependentIndex`), adopted in the
   * U.S. (foreign adoptions aren't modelled). `expensesPaidPriorYear` and `expensesPaidThisYear` are
   * qualified adoption expenses; `priorYearCredit` is line 3 (expenses used for a credit before).
   */
  adoptions?: Array<{ dependentIndex: number; specialNeeds: boolean; finalYear: number; expensesPaidPriorYear: number; expensesPaidThisYear: number; priorYearCredit?: number }>;
  /** Nonrefundable adoption credit carried forward from prior years (Form 8839 line 15). */
  adoptionCreditCarryforward?: number;
  /** Vehicle loans with interest paid this year (Schedule 1-A Part IV, 2025–2028). */
  vehicleLoans?: VehicleLoan[];
  /** MFS only: didn't have the same principal home as the spouse during the last 6 months of the year (§ 32(d)(2)(B)(ii)(I)). */
  mfsApartLast6Months?: boolean;
  /** MFS only: a written separation agreement or decree of separate maintenance, and not in the spouse's household at year end (§ 32(d)(2)(B)(ii)(II)). */
  mfsLegallySeparated?: boolean;
  /** MFS only: paid more than half the cost of keeping up the home (Form 2441 "considered unmarried", § 21(e)(4)). */
  mfsPaidOverHalfHomeCost?: boolean;
  /** Legally blind at year end (additional standard deduction). */
  blind?: boolean;
  spouseBlind?: boolean;
  /** Schedule E lines A/B: payments that required Forms 1099, and whether they were all filed. Omitted = no. */
  scheduleE1099?: { required: boolean; filed?: boolean };
  /** A real estate professional (§ 469(c)(7)(B)): materially participated rentals aren't passive. */
  realEstateProfessional?: boolean;
  /** `realEstateProfessional` was drawn with the K-1s (src/faker/k1.ts), so a new draw of them replaces it. */
  realEstateProfessionalDrawn?: boolean;
  /** Married filing separately and the spouse itemizes: the standard deduction is $0 (§ 63(c)(6)(A)). */
  spouseItemizes?: boolean;
  /** Schedule A detail. When present, `itemizedDeductionTotal` is ignored. */
  itemized?: ItemizedDeductions;
  /** Schedule E Part I rentals. When present, `rentalIncome` is ignored. */
  rentals?: RentalProperty[];
  /** JSON-spec profiles: the base profile's seed the household was drawn with (its `seed` is the one requested). */
  profileCandidateSeed?: number;
  /** Schedules K-1 (Schedule E Part II and III). */
  k1s?: ScheduleK1[];
  /** Capital asset sales (Form 8949 / Schedule D). When present, `capitalGains` is ignored. */
  capitalSales?: CapitalAssetSale[];
  /** Capital loss carryover from the prior year, as positive amounts (Schedule D lines 6 and 14). */
  capitalLossCarryover?: { shortTerm: number; longTerm: number };
  /**
   * Nonrecaptured net § 1231 losses from the five prior years (§ 1231(c)), by the year each arose, as positive
   * amounts: their total (up to this year's net § 1231 gain) is Form 4797 line 8, used oldest first, and that
   * much of the gain is ordinary income. A year more than five years back doesn't count.
   */
  nonrecaptured1231Losses?: Array<{ year: number; loss: number }>;
  /** Unreimbursed K–12 educator expenses (Schedule 1 line 11), per person, before the per-person cap. */
  educatorExpenses?: { primary?: number; spouse?: number };
  /** Student loan interest paid (Schedule 1 line 21 worksheet input). */
  studentLoanInterestPaid?: number;
  /** Who sent the Form 1098-E for that interest. */
  studentLoanLender?: { name: string; tin: string };

  /** Prior-year qualified business loss carryforward, as a positive amount (Form 8995 line 3). */
  priorYearQbiLoss?: number;
  /** The household's § 199A rentals rely on the Rev. Proc. 2019-38 safe harbor: residential and commercial
   *  enterprises are one Form 8995 / 8995-A row each, and the statement goes behind Schedule E. */
  rentalSafeHarbor?: boolean;
  /** Prior-year qualified REIT dividends and PTP (loss) carryforward, as a positive amount (Form 8995 line 7). */
  priorYearReitPtpLoss?: number;
  /** Federal income tax withheld on 1099-NEC / 1099-MISC / 1099-K (part of 1040 line 25b). */
  otherForm1099Withholding?: number;

  /** Present only on per-document views (see DocumentContext). */
  document?: DocumentContext;

  /** Round every computed line to whole dollars instead of keeping cents. */
  wholeDollars?: boolean;

  /** Estimated tax payments plus any overpayment applied from the prior year (1040 line 26). */
  estimatedTaxPayments?: number;
  /** When drawn as four equal quarterly payments (Forms 1040-ES), the amount of each. */
  estimatedPaymentsQuarterly?: number;

  // Deductions
  takesStandardDeduction: boolean;
  itemizedDeductionTotal: number | null;

  // Preparer
  preparerPtin: string | null;
}

/** A K-1's § 199A information (its statement): QBI, W-2 wages and UBIA in the owner's share. */
export interface K1Qbi {
  qbi: number; w2Wages: number; ubia: number; sstb: boolean;
  /** A rental entity's: how its rentals are a trade or business, and which (src/entity/rental-qbi.ts). */
  rental?: K1RentalQbi;
}

export interface K1RentalQbi {
  /** The Rev. Proc. 2019-38 safe harbor (the entity attaches its statement); otherwise a § 162 trade or business. */
  safeHarbor: boolean;
  /**
   * The entity's trades or businesses, in its totals: one, or a residential and a commercial rental real estate
   * enterprise, which the entity aggregates (Reg. 1.199A-4) and reports as one.
   */
  businesses: Array<{ name: string; qbi: number; w2Wages: number; ubia: number }>;
  /** The building the entity sold this year (its § 1231 gain or loss) was leased triple net, so it isn't QBI. */
  saleNotQbi?: true;
}
