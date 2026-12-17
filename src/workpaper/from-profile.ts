/**
 * src/workpaper/from-profile.ts: the reverse of profile.ts. Turn a Tax Workpaper Builder client profile
 * (best: the built one the skill writes to preparer/<scenario_id>_profile.json, whose ID numbers are
 * final) into one of our households, so the generator can file the return those client documents
 * support.
 *
 * What "the right return" means here: the documents as the skill's engine (calc.py) counts them, so our
 * lines through AGI and the payments tie to its answer key. Planted issues aren't fixed: a missing
 * document stays missing and a mismatch is counted the way the skill counts it. Where the skill leaves
 * out something the law counts (unemployment, K-1 guaranteed payments, the early withdrawal penalty,
 * broker withholding), our return counts it and `expectedDifferences` names the line. Anything in the
 * profile our model has no place for is listed in `notCarried`. Everything after AGI is ours alone.
 */
import { Faker, en } from "@faker-js/faker";
import type {
  CapitalAssetSale, Dependent, DistributionCode, Dividend1099, EducationStudent, FakeTaxpayer, FilingStatus, Interest1099,
  ItemizedDeductions, Marketplace1095A, OtherIncome8z, RentalProperty, Retirement1099R, ScheduleCBusiness, ScheduleK1, SSA1099,
  Unemployment1099G, W2Record,
} from "../faker/taxpayer";
import { sexFromRelationship } from "../faker/relationship";

export interface FromWorkpaper {
  taxpayer: FakeTaxpayer;
  /** Profile content our model has no place for (and whether it changes a line the skill checks). */
  notCarried: string[];
  /** Lines where our return counts something the skill's engine leaves out, so they won't tie. */
  expectedDifferences: string[];
  /** Planted issues in the profile, for the answer key (the return doesn't fix them). */
  plantedIssues: { id: string; category?: string; description?: string; expected_action?: string }[];
  /** Our Schedule C index → the profile's schedule_c id (for SchC.<id>.31). */
  scheduleCIds: string[];
}

