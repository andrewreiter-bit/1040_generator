/**
 * Schedules K-2 and K-3 (Form 1065) behind a partnership's foreign taxes (src/entity/k2.ts,
 * src/fieldmaps/f1065sk2.ts), Schedule K line 16, K-1 box 16 and the exception notice.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { partnerships, partnershipFor, PartnershipReturn } from "../../src/entity/partnership";
import type { Cells, K2Data } from "../../src/entity/k2";
import { getFieldMap } from "../../src/fieldmaps";
import { k1Statements } from "../../src/packet/k1-statements";
import { includedK1s } from "../../src/tax/k1";
import { formOf, norm, referenceLines } from "../../src/answerkey/reference-lines";

const make = loadProfile("k1_investor");
type T = ReturnType<typeof make>;
const PARTS: { t: T; p: PartnershipReturn }[] = [];
for (let seed = 1; seed <= 40; seed++) {
  const t = make(seed, 2025);
  for (const r of partnerships(t)) if ("partnership" in r && r.partnership.foreign) PARTS.push({ t, p: r.partnership });
}
const FILERS = PARTS.filter((x) => "k2" in x.p.foreign!);
const EXCEPTIONS = PARTS.filter((x) => "exception" in x.p.foreign!);
const r2 = (x: number) => Math.round(x * 100) / 100;
const k2Of = (p: PartnershipReturn) => p.foreign as { k2: K2Data; k3: K2Data[] };

/** Every amount on a K-2 or K-3, by part, line, row and column. */
function cells(d: K2Data): Record<string, number> {
  const o: Record<string, number> = {};
  const put = (pre: string, c: Cells | undefined) => { for (const [k, v] of Object.entries(c ?? {})) if (v) o[`${pre}.${k}`] = v as number; };
  for (const [l, rows] of Object.entries(d.income)) rows!.forEach((x) => put(`II.${l}.${x.country}`, x.cells));
  put("II.5", d.line5); put("II.24", d.line24); d.line24Rows.forEach((x) => put(`II.24.${x.country}`, x.cells));
  for (const [l, c] of Object.entries(d.deductions)) put(`II.${l}`, c);
  put("II.54", d.line54); put("II.55", d.line55);
  for (const [l, c] of Object.entries(d.assets ?? {})) put(`III.2.${l}`, c);
  d.taxes.forEach((x) => (o[`III.4.${x.country}.${x.type}`] = x.amount));
  return o;
}

test("the households cover filers, the domestic filing exception and unexplained taxes", () => {
  assert.ok(FILERS.length >= 20, `${FILERS.length} filers`);
  assert.ok(EXCEPTIONS.some((x) => (x.p.foreign as { exception: string }).exception === "domestic"));
  assert.ok(PARTS.some((x) => "unsupported" in x.p.foreign!));
  for (const { p } of EXCEPTIONS) assert.ok(p.smallPartnership || p.k.line21 <= 300, p.name);
  for (const { p } of FILERS) assert.ok(!p.smallPartnership && p.k.line21 > 300, p.name);
});

test("Part II line 55 is net income plus the foreign taxes, and Section 4 adds up to Schedule K line 21", () => {
  for (const { p } of FILERS) {
    const { k2 } = k2Of(p);
    assert.equal(k2.line55.g, r2(p.analysis.line1 + p.k.line21), p.name);
    assert.equal(r2(k2.taxes.reduce((a, x) => a + x.amount, 0)), p.k.line21, p.name);
    // Each total row: (a) + (c) + (f) = (g).
    for (const c of [k2.line24, k2.line54, k2.line55, ...Object.values(k2.deductions), ...Object.values(k2.assets ?? {})])
      assert.equal(r2((c!.a ?? 0) + (c!.c ?? 0) + (c!.f ?? 0)), c!.g ?? 0, p.name);
  }
});

test("the partners' K-3s add up to K-2, cell by cell, and match their K-1s", () => {
  for (const { p } of FILERS) {
    const { k2, k3 } = k2Of(p);
    assert.equal(k3.length, p.partners.length);
    const sums: Record<string, number> = {};
    k3.forEach((d, i) => {
      for (const [k, v] of Object.entries(cells(d))) {
        sums[k] = r2((sums[k] ?? 0) + v);
        if (!k.startsWith("II.55")) assert.ok(v > 0, `${p.name} partner ${i + 1} ${k} ${v}`);
      }
      const k1 = p.partners[i].k1;
      assert.equal(r2(d.taxes.reduce((a, x) => a + x.amount, 0)), k1.foreignTaxPaid, `${p.name} partner ${i + 1}: Section 4 is box 21`);
      const g = (l: "6" | "7" | "8") => r2((d.income[l] ?? []).reduce((a, x) => a + (x.cells.g ?? 0), 0));
      assert.equal(g("6"), k1.interest);
      assert.equal(r2(g("7") + g("8")), k1.ordinaryDividends);
      assert.equal(g("8"), k1.qualifiedDividends);
    });
    const all = cells(k2);
    for (const k of new Set([...Object.keys(all), ...Object.keys(sums)])) assert.equal(sums[k] ?? 0, all[k] ?? 0, `${p.name} ${k}`);
  }
});

