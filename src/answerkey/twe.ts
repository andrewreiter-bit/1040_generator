/**
 * Adapter for the IRS Tax Withholding Estimator's 2026 UAT scenarios
 * (github.com/IRS-Public/tax-withholding-estimator, src/test/resources/csv/twe-uat-split-withholdings-*.csv),
 * used as an independent answer key for computeReturn's 2026 arithmetic.
 *
 * The CSV is a spreadsheet turned sideways: column 0 holds the row labels, each other column is one
 * scenario. The top rows are inputs (filing status, jobs, Social Security, other income, adjustments,
 * deductions, children, credits); the "Summary Table" and "Final Summary" rows are the expected annual
 * computation. Only those computation rows are compared: the withholding, refund and W-4 rows depend
 * on projected paychecks, which the engine doesn't model.
 *
 * A scenario is in scope only when every non-zero input is something FakeTaxpayer represents; anything
 * else is reported as out of scope with the reason, never silently dropped.
 *
 * The estimator is public domain (CC0 1.0). Its CSV stays in cache/ (not committed) until decided.
 */
import fs from "fs";
import { CapitalAssetSale, Dependent, FakeTaxpayer, FilingStatus, ScheduleCBusiness, W2Record } from "../faker/taxpayer";
import { ReturnLines, computeReturn } from "../tax/compute";

export interface TweScenario {
  column: number;
  id: string;          // "1", "2", … (the scenario number)
  feature: string;     // "Key scenario feature"
  values: Map<string, string>;   // first occurrence of each row label
  all: Array<[string, string]>;  // every row, in order (labels repeat per job)
}

/** Read the scenarios (one per column). */
export function readTweCsv(file: string): TweScenario[] {
  const rows = parseCsv(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
  const label = (r: string[]) => (r[0] ?? "").trim();
  const featureRow = rows.find((r) => label(r) === "Key scenario feature:");
  const scenarioRow = rows.find((r) => label(r) === "Scenario:");
  if (!featureRow || !scenarioRow) throw new Error("not a TWE UAT CSV (no 'Scenario:' row)");
  const out: TweScenario[] = [];
  for (let c = 1; c < scenarioRow.length; c++) {
    const sc = (scenarioRow[c] ?? "").trim();
    if (!sc) continue;
    const values = new Map<string, string>();
    const all: Array<[string, string]> = [];
    for (const r of rows) {
      const k = label(r);
      const v = (r[c] ?? "").trim();
      all.push([k, v]);
      if (k && !values.has(k)) values.set(k, v);
    }
    out.push({ column: c, id: (sc.match(/^\d+/) ?? [String(c)])[0], feature: (featureRow[c] ?? "").trim(), values, all });
  }
  return out;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** "$1,234", "($536)", "1.5", "" → number. */
export const money = (s: string | undefined): number => {
  if (!s) return 0;
  const t = s.replace(/[$,\s]/g, "");
  if (!t || t === "-") return 0;
  const neg = /^\(.*\)$/.test(t);
  const n = Number(t.replace(/[()]/g, "").replace(/%$/, ""));
  return Number.isFinite(n) ? (neg ? -n : n) : 0;
};

/** "2/8/2026" → Date, "1/0/1900" or "" → undefined. */
const date = (s: string | undefined): Date | undefined => {
  const m = (s ?? "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m || m[3] === "1900") return undefined;
  return new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2]));
};

/** The job blocks ("Job" 1 … 4): rows between one '"Job" n' header and the next section. */
function jobs(s: TweScenario): Array<Map<string, string>> {
  const out: Array<Map<string, string>> = [];
  let cur: Map<string, string> | undefined;
  for (const [k, v] of s.all) {
    if (/^"Job" \d/.test(k)) {
      if (out.length >= 4) break;   // the Results section repeats the headers
      cur = new Map(); out.push(cur); continue;
    }
    if (/^Social Security: User$/.test(k)) break;
    const key = k.replace(/\s*\d$/, "").replace(/\s*(from\s+)?Job\s*\d*$/i, "").trim();
    if (cur && key && !cur.has(key)) cur.set(key, v);
  }
  return out;
}

