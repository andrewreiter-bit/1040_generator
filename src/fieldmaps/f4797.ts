/**
 * Form 4797 (2025), Sales of Business Property.
 *
 * For an S corporation or partnership (src/entity/common.ts):
 *   - Appliances or furnishings sold out of a rental property (Sale4797): fully depreciated § 1245 property
 *     sold for less than it cost, so the whole gain is depreciation recapture. Part III property A (lines 19
 *     to 25b), lines 30 to 32, then Part II line 13 (from line 31) and line 17, to Form 8825 line 21.
 *   - A rental building sold, with its land (BuildingSale4797): the building in Part III (the next column, B
 *     when furnishings take A), § 1250 property depreciated straight line, so lines 26a, 26b and 26g are zero
 *     and the gain goes through line 32 to Part I line 6; the land on Part I line 2. Line 7 is Schedule K's
 *     net § 1231 gain; line 1a the gross proceeds reported on Form 1099-S (the building and land). A building
 *     sold at a loss isn't Part III property: it goes on Part I line 2 beside its land, with the depreciation
 *     in column (e), and line 7 is the net § 1231 loss.
 *
 * For an individual (src/tax/capital.ts, Form4797Individual): each Schedule K-1 with a net § 1231 gain or
 * loss on Part I line 2, columns (a) and (g), and line 7. A net gain goes on Schedule D line 11, skipping lines 8
 * and 9; with nonrecaptured § 1231 losses from prior years, line 8 is the part of the gain they recapture, line
 * 9 the rest (to Schedule D line 11), and line 12 the line 8 amount, then lines 17 and 18b to Schedule 1 line
 * 4. A net loss goes on line 11, then lines 17 and 18b (line 18a, casualty losses on income-producing property,
 * stays blank). The § 751 ordinary gain on PTP units sold is Part II line 10, columns (a) to (c) and (g), and is
 * part of lines 17 and 18b.
 *
 * Everything else, Parts II and III lines 27 to 29 and Part IV stay blank. The template's formula fields are
 * mapped (blank where unused) so it doesn't compute them.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { BuildingSale4797, Form8825, Sale4797 } from "../entity/common";
import { propertyLabel } from "../entity/common";
import { computeReturn } from "../tax/compute";
import type { Form4797Individual } from "../tax/capital";
import { BLANK, FieldMap, MappedField, money } from "./types";

type Seller = { name: string; ein: string; form8825?: Form8825 };
const seller = (t: FakeTaxpayer): Seller | undefined => t.document?.sCorp ?? t.document?.partnership;
const full = (path: string) => `topmostSubform[0].${path.split(".").map((p) => (/\[\d+\]$/.test(p) ? p : `${p}[0]`)).join(".")}`;

/** What one copy of the form reports. */
interface Filing {
  name: string; tin: string;
  /** Part III columns, in order: furnishings, then a building. */
  furnishings?: Sale4797; building?: BuildingSale4797;
  /** The building's type (Form 8825 line 1 column (b)): 4 is commercial (nonresidential). */
  buildingType?: number;
  /** Part I line 2 rows: (a), (b), (c), (d), (e), (f), (g). */
  line2: Array<{ a: string; b?: string; c?: string; d?: number; e?: number; f?: number; g: number }>;
  line1a?: number;
  /** An individual's net loss: line 11 (positive), lines 17 and 18b; or a gain with prior-year losses: lines 8, 9, 12, 17, 18b. */
  line11?: number; line17?: number; line18b?: number;
  line8?: number; line9?: number; line12?: number;
  /** Part II line 10 rows: (a), (b), (c), (g). */
  line10?: Array<{ a: string; b: string; c: string; g: number }>;
}

