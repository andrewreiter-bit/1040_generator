/**
 * Self-rentals: a building the household rents to its own business. Drawn right after the K-1s (before anything that
 * reads a K-1's ownership), from its own seeded stream.
 *
 * About 30% of households with an S corporation or partnership they materially participate in own the building it
 * operates from: their stake becomes a majority (51–90%), so the lessee is commonly controlled (Reg. 1.199A-4(b)(1)(i)),
 * and the building (the entity's address) is a Schedule E self-rental (code 7). A partnership lessee's Form 1065
 * answers Schedule B question 2b "Yes" and attaches Schedule B-1 for the household partner. Rent is 115–160% of the building's costs; the entity's rent deduction includes it.
 *
 * § 199A: the rental is a trade or business under Reg. 1.199A-1(b)(14) (rented to a commonly controlled trade or
 * business), its own Form 8995 / 8995-A row, never part of a Rev. Proc. 2019-38 enterprise; it's an SSTB when the
 * lessee is (Reg. 1.199A-5(c)(2)). When the lessee isn't an SSTB, about half aggregate it with the lessee's business
 * under Reg. 1.199A-4(b)(1) (Schedule B (Form 8995-A)).
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer, RentalProperty } from "./taxpayer";
import { scheduleE } from "../tax/rental";
import { cents } from "../tax/rounding";

const round2 = (n: number) => Math.round(n * 100) / 100;
const dollars = (f: Faker, min: number, max: number) => round2(f.number.float({ min, max, fractionDigits: 2 }));

export function addSelfRental(t: FakeTaxpayer): void {
  const ks = t.k1s ?? [];
  const candidates = ks.map((k, i) => i).filter((i) => {
    const k = ks[i];
    return (k.type === "sCorp" || k.type === "partnership") && k.materialParticipation && !k.ptp
      && k.ordinaryIncome !== 0 && k.rentalRealEstate === 0 && !!k.qbi;
  });
  if (!candidates.length || (t.rentals ?? []).some((p) => p.propertyType === 7)) return;
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 577);
  if (!f.datatype.boolean({ probability: 0.3 })) return;
  const k = ks[f.helpers.arrayElement(candidates)];
  k.ownershipPct = round2(f.number.float({ min: 51, max: 90, fractionDigits: 2 }));
  // A larger stake means a smaller payroll behind the K-1's share of W-2 wages: keep it at least $200,000, room for
  // the owner's own W-2 (at most $150,000, drawn later) and others'.
  k.qbi!.w2Wages = Math.max(k.qbi!.w2Wages, round2(k.ownershipPct / 100 * 200000));
  const basis = dollars(f, 250000, 900000);
  const depreciation = round2(basis / 39);
  const mortgaged = f.datatype.boolean({ probability: 0.6 });
  const expenses: RentalProperty["expenses"] = {
    insurance: dollars(f, 1500, 6000), taxes: dollars(f, 4000, 18000), repairs: dollars(f, 500, 6000),
    mortgageInterest: mortgaged ? dollars(f, 6000, 30000) : undefined, depreciation,
  };
  const total = round2(Object.values(expenses).reduce((s: number, v) => s + (v ?? 0), 0));
  const rents = round2(total * f.number.float({ min: 1.15, max: 1.6, fractionDigits: 3 }));
  const aggregate = !k.qbi!.sstb && f.datatype.boolean({ probability: 0.5 });
  const property: RentalProperty = {
    address: k.entityAddress, propertyType: 7, fairRentalDays: 365, personalUseDays: 0, qualifiedJointVenture: false,
    activeParticipation: true,   // not materialParticipation: that flag is the real estate professional test
    ...(k.owner && k.owner !== "primary" ? { owner: k.owner } : {}),
    qbi: true, lessee: { ein: k.ein, name: k.entityName },
    ...(aggregate ? { aggregateWithLessee: true as const } : {}),
    ubia: round2(depreciation * 39),
    rents, royalties: 0, expenses,
  };
  t.rentals = [...(t.rentals ?? []), property];
  t.rentalIncome = round2(scheduleE(t.rentals, cents).columns.reduce((a, c) => a + c.net, 0));
}

/** The rent the household's self-rental charges the entity with this EIN (part of the entity's rent deduction). */
export const selfRentPaidBy = (t: FakeTaxpayer, ein: string) =>
  round2((t.rentals ?? []).filter((p) => p.propertyType === 7 && p.lessee?.ein === ein).reduce((a, p) => a + p.rents, 0));
