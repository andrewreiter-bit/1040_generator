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

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const ALL = ["jordan_single", "rivera_mfj", "k1_investor"].flatMap((p) => Array.from({ length: 120 }, (_, i) => loadProfile(p)(i + 1, 2025)))
  .filter((t) => t.rentals?.length);

test("portfolio: up to three properties; triple net only on commercial, with the tenant's lines empty", () => {
  let multi = 0, nnn = 0;
  for (const t of ALL) {
    const r = t.rentals!, at = `seed ${t.seed} ${t.filingStatus}`;
    assert.ok(r.length <= 3, at);
    if (r.length > 1) multi++;
    for (const p of r) {
      assert.ok([1, 2, 4].includes(p.propertyType), at);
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
    const rows = (r.form8995?.rows ?? []).filter((x) => x.source.kind === "rental");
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
    } else if (t.rentals!.some((p) => p.qbi)) {
      s162++;
      const qp = t.rentals!.map((p, i) => i).filter((i) => t.rentals![i].qbi);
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
    const assets = rentalAssets(t, i, dep, p.address, p.propertyType === 4).filter((a) => a.method !== "Land");
    if (p.propertyType === 4) { n++; assert.ok(assets.every((a) => a.life === "39"), `seed ${t.seed}`); }
    assert.ok(Math.abs(assets.reduce((a, x) => a + x.cost, 0) - (p.ubia ?? 0)) < 1, `seed ${t.seed} ${p.address}`);
  });
  assert.ok(n >= 5, `${n} commercial properties`);
});
