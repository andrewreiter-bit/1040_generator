/**
 * Form 4797 (2025) for an S corporation or partnership that sold appliances or furnishings out of a rental
 * property (src/entity/common.ts, Sale4797): fully depreciated § 1245 property sold for less than it cost, so
 * the whole gain is depreciation recapture. Part III property A (lines 19 to 25b, then lines 30 to 32), then
 * Part II line 13 (from line 31) and line 17, which goes to Form 8825 line 21. Part I, the rest of Part II,
 * lines 26 to 29 and Part IV stay blank.
 *
 * Only for an entity's return (FieldMap.appliesTo): the individual packets that include Form 4797 fill it as
 * though it had no map, as before.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { Form8825, Sale4797 } from "../entity/common";
import { BLANK, FieldMap, MappedField, money } from "./types";

type Seller = { name: string; ein: string; form8825?: Form8825 };
const seller = (t: FakeTaxpayer): Seller | undefined => t.document?.sCorp ?? t.document?.partnership;
const full = (path: string) => `topmostSubform[0].${path.split(".").map((p) => (/\[\d+\]$/.test(p) ? p : `${p}[0]`)).join(".")}`;

/** The template's formula fields (each would otherwise be computed, and print zeros where unused). */
const FORMULAS = [
  "Page1.f1_40", "Page1.f1_70", "Page1.f1_76",
  ...[25, 26, 27, 28].map((n) => `Page2.PartIIITable2.Row23.f2_${n}`), "Page2.PartIIITable2.Row24.f2_29",
  ...[37, 38, 39, 40].map((n) => `Page2.PartIIITable2.Row25b.f2_${n}`),
  ...[["26b", 45], ["26c", 49], ["26e", 57], ["26g", 65], ["27c", 77], ["28b", 85], ["29b", 93]].flatMap(([row, n]) =>
    [0, 1, 2, 3].map((i) => `Page2.PartIIITable2.Row${row}.f2_${(n as number) + i}`)),
  "Page2.f2_99", "Page2.PartIVTable.Row35.f2_104", "Page2.PartIVTable.Row35.f2_105",
];

function f4797(): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (path: string, key: string, value: (s: Sale4797, c: Seller) => string, text = false) => {
    fields[full(path)] = { key, value: (t) => { const c = seller(t); const s = c?.form8825?.sale; return s ? value(s, c!) : BLANK; }, ...(text ? { text } : {}) };
  };
  for (const p of FORMULAS) add(p, `formula.${p.split(".").pop()}`, () => BLANK);
  add("Page1.f1_1", "name", (_, c) => c.name, true);
  add("Page1.f1_2", "ein", (_, c) => c.ein, true);
  // Part III, property A.
  add("Page2.PartIIITable1.Row1.f2_1", "line19.A.description", (s) => s.description, true);
  add("Page2.PartIIITable1.Row1.f2_2", "line19.A.acquired", (s) => s.acquired, true);
  add("Page2.PartIIITable1.Row1.f2_3", "line19.A.sold", (s) => s.sold, true);
  add("Page2.PartIIITable2.Row20.f2_13", "line20.A", (s) => money(s.price));
  add("Page2.PartIIITable2.Row21.f2_17", "line21.A", (s) => money(s.cost));
  add("Page2.PartIIITable2.Row22.f2_21", "line22.A", (s) => money(s.cost));
  add("Page2.PartIIITable2.Row23.f2_25", "line23.A", () => money(0));
  add("Page2.PartIIITable2.Row24.f2_29", "line24.A", (s) => money(s.price));
  add("Page2.PartIIITable2.Row25a.f2_33", "line25a.A", (s) => money(s.cost));
  add("Page2.PartIIITable2.Row25b.f2_37", "line25b.A", (s) => money(s.price));
  // Summary: line 30 (total gains, line 24), line 31 (recapture) and line 32 (the rest: none).
  add("Page2.f2_97", "line30", (s) => money(s.price));
  add("Page2.f2_98", "line31", (s) => money(s.price));
  add("Page2.f2_99", "line32", () => money(0));
  // Part II: line 13 from line 31, and line 17, to Form 8825 line 21.
  add("Page1.f1_71", "line13", (s) => money(s.price));
  add("Page1.f1_75", "line17", (s) => money(s.price));
  return { formId: "f4797", taxYear: 2025, strict: true, appliesTo: (t) => !!seller(t), fields };
}

export const F4797_MAPS: FieldMap[] = [f4797()];
