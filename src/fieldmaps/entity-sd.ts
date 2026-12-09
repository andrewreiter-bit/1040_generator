/**
 * Schedule D (Form 1120-S) and Schedule D (Form 1065), 2025: capital gains and losses, attached by an S
 * corporation or partnership with Schedule K gains (src/entity/common.ts, ScheduleD).
 *
 * The sales are securities through a broker that reported their basis, with no adjustments, so each part is
 * one line: 1a (short-term) and 8a (long-term), columns (d) proceeds, (e) cost and (h) gain or (loss); column
 * (g) is shaded on those lines. Lines 7 and 15 carry the gains to Schedule K. Nothing else is filled:
 * no Form 8949, installment sales, like-kind exchanges, capital gain distributions or, on the 1065, gains from
 * other partnerships (Schedule C (Form 1065) question 2 is No). The qualified opportunity fund question is No.
 *
 * The 1120-S's page 2 is Part III, the built-in gains tax, for a corporation that was a C corporation. None
 * here was (Schedule B question 8 and page 1 line 23b are blank), so the packet keeps page 1 only.
 */
import { FakeTaxpayer } from "../faker/taxpayer";
import type { CapitalLine, ScheduleD } from "../entity/common";
import { BLANK, FieldMap, MappedField, OFF, checkIf, money } from "./types";

type Entity = { name: string; ein: string; scheduleD?: ScheduleD };
const entityOf = (t: FakeTaxpayer): Entity | undefined => t.document?.sCorp ?? t.document?.partnership;

function scheduleD(formId: "f1120ssd" | "f1065sd", row: (part: 1 | 2) => string): FieldMap {
  const fields: Record<string, MappedField> = {};
  const add = (name: string, key: string, value: (d: ScheduleD, e: Entity) => string, text = false) => {
    fields[`topmostSubform[0].Page1[0].${name}`] = {
      key, value: (t) => { const e = entityOf(t); return e?.scheduleD ? value(e.scheduleD, e) : BLANK; }, ...(text ? { text } : {}),
    };
  };
  add("f1_1[0]", "name", (_, e) => e.name, true);
  add("f1_2[0]", "ein", (_, e) => e.ein, true);
  add("c1_1[0]", "qof.yes", () => OFF);
  add("c1_1[1]", "qof.no", () => checkIf(true));
  const amount = (v: number | undefined) => (v ? money(v) : BLANK);
  const columns = (part: 1 | 2, line: string, first: number, of: (d: ScheduleD) => CapitalLine | undefined) => {
    add(`${row(part)}.f1_${first}[0]`, `${line}.d`, (d) => amount(of(d)?.proceeds));
    add(`${row(part)}.f1_${first + 1}[0]`, `${line}.e`, (d) => amount(of(d)?.cost));
    add(`${row(part)}.f1_${first + 3}[0]`, `${line}.h`, (d) => amount(of(d)?.gain));
  };
  columns(1, "line1a", 3, (d) => d.line1a);
  add("f1_22[0]", "line7", (d) => amount(d.line7));
  columns(2, "line8a", 23, (d) => d.line8a);
  add("f1_43[0]", "line15", (d) => amount(d.line15));
  return { formId, taxYear: 2025, strict: true, fields };
}

export const ENTITY_SD_MAPS: FieldMap[] = [
  scheduleD("f1120ssd", (p) => (p === 1 ? "Table_PartI[0].Row1a[0]" : "Table_PartII[0].Row8a[0]")),
  scheduleD("f1065sd", (p) => (p === 1 ? "Table_PartI[0].Line1[0]" : "Table_PartII[0].Line1[0]")),
];
