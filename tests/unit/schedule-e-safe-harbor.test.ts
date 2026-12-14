/**
 * The household's own rentals as a § 199A trade or business (src/faker/landlord.ts): more properties, triple-net
 * leases, the Rev. Proc. 2019-38 safe harbor's enterprises on Form 8995 / 8995-A, and the statement behind Schedule E.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { computeReturn } from "../../src/tax/compute";
import { scheduleE, scheduleEEnterprises } from "../../src/tax/rental";
import { cents } from "../../src/tax/rounding";
import { rentalLife } from "../../src/faker/landlord";
import { scheduleESafeHarbor } from "../../src/packet/rental-safe-harbor";
import { rentalAssets } from "../../src/packet/depreciation";
import { documentsFor } from "../../src/tax/documents";
import { getFieldMap } from "../../src/fieldmaps";
import { scheduleECopies } from "../../src/fieldmaps/schedules-ae";
import { sCorporations } from "../../src/entity/s-corp";
import { majorityPartners, partnerships, type PartnershipReturn } from "../../src/entity/partnership";

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const ALL = ["jordan_single", "rivera_mfj", "k1_investor"].flatMap((p) => Array.from({ length: 120 }, (_, i) => loadProfile(p)(i + 1, 2025)))
  .filter((t) => t.rentals?.length);

test("portfolio: up to five properties; triple net only on commercial, with the tenant's lines empty", () => {
  let multi = 0, nnn = 0;
  for (const t of ALL) {
    const r = t.rentals!, at = `seed ${t.seed} ${t.filingStatus}`;
    assert.ok(r.filter((p) => p.propertyType !== 7).length <= 5, at);   // plus any self-rental
    if (r.length > 1) multi++;
    for (const p of r) {
      assert.ok([1, 2, 4].includes(p.propertyType) || (p.propertyType === 7 && !!p.lessee), at);
      assert.equal(p.ubia, round2(p.expenses.depreciation! * rentalLife(p)), `${at}: UBIA is the depreciable cost`);
      if (!p.tripleNet) continue;
      nnn++;
      assert.equal(p.propertyType, 4, at);
      for (const k of ["insurance", "taxes", "repairs", "cleaningMaintenance", "utilities"] as const) assert.equal(p.expenses[k], undefined, `${at}: ${k}`);
      assert.ok(!p.qbi, `${at}: a triple-net property isn't a trade or business`);
    }
    assert.equal(t.rentalIncome, round2(scheduleE(r, cents).columns.reduce((a, c) => a + c.net, 0)), `${at}: rentalIncome is Schedule E's total`);
  }
  assert.ok(multi >= 15 && nnn >= 2, `${multi} multi-property households, ${nnn} triple-net properties`);
});

test("QBI: one row per enterprise under the safe harbor, one per property under § 162", () => {
  let safe = 0, s162 = 0;
  for (const t of ALL) {
    const r = computeReturn(t), at = `seed ${t.seed}`;
    const rows = (r.form8995?.rows ?? []).filter((x) => x.source.kind === "rental" && t.rentals![x.source.index].propertyType !== 7);
    const cols = r.scheduleE!.columns;
    const allowed = (i: number) => (cols[i].net > 0 ? cols[i].net : cols[i].deductibleLoss);
    if (t.rentalSafeHarbor) {
      safe++;
      const ents = scheduleEEnterprises(t);
      assert.deepEqual(rows.map((x) => x.name), ents.map((e) => e.name), at);
      ents.forEach((e, j) => {
        assert.equal(rows[j].qbi, round2(e.properties.reduce((a, i) => a + allowed(i), 0)), `${at} ${e.name}`);
        assert.equal(rows[j].ubia, round2(e.properties.reduce((a, i) => a + (t.rentals![i].ubia ?? 0), 0)), `${at} ${e.name}`);
        assert.ok(e.properties.every((i) => (t.rentals![i].propertyType === 4) === (e.category === "commercial")), at);
      });
    } else if (t.rentals!.some((p) => p.qbi && p.propertyType !== 7)) {
      s162++;
      const qp = t.rentals!.map((p, i) => i).filter((i) => t.rentals![i].qbi && t.rentals![i].propertyType !== 7);
      assert.deepEqual(rows.map((x) => x.source.index), qp, at);
      rows.forEach((x) => assert.equal(x.qbi, allowed(x.source.index), at));
    } else assert.equal(rows.length, 0, at);
    assert.ok(rows.every((x) => x.w2Wages === 0 && !x.sstb), at);
  }
  assert.ok(safe >= 15 && s162 >= 3, `${safe} safe harbor, ${s162} § 162`);
});

test("statement: every enterprise property, the triple-net ones left out, and the representation", () => {
  let n = 0;
  for (const t of ALL) {
    const st = scheduleESafeHarbor(t);
    assert.equal(st.length, t.rentalSafeHarbor ? 1 : 0, `seed ${t.seed}`);
    if (!st.length) continue;
    n++;
    const text = st[0].lines.map((l) => l.label).join("\n");
    for (const e of scheduleEEnterprises(t)) for (const i of e.properties) assert.ok(text.includes(t.rentals![i].address), `seed ${t.seed}`);
    for (const p of t.rentals!.filter((x) => x.tripleNet)) assert.match(text, new RegExp(`triple net[^\\n]*${p.address.split(",")[0]}`));
    assert.match(text, /Representation: the requirements of Rev\. Proc\. 2019-38 have been satisfied/);
  }
  assert.ok(n >= 15, `${n} statements`);
});

test("depreciation report: a commercial building is 39-year, and its costs are the property's UBIA", () => {
  let n = 0;
  for (const t of ALL) t.rentals!.forEach((p, i) => {
    const dep = p.expenses.depreciation ?? 0;
    if (!dep) return;
    const assets = rentalAssets(t, i, dep, p.address, p.propertyType === 4 || p.propertyType === 7).filter((a) => a.method !== "Land");
    if (p.propertyType === 4 || p.propertyType === 7) { n++; assert.ok(assets.every((a) => a.life === "39"), `seed ${t.seed}`); }
    assert.ok(Math.abs(assets.reduce((a, x) => a + x.cost, 0) - (p.ubia ?? 0)) < 1, `seed ${t.seed} ${p.address}`);
  });
  assert.ok(n >= 5, `${n} commercial properties`);
});

test("Schedule E: properties past C continue in Part I of another copy; lines A–B and the totals stay on the first", () => {
  const map = getFieldMap("f1040se", 2025)!;
  const val = (key: string, view: any) => Object.values(map.fields).find((f) => f.key === key)!.value!(view);
  let n = 0;
  for (const t of ALL.filter((x) => x.rentals!.length > 3)) {
    n++;
    const docs = documentsFor("f1040se", t);
    assert.equal(docs.length, scheduleECopies(computeReturn(t)), `seed ${t.seed}`);
    assert.ok(docs.length >= Math.ceil(t.rentals!.length / 3), `seed ${t.seed}`);
    const addresses = docs.flatMap((d) => ["A", "B", "C"].map((k) => val(`line1a.${k}`, d.view)).filter((x) => x && x !== ""));
    assert.deepEqual(addresses, t.rentals!.map((p) => p.address), `seed ${t.seed}`);
    for (const key of ["line23a", "line26", "A.no"]) assert.ok(["", "Off"].includes(String(val(key, docs[1].view))), `seed ${t.seed} ${key} on copy 2`);
    assert.notEqual(val("line26", docs[0].view), "");
  }
  assert.ok(n >= 5, `${n} households with more than three properties`);
});

test("self-rental: a majority-owned entity's building, its own § 199A row or aggregated with the entity", () => {
  const K = Array.from({ length: 200 }, (_, i) => loadProfile("k1_investor")(i + 1, 2025));
  let own = 0, agg = 0, sstb = 0, lp = 0;
  for (const t of K) {
    const p = t.rentals?.find((x) => x.propertyType === 7);
    if (!p) continue;
    const at = `seed ${t.seed}`;
    const k = t.k1s!.find((x) => x.ein === p.lessee!.ein)!;
    assert.ok((k.type === "sCorp" || k.type === "partnership") && k.materialParticipation && k.ownershipPct > 50, at);
    assert.equal(p.address, k.entityAddress, at);
    const e = k.type === "sCorp" ? sCorporations(t).map((x) => ("corp" in x ? x.corp : undefined)).find((c) => c?.ein === k.ein)
      : partnerships(t).map((x) => ("partnership" in x ? x.partnership : undefined)).find((c) => c?.ein === k.ein);
    assert.ok(e && e.page1.rents >= p.rents, `${at}: the entity's rent covers the self-rental's`);
    if (k.type === "partnership") {
      lp++;
      assert.deepEqual(majorityPartners(e as PartnershipReturn).map((x) => x.household), [k.owner === "spouse" ? "spouse" : "primary"], `${at}: the household is the only majority partner`);
    }
    const r = computeReturn(t);
    const i = t.rentals!.indexOf(p);
    const rows = r.form8995!.rows;
    const mine = rows.find((x) => x.source.kind === "rental" && x.source.index === i);
    const merged = rows.find((x) => x.aggregation?.kind === "self-rental");
    if (merged) {
      agg++;
      assert.ok(!mine && p.aggregateWithLessee && !k.qbi!.sstb, at);
      assert.deepEqual(merged.aggregation!.businesses.map((b) => b.name), [k.entityName, `Self-rental: ${p.address.split(",")[0]}`], at);
    } else {
      assert.ok(mine, at);
      assert.equal(mine!.sstb, !!k.qbi!.sstb, at);
      assert.equal(mine!.ubia, p.ubia, at);
      if (mine!.sstb) sstb++; else own++;
    }
  }
  assert.ok(own >= 3 && agg >= 3 && sstb >= 1 && lp >= 3, `${own} own rows, ${agg} aggregated, ${sstb} SSTB, ${lp} partnerships`);
});
