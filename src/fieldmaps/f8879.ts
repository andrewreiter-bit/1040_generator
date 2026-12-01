/**
 * Form 8879, IRS e-file Signature Authorization (Rev. January 2021, used for 2023–2025).
 *
 *   Header    taxpayer and spouse names and SSNs; the Submission ID stays blank (it's assigned when
 *             the return is transmitted, after the form is signed)
 *   Part I    tax year; lines 1–5 in whole dollars: AGI (1040 line 11), total tax (line 24), federal
 *             income tax withheld from Forms W-2 and 1099 (lines 25a + 25b), refund (line 35a),
 *             amount owed (line 37)
 *   Part II   PINs: the taxpayer (and, on a joint return, the spouse) authorize the ERO to enter a
 *             5-digit PIN; the ERO's firm name; the ERO's EFIN (6 digits) and PIN (5 digits)
 *
 * The PINs, firm and EFIN are drawn from the household seed (synthetic, same on every run).
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import { computeReturn } from "../tax/compute";
import { BLANK, CHECK, FieldMap, MappedField, OFF } from "./types";

const P = "topmostSubform[0].Page1[0].";
const source = (t: FakeTaxpayer) => t.document?.source ?? t;
const dollars = (n: number) => String(Math.round(n));

/** Deterministic digits from the household seed. */
const digits = (seed: number, salt: number, n: number) => {
  let x = (seed * 2654435761 + salt * 40503) >>> 0;
  let out = "";
  while (out.length < n) { x = (x * 1103515245 + 12345) >>> 0; out += String(x % 10); }
  return out.replace(/^0/, "4");
};

const FIRMS = ["Lakeside Tax Services", "Summit Tax & Accounting", "Riverbend Tax Preparation", "Northgate Tax Associates", "Cedar Street Tax Group"];

/** The ERO (preparer firm) and PINs on a household's Form 8879. */
export function eroFor(t: FakeTaxpayer) {
  return {
    firm: FIRMS[t.seed % FIRMS.length],
    efin: digits(t.seed, 1, 6),
    eroPin: digits(t.seed, 2, 5),
    taxpayerPin: digits(t.seed, 3, 5),
    spousePin: digits(t.seed, 4, 5),
  };
}

function form8879(taxYear: number): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (name: string, key: string, value: (t: FakeTaxpayer) => string, text = false) => {
    fields[`${P}${name}`] = { key, value: (t) => value(source(t)), ...(text ? { text } : {}) };
  };
  const joint = (t: FakeTaxpayer) => t.filingStatus === "MFJ";
  const r = (t: FakeTaxpayer) => computeReturn(t);
  add("f1_01[0]", "sid", () => BLANK, true);
  add("f1_02[0]", "taxpayerName", (t) => `${t.firstName} ${t.middleInitial ? t.middleInitial + " " : ""}${t.lastName}`.replace(/\s+/g, " "), true);
  add("f1_03[0]", "ssn", (t) => t.ssn, true);
  add("f1_04[0]", "spouseName", (t) => (joint(t) && t.spouseFirstName ? `${t.spouseFirstName} ${t.spouseLastName ?? t.lastName}` : BLANK), true);
  add("f1_05[0]", "spouseSsn", (t) => (joint(t) ? t.spouseSSN ?? BLANK : BLANK), true);
  add("PARTI[0].f1_06[0]", "taxYear", (t) => String(t.taxYear), true);
  add("f1_07[0]", "line1", (t) => dollars(r(t).agi));
  add("f1_08[0]", "line2", (t) => dollars(r(t).totalTax));
  add("f1_09[0]", "line3", (t) => dollars(r(t).w2Withholding + r(t).form1099Withholding));
  add("f1_10[0]", "line4", (t) => (r(t).refund > 0 ? dollars(r(t).refund) : BLANK));
  add("f1_11[0]", "line5", (t) => (r(t).amountOwed > 0 ? dollars(r(t).amountOwed) : BLANK));
  add("TaxpayersPIN_ReadOrder[0].c1_1[0]", "taxpayer.eroEnters", () => CHECK);
  add("TaxpayersPIN_ReadOrder[0].f1_12[0]", "taxpayer.eroFirm", (t) => eroFor(t).firm, true);
  add("Pin[0].f1_13[0]", "taxpayer.pin", (t) => eroFor(t).taxpayerPin, true);
  add("c1_1[0]", "taxpayer.selfEnters", () => OFF);
  add("SpousesPIN_ReadOrder[0].c1_2[0]", "spouse.eroEnters", (t) => (joint(t) ? CHECK : OFF));
  add("SpousesPIN_ReadOrder[0].f1_14[0]", "spouse.eroFirm", (t) => (joint(t) ? eroFor(t).firm : BLANK), true);
  add("PIN[0].f1_15[0]", "spouse.pin", (t) => (joint(t) ? eroFor(t).spousePin : BLANK), true);
  add("c1_2[0]", "spouse.selfEnters", () => OFF);
  add("EROPin[0].f1_16[0]", "eroEfinPin", (t) => `${eroFor(t).efin}${eroFor(t).eroPin}`, true);
  return { formId: "f8879", taxYear, strict: true, fields };
}

export const F8879_MAPS: FieldMap[] = [2023, 2024, 2025].map(form8879);
