/**
 * Labelled errors for Form 1120-S packets (`fill:1120s --errors <n|types>`), on the same pattern as the
 * 1040 packets' (src/packet/errors.ts): the documents are filled unflattened, the errors are injected,
 * then everything is flattened. Each error is recorded with the correct value ("expected") and the
 * printed one ("actual"); the answer key's `entity.corporation` keeps the correct figures.
 *
 * The household's K-1 is never touched: it must print as it does in the household's 1040 packet.
 *
 *   math            a total is off by a round amount, so it no longer adds up: page 1 line 21 (total
 *                   deductions), or a rental corporation's Form 8825 line 20b (total expenses)
 *   k1-mismatch     a made-up shareholder's K-1 box no longer matches their share of Schedule K
 *   balance-sheet   Schedule L line 15, end of year, no longer matches item F or line 27
 *   officer-comp    Form 1125-E's total (line 2, and line 4 when it repeats it) no longer matches its officers
 *                   (skipped without a 1125-E)
 *   m1-mismatch     Schedule M-1 line 8 no longer equals Schedule K line 18 (skipped for a small
 *                   corporation, which leaves Schedule M-1 blank)
 *   missing-k1      a made-up shareholder's K-1 is left out, so the packet has fewer K-1s than item I
 *   depreciation    Form 4562 line 22 no longer adds up or matches Form 1120-S line 14, or a rental's Form
 *                   8825 line 14 for the property bought during the year (skipped without a Form 4562)
 *   cogs            Form 1125-A line 8 no longer equals line 6 less line 7, or Form 1120-S line 2
 *                   (skipped without a Form 1125-A)
 */
import fs from "fs-extra";
import { getFieldMap } from "../fieldmaps";
import { Doc, InjectedError, fieldsFor, isAmount, num, rng, setText } from "../packet/errors";
import type { SCorpReturn } from "./s-corp";
import { propertyLabel } from "./common";

export const SCORP_ERROR_TYPES = ["math", "k1-mismatch", "balance-sheet", "officer-comp", "m1-mismatch", "missing-k1", "depreciation", "cogs"] as const;
export type SCorpErrorType = (typeof SCORP_ERROR_TYPES)[number];
export type SCorpErrorSpec = { count: number } | { types: SCorpErrorType[] };

export function parseSCorpErrors(value: string | undefined): SCorpErrorSpec | null {
  const v = (value ?? "").trim();
  if (!v || v === "0" || v.toLowerCase() === "none") return null;
  if (/^\d+$/.test(v)) return { count: Math.min(parseInt(v, 10), SCORP_ERROR_TYPES.length) };
  const types = v.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const bad = types.filter((t) => !(SCORP_ERROR_TYPES as readonly string[]).includes(t));
  if (bad.length) throw new Error(`--errors: unknown type(s) ${bad.join(", ")}; use a number or any of ${SCORP_ERROR_TYPES.join(", ")}`);
  return { types: types as SCorpErrorType[] };
}

const K1_BOXES = ["box1", "box2", "box4", "box5a", "box8a"];

/**
 * Inject errors into one corporation's documents. `household` is the household K-1's PDF, which is never
 * changed or removed. A removed K-1 is taken out of `docs` and deleted.
 */