/** The Social Security blocks (user, spouse). */
function socialSecurity(s: TweScenario): Array<Map<string, string>> {
  const out: Array<Map<string, string>> = [];
  let cur: Map<string, string> | undefined;
  for (const [k, v] of s.all) {
    if (/^Social Security: (User|Spouse)$/.test(k)) { cur = new Map(); out.push(cur); continue; }
    if (k === "Other") break;
    if (cur && k && !cur.has(k)) cur.set(k, v);
  }
  return out;
}

const STATUS: Record<string, FilingStatus> = { "1": "Single", "2": "MFJ", "3": "MFS", "4": "HOH", "5": "QSS" };
const YEAR = 2026;

/** Months of benefits from start to end within the year (whole months, inclusive). */
function benefitMonths(start?: Date, end?: Date): number {
  if (!start) return 0;
  const s = start.getFullYear() < YEAR ? 0 : start.getMonth();
  const e = !end || end.getFullYear() > YEAR ? 11 : end.getMonth();
  return Math.max(0, e - s + 1);
}

function w2(employee: "primary" | "spouse", name: string, wages: number, extra: Partial<W2Record> = {}): W2Record {
  return {
    employerName: name, employerEin: "00-0000000", employerStreet: "", employerCity: "", employerState: "", employerZip: "",
    wages, federalWithheld: 0, socialSecurityWages: wages, ssWithheld: 0, medicareWages: wages, medicareWithheld: 0,
    stateWages: wages, stateWithheld: 0, stateCode: "", employee, ...extra,
  };
}

export interface TweCase {
  scenario: TweScenario;
  taxpayer?: FakeTaxpayer;
  outOfScope: string[];
  /** The estimator's "Net pre-tax income", and ours (wages + pensions + SE + other), to check the mapping. */
  /** Their "Net pre-tax income" and ours; ours gets taxable Social Security added once computed. */
  incomeCheck?: { theirs: number; ours: number };
}

