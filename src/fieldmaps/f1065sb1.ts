/**
 * Schedule B-1 (Form 1065) (Rev. August 2019), partners owning 50% or more: attached when Schedule B
 * question 2b is Yes. That happens only when the household partner rents the partnership its building (a
 * self-rental, src/faker/self-rental.ts, 51–90%). Every partner here is an individual, so Part I (entities,
 * question 2a) is blank. Part II lists the household partner: name, SSN, citizenship and percentage. Profit,
 * loss and capital percentages are the same here, so the maximum is that one figure. Family members with no
 * interest of their own aren't listed: per Example 2 of the form's instructions, family attribution applies
 * only to someone who owns an interest directly or through an entity.
 *
 * Filled from view.document.partnership.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import { majorityPartners, type PartnershipReturn } from "../entity/partnership";
import { BLANK, FieldMap, MappedField } from "./types";

const filer = (t: FakeTaxpayer): PartnershipReturn | undefined => {
  const c = t.document?.partnership;
  return c && majorityPartners(c).length ? c : undefined;
};
const full = (name: string) => `topmostSubform[0].Page1[0].${name}[0]`;
const pct = (n: number) => `${(Math.round(n * 1000) / 1000).toFixed(3).replace(/\.?0+$/, "")}%`;

function f1065sb1(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (name: string, key: string, value: (c: PartnershipReturn) => string) => {
    fields[full(name)] = { key, value: (t) => { const c = filer(t); return c ? value(c) : BLANK; }, text: true };
  };
  add("f1_1", "name", (c) => c.name);
  add("f1_2", "ein", (c) => c.ein);
  // Part I: seven rows of five columns, f1_3 to f1_37. Blank.
  for (let row = 1; row <= 7; row++) for (let col = 0; col < 5; col++) {
    add(`PartITable[0].TableBodyRow${row}[0].f1_${3 + 5 * (row - 1) + col}`, `partI.row${row}.${"abcde"[col]}`, () => BLANK);
  }
  // Part II: seven rows of four columns, f1_38 to f1_65.
  const cols = ["name", "tin", "citizenship", "percentage"] as const;
  for (let row = 1; row <= 7; row++) cols.forEach((col, j) => {
    add(`PartIITable[0].TableBodyRow${row}[0].f1_${38 + 4 * (row - 1) + j}`, `partII.row${row}.${col}`, (c) => {
      const p = majorityPartners(c)[row - 1];
      if (!p) return BLANK;
      return col === "name" ? `${p.firstName} ${p.lastName}` : col === "tin" ? p.ssn : col === "citizenship" ? "United States" : pct(p.pct);
    });
  });
  return { formId: "f1065sb1", taxYear: 2025, strict: true, fields };
}

export const F1065SB1_MAPS: FieldMap[] = [f1065sb1()];
