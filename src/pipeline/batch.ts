import pLimit from "p-limit";
import { runForm } from "./runner";
import { loadProfile } from "../faker/profiles";
import { createPayer, FakePayer } from "../faker/payer";
import { FillResult } from "../filler/index";
import { FakeTaxpayer } from "../faker/taxpayer";
import { FORM_REGISTRY, FormEntry, getForm } from "../registry/forms";
import { documentsFor, scheduleGaps } from "../tax/documents";
import { assertFormYear } from "../config/tax-year";

const PAYER_FORM_IDS = new Set([
  "fw2",
  "f1098",
  "f1099b",
  "f1099int",
  "f1099div",
  "f1099nec",
  "f1099msc",
  "f1099r",
  "f1065sk1",
  "f1041sk1",
]);

/** A form with an optional per-form submission count override. */
export interface FormSpec {
  formId: string;
  /** Overrides the global `count` for this form only. */
  count?: number;
}

export interface BatchOptions {
  forms?: Array<string | FormSpec>;
  /** @deprecated Use `forms` instead. Kept for backward compatibility. */
  formIds?: string[];
  /** Global number of unique fake taxpayer submissions. Default: 1 */
  count?: number;
  /** Base seed. Each submission uses seed + index. Omit for random. */
  baseSeed?: number;
  /** Tax year for all generated returns. Default: 2025 */
  taxYear?: number;
  /** Max concurrent form-fill operations. Default: 3 */
  concurrency?: number;
  /** Re-analyze PDFs even if templates already exist. Default: false */
  forceReanalyze?: boolean;
  /** Reuse one taxpayer across all forms while generating distinct payers per W-2/1099/K-1. */
  sameTaxpayer?: boolean;
  /** Household profile (profiles/factory_<name>.ts). Default: the built-in random households. */
  profile?: string;
  /** false leaves filled PDFs editable (fill --errors flattens them after injecting). Default true. */
  flatten?: boolean;
}

export interface BatchResult {
  totalAttempted: number;
  totalSucceeded: number;
  totalFailed: number;
  results: Array<
    {
      submission: number;
      seed: number;
      docIndex: number;
      docCount: number;
      docLabel: string;
      /** Schedules K-1: which K-1 on the return (index into includedK1s) this document shows. */
      k1Index?: number;
    } & FillResult
  >;
  errors: Array<{ formId: string; submission: number; error: string }>;
  noDocuments: Array<{ formId: string; submission: number }>;
  missingSchedules: Array<{ formId: string; submission: number; taxYear: number }>;
  /** The households behind the results (one shared household in --same-taxpayer mode), for the answer key. */
  households: Array<{ submission: number; seed: number; taxpayer: FakeTaxpayer }>;
  /** --same-taxpayer: per-copy payers, so the packet isn't tax-consistent. */
  sameTaxpayer: boolean;
}

/** Normalise the `forms` / `formIds` option into a list of FormSpecs. */
function resolveFormSpecs(opts: BatchOptions): FormSpec[] {
  const raw = opts.forms ?? opts.formIds?.map((id) => ({ formId: id }));
  if (!raw) {
    return FORM_REGISTRY.map((f) => ({ formId: f.id }));
  }
  return raw.map((entry) =>
    typeof entry === "string" ? { formId: entry } : entry
  );
}

/**
 * Fills every requested form for every requested fake taxpayer in parallel.
 * Supports per-form count overrides via FormSpec entries.
 */