function filingOf(t: FakeTaxpayer): Filing | undefined {
  const c = seller(t);
  if (c) {
    const f = c.form8825;
    if (!f?.sale && !f?.buildingSale) return undefined;
    const bs = f.buildingSale;
    const label = bs ? propertyLabel(bs.property) : "";
    const loss = !!bs && bs.gain < 0;
    const land = bs ? [{ a: `Land, property ${label}`, b: bs.acquired, c: bs.sold, d: bs.landPrice, f: bs.land, g: bs.landGain }] : [];
    const building = bs && loss
      ? [{ a: `Rental building, property ${label}`, b: bs.acquired, c: bs.sold, d: bs.buildingPrice, e: bs.depreciation, f: bs.building, g: bs.buildingGain }] : [];
    return {
      name: c.name, tin: c.ein, furnishings: f.sale, building: loss ? undefined : bs, buildingType: bs && f.properties[bs.property].type,
      line2: [...building, ...land],
      ...(bs ? { line1a: money0(bs.buildingPrice + bs.landPrice) } : {}),
    };
  }
  const x: Form4797Individual | undefined = computeReturn(t).capital.form4797;
  if (!x) return undefined;
  const joint = t.filingStatus === "MFJ" && t.spouseFirstName;
  return {
    name: joint ? `${t.firstName} ${t.middleInitial ? `${t.middleInitial} ` : ""}${t.lastName} & ${t.spouseFirstName} ${t.spouseLastName ?? t.lastName}` : `${t.firstName} ${t.lastName}`,
    tin: t.ssn, line2: x.rows.map((r) => ({ a: r.description, g: r.gain })),
    ...(x.line18b !== undefined ? { line11: x.line11, line8: x.line8, line9: x.line9, line12: x.line12, line17: x.line17, line18b: x.line18b } : {}),
    ...(x.line10 ? { line10: x.line10.map((r) => ({ a: r.description, b: r.dateAcquired, c: r.dateSold, g: r.gain })) } : {}),
  };
}

/** The template's formula fields (each would otherwise be computed, and print zeros where unused). */
const FORMULAS = [
  "Page1.f1_76",
  ...[25, 26, 27, 28].map((n) => `Page2.PartIIITable2.Row23.f2_${n}`), "Page2.PartIIITable2.Row24.f2_29",
  ...[37, 38, 39, 40].map((n) => `Page2.PartIIITable2.Row25b.f2_${n}`),
  ...[["26b", 45], ["26c", 49], ["26e", 57], ["26g", 65], ["27c", 77], ["28b", 85], ["29b", 93]].flatMap(([row, n]) =>
    [0, 1, 2, 3].map((i) => `Page2.PartIIITable2.Row${row}.f2_${(n as number) + i}`)),
  "Page2.f2_99", "Page2.PartIVTable.Row35.f2_104", "Page2.PartIVTable.Row35.f2_105",
];
const COL = "ABCD";

/**
 * Column (a) of line 2 holds about 30 characters at the form's font size; a longer K-1 description
 * ("<entity> K-1") shortens the entity's name, keeping "K-1".
 */
const DESCRIPTION_WIDTH = 30;
/** Line 10's column (a) is narrower: about 27 characters of a mixed-case name ("§ 751 <entity>"). */
const LINE10_WIDTH = 27;
export function fitDescription(s: string): string {
  if (s.length <= DESCRIPTION_WIDTH) return s;
  const m = s.match(/^(.*) K-1$/);
  return m ? `${m[1].slice(0, DESCRIPTION_WIDTH - 5).trimEnd()}. K-1` : s.slice(0, DESCRIPTION_WIDTH);
}

