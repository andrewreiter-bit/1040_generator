/**
 * The app's "With workpaper" option (ui/server/workpaper.ts, src/workpaper/files.ts): finding the skill,
 * writing the profiles for a run's answer keys, and reading a build's answer key back. The skill itself
 * lives outside the repo, so a build's output is stood in for here.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { computeReturn } from "../../src/tax/compute";
import { loadProfile } from "../../src/faker/profiles";
import { skillAnswerKeyPath, writeWorkpaperProfiles } from "../../src/workpaper/files";
import { savedSkillPath, saveSkillPath, scriptsDir, skillStatus, summarizeBuild, buildCommand } from "../../ui/server/workpaper";
import { GenerateSettings, validate, wantsWorkpaper } from "../../ui/server/plan";

const ROOT = path.resolve(__dirname, "..", "..");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wp-test-"));

/** A skill folder laid out as the plugin ships it: <top>/skills/build-workpaper-packet/scripts/build.py. */
function fakeSkill() {
  const top = tmp();
  const scripts = path.join(top, "skills", "build-workpaper-packet", "scripts");
  fs.mkdirSync(scripts, { recursive: true });
  fs.writeFileSync(path.join(scripts, "build.py"), "");
  return { top, scripts };
}

/** A run folder with one answer key, as `npm run stamp` leaves it. */
function runFolder(profile = "rivera_mfj", seed = 103) {
  const dir = tmp();
  const t = loadProfile(profile)(seed, 2025);
  const key = { schemaVersion: 1, packet: { file: "x_return.pdf", profile, taxYear: 2025 }, households: [{ taxpayer: t, return: computeReturn(t) }] };
  fs.writeFileSync(path.join(dir, "x_return.json"), JSON.stringify(key));
  fs.writeFileSync(path.join(dir, "settings.json"), "{}");
  fs.writeFileSync(path.join(dir, "manifest.jsonl"), "");
  return dir;
}

test("the skill is found from its scripts folder, the skill folder or the plugin folder above", () => {
  const { top, scripts } = fakeSkill();
  assert.equal(scriptsDir(top), scripts);
  assert.equal(scriptsDir(path.join(top, "skills", "build-workpaper-packet")), scripts);
  assert.equal(scriptsDir(scripts), scripts);
  assert.equal(scriptsDir(tmp()), null);
  assert.equal(scriptsDir(""), null);
});

test("the folder typed in the app is checked, saved and cleared", () => {
  const uiOut = tmp(), { top } = fakeSkill();
  assert.match(saveSkillPath(uiOut, tmp()) ?? "", /No build\.py/);
  assert.equal(savedSkillPath(uiOut), undefined);
  assert.equal(saveSkillPath(uiOut, top), null);
  assert.equal(savedSkillPath(uiOut), top);
  assert.equal(saveSkillPath(uiOut, ""), null);
  assert.equal(savedSkillPath(uiOut), undefined);
});

test("skill status: not found, found without Python, and the build command when ready", () => {
  const home = process.env.HOME, env = process.env.WORKPAPER_SKILL_DIR;
  try {
    process.env.HOME = tmp();                    // no ~/Downloads/Tax workpaper builder
    delete process.env.WORKPAPER_SKILL_DIR;
    const none = skillStatus(tmp());
    assert.equal(none.ready, false);
    assert.match(none.detail, /wasn't found/);

    const { top, scripts } = fakeSkill();
    process.env.WORKPAPER_SKILL_DIR = top;
    const noPython = skillStatus(tmp(), [["no-such-python-for-this-test"]]);
    assert.equal(noPython.ready, false);
    assert.equal(noPython.scripts, scripts);
    assert.match(noPython.detail, /not Python 3/);
    assert.throws(() => buildCommand(noPython, "p.json", "out"));

    const c = buildCommand({ ready: true, scripts, python: ["py", "-3"], detail: "" }, "/a/p.json", "/a/out");
    assert.deepEqual(c, { cmd: "py", args: ["-3", "build.py", "/a/p.json", "--out", "/a/out"], cwd: scripts });
  } finally {
    process.env.HOME = home;
    if (env === undefined) delete process.env.WORKPAPER_SKILL_DIR; else process.env.WORKPAPER_SKILL_DIR = env;
  }
});

test("a run's answer keys become workpaper profiles; manifests and settings are skipped", () => {
  const dir = runFolder();
  const out = path.join(dir, "workpaper");
  const { written, skipped } = writeWorkpaperProfiles(dir, out);
  assert.equal(skipped.length, 0);
  assert.equal(written.length, 1);
  const [w] = written;
  assert.equal(path.basename(w.file), "x_return_workpaper_profile.json");
  assert.equal(w.scenarioId, "RIVERA-2025-103");
  assert.equal(w.taxYear, 2025);
  assert.equal(JSON.parse(fs.readFileSync(w.file, "utf8")).meta.scenario_id, w.scenarioId);
});

test("after a build: its answer key is lined up against our return, and a missing one is reported", () => {
  const dir = runFolder("jordan_single");
  const out = path.join(dir, "workpaper");
  const [w] = writeWorkpaperProfiles(dir, out).written;
  assert.match(summarizeBuild(w, out).error ?? "", /didn't write an answer key/);

  // Stand in for the skill: every line as our target, one off by $5, plus a finding and a planted one.
  const targets = JSON.parse(fs.readFileSync(w.file, "utf8")).return_targets as Record<string, number>;
  const lines = Object.fromEntries(Object.entries(targets).map(([k, v]) => [k, { amount: k === "1040.2b" ? v + 5 : v }]));
  const key = skillAnswerKeyPath(out, w.scenarioId);
  fs.mkdirSync(path.dirname(key), { recursive: true });
  fs.writeFileSync(key, JSON.stringify({ lines, findings: [
    { severity: "warning", check: "Check", doc: "W-2", message: "something" },
    { severity: "error", check: "Planted", doc: "", message: "on purpose", planted: true },
    { severity: "info", check: "Return target", doc: "", message: "ties" },
  ] }));
  const book = path.join(out, w.scenarioId, "preparer", `${w.scenarioId}_Tie-out_Workpaper.xlsx`);
  fs.writeFileSync(book, "");

  const r = summarizeBuild(w, out);
  assert.equal(r.built, true);
  assert.equal(r.lines, Object.keys(targets).length);
  assert.equal(r.ties, r.lines! - 1);
  assert.deepEqual(r.differs, ["1040.2b"]);
  assert.deepEqual(r.findings, ["warning Check W-2: something"]);
  assert.equal(r.workbook, book);
  assert.equal(r.packet, undefined);           // the stand-in made no client documents
});

test("plan: With workpaper is for returns; page tiers turn it down", () => {
  const base: GenerateSettings = {
    kind: "returns", profile: "rivera_mfj", seed: 100, years: [2025], tiers: [],
    worksheets: false, itemize: false, errors: 0, scan: "", copyBOnly: false, workpaper: true,
  };
  assert.equal(wantsWorkpaper(base), true);
  assert.equal(wantsWorkpaper({ ...base, workpaper: false }), false);
  assert.equal(wantsWorkpaper({ ...base, kind: "tiers", tiers: ["10pg"] }), false);
  assert.match(validate({ ...base, kind: "tiers", tiers: ["10pg"] }, ROOT) ?? "", /returns only/);
});
