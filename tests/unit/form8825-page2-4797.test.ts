/**
 * Form 8825 page 2 (properties 5–8, when four would each be too large) and Form 4797 (furnishings sold out of
 * a rental property, all recapture) for rental S corporations and partnerships (src/entity/common.ts,
 * buildRentals; src/fieldmaps/f1120s.ts, f4797.ts, f8825sa.ts).
 */
import { computeReturn } from "../../src/tax/compute";
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { partnerships, PartnershipReturn } from "../../src/entity/partnership";
import { sCorporations, SCorpReturn } from "../../src/entity/s-corp";
import { LARGE_PROPERTY, buildRentals, drawBooks, otherInformation, otherInformationStatement, propertyLabel, Form8825 } from "../../src/entity/common";
import { getFieldMap } from "../../src/fieldmaps";
import { norm, referenceLines } from "../../src/answerkey/reference-lines";

const make = loadProfile("k1_investor");
type T = ReturnType<typeof make>;
const r2 = (n: number) => Math.round(n * 100) / 100;
const PARTS: { t: T; p: PartnershipReturn }[] = [];
const CORPS: { t: T; c: SCorpReturn }[] = [];
// Seeds 19, 68 and 196 have a partnership with five or more properties; seed 7 S corporations with sales.
for (const seed of [7, 19, 68, 196]) {
  const t = make(seed, 2025);
  for (const r of partnerships(t)) if ("partnership" in r && r.partnership.form8825) PARTS.push({ t, p: r.partnership });
  for (const r of sCorporations(t)) if ("corp" in r && r.corp.form8825) CORPS.push({ t, c: r.corp });
}
const ALL = [...PARTS.map((x) => ({ t: x.t, e: x.p, k2: x.p.k.line2, books: x.p.books })), ...CORPS.map((x) => ({ t: x.t, e: x.c, k2: x.c.k.line2, books: x.c.books }))];

/** Lines 19 plus line 21 make line 23; 20a less 20b plus 21 too. */
const ties = (f: Form8825, net: number, name: string) => {
  assert.equal(r2(f.properties.reduce((a, x) => a + x.net, 0) + (f.sale?.price ?? 0)), net, `${name}: lines 19 and 21`);
  assert.equal(r2(f.income - f.expenses + (f.sale?.price ?? 0)), net, `${name}: lines 20a, 20b and 21`);
  assert.equal(f.net, net, `${name}: line 23`);
};

test("Form 8825 line 23 is still Schedule K line 2, with page 2 or a sale", () => {
  assert.ok(ALL.some((x) => x.e.form8825!.properties.length > 4), "a page-2 entity");
  assert.ok(ALL.some((x) => x.e.form8825!.sale), "an entity with a sale");
  for (const x of ALL) ties(x.e.form8825!, x.k2, x.e.name);
});

test("page 2: only four drawn properties averaging over $2 million grow, up to eight", () => {
  for (const x of ALL) {
    const ps = x.e.form8825!.properties;
    const avg = (n: number) => ps.slice(0, n).reduce((a, p) => a + p.building + p.land, 0) / n;
    assert.ok(ps.length <= 8, x.e.name);
    // Grown only as far as needed: one fewer would still have averaged more (or it's eight).
    if (ps.length > 4) assert.ok(ps.length === 8 || avg(ps.length) <= LARGE_PROPERTY, `${x.e.name}: ${avg(ps.length)}`);
  }
});

test("page 2 for an S corporation: Form 8825 numbers properties 5 to 8 and Schedule A gets a second copy", () => {
  const t = make(7, 2025);
  const b = drawBooks(t, 0);
  // Four properties and a net large enough that each would be worth more than $2 million.
  const f = buildRentals({ ...b, properties: 4 }, 40_000_000, 0, "TX");
  assert.ok(f.properties.length > 4, `${f.properties.length} properties`);
  ties(f, 40_000_000, "forced");
  const view = { ...t, document: { source: t, sCorp: { name: "Acme Rentals Inc.", ein: "12-3456789", form8825: f } as unknown as SCorpReturn } };
  const map = getFieldMap("f8825", 2025)!;
  const val = (key: string) => Object.values(map.fields).find((x) => x.key === key)!.value!(view);
  assert.equal(val("line1.5.number"), "5");
  assert.equal(val("property.5"), "5");
  assert.equal(val("line1.5.address"), f.properties[4].address);
  assert.equal(val("line19.5"), f.properties[4].net.toFixed(2));
  assert.equal(val(`line19.${propertyLabel(f.properties.length - 1)}`), f.properties.at(-1)!.net.toFixed(2));
  if (f.properties.length < 8) assert.equal(val("line1.8.address"), "", "an unused page-2 row stays blank");
  // Page 2's line 18 and 19 formula fields are mapped, so an unused column stays blank.
  assert.ok(Object.values(map.fields).some((x) => x.key === "line18.8"));
  const sa = getFieldMap("f8825sa", 2025)!;
  const saVal = (key: string, page: number) =>
    Object.values(sa.fields).find((x) => x.key === key)!.value!({ ...view, document: { ...view.document, propertyPage: page } });
  assert.equal(saVal("property.A", 0), "A");
  assert.equal(saVal("property.A", 1), "5");
});

