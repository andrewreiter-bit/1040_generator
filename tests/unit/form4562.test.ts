/**
 * Form 4562 for the S corporations and partnerships that placed property in service during the year
 * (src/entity/common.ts, drawAdditions and buildForm4562), and its map.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { sCorporations } from "../../src/entity/s-corp";
import { partnerships } from "../../src/entity/partnership";
import type { Form4562 } from "../../src/entity/common";
import { getFieldMap } from "../../src/fieldmaps";

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));

type Entity = {
  seed: number; kind: "1120-S" | "1065"; name: string; form4562?: Form4562; form8825?: unknown; depreciation: number; ubia: number;
  depreciable: [number, number]; accumulated: [number, number];
  t: ReturnType<ReturnType<typeof loadProfile>>; view: object;
};
const ENTITIES: Entity[] = [];
const make = loadProfile("k1_investor");
for (let seed = 100; seed < 160; seed++) {
  const t = make(seed, 2025);
  for (const r of sCorporations(t)) if ("corp" in r) {
    const c = r.corp, L = c.books;
    ENTITIES.push({ seed, kind: "1120-S", name: c.name, form4562: c.form4562, form8825: c.form8825, depreciation: c.page1.depreciation,
      ubia: c.k.qbi?.ubia ?? 0, depreciable: [L.begin.depreciable, L.end.depreciable], accumulated: [L.begin.accumulatedDepreciation, L.end.accumulatedDepreciation],
      t, view: { sCorp: c } });
  }
  for (const r of partnerships(t)) if ("partnership" in r) {
    const p = r.partnership, L = p.books;
    ENTITIES.push({ seed, kind: "1065", name: p.name, form4562: p.form4562, form8825: p.form8825, depreciation: p.page1.depreciation,
      ubia: p.k.qbi?.ubia ?? 0, depreciable: [L.begin.depreciable, L.end.depreciable], accumulated: [L.begin.accumulatedDepreciation, L.end.accumulatedDepreciation],
      t, view: { partnership: p } });
  }
}
const WITH = ENTITIES.filter((e) => e.form4562);

test("Form 4562: about half the business entities of each kind attach one; rentals never do", () => {
  for (const kind of ["1120-S", "1065"] as const) {
    const business = ENTITIES.filter((e) => e.kind === kind && !e.form8825 && e.ubia > 0);
    const n = business.filter((e) => e.form4562).length;
    assert.ok(n >= 0.3 * business.length && n <= 0.7 * business.length, `${kind}: ${n} of ${business.length}`);
  }
  assert.ok(ENTITIES.filter((e) => e.form8825).every((e) => !e.form4562));
  assert.ok(WITH.some((e) => e.form4562!.rows.length), "some take MACRS on line 19");
});

test("Form 4562: line 22 adds up and is the return's depreciation line", () => {
  for (const e of WITH) {
    const F = e.form4562!, at = `seed ${e.seed} ${e.name}`;
    assert.equal(F.line22, sum([F.line14, F.line17, ...F.rows.map((r) => r.deduction)]), `${at}: line 22`);
    assert.equal(e.depreciation, F.line22, `${at}: page 1 depreciation`);
    assert.equal(F.line14, sum(F.assets.map((x) => x.bonus)), `${at}: line 14`);
    for (const r of F.rows) {
      const rec = Number(r.recovery.split(" ")[0]);
      const assets = F.assets.filter((x) => x.recovery === rec && x.cost > x.bonus);
      assert.equal(r.basis, sum(assets.map((x) => x.cost - x.bonus)), `${at}: ${r.line} basis`);
      assert.equal(r.method, rec === 15 ? "S/L" : "200DB", `${at}: ${r.line} method`);
    }
  }
});

test("Form 4562: the allowance follows the acquisition date; the half-year convention holds", () => {
  for (const e of WITH) {
    const F = e.form4562!, at = `seed ${e.seed} ${e.name}`;
    for (const x of F.assets) {
      assert.equal(x.bonus, round2(x.cost * (x.acquiredBefore ? 0.4 : 1)), `${at}: ${x.description}`);
      if (x.acquiredBefore) assert.ok(x.month <= 4, `${at}: acquired before January 20 and placed in service early in the year`);
    }
    const cost = sum(F.assets.map((x) => x.cost));
    assert.ok(sum(F.assets.filter((x) => x.month >= 10).map((x) => x.cost)) <= 0.4 * cost + 0.01, `${at}: mid-quarter test`);
  }
});

test("Form 4562: the additions are within the K-1's UBIA and grow Schedule L's depreciable property", () => {
  for (const e of WITH) {
    const F = e.form4562!, at = `seed ${e.seed} ${e.name}`;
    const cost = sum(F.assets.map((x) => x.cost));
    assert.ok(cost < e.ubia, `${at}: ${cost} of ${e.ubia}`);
    assert.equal(round2(e.depreciable[1] - e.depreciable[0]), cost, `${at}: line 10a / 9a grows by the additions`);
    assert.ok(e.accumulated[0] >= 0 && e.accumulated[1] <= e.depreciable[1], `${at}: accumulated depreciation within cost`);
  }
  for (const e of ENTITIES.filter((x) => !x.form4562)) assert.equal(e.depreciable[0], e.depreciable[1], `seed ${e.seed} ${e.name}`);
});

test("Form 4562: the map fills from either entity and leaves § 179 and listed property blank", () => {
  const map = getFieldMap("f4562", 2025)!;
  const e = WITH.find((x) => x.form4562!.rows.length)!;
  const t = { ...e.t, document: { source: e.t, ...e.view } } as typeof e.t;
  const byKey = (key: string) => Object.values(map.fields).find((f) => f.key === key)!.value!(t);
  assert.equal(byKey("line22"), e.form4562!.line22.toFixed(2));
  assert.equal(byKey("line17"), e.form4562!.line17.toFixed(2));
  const r = e.form4562!.rows[0];
  assert.equal(byKey(`line${r.line}.c`), r.basis.toFixed(2));
  assert.equal(byKey(`line${r.line}.e`), "HY");
  for (const [name, f] of Object.entries(map.fields)) {
    if (/Page1\[0\]\.f1_(4|5|6|7|8|1[0-9]|2[01])\[0\]|Page2/.test(name) && f.key !== "line22") assert.equal(f.value?.(t), "", `${f.key} blank`);
  }
  // No Form 4562 on the entity: every field is blank.
  const none = ENTITIES.find((x) => !x.form4562)!;
  const t2 = { ...none.t, document: { source: none.t, ...none.view } } as typeof none.t;
  for (const f of Object.values(map.fields)) assert.equal(f.value?.(t2), "");
});