/** Turn a scenario into a household, or say why it can't be. */
export function tweToTaxpayer(s: TweScenario): TweCase {
  const v = (k: string) => s.values.get(k) ?? "";
  const n = (k: string) => money(v(k));
  const out = new Set<string>();
  const status = STATUS[v("F-Status (1=S; 2=MJ; 3=MS; 4=HH; 5=QW)")];
  if (!status) out.add("filing status missing");
  const joint = status === "MFJ";
  // A filer without a valid SSN is modelled (no CTC without one on the return; no tips, overtime or
  // senior deduction for that person). The EITC rules for them aren't, so those stay out of scope.
  const selfSsn = v("Valid SSN (self)") === "1", spouseSsn = v("Valid SSN (spouse)") === "1";
  const summaryEitc = money(s.all.slice(s.all.findIndex(([k]) => k === "Summary Table")).find(([k]) => k === "EITC")?.[1]);
  if ((!selfSsn || (joint && !spouseSsn)) && summaryEitc) out.add("EITC for a filer without a valid SSN");
  if (v("Claimed as a Dependent") === "1") out.add("filer claimed as someone's dependent");
  if (v("Itemize even if smaller (1=yes)") === "1") out.add("itemize even if smaller (an override)");
  for (const [k, why] of [
    ["RentsRoyalties (or losses)", "rents and royalties"], ["SchedEpassive", "Schedule E passive income"], ["S-CorpNonPassive", "S corporation income"],
    ["otherTaxableIncome", "other taxable income"], ["scholarshipAmount", "taxable scholarship"], ["alimonyPaid", "alimony paid"],
    ["movingExpense", "moving expenses"], ["HSAdeduction", "HSA deduction"], ["businessCredits", "business credits"],
["Casualty Lossess", "casualty losses"], ["Other Itemized Deductions", "other itemized deductions"],
    ["Adoption Tax Credit", "adoption credit entered as an amount"], ["Foreign Tax Credit", "foreign tax credit"], ["AOTC", "education credit entered as an amount"],
    ["LLC", "education credit entered as an amount"], ["Retirement Savings Credit", "saver's credit entered as an amount"], ["Residental Energy Credit", "energy credit"],
    ["Mortgage Interest Credit", "mortgage interest credit"], ["Elderly or Disabled Credit", "elderly or disabled credit entered as an amount"],
    ["General Business Credit", "general business credit"], ["AMT Credit", "AMT credit"], ["AltMotorVehicleCredit", "vehicle credit"],
    ["AltFuelVehicleCredit", "vehicle credit"], ["Plug-inElectricVehicleCredit", "vehicle credit"],
  ] as const) if (n(k) !== 0) out.add(why);

  // ── Wages and pensions, from the four job blocks (1–2 the filer's, 3–4 the spouse's) and the previous jobs.
  const w2s: W2Record[] = [];
  const pensions: Array<{ who: "primary" | "spouse"; amount: number }> = [];
  let wagesTotal = 0;
  jobs(s).forEach((j, i) => {
    const who = i < 2 ? "primary" : "spouse";
    const g = (k: string) => money(j.get(k));
    const annual = g("annualPayment") + g("FutureBonusAmount") + g("PastBonusAmount");
    if (!annual) return;
    if (who === "spouse" && !joint) { out.add("spouse job on a return that isn't joint"); return; }
    if (j.get("Pension? (1=yes)") === "1") { pensions.push({ who, amount: annual }); return; }
    // Payroll deferrals for the year: year to date plus the per-paycheck amount for the paychecks left
    // (the same projection the estimator makes for pay). 401(k) leaves box 1 but not boxes 3 and 5;
    // cafeteria-plan HSA contributions leave all three.
    const per = g("paymentPerPPd");
    const left = per ? Math.max(0, Math.round((g("annualPayment") - g("paymentYTD")) / per)) : 0;
    const k401 = g("401kYTD") + g("401kPerPPd") * left;
    const hsa = g("HSAYTD") + g("HSAPerPPd") * left;
    if (hsa) out.add("HSA payroll contributions (Form 8889)");
    const tips = money(j.get("Annual Tip Income"));
    const ot = money(j.get("Annual Overtime Income"));
    const factor = money(j.get("Overtime factor"));
    w2s.push(w2(who, `Employer ${i + 1}`, annual - k401, {
      socialSecurityWages: annual, medicareWages: annual, retirementPlan: k401 > 0 || undefined,
      box12: k401 ? [{ code: "D", amount: k401 }] : undefined,
      socialSecurityTips: tips || undefined, tippedOccupation: tips ? "Waiters and waitresses" : undefined,
      qualifiedOvertime: ot ? Math.round(ot * (factor >= 2 ? 1 / 4 : 1 / 3) * 100) / 100 : undefined,
    }));
    wagesTotal += annual - k401;
  });
  for (const [who, inc, tip, ot, fac] of [
    ["primary", "Previous job income-User", "Tip Income on previous job self", "Overtime income on previous job self", "Overtime factor on previous job self"],
    ["spouse", "Previous job income-Spouse", "Tip income on previous job - spouse", "Overtime income on previous job - spouse", "Overtime factor on previous job -spouse"],
  ] as const) {
    const amt = n(inc);
    if (!amt) continue;
    if (who === "spouse" && !joint) { out.add("spouse job on a return that isn't joint"); continue; }
    if (n(who === "primary" ? "401KYTD0-User" : "401KYTD0-Spouse") || n(who === "primary" ? "HSAYTD0-User" : "HSAYTD0-Spouse")) out.add("401(k) or HSA payroll deferrals (the annual amount isn't given)");
    const tips = n(tip), overtime = n(ot);
    w2s.push(w2(who, `Previous employer (${who})`, amt, {
      socialSecurityTips: tips || undefined, tippedOccupation: tips ? "Waiters and waitresses" : undefined,
      qualifiedOvertime: overtime ? Math.round(overtime * (n(fac) >= 2 ? 1 / 4 : 1 / 3) * 100) / 100 : undefined,
    }));
    wagesTotal += amt;
  }

  // ── Social Security: monthly benefit × months received this year.
  const ssa: NonNullable<FakeTaxpayer["ssa1099s"]> = [];
  socialSecurity(s).forEach((b, i) => {
    const monthly = money(b.get("SS monthly benefit"));
    const months = benefitMonths(date(b.get("Start date")), date(b.get("End date")));
    const amount = Math.round(monthly * months * 100) / 100;
    if (!amount) return;
    if (i === 1 && !joint) { out.add("spouse Social Security on a return that isn't joint"); return; }
    ssa.push({ recipient: i === 0 ? "primary" : "spouse", benefitsPaid: amount, benefitsRepaid: 0, netBenefits: amount, federalWithheld: 0 });
  });

  // ── Self-employment, investments, unemployment.
  const scheduleCs: ScheduleCBusiness[] = [];
  for (const [who, k] of [["primary", "selfEmploymentAmount-User"], ["spouse", "selfEmploymentAmount-Spouse"]] as const) {
    const amt = n(k);
    if (!amt) continue;
    if (who === "spouse" && !joint) { out.add("spouse self-employment on a return that isn't joint"); continue; }
    scheduleCs.push({
      owner: who, principalBusiness: "Consulting", businessCode: "541600", businessName: "", ein: "", accountingMethod: "Cash", materiallyParticipated: true,
      grossReceipts: Math.max(0, amt), returnsAllowances: 0, costOfGoodsSold: 0, otherIncome: 0, expenses: amt < 0 ? { supplies: -amt } : {},
    } as ScheduleCBusiness);
  }
  // "InterestOrdinaryDividends" is interest (and any nonqualified dividends); qualified dividends are a separate row.
  const intDiv = n("InterestOrdinaryDividends"), qual = n("QualifiedDividends");
  const penalty = n("penaltyEarlyWithdrawal");
  const interest = intDiv;
  const interest1099s = interest || penalty ? [{ payerName: "Bank", payerTin: "00-0000000", interestIncome: interest, earlyWithdrawalPenalty: penalty, usSavingsBondInterest: 0 }] : [];
  const dividend1099s = qual ? [{ payerName: "Fund", payerTin: "00-0000000", ordinaryDividends: qual, qualifiedDividends: qual, totalCapitalGain: 0 }] : [];
  const sale = (term: "short" | "long", gain: number): CapitalAssetSale => ({
    brokerName: "Broker", brokerTin: "00-0000000", description: `${term}-term sales`, dateAcquired: term === "short" ? `03/01/${YEAR}` : `03/01/${YEAR - 3}`,
    dateSold: `09/01/${YEAR}`, proceeds: Math.max(0, gain), costBasis: Math.max(0, -gain), term, reporting: "basisReported",
  });
  const capitalSales = [
    ...(n("ShortTermGains(or losses)") ? [sale("short", n("ShortTermGains(or losses)"))] : []),
    ...(n("OtherLongTermGains(or losses)") ? [sale("long", n("OtherLongTermGains(or losses)"))] : []),
  ];
  const unemployment = n("unemploymentAmount");

  // ── Children: ages (0 = none). CTC under 17, ODC for older dependents; care and EITC counts must fit.
  const ages = ["Child1Age", "Child2Age", "Child3Age", "Child4Age"].map(n).filter((a) => a > 0);
  const dependents: Dependent[] = ages.map((age, i) => ({
    firstName: `Child${i + 1}`, lastName: "Tester", ssn: `900-00-000${i + 1}`, relationship: "Child", birthYear: YEAR - age, monthsInHome: 12,
    fullTimeStudent: age >= 19 && age < 24 ? true : undefined, qualifiesChildTaxCredit: age < 17, qualifiesOtherDependent: age >= 17,
  }));
  const eitcKids = n("How many QC for EITC");
  const eitcEligible = dependents.filter((d) => YEAR - d.birthYear < 19 || d.fullTimeStudent).length;
  // The count only matters when there's a credit: high-income scenarios often leave it at 0.
  const expectedEitc = money(s.all.slice(s.all.findIndex(([k]) => k === "Summary Table")).find(([k]) => k === "EITC")?.[1]);
  if (expectedEitc && eitcKids !== Math.min(3, eitcEligible) && eitcKids !== eitcEligible) out.add(`EITC qualifying children (${eitcKids}) don't match the children's ages (${eitcEligible})`);
  const careKids = n("qualChildrenCDCC"), careCost = n("ChildCareExpenses");
  const under13 = dependents.map((d, i) => ({ d, i })).filter(({ d }) => YEAR - d.birthYear < 13);
  let dependentCare: FakeTaxpayer["dependentCare"];
  if (careCost) {
    if (careKids !== under13.length) out.add(`care credit children (${careKids}) don't match the children under 13 (${under13.length})`);
    const each = Math.round((careCost / Math.max(1, under13.length)) * 100) / 100;
    dependentCare = {
      providers: [{ name: "Daycare", street: "", city: "", tin: "00-0000000", amountPaid: careCost }],
      expenses: under13.map(({ i }) => ({ dependentIndex: i, amount: each })),
    };
  }

  // ── Ages, adjustments, deductions.
  const userAge = n("User Age") || (v("65 or Older (1=yes)") === "1" ? 66 : 40);
  const spouseAge = n("Spouse Age") || (v("Spouse 65 or Older (1=yes)") === "1" ? 66 : 40);
  const dob = (age: number) => `07/01/${YEAR - age}`;
  const salt = n("SALT you paid"), mortgage = n("Interest you Paid"), medical = n("MedicalExpenses");
  const charity = n("Gifts to Charity") + n("Cash gift to charity");
  const mip = n("Mortgage Insurance Premium");
  const itemizedAny = salt + mortgage + medical + charity + mip > 0;
  const carLoan = n("Car loan interest");
  const ira = n("IRAcontribution");

  const taxpayer: FakeTaxpayer = {
    seed: 0, taxYear: YEAR, wholeDollars: true,
    firstName: "Test", middleInitial: "", lastName: `Scenario${s.id}`, ssn: "900-00-1000", dateOfBirth: dob(userAge), occupation: "",
    phone: "", streetAddress: "", aptNumber: null, city: "", state: "", zipCode: "",
    filingStatus: status ?? "Single",
    spouseFirstName: joint || status === "MFS" ? "Spouse" : null, spouseLastName: joint || status === "MFS" ? `Scenario${s.id}` : null,
    spouseSSN: joint || status === "MFS" ? "900-00-2000" : null, spouseDateOfBirth: joint ? dob(spouseAge) : null, spouseOccupation: null,
    dependents,
    routingNumber: "", accountNumber: "", accountType: "Checking",
    w2Records: w2s, interest1099s, dividend1099s,
    totalWages: w2s.reduce((a, w) => a + w.wages, 0), totalInterest: interest, totalDividends: qual, totalQualifiedDividends: qual,
    businessIncome: null, scheduleCs: scheduleCs.length ? scheduleCs : undefined,
    capitalSales: capitalSales.length ? capitalSales : undefined,
    ssa1099s: ssa.length ? ssa : undefined,
    retirement1099Rs: pensions.length ? pensions.map((p, i) => ({
      recipient: p.who, payerName: `Pension ${i + 1}`, payerTin: "00-0000000", payerStreet: "", payerCity: "", grossDistribution: p.amount,
      taxableAmount: p.amount, taxableAmountNotDetermined: false, totalDistribution: false, federalWithheld: 0, distributionCode: "7",
    })) as FakeTaxpayer["retirement1099Rs"] : undefined,
    unemployment1099Gs: unemployment ? [{ payerName: "State", payerTin: "00-0000000", compensation: unemployment, repaidThisYear: 0, federalWithheld: 0 }] : undefined,
    dependentCare,
    blind: v("Blind (1=yes)") === "1", spouseBlind: joint && v("Spouse Blind (1=yes)") === "1",
    educatorExpenses: n("educatorExpense") ? { primary: n("educatorExpense") } : undefined,
    studentLoanInterestPaid: n("studentLoanInterest") || undefined,
    traditionalIraContributions: ira ? { primary: ira } : undefined,
    vehicleLoans: carLoan ? [{ vin: "1HGCM82633A004352", originated: `01/15/${YEAR}`, interestPaid: carLoan, newVehicle: true, usAssembly: true, personalUse: true, firstLien: true }] : undefined,
    rentalIncome: null, capitalGains: null, socialSecurityBenefits: null,
    takesStandardDeduction: !itemizedAny, itemizedDeductionTotal: null,
    itemized: itemizedAny ? {
      medicalExpenses: medical || undefined, stateLocalTax: salt ? { kind: "income", amount: salt } : undefined,
      mortgageInterest1098: mortgage || undefined, charityCash: charity || undefined, mortgageInsurancePremiums: mip || undefined,
    } : undefined,
    preparerPtin: null,
    ssnValidForEmployment: selfSsn ? undefined : false,
    spouseSsnValidForEmployment: joint || status === "MFS" ? (spouseSsn ? undefined : false) : undefined,
  } as FakeTaxpayer;

  const theirs = n("Net pre-tax income");
  // Their "Net pre-tax income" is wages (after deferrals), pensions, self-employment, interest, dividends,
  // gains and unemployment, plus the taxable part of Social Security; compare it before Social Security.
  const ours = Math.round(wagesTotal + pensions.reduce((a, p) => a + p.amount, 0) + scheduleCs.reduce((a, c) => a + c.grossReceipts - (c.expenses.supplies ?? 0), 0)
    + interest + qual + n("ShortTermGains(or losses)") + n("OtherLongTermGains(or losses)") + unemployment);
  return { scenario: s, taxpayer: out.size ? undefined : taxpayer, outOfScope: [...out], incomeCheck: { theirs, ours } };
}

