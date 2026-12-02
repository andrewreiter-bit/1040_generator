/**
 * The UI server's Generate plan: the npm commands a request turns into, and the checks on it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "path";
import { GenerateSettings, availableYears, checkPrereqs, planSteps, validate } from "../../ui/server/plan";

const ROOT = path.resolve(__dirname, "..", "..");
const base: GenerateSettings = {
  kind: "returns", profile: "rivera_mfj", seed: 100, years: [2025], tiers: [],
  worksheets: false, itemize: false, errors: 0, scan: "", copyBOnly: false,
};

test("returns: one fill:common run per year, seeds base+1, +2 like generate_returns.sh", () => {
  const steps = planSteps({ ...base, years: [2026, 2025], worksheets: true, errors: 2, itemize: true, copyBOnly: true, scan: "fax" });
  assert.deepEqual(steps.map((s) => s.label), ["2025 return", "2026 return"]);
  const [a, b] = steps.map((s) => s.args);
  assert.equal(a[0], "fill:common");
  assert.equal(a[a.indexOf("--seed") + 1], "101");
  assert.equal(b[b.indexOf("--seed") + 1], "102");
  assert.equal(a[a.indexOf("--merge-name") + 1], "rivera_mfj_2025_itemized_copyB_errors_scan-fax_return.pdf");
  for (const flag of ["--worksheets", "--merge", "--clean"]) assert.ok(a.includes(flag), flag);
  assert.equal(a[a.indexOf("--errors") + 1], "2");
  assert.equal(a[a.indexOf("--copies") + 1], "B");
  assert.deepEqual(steps[0].env, { FORCE_ITEMIZE: "1" });
});

test("tiers: one run per tier, same seed, no returns-only options", () => {
  const steps = planSteps({ ...base, kind: "tiers", tiers: ["10pg:hsa", "50pg"], worksheets: true, errors: 3 });
  assert.deepEqual(steps.map((s) => s.args[0]), ["fill:10pg:hsa", "fill:50pg"]);
  for (const s of steps) {
    assert.equal(s.args[s.args.indexOf("--seed") + 1], "100");
    assert.ok(!s.args.includes("--worksheets") && !s.args.includes("--errors"));
  }
  assert.equal(steps[0].args[steps[0].args.indexOf("--merge-name") + 1], "rivera_mfj_return_10pg_hsa.pdf");
});

test("validate rejects bad requests before anything runs", () => {
  if (availableYears(ROOT).includes(2025)) assert.equal(validate(base, ROOT), null);   // forms_2025/ is local only
  assert.match(validate({ ...base, profile: "../etc" }, ROOT)!, /No profile/);
  assert.match(validate({ ...base, seed: -1 }, ROOT)!, /seed/);
  assert.match(validate({ ...base, years: [] }, ROOT)!, /tax year/);
  assert.match(validate({ ...base, years: [1999] }, ROOT)!, /No forms for 1999/);
  assert.match(validate({ ...base, scan: "blurry" as any }, ROOT)!, /scan/);
  assert.match(validate({ ...base, kind: "tiers", tiers: ["3pg" as any] }, ROOT)!, /Unknown tier/);
});

test("prerequisite checks name Node, packages, forms and profiles", () => {
  const checks = checkPrereqs(ROOT);
  assert.deepEqual(checks.map((c) => c.name), ["Node.js", "Packages", "Tax forms", "Profiles"]);
  assert.ok(checks.find((c) => c.name === "Node.js")!.ok);
});

test("listRuns finds folders of packets, skips work folders and non-keys", async () => {
  const os = await import("os");
  const fs = await import("fs");
  const { listRuns } = await import("../../ui/server/plan");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "runs-"));
  const out = path.join(tmp, "output");
  const put = (rel: string, body: string) => { fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true }); fs.writeFileSync(path.join(out, rel), body); };
  const key = (file: string, extra = {}) => JSON.stringify({ schemaVersion: 1, packet: { file, profile: "p", taxYear: 2025, pageCount: 9 }, flags: {}, documents: [], ...extra });
  put("ui/run1/a.pdf", ""); put("ui/run1/a.json", key("a.pdf", { errors: [{}, {}], returnSummary: { page: 1 } }));
  put("ui/run1/settings.json", "{}"); put("ui/run1/manifest.jsonl", "");
  put("ui/run1/orphan.json", key("missing.pdf"));            // its PDF is gone
  put("ui/.work_x/b.pdf", ""); put("ui/.work_x/b.json", key("b.pdf"));
  const runs = listRuns(tmp, out);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].folder, path.join("output", "ui", "run1"));
  assert.deepEqual(runs[0].packets.map((p) => [path.basename(p.pdf), p.errors, p.worksheets, p.pageCount]), [["a.pdf", 2, true, 9]]);
  fs.rmSync(tmp, { recursive: true, force: true });
});
