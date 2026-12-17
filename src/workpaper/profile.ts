/**
 * src/workpaper/profile.ts: turn a generated return's household into a client profile for the Tax
 * Workpaper Builder skill (Blue J's build-workpaper-packet, kept outside this repo). The skill then builds
 * the client documents, an Excel tie-out workpaper and its own answer key for the same household, so a
 * review workflow gets three matching pieces: source documents, a workpaper and our return.
 *
 * The household comes from an answer key's households[].taxpayer and the expected amounts from
 * households[].return. `return_targets` holds our lines in the skill's line keys; its build checks
 * each one ("Return target" findings), and compareWithSkill() lines its answer key up with ours.
 *
 * The skill computes income through AGI only, and its profile has no place for some of our inputs
 * (HSA, Schedule A, dependent care and others). Those are listed in `notCarried` (and in meta.notes),
 * but every target is still set: a line they change shows up as a "Return target" error in the skill's
 * findings and as DIFFERS in --compare, which is the point of the cross-check.
 */
import type { FakeTaxpayer } from "../faker/taxpayer";
import { relationshipLabel } from "../faker/relationship";
import { isValidEin, isValidSsn } from "../faker/tin";
import { stableHash } from "../faker/extras";

type Owner = "taxpayer" | "spouse" | "joint";
export interface WorkpaperProfile { profile: Record<string, any>; notCarried: string[] }

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const money = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(r2(n)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const iso = (mdy: string | null | undefined) => {
  const m = String(mdy ?? "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1]}-${m[2]}` : "";
};
/** A child's birth date: the household has only the birth year, so the month and day come from the SSN (the same every run). */
const childDob = (d: { ssn: string; birthYear: number }) => {
  const h = stableHash(`${d.ssn}:dob`);
  return `${d.birthYear}-${String(1 + (h % 12)).padStart(2, "0")}-${String(1 + (Math.floor(h / 12) % 28)).padStart(2, "0")}`;
};
const owner = (who: string | undefined): Owner => (who === "spouse" ? "spouse" : who === "joint" ? "joint" : "taxpayer");
const id = (prefix: string, i: number) => `${prefix}-${String(i + 1).padStart(2, "0")}`;

/** "Street, City, ST 12345" (or "City, ST 12345" with the street given apart) → address parts. */
function splitAddress(text: string, street = ""): { street: string; city: string; state: string; zip: string } {
  const m = text.match(/^(?:(.*),\s*)?([^,]+),\s*([A-Z]{2})\s+([\d-]+)\s*$/);
  if (!m) return { street: street || text, city: "", state: "", zip: "" };
  return { street: street || (m[1] ?? "").trim(), city: m[2].trim(), state: m[3], zip: m[4] };
}

/** Payers in our model without an address (1099-INT/DIV, 1098-E lenders) get a stable PO box in the household's city. */
function poBox(name: string, t: FakeTaxpayer) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { street: `PO Box ${1000 + (h % 9000)}`, city: t.city, state: t.state, zip: t.zipCode };
}

/** A stable number from a string (issuer details we have to make up stay the same run to run). */
function hash(text: string) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}
/** A made-up EIN that passes the skill's format rules (so it keeps it). */
export const madeUpEin = (text: string) => {
  const h = hash(text);
  return `${[20, 26, 27, 45, 46, 47, 81, 82, 83, 84, 85, 86, 87, 88][h % 14]}-${String(1000000 + (h % 8999999)).padStart(7, "0")}`;
};

const RENTAL_TYPES: Record<number, string> = {
  1: "Single family residence", 2: "Multi-family residence", 3: "Vacation/short-term rental", 4: "Commercial",
  5: "Land", 6: "Royalties", 7: "Self-rental", 8: "Other",
};

/** Our Schedule C expense lines that the skill's profile has no field for go to its "other" list. */
const SC_OTHER_LINES: [string, string][] = [
  ["10", "Commissions and fees"], ["12", "Depletion"], ["13", "Depreciation (per depreciation schedule)"],
  ["14", "Employee benefit programs"], ["16a", "Mortgage interest (business property)"], ["16b", "Other interest"],
  ["19", "Pension and profit-sharing plans"], ["20a", "Rent: vehicles, machinery and equipment"],
];
const RENTAL_OTHER: [string, string][] = [
  ["advertising", "Advertising"], ["autoTravel", "Auto and travel"], ["cleaningMaintenance", "Cleaning and maintenance"],
  ["commissions", "Commissions"], ["legalProfessional", "Legal and professional fees"], ["otherInterest", "Other interest"],
  ["supplies", "Supplies"], ["other", "Other"],
];

