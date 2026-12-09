/**
 * Schedule C (Form 1065) (Rev. December 2014), additional information for Schedule M-3 filers: attached
 * by every partnership that files Schedule M-3 (src/entity/partnership.ts, ScheduleM3). All six answers
 * are No for the partnerships built here: no transfers with partners needing disclosure under Regs.
 * § 1.707-8, nothing on Schedule M-3 Part II lines 7 and 8 (no income from other partnerships), no intangible
 * assets moving to or from related persons, and no change in an accounting principle or a tax accounting
 * method.
 *
 * Filled from view.document.partnership. The Yes box of each question is the left one.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { PartnershipReturn } from "../entity/partnership";
import { BLANK, FieldMap, MappedField, OFF, checkIf } from "./types";

const filer = (t: FakeTaxpayer): PartnershipReturn | undefined => {
  const c = t.document?.partnership;
  return c?.m3 ? c : undefined;
};
const full = (name: string) => `topmostSubform[0].Page1[0].${name}`;

function f1065sc(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (name: string, key: string, value: (c: PartnershipReturn) => string, text = false) => {
    fields[full(name)] = { key, value: (t) => { const c = filer(t); return c ? value(c) : BLANK; }, ...(text ? { text } : {}) };
  };
  add("f1_06_0_[0]", "name", (c) => c.name, true);
  add("f1_04_0_[0]", "ein", (c) => c.ein, true);
  for (let q = 1; q <= 6; q++) {
    const box = `c1_${String(2 * q).padStart(2, "0")}_0_`;
    add(`${box}[0]`, `question${q}.yes`, () => OFF);
    add(`${box}[1]`, `question${q}.no`, () => checkIf(true));
  }
  return { formId: "f1065sc", taxYear: 2025, strict: true, fields };
}

export const F1065SC_MAPS: FieldMap[] = [f1065sc()];