test("the household's K-1 and K-3 read the same from its 1040 and its partnership", () => {
  const { t, p } = FILERS[0];
  assert.deepEqual(partnershipFor(t, p.k1Index)?.foreign, p.foreign);
  const k1 = getFieldMap("f1065sk1", 2025)!;
  const box16 = Object.values(k1.fields).find((f) => f.key === "box16.k3")!;
  assert.equal(box16.value!({ ...t, document: { source: t, k1Index: p.k1Index } }), "Yes", "1040 packet");
  assert.equal(box16.value!({ ...t, document: { source: t, k1Index: p.k1Index, partnership: p } }), "Yes", "1065 packet");
  const k3 = getFieldMap("f1065sk3", 2025)!;
  const val = (key: string) => Object.values(k3.fields).find((f) => f.key === key)!.value!({ ...t, document: { source: t, partnership: p, partnerIndex: 0 } });
  assert.equal(val("C.ssn"), p.partners[0].ssn);
  assert.equal(val("partIII.s4.line1.A.g"), String(k2Of(p).k3[0].taxes[0].amount.toFixed(2)));
});

test("Schedule K line 16 and K-1 box 16 follow the partnership's reporting", () => {
  const f1065 = getFieldMap("f1065", 2025)!;
  const get = (key: string, p: PartnershipReturn, t: T) => Object.values(f1065.fields).find((f) => f.key === key)!.value!({ ...t, document: { source: t, partnership: p } });
  for (const { t, p } of [FILERS[0], EXCEPTIONS[0]]) {
    const files = "k2" in p.foreign!;
    assert.equal(get("K16a.k2Attached", p, t), files ? "Yes" : "Off", p.name);
    assert.equal(get("K16b.exception", p, t), files ? "Off" : "Yes", p.name);
  }
});

test("an exception partnership's K-1s carry the notice; a filer's don't claim the exception", () => {
  const notice = /meets the (domestic|small partnership) filing exception for 2025 and is not filing Schedule K-2/;
  for (const { t, p } of EXCEPTIONS) {
    const k = includedK1s(t)[p.k1Index];
    const notes = k1Statements(t, k, p.k1Index, p.foreign).statements.find((s) => s.id === "Footnotes")!;
    assert.match(notes.lines[0].label, notice, p.name);
  }
  for (const { t, p } of FILERS) {
    const s = k1Statements(t, includedK1s(t)[p.k1Index], p.k1Index, p.foreign);
    assert.ok(!s.statements.some((x) => x.lines.some((l) => /filing exception/.test(l.label))), p.name);
  }
});

test("K-2 and K-3 reference lines: named by part, line, row and column, with no anchor shared by a same-amount line", () => {
  assert.equal(formOf("f1065sk2").title, "Schedule K-2 (Form 1065)");
  assert.equal(formOf("f1065sk3").title, "Schedule K-3 (Form 1065)");
  const f = (key: string, value: string) => ({ key, label: key, type: key.endsWith("country") || key.endsWith("type") ? "text" : "dollar_amount", value, page: 1 });
  const key = {
    packet: { file: "p.pdf", taxYear: 2025 },
    households: [{ taxpayer: { firstName: "Pat", lastName: "Example", filingStatus: "Single", state: "SD" } }],
    entity: { type: "1065", partnership: { name: "Acme LP", state: "MO", entityType: "LP", activity: "Finance", product: "Investments", accounting: "cash", partners: [{}] } },
    documents: [
      { formId: "f1065sk2", household: 0, document: "Schedule K-2 (Form 1065) (Acme LP)", pages: { start: 1, end: 8 }, fields: [
        f("partII.line6.A.country", "US"), f("partII.line6.A.a", "500.00"), f("partII.line6.A.g", "500.00"),
        f("partII.line6.B.country", "AS"), f("partII.line6.B.c", "300.00"), f("partII.line6.B.g", "300.00"),
        f("partII.line24.a", "500.00"), f("partII.line24.c", "300.00"), f("partII.line24.g", "800.00"),
        f("partII.line24.A.country", "US"), f("partII.line24.A.a", "500.00"), f("partII.line24.A.g", "500.00"),
        f("partIII.s4.line1.A.country", "AS"), f("partIII.s4.line1.A.type", "WHTI"), f("partIII.s4.line1.A.d.foreign", "30.00"), f("partIII.s4.line1.A.g", "30.00"),
      ] },
      { formId: "f1065sk3", household: 0, document: "Schedule K-3 (Form 1065) #1 (Pat Example)", pages: { start: 9, end: 17 }, fields: [
        f("partII.line6.B.country", "AS"), f("partII.line6.B.c", "300.00"), f("partII.line6.B.g", "300.00"),
      ] },
    ],
  };
  const lines = referenceLines(key).lines.filter((l) => l.kind === "amount");
  const text = (l: (typeof lines)[number]) => ` ${norm(`${l.item} ${l.reference.replace(/^[^ ]+\. /, "")}`)} `;
  const meets = (l: (typeof lines)[number], a: string[]) => a.every((w) => text(l).includes(` ${w} `));
  const by = (s: string) => lines.find((l) => l.source === s)!;
  assert.equal(by("f1065sk2:partII.line6.B.c").item, "Interest income, AS (row B), column (c) passive category income");
  assert.equal(by("f1065sk2:partII.line24.g").reference, "$800. Schedule K-2 (Form 1065), Part II, line 24");
  assert.equal(by("f1065sk2:partIII.s4.line1.A.g").item, "Foreign taxes, AS withholding on interest (row A), column (g) total");
  assert.match(by("f1065sk3:partII.line6.B.c").reference, /\(Pat Example\)$/);
  for (const l of lines) {
    assert.ok(l.anchors.some((a) => meets(l, a)), `${l.source} meets its own anchor`);
    for (const o of lines.filter((o) => o !== l && o.amounts?.[0] === l.amounts?.[0]))
      assert.ok(!l.anchors.some((a) => meets(o, a)), `${l.source}'s anchors also meet ${o.source}`);
  }
});