export async function injectSCorpErrors(args: {
  docs: Doc[]; corp: SCorpReturn; household: string; seed: number; taxYear: number; spec: SCorpErrorSpec;
}): Promise<{ errors: InjectedError[]; warnings: string[] }> {
  const { docs, corp, household, taxYear, spec } = args;
  const r = rng(args.seed * 7919 + 223 + corp.k1Index * 13);
  const errors: InjectedError[] = [];
  const warnings: string[] = [];
  const byForm = (id: string) => docs.find((d) => d.formId === id);
  // A rental entity's Form 4562 is for the property it bought during the year (Form 8825 line 14 for that property).
  const bought = corp.form8825?.properties.findIndex((x) => x.bought) ?? -1;
  const depreciationOn = bought >= 0 ? `the depreciation on Form 8825 line 14 for property ${propertyLabel(bought)}` : "the depreciation on Form 1120-S line 14";
  const otherK1s = () => docs.filter((d) => d.formId === "f1120ssk1" && d.outputPath !== household);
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
  const attempts: Record<SCorpErrorType, Attempt> = {
    math: async () => (await shift(byForm("f1120s"), "line21", (before, after) =>
      `Arithmetic error: Form 1120-S line 21 shows ${after}, but lines 7 through 20 add up to ${before} (and line 22 is figured from ${before}).`))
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
        description: `K-1 out of line with Schedule K: ${d.docLabel} ${key.replace("box", "box ")} shows ${after}, but the shareholder's share of the Schedule K total is ${before}.` };
    },
    "balance-sheet": () => (corp.smallCorporation ? Promise.resolve(null) : shift(byForm("f1120s"), "L15.d", (before, after) =>
      `Balance sheet out of balance: Schedule L line 15, end of year, shows ${after}, but item F and line 27 show ${before}.`)),
    "officer-comp": async () => {
      const d = byForm("f1125e");
      if (!d) return null;
      const line2 = await fieldsFor(d, taxYear, { key: "line2" });
      const before = line2.length ? d.fieldValues[line2[0]] : "";
      if (!isAmount(before)) return null;
      // Line 4 carries the same figure only when no officer pay is deducted elsewhere (line 3).
      const names = [...line2, ...(await fieldsFor(d, taxYear, { key: "line4" })).filter((n) => d.fieldValues[n] === before)];
      const after = (num(before) + roundDelta(before)).toFixed(2);
      await setText(d, names, () => after);
      const where = corp.officersElsewhere > 0 ? "line 3, the officers' pay on Form 8825 line 13" : "Form 1120-S line 7";
      return { formId: d.formId, document: d.docLabel, outputPath: d.outputPath, key: "line2", pdfFields: names, expected: before, actual: after,
        description: `Officer compensation disagrees: Form 1125-E line 2 shows ${after}, but its officers add up to ${before}, the amount on ${where}.` };
    },
    cogs: () => shift(byForm("f1125a"), "line8", (before, after) =>
      `Cost of goods sold disagrees: Form 1125-A line 8 shows ${after}, but line 6 less line 7 is ${before}, the cost of goods sold on Form 1120-S line 2.`),
    depreciation: () => shift(byForm("f4562"), "line22", (before, after) =>
      `Depreciation disagrees: Form 4562 line 22 shows ${after}, but lines 14, 17 and 19 add up to ${before}, ${depreciationOn}.`),
    "m1-mismatch": () => (corp.smallCorporation ? Promise.resolve(null) : shift(byForm("f1120s"), "M1.line8", (before, after) =>
      `Reconciliation error: Schedule M-1 line 8 shows ${after}, but Schedule K line 18 is ${before}.`)),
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
      return { formId: d.formId, document: d.docLabel, pdfFields: [], expected: "present", actual: "missing", removedAmounts,
        description: `Missing K-1: ${d.docLabel} is not in the packet, but item I counts ${corp.shareholders.length} shareholders and Schedule K includes their share.` };
    },
  };

  const wanted: SCorpErrorType[] = "types" in spec ? spec.types : r.shuffle([...SCORP_ERROR_TYPES]);
  const target = "types" in spec ? spec.types.length : spec.count;
  for (const type of wanted) {
    if (errors.length >= target) break;
    const e = await attempts[type]();
    if (!e) { if ("types" in spec) warnings.push(`${corp.name}: no place for a ${type} error`); continue; }
    errors.push({ id: "", type, household: 0, ...e });
  }
  if ("count" in spec && errors.length < target) warnings.push(`${corp.name}: only ${errors.length} of ${target} errors could be injected`);
  errors.forEach((e, i) => (e.id = `E${i + 1}`));
  return { errors, warnings };
}
