/** Packet options that need no PDFs: option parsing, scan geometry, the manifest and the profile loader. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { parseCopies } from "../../src/packet/copies";
import { parseErrors, ERROR_TYPES } from "../../src/packet/errors";
import { parseScan, scanRect } from "../../src/packet/scan";
import { appendManifest, manifestRow, rebuildManifest, MANIFEST_COLUMNS } from "../../src/packet/manifest";
import { listProfiles, loadProfile, profileName } from "../../src/faker/profiles";

test("--copies parsing", () => {
  assert.equal(parseCopies(undefined), null);
  assert.equal(parseCopies("all"), null);
  assert.deepEqual(parseCopies("B"), ["B"]);
  assert.deepEqual(parseCopies("b, copy c"), ["B", "C"]);
  assert.throws(() => parseCopies("BB"));
});

test("--errors parsing", () => {
  assert.equal(parseErrors(undefined), null);
  assert.equal(parseErrors("0"), null);
  assert.deepEqual(parseErrors("2"), { count: 2 });
  assert.deepEqual(parseErrors("99"), { count: ERROR_TYPES.length });
  assert.deepEqual(parseErrors("math, SSN-mismatch"), { types: ["math", "ssn-mismatch"] });
  assert.throws(() => parseErrors("typo"));
});

test("--scan parsing", () => {
  assert.equal(parseScan(undefined), null);
  assert.equal(parseScan("off"), null);
  assert.equal(parseScan("Office"), "office");
  assert.throws(() => parseScan("blurry"));
});

test("scanRect moves a rectangle with the page's tilt and shift", () => {
  const size: [number, number] = [612, 792];
  // No tilt: just shifted.
  assert.deepEqual(scanRect([100, 200, 150, 220], { angle: 0, dx: 5, dy: -3 }, size), [105, 197, 155, 217]);
  // A quarter turn about the centre (306, 396): (x, y) → (306 − (y − 396), 396 + (x − 306)).
  assert.deepEqual(scanRect([306, 396, 316, 406], { angle: 90, dx: 0, dy: 0 }, size), [296, 396, 306, 406]);
  // A small tilt keeps the box about the same size and near where it was.
  const r = scanRect([100, 600, 200, 620], { angle: 1, dx: 0, dy: 0 }, size);
  assert.ok(Math.abs(r[0] - 100) < 6 && Math.abs(r[1] - 600) < 6 && r[2] - r[0] < 102 && r[3] - r[1] < 24, String(r));
});

test("manifest: append, upgrade an older header, rebuild", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "manifest-"));
  const key = {
    schemaVersion: 1,
    packet: { file: "p.pdf", generatedAt: "2026-01-01T00:00:00Z", gitCommit: "abc", profile: "jordan_single", taxYear: 2025, seeds: [101], pageCount: 3 },
    flags: { taxConsistent: true, itemizedForced: false, copies: "B", errors: 1, scan: "fax" },
    households: [{ summary: { filingStatus: "Single", agi: 1000, taxableIncome: 500, totalTax: 50, refund: 10, amountOwed: 0 } }],
    documents: [{ formId: "f1040" }, { formId: "fw2" }, { formId: "fw2" }],
    errors: [{ type: "math" }],
  };
  fs.writeFileSync(path.join(dir, "manifest.csv"), "packet,answerKey\nold.pdf,old.json\n");
  await appendManifest(dir, manifestRow(key, "p.json"));
  const lines = fs.readFileSync(path.join(dir, "manifest.csv"), "utf8").trim().split("\n");
  assert.equal(lines[0], MANIFEST_COLUMNS.join(","));
  assert.equal(lines[1], "old.pdf,old.json");
  const row = Object.fromEntries(MANIFEST_COLUMNS.map((c, i) => [c, lines[2].split(",")[i]]));
  assert.equal(row.forms, "f1040;fw2");
  assert.equal(row.copies, "B");
  assert.equal(row.errors, "math");
  assert.equal(row.scan, "fax");
  assert.equal(row.agi, "1000");
  const jsonl = JSON.parse(fs.readFileSync(path.join(dir, "manifest.jsonl"), "utf8").trim());
  assert.deepEqual(jsonl.formCounts, { f1040: 1, fw2: 2 });

  fs.writeFileSync(path.join(dir, "p.json"), JSON.stringify(key));
  const rebuilt = await rebuildManifest(dir);
  assert.equal(rebuilt.rows, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("profiles load by name", () => {
  const names = listProfiles();
  for (const n of ["jordan_single", "rivera_mfj", "retired_single", "original_random"]) assert.ok(names.includes(n), n);
  assert.equal(profileName("profiles/factory_rivera_mfj.ts"), "rivera_mfj");
  assert.equal(loadProfile("factory_jordan_single.ts")(100, 2025).lastName, loadProfile("jordan_single")(200, 2024).lastName);
  assert.throws(() => loadProfile("nobody"), /not found/);
});