test("Form 4797: fully depreciated furnishings sold for less than cost, all recapture, to Form 8825 line 21", () => {
  const sales = ALL.filter((x) => x.e.form8825!.sale);
  assert.ok(sales.length >= 3, `${sales.length} sales`);
  const map = getFieldMap("f4797", 2025)!;
  for (const x of sales) {
    const f = x.e.form8825!, s = f.sale!;
    const p = f.properties[s.property];
    assert.ok(s.price > 0 && s.cost > s.price, `${x.e.name}: sold for less than cost`);
    assert.notEqual(p.type, 4, "a residential property");
    assert.ok(!p.bought, "not the property bought this year");
    const acquired = Number(s.acquired.slice(6)), sold = Number(s.sold.slice(6));
    assert.equal(sold, 2025);
    assert.ok(sold - acquired >= 6 && sold - acquired <= p.yearsHeld, `${x.e.name}: in service ${sold - acquired} years, property held ${p.yearsHeld}`);
    assert.match(s.description, new RegExp(`property ${propertyLabel(s.property)}$`));
    // The books: on line 10a and in its accumulated depreciation at January 1, gone by year end.
    const added = f.properties.find((q) => q.bought)?.building ?? 0;
    // A building sold the same year leaves too, at its cost less its depreciation to January 1.
    const bs = f.buildingSale;
    assert.equal(x.books.begin.depreciable, r2(x.books.end.depreciable - added + s.cost + (bs?.building ?? 0)), `${x.e.name}: line 10a at January 1`);
    const net = (b: typeof x.books.begin) => r2(b.depreciable - b.accumulatedDepreciation);
    const yearDep = r2(f.properties.reduce((a, q) => a + q.depreciation, 0));
    const buildingNet = bs ? r2(bs.building - bs.depreciation + bs.currentDepreciation) : 0;
    assert.equal(net(x.books.begin), r2(net(x.books.end) - added + yearDep - (bs?.currentDepreciation ?? 0) + buildingNet), `${x.e.name}: fully depreciated, so the net book value doesn't move`);
    const doc = "partners" in x.e ? { partnership: x.e } : { sCorp: x.e };
    const view = { ...x.t, document: { source: x.t, ...doc } };
    const val = (key: string) => Object.values(map.fields).find((m) => m.key === key)!.value!(view);
    for (const k of ["line20.A", "line24.A", "line25b.A", "line31", "line13", "line17"]) assert.equal(val(k), s.price.toFixed(2), `${x.e.name}: ${k}`);
    // Line 30 adds a building's gain (column B) when one was sold too, and line 32 is that gain.
    assert.equal(val("line30"), r2(s.price + (bs?.buildingGain ?? 0)).toFixed(2), `${x.e.name}: line30`);
    for (const k of ["line21.A", "line22.A", "line25a.A"]) assert.equal(val(k), s.cost.toFixed(2), `${x.e.name}: ${k}`);
    assert.equal(val("line23.A"), "0.00");
    assert.equal(val("line32"), (bs?.buildingGain ?? 0).toFixed(2));
    if (!f.buildingSale) assert.equal(val("line25b.B"), "", "unused columns' formulas stay blank");
    const f8825 = getFieldMap("f8825", 2025)!;
    assert.equal(Object.values(f8825.fields).find((m) => m.key === "line21")!.value!(view), s.price.toFixed(2));
  }
  // An individual's return uses it only for a K-1's net § 1231 gain (Part I).
  for (const x of ALL.slice(0, 20)) assert.equal(map.appliesTo!(x.t), !!computeReturn(x.t).capital.form4797);
});

