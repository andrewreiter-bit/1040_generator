/**
 * Form 4562 for the S corporations and partnerships that placed property in service during the year
 * (src/entity/common.ts: drawAdditions and buildForm4562 for a business, drawPurchase and
 * buildRentalForm4562 for a rental property bought during the year), and its map.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { sCorporations } from "../../src/entity/s-corp";
import { partnerships } from "../../src/entity/partnership";
import { propertyLabel, type Form4562, type Form8825 } from "../../src/entity/common";
import { getFieldMap } from "../../src/fieldmaps";

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));

type Entity = {
  seed: number; kind: "1120-S" | "1065"; name: string; form4562?: Form4562; form8825?: Form8825; depreciation: number; ubia: number;
  depreciable: [number, number]; accumulated: [number, number]; land: [number, number];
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
      land: [L.begin.land, L.end.land], t, view: { sCorp: c } });
  }
  for (const r of partnerships(t)) if ("partnership" in r) {
    const p = r.partnership, L = p.books;
    ENTITIES.push({ seed, kind: "1065", name: p.name, form4562: p.form4562, form8825: p.form8825, depreciation: p.page1.depreciation,
      ubia: p.k.qbi?.ubia ?? 0, depreciable: [L.begin.depreciable, L.end.depreciable], accumulated: [L.begin.accumulatedDepreciation, L.end.accumulatedDepreciation],
      land: [L.begin.land, L.end.land], t, view: { partnership: p } });
  }
}
/** Business entities with a Form 4562 (rentals' are tested below). */
const WITH = ENTITIES.filter((e) => e.form4562 && !e.form8825);
const RENTALS = ENTITIES.filter((e) => e.form8825);

