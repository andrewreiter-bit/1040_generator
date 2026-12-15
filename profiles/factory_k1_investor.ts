/**
 * K-1 investor: the random household plus 10–25 Schedules K-1 (2025 and later) from partnerships,
 * S corporations and estates or trusts, each with its supplemental statement, and a W-2 from each
 * S corporation the household works in; 20–60 brokerage trades reported on 1–3 consolidated broker
 * statements; and a depreciation deduction on any Schedule C. Large, tax-consistent packets.
 *
 * Earlier years (no K-1 forms are mapped before 2025) are the plain random household.
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer } from "./taxpayer";
import { createTaxpayer as createRandom } from "./factory_original_random";
import { K1_FIRST_YEAR, addOwnerW2s, addRealEstateProfessional, addSection1231Lookback, drawK1s, addPtps } from "./k1";
import { addPtpSales } from "./ptp-sale";
import { addSection199aDividends } from "./reit-dividends";
import { addSelfRental } from "./self-rental";
import { addRentalQbi } from "./rental-qbi";
import { addBusinessDepreciation, addEstimatedPayments, addTrades } from "./trades";

export function createTaxpayer(seed?: number, taxYear = 2025): FakeTaxpayer {
  const t = createRandom(seed, taxYear);
  if (taxYear < K1_FIRST_YEAR || process.env.K1S === "0") return t;
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 53);
  t.w2Records = t.w2Records.filter((w) => !(t.k1s ?? []).some((k) => k.ein === w.employerEin));   // drop any owner W-2s from the random draw
  t.k1s = drawK1s(t, f.number.int({ min: 10, max: 25 }));
  addSelfRental(t);   // before anything that reads a K-1's ownership
  addPtps(t);
  addSection1231Lookback(t);
  addOwnerW2s(t);
  addRealEstateProfessional(t);
  addRentalQbi(t);
  // A large investor return: 20–60 brokerage trades on consolidated statements, and depreciation on
  // any Schedule C business (both from their own seeded streams).
  addTrades(t, f.number.int({ min: 20, max: 60 }));
  addPtpSales(t);   // PTP units sold: after the trades, which replace the sales
  addBusinessDepreciation(t);
  addSection199aDividends(t);   // the new brokerage accounts' box 5
  addEstimatedPayments(t);   // last: covers the balance the rest leaves due
  return t;
}
