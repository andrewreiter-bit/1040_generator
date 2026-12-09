/**
 * Schedule A (Form 8825), other rental deductions (src/entity/common.ts, drawOtherDeductions and
 * buildRentals), its field map, and the payroll taxes on a rental corporation's working owner's wages.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { sCorporations } from "../../src/entity/s-corp";
import { partnerships } from "../../src/entity/partnership";
import type { Form8825 } from "../../src/entity/common";
import { getFieldMap } from "../../src/fieldmaps";

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));

type Rental = { seed: number; name: string; kind: "1120-S" | "1065"; ein: string; form8825: Form8825; officersElsewhere: number; t: ReturnType<ReturnType<typeof loadProfile>>; view: object };
const RENTALS: Rental[] = [];
const make = loadProfile("k1_investor");
for (let seed = 100; seed < 160; seed++) {
  const t = make(seed, 2025);
  for (const r of sCorporations(t)) if ("corp" in r && r.corp.form8825) {
    const c = r.corp;
    RENTALS.push({ seed, name: c.name, kind: "1120-S", ein: c.ein, form8825: c.form8825!, officersElsewhere: c.officersElsewhere, t, view: { sCorp: c } });
  }
  for (const r of partnerships(t)) if ("partnership" in r && r.partnership.form8825) {
    const p = r.partnership;
    RENTALS.push({ seed, name: p.name, kind: "1065", ein: p.ein, form8825: p.form8825!, officersElsewhere: 0, t, view: { partnership: p } });
  }
}
const drawn = (e: Rental) => e.form8825.properties.some((p) => p.scheduleA && Object.keys(p.scheduleA).some((l) => l !== "14"));

test("Schedule A (Form 8825): about half the rental entities of each kind have drawn other deductions", () => {
  for (const kind of ["1120-S", "1065"] as const) {
    const all = RENTALS.filter((e) => e.kind === kind), n = all.filter(drawn).length;
    assert.ok(n >= 0.35 * all.length && n <= 0.75 * all.length, `${kind}: ${n} of ${all.length}`);
  }
});

test("Schedule A (Form 8825): line 31 is Form 8825 line 17, and line 18 includes it", () => {
  for (const e of RENTALS) for (const p of e.form8825.properties) {
    const at = `seed ${e.seed} ${e.name}`;
    if (!p.scheduleA) { assert.equal(p.other, undefined, `${at}: no line 17 without Schedule A`); continue; }
    assert.ok(p.other! > 0, at);
    assert.equal(p.other, sum(Object.values(p.scheduleA).map((x) => x!)), `${at}: line 31`);
    for (const v of Object.values(p.scheduleA)) assert.ok(v! > 0, `${at}: only nonzero lines`);
    assert.equal(p.expenses, sum([p.advertising, p.cleaning, p.insurance, p.interest, p.legal, p.taxes, p.repairs, p.utilities, p.wages, p.depreciation, p.other!]), `${at}: line 18`);
    assert.equal(round2(p.rents - p.expenses), p.net, `${at}: line 19`);
    if (p.net < 0) assert.ok(p.rents >= 0.5 * p.expenses, `${at}: rents cover half the expenses`);
  }
});

test("Schedule A (Form 8825): each item fits the property, and the management fee is 5% to 10% of rents", () => {
  for (const e of RENTALS) for (const p of e.form8825.properties) {
    const a = p.scheduleA, at = `seed ${e.seed} ${e.name}`;
    if (!a) continue;
    assert.deepEqual(Object.keys(a).filter((l) => !["4", "9", "11", "13", "14", "20", "30"].includes(l)), [], at);
    if (a["30"]) assert.equal(e.kind, "1065", `${at}: line 30 is a partnership's guaranteed payments`);
    if (a["9"]) assert.equal(p.type, 1, `${at}: HOA fee for a single-family home`);
    if (a["20"]) assert.notEqual(p.type, 4, `${at}: turnover for a residential property`);
    if (a["4"]) assert.equal(p.type, 4, `${at}: common charges for a commercial property`);
    if (a["13"]) assert.ok(a["13"] / p.rents >= 0.0499 && a["13"] / p.rents <= 0.1001, `${at}: management fee ${a["13"]} of rents ${p.rents}`);
  }
});

test("Schedule A (Form 8825): a rental corporation's payroll taxes are 6.2% of W-2 box 3 and 1.45% of box 5", () => {
  const withOwner = RENTALS.filter((e) => e.kind === "1120-S" && e.officersElsewhere > 0);
  assert.ok(withOwner.length >= 5, `${withOwner.length} corporations with a working owner`);
  for (const e of RENTALS) {
    const at = `seed ${e.seed} ${e.name}`;
    const taxes = sum(e.form8825.properties.map((p) => p.scheduleA?.["14"] ?? 0));
    if (e.kind === "1065" || e.officersElsewhere === 0) { assert.equal(taxes, 0, at); continue; }
    const w2s = (e.t.w2Records ?? []).filter((x) => x.employerEin === e.ein);
    assert.equal(taxes, sum(w2s.map((x) => 0.062 * x.socialSecurityWages + 0.0145 * x.medicareWages)), at);
  }
});

test("Schedule A (Form 8825): the map fills each property's column and line 31, and Form 8825 line 17", () => {
  const map = getFieldMap("f8825sa", 2025)!;
  const f8825 = getFieldMap("f8825", 2025)!;
  const e = RENTALS.find((x) => x.form8825.properties.length >= 3 && x.form8825.properties.filter((p) => p.scheduleA).length >= 2)!;
  assert.ok(e, "a rental entity with Schedule A on two properties");
  const t = { ...e.t, document: { source: e.t, ...e.view } } as typeof e.t;
  const byKey = (m: typeof map, key: string) => Object.values(m.fields).find((f) => f.key === key)!.value!(t);
  e.form8825.properties.forEach((p, i) => {
    const col = "ABCD"[i];
    assert.equal(byKey(map, `property.${col}`), col);
    assert.equal(byKey(map, `line31.${col}`), p.other ? p.other.toFixed(2) : "");
    assert.equal(byKey(f8825, `line17.${col}`), p.other ? p.other.toFixed(2) : "");
    for (let line = 1; line <= 30; line++) {
      const v = p.scheduleA?.[String(line) as keyof NonNullable<typeof p.scheduleA>];
      assert.equal(byKey(map, `line${line}.${col}`), v ? v.toFixed(2) : "", `line ${line}, property ${col}`);
    }
  });
  for (let i = e.form8825.properties.length; i < 4; i++) assert.equal(byKey(map, `property.${"ABCD"[i]}`), "", "no letter without a property");
});
