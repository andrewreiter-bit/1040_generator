/**
 * § 199A statements on rental K-1s. A rental real estate activity is a trade or business for § 199A when it rises
 * to a § 162 trade or business or meets the Rev. Proc. 2019-38 safe harbor; about 60% of the drawn rental K-1s
 * from partnerships and S corporations get a statement (1065 box 20 code Z, 1120-S box 17 code V), and about 75%
 * of those rely on the safe harbor (the entity attaches its statement).
 *
 * The trades or businesses are the entity's (src/entity/common.ts, rentalEnterprises): under the safe harbor its
 * residential and its commercial properties are separate enterprises, and an entity with both aggregates them
 * (Reg. 1.199A-4: it owns all of both, same tax year, no SSTB, and they share centralized management and are run
 * in coordination), reporting one item with an aggregation statement; under § 162 its rentals are one. A property
 * leased triple net is in none. The statement's figures are the owner's share of theirs:
 *   QBI     the properties' net (box 2 less what triple-net properties earn; a § 1231 gain is reported apart),
 *   W-2     a rental S corporation's payroll on those properties (the working owner's pay); a partnership has none,
 *   UBIA    the cost of those buildings held at year end (land isn't qualified property, and a building sold during
 *           the year isn't held at its end), all within their depreciable period.
 * For an entity that isn't built (too large for the forms modelled), its Form 8825 as it would be drawn.
 * A rental entity whose properties are all leased triple net has no trade or business, and no statement.
 * Drawn after the K-1s and the owners' W-2s, from its own seeded stream per K-1.
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer, K1RentalQbi } from "../faker/taxpayer";
import { includedK1s } from "../tax/k1";
import { partnerships } from "./partnership";
import { sCorporations } from "./s-corp";
import { buildRentals, drawBooks, rentalQbiOf, type Form8825 } from "./common";

const round2 = (x: number) => Math.round(x * 100) / 100 + 0;

export function addRentalQbi(t: FakeTaxpayer): void {
  const drawn = (t.k1s ?? []).map((k, i) => {
    if (!k.rentalRealEstate || k.qbi || (k.type !== "partnership" && k.type !== "sCorp")) return undefined;
    const f = new Faker({ locale: [en] });
    f.seed(t.seed * 7919 + 433 + 13 * i);
    const go = f.datatype.boolean({ probability: 0.6 });
    const safeHarbor = f.datatype.boolean({ probability: 0.75 });
    return go ? { k, safeHarbor } : undefined;
  }).filter((x) => !!x);
  if (!drawn.length) return;
  // A placeholder while the entities are built (their properties don't depend on the statement).
  for (const { k } of drawn) k.qbi = { qbi: 0, w2Wages: 0, ubia: 0, sstb: false };
  const included = includedK1s(t);
  const books = new Map<number, Form8825>();
  for (const r of partnerships(t)) if ("partnership" in r && r.partnership.form8825) books.set(r.partnership.k1Index, r.partnership.form8825);
  for (const r of sCorporations(t)) if ("corp" in r && r.corp.form8825) books.set(r.corp.k1Index, r.corp.form8825);
  for (const { k, safeHarbor } of drawn) {
    const i = included.indexOf(k);
    const f = i < 0 ? undefined : books.get(i) ?? buildRentals(drawBooks(t, i), round2(k.rentalRealEstate / (k.ownershipPct / 100)), 0, t.state);
    const rental = f && rentalQbiOf(f, safeHarbor);
    if (!rental) { delete k.qbi; continue; }
    const share = (fn: (b: K1RentalQbi["businesses"][number]) => number) => round2(rental.businesses.reduce((a, b) => a + fn(b), 0) * k.ownershipPct / 100);
    k.qbi = { qbi: share((b) => b.qbi), w2Wages: share((b) => b.w2Wages), ubia: share((b) => b.ubia), sstb: false, rental };
  }
}
