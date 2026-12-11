/**
 * § 199A statements on rental K-1s. A rental real estate activity is a trade or business for § 199A when it rises
 * to a § 162 trade or business (or meets the Rev. Proc. 2019-38 safe harbor); about 60% of the drawn rental K-1s
 * from partnerships and S corporations get a statement (1065 box 20 code Z, 1120-S box 17 code V). Its figures
 * are the entity's, in the owner's share:
 *   QBI     box 2 (the net rental real estate income or loss; a § 1231 gain is reported apart from it),
 *   W-2     a rental S corporation's payroll, which is the working owner's W-2 from it; a rental partnership has none,
 *   UBIA    the cost of the buildings the entity holds at year end (land isn't qualified property, and a building
 *           sold during the year isn't held at its end), all within their depreciable period. For an entity
 *           that isn't built (too large for the forms modelled), its Form 8825 properties as they would be drawn.
 * Drawn after the K-1s and the owners' W-2s, from its own seeded stream per K-1.
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer } from "../faker/taxpayer";
import { includedK1s } from "../tax/k1";
import { partnerships } from "./partnership";
import { sCorporations } from "./s-corp";
import { buildRentals, drawBooks, type Form8825 } from "./common";

const round2 = (x: number) => Math.round(x * 100) / 100 + 0;

export function addRentalQbi(t: FakeTaxpayer): void {
  const drawn = (t.k1s ?? []).filter((k, i) => {
    if (!k.rentalRealEstate || k.qbi || (k.type !== "partnership" && k.type !== "sCorp")) return false;
    const f = new Faker({ locale: [en] });
    f.seed(t.seed * 7919 + 433 + 13 * i);
    if (!f.datatype.boolean({ probability: 0.6 })) return false;
    const wages = k.type === "sCorp" ? round2((t.w2Records ?? []).filter((w) => w.employerEin === k.ein).reduce((a, w) => a + w.wages, 0)) : 0;
    k.qbi = { qbi: k.rentalRealEstate, w2Wages: round2(wages * k.ownershipPct / 100), ubia: 0, sstb: false };
    return true;
  });
  if (!drawn.length) return;
  // UBIA from the entity's books: build the entities behind the K-1s (their buildings don't depend on the UBIA).
  const held = (f?: Form8825) => round2((f?.properties ?? []).filter((x) => !x.sold).reduce((a, x) => a + x.building, 0));
  const included = includedK1s(t);
  const books = new Map<number, number>();
  for (const r of partnerships(t)) if ("partnership" in r) books.set(r.partnership.k1Index, held(r.partnership.form8825));
  for (const r of sCorporations(t)) if ("corp" in r) books.set(r.corp.k1Index, held(r.corp.form8825));
  for (const k of drawn) {
    const i = included.indexOf(k);
    if (i < 0) continue;
    const cost = books.get(i) ?? held(buildRentals(drawBooks(t, i), round2(k.rentalRealEstate / (k.ownershipPct / 100)), 0, t.state));
    k.qbi!.ubia = round2(cost * k.ownershipPct / 100);
  }
}
