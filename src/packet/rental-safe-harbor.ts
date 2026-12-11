/**
 * The Rev. Proc. 2019-38 statement (section 3.03(D)) a household relying on the rental real estate enterprise safe
 * harbor attaches to its return, here behind Schedule E: each enterprise's properties (address and rental category),
 * the properties acquired and disposed of during the year, and the representation that the requirements are met.
 * The final revenue procedure asks for no signature.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import { scheduleEEnterprises } from "../tax/rental";
import { Statement } from "./statement-pages";
import { scheduleEPropertyLabel } from "../fieldmaps/schedules-ae";

const CATEGORY: Record<number, string> = { 1: "residential (single family)", 2: "residential (multi-family)", 4: "commercial" };

export function scheduleESafeHarbor(t: FakeTaxpayer): Statement[] {
  const ents = t.rentalSafeHarbor ? scheduleEEnterprises(t) : [];
  if (!ents.length) return [];
  const p = t.rentals!;
  const name = (i: number) => `Property ${scheduleEPropertyLabel(i, p.length)}, ${p[i].address} (${CATEGORY[p[i].propertyType] ?? "other"})`;
  const nnn = p.map((_, i) => i).filter((i) => p[i].tripleNet);
  const line = (label: string) => ({ label, informational: true as const });
  const who = t.filingStatus === "MFJ" ? "The taxpayers rely" : "The taxpayer relies";
  return [{
    id: "Rev. Proc. 2019-38", title: "Statement — Rental Real Estate Enterprise Safe Harbor (Rev. Proc. 2019-38)",
    lines: [
      line(`${who} on the safe harbor of Rev. Proc. 2019-38 for ${t.taxYear}, treating all similar properties as a single rental real estate enterprise; `
        + `each enterprise below is a separate trade or business for section 199A (Form 8995 or 8995-A line 1).`),
      ...ents.flatMap((e, j) => [
        line(`Enterprise ${j + 1}: ${e.category} rental real estate. Properties included:`),
        ...e.properties.map((i) => line(`    ${name(i)}`)),
      ]),
      line(`Acquired during ${t.taxYear}: none.`),
      line(`Disposed of during ${t.taxYear}: none.`),
      ...(nnn.length ? [line(`Not included (leased under a triple net lease, Rev. Proc. 2019-38 section 3.05(B)): ${nnn.map(name).join("; ")}.`)] : []),
      line(`Representation: the requirements of Rev. Proc. 2019-38 have been satisfied for each enterprise. Separate books and records are kept for each; `
        + `250 or more hours of rental services were performed for each, in at least three of the five years ending with ${t.taxYear} for an enterprise in existence four years or more; `
        + `and contemporaneous records of those services (hours, description, dates and who performed them) are kept.`),
    ],
  }];
}