export function toWorkpaperProfile(t: FakeTaxpayer, ret: any, opts: { sourceFile?: string } = {}): WorkpaperProfile {
  const notCarried: string[] = [];
  const year = t.taxYear;
  const mfj = t.filingStatus === "MFJ";
  const personName = (who: "primary" | "spouse" | number) =>
    who === "primary" ? `${t.firstName} ${t.lastName}`
      : who === "spouse" ? `${t.spouseFirstName} ${t.spouseLastName}`
        : `${t.dependents[who]?.firstName} ${t.dependents[who]?.lastName}`;

  // ---- household
  const household: Record<string, any> = {
    filing_status: t.filingStatus === "Single" ? "S" : t.filingStatus,
    address: { street: t.streetAddress + (t.aptNumber ? ` ${t.aptNumber}` : ""), city: t.city, state: t.state, zip: t.zipCode },
    taxpayer: { first: t.firstName, middle: t.middleInitial ?? "", last: t.lastName, ssn: t.ssn, dob: iso(t.dateOfBirth), occupation: t.occupation },
    dependents: t.dependents.map((d) => ({
      first: d.firstName, last: d.lastName, ssn: d.ssn, dob: childDob(d),
      relationship: relationshipLabel(d), student: !!d.fullTimeStudent, ...(d.disabled ? { disabled: true } : {}),
    })),
  };
  if (t.spouseFirstName) {
    household.spouse = { first: t.spouseFirstName, middle: "", last: t.spouseLastName, ssn: t.spouseSSN,
      dob: iso(t.spouseDateOfBirth), occupation: t.spouseOccupation ?? "" };
  }

  // ---- W-2s
  const w2 = t.w2Records.map((w, i) => {
    const box12 = (w.box12 ?? []).slice(0, 4);
    const box14 = w.qualifiedOvertime ? [{ label: "OVERTIME", amount: r2(w.qualifiedOvertime) }] : [];
    return {
      id: id("W2", i), owner: owner(w.employee),
      employer: { name: w.employerName, ein: w.employerEin, street: w.employerStreet, city: w.employerCity, state: w.employerState, zip: w.employerZip },
      control: `${String(t.seed).padStart(4, "0")}-${i + 1}`,
      box1: r2(w.wages), box2: r2(w.federalWithheld), box3: r2(w.socialSecurityWages), box4: r2(w.ssWithheld),
      box5: r2(w.medicareWages), box6: r2(w.medicareWithheld), ...(w.socialSecurityTips ? { box7: r2(w.socialSecurityTips) } : {}),
      box12, box13: { statutory: false, retirement_plan: w.retirementPlan ?? box12.some((b) => /^(D|E|F|G|H|S|AA|BB|EE)$/.test(b.code)), third_party_sick: false },
      box14,
      state: w.stateCode ? [{ state: w.stateCode, employer_state_id: `${w.stateCode}-${w.employerEin.replace(/\D/g, "").slice(-7)}`, box16: r2(w.stateWages), box17: r2(w.stateWithheld) }] : [],
    };
  });

  // ---- brokers: consolidated 1099-INT/DIV and every sale go on one composite statement per broker
  const brokers = new Map<string, any>();
  const broker = (name: string, tin: string, who: Owner) => {
    if (!brokers.has(name)) {
      brokers.set(name, { id: id("BRK", brokers.size), owner: who, broker: { name, tin, ...poBox(name, t) },
        account: `xxxx${String(1000 + (brokers.size + 1) * 1371 + t.seed).slice(-4)}`, sales: [] });
    }
    return brokers.get(name);
  };
  const jointOwner: Owner = mfj ? "joint" : "taxpayer";

  const f1099_int: any[] = [];
  for (const d of t.interest1099s) {
    if (d.consolidated) { broker(d.payerName, d.payerTin, jointOwner).int = { box1: r2(d.interestIncome), ...(d.federalWithheld ? { box4: r2(d.federalWithheld) } : {}) }; continue; }
    f1099_int.push({ id: id("INT", f1099_int.length), owner: jointOwner, payer: { name: d.payerName, tin: d.payerTin, ...poBox(d.payerName, t) },
      account: `xxxxxx${String(4000 + f1099_int.length * 977 + t.seed).slice(-4)}`, box1: r2(d.interestIncome),
      ...(d.earlyWithdrawalPenalty ? { box2: r2(d.earlyWithdrawalPenalty) } : {}), ...(d.federalWithheld ? { box4: r2(d.federalWithheld) } : {}) });
  }
  if (t.interest1099s.some((d) => d.earlyWithdrawalPenalty)) notCarried.push("Early withdrawal penalty: on the 1099-INT, but the skill doesn't deduct it (Schedule 1 line 18)");

  const f1099_div: any[] = [];
  for (const d of t.dividend1099s) {
    const boxes = { box1a: r2(d.ordinaryDividends), box1b: r2(d.qualifiedDividends), box2a: r2(d.totalCapitalGain), ...(d.federalWithheld ? { box4: r2(d.federalWithheld) } : {}), ...(d.section199aDividends ? { box5: r2(d.section199aDividends) } : {}) };
    if (d.consolidated) { broker(d.payerName, d.payerTin, jointOwner).div = boxes; continue; }
    f1099_div.push({ id: id("DIV", f1099_div.length), owner: jointOwner, payer: { name: d.payerName, tin: d.payerTin, ...poBox(d.payerName, t) },
      account: `xxxxxx${String(6000 + f1099_div.length * 613 + t.seed).slice(-4)}`, ...boxes });
  }

  let noForm = 0, discount = 0;
  for (const s of t.capitalSales ?? []) {
    const row = (ret?.capital?.rows ?? []).find((r: any) => r.sale?.description === s.description && r.sale?.dateSold === s.dateSold && r.sale?.proceeds === s.proceeds);
    const term = (row?.term ?? s.term) === "long" ? "LT" : "ST";
    const sold = iso(s.dateSold);
    let acquired = iso(s.dateAcquired);
    if (!acquired) { // "VARIOUS": a date on the right side of a year so the skill's holding-period check agrees
      const d = new Date(`${sold}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - (term === "LT" ? 400 : 120)); acquired = d.toISOString().slice(0, 10);
    }
    const m = s.description.match(/^([\d.,]+)\s+sh\s+(.*)$/);
    const qty = s.quantity ?? (m ? Number(m[1].replace(/,/g, "")) : 1);
    const covered = s.reporting === "basisReported";
    if (s.reporting === "noForm1099B") noForm++;
    if (s.accruedMarketDiscount) discount++;
    broker(s.brokerName, s.brokerTin, owner(s.owner)).sales.push({
      desc: m ? m[2] : s.description, cusip: s.cusip ?? "", qty, acquired, sold, proceeds: r2(s.proceeds),
      basis: covered ? r2(s.costBasis) : null, basis_per_client: r2(s.costBasis),
      wash: r2(s.washSaleDisallowed ?? 0), term, covered,
    });
  }
  if (noForm) notCarried.push(`${noForm} sale(s) with no Form 1099-B: shown on the broker statement as noncovered (Form 8949 box B/E, not C/F); the gain is the same`);
  if (discount) notCarried.push(`${discount} sale(s) with accrued market discount: the skill has no field for it`);
  const brokerage = [...brokers.values()];
  // Basis the broker didn't report has to come from the client: say so where a reviewer would find it (the organizer).
  const clientNotes: string[] = [];
  for (const b of brokerage) for (const sale of b.sales) {
    if (sale.basis !== null) continue;
    const basis = sale.basis_per_client.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    // The 1099-B description may start with the share count ("423 SH ..."); the note already says it.
    const what = sale.desc.replace(/^[\d.,]+\s+sh\s+/i, "");
    clientNotes.push(`Cost basis for the ${sale.qty} shares of ${what} sold ${sale.sold} (${b.broker.name}): $${basis}, from our purchase records.`);
  }

  // ---- other information returns
  if ((t.retirement1099Rs ?? []).some((d) => d.iraSepSimple) && t.form8606)
    notCarried.push("IRA basis (Form 8606): the skill takes the IRA's taxable amount from 1099-R box 2a");
  const f1099_r =(t.retirement1099Rs ?? []).map((d, i) => ({
    id: id("R", i), owner: owner(d.recipient),
    payer: { name: d.payerName, tin: d.payerTin, ...splitAddress(d.payerCity, d.payerStreet) },
    account: d.accountNumber ?? "", box1: r2(d.grossDistribution), box2a: r2(d.taxableAmount),
    box2b_not_determined: d.taxableAmountNotDetermined, box2b_total_dist: d.totalDistribution,
    box4: r2(d.federalWithheld), box7: d.distributionCode, ira_sep_simple: d.iraSepSimple,
  }));
  const ssa1099 = (t.ssa1099s ?? []).map((d, i) => ({
    id: id("SSA", i), owner: owner(d.recipient), box3: r2(d.benefitsPaid), box4: r2(d.benefitsRepaid), box5: r2(d.netBenefits),
    box6: r2(d.federalWithheld), medicare_b: r2(d.medicarePremiums ?? 0), claim: "",
  }));
  const f1099_g = (t.unemployment1099Gs ?? []).map((d, i) => ({
    id: id("G", i), owner: owner(d.recipient), payer: { name: d.payerName, tin: d.payerTin, ...poBox(d.payerName, t) },
    box1: r2(d.compensation), box4: r2(d.federalWithheld),
  }));
  if (f1099_g.length) notCarried.push("Unemployment (1099-G box 1): the skill prints the form but doesn't count it in income (Schedule 1 line 7)");
  const f1098_t = (t.education?.students ?? []).filter((s) => s.received1098T !== false).map((s, i) => ({
    id: id("1098T", i), ...(s.student === "spouse" ? { owner: "spouse" } : {}), student: personName(s.student),
    filer: { name: s.institution.name, tin: s.institution.ein, ...splitAddress(s.institution.city, s.institution.street) },
    box1: r2(s.tuitionPaid), box5: r2(s.scholarships), box7: false, box8_half_time: s.halfTime, box9_grad: s.graduate,
  }));
  const f1098_e = t.studentLoanInterestPaid ? [{
    id: "1098E-01", owner: "taxpayer",
    lender: { name: t.studentLoanLender?.name ?? "Student loan servicer", tin: t.studentLoanLender?.tin ?? "", ...poBox(t.studentLoanLender?.name ?? "loan", t) },
    box1: r2(t.studentLoanInterestPaid),
  }] : [];
  const covered = [
    { name: personName("primary"), ssn: t.ssn, dob: iso(t.dateOfBirth) },
    ...(t.spouseFirstName ? [{ name: personName("spouse"), ssn: t.spouseSSN, dob: iso(t.spouseDateOfBirth) }] : []),
    ...t.dependents.map((d) => ({ name: `${d.firstName} ${d.lastName}`, ssn: d.ssn, dob: childDob(d) })),
  ].slice(0, 5).map((c) => ({ ...c, start: c.dob > `${year}-01-01` ? c.dob : `${year}-01-01`, end: `${year}-12-31` }));
  const f1095_a = (t.marketplace1095As ?? []).map((m, i) => ({
    id: id("1095A", i), marketplace_id: m.marketplaceId, policy_number: m.policyNumber, issuer: m.issuer,
    ...(t.spouseFirstName ? { spouse_name: personName("spouse"), spouse_ssn: t.spouseSSN, spouse_dob: iso(t.spouseDateOfBirth) } : {}),
    start: `${year}-01-01`, end: `${year}-12-31`, covered,
    months: Array.from({ length: 12 }, () => ({ premium: r2(m.annualPremium / 12), slcsp: r2(m.annualSlcsp / 12), aptc: r2(m.annualAdvancePayments / 12) })),
  }));

  // ---- Schedule C: amounts from our computed lines, so the net profit matches line for line
  const schedule_c = (ret?.scheduleC ?? []).map((c: any, i: number) => {
    const b = c.business, L = c.expenseLines ?? {};
    const other = [
      ...SC_OTHER_LINES.filter(([k]) => L[k]).map(([k, desc]) => ({ desc, amount: r2(L[k]) })),
      ...(b.expenses.otherExpenseItems?.length ? b.expenses.otherExpenseItems.map((o: any) => ({ desc: o.description, amount: r2(o.amount) }))
        : L["27a"] ? [{ desc: "Other expenses", amount: r2(L["27a"]) }] : []),
    ];
    const sc: Record<string, any> = {
      id: id("SC", i), owner: owner(b.owner), business_name: b.businessName || `${personName(b.owner === "spouse" ? "spouse" : "primary")} (sole proprietor)`,
      principal_business: b.principalBusiness, naics: b.businessCode, method: b.accountingMethod,
      receipts_detail: [{ customer: "Sales per client books", amount: r2(c.grossReceipts), nec: null }],
      returns: r2(c.returnsAllowances), cogs: r2(c.costOfGoodsSold), other_income: r2(c.otherIncome),
      expenses: {
        advertising: r2(L["8"]), contract_labor: r2(L["11"]), insurance: r2(L["15"]), legal_professional: r2(L["17"]),
        office: r2(L["18"]), supplies: r2(L["22"]), travel: r2(L["24a"]), meals_total: r2(b.expenses.mealsTotal ?? 0),
        utilities: r2(L["25"]), repairs: r2(L["21"]), taxes_licenses: r2(L["23"]), wages: r2(L["26"]), rent_other: r2(L["20b"]), other,
      },
    };
    if (b.vehicle && L["9"]) {
      sc.vehicle = { method: "standard", business_miles: b.vehicle.businessMiles, commute_miles: b.vehicle.commutingMiles,
        other_miles: b.vehicle.otherMiles, placed_in_service: iso(b.vehicle.placedInService) };
      if (b.vehicle.parkingTolls) other.push({ desc: "Business parking and tolls", amount: r2(b.vehicle.parkingTolls) });
    } else if (L["9"]) other.push({ desc: "Car and truck expenses", amount: r2(L["9"]) });
    if (c.homeOffice && b.homeOfficeSqFt) sc.home_office = { method: "simplified", sq_ft: b.homeOfficeSqFt, home_sq_ft: b.homeTotalSqFt ?? 0 };
    return sc;
  });

  // ---- rentals (and royalties on a rental column, as a 1099-MISC)
  const f1099_misc: any[] = [];
  const royalties: any[] = [];
  const f1098: any[] = [];
  const fixedAssets: any[] = [];
  const rentals = (t.rentals ?? []).map((p, i) => {
    const e = p.expenses;
    const rid = id("RE", i);
    const city = p.address.split(",")[1]?.trim();
    if (e.mortgageInterest) {
      // Our model has the interest but no lender: the Form 1098 the property's lender would send.
      const lender = `${city || "Hometown"} Federal Savings`;
      f1098.push({ id: id("1098", f1098.length), owner: owner(p.owner),
        // A local lender: its PO box is in the property's town.
        lender: { name: lender, tin: madeUpEin(lender + p.address), ...poBox(lender, t),
          ...(() => { const a = splitAddress(p.address); return a.city ? { city: a.city, state: a.state, zip: a.zip } : {}; })() },
        account: String(hash(p.address)).slice(-8), box1: r2(e.mortgageInterest), box2: r2(e.mortgageInterest / 0.065),
        box3: `${year - 4 - (hash(p.address) % 6)}-05-14`, box5: 0, box6: 0, box10: 0, property: p.address, use: "rental", rental: rid });
    }
    const assets: string[] = [];
    if (e.depreciation) {
      // A residential building in service before this year: straight line over 27.5 years, mid-month, so this
      // year's depreciation is basis / 27.5, and the prior-year schedule the skill prints shows how it got there.
      const basis = r2(e.depreciation * 27.5);
      const land = r2(basis * 0.2);
      const h = hash(p.address);
      // A short name: the schedule heads each activity with the address, and a long name runs into the next column.
      const asset = { id: id("FA", fixedAssets.length), activity: rid, desc: "Rental building",
        placed_in_service: `${year - 3 - (h % 9)}-${String(1 + (h % 12)).padStart(2, "0")}-15`, cost: r2(basis + land), land,
        class: "27.5_residential", method: "SL", convention: "MM", life: 27.5 };
      fixedAssets.push(asset);
      assets.push(asset.id);
    }
    if (p.royalties) {
      const misc = { id: id("MISC", f1099_misc.length), owner: owner(p.owner), payer: { name: `${p.address.split(",")[0]} royalty payer`, tin: "", ...poBox(p.address, t) },
        account: "", box2: r2(p.royalties) };
      f1099_misc.push(misc);
      royalties.push({ id: id("ROY", royalties.length), owner: misc.owner, source: misc.id, description: p.address, treatment: "Schedule E Part I", expenses: 0 });
    }
    return {
      id: rid, owner: owner(p.owner), address: p.address, type: RENTAL_TYPES[p.propertyType] ?? "Other",
      fair_rental_days: p.fairRentalDays, personal_use_days: p.personalUseDays, active_participation: p.activeParticipation !== false,
      rents: r2(p.rents),
      expenses: {
        insurance: r2(e.insurance ?? 0), management_fees: r2(e.managementFees ?? 0), mortgage_interest: r2(e.mortgageInterest ?? 0),
        repairs: r2(e.repairs ?? 0), taxes: r2(e.taxes ?? 0), utilities: r2(e.utilities ?? 0),
        other: RENTAL_OTHER.filter(([k]) => (e as any)[k]).map(([k, desc]) => ({ desc, amount: r2((e as any)[k]) })),
      },
      property_manager: e.managementFees ? `${p.address.split(",")[1]?.trim() ?? "Local"} Property Management` : "",
      prior_suspended_loss: r2(p.priorYearUnallowedLoss ?? 0),
      ...(assets.length ? { assets } : {}),
    };
  });
  if (t.realEstateProfessional || (rentals.length && (t.rentals ?? []).some((p) => p.materialParticipation)))
    notCarried.push("Real estate professional / material participation: the skill treats every rental as passive");

  // ---- Schedules K-1
  const k1 = (t.k1s ?? []).map((k, i) => {
    const form = k.type === "partnership" ? "1065" : k.type === "sCorp" ? "1120S" : "1041";
    const boxes: Record<string, number> = {};
    const coded: Record<string, any[]> = {};
    const put = (box: string, v: number) => { if (v) boxes[box] = r2(v); };
    const code = (box: string, c: string, v: number, desc: string) => { if (v) (coded[box] ??= []).push({ code: c, amount: r2(v), desc }); };
    if (form === "1065") {
      put("1", k.ordinaryIncome); put("2", k.rentalRealEstate); put("4c", k.guaranteedPayments); put("5", k.interest);
      put("6a", k.ordinaryDividends); put("6b", k.qualifiedDividends); put("8", k.shortTermGain); put("9a", k.longTermGain); put("21", k.foreignTaxPaid);
      put("9c", k.unrecaptured1250Gain ?? 0); put("10", k.section1231Gain ?? 0);
      code("13", "A", k.charitableCash, "Cash contributions (60%)"); code("13", "H", k.investmentInterest, "Investment interest expense");
      code("14", "A", k.selfEmploymentEarnings, "Net earnings from self-employment"); code("19", "A", k.distributions, "Cash and marketable securities");
      code("20", "AB", k.ptpSale?.section751Gain ?? 0, "Section 751 gain (loss)");
    } else if (form === "1120S") {
      put("1", k.ordinaryIncome); put("2", k.rentalRealEstate); put("4", k.interest); put("5a", k.ordinaryDividends); put("5b", k.qualifiedDividends);
      put("7", k.shortTermGain); put("8a", k.longTermGain); put("8c", k.unrecaptured1250Gain ?? 0); put("9", k.section1231Gain ?? 0);
      code("12", "A", k.charitableCash, "Cash contributions (60%)"); code("12", "H", k.investmentInterest, "Investment interest expense");
      code("16", "D", k.distributions, "Distributions");
    } else {
      put("1", k.interest); put("2a", k.ordinaryDividends); put("2b", k.qualifiedDividends); put("3", k.shortTermGain); put("4a", k.longTermGain);
      put("6", k.ordinaryIncome); put("7", k.rentalRealEstate);
    }
    const entity = { name: k.entityName, ein: k.ein, ...splitAddress(k.entityAddress) };
    // Selling every PTP unit makes it the final K-1 (as ours checks it).
    const out: Record<string, any> = { id: id("K1", i), form, owner: owner(k.owner), entity, final: !!k.ptpSale?.entire, passive: !k.materialParticipation, boxes, coded };
    if (form === "1065") {
      Object.assign(out, { partner_type: k.generalPartner ? "general" : "limited", profit_pct: k.ownershipPct, loss_pct: k.ownershipPct, capital_pct: k.ownershipPct });
      if (k.capitalAccount) out.capital = { beginning: k.capitalAccount.beginning, contributed: k.capitalAccount.contributed, current_year: k.capitalAccount.currentYear,
        other: r2(k.capitalAccount.other ?? 0), withdrawals: k.capitalAccount.withdrawals, ending: k.capitalAccount.ending, method: "Tax basis" };
      // The skill's map fills only item K's year-end column, so the year-end liabilities (lower after units sold).
      const li = k.liabilitiesEnding ?? k.liabilities;
      if (li) out.liabilities = { nonrecourse: li.nonrecourse, qualified_nonrecourse: li.qualifiedNonrecourse, recourse: li.recourse };
    } else if (form === "1120S") out.pct = k.ownershipPct;
    else out.fiduciary = "";
    if (k.qbi) out.statement = { style: "software", sec199a: [{ activity: k.entityName, ordinary: k.qbi.qbi, w2_wages: k.qbi.w2Wages, ubia: k.qbi.ubia, sstb: k.qbi.sstb }] };
    // A PTP's § 199A line: its PTP income (box 1 and any § 751 gain on units sold), no W-2 wages or UBIA needed. Left
    // out, the skill makes one up with "PTP: No" and estimated wages and UBIA.
    else if (k.ptp) out.statement = { style: "software", sec199a: [{ activity: k.entityName, ordinary: r2(k.ordinaryIncome + (k.ptpSale?.section751Gain ?? 0)),
      w2_wages: 0, ubia: 0, sstb: false, ptp: true }] };
    if (k.ptpSale) {
      // The sales schedule (our Statement D): the § 751 gain under box 20 code AB, the rest as a footnote.
      const s = k.ptpSale, capital = r2(s.proceeds - s.adjustedBasis - s.section751Gain) + 0, adjust = r2(s.adjustedBasis + s.section751Gain - s.cost) + 0;
      const units = (n: number) => n.toLocaleString("en-US");
      const st = out.statement ??= { style: "software" };
      if (s.section751Gain) st.code_detail = { "20AB": [{ desc: `Ordinary gain on ${units(s.unitsSold)} units sold ${iso(s.dateSold)} (sales schedule)`, amount: r2(s.section751Gain), instructions: "FORM 4797, PART II, LINE 10" }] };
      st.footnotes = [`Sales schedule, units sold during the year: ${units(s.unitsSold)} of ${units(s.unitsHeld)} units${s.entire ? " (entire interest; final K-1)" : ""}, `
        + `acquired ${iso(s.dateAcquired)}, sold ${iso(s.dateSold)}. Gross proceeds ${money(s.proceeds)}; original cost ${money(s.cost)} (the basis on your Form 1099-B); `
        + `adjusted basis of the units sold ${money(s.adjustedBasis)}. Ordinary gain under section 751 ${money(s.section751Gain)} (box 20, code AB; Form 4797, Part II, line 10). `
        + `Capital ${capital < 0 ? "loss" : "gain"} ${money(capital)} (Form 8949, Part II, box D: adjust the basis in column (g) by ${money(-adjust)}, code B)`
        + (s.unrecaptured1250Gain ? `, of which ${money(s.unrecaptured1250Gain)} is unrecaptured section 1250 gain (Regulations section 1.1(h)-1; Unrecaptured Section 1250 Gain Worksheet, line 10)` : "") + "."];
    }
    return out;
  });
  if ((t.k1s ?? []).some((k) => (k.section1231Gain ?? 0) > 0)) notCarried.push("K-1 net section 1231 gain (1065 box 10, 1120-S box 9): printed, but the skill leaves it out of Form 4797 and Schedule D (line 11, and line 19's unrecaptured section 1250 gain)");
  if ((t.k1s ?? []).some((k) => (k.section1231Gain ?? 0) < 0)) notCarried.push("K-1 net section 1231 loss (1065 box 10, 1120-S box 9): printed, but the skill leaves it out of Form 4797 (lines 11, 17 and 18b), Schedule 1 line 4 and Form 8582 (Part IX)");
  if ((t.k1s ?? []).some((k) => k.section199aDividends)) notCarried.push("K-1 section 199A dividends (§ 199A statement): in the K-1's ordinary dividends, but the skill leaves them off Form 8995 line 6 / Form 8995-A line 28");
  if ((t.k1s ?? []).some((k) => k.ptp)) notCarried.push("Publicly traded partnership K-1s (item D): exported as limited partnership K-1s whose § 199A statement marks them PTP; the skill doesn't apply § 469(k) (each PTP on its own, suspended PTP losses, Schedule E columns (h), (g) and (k), the PYA row) or put PTP income on Form 8995 line 6");
  if ((t.k1s ?? []).some((k) => k.ptpSale)) notCarried.push("PTP units sold: the K-1 carries the § 751 gain (box 20, code AB) and the sales schedule (a footnote), and the 1099-B sale is at the broker's basis, the original cost; the skill doesn't take the § 751 gain to Form 4797 line 10, adjust Form 8949 column (g) (code B) or take any unrecaptured § 1250 gain on the units to the Unrecaptured Section 1250 Gain Worksheet line 10, so its lines 7 to 11 differ");
  if ((t.k1s ?? []).some((k) => k.ownershipPctEnding !== undefined || k.liabilitiesEnding)) notCarried.push("K-1 items J and K after units sold: the skill's K-1 fills item J's beginning and ending columns from one percentage (the beginning one) and only item K's ending column (the year-end liabilities)");
  if ((t.k1s ?? []).some((k) => k.guaranteedPayments)) notCarried.push("K-1 guaranteed payments (1065 box 4c): printed, but the skill leaves them out of Schedule E");
  if ((t.k1s ?? []).some((k) => k.type === "trust" && k.rentalRealEstate)) notCarried.push("Estate/trust K-1 rental income (1041 box 7): the skill leaves it out of Schedule E");

  // ---- payments, prior year
  const quarterly = t.estimatedPaymentsQuarterly;
  const dates = [`${year}-04-15`, `${year}-06-16`, `${year}-09-15`, `${year + 1}-01-15`];
  const federal = !t.estimatedTaxPayments ? [] : quarterly
    ? dates.map((date) => ({ date, amount: r2(quarterly), method: "direct_pay", applied_year: year, payment_type: "Estimated Tax" }))
    : [{ date: dates[0], amount: r2(t.estimatedTaxPayments), method: "direct_pay", applied_year: year, payment_type: "Estimated Tax" }];
  const prior_year: Record<string, any> = { itemized: false };
  if (t.capitalLossCarryover) prior_year.capital_loss_carryover = { st: t.capitalLossCarryover.shortTerm, lt: t.capitalLossCarryover.longTerm };
  // Prior years' nonrecaptured net § 1231 losses (Form 4797 line 8): carried in the profile, not used by the skill.
  if (t.nonrecaptured1231Losses?.length) {
    prior_year.nonrecaptured_1231_losses = Object.fromEntries(t.nonrecaptured1231Losses.map((x) => [String(x.year), r2(x.loss)]));
    notCarried.push("Nonrecaptured net section 1231 losses from prior years (Form 4797 line 8): in the profile's prior_year, but the skill doesn't recapture any of the K-1 section 1231 gain as ordinary income");
  }

  // ---- other income (Schedule 1 line 8z): a 1099-MISC box 3, which the skill puts on line 8z too
  for (const x of (t.otherIncome8z ?? []).filter((x) => x.amount && (x.recipient !== "spouse" || t.filingStatus === "MFJ"))) {
    const name = x.payerName || x.description;
    f1099_misc.push({ id: id("MISC", f1099_misc.length), owner: owner(x.recipient ?? "primary"),
      payer: { name, tin: x.payerTin || madeUpEin(name + t.ssn), ...poBox(name, t) }, account: "", box3: r2(x.amount) });
  }

  // ---- child and dependent care (Form 2441 Part II): who was paid, and each child's expenses
  let dependent_care: Record<string, any> | undefined;
  const care = t.dependentCare;
  if (care) {
    dependent_care = {
      providers: care.providers.map((x, i) => {
        // A daycare center has an EIN, an individual sitter an SSN.
        const tin = /^\d{2}-\d{7}$/.test(x.tin) ? { ein: x.tin } : { ssn: x.tin };
        return { id: id("DC", i), name: x.name, ...tin, ...splitAddress(x.city, x.street), household_employee: !!x.householdEmployee, amount_paid: r2(x.amountPaid) };
      }),
      expenses: care.expenses.filter((e) => e.amount > 0).map((e) => ({ dependent: e.dependentIndex, amount: r2(e.amount) })),
      prior_year_paid: r2(care.priorYearExpensesPaid ?? 0),
    };
    if (care.providers.some((x) => x.householdEmployee)) notCarried.push("Form 2441: a household employee care provider (Schedule H)");
    if ((care.priorYearExpensesPaid ?? 0) > 0) notCarried.push("Form 2441 line 9b: prior-year care expenses paid this year");
    if ((ret?.otherEarnedIncome ?? 0) > 0) notCarried.push("Form 2441 earned income: our line 1h disability pension counts; the skill puts it on line 5b, so its lines 4 and 5 can be lower");
  }

  // ---- inputs with no place in the skill's profile
  const skip: [unknown, string][] = [
    [t.hsa, "Health savings accounts (Form 8889, 1099-SA)"], [t.itemized, "Itemized deductions (Schedule A)"],
    [t.isoExercises?.length, "Incentive stock options (Form 3921)"],
[t.gamblingWinnings?.length, "Gambling winnings (Form W-2G)"],
    [t.investmentInterest, "Investment interest (Form 4952)"], [t.traditionalIraContributions, "Traditional IRA contributions (IRA deduction)"],
    [t.educatorExpenses, "Educator expenses"], [t.vehicleLoans?.length, "Vehicle loan interest (Schedule 1-A)"],
    [t.adoptions?.length, "Adoption (Form 8839)"], [t.alaskaPermanentFundDividends, "Alaska Permanent Fund dividends"],
    [(ret?.scheduleC ?? []).some((c: any) => c.business?.healthInsurancePremiums), "Self-employed health insurance (Schedule 1 line 17)"],
  ];
  for (const [v, label] of skip) if (v) notCarried.push(label);

  // ---- targets: our lines in the skill's keys
  const s1 = ret?.schedule1 ?? {};
  const disabilityPension = r2(ret.otherEarnedIncome ?? 0);
  const targets: Record<string, number> = {
    "1040.1a": r2(t.w2Records.reduce((a, w) => a + w.wages, 0)),
    "1040.2b": r2(ret.taxableInterest), "1040.3a": r2(ret.qualifiedDividends), "1040.3b": r2(ret.ordinaryDividends),
    // A disability pension before minimum retirement age (1099-R code 3) is wages on our line 1h, as the
    // 1040 instructions say; the skill puts every 1099-R on 5b, so its 5b target carries it too.
    "1040.4b": r2(ret.retirement?.line4b ?? 0), "1040.5b": r2((ret.retirement?.line5b ?? 0) + disabilityPension),
    "1040.6b": r2(ret.socialSecurity?.taxable ?? 0),
    "1040.7": r2(ret.capitalGain), "1040.8": r2(ret.additionalIncome), "1040.9": r2(ret.totalIncome),
    "1040.10": r2(ret.adjustments), "1040.11": r2(ret.agi),
    "1040.25a": r2(ret.w2Withholding), "1040.25b": r2(ret.form1099Withholding), "1040.26": r2(ret.estimatedPayments),
    "Sch1.3": r2(s1.businessIncome ?? 0), "Sch1.5": r2(s1.rentalIncome ?? 0),
  };
  schedule_c.forEach((sc: any, i: number) => { targets[`SchC.${sc.id}.31`] = r2(ret.scheduleC[i].netProfit); });
  // Form 2441 Part II through the tentative credit (line 9a); lines 10 and 11 need the tax, which the skill doesn't compute.
  const f2441 = ret?.form2441;
  if (dependent_care && f2441) for (const l of ["3", "4", "5", "6", "9a"] as const) targets[`2441.${l}`] = r2(f2441[`line${l}`]);

  const persona = t.k1s?.length || t.scheduleCs?.length ? "small_business_owner"
    : !t.w2Records.length && (t.ssa1099s?.length || t.retirement1099Rs?.length) ? "retiree"
      : ret.agi > 500_000 ? "c_suite" : "w2_employee";
  const last = t.lastName.toUpperCase().replace(/[^A-Z]/g, "") || "CLIENT";

  const profile = {
    meta: {
      scenario_id: `${last}-${year}-${t.seed}`,
      scenario_name: `${t.firstName} ${t.lastName} (${t.filingStatus}, ${t.state}), generated return seed ${t.seed}`,
      tax_year: year, persona, purpose: ["eval"], mess_level: "clean",
      notes: "",
      preserve_ids: true,
      source_return: { description: "1040 Generator synthetic return (answer key households[].return)", file: opts.sourceFile ?? "" },
    },
    household, w2, f1099_int, f1099_div, f1099_misc, f1099_nec: [], f1099_g, f1099_r, ssa1099, f1098, f1098_t, f1098_e, f1095_a,
    brokerage, k1, schedule_c, rentals, royalties, fixed_assets: fixedAssets, closing_statements: [],
    ...(dependent_care ? { dependent_care } : {}),
    estimated_payments: { federal, state: [] }, prior_year, client_notes: clientNotes, planted_issues: [], return_targets: targets, communications: [],
  };
  notCarried.push(...idsTheSkillReplaces(profile));
  if (brokerage.some((b) => b.int?.box4 || b.div?.box4) || (t.capitalSales ?? []).some((x) => x.federalWithheld))
    notCarried.push("Federal tax withheld on a broker statement: the skill leaves it out of line 25b");
  profile.meta.notes = `Built from a 1040 Generator return${opts.sourceFile ? ` (${opts.sourceFile})` : ""}. return_targets are that return's lines.`
    + (disabilityPension ? ` 1040.5b also holds the $${disabilityPension.toLocaleString("en-US", { minimumFractionDigits: 2 })} disability pension`
      + " (1099-R code 3) that our return reports as wages on line 1h, since the skill puts it on line 5b." : "")
    + (notCarried.length ? ` Not carried: ${notCarried.join("; ")}.` : "");
  return { profile, notCarried };
}

/**
 * The skill (engine/ids.py) replaces any issuer TIN/EIN, and any SSN outside `household`, that fails its
 * format rules, so its documents would show a different number from our return. Names each one.
 */
const validEin = isValidEin;
/** An SSN, or an ITIN (9XX with group 50–65, 70–88, 90–92 or 94–99), as the skill accepts either. */
const validSsn = (v: string) => {
  if (isValidSsn(v)) return true;
  const m = v.match(/^9\d{2}-(\d{2})-(\d{4})$/);
  const g = Number(m?.[1]);
  return !!m && ((g >= 50 && g <= 65) || (g >= 70 && g <= 88) || [90, 91, 92].includes(g) || g >= 94) && m[2] !== "0000";
};
function idsTheSkillReplaces(p: Record<string, any>): string[] {
  const bad = new Map<string, string>();
  const walk = (x: any, where: string) => {
    if (Array.isArray(x)) { x.forEach((v) => walk(v, where)); return; }
    if (!x || typeof x !== "object") return;
    for (const [k, v] of Object.entries(x)) {
      if (v === "") continue; // blank: the skill generates one, nothing of ours to differ from
      if (typeof v === "string" && (k === "ssn" || k.endsWith("_ssn"))) { if (!validSsn(v)) bad.set(v, `${where} SSN`); }
      else if (typeof v === "string" && (k === "tin" || k === "ein")) { if (!validEin(v)) bad.set(v, `${x.name ?? where} EIN`); }
      else walk(v, where);
    }
  };
  for (const [k, v] of Object.entries(p)) if (k !== "meta" && k !== "household") walk(v, k);
  const people = [p.household.taxpayer, p.household.spouse, ...p.household.dependents].filter(Boolean);
  const keptAnyway = people.filter((x: any) => !validSsn(x.ssn)).map((x: any) => x.ssn);
  const out = bad.size ? [`Numbers the skill will replace on its documents (they fail its format rules): ${[...bad].map(([v, what]) => `${v} (${what})`).join(", ")}`] : [];
  if (keptAnyway.length) out.push(`Household SSNs that fail the skill's format rules (kept, with a warning): ${keptAnyway.join(", ")}`);
  return out;
}

export interface LineComparison { key: string; ours: number; skill: number | null; ties: boolean }

/** Our targets beside the skill's computed lines (its *_answer_key.json `lines`); within $1 ties, as the skill's own "Return target" check. */
export function compareWithSkill(targets: Record<string, number>, skillKey: any): LineComparison[] {
  return Object.entries(targets).map(([key, ours]) => {
    const v = skillKey?.lines?.[key]?.amount;
    const skill = typeof v === "number" ? r2(v) : null;
    return { key, ours, skill, ties: Math.abs((skill ?? 0) - ours) <= 1 };
  });
}