export async function runBatch(opts: BatchOptions = {}): Promise<BatchResult> {
  const {
    count: globalCount = 1,
    baseSeed,
    taxYear = 2025,
    concurrency = 3,
    forceReanalyze = false,
    sameTaxpayer = false,
  } = opts;

  assertFormYear(taxYear);
  const createTaxpayer = loadProfile(opts.profile);
  const formSpecs = resolveFormSpecs(opts);
  const limit = pLimit(concurrency);
  // Filled in by queue position, not finish order: documents fill in parallel, and the list must come out the
  // same every run (the labelled errors are picked from it with a seeded draw).
  const slots: Array<BatchResult["results"][number] | undefined> = [];
  const errors: BatchResult["errors"] = [];
  const noDocuments: BatchResult["noDocuments"] = [];
  const missingSchedules: BatchResult["missingSchedules"] = [];

  const effectiveBaseSeed = baseSeed ?? Math.floor(Math.random() * 100000);
  const sharedTaxpayer = sameTaxpayer
    ? createTaxpayer(effectiveBaseSeed, taxYear)
    : undefined;

  // Pre-generate distinct payers for W-2 / 1099 / K-1 forms when reusing one taxpayer
  const payersByForm = new Map<string, FakePayer[]>();
  if (sharedTaxpayer) {
    let payerCounter = 1;
    for (const spec of formSpecs) {
      if (!PAYER_FORM_IDS.has(spec.formId)) continue;
      const formCount = spec.count ?? globalCount;
      const list: FakePayer[] = [];
      for (let i = 0; i < formCount; i++) {
        list.push(createPayer(effectiveBaseSeed + payerCounter * 1000));
        payerCounter++;
      }
      payersByForm.set(spec.formId, list);
    }
  }

  // Pre-generate taxpayer pool for standard (multi-taxpayer) runs
  const maxCount = Math.max(
    globalCount,
    ...formSpecs.map((s) => s.count ?? globalCount)
  );
  const taxpayers = sharedTaxpayer
    ? []
    : Array.from({ length: maxCount }, (_, i) => {
        const seed = baseSeed !== undefined ? baseSeed + i : undefined;
        return { index: i, taxpayer: createTaxpayer(seed, taxYear) };
      });

  const tasks: Array<Promise<void>> = [];

  for (const spec of formSpecs) {
    const formCount = spec.count ?? globalCount;
    let form: FormEntry;
    try {
      form = getForm(spec.formId);
    } catch (err) {
      for (let i = 0; i < formCount; i++) {
        errors.push({
          formId: spec.formId,
          submission: i,
          error: (err as Error).message,
        });
      }
      continue;
    }

    const formPayers = payersByForm.get(form.id);

    for (let i = 0; i < formCount; i++) {
      const index = i;
      const taxpayer = sharedTaxpayer ?? taxpayers[i].taxpayer;
      const payer = formPayers?.[i];

      // In same-taxpayer mode, always emit the exact requested count for every listed form
      if (sharedTaxpayer) {
        const docLabel = `${form.id} #${i + 1} of ${formCount}`;
        const slot = tasks.length;
        tasks.push(
          limit(async () => {
            try {
              const result = await runForm({
                formId: form.id,
                taxpayer,
                payer,
                forceReanalyze: forceReanalyze && index === 0,
                runId: formCount > 1 ? index : undefined,
                flatten: opts.flatten,
              });
              slots[slot] = {
                submission: index,
                seed: taxpayer.seed,
                docIndex: i + 1,
                docCount: formCount,
                docLabel,
                ...result,
              };
            } catch (err) {
              errors.push({
                formId: form.id,
                submission: index,
                error: `${docLabel}: ${(err as Error).message}`,
              });
            }
          })
        );
        continue;
      }

      // Standard flow for multi-taxpayer runs
      const docs = documentsFor(form.id, taxpayer);
      if (docs.length === 0) {
        if (scheduleGaps(taxpayer).includes(form.id)) {
          missingSchedules.push({
            formId: form.id,
            submission: index,
            taxYear: taxpayer.taxYear,
          });
        } else {
          noDocuments.push({ formId: form.id, submission: index });
        }
        continue;
      }

      for (const doc of docs) {
        const slot = tasks.length;
        tasks.push(
          limit(async () => {
            try {
              const result = await runForm({
                formId: form.id,
                taxpayer: doc.view,
                forceReanalyze: forceReanalyze && index === 0 && doc.index === 1,
                runId: formCount > 1 ? index : undefined,
                docSuffix: doc.count > 1 ? `doc${doc.index}` : undefined,
                flatten: opts.flatten,
              });
              slots[slot] = {
                submission: index,
                seed: taxpayer.seed,
                docIndex: doc.index,
                docCount: doc.count,
                docLabel: doc.label,
                k1Index: doc.view.document?.k1Index,
                ...result,
              };
            } catch (err) {
              errors.push({
                formId: form.id,
                submission: index,
                error: `${doc.label}: ${(err as Error).message}`,
              });
            }
          })
        );
      }
    }
  }

  await Promise.all(tasks);
  const results = slots.filter((x): x is BatchResult["results"][number] => x !== undefined);

  return {
    totalAttempted: tasks.length,
    totalSucceeded: results.length,
    totalFailed: errors.length,
    results,
    errors,
    noDocuments,
    missingSchedules,
    households: sharedTaxpayer
      ? [{ submission: 0, seed: sharedTaxpayer.seed, taxpayer: sharedTaxpayer }]
      : taxpayers.map(({ index, taxpayer }) => ({ submission: index, seed: taxpayer.seed, taxpayer })),
    sameTaxpayer: !!sharedTaxpayer,
  };
}

/**
 * Parse a comma-separated form string into FormSpecs.
 * Supports optional per-form count suffix with `:N`.
 */
export function parseFormSpecs(raw: string): FormSpec[] {
  return raw.split(",").map((token) => {
    const [formId, countStr] = token.trim().split(":");
    const count = countStr ? parseInt(countStr, 10) : undefined;
    return count !== undefined && !isNaN(count)
      ? { formId, count }
      : { formId };
  });
}
