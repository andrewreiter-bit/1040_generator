/**
 * Rental K-1s' § 199A treatment on the 1040 (src/entity/rental-qbi.ts): the Rev. Proc. 2019-38 safe harbor or § 162,
 * an entity's aggregation of its residential and commercial enterprises (Form 8995 / 8995-A line 1 and Schedule B
 * (Form 8995-A)), and triple-net properties left out.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { computeReturn } from "../../src/tax/compute";
import { includedK1s, k1QbiBusinesses } from "../../src/tax/k1";
import { aggregationsOf } from "../../src/fieldmaps/qbi";
import { getFieldMap } from "../../src/fieldmaps";
import { k1Statements } from "../../src/packet/k1-statements";

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));
const make = loadProfile("k1_investor");
const ALL = Array.from({ length: 120 }, (_, i) => make(i + 1, 2025));

test("rental QBI: an aggregation is one line 1 row, with Schedule B's trades or businesses adding up to it", () => {
  let seen = 0;
  for (const t of ALL) {
    const r = computeReturn(t), at = `seed ${t.seed}`;
    const ags = aggregationsOf(r);
    ags.forEach(({ row, a }, i) => {
      seen++;
      assert.equal(a.number, i + 1, at);
      assert.equal(row.name, `Aggregation ${i + 1}`, at);
      assert.equal(row.tin, "", `${at}: no TIN for an aggregation`);
      assert.equal(a.businesses.length, 2, at);
      for (const key of ["qbi", "w2Wages", "ubia"] as const) assert.equal(sum(a.businesses.map((b) => b[key])), row[key], `${at}: ${key}`);
      const k = includedK1s(t)[row.source.index];
      // A self-rental's: the lessee's K-1 row, with the building added.
      if (a.kind === "self-rental") {
        assert.equal(k.ein, a.ein, at);
        assert.ok(t.rentals!.some((p) => p.propertyType === 7 && p.lessee?.ein === a.ein && p.aggregateWithLessee), at);
        return;
      }
      // Otherwise the entity's: its K-1 says so, on the safe harbor.
      assert.ok(k.qbi?.rental?.safeHarbor && k.qbi.rental.businesses.length === 2, at);
    });
    // Form 8995-A line 1(c) is checked for an aggregation, and only for one.
    if (r.form8995A) {
      const map = getFieldMap("f8995a", 2025)!;
      const box = (c: string) => Object.values(map.fields).find((f) => f.key === `line1.${c}.aggregation`)!.value!(t);
      r.form8995A.businesses.slice(0, 3).forEach((b, c) => assert.equal(box("ABC"[c]) !== "Off", !!b.row.aggregation, at));
    }
  }
  assert.ok(seen >= 20, `${seen} aggregations`);
});

test("rental QBI: a K-1's trades or businesses add up to its statement, and the statement says how", () => {
  let safe = 0, s162 = 0;
  for (const t of ALL) for (const [i, k] of includedK1s(t).entries()) {
    const rq = k.qbi?.rental;
    if (!rq) continue;
    rq.safeHarbor ? safe++ : s162++;
    const bs = k1QbiBusinesses(k);
    for (const key of ["qbi", "w2Wages", "ubia"] as const) assert.equal(sum(bs.map((b) => b[key])), k.qbi![key], `seed ${t.seed} ${k.entityName}`);
    const st = k1Statements(t, k, i).statements;
    const a = st.find((s) => s.id === "A")!;
    assert.match(String(a.lines.find((l) => l.label === "Rental real estate trade or business")!.text), rq.safeHarbor ? /Rev\. Proc\. 2019-38/ : /Section 162/);
    assert.equal(!!st.find((s) => s.id === "A-1"), bs.length > 1, `seed ${t.seed}: Statement A-1 for an aggregation`);
    if (!rq.safeHarbor) assert.equal(bs.length, 1);
  }
  assert.ok(safe > 2 * s162 && s162 > 0, `${safe} safe harbor, ${s162} § 162`);
});

test("rental QBI: a rental loss keeps the part of the statement's QBI that Form 8582 allows", () => {
  let n = 0;
  for (const t of ALL) {
    const r = computeReturn(t), k1s = includedK1s(t);
    for (const row of r.form8995?.rows ?? []) {
      const k = k1s[row.source.index];
      if (row.source.kind !== "k1" || !k.qbi?.rental || k.rentalRealEstate >= 0 || k.section1231Gain) continue;
      n++;
      // The allowed fraction of the box 2 loss, applied to the statement's QBI: between none and all of it.
      const fraction = k.qbi.qbi ? row.qbi / k.qbi.qbi : 1;
      assert.ok(fraction >= -1e-6 && fraction <= 1 + 1e-6, `seed ${t.seed} ${k.entityName}: ${row.qbi} of ${k.qbi.qbi}`);
    }
  }
  assert.ok(n > 0, `${n} rental losses`);
  // In k1_investor the other K-1s' passive income absorbs these losses; alone, one is suspended, and so is its QBI.
  const base = ALL.find((t) => (t.k1s ?? []).some((k) => k.qbi?.rental && k.rentalRealEstate < 0 && !k.materialParticipation && !k.section1231Gain && k.owner !== "spouse"))!;
  const k = base.k1s!.find((x) => x.qbi?.rental && x.rentalRealEstate < 0 && !x.materialParticipation && !x.section1231Gain && x.owner !== "spouse")!;
  const alone = { ...base, k1s: [k], rentals: [], w2Records: base.w2Records.filter((w) => w.employerEin !== k.ein), realEstateProfessional: undefined };
  const row = computeReturn(alone).form8995?.rows.find((x) => x.source.kind === "k1");
  assert.ok(row, "a QBI row");
  assert.equal(row!.qbi, 0, `seed ${base.seed} ${k.entityName}: suspended (statement QBI ${k.qbi!.qbi})`);
});
