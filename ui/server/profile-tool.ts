#!/usr/bin/env ts-node
/**
 * ui/server/profile-tool.ts — check and preview a draft profile spec for the Profiles screen, without
 * saving it. Reads the spec as JSON on stdin and prints one JSON result. The server runs it as a child
 * process so a slow spec doesn't hold up the app.
 *
 *   { valid, errors[], matchRate, sample, mostRestrictive[], recommendedMaxAttempts, households[], forms{}, unsupported{} }
 *
 * Households are built as `profile:preview` builds them (seeds 100, 101, …), with maxAttempts raised to
 * the recommended value when the draft's is lower, so the preview shows what the saved spec will give.
 */
import { estimateMatch, ProfileSpec, specHousehold, validateSpec } from "../../src/faker/profile-spec";
import { listProfiles, loadProfile } from "../../src/faker/profiles";
import { useYearFolders } from "../../src/config/paths";
import { computeReturn } from "../../src/tax/compute";
import { documentsFor } from "../../src/tax/documents";
import fs from "fs";
import path from "path";

const N = Number(process.env.PREVIEW_SEEDS ?? 8);
const YEAR = 2025;

let input = "";
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", () => {
  const out = (o: unknown) => console.log(JSON.stringify(o));
  let spec: ProfileSpec;
  try { spec = JSON.parse(input); } catch { return out({ valid: false, errors: ["The spec isn't valid JSON."] }); }
  const errors = validateSpec(spec, "profile");
  const base = spec?.base ?? "original_random";
  if (!errors.length && !listProfiles().includes(base)) errors.push(`profile: no base profile "${base}"`);
  if (errors.length) return out({ valid: false, errors });

  useYearFolders(YEAR);
  const factory = loadProfile(base);
  const est = estimateMatch(spec, factory, 400, YEAR);
  const result: any = {
    valid: true, errors: [], matchRate: est.rate, sample: est.sample, mostRestrictive: est.top,
    recommendedMaxAttempts: est.recommendedMaxAttempts, households: [], forms: {}, unsupported: {},
  };
  if (!est.hits) return out(result);

  const draft = { ...spec, maxAttempts: Math.max(spec.maxAttempts ?? 500, est.recommendedMaxAttempts) };
  const common: string[] = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "package.json"), "utf8"))
    .scripts["fill:common"].match(/--forms (\S+)/)[1].split(",");
  for (let seed = 100; seed < 100 + N; seed++) {
    try {
      const { taxpayer: t, attempts } = specHousehold(draft, factory, seed, YEAR);
      const r = computeReturn(t);
      let docs = 0;
      for (const id of common) {
        const k = documentsFor(id, t).length;
        if (k) { result.forms[id] = (result.forms[id] ?? 0) + 1; docs += k; }
      }
      for (const u of r.unsupported) result.unsupported[u] = (result.unsupported[u] ?? 0) + 1;
      result.households.push({
        seed, attempts, name: `${t.firstName} ${t.lastName}`, filingStatus: t.filingStatus, state: t.state,
        age: YEAR - Number(t.dateOfBirth.split("/")[2]),
        children: t.dependents.filter((d) => ["Child", "Stepchild", "Foster child"].includes(d.relationship)).length,
        wages: t.w2Records.filter((w) => w.employee !== "spouse" || t.filingStatus === "MFJ").reduce((a, w) => a + w.wages, 0),
        agi: r.agi, totalTax: r.totalTax, refund: r.refund, amountOwed: r.amountOwed, documents: docs,
      });
    } catch (e) {
      result.households.push({ seed, error: (e as Error).message });
    }
  }
  out(result);
});
