/**
 * Form 1125-A for the S corporations and partnerships with a product business (src/entity/common.ts,
 * drawCogs and buildForm1125A), page 1 lines 2 and 3, Schedule L line 3, and the map.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { sCorporations } from "../../src/entity/s-corp";
import { partnerships } from "../../src/entity/partnership";
import type { Form1125A } from "../../src/entity/common";
import { getFieldMap } from "../../src/fieldmaps";

const round2 = (n: number) => Math.round(n * 100) / 100;

type Entity = {
  seed: number; kind: "1120-S" | "1065"; name: string; activity: string; accounting: string; sstb: boolean; rental: boolean;
  form1125A?: Form1125A; form4562Activity?: string;
  page1: { grossReceipts: number; returns: number; balance: number; totalIncome: number; totalDeductions: number; ordinary: number; salaries: number };
  /** Wages on page 1 that the K-1's § 199A W-2 wages cover: salaries, plus officers on the 1120-S. */
  pageWages: number; w2Wages: number;
  inventory: [number | undefined, number | undefined];
  t: ReturnType<ReturnType<typeof loadProfile>>; view: object;
};
const ENTITIES: Entity[] = [];
const make = loadProfile("k1_investor");
for (let seed = 100; seed < 160; seed++) {
  const t = make(seed, 2025);
  for (const r of sCorporations(t)) if ("corp" in r) {
    const c = r.corp;
    ENTITIES.push({ seed, kind: "1120-S", name: c.name, activity: c.activity, accounting: c.accounting, sstb: !!c.k.qbi?.sstb, rental: !!c.form8825,
      form1125A: c.form1125A, form4562Activity: c.form4562?.activity, page1: c.page1,
      pageWages: round2(c.page1.salaries + c.page1.officers + c.officersElsewhere), w2Wages: c.k.qbi?.w2Wages ?? 0,
      inventory: [c.books.begin.inventory, c.books.end.inventory], t, view: { sCorp: c } });
  }
  for (const r of partnerships(t)) if ("partnership" in r) {
    const p = r.partnership;
    ENTITIES.push({ seed, kind: "1065", name: p.name, activity: p.activity, accounting: p.accounting, sstb: !!p.k.qbi?.sstb, rental: !!p.form8825,
      form1125A: p.form1125A, form4562Activity: p.form4562?.activity, page1: p.page1,
      pageWages: p.page1.salaries, w2Wages: p.k.qbi?.w2Wages ?? 0,
      inventory: [p.books.begin.inventory, p.books.end.inventory], t, view: { partnership: p } });
  }
}
const WITH = ENTITIES.filter((e) => e.form1125A);

test("Form 1125-A: about a third of the eligible entities of each kind are product businesses", () => {
  for (const kind of ["1120-S", "1065"] as const) {
    const eligible = ENTITIES.filter((e) => e.kind === kind && !e.rental && !e.sstb);
    const n = eligible.filter((e) => e.form1125A).length;
    assert.ok(n >= 0.2 * eligible.length && n <= 0.5 * eligible.length, `${kind}: ${n} of ${eligible.length}`);
  }
  assert.ok(ENTITIES.filter((e) => e.rental || e.sstb).every((e) => !e.form1125A), "never a rental or specified service trade");
});

test("Form 1125-A: it adds up, and page 1 line 2 is its line 8", () => {
  for (const e of WITH) {
    const A = e.form1125A!, p = e.page1, at = `seed ${e.seed} ${e.name}`;
    assert.equal(A.line6, round2(A.line1 + A.line2 + A.line3 + A.line4 + A.line5), `${at}: line 6`);
    assert.equal(A.line8, round2(A.line6 - A.line7), `${at}: line 8`);
    assert.ok(A.line2 > 0 && A.line4 === 0 && A.line5 === 0, `${at}: purchases, no § 263A or other costs`);
    assert.equal(p.totalIncome, round2(p.balance - A.line8), `${at}: line 3 is the gross profit`);
    assert.equal(p.ordinary, round2(p.totalIncome - p.totalDeductions), `${at}: ordinary income`);
    assert.ok(p.grossReceipts <= 31_000_000, `${at}: a small business taxpayer`);
  }
});

test("Form 1125-A: product businesses are on the accrual method, and only manufacturers have labor", () => {
  for (const e of WITH) {
    const at = `seed ${e.seed} ${e.name}`;
    assert.equal(e.accounting, "accrual", at);
    assert.ok(["Manufacturing", "Wholesale trade", "Retail trade"].includes(e.activity), `${at}: ${e.activity}`);
    assert.equal(e.form1125A!.line3 > 0, e.activity === "Manufacturing", `${at}: labor`);
    if (e.form4562Activity) assert.equal(e.form4562Activity, e.activity, `${at}: Form 4562 names the same activity`);
  }
});

test("Form 1125-A: production labor and page 1's wages are the K-1's W-2 wages, and inventory is on Schedule L", () => {
  for (const e of ENTITIES.filter((x) => !x.rental)) {
    const at = `seed ${e.seed} ${e.name}`;
    assert.equal(round2(e.pageWages + (e.form1125A?.line3 ?? 0)), e.w2Wages, `${at}: W-2 wages`);
    if (e.form1125A) assert.deepEqual(e.inventory, [e.form1125A.line1, e.form1125A.line7], `${at}: Schedule L line 3`);
    else assert.deepEqual(e.inventory, [undefined, undefined], at);
  }
});

test("Form 1125-A: the map fills from either entity; page 1 lines 2 and 3 and Schedule L line 3 follow it", () => {
  const map = getFieldMap("f1125a", 2025)!;
  for (const kind of ["1120-S", "1065"] as const) {
    const e = WITH.find((x) => x.kind === kind && x.form1125A!.line3 > 0)!;
    const t = { ...e.t, document: { source: e.t, ...e.view } } as typeof e.t;
    const byKey = (m: typeof map, key: string) => Object.values(m.fields).find((f) => f.key === key)!.value!(t);
    assert.equal(byKey(map, "line8"), e.form1125A!.line8.toFixed(2));
    assert.equal(byKey(map, "line3"), e.form1125A!.line3.toFixed(2));
    assert.equal(byKey(map, e.form1125A!.method === "cost" ? "line9a.cost" : "line9a.lcm"), "Yes");
    assert.equal(byKey(map, "line9e.no"), "Yes");
    const ret = getFieldMap(kind === "1120-S" ? "f1120s" : "f1065", 2025)!;
    assert.equal(byKey(ret, "line2"), e.form1125A!.line8.toFixed(2));
    assert.equal(byKey(ret, "line3"), e.page1.totalIncome.toFixed(2));
    assert.equal(byKey(ret, "L3.d"), e.form1125A!.line7.toFixed(2));
  }
  const none = ENTITIES.find((x) => !x.form1125A && !x.rental)!;
  const t2 = { ...none.t, document: { source: none.t, ...none.view } } as typeof none.t;
  for (const f of Object.values(map.fields)) assert.equal(f.value?.(t2), "");
});
