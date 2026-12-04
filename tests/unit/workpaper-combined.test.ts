/**
 * Issues planted in a workpaper profile's client documents (src/workpaper/plant.ts) and the combined
 * answer key that lists them with our labelled return errors (src/workpaper/combined.ts). The skill lives
 * outside the repo, so its build is stood in for.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { computeReturn } from "../../src/tax/compute";
import { loadProfile } from "../../src/faker/profiles";
import { toWorkpaperProfile } from "../../src/workpaper/profile";
import { fromWorkpaperProfile } from "../../src/workpaper/from-profile";
import { DOCUMENT_ISSUE_TYPES, parsePlant, plantDocumentIssues } from "../../src/workpaper/plant";
import { refreshCombined, skillAnswerKeyPath, writeWorkpaperProfiles } from "../../src/workpaper/files";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wp-comb-"));
const ALL_TYPES = { types: [...DOCUMENT_ISSUE_TYPES] };

/** A household with a W-2, a Schedule C and broker dividends (k1_investor), so every type has a place. */
function household() {
  for (let seed = 100; seed < 200; seed++) {
    const t = loadProfile("k1_investor")(seed, 2025);
    const r = computeReturn(t);
    const { profile } = toWorkpaperProfile(t, r);
    const p = JSON.parse(JSON.stringify(profile));
    if (plantDocumentIssues(p, ALL_TYPES).planted.length === DOCUMENT_ISSUE_TYPES.length) return { t, r, profile };
  }
  throw new Error("no household with a place for every type");
}

test("parsePlant: a count or named types", () => {
  assert.equal(parsePlant("0"), null);
  assert.equal(parsePlant(""), null);
  assert.deepEqual(parsePlant("2"), { count: 2 });
  assert.deepEqual(parsePlant("9"), { count: DOCUMENT_ISSUE_TYPES.length });
  assert.deepEqual(parsePlant("nec-vs-books, corrected-form"), { types: ["nec-vs-books", "corrected-form"] });
  assert.throws(() => parsePlant("typo"), /Unknown document issue/);
});

test("each planted issue names documents that are in the profile, and the same seed plants the same issues", () => {
  const { profile } = household();
  const p = JSON.parse(JSON.stringify(profile));
  const { planted } = plantDocumentIssues(p, ALL_TYPES);
  const byType = Object.fromEntries(planted.map((x) => [x.type, x]));
  const year = p.meta.tax_year;

  const est = p.estimated_payments.federal.find((e: any) => e.applied_year === year - 1);
  assert.ok(est && byType["wrong-year-estimate"].docRef.includes(`EST ${est.date}`));
  const brk = p.brokerage.find((b: any) => b.corrected_from);
  assert.ok(brk && byType["corrected-form"].docRef.includes(`${brk.id} 1099-DIV`));
  assert.notEqual(brk.corrected_from.div.box1b, brk.div.box1b);
  const nec = p.f1099_nec[0], sc = p.schedule_c.find((s: any) => s.id === nec.schedule_c);
  assert.ok(byType["nec-vs-books"].docRef.includes(`${nec.id} vs ${sc.id}`));
  assert.ok(nec.box1 > sc.receipts_detail.find((x: any) => x.nec === nec.id).amount);
  const note = p.communications.find((c: any) => c.id === "NOTE-01");
  assert.ok(note && byType["contradicting-note"].docRef.includes("NOTE-01"));

  assert.deepEqual(p.planted_issues.map((x: any) => x.id), ["PI-01", "PI-02", "PI-03", "PI-04"]);
  assert.equal(p.meta.mess_level, "moderate");
  for (const x of planted) assert.notEqual(x.expected, x.actual, `${x.type} changes its line if taken`);

  const again = JSON.parse(JSON.stringify(profile));
  assert.deepEqual(plantDocumentIssues(again, { count: 2 }, 3).planted, plantDocumentIssues(JSON.parse(JSON.stringify(profile)), { count: 2 }, 3).planted);
  assert.deepEqual(plantDocumentIssues(JSON.parse(JSON.stringify(profile)), null).planted, []);
});

test("a planted profile still files our return: the traps aren't counted", () => {
  const { t, r, profile } = household();
  const p = JSON.parse(JSON.stringify(profile));
  plantDocumentIssues(p, ALL_TYPES);
  const back = fromWorkpaperProfile(p);
  const again = toWorkpaperProfile(back.taxpayer, computeReturn(back.taxpayer)).profile.return_targets;
  for (const [k, v] of Object.entries(profile.return_targets as Record<string, number>)) {
    if (k.startsWith("SchC.")) continue;                      // our Schedule C ids are our own
    assert.ok(Math.abs(v - (again[k] ?? 0)) <= 1, `${k}: ${v} vs ${again[k]}`);
  }
  assert.equal(back.plantedIssues.length, 4);
  assert.ok(t && r);
});