function f4797(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (path: string, key: string, value: (x: Filing) => string, text = false) => {
    fields[full(path)] = { key, value: (t) => { const x = filingOf(t); return x ? value(x) : BLANK; }, ...(text ? { text } : {}) };
  };
  const m = (v: number | undefined) => (v === undefined ? BLANK : money(v));
  for (const p of FORMULAS) add(p, `formula.${p.split(".").pop()}`, () => BLANK);
  add("Page1.f1_1", "name", (x) => x.name, true);
  add("Page1.f1_2", "ein", (x) => x.tin, true);
  add("Page1.f1_3", "line1a", (x) => m(x.line1a));

  // Part I: line 2 (four rows), line 6 (Part III's line 32) and line 7.
  const furnishings = (x: Filing) => x.furnishings?.price ?? 0;
  const line30 = (x: Filing) => money0(furnishings(x) + (x.building?.buildingGain ?? 0));
  const line32 = (x: Filing) => money0(line30(x) - furnishings(x));
  const partI = (x: Filing) => !!x.line2.length;
  [0, 1, 2, 3].forEach((r) => {
    const base = 6 + 7 * r;
    const row = (x: Filing) => x.line2[r];
    const p = `Page1.TableLine2.Row${r + 1}`;
    add(`${p}.f1_${base}`, `line2.${r + 1}.a`, (x) => (row(x) ? fitDescription(row(x).a) : BLANK), true);
    add(`${p}.f1_${base + 1}`, `line2.${r + 1}.b`, (x) => row(x)?.b ?? BLANK, true);
    add(`${p}.f1_${base + 2}`, `line2.${r + 1}.c`, (x) => row(x)?.c ?? BLANK, true);
    add(`${p}.f1_${base + 3}`, `line2.${r + 1}.d`, (x) => m(row(x)?.d));
    add(`${p}.f1_${base + 4}`, `line2.${r + 1}.e`, (x) => m(row(x)?.e));
    add(`${p}.f1_${base + 5}`, `line2.${r + 1}.f`, (x) => m(row(x)?.f));
    add(`${p}.f1_${base + 6}`, `line2.${r + 1}.g`, (x) => m(row(x)?.g));
  });
  add("Page1.f1_37", "line6", (x) => (x.building ? money(line32(x)) : BLANK));
  // Lines 8 and 9 (an individual's prior-year § 1231 losses); line 9 is a formula field, blank otherwise.
  add("Page1.f1_39", "line8", (x) => m(x.line8));
  add("Page1.f1_40", "line9", (x) => (x.line8 !== undefined ? money(x.line9 ?? 0) : BLANK));
  add("Page1.f1_38", "line7", (x) => (partI(x) ? money(money0(x.line2.reduce((a, r) => a + r.g, 0) + (x.building ? line32(x) : 0))) : BLANK));

  // Part III: the furnishings (§ 1245), then the building (§ 1250), one column each.
  type Prop = { kind: "1245"; s: Sale4797 } | { kind: "1250"; s: BuildingSale4797 };
  const props = (x: Filing): Prop[] => [
    ...(x.furnishings ? [{ kind: "1245" as const, s: x.furnishings }] : []),
    ...(x.building ? [{ kind: "1250" as const, s: x.building }] : []),
  ];
  [0, 1, 2, 3].forEach((j) => {
    const L = COL[j];
    const p = (x: Filing) => props(x)[j];
    const v = (key: string, field: string, f: (q: Prop, x: Filing) => string, text = false) =>
      add(field, `${key}.${L}`, (x) => { const q = p(x); return q ? f(q, x) : BLANK; }, text);
    const row19 = `Page2.PartIIITable1.Row${j + 1}`;
    v("line19.description", `${row19}.f2_${1 + 3 * j}`, (q) => (q.kind === "1245" ? q.s.description : `Rental building, property ${propertyLabel(q.s.property)}`), true);
    v("line19.acquired", `${row19}.f2_${2 + 3 * j}`, (q) => q.s.acquired, true);
    v("line19.sold", `${row19}.f2_${3 + 3 * j}`, (q) => q.s.sold, true);
    const T = "Page2.PartIIITable2";
    v("line20", `${T}.Row20.f2_${13 + j}`, (q) => money(q.kind === "1245" ? q.s.price : q.s.buildingPrice));
    v("line21", `${T}.Row21.f2_${17 + j}`, (q) => money(q.kind === "1245" ? q.s.cost : q.s.building));
    v("line22", `${T}.Row22.f2_${21 + j}`, (q) => money(q.kind === "1245" ? q.s.cost : q.s.depreciation));
    v("line23", `${T}.Row23.f2_${25 + j}`, (q) => money(q.kind === "1245" ? 0 : money0(q.s.building - q.s.depreciation)));
    v("line24", `${T}.Row24.f2_${29 + j}`, (q) => money(q.kind === "1245" ? q.s.price : q.s.buildingGain));
    v("line25a", `${T}.Row25a.f2_${33 + j}`, (q) => (q.kind === "1245" ? money(q.s.cost) : BLANK));
    v("line25b", `${T}.Row25b.f2_${37 + j}`, (q) => (q.kind === "1245" ? money(q.s.price) : BLANK));
    // § 1250: straight line, so no additional depreciation. Residential rental property skips 26d and 26e.
    const commercial = (x: Filing) => x.buildingType === 4;
    v("line26a", `${T}.Row26a.f2_${41 + j}`, (q) => (q.kind === "1250" ? money(0) : BLANK));
    v("line26b", `${T}.Row26b.f2_${45 + j}`, (q) => (q.kind === "1250" ? money(0) : BLANK));
    v("line26c", `${T}.Row26c.f2_${49 + j}`, (q) => (q.kind === "1250" ? money(q.s.buildingGain) : BLANK));
    v("line26d", `${T}.Row26d.f2_${53 + j}`, (q, x) => (q.kind === "1250" && commercial(x) ? money(0) : BLANK));
    v("line26e", `${T}.Row26e.f2_${57 + j}`, (q, x) => (q.kind === "1250" && commercial(x) ? money(0) : BLANK));
    v("line26f", `${T}.Row26f.f2_${61 + j}`, () => BLANK);
    v("line26g", `${T}.Row26g.f2_${65 + j}`, (q) => (q.kind === "1250" ? money(0) : BLANK));
  });
  // Summary: line 30 (total gains, line 24), line 31 (recapture: the furnishings') and line 32 (the rest).
  const has3 = (x: Filing) => !!(x.furnishings || x.building);
  add("Page2.f2_97", "line30", (x) => (has3(x) ? money(line30(x)) : BLANK));
  add("Page2.f2_98", "line31", (x) => (has3(x) ? money(furnishings(x)) : BLANK));
  add("Page2.f2_99", "line32", (x) => (has3(x) ? money(line32(x)) : BLANK));
  // Part II: line 13 from line 31, and line 17, to Form 8825 line 21; or an individual's net § 1231 loss on
  // line 11 (printed in parentheses), then lines 17 and 18b.
  // Line 10: four rows of seven columns, f1_41 to f1_68; (d) to (f) stay blank (the gain is the partnership's figure).
  [0, 1, 2, 3].forEach((r) => {
    const base = 41 + 7 * r, row = (x: Filing) => x.line10?.[r];
    const p = `Page1.TableLine10.Row${r + 1}`;
    add(`${p}.f1_${base}`, `line10.${r + 1}.a`, (x) => (row(x) ? row(x)!.a.slice(0, LINE10_WIDTH) : BLANK), true);
    add(`${p}.f1_${base + 1}`, `line10.${r + 1}.b`, (x) => row(x)?.b ?? BLANK, true);
    add(`${p}.f1_${base + 2}`, `line10.${r + 1}.c`, (x) => row(x)?.c ?? BLANK, true);
    for (const [j, col] of [[3, "d"], [4, "e"], [5, "f"]] as const) add(`${p}.f1_${base + j}`, `line10.${r + 1}.${col}`, () => BLANK);
    add(`${p}.f1_${base + 6}`, `line10.${r + 1}.g`, (x) => m(row(x)?.g));
  });
  add("Page1.f1_69", "line11", (x) => m(x.line11));
  add("Page1.f1_70", "line12", (x) => m(x.line12));   // a formula field, blank unless line 8 has an amount
  add("Page1.f1_71", "line13", (x) => (x.furnishings ? money(x.furnishings.price) : BLANK));
  add("Page1.f1_75", "line17", (x) => (x.furnishings ? money(x.furnishings.price) : m(x.line17)));
  add("Page1.f1_77", "line18b", (x) => m(x.line18b));
  return { formId: "f4797", taxYear: 2025, strict: true, appliesTo: (t) => !!filingOf(t), fields };
}

const money0 = (n: number) => Math.round(n * 100) / 100;

export const F4797_MAPS: FieldMap[] = [f4797()];
