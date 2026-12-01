/**
 * K-1 investor: the random household plus 10–25 Schedules K-1 (2025 and later) from partnerships,
 * S corporations and estates or trusts, each with its supplemental statement, and a W-2 from each
 * S corporation the household works in. Large, tax-consistent packets for K-1 extraction testing.
 *
 * Earlier years (no K-1 forms are mapped before 2025) are the plain random household.
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer } from "./taxpayer";
import { createTaxpayer as createRandom } from "./factory_original_random";
import { K1_FIRST_YEAR, addOwnerW2s, drawK1s } from "./k1";

export function createTaxpayer(seed?: number, taxYear = 2025): FakeTaxpayer {
  const t = createRandom(seed, taxYear);
  if (taxYear < K1_FIRST_YEAR || process.env.K1S === "0") return t;
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 53);
  t.w2Records = t.w2Records.filter((w) => !(t.k1s ?? []).some((k) => k.ein === w.employerEin));   // drop any owner W-2s from the random draw
  t.k1s = drawK1s(t, f.number.int({ min: 10, max: 25 }));
  addOwnerW2s(t);
  return t;
}
