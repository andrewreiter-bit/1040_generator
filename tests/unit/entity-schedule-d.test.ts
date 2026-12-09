/**
 * Schedule D (Form 1120-S) and Schedule D (Form 1065) behind Schedule K's capital gains (src/entity/common.ts,
 * buildScheduleD; src/fieldmaps/entity-sd.ts).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { sCorporations, SCorpReturn } from "../../src/entity/s-corp";
import { partnerships, PartnershipReturn } from "../../src/entity/partnership";
import { CapitalLine } from "../../src/entity/common";
import { getFieldMap } from "../../src/fieldmaps";
import { formOf, norm, referenceLines } from "../../src/answerkey/reference-lines";

const make = loadProfile("k1_investor");
type T = ReturnType<typeof make>;
const CORPS: { t: T; c: SCorpReturn }[] = [];
const PARTS: { t: T; p: PartnershipReturn }[] = [];
for (let seed = 1; seed <= 40; seed++) {
  const t = make(seed, 2025);
  for (const r of sCorporations(t)) if ("corp" in r) CORPS.push({ t, c: r.corp });
  for (const r of partnerships(t)) if ("partnership" in r) PARTS.push({ t, p: r.partnership });
}
// Each entity's gains: [short-term, long-term] from Schedule K, and its Schedule D.
const ALL = [
  ...CORPS.map((x) => ({ name: x.c.name, k: [x.c.k.line7, x.c.k.line8a], d: x.c.scheduleD })),
  ...PARTS.map((x) => ({ name: x.p.name, k: [x.p.k.line8, x.p.k.line9a], d: x.p.scheduleD })),
];

const checkLine = (l: CapitalLine | undefined, gain: number, name: string) => {
  if (!gain) return assert.equal(l, undefined, name);
  assert.ok(l, name);
  assert.equal(l!.gain, gain, name);
  assert.equal(Math.round((l!.proceeds - l!.cost) * 100), Math.round(gain * 100), `${name}: proceeds less cost`);
  assert.ok(l!.proceeds > 0 && l!.cost > 0, name);
  const ratio = Math.abs(gain) / l!.proceeds;
  assert.ok(gain > 0 ? ratio >= 0.059 && ratio <= 0.451 : ratio >= 0.039 && ratio <= 0.301, `${name}: ${ratio}`);
};

test("Schedule D is built exactly when Schedule K has gains, and ties to them", () => {
  assert.ok(ALL.filter((x) => x.d).length >= 100, `${ALL.filter((x) => x.d).length} with Schedule D`);
  // Short-term losses occur; the household K-1s carry long-term gains only (src/faker/k1.ts).
  assert.ok(ALL.some((x) => x.d && x.k[0] < 0), "short-term losses too");
  for (const x of ALL) {
    assert.equal(!!x.d, !!(x.k[0] || x.k[1]), x.name);
    if (!x.d) continue;
    assert.equal(x.d.line7, x.k[0], x.name);
    assert.equal(x.d.line15, x.k[1], x.name);
    checkLine(x.d.line1a, x.k[0], `${x.name} line 1a`);
    checkLine(x.d.line8a, x.k[1], `${x.name} line 8a`);
  }
});

test("Schedule M-3 Part II lines 21b and 21c are Schedule D's gains and losses", () => {
  // Seeds 1 to 40 have none with both, so these are seeds that do.
  const full = [55, 78, 79, 83].flatMap((seed) => partnerships(make(seed, 2025)))
    .flatMap((r) => ("partnership" in r && r.partnership.m3?.parts && r.partnership.scheduleD ? [{ p: r.partnership }] : []));
  assert.ok(full.length >= 4, `${full.length} with Parts II and III and gains`);
  for (const { p } of full) {
    const d = p.scheduleD!, nets = [d.line7, d.line15];
    const gains = nets.filter((v) => v > 0).reduce((a, v) => a + v, 0), losses = nets.filter((v) => v < 0).reduce((a, v) => a + v, 0);
    assert.equal(Math.round((p.m3!.parts!.part2["21b"]?.d ?? 0) * 100), Math.round(gains * 100), p.name);
    assert.equal(Math.round((p.m3!.parts!.part2["21c"]?.d ?? 0) * 100), Math.round(losses * 100), p.name);
  }
});

test("Schedule D field maps: lines 1a and 8a by column, lines 7 and 15, and No to the opportunity fund question", () => {
  const cases = [
    ...CORPS.slice(0, 40).map((x) => ({ id: "f1120ssd", view: { ...x.t, document: { source: x.t, sCorp: x.c } }, name: x.c.name, d: x.c.scheduleD })),
    ...PARTS.slice(0, 80).map((x) => ({ id: "f1065sd", view: { ...x.t, document: { source: x.t, partnership: x.p } }, name: x.p.name, d: x.p.scheduleD })),
  ];
  assert.ok(cases.some((c) => c.d) && cases.some((c) => !c.d));
  for (const c of cases) {
    const map = getFieldMap(c.id, 2025)!;
    assert.ok(map.strict);
    const v = (key: string) => Object.values(map.fields).find((f) => f.key === key)!.value!(c.view as T);
    const amt = (n: number | undefined) => (n ? n.toFixed(2) : "");
    if (!c.d) { assert.equal(v("name"), ""); assert.equal(v("line15"), ""); continue; }
    assert.equal(v("name"), c.name);
    assert.equal(v("qof.no"), "Yes");
    assert.equal(v("qof.yes"), "Off");
    for (const [line, l] of [["line1a", c.d.line1a], ["line8a", c.d.line8a]] as const) {
      assert.equal(v(`${line}.d`), amt(l?.proceeds), `${c.name} ${line}`);
      assert.equal(v(`${line}.e`), amt(l?.cost), `${c.name} ${line}`);
      assert.equal(v(`${line}.h`), amt(l?.gain), `${c.name} ${line}`);
    }
    assert.equal(v("line7"), amt(c.d.line7));
    assert.equal(v("line15"), amt(c.d.line15));
  }
});

test("the answer key names them as Schedule D of the entity's form", () => {
  assert.equal(formOf("f1120ssd").title, "Schedule D (Form 1120-S)");
  assert.equal(formOf("f1065sd").title, "Schedule D (Form 1065)");
  assert.equal(formOf("f1040sd").title, "Schedule D");
});

test("Schedule D reference lines: no anchor also names Schedule K's line with the same amount", () => {
  const key = {
    packet: { file: "corp.pdf", taxYear: 2025 },
    households: [{ taxpayer: { firstName: "Pat", lastName: "Example", filingStatus: "MFJ", state: "SD" } }],
    entity: { type: "1120-S", corporation: { name: "Acme Corp.", state: "MO", activity: "Retail", product: "Hardware", accounting: "cash", shareholders: [{}] } },
    documents: [
      { formId: "f1120s", household: 0, document: "Form 1120-S (Acme Corp.)", pages: { start: 1, end: 5 }, fields: [
        { key: "K7", label: "7. Net short-term capital gain (loss) (attach Schedule D (Form 1120-S)).", type: "dollar_amount", value: "-5896.08", page: 3 },
        { key: "K8a", label: "8a. Net long-term capital gain (loss) (attach Schedule D (Form 1120-S)).", type: "dollar_amount", value: "1376.68", page: 3 },
      ] },
      { formId: "f1120ssd", household: 0, document: "Schedule D (Form 1120-S) (Acme Corp.)", pages: { start: 6, end: 6 }, fields: [
        { key: "line1a.d", label: "Row: 1a. Totals. Column: (d) Proceeds.", type: "dollar_amount", value: "60225.54", page: 6 },
        { key: "line1a.e", label: "Row: 1a. Totals. Column: (e) Cost.", type: "dollar_amount", value: "66121.62", page: 6 },
        { key: "line1a.h", label: "Row: 1a. Totals. Column: (h) Gain or (loss).", type: "dollar_amount", value: "-5896.08", page: 6 },
        { key: "line7", label: "7. Net short-term capital gain or (loss).", type: "dollar_amount", value: "-5896.08", page: 6 },
        { key: "line8a.h", label: "Row: 8a. Totals. Column: (h) Gain or (loss).", type: "dollar_amount", value: "1376.68", page: 6 },
        { key: "line15", label: "15. Net long-term capital gain or (loss).", type: "dollar_amount", value: "1376.68", page: 6 },
      ] },
    ],
  };
  const lines = referenceLines(key).lines.filter((l) => l.kind === "amount");
  // The words an answer naming this line would carry: its name and where it is, without the amount.
  const text = (l: (typeof lines)[number]) => ` ${norm(`${l.item} ${l.reference.replace(/^[^ ]+\. /, "")}`)} `;
  const meets = (l: (typeof lines)[number], a: string[]) => a.every((w) => text(l).includes(` ${w} `));
  const by = (s: string) => lines.find((l) => l.source === s)!;
  assert.equal(by("f1120ssd:line7").reference, "($5,896.08). Schedule D (Form 1120-S), line 7");
  assert.equal(by("f1120ssd:line1a.d").item, "Short-term totals from Form 1099-B (basis reported), proceeds");
  assert.equal(by("f1120s:K7").item, "Net short-term capital gain (loss)", "the form's \"(attach Schedule D ...)\" is dropped");
  for (const l of lines.filter((l) => l.source.startsWith("f1120ssd:"))) {
    assert.ok(l.anchors.some((a) => meets(l, a)), `${l.source} meets its own anchor`);
    for (const o of lines.filter((o) => o !== l && o.amounts?.[0] === l.amounts?.[0]))
      assert.ok(!l.anchors.some((a) => meets(o, a)), `${l.source}'s anchors also meet ${o.source}`);
  }
});