const r2 = (n: unknown) => Math.round((Number(n) || 0) * 100) / 100;
const sum = (xs: number[]) => r2(xs.reduce((a, b) => a + b, 0));
/** 2025-04-15 → 04/15/2025 (blank stays blank). */
const mdy = (isoDate: string | undefined) => {
  const m = String(isoDate ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[2]}/${m[3]}/${m[1]}` : "";
};
const person = (owner: string | undefined): "primary" | "spouse" => (owner === "spouse" ? "spouse" : "primary");
const cityLine = (a: any) => [a?.city, [a?.state, a?.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
const fullAddress = (a: any) => [a?.street, cityLine(a)].filter(Boolean).join(", ");
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function hash(text: string) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/**
 * The lines a note names before its colon ("1040.8, 1040.9 and 1040.11: ..."): expected differences, and
 * not-carried items that change a line the skill checks, both start that way.
 */
export function linesNamed(notes: string[]): Set<string> {
  return new Set(notes.flatMap((n) => (/^(1040|Sch)/.test(n) ? n.split(":")[0].match(/\b(?:1040|Sch1|SchC)\.[A-Za-z0-9.]*[A-Za-z0-9]/g) ?? [] : [])));
}
/** "a, b and c" */
const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** MACRS GDS half-year percentages (Pub 946, Table A-1), as the skill uses. */
const MACRS_HY: Record<number, number[]> = {
  3: [33.33, 44.45, 14.81, 7.41],
  5: [20.0, 32.0, 19.2, 11.52, 11.52, 5.76],
  7: [14.29, 24.49, 17.49, 12.49, 8.93, 8.92, 8.93, 4.46],
  10: [10.0, 18.0, 14.4, 11.52, 9.22, 7.37, 6.55, 6.55, 6.56, 6.55, 3.28],
  15: [5.0, 9.5, 8.55, 7.7, 6.93, 6.23, 5.9, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 2.95],
};

/**
 * This year's depreciation on one of the profile's fixed assets, the way the skill computes it: straight
 * line, mid-month (27.5 or 39 years), or 200% declining balance, half-year (the MACRS table). Null when
 * the method isn't one of those.
 */
export function assetDepreciation(a: any, taxYear: number): number | null {
  const basis = r2((a.cost ?? 0) - (a.land ?? 0));
  const m = String(a.placed_in_service ?? "").match(/^(\d{4})-(\d{2})/);
  if (!m) return null;
  const year = Number(m[1]), month = Number(m[2]);
  if (year > taxYear) return 0;
  if (a.method === "SL" && a.convention === "MM") {
    const annual = basis / Number(a.life);
    let remaining = basis, amt = Math.min(annual * (12 - month + 0.5) / 12, remaining);
    for (let y = year; remaining > 0.005; y++) {
      if (y === taxYear) return r2(amt);
      remaining -= amt;
      amt = Math.min(annual, remaining);
    }
    return 0;
  }
  if (a.convention === "HY") {
    const table = MACRS_HY[Number(a.life)];
    if (!table) return null;
    const i = taxYear - year;
    return i < table.length ? r2(basis * table[i] / 100) : 0;
  }
  return null;
}

const RELATIONSHIPS: [RegExp, Dependent["relationship"]][] = [
  [/^(son|daughter|child)$/i, "Child"], [/^step/i, "Stepchild"], [/^foster/i, "Foster child"], [/^grand(son|daughter|child)/i, "Grandchild"],
  [/^(brother|sister|sibling|half)/i, "Sibling"], [/^niece/i, "Niece"], [/^nephew/i, "Nephew"], [/^(mother|father|parent)/i, "Parent"],
];
const RENTAL_TYPES: [RegExp, number][] = [
  [/single/i, 1], [/multi/i, 2], [/vacation|short/i, 3], [/commercial/i, 4], [/land/i, 5], [/royalt/i, 6], [/self/i, 7],
];
const CODES = new Set(["1", "2", "3", "4", "7", "C", "G", "Q"]);

export function fromWorkpaperProfile(p: any): FromWorkpaper {
  const notCarried: string[] = [];
  const expectedDifferences: string[] = [];
  const meta = p.meta ?? {};
  const taxYear = Number(meta.tax_year);
  if (!Number.isInteger(taxYear)) throw new Error("The profile has no meta.tax_year.");
  const scenario = String(meta.scenario_id ?? "WORKPAPER");
  const seed = hash(scenario) % 100000;
  const faker = new Faker({ locale: [en] });
  faker.seed(seed);
  const h = p.household ?? {};
  const fs: FilingStatus = h.filing_status === "S" ? "Single" : (h.filing_status as FilingStatus);
  if (!["Single", "MFJ", "MFS", "HOH", "QSS"].includes(fs)) throw new Error(`Unknown filing status "${h.filing_status}".`);
  const tp = h.taxpayer ?? {}, sp = h.spouse;
  const fullName = (x: any) => `${x?.first ?? ""} ${x?.last ?? ""}`.trim().toLowerCase();
  // A note's lines. With Social Security in the household, any change to income can move the taxable
  // part (line 6b), and with it lines 9 and 11.
  const hasSs = (p.ssa1099 ?? []).length > 0;
  const ORDER = ["Sch1.4", "Sch1.5", "Sch1.10", "1040.6b", "1040.8", "1040.9", "1040.10", "1040.11"];
  const on = (...keys: string[]) => {
    const all = new Set(keys);
    if (hasSs && keys.some((k) => /^1040\.(6b|8|9|1[01])$/.test(k))) ["1040.6b", "1040.9", "1040.11"].forEach((k) => all.add(k));
    return and(ORDER.filter((k) => all.has(k)));
  };

  // ---- people
  const dependents: Dependent[] = (h.dependents ?? []).map((d: any) => {
    const birthYear = Number(String(d.dob ?? "").slice(0, 4)) || taxYear - 10;
    const relationship = RELATIONSHIPS.find(([re]) => re.test(String(d.relationship ?? "")))?.[1] ?? "Other";
    const under17 = taxYear - birthYear < 17 && ["Child", "Stepchild", "Foster child", "Grandchild", "Sibling", "Niece", "Nephew"].includes(relationship);
    const sex = sexFromRelationship(String(d.relationship ?? ""));
    return {
      firstName: d.first, lastName: d.last, ssn: d.ssn ?? "", relationship, ...(sex ? { sex } : {}), birthYear, monthsInHome: 12,
      fullTimeStudent: !!d.student, ...(d.disabled ? { disabled: true } : {}), ...(d.itin ? { ssnValidForEmployment: false } : {}),
      qualifiesChildTaxCredit: under17, qualifiesOtherDependent: !under17,
    };
  });

  // ---- W-2s
  const w2Records: W2Record[] = (p.w2 ?? []).map((w: any) => {
    const st = (w.state ?? [])[0];
    if ((w.state ?? []).length > 1) notCarried.push(`${w.employer?.name} W-2: a second state (our W-2 has one); its withholding isn't on Schedule A`);
    const overtime = (w.box14 ?? []).find((b: any) => /overtime/i.test(b.label ?? ""));
    return {
      employerName: w.employer?.name ?? "", employerEin: w.employer?.ein ?? "", employerStreet: w.employer?.street ?? "",
      employerCity: w.employer?.city ?? "", employerState: w.employer?.state ?? "", employerZip: w.employer?.zip ?? "",
      wages: r2(w.box1), federalWithheld: r2(w.box2), socialSecurityWages: r2(w.box3), ssWithheld: r2(w.box4),
      medicareWages: r2(w.box5), medicareWithheld: r2(w.box6),
      stateWages: r2(st?.box16), stateWithheld: r2(st?.box17), stateCode: st?.state ?? "",
      employee: person(w.owner),
      ...(w.box12?.length ? { box12: w.box12.map((b: any) => ({ code: String(b.code), amount: r2(b.amount) })) } : {}),
      ...(w.box13 ? { retirementPlan: !!w.box13.retirement_plan } : {}),
      ...(w.box7 ? { socialSecurityTips: r2(w.box7) } : {}),
      ...(overtime ? { qualifiedOvertime: r2(overtime.amount) } : {}),
    };
  });

  // ---- interest and dividends, 1099s and broker composites
  const interest1099s: Interest1099[] = [];
  const dividend1099s: Dividend1099[] = [];
  let taxExempt = 0, foreignTax = 0;
  const otherIncome8z: OtherIncome8z[] = [];   // Schedule 1 line 8z, as the skill counts it
  const addInt = (payer: any, b: any, consolidated: boolean) => {
    if (!b || !(b.box1 || b.box2 || b.box3 || b.box4)) { taxExempt += r2(b?.box8); return; }
    interest1099s.push({ payerName: payer?.name ?? "", payerTin: payer?.tin ?? "", interestIncome: r2(b.box1),
      earlyWithdrawalPenalty: r2(b.box2), usSavingsBondInterest: r2(b.box3), ...(b.box4 ? { federalWithheld: r2(b.box4) } : {}),
      ...(consolidated ? { consolidated: true } : {}) });
    taxExempt += r2(b.box8);
  };
  const addDiv = (payer: any, b: any, consolidated: boolean) => {
    if (!b) return;
    taxExempt += r2(b.box12);
    foreignTax += r2(b.box7);
    if (!(b.box1a || b.box2a || b.box4)) return;
    dividend1099s.push({ payerName: payer?.name ?? "", payerTin: payer?.tin ?? "", ordinaryDividends: r2(b.box1a),
      qualifiedDividends: r2(b.box1b), totalCapitalGain: r2(b.box2a), ...(b.box4 ? { federalWithheld: r2(b.box4) } : {}),
      ...(consolidated ? { consolidated: true } : {}) });
  };
  for (const d of p.f1099_int ?? []) addInt(d.payer, d, false);
  for (const d of p.f1099_div ?? []) addDiv(d.payer, d, false);
  if ((p.f1099_int ?? []).some((d: any) => d.box2) || (p.brokerage ?? []).some((b: any) => b.int?.box2))
    expectedDifferences.push(`${on("1040.10", "1040.11")}: the early withdrawal penalty (1099-INT box 2) is deducted on Schedule 1 line 18; the skill doesn't deduct it`);

  const capitalSales: CapitalAssetSale[] = [];
  let brokerWithholding = 0;
  for (const b of p.brokerage ?? []) {
    addInt(b.broker, b.int, true);
    addDiv(b.broker, b.div, true);
    brokerWithholding += r2(b.int?.box4) + r2(b.div?.box4);
    if (b.misc?.box3) otherIncome8z.push({ description: "Other income (1099-MISC)", amount: r2(b.misc.box3), recipient: person(b.owner), payerName: b.broker?.name ?? "", payerTin: b.broker?.tin ?? "" });
    if (b.misc?.box8) otherIncome8z.push({ description: "Substitute payments (1099-MISC)", amount: r2(b.misc.box8), recipient: person(b.owner), payerName: b.broker?.name ?? "", payerTin: b.broker?.tin ?? "" });
    for (const s of b.sales ?? []) {
      const reported = s.basis !== null && s.basis !== undefined && s.covered !== false;
      capitalSales.push({
        owner: person(b.owner), brokerName: b.broker?.name ?? "", brokerTin: b.broker?.tin ?? "",
        description: `${s.qty} sh ${s.desc}`, dateAcquired: mdy(s.acquired) || "VARIOUS", dateSold: mdy(s.sold),
        proceeds: r2(s.proceeds), costBasis: r2(s.basis ?? s.basis_per_client), term: s.term === "LT" ? "long" : "short",
        reporting: reported ? "basisReported" : "basisNotReported",
        ...(s.wash ? { washSaleDisallowed: r2(s.wash) } : {}), consolidated: true,
        ...(b.account ? { account: String(b.account) } : {}), ...(s.cusip ? { cusip: s.cusip } : {}), ...(s.qty ? { quantity: Number(s.qty) } : {}),
      });
    }
    if (b.synthetic && !(b.sales ?? []).length) notCarried.push(`${b.broker?.name}: a "synthetic" composite that hasn't been built; use the built profile (preparer/<id>_profile.json) so the sales are there`);
  }
  if (brokerWithholding) expectedDifferences.push(`1040.25b: ${money(brokerWithholding)} withheld on broker statements counts on line 25b; the skill leaves it out`);
  for (const d of p.f1099_misc ?? []) {
    if (d.box3) otherIncome8z.push({ description: "Other income (1099-MISC)", amount: r2(d.box3), recipient: person(d.owner), payerName: d.payer?.name ?? "", payerTin: d.payer?.tin ?? "" });
  }
  if (taxExempt) notCarried.push(`${hasSs ? `${on("1040.6b")}: t` : "T"}ax-exempt interest (line 2a): ${money(r2(taxExempt))}; our model has no input for it, which can change taxable Social Security`);
  if (foreignTax) notCarried.push(`Foreign tax paid on 1099-DIV (box 7): ${money(r2(foreignTax))}; no foreign tax credit is claimed (after AGI)`);
  const rentsMisc = sum((p.f1099_misc ?? []).map((d: any) => r2(d.box1)));
  if (rentsMisc) notCarried.push(`1099-MISC box 1 rents (${money(rentsMisc)}): the skill doesn't count them either; report them on a rental if they belong there`);

  // ---- retirement, Social Security, unemployment
  const retirement1099Rs: Retirement1099R[] = [];
  for (const [i, d] of (p.f1099_r ?? []).entries()) {
    const code = String(d.box7 ?? "7").charAt(0).toUpperCase();
    if (!CODES.has(code)) { notCarried.push(`1099-R ${d.id ?? i + 1} (${d.payer?.name}): distribution code ${d.box7} isn't modelled; filed as code 7`); }
    const rollover = code === "G" || code === "H";
    retirement1099Rs.push({
      recipient: person(d.owner), payerName: d.payer?.name ?? "", payerTin: d.payer?.tin ?? "",
      payerStreet: d.payer?.street ?? "", payerCity: cityLine(d.payer), accountNumber: d.account ? String(d.account) : undefined,
      grossDistribution: r2(d.box1),
      // The skill counts box 1 when the taxable amount isn't determined, and nothing for a rollover.
      taxableAmount: rollover ? 0 : d.box2b_not_determined ? r2(d.box1) : r2(d.box2a),
      taxableAmountNotDetermined: !!d.box2b_not_determined, totalDistribution: !!d.box2b_total_dist,
      federalWithheld: r2(d.box4), distributionCode: (CODES.has(code) ? (code === "H" ? "G" : code) : "7") as DistributionCode,
      iraSepSimple: !!d.ira_sep_simple,
    });
  }
  const ssa1099s: SSA1099[] = (p.ssa1099 ?? []).map((d: any) => ({
    recipient: person(d.owner), benefitsPaid: r2(d.box3 ?? d.box5), benefitsRepaid: r2(d.box4), netBenefits: r2(d.box5),
    federalWithheld: r2(d.box6), ...(d.medicare_b ? { medicarePremiums: r2(d.medicare_b) } : {}),
  }));
  const unemployment1099Gs: Unemployment1099G[] = (p.f1099_g ?? []).filter((g: any) => g.box1 || g.box4).map((g: any) => ({
    recipient: person(g.owner), payerName: g.payer?.name ?? "", payerTin: g.payer?.tin ?? "",
    compensation: r2(g.box1), repaidThisYear: 0, federalWithheld: r2(g.box4),
  }));
  if (unemployment1099Gs.some((g) => g.compensation))
    expectedDifferences.push(`${on("1040.8", "1040.9", "1040.11")}: unemployment (1099-G box 1) is income on Schedule 1 line 7; the skill doesn't count it`);
  // State refund: the skill's tax benefit rule, from prior_year.
  const py = p.prior_year ?? {};
  let taxableRefund = 0;
  for (const g of p.f1099_g ?? []) {
    if (!g.box2 || !py.itemized) continue;
    const salt = Object.values(py.salt_paid ?? {}).reduce((a: number, b: any) => a + (Number(b) || 0), 0);
    const cap = Number(py.salt_cap ?? 10000);
    taxableRefund += Math.max(0, Math.min(salt, cap) - Math.min(salt - g.box2, cap));
  }
  if (taxableRefund) notCarried.push(`${on("1040.8", "1040.9", "1040.11")}: taxable state refund (Schedule 1 line 1): ${money(r2(taxableRefund))} under the skill's tax benefit rule; our model has no input for it, so lines 8, 9 and 11 come out short by that much`);

  // ---- fixed assets
  const depBy = new Map<string, number>();
  for (const a of p.fixed_assets ?? []) {
    const dep = assetDepreciation(a, taxYear);
    if (dep === null) { notCarried.push(`Fixed asset ${a.id} (${a.desc}): ${a.method}/${a.convention} isn't a method the skill supports; no depreciation taken`); continue; }
    depBy.set(a.id, dep);
  }
  const assetDep = (ids: string[] | undefined) => sum((ids ?? []).map((x) => depBy.get(x) ?? 0));
  if ((p.fixed_assets ?? []).length) notCarried.push("Fixed assets: the depreciation on Schedules C and E matches the skill's schedule, but our depreciation statements list assets of their own");

  // ---- royalties (Schedule E, or Schedule C other income)
  const miscById = new Map<string, any>((p.f1099_misc ?? []).map((m: any) => [m.id, m]));
  const royaltyToC = new Map<string, number>();
  const royaltyColumns: RentalProperty[] = [];
  for (const ro of p.royalties ?? []) {
    const src = miscById.get(ro.source);
    const amount = r2(src?.box2);
    if (/Schedule C/.test(ro.treatment ?? "")) {
      const target = ro.schedule_c ?? (p.schedule_c ?? []).find((s: any) => s.owner === ro.owner)?.id;
      royaltyToC.set(target, r2((royaltyToC.get(target) ?? 0) + amount));
      continue;
    }
    royaltyColumns.push({
      address: ro.description || src?.payer?.name || "Royalties", propertyType: 6, fairRentalDays: 0, personalUseDays: 0,
      qualifiedJointVenture: false, owner: ro.owner === "joint" ? "joint" : person(ro.owner), rents: 0, royalties: amount,
      expenses: ro.expenses ? { other: r2(ro.expenses) } : {},
    });
  }

  // ---- Schedule C
  const scheduleCIds: string[] = [];
  const scheduleCs: ScheduleCBusiness[] = (p.schedule_c ?? []).map((sc: any) => {
    scheduleCIds.push(sc.id);
    const e = sc.expenses ?? {};
    const other = (e.other ?? []).map((o: any) => ({ description: o.desc, amount: r2(o.amount) }));
    const receipts = sum((sc.receipts_detail ?? []).map((x: any) => r2(x.amount))) || r2(sc.gross_receipts_books);
    const v = sc.vehicle;
    const b: ScheduleCBusiness = {
      owner: person(sc.owner), principalBusiness: sc.principal_business ?? "", businessCode: String(sc.naics ?? ""),
      businessName: sc.business_name ?? "", ein: sc.ein ?? "", accountingMethod: /accrual/i.test(sc.method ?? "") ? "Accrual" : "Cash",
      materiallyParticipated: sc.material_participation !== false,
      grossReceipts: receipts, returnsAllowances: r2(sc.returns), costOfGoodsSold: r2(sc.cogs),
      otherIncome: r2(r2(sc.other_income) + (royaltyToC.get(sc.id) ?? 0)),
      expenses: {
        advertising: r2(e.advertising), contractLabor: r2(e.contract_labor), insurance: r2(e.insurance),
        legalProfessional: r2(e.legal_professional), officeExpense: r2(e.office), supplies: r2(e.supplies), travel: r2(e.travel),
        mealsTotal: r2(e.meals_total), utilities: r2(e.utilities), repairs: r2(e.repairs), taxesLicenses: r2(e.taxes_licenses),
        wages: r2(e.wages), rentOther: r2(e.rent_other), depreciation: assetDep(sc.assets),
        otherExpenses: sum(other.map((o: any) => o.amount)), ...(other.length ? { otherExpenseItems: other } : {}),
      },
      ...(e.contract_labor ? { paid1099Payments: true } : {}),
    };
    if (v?.method === "standard") {
      const miles = Number(v.business_miles) || 0;
      // 2026's mid-year rate change: the skill splits evenly when the profile doesn't say.
      const before = v.business_miles_before_change ?? (taxYear === 2026 ? Math.round(miles / 2) : undefined);
      b.vehicle = { businessMiles: miles, commutingMiles: Number(v.commute_miles) || 0, otherMiles: Number(v.other_miles) || 0,
        placedInService: mdy(v.placed_in_service), parkingTolls: 0, ...(before !== undefined && taxYear >= 2026 ? { businessMilesSecondHalf: miles - before } : {}) };
    } else if (v) notCarried.push(`${sc.business_name}: vehicle method "${v.method}" (only the standard mileage rate is modelled)`);
    if (sc.home_office?.method === "simplified") { b.homeOfficeSqFt = Number(sc.home_office.sq_ft) || 0; b.homeTotalSqFt = Number(sc.home_office.home_sq_ft) || 0; }
    return b;
  });
  for (const n of p.f1099_nec ?? []) {
    if (!n.schedule_c) notCarried.push(`1099-NEC ${n.id} (${n.payer?.name}, ${money(r2(n.box1))}) isn't tied to a Schedule C; neither the skill nor this return counts it`);
  }

  // ---- rentals
  const rentals: RentalProperty[] = (p.rentals ?? []).map((re: any) => {
    const e = re.expenses ?? {};
    return {
      address: re.address ?? "", propertyType: RENTAL_TYPES.find(([rx]) => rx.test(`${re.type ?? ""} ${re.type_desc ?? ""}`))?.[1] ?? 1,
      fairRentalDays: Number(re.fair_rental_days) || 0, personalUseDays: Number(re.personal_use_days) || 0,
      qualifiedJointVenture: !!re.qjv, activeParticipation: !!re.active_participation,
      owner: re.owner === "joint" ? "joint" : person(re.owner), priorYearUnallowedLoss: r2(re.prior_suspended_loss),
      rents: r2(re.rents), royalties: 0,
      expenses: {
        insurance: r2(e.insurance), managementFees: r2(e.management_fees), mortgageInterest: r2(e.mortgage_interest),
        repairs: r2(e.repairs), taxes: r2(e.taxes), utilities: r2(e.utilities), depreciation: assetDep(re.assets),
        other: sum((e.other ?? []).map((o: any) => r2(o.amount))),
      },
    };
  });

  // ---- Schedules K-1
  const coded = (k: any, box: string, code: string) =>
    sum(((k.coded ?? {})[box] ?? []).filter((x: any) => x.code === code).map((x: any) => r2(x.amount)));
  const k1s: ScheduleK1[] = (p.k1 ?? []).map((k: any) => {
    const bx = k.boxes ?? {};
    const n = (b: string) => r2(bx[b]);
    const form = k.form;
    const sec = k.statement?.sec199a?.[0];
    const base = {
      owner: person(k.owner), entityName: k.entity?.name ?? "", ein: k.entity?.ein ?? "", entityAddress: fullAddress(k.entity),
      materialParticipation: !k.passive, activeParticipation: !k.passive,
      // A PTP's § 199A line is PTP income (Form 8995 line 6), not a trade or business's QBI.
      ...(sec?.ptp ? { ptp: true } : sec ? { qbi: { qbi: r2(sec.ordinary ?? 0) + r2(sec.rental ?? 0), w2Wages: r2(sec.w2_wages), ubia: r2(sec.ubia), sstb: !!sec.sstb } } : {}),
    };
    // A building the entity sold: Form 4797 Part I, then Schedule D lines 11 and 19 (a gain) or Schedule 1 line 4
    // (a loss, after Form 8582 for a passive rental), which the skill doesn't fill.
    const s1231 = form === "1065" ? n("10") : form === "1120S" ? n("9") : 0;
    const u1250 = form === "1065" ? n("9c") : n("8c");
    const gains = s1231 ? { section1231Gain: s1231, ...(u1250 ? { unrecaptured1250Gain: u1250 } : {}) } : {};
    const box = form === "1065" ? "1065 box 10" : "1120-S box 9";
    if (s1231 > 0) expectedDifferences.push(`${on("1040.7", "1040.9", "1040.11")}: K-1 net section 1231 gain (${box}) goes through Form 4797 to Schedule D line 11; the skill leaves it out`);
    if (s1231 < 0) expectedDifferences.push(`${on("Sch1.4", "Sch1.10", "1040.8", "1040.9", "1040.11")}: K-1 net section 1231 loss (${box}) goes through Form 4797 (line 18b) to Schedule 1 line 4, limited by Form 8582 when passive; the skill leaves it out`);
    if (form === "1065") {
      if (n("4c") || n("4a")) expectedDifferences.push(`${on("Sch1.5", "1040.8", "1040.9", "1040.10", "1040.11")}: K-1 guaranteed payments (1065 box 4) are on Schedule E, and self-employment tax on them is deducted on Schedule 1 line 15; the skill leaves them out`);
      else if (coded(k, "14", "A")) expectedDifferences.push(`${on("1040.10", "1040.11")}: half the self-employment tax on K-1 self-employment earnings (1065 box 14, code A) is deducted on Schedule 1 line 15; the skill doesn't compute it`);
      // PTP units sold: the § 751 gain (box 20, code AB) and the sales schedule aren't tied back to the 1099-B sale.
      if (coded(k, "20", "AB")) notCarried.push(`${on("1040.7", "1040.8", "1040.9", "1040.11")}: ${k.entity?.name} K-1 box 20, code AB, section 751 gain on units sold (${money(coded(k, "20", "AB"))}): not tied to the 1099-B sale, so there's no Form 4797 line 10 gain or Form 8949 code B adjustment`);
      return { ...base, type: "partnership", ownershipPct: Number(k.profit_pct) || 0, generalPartner: k.partner_type === "general",
        ordinaryIncome: n("1"), rentalRealEstate: n("2"), guaranteedPayments: n("4c") || n("4a"), interest: n("5"),
        ordinaryDividends: n("6a"), qualifiedDividends: n("6b"), shortTermGain: n("8"), longTermGain: n("9a"), ...gains,
        charitableCash: coded(k, "13", "A"), investmentInterest: coded(k, "13", "H"), selfEmploymentEarnings: coded(k, "14", "A"),
        distributions: coded(k, "19", "A"), foreignTaxPaid: n("21"),
        ...(k.capital ? { capitalAccount: { beginning: r2(k.capital.beginning), contributed: r2(k.capital.contributed),
          currentYear: r2(k.capital.current_year), ...(r2(k.capital.other) ? { other: r2(k.capital.other) } : {}), withdrawals: r2(k.capital.withdrawals), ending: r2(k.capital.ending) } } : {}),
        ...(k.liabilities ? { liabilities: { nonrecourse: r2(k.liabilities.nonrecourse), qualifiedNonrecourse: r2(k.liabilities.qualified_nonrecourse),
          recourse: r2(k.liabilities.recourse) } } : {}),
      };
    }
    if (form === "1120S") {
      return { ...base, type: "sCorp", ownershipPct: Number(k.pct) || 0,
        ordinaryIncome: n("1"), rentalRealEstate: n("2"), guaranteedPayments: 0, interest: n("4"),
        ordinaryDividends: n("5a"), qualifiedDividends: n("5b"), shortTermGain: n("7"), longTermGain: n("8a"), ...gains,
        charitableCash: coded(k, "12", "A"), investmentInterest: coded(k, "12", "H"), selfEmploymentEarnings: 0,
        distributions: coded(k, "16", "D"), foreignTaxPaid: 0 };
    }
    if (n("5")) notCarried.push(`${on("Sch1.5", "1040.8", "1040.9", "1040.11")}: ${k.entity?.name} K-1 (1041) box 5, other portfolio income (${money(n("5"))}): no input for it; Schedule E comes out short by that much`);
    if (n("7")) expectedDifferences.push(`${on("Sch1.5", "1040.8", "1040.9", "1040.11")}: estate/trust K-1 rental income (1041 box 7) is on Schedule E; the skill leaves it out`);
    return { ...base, type: "trust", ownershipPct: 0,
      ordinaryIncome: n("6"), rentalRealEstate: n("7"), guaranteedPayments: 0, interest: n("1"),
      ordinaryDividends: n("2a"), qualifiedDividends: n("2b"), shortTermGain: n("3"), longTermGain: n("4a"),
      charitableCash: 0, investmentInterest: 0, selfEmploymentEarnings: 0, distributions: 0, foreignTaxPaid: 0 };
  });
  for (const k of p.k1 ?? []) {
    const exempt = coded(k, k.form === "1065" ? "18" : k.form === "1120S" ? "16" : "14", "A");
    if (exempt) taxExempt += exempt;
  }

  // ---- education, student loans, Marketplace
  const people = [
    { who: "primary" as const, name: fullName(tp) }, ...(sp ? [{ who: "spouse" as const, name: fullName(sp) }] : []),
    ...dependents.map((d, i) => ({ who: i, name: `${d.firstName} ${d.lastName}`.toLowerCase() })),
  ];
  const students: EducationStudent[] = [];
  for (const t of p.f1098_t ?? []) {
    const match = people.find((x) => x.name === String(t.student ?? "").trim().toLowerCase())
      ?? (t.owner === "spouse" ? people.find((x) => x.who === "spouse") : undefined);
    if (!match) { notCarried.push(`1098-T ${t.id}: student "${t.student}" isn't in the household; no education credit`); continue; }
    students.push({
      student: match.who, institution: { name: t.filer?.name ?? "", street: t.filer?.street ?? "", city: cityLine(t.filer), ein: t.filer?.tin ?? "" },
      tuitionPaid: r2(t.box1), scholarships: r2(t.box5), halfTime: t.box8_half_time !== false, graduate: !!t.box9_grad,
      completedFirst4Years: !!t.box9_grad, aotcPriorYears: 0,
    });
  }
  if (students.length) notCarried.push("Education credits: the profile doesn't say how many years the American opportunity credit was claimed before; this return assumes none (graduate students get the lifetime learning credit)");
  const studentLoanInterestPaid = sum((p.f1098_e ?? []).map((x: any) => r2(x.box1)));
  const lender = (p.f1098_e ?? [])[0]?.lender;
  const marketplace1095As: Marketplace1095A[] = [];
  for (const a of p.f1095_a ?? []) {
    const months = a.months ?? [];
    if (months.length !== 12) { notCarried.push(`1095-A ${a.marketplace_id}: ${months.length} months of coverage (our model is a whole-year policy); no premium tax credit`); continue; }
    const varies = ["premium", "slcsp", "aptc"].some((k) => new Set(months.map((m: any) => r2(m[k]))).size > 1);
    if (varies) notCarried.push(`1095-A ${a.marketplace_id}: monthly amounts vary; Form 8962 uses the annual totals`);
    marketplace1095As.push({ marketplaceId: a.marketplace_id ?? "", policyNumber: a.policy_number ?? "", issuer: a.issuer ?? "",
      annualPremium: sum(months.map((m: any) => r2(m.premium))), annualSlcsp: sum(months.map((m: any) => r2(m.slcsp))),
      annualAdvancePayments: sum(months.map((m: any) => r2(m.aptc))) });
  }

  // ---- Schedule A inputs: the home's Form 1098 and state taxes (the return itemizes only when it's larger)
  const homes = (p.f1098 ?? []).filter((x: any) => x.use === "primary_residence" || x.use === "second_home");
  const stateEstimates = sum((p.estimated_payments?.state ?? []).filter((e: any) => String(e.date ?? "").startsWith(String(taxYear))).map((e: any) => r2(e.amount)));
  const stateWithheld = sum(w2Records.map((w) => w.stateWithheld));
  let itemized: ItemizedDeductions | undefined;
  if (homes.length || stateEstimates) {
    itemized = {
      ...(homes.length ? { mortgageInterest1098: sum(homes.map((x: any) => r2(x.box1))), realEstateTax: sum(homes.map((x: any) => r2(x.box10))),
        ...(sum(homes.map((x: any) => r2(x.box6))) ? { mortgagePoints: sum(homes.map((x: any) => r2(x.box6))) } : {}),
        ...(taxYear >= 2026 && sum(homes.map((x: any) => r2(x.box5))) ? { mortgageInsurancePremiums: sum(homes.map((x: any) => r2(x.box5))) } : {}) } : {}),
      ...(stateEstimates ? { stateLocalTax: { kind: "income" as const, amount: r2(stateWithheld + stateEstimates) } } : {}),
    };
  }

  // ---- payments, carryovers
  const federal = (p.estimated_payments?.federal ?? []).filter((e: any) => Number(e.applied_year ?? taxYear) === taxYear);
  const estimated = sum(federal.map((e: any) => r2(e.amount)));
  const quarterly = federal.length === 4 && new Set(federal.map((e: any) => r2(e.amount))).size === 1 ? r2(federal[0].amount) : undefined;
  const otherWithholding = sum([...(p.f1099_nec ?? []), ...(p.f1099_misc ?? [])].map((d: any) => r2(d.box4)));
  const carry = py.capital_loss_carryover;

  // ---- child and dependent care (Form 2441)
  const dc = p.dependent_care;
  const dependentCare = dc && ((dc.providers ?? []).length || (dc.expenses ?? []).length) ? {
    providers: (dc.providers ?? []).map((x: any) => ({
      name: x.name ?? "", street: x.street ?? "", city: [x.city, [x.state, x.zip].filter(Boolean).join(" ")].filter(Boolean).join(", "),
      tin: x.ein ?? x.ssn ?? x.tin ?? "", amountPaid: r2(x.amount_paid), ...(x.household_employee ? { householdEmployee: true } : {}),
    })),
    expenses: (dc.expenses ?? []).filter((e: any) => dependents[e.dependent]).map((e: any) => ({ dependentIndex: Number(e.dependent), amount: r2(e.amount) })),
    ...(r2(dc.prior_year_paid) ? { priorYearExpensesPaid: r2(dc.prior_year_paid) } : {}),
  } : undefined;

  // ---- what the skill has that the return doesn't use
  if ((p.closing_statements ?? []).length) notCarried.push("Settlement statements (closing_statements): documents only; nothing on the return comes from them");

  const routing = (() => {
    const base = `${faker.helpers.arrayElement(["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "21", "22", "23", "24", "25", "26", "27", "28", "29", "30", "31", "32"])}${faker.string.numeric(6)}`;
    const d = base.split("").map(Number);
    const check = (10 - ((3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5])) % 10)) % 10;
    return base + check;
  })();

  const totalInterest = sum(interest1099s.map((x) => x.interestIncome + x.usSavingsBondInterest));
  const taxpayer: FakeTaxpayer = {
    seed, taxYear,
    firstName: tp.first ?? "", middleInitial: String(tp.middle ?? "").charAt(0), lastName: tp.last ?? "",
    ssn: tp.ssn ?? "", dateOfBirth: mdy(tp.dob), occupation: tp.occupation ?? "", phone: `(${faker.number.int({ min: 201, max: 989 })}) ${faker.number.int({ min: 200, max: 999 })}-${faker.string.numeric(4)}`,
    ...(tp.itin ? { ssnValidForEmployment: false } : {}),
    streetAddress: h.address?.street ?? "", aptNumber: null, city: h.address?.city ?? "", state: h.address?.state ?? "", zipCode: String(h.address?.zip ?? ""),
    filingStatus: fs,
    spouseFirstName: sp?.first ?? null, spouseLastName: sp?.last ?? null, spouseSSN: sp?.ssn ?? null,
    ...(sp?.itin ? { spouseSsnValidForEmployment: false } : {}),
    spouseDateOfBirth: sp ? mdy(sp.dob) : null, spouseOccupation: sp?.occupation ?? null,
    dependents,
    routingNumber: routing, accountNumber: faker.string.numeric(10), accountType: "Checking",
    w2Records, interest1099s, dividend1099s,
    totalWages: sum(w2Records.map((w) => w.wages)), totalInterest,
    totalDividends: sum(dividend1099s.map((d) => d.ordinaryDividends)), totalQualifiedDividends: sum(dividend1099s.map((d) => d.qualifiedDividends)),
    businessIncome: null, rentalIncome: null, capitalGains: null, socialSecurityBenefits: null,
    takesStandardDeduction: !itemized, itemizedDeductionTotal: null, preparerPtin: null,
    ...(scheduleCs.length ? { scheduleCs } : {}),
    ...(capitalSales.length ? { capitalSales } : {}),
    ...(rentals.length || royaltyColumns.length ? { rentals: [...rentals, ...royaltyColumns] } : {}),
    ...(k1s.length ? { k1s } : {}),
    ...(dependentCare ? { dependentCare } : {}),
    ...(retirement1099Rs.length ? { retirement1099Rs } : {}),
    ...(ssa1099s.length ? { ssa1099s } : {}),
    ...(unemployment1099Gs.length ? { unemployment1099Gs } : {}),
    ...(students.length ? { education: { students } } : {}),
    ...(studentLoanInterestPaid ? { studentLoanInterestPaid, studentLoanLender: { name: lender?.name ?? "", tin: lender?.tin ?? "" } } : {}),
    ...(marketplace1095As.length ? { marketplace1095As } : {}),
    ...(itemized ? { itemized } : {}),
    ...(estimated ? { estimatedTaxPayments: estimated, ...(quarterly ? { estimatedPaymentsQuarterly: quarterly } : {}) } : {}),
    ...(otherIncome8z.length ? { otherIncome8z } : {}),
    ...(otherWithholding ? { otherForm1099Withholding: otherWithholding } : {}),
    ...(carry && (carry.st || carry.lt) ? { capitalLossCarryover: { shortTerm: r2(carry.st), longTerm: r2(carry.lt) } } : {}),
    // By year ({ "2022": 1234.56 }); a bare total is taken as last year's.
    ...(py.nonrecaptured_1231_losses ? { nonrecaptured1231Losses: typeof py.nonrecaptured_1231_losses === "number"
      ? [{ year: taxYear - 1, loss: r2(py.nonrecaptured_1231_losses) }]
      : Object.entries(py.nonrecaptured_1231_losses).map(([y, v]) => ({ year: Number(y), loss: r2(v as number) })) } : {}),
  };
  const misapplied = (p.estimated_payments?.federal ?? []).length - federal.length;
  if (misapplied) notCarried.push(`${misapplied} federal estimated payment(s) applied to another year: left off line 26, as the skill does`);

  const plantedIssues = (p.planted_issues ?? []).map((x: any) => ({ id: x.id, category: x.category, description: x.description, expected_action: x.expected_action }));
  return { taxpayer, notCarried, expectedDifferences: [...new Set(expectedDifferences)], plantedIssues, scheduleCIds };
}