test("Form 4797 and Form 8825 line 21 reference lines: each names its own line, no anchor meets another", () => {
  const field = (key: string, label: string, value: string, page: number) => ({ key, label, type: "dollar_amount", value, page });
  const key = {
    packet: { file: "rentals.pdf", taxYear: 2025 },
    households: [{ taxpayer: { firstName: "Pat", lastName: "Example", filingStatus: "MFJ", state: "SD" } }],
    entity: { type: "1065", partnership: { name: "Acme Rentals LP", state: "MO", activity: "Real estate", product: "Residential rentals", accounting: "cash", partners: [{}] } },
    documents: [
      { formId: "f8825", household: 0, document: "Form 8825 (Acme Rentals LP)", pages: { start: 1, end: 2 }, fields: [
        field("line21", "21. Net gain (loss) from Form 4797, Part II, line 17, from the disposition of property from rental real estate activities.", "38055.40", 1),
        field("line19.5", "Row: 19. Income or (loss) from each rental real estate property. Column: Properties. 1.", "910525.34", 2),
      ] },
      { formId: "f4797", household: 0, document: "Form 4797 (Acme Rentals LP)", pages: { start: 3, end: 4 }, fields: [
        field("line13", "13. Gain, if any, from line 31.", "38055.40", 3),
        field("line17", "17. Combine lines 10 through 16.", "38055.40", 3),
        field("line20.A", "Row: 20. Gross sales price. Column: Property A.", "38055.40", 4),
        field("line21.A", "Row: 21. Cost or other basis plus expense of sale. Column: Property A.", "76263.33", 4),
        field("line22.A", "Row: 22. Depreciation (or depletion) allowed or allowable. Column: Property A.", "76263.33", 4),
        field("line24.A", "Row: 24. Total gain. Subtract line 23 from line 20. Column: Property A.", "38055.40", 4),
        field("line25a.A", "Row: 25a. Depreciation allowed or allowable from line 22. Column: Property A.", "76263.33", 4),
        field("line25b.A", "Row: 25b. Enter the smaller of line 24 or 25a. Column: Property A.", "38055.40", 4),
        field("line30", "30. Total gains for all properties. Add property columns A through D, line 24.", "38055.40", 4),
        field("line31", "31. Add property columns A through D, lines 25b, 26g, 27c, 28b, and 29b. Enter here and on line 13.", "38055.40", 4),
      ] },
    ],
  };
  const lines = referenceLines(key).lines.filter((l) => l.kind === "amount");
  const text = (l: (typeof lines)[number]) => ` ${norm(`${l.item} ${l.reference.replace(/^[^ ]+\. /, "")}`)} `;
  const meets = (l: (typeof lines)[number], a: string[]) => a.every((w) => text(l).includes(` ${w} `));
  const by = (s: string) => lines.find((l) => l.source === s)!;
  assert.match(by("f4797:line25b.A").reference, /Form 4797, line 25b$/);
  assert.match(by("f8825:line19.5").item, /property 5$/);
  for (const l of lines) {
    assert.ok(l.anchors.some((a) => meets(l, a)), `${l.source} meets its own anchor`);
    for (const o of lines.filter((o) => o !== l && o.amounts?.[0] === l.amounts?.[0]))
      assert.ok(!l.anchors.some((a) => meets(o, a)), `${l.source}'s anchors also meet ${o.source}`);
  }
});

test("Form 8825 line 1 column (c): codes C and G with Schedule M-3 only, each described on the statement", () => {
  const map = getFieldMap("f8825", 2025)!;
  const code = (x: (typeof PARTS)[number], i: number) =>
    Object.values(map.fields).find((m) => m.key === `line1.${propertyLabel(i)}.otherInfo`)!.value!({ ...x.t, document: { source: x.t, partnership: x.p } });
  let coded = 0, plain = 0;
  for (const x of PARTS) {
    const f = x.p.form8825!, codes = otherInformation(f);
    f.properties.forEach((p, i) => {
      const want = !x.p.m3 ? "" : p.bought ? "C" : f.sale?.property === i ? "G" : "";
      assert.equal(code(x, i), want, `${x.p.name}, property ${propertyLabel(i)}`);
    });
    if (x.p.m3 && codes.length) {
      coded++;
      const st = otherInformationStatement(f);
      assert.equal(st.lines.length, codes.length);
      for (const [j, c] of codes.entries()) {
        assert.equal(st.lines[j].text, `Code ${c.code}`);
        assert.ok(st.lines[j].label.startsWith(`Property ${propertyLabel(c.property)}, ${f.properties[c.property].address}.`));
        assert.equal(st.lines[j].amount, undefined, "no amounts: they're the forms'");
      }
    }
    if (!x.p.m3 && codes.length) plain++;
  }
  assert.ok(coded >= 1 && plain >= 1, `${coded} with Schedule M-3, ${plain} without`);
  // An S corporation that would need Schedule M-3 is skipped, so none carries a code.
  for (const x of CORPS) assert.equal(Object.values(map.fields).find((m) => m.key === "line1.A.otherInfo")!.value!({ ...x.t, document: { source: x.t, sCorp: x.c } }), "");
});
