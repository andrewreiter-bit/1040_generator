/**
 * Labelled errors for Form 1065 packets (`fill:1065 --errors <n|types>`), on the same pattern as the
 * 1120-S packets' (src/entity/s-corp-errors.ts): the documents are filled unflattened, the errors are
 * injected, then everything is flattened. Each error is recorded with the correct value ("expected") and
 * the printed one ("actual"); the answer key's `entity.partnership` keeps the correct figures.
 *
 * The household's K-1 is never touched: it must print as it does in the household's 1040 packet.
 *
 *   math                 a total is off by a round amount, so it no longer adds up: page 1 line 22 (total
 *                        deductions), or a rental partnership's Form 8825 line 20b (total expenses)
 *   k1-mismatch          a made-up partner's K-1 box no longer matches their share of Schedule K
 *   balance-sheet        Schedule L line 14, end of year, no longer matches item F or line 22
 *   guaranteed-payments  page 1 line 10 no longer matches Schedule K line 4c and the partners' K-1s
 *                        (skipped when no guaranteed payments are paid)
 *   capital-account      a made-up partner's item L ending balance no longer follows from the lines above it
 *   m2-mismatch          Schedule M-2 line 9 no longer equals Schedule L line 21, end of year
 *   missing-k1           a made-up partner's K-1 (and its Schedule K-3) is left out, so the packet has fewer
 *                        K-1s than item I
 *   depreciation         Form 4562 line 22 no longer adds up or matches Form 1065 lines 16a and 16c, or a
 *                        rental's Form 8825 line 14 for the property bought during the year (skipped without a
 *                        Form 4562)
 *   cogs                 Form 1125-A line 8 no longer equals line 6 less line 7, or Form 1065 line 2
 *                        (skipped without a Form 1125-A)
 */
import fs from "fs-extra";
import { getFieldMap } from "../fieldmaps";
import { Doc, InjectedError, fieldsFor, isAmount, num, rng, setText } from "../packet/errors";
import type { PartnershipReturn } from "./partnership";
import { propertyLabel } from "./common";

export const PARTNERSHIP_ERROR_TYPES = ["math", "k1-mismatch", "balance-sheet", "guaranteed-payments", "capital-account", "m2-mismatch", "missing-k1", "depreciation", "cogs"] as const;
export type PartnershipErrorType = (typeof PARTNERSHIP_ERROR_TYPES)[number];
export type PartnershipErrorSpec = { count: number } | { types: PartnershipErrorType[] };

export function parsePartnershipErrors(value: string | undefined): PartnershipErrorSpec | null {
  const v = (value ?? "").trim();
  if (!v || v === "0" || v.toLowerCase() === "none") return null;
  if (/^\d+$/.test(v)) return { count: Math.min(parseInt(v, 10), PARTNERSHIP_ERROR_TYPES.length) };
  const types = v.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const bad = types.filter((t) => !(PARTNERSHIP_ERROR_TYPES as readonly string[]).includes(t));
  if (bad.length) throw new Error(`--errors: unknown type(s) ${bad.join(", ")}; use a number or any of ${PARTNERSHIP_ERROR_TYPES.join(", ")}`);
  return { types: types as PartnershipErrorType[] };
}

const K1_BOXES = ["box1", "box2", "box5", "box6a", "box9a"];

/**
 * Inject errors into one partnership's documents. `household` is the household K-1's PDF, which is never
 * changed or removed. A removed K-1 is taken out of `docs` and deleted.
 */
