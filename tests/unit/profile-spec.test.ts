/** JSON profile specs: validation, matching, identity, add-ons, determinism and loading. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ProfileSpec, specHousehold, validateSpec, mismatch } from "../../src/faker/profile-spec";
import { listProfiles, loadProfile } from "../../src/faker/profiles";
import { computeReturn } from "../../src/tax/compute";
import { documentsFor } from "../../src/tax/documents";
import { includedK1s } from "../../src/tax/k1";

const random = loadProfile("original_random");

test("validation explains what's wrong", () => {
  const errs = (x: unknown) => validateSpec(x, "x.json");
  assert.deepEqual(errs({ name: "ok_spec", match: { filingStatus: "MFJ", children: [1, 2] }, add: { itemize: true } }), []);
  const bad = errs({ name: "Bad Name", colour: "blue", match: { filingStatus: "Married", children: [3, 1], forms: ["f9999"], state: ["California"] }, add: { k1s: [1] } });
  for (const want of [/"name" must be lowercase/, /unknown field "colour"/, /"Married" isn't one of/, /children: must be \[min, max\]/, /no form "f9999"/, /2-letter state codes/, /add\.k1s: must be \[min, max\]/]) {
    assert.ok(bad.some((e) => want.test(e)), `missing ${want}: ${bad.join(" | ")}`);
  }
});

test("every household matches its spec, and the return reflects the add-ons", () => {
  const spec: ProfileSpec = {
    name: "test_hoh_business",
    match: { filingStatus: ["HOH"], children: [1, 3], forms: ["f1040sc"], agi: [20000, 400000] },
    add: { itemize: true },
    maxAttempts: 3000,
  };
  for (let seed = 1; seed <= 6; seed++) {
    const { taxpayer: t } = specHousehold(spec, random, seed, 2025);
    assert.equal(t.filingStatus, "HOH");
    const kids = t.dependents.filter((d) => ["Child", "Stepchild", "Foster child"].includes(d.relationship)).length;
    assert.ok(kids >= 1 && kids <= 3, `seed ${seed}: ${kids} children`);
    assert.ok(documentsFor("f1040sc", t).length > 0, `seed ${seed}: no Schedule C`);
    // The return is figured after the add-ons (nothing stale cached from matching): it itemizes.
    const r = computeReturn(t);
    assert.ok(r.itemizes && r.scheduleA, `seed ${seed}: doesn't itemize`);
    assert.deepEqual(mismatch({ ...spec, add: undefined }, { ...t }).filter((w) => w !== "agi"), [], `seed ${seed}`);
  }
});

test("identity: the new surname carries to a joint spouse and the children who had the old one", () => {
  const spec: ProfileSpec = { name: "test_names", match: { filingStatus: "MFJ", children: [1, 4] }, identity: { firstName: "Robin", lastName: "Okafor", spouseFirstName: "Sam" } };
  for (let seed = 1; seed <= 5; seed++) {
    const { taxpayer: t } = specHousehold(spec, random, seed, 2025);
    const plain = random(t.profileCandidateSeed!, 2025);
    assert.equal(t.firstName, "Robin");
    assert.equal(t.lastName, "Okafor");
    assert.equal(t.spouseFirstName, "Sam");
    if (plain.spouseLastName === plain.lastName) assert.equal(t.spouseLastName, "Okafor");
    t.dependents.forEach((d, i) => assert.equal(d.lastName, plain.dependents[i].lastName === plain.lastName ? "Okafor" : plain.dependents[i].lastName));
  }
});

test("same seed, same household; the requested seed is kept and the candidate recorded", () => {
  const spec: ProfileSpec = { name: "test_seed", match: { filingStatus: "Single", wages: [40000, 120000] }, add: { k1s: [2, 4] } };
  const a = specHousehold(spec, random, 42, 2025), b = specHousehold(spec, random, 42, 2025);
  assert.deepEqual(JSON.parse(JSON.stringify(a.taxpayer)), JSON.parse(JSON.stringify(b.taxpayer)));
  assert.equal(a.taxpayer.seed, 42);
  assert.equal(a.taxpayer.profileCandidateSeed, a.candidateSeed);
  const n = includedK1s(a.taxpayer).length;
  assert.ok(n >= 2 && n <= 4, `${n} K-1s`);
  assert.equal(specHousehold(spec, random, 42, 2024).taxpayer.k1s, undefined, "no K-1s before 2025");
});

test("no match: the error names what failed most", () => {
  const spec: ProfileSpec = { name: "test_impossible", match: { filingStatus: "QSS", children: [6, 6], age: [20, 21] }, maxAttempts: 50 };
  assert.throws(() => specHousehold(spec, random, 1, 2025), /no household matched in 50 tries.*Most often failed: (filingStatus|children|age)/s);
});

test("JSON specs load as profiles", () => {
  assert.ok(listProfiles().includes("young_family"));
  const t = loadProfile("young_family")(103, 2025);
  assert.equal(t.filingStatus, "MFJ");
  assert.equal(t.lastName, "Nguyen");
  assert.equal(t.seed, 103);
  assert.ok(computeReturn(t).itemizes);
});

test("profile:new writes a valid spec from the answers (re-asking a bad one)", async () => {
  const { execFileSync } = await import("child_process");
  const fs = await import("fs");
  const path = await import("path");
  const root = path.resolve(__dirname, "..", "..");
  const name = `test_wizard_${process.pid}`;
  const file = path.join(root, "profiles", `${name}.json`);
  const answers = [name, "Test household", "HOH, single", "3-1", "1-3", "", "", "40k-120k", "1, 7", "y", "1-2", "O'Brien"].join("\n") + "\n";
  try {
    const out = execFileSync(process.execPath, ["--require", "ts-node/register/transpile-only", path.join(root, "scripts", "profile-new.ts"), "--no-preview"],
      { cwd: root, input: answers, encoding: "utf8" });
    assert.match(out, /must not be larger than the second/, "the bad children range is re-asked");
    const spec = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.deepEqual(validateSpec(spec), []);
    assert.deepEqual(spec.match, { filingStatus: ["HOH", "Single"], children: [1, 3], wages: [40000, 120000], forms: ["f1040sc", "f8863"] });
    assert.deepEqual(spec.add, { itemize: true, k1s: [1, 2] });
    assert.deepEqual(spec.identity, { lastName: "O'Brien" });
    assert.ok(spec.maxAttempts === undefined || spec.maxAttempts >= 500);
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test("match.income checks kinds of income, and the estimate samples more for rare specs", async () => {
  const { estimateMatch, INCOME_TYPES } = await import("../../src/faker/profile-spec");
  assert.ok(validateSpec({ name: "x", match: { income: ["pensions"] } }).some((e) => /"pensions" isn't one of/.test(e)));
  const spec: ProfileSpec = { name: "test_income", match: { income: ["socialSecurity", "rental"] }, maxAttempts: 4000 };
  for (let seed = 1; seed <= 4; seed++) {
    const { taxpayer: t } = specHousehold(spec, random, seed, 2025);
    assert.ok(INCOME_TYPES.socialSecurity(t) && INCOME_TYPES.rental(t) && (t.rentals?.length ?? 0) > 0);
  }
  const common = estimateMatch({ name: "c", match: { filingStatus: "Single" } }, random, 400);
  assert.equal(common.sample, 400);
  const rare = estimateMatch({ name: "r", match: { filingStatus: "MFJ", age: [65, 90], income: ["socialSecurity", "rental"] } }, random, 400);
  assert.ok(rare.sample > 400 && (rare.hits >= 10 || rare.sample === 8000), `sampled ${rare.sample}, ${rare.hits} hits`);
  assert.ok(rare.recommendedMaxAttempts >= 500 && rare.recommendedMaxAttempts <= 20000);
});