export interface ComparedLine { label: string; theirs: number; ours: number }

/** The estimator's computation rows and the engine's matching figures. */
export const TWE_LINES: Array<{ label: string; row: string; pick: (r: ReturnLines) => number }> = [
  { label: "Total adjustments", row: "Total Adjustments", pick: (r) => r.adjustments },
  { label: "AGI", row: "AGI", pick: (r) => r.agi },
  { label: "Deductions incl. Schedule 1-A", row: "Total standard or itemized deductions", pick: (r) => r.deduction + r.additionalDeductions },
  { label: "Senior deduction", row: "Additional Elder Deduction (70103)", pick: (r) => r.schedule1A?.line37 ?? 0 },
  { label: "Tips deduction", row: "No tax on tips deduction", pick: (r) => r.schedule1A?.tips?.line13 ?? 0 },
  { label: "Overtime deduction", row: "No tax on overtime deduction", pick: (r) => r.schedule1A?.overtime?.line21 ?? 0 },
  { label: "Mortgage insurance premiums", row: "Mortgate insurance premium deduction", pick: (r) => r.scheduleA?.line8d ?? 0 },
  { label: "Car loan interest deduction", row: "No tax on car loan interest deduction", pick: (r) => r.schedule1A?.carLoan?.line30 ?? 0 },
  { label: "QBI deduction", row: "QBI deduction", pick: (r) => r.qbiDeduction },
  { label: "Taxable income", row: "Taxable income", pick: (r) => r.taxableIncome },
  { label: "Tax before credits", row: "Income tax before credits", pick: (r) => r.taxBeforeCredits },
  { label: "CTC + ODC", row: "CTC + Credit for Other Dep", pick: (r) => r.childAndOtherDependentCredit },
  { label: "Nonrefundable credits", row: "Total non-refundable credits", pick: (r) => r.totalCredits },
  { label: "Additional CTC", row: "Addl CTC", pick: (r) => r.additionalChildTaxCredit },
  { label: "EITC", row: "EITC", pick: (r) => r.earnedIncomeCredit },
  { label: "SE tax", row: "Self-Employment Tax", pick: (r) => r.schedule2.seTax },
  { label: "Additional Medicare Tax", row: "Additional Medicare Tax:", pick: (r) => r.schedule2.additionalMedicareTax },
  { label: "NIIT", row: "NetInvestmentIncomeTax", pick: (r) => r.schedule2.niit },
  { label: "Total tax after refundable credits", row: "Total tax after refundable credits", pick: (r) => r.totalTax - r.refundableCredits },
];

/** Compare one in-scope scenario; returns every line with both figures. */
export function compareTwe(c: TweCase): ComparedLine[] {
  if (!c.taxpayer) return [];
  const r = computeReturn(c.taxpayer);
  // The expected rows come after "Summary Table".
  const start = c.scenario.all.findIndex(([k]) => k === "Summary Table");
  const expected = new Map<string, number>();
  for (const [k, val] of c.scenario.all.slice(start)) if (k && !expected.has(k)) expected.set(k, money(val));
  return TWE_LINES.map((l) => ({ label: l.label, theirs: expected.get(l.row) ?? 0, ours: Math.round(l.pick(r)) }));
}
