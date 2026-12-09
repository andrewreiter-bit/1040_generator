/**
 * Schedule M-3 (Form 1065) Part I, for partnerships with total assets of $10 million to $50 million
 * (src/entity/partnership.ts, ScheduleM3), its field map, and Form 1065 item J.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { partnerships, PartnershipReturn } from "../../src/entity/partnership";
import { getFieldMap } from "../../src/fieldmaps";
import { referenceLines } from "../../src/answerkey/reference-lines";

const make = loadProfile("k1_investor");
const BUILT: { t: ReturnType<typeof make>; p: PartnershipReturn }[] = [];
const SKIPPED: string[] = [];
for (let seed = 1; seed <= 40; seed++) {
  const t = make(seed, 2025);
  for (const r of partnerships(t)) {
    if ("partnership" in r) BUILT.push({ t, p: r.partnership });
    else SKIPPED.push(r.skipped);
  }
}
const FILERS = BUILT.filter((x) => x.p.m3);

test("Schedule M-3 (Form 1065): filed exactly when total assets reach $10 million, below $50 million", () => {
  assert.ok(FILERS.length >= 20, `${FILERS.length} filers`);
  for (const { p } of BUILT) {
    assert.equal(!!p.m3, p.totalAssets >= 10_000_000 || p.totalReceipts >= 35_000_000, p.name);
    assert.ok(p.totalAssets < 50_000_000, p.name);
  }
  for (const why of SKIPPED.filter((w) => /M-3/.test(w))) {
    const assets = Number(/total assets of (-?[\d.]+)/.exec(why)![1]);
    assert.ok(assets >= 50_000_000, why);
  }
});

test("Schedule M-3 (Form 1065): Part I ties to Schedule M-1 line 1 and Schedule L", () => {
  for (const { p } of FILERS) {
    const m3 = p.m3!, end = p.books.end;
    assert.equal(m3.netIncome, p.books.m1.line1, p.name);
    assert.equal(m3.assets, end.totalAssets, p.name);
    assert.equal(m3.liabilities, Math.round((end.notesCurrent + end.nonrecourse + end.notesLongTerm) * 100) / 100, p.name);
    assert.equal(m3.boxA, true, p.name);
    assert.equal(m3.boxC, p.totalReceipts >= 35_000_000, p.name);
  }
});

test("Schedule M-3 (Form 1065): the map fills Part I, and Form 1065 item J is checked", () => {
  const map = getFieldMap("f1065sm3", 2025)!;
  const f1065 = getFieldMap("f1065", 2025)!;
  const { t: src, p } = FILERS[0];
  const t = { ...src, document: { source: src, partnership: p } } as typeof src;
  const byKey = (m: typeof map, key: string) => Object.values(m.fields).find((f) => f.key === key)!.value!(t);
  assert.equal(byKey(map, "name"), p.name);
  assert.equal(byKey(map, "A.totalAssets"), "Yes");
  for (const line of ["1a", "1b", "1c"]) {
    assert.equal(byKey(map, `line${line}.no`), "Yes");
    assert.equal(byKey(map, `line${line}.yes`), "Off");
  }
  assert.equal(byKey(map, "line4b.taxBasis"), "Yes");
  assert.equal(byKey(map, "line4b.gaap"), "Off");
  assert.equal(byKey(map, "line4a"), p.books.m1.line1.toFixed(2));
  assert.equal(byKey(map, "line11"), p.books.m1.line1.toFixed(2));
  assert.equal(byKey(map, "line12a.assets"), p.totalAssets.toFixed(2));
  assert.equal(byKey(f1065, "J.schedulesCM3"), "Yes");
  const small = BUILT.find((x) => !x.p.m3)!;
  const u = { ...small.t, document: { source: small.t, partnership: small.p } } as typeof src;
  assert.equal(Object.values(f1065.fields).find((f) => f.key === "J.schedulesCM3")!.value!(u), "Off");
  assert.equal(Object.values(map.fields).find((f) => f.key === "line11")!.value!(u), "", "no M-3 without the requirement");
});

test("Schedule C (Form 1065): an M-3 filer answers all six questions No", () => {
  const sc = getFieldMap("f1065sc", 2025)!;
  const value = (src: (typeof BUILT)[number], key: string) => {
    const t = { ...src.t, document: { source: src.t, partnership: src.p } } as typeof src.t;
    return Object.values(sc.fields).find((f) => f.key === key)!.value!(t);
  };
  const filer = FILERS[0], small = BUILT.find((x) => !x.p.m3)!;
  assert.equal(value(filer, "name"), filer.p.name);
  assert.equal(value(filer, "ein"), filer.p.ein);
  for (let q = 1; q <= 6; q++) {
    assert.equal(value(filer, `question${q}.no`), "Yes", `question ${q}`);
    assert.equal(value(filer, `question${q}.yes`), "Off", `question ${q}`);
    assert.equal(value(small, `question${q}.no`), "", "no Schedule C without Schedule M-3");
  }
});

test("Schedule M-3 (Form 1065): reference lines name the schedule and anchor on it, not on page 1's line numbers", () => {
  const key = {
    packet: { file: "partnership.pdf", taxYear: 2025 },
    households: [{ taxpayer: { firstName: "Pat", lastName: "Example", filingStatus: "MFJ", state: "SD" } }],
    entity: { type: "1065", partnership: { name: "Acme Capital Partners LP", state: "MO", entityType: "LP", activity: "Professional services", product: "Engineering services", accounting: "accrual", partners: [{}, {}] } },
    documents: [{
      formId: "f1065sm3", household: 0, document: "Schedule M-3 (Form 1065) (Acme Capital Partners LP)", pages: { start: 7, end: 7 },
      fields: [
        { key: "A.totalAssets", label: "Checkbox", type: "checkbox", value: "Yes", page: 7 },
        { key: "line4a", label: "4a. Worldwide consolidated net income (loss).", type: "dollar_amount", value: "1200.00", page: 7 },
        { key: "line11", label: "11. Net income (loss) per income statement of the partnership.", type: "dollar_amount", value: "1200.00", page: 7 },
        { key: "line12a.assets", label: "12. Enter the total amount.", type: "dollar_amount", value: "12000000.00", page: 7 },
        { key: "line12a.liabilities", label: "Row: 12a. Column: Total Liabilities.", type: "dollar_amount", value: "5000000.00", page: 7 },
      ],
    }],
  };
  const r = referenceLines(key);
  const by = (s: string) => r.lines.find((l) => l.source === s)!;
  assert.equal(by("f1065sm3:line11").reference, "$1,200. Schedule M-3 (Form 1065), line 11");
  assert.equal(by("f1065sm3:line11").item, "Net income (loss) per income statement of the partnership");
  assert.deepEqual(by("f1065sm3:line11").anchors[0], ["schedule m 3", "11"]);
  assert.ok(!by("f1065sm3:line11").anchors.some((a) => a[0] === "1065"), "not Form 1065 page 1 line 11");
  assert.equal(by("f1065sm3:line12a.liabilities").item, "Total liabilities, included on Part I, line 4");
  assert.equal(r.lines.find((l) => l.source === "f1065sm3:A.totalAssets"), undefined, "checkboxes aren't amounts");
  const short = referenceLines(key, { short: true });
  assert.deepEqual(short.lines.filter((l) => l.kind === "amount").map((l) => l.source), ["f1065sm3:line11"]);
});