export async function injectPartnershipErrors(args: {
  docs: Doc[]; partnership: PartnershipReturn; household: string; seed: number; taxYear: number; spec: PartnershipErrorSpec;
}): Promise<{ errors: InjectedError[]; warnings: string[] }> {
  const { docs, partnership: c, household, taxYear, spec } = args;
  const r = rng(args.seed * 7919 + 223 + c.k1Index * 13);
  const errors: InjectedError[] = [];
  const warnings: string[] = [];
  const byForm = (id: string) => docs.find((d) => d.formId === id);
  // A rental entity's Form 4562 is for the property it bought during the year (Form 8825 line 14 for that property).
  const bought = c.form8825?.properties.findIndex((x) => x.bought) ?? -1;
  const depreciationOn = bought >= 0 ? `the depreciation on Form 8825 line 14 for property ${propertyLabel(bought)}` : "the depreciation on Form 1065 lines 16a and 16c";
  const otherK1s = () => docs.filter((d) => d.formId === "f1065sk1" && d.outputPath !== household);
  const edited = (d: Doc) => errors.some((e) => e.outputPath === d.outputPath);
  const roundDelta = (before: string) => r.pick([100, 1000, 90, 900, 10000]) * (num(before) > 20000 && r.next() < 0.5 ? -1 : 1);

  /** Move a single amount (and every field holding it) by a round amount. */
  const shift = async (d: Doc | undefined, key: string, describe: (before: string, after: string) => string) => {
    if (!d) return null;
    const names = await fieldsFor(d, taxYear, { key });
    const before = names.length ? d.fieldValues[names[0]] : "";
    if (!isAmount(before)) return null;
    const after = (num(before) + roundDelta(before)).toFixed(2);
    await setText(d, names, () => after);
    return { formId: d.formId, document: d.docLabel, outputPath: d.outputPath, key, pdfFields: names, expected: before, actual: after, description: describe(before, after) };
  };

  type Attempt = () => Promise<Omit<InjectedError, "id" | "household" | "type"> | null>;
  const attempts: Record<PartnershipErrorType, Attempt> = {
    math: async () => (await shift(byForm("f1065"), "line22", (before, after) =>
      `Arithmetic error: Form 1065 line 22 shows ${after}, but lines 9 through 21 add up to ${before} (and line 23 is figured from ${before}).`))
      ?? shift(byForm("f8825"), "line20b", (before, after) =>
        `Arithmetic error: Form 8825 line 20b shows ${after}, but the properties' line 18 expenses add up to ${before} (and line 23 is figured from ${before}).`),
    "k1-mismatch": async () => {
      const options: Array<{ d: Doc; key: string; names: string[] }> = [];
      for (const d of otherK1s()) for (const key of K1_BOXES) {
        const names = await fieldsFor(d, taxYear, { key });
        if (names.length && isAmount(d.fieldValues[names[0]])) options.push({ d, key, names });
      }
      if (!options.length) return null;
      const { d, key, names } = r.pick(options);
      const before = d.fieldValues[names[0]];
      const factor = 1 + (r.next() < 0.5 ? -1 : 1) * (0.05 + r.next() * 0.2);
      const after = (Math.round(num(before) * factor * 100) / 100).toFixed(2);
      await setText(d, names, () => after);
      return { formId: d.formId, document: d.docLabel, outputPath: d.outputPath, key, pdfFields: names, expected: before, actual: after,
        description: `K-1 out of line with Schedule K: ${d.docLabel} ${key.replace("box", "box ")} shows ${after}, but the partner's share of the Schedule K total is ${before}.` };
    },
    "balance-sheet": () => shift(byForm("f1065"), "L14.d", (before, after) =>
      `Balance sheet out of balance: Schedule L line 14, end of year, shows ${after}, but item F and line 22 show ${before}.`),
    "guaranteed-payments": () => shift(byForm("f1065"), "line10", (before, after) =>
      `Guaranteed payments disagree: Form 1065 line 10 shows ${after}, but Schedule K line 4c and the partners' K-1s (box 4c) add up to ${before}.`),
    "capital-account": async () => {
      const options: Array<{ d: Doc; names: string[] }> = [];
      for (const d of otherK1s()) {
        if (edited(d)) continue;
        const names = await fieldsFor(d, taxYear, { key: "L.ending" });
        if (names.length && isAmount(d.fieldValues[names[0]])) options.push({ d, names });
      }
      if (!options.length) return null;
      const { d, names } = r.pick(options);
      const before = d.fieldValues[names[0]];
      const after = (num(before) + roundDelta(before)).toFixed(2);
      await setText(d, names, () => after);
      return { formId: d.formId, document: d.docLabel, outputPath: d.outputPath, key: "L.ending", pdfFields: names, expected: before, actual: after,
        description: `Capital account doesn't roll forward: ${d.docLabel} item L ending capital shows ${after}, but beginning capital, contributions, the current year's increase and withdrawals come to ${before}.` };
    },
    cogs: () => shift(byForm("f1125a"), "line8", (before, after) =>
      `Cost of goods sold disagrees: Form 1125-A line 8 shows ${after}, but line 6 less line 7 is ${before}, the cost of goods sold on Form 1065 line 2.`),
    depreciation: () => shift(byForm("f4562"), "line22", (before, after) =>
      `Depreciation disagrees: Form 4562 line 22 shows ${after}, but lines 14, 17 and 19 add up to ${before}, ${depreciationOn}.`),
    "m2-mismatch": () => shift(byForm("f1065"), "M2.line9", (before, after) =>
      `Capital accounts don't tie: Schedule M-2 line 9 shows ${after}, but Schedule L line 21, end of year, is ${before}.`),
    "missing-k1": async () => {
      const options = otherK1s().filter((d) => !edited(d));
      if (!options.length) return null;
      const d = r.pick(options);
      const map = getFieldMap(d.formId, taxYear);
      const removedAmounts: Record<string, string> = {};
      for (const [name, v] of Object.entries(d.fieldValues)) {
        const key = map?.fields[name]?.key;
        if (key && /^box/.test(key) && isAmount(v) && !(key in removedAmounts)) removedAmounts[key] = v;
      }
      docs.splice(docs.indexOf(d), 1);
      await fs.remove(d.outputPath);
      // The partner's Schedule K-3 goes with its K-1 (labelled "#n (name)" like it).
      const tag = d.docLabel.match(/#\d+ \(.*\)$/)?.[0];
      const k3 = tag ? docs.find((x) => x.formId === "f1065sk3" && x.docLabel.endsWith(tag)) : undefined;
      if (k3) { docs.splice(docs.indexOf(k3), 1); await fs.remove(k3.outputPath); }
      return { formId: d.formId, document: d.docLabel, pdfFields: [], expected: "present", actual: "missing", removedAmounts,
        description: `Missing K-1: ${d.docLabel} is not in the packet, but item I counts ${c.partners.length} partners and Schedule K includes their share.` };
    },
  };

  const wanted: PartnershipErrorType[] = "types" in spec ? spec.types : r.shuffle([...PARTNERSHIP_ERROR_TYPES]);
  const target = "types" in spec ? spec.types.length : spec.count;
  for (const type of wanted) {
    if (errors.length >= target) break;
    const e = await attempts[type]();
    if (!e) { if ("types" in spec) warnings.push(`${c.name}: no place for a ${type} error`); continue; }
    errors.push({ id: "", type, household: 0, ...e });
  }
  if ("count" in spec && errors.length < target) warnings.push(`${c.name}: only ${errors.length} of ${target} errors could be injected`);
  errors.forEach((e, i) => (e.id = `E${i + 1}`));
  return { errors, warnings };
}