test("Form 4562: about half the business entities of each kind attach one", () => {
  for (const kind of ["1120-S", "1065"] as const) {
    const business = ENTITIES.filter((e) => e.kind === kind && !e.form8825 && e.ubia > 0);
    const n = business.filter((e) => e.form4562).length;
    assert.ok(n >= 0.3 * business.length && n <= 0.7 * business.length, `${kind}: ${n} of ${business.length}`);
  }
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
  for (const e of ENTITIES.filter((x) => !x.form4562)) {
    // Furnishings and a building sold during the year (Form 4797) leave line 10a / 9a, and the building's land line 12 / 11.
    const bs = e.form8825?.buildingSale;
    assert.equal(e.depreciable[0], round2(e.depreciable[1] + (e.form8825?.sale?.cost ?? 0) + (bs?.building ?? 0)), `seed ${e.seed} ${e.name}`);
    assert.equal(e.land[0], round2(e.land[1] + (bs?.land ?? 0)), `seed ${e.seed} ${e.name}: land`);
  }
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

// ── Rental entities: a property bought during the year ──

/**
 * Pub. 946 Tables A-6 and A-7a, built as the tables are: December's half month, plus a rounded month's
 * depreciation for each month earlier (27.5 years: 0.152% and 0.303%; 39 years: 0.107% and 0.214%).
 */
const tableRate = (life: number, month: number) =>
  Math.round(((life === 39 ? 0.107 + 0.214 * (12 - month) : 0.152 + 0.303 * (12 - month))) * 1000) / 1000;

test("Form 4562 for rentals: about a fifth of rental entities bought their last property during the year", () => {
  const bought = RENTALS.filter((e) => e.form4562);
  assert.ok(bought.length >= 0.1 * RENTALS.length && bought.length <= 0.35 * RENTALS.length, `${bought.length} of ${RENTALS.length}`);
  for (const e of RENTALS) {
    const props = e.form8825!.properties, i = props.findIndex((x) => x.bought), at = `seed ${e.seed} ${e.name}`;
    assert.equal(!!e.form4562, i >= 0, `${at}: Form 4562 only with a purchase`);
    if (i < 0) continue;
    assert.ok(props.length >= 2 && i === props.length - 1, `${at}: the last of two or more`);
    assert.equal(props.filter((x) => x.bought).length, 1, `${at}: one purchase`);
  }
});

test("Form 4562 for rentals: row 19i or 19j, mid-month straight line, and line 22 is the property's Form 8825 line 14", () => {
  for (const e of RENTALS.filter((x) => x.form4562)) {
    const props = e.form8825!.properties, i = props.findIndex((x) => x.bought), p = props[i], F = e.form4562!, at = `seed ${e.seed} ${e.name}`;
    const commercial = p.type === 4, life = commercial ? 39 : 27.5, month = p.bought!.month;
    assert.ok(month >= 1 && month <= 11, `${at}: month`);
    assert.equal(F.activity, `Rental real estate, Form 8825 property ${propertyLabel(i)}`);
    assert.equal(F.line14, 0, `${at}: no special allowance for a building`);
    assert.equal(F.line17, 0, `${at}: no earlier assets`);
    assert.equal(F.rows.length, 1);
    const r = F.rows[0];
    assert.deepEqual([r.line, r.recovery, r.convention, r.method], commercial ? ["19j", "39 yrs.", "MM", "S/L"] : ["19i", "27.5 yrs.", "MM", "S/L"], at);
    assert.equal(r.placed, `${String(month).padStart(2, "0")}/2025`);
    assert.equal(r.basis, p.building);
    assert.equal(r.deduction, round2((p.building * tableRate(life, month)) / 100), `${at}: Pub. 946 rate`);
    assert.equal(F.line22, r.deduction);
    assert.equal(p.depreciation, F.line22, `${at}: Form 8825 line 14`);
    assert.equal(e.depreciation, 0, `${at}: page 1 is blank for a rental`);
  }
});

test("Form 4562 for rentals: a part year, bought for cash, and on Schedule L only at year end", () => {
  for (const e of RENTALS.filter((x) => x.form4562)) {
    const props = e.form8825!.properties, p = props.find((x) => x.bought)!, at = `seed ${e.seed} ${e.name}`;
    const owned = Math.round((Date.UTC(2025, 11, 31) - Date.UTC(2025, p.bought!.month - 1, 15)) / 86_400_000) + 1;
    assert.ok(p.fairRentalDays <= owned, `${at}: ${p.fairRentalDays} rental days of ${owned} owned`);
    assert.equal(p.mortgage, 0, `${at}: no mortgage`);
    assert.equal(p.interest, 0, `${at}: no interest`);
    for (const x of props) {
      assert.ok(x.rents > 0, `${at}: rents`);
      if (x.net < 0) assert.ok(x.rents >= 0.5 * x.expenses, `${at}: rents cover half the expenses`);
    }
    const bs = e.form8825!.buildingSale;
    const sold = round2((e.form8825!.sale?.cost ?? 0) + (bs?.building ?? 0));
    const soldDepreciation = round2((e.form8825!.sale?.cost ?? 0) + (bs?.depreciation ?? 0));
    assert.equal(round2(e.depreciable[1] - e.depreciable[0] + sold), p.building, `${at}: buildings grow by the new one (less property sold)`);
    assert.equal(round2(e.land[1] - e.land[0] + (bs?.land ?? 0)), p.land, `${at}: land grows by the new property's (less land sold)`);
    assert.equal(round2(e.accumulated[1] - e.accumulated[0] + soldDepreciation), sum(props.map((x) => x.depreciation)), `${at}: accumulated depreciation`);
  }
});

test("Form 4562 for rentals: the map fills column (b) and leaves lines 14 and 17 blank", () => {
  const map = getFieldMap("f4562", 2025)!;
  for (const line of ["19i", "19j"] as const) {
    const e = RENTALS.find((x) => x.form4562?.rows[0].line === line);
    assert.ok(e, `a rental on row ${line}`);
    const t = { ...e!.t, document: { source: e!.t, ...e!.view } } as typeof e.t;
    const byKey = (key: string) => Object.values(map.fields).find((f) => f.key === key)?.value!(t);
    const r = e!.form4562!.rows[0];
    assert.equal(byKey(`line${line}.b`), r.placed);
    assert.equal(byKey(`line${line}.c`), r.basis.toFixed(2));
    assert.equal(byKey(`line${line}.g`), r.deduction.toFixed(2));
    assert.equal(byKey(`line${line}.e`), undefined, "convention is printed on the form");
    assert.equal(byKey("line14"), "");
    assert.equal(byKey("line17"), "");
    assert.equal(byKey("line22"), e!.form4562!.line22.toFixed(2));
  }
});
