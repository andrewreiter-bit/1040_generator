/**
 * The household's own rentals as a § 199A trade or business, drawn AFTER every other draw (each from its own seeded
 * stream, so seeds keep their earlier values):
 *
 * - addRentalPortfolio: about a third of households with a rental own 1–4 more properties (past three, Schedule E
 *   Part I continues on another copy): single family 40%, multi-family 25%, commercial 35%. About 35% of commercial properties are
 *   leased triple net: the tenant pays the taxes, insurance, maintenance and utilities, so those lines are empty.
 *   Each new property is owned and managed like the first one; most make money (rents 100–145% of expenses), about
 *   one in five runs at a loss. `rentalIncome` is updated to the new Schedule E total.
 * - addScheduleEQbi: about 60% of households with rentals treat them as a § 199A trade or business (every property
 *   but a triple-net one, which isn't), and about 75% of those rely on the Rev. Proc. 2019-38 safe harbor
 *   (`rentalSafeHarbor`): their residential and commercial properties are then two rental real estate
 *   enterprises, and the statement goes behind Schedule E. The rest are each a § 162 trade or business.
 *
 * UBIA (`ubia`) is each property's depreciable cost: the building and its improvements, land left out (the
 * depreciation report's figures; every property is inside its recovery period).
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer, RentalProperty } from "./taxpayer";
import { scheduleE } from "../tax/rental";
import { cents } from "../tax/rounding";
import { isRoyalty } from "../tax/passive";
import { zipInState } from "./zip";

const round2 = (n: number) => Math.round(n * 100) / 100;
const dollars = (f: Faker, min: number, max: number) => round2(f.number.float({ min, max, fractionDigits: 2 }));

/** A property's recovery period: 39 years for nonresidential real property (commercial, or a self-rental's business building), else 27.5. */
export const rentalLife = (p: RentalProperty) => (p.propertyType === 4 || p.propertyType === 7 ? 39 : 27.5);

/** Types that can be part of a § 199A rental trade or business here (not vacation homes, land, royalties or self-rentals). */
const BUSINESS_TYPES = new Set([1, 2, 4]);

function drawProperty(f: Faker, like: RentalProperty): RentalProperty {
  const r = f.number.float({ min: 0, max: 1, fractionDigits: 3 });
  const type = r < 0.4 ? 1 : r < 0.65 ? 2 : 4;
  const commercial = type === 4;
  const tripleNet = commercial && f.datatype.boolean({ probability: 0.35 });
  const basis = commercial ? dollars(f, 250000, 900000) : dollars(f, 120000, 400000);
  const life = commercial ? 39 : 27.5;
  const scale = commercial ? 2.5 : 1;
  const mortgaged = f.datatype.boolean({ probability: 0.65 });
  const pick = (p: number, min: number, max: number) => (f.datatype.boolean({ probability: p }) ? dollars(f, min * scale, max * scale) : undefined);
  const insurance = dollars(f, 600 * scale, 2500 * scale), taxes = dollars(f, 1500 * scale, 7000 * scale), repairs = dollars(f, 200 * scale, 4000 * scale);
  const cleaning = pick(0.5, 150, 1500), utilities = pick(0.4, 300, 2500), management = pick(0.4, 900, 3600);
  const mortgage = mortgaged ? dollars(f, 3000 * scale, 15000 * scale) : undefined;
  const depreciation = round2(basis / life);
  const expenses: RentalProperty["expenses"] = {
    ...(tripleNet ? {} : { insurance, taxes, repairs, cleaningMaintenance: cleaning, utilities }),
    managementFees: management, mortgageInterest: mortgage, depreciation,
  };
  const total = round2(Object.values(expenses).reduce((s: number, v) => s + (v ?? 0), 0));
  const loss = f.datatype.boolean({ probability: 0.2 });
  const rents = round2(total * (loss ? f.number.float({ min: 0.75, max: 0.98, fractionDigits: 3 }) : f.number.float({ min: 1, max: 1.45, fractionDigits: 3 })));
  const state = f.location.state({ abbreviated: true });
  return {
    address: `${f.location.streetAddress()}, ${f.location.city()}, ${state} ${zipInState(state, f.location.zipCode("#####"))}`,
    propertyType: type, fairRentalDays: 365, personalUseDays: 0, qualifiedJointVenture: false,
    ...(like.activeParticipation !== undefined ? { activeParticipation: like.activeParticipation } : {}),
    ...(like.materialParticipation !== undefined ? { materialParticipation: like.materialParticipation } : {}),
    ...(like.owner ? { owner: like.owner } : {}),
    ...(tripleNet ? { tripleNet: true as const } : {}),
    ubia: round2(depreciation * life),
    rents, royalties: 0, expenses,
  };
}

export function addRentalPortfolio(t: FakeTaxpayer): void {
  const first = t.rentals?.[0];
  if (!first || t.rentals!.length !== 1 || !BUSINESS_TYPES.has(first.propertyType)) return;
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 563);
  if (!f.datatype.boolean({ probability: 0.35 })) return;
  const n = f.number.int({ min: 1, max: 4 });
  for (let i = 0; i < n; i++) t.rentals!.push(drawProperty(f, first));
  t.rentalIncome = round2(scheduleE(t.rentals!, cents).columns.reduce((a, c) => a + c.net, 0));
}

export function addScheduleEQbi(t: FakeTaxpayer): void {
  const rentals = (t.rentals ?? []).filter((p) => BUSINESS_TYPES.has(p.propertyType) && !isRoyalty(p) && !p.tripleNet);
  if (!rentals.length || t.rentalSafeHarbor !== undefined || rentals.some((p) => p.qbi)) return;   // a self-rental's qbi is its own
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 569);
  if (!f.datatype.boolean({ probability: 0.6 })) return;
  for (const p of rentals) p.qbi = true;
  t.rentalSafeHarbor = f.datatype.boolean({ probability: 0.75 });
}