test("the combined answer key lists both sides, then the skill's build is checked into it", () => {
  const { t, r } = household();
  const dir = tmp();
  const errors = [
    { id: "E1", type: "transposition", household: 0, formId: "f1040", document: "f1040", line: "line1a", pdfFields: [], expected: "98,765.00", actual: "97,865.00", description: "Transposed digits." },
    { id: "E2", type: "missing-document", household: 0, formId: "fw2", document: "W-2 (Acme)", pdfFields: [], expected: "present", actual: "missing", description: "Missing source document." },
  ];
  const keyFile = path.join(dir, "x_return.json");
  fs.writeFileSync(keyFile, JSON.stringify({ schemaVersion: 1, packet: { file: "x_return.pdf", taxYear: 2025 }, errors, households: [{ taxpayer: t, return: r }] }));
  const out = path.join(dir, "workpaper");
  const [w] = writeWorkpaperProfiles(dir, out, { plant: { count: 4 } }).written;
  assert.equal(w.returnErrors, 2);
  assert.equal(w.planted.length, 4);
  assert.equal(path.basename(w.combined!), "x_return_combined_answer_key.json");
  const k = JSON.parse(fs.readFileSync(w.combined!, "utf8"));
  assert.deepEqual(k.issues.map((i: any) => i.side), ["return", "return", "documents", "documents", "documents", "documents"]);
  assert.equal(k.return.answerKey, "../x_return.json");
  assert.equal(k.return.packet, "../x_return.pdf");
  assert.equal(k.issues[0].document, "Form 1040");
  assert.equal(k.issues[0].line, "line 1a");
  assert.equal(k.issues[0].expected, "$98,765.00");
  assert.match(k.issues[0].expectedAction, /Form 1040 line 1a should be \$98,765\.00/);
  assert.equal(k.skillCheck, undefined);
  const md = fs.readFileSync(w.combined!.replace(/\.json$/, ".md"), "utf8");
  assert.match(md, /## In the return packet \(2\)/);
  assert.match(md, /## In the client documents \(4\)/);
  assert.match(md, /hasn't built the client documents yet/);

  // Stand in for the skill's build: every target ties, and its checks flag the planted documents.
  const p = JSON.parse(fs.readFileSync(w.file, "utf8"));
  const est = p.estimated_payments.federal.find((e: any) => e.applied_year !== 2025);
  const nec = p.f1099_nec[0];
  const skillKey = skillAnswerKeyPath(out, w.scenarioId);
  fs.mkdirSync(path.dirname(skillKey), { recursive: true });
  fs.writeFileSync(skillKey, JSON.stringify({
    lines: Object.fromEntries(Object.entries(p.return_targets as Record<string, number>).map(([kk, v]) => [kk, { amount: v }])),
    planted_issues: p.planted_issues,
    findings: [
      { severity: "warning", check: "Payment applied to other year", doc: `EST ${est.date}`, message: "…", planted: true },
      { severity: "warning", check: "1099-NEC vs books", doc: `${nec.id} vs ${nec.schedule_c}`, message: "…", planted: true },
    ],
  }));
  const checked = refreshCombined(w.combined!, skillKey, JSON.parse(fs.readFileSync(keyFile, "utf8")))!;
  assert.equal(checked.skillCheck!.ties, checked.skillCheck!.lines);
  const flagged = checked.issues.filter((i) => ["wrong-year-estimate", "nec-vs-books"].includes(i.type)).map((i) => i.id).sort();
  assert.deepEqual([...checked.skillCheck!.plantedRegistered].sort(), flagged);
  assert.equal(checked.documents.skillAnswerKey, `${w.scenarioId}/preparer/${w.scenarioId}_answer_key.json`);
  assert.match(fs.readFileSync(w.combined!.replace(/\.json$/, ".md"), "utf8"), /flag 2 of 4 document issues as planted/);
});

test("no combined key when nothing is planted on either side", () => {
  const dir = tmp();
  const t = loadProfile("jordan_single")(100, 2025);
  fs.writeFileSync(path.join(dir, "y_return.json"), JSON.stringify({ schemaVersion: 1, packet: { file: "y_return.pdf" }, households: [{ taxpayer: t, return: computeReturn(t) }] }));
  const [w] = writeWorkpaperProfiles(dir).written;
  assert.equal(w.combined, undefined);
  assert.equal(w.planted.length, 0);
});
