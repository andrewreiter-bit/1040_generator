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
import { savedSkillPath, saveSkillPath, scriptsDir, skillStatus, summarizeBuild, summarizeReturn, buildCommand } from "../../ui/server/workpaper";
import { GenerateSettings, planSteps, validate, wantsWorkpaper } from "../../ui/server/plan";
import { toWorkpaperProfile } from "../../src/workpaper/profile";
import { addWorkpaperSection, locatePacket } from "../../src/workpaper/return";

const ROOT = path.resolve(__dirname, "..", "..");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wp-test-"));

/** A project root with the profiles and (empty) forms_2025/ and templates_2025/, which aren't in git, so
 *  validate() passes the forms check on CI as it does locally. */
function rootWithForms() {
  const root = tmp();
  fs.symlinkSync(path.join(ROOT, "profiles"), path.join(root, "profiles"), "dir");
  for (const d of ["forms_2025", "templates_2025"]) fs.mkdirSync(path.join(root, d));
  return root;
}
const FORMS = rootWithForms();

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
  assert.match(validate({ ...base, kind: "tiers", tiers: ["10pg"] }, FORMS) ?? "", /returns only/);
  assert.equal(validate({ ...base, plant: 3 }, FORMS), null);
  assert.match(validate({ ...base, plant: 3, workpaper: false }, FORMS) ?? "", /tick With workpaper/);
  assert.match(validate({ ...base, plant: 7 }, FORMS) ?? "", /0 to 4/);
});

/** A scenario folder as the skill lays it out, with only the profile (and, if asked, an answer key). */
function skillPacket(built: boolean) {
  const t = loadProfile("rivera_mfj")(103, 2025);
  const r = computeReturn(t);
  const { profile } = toWorkpaperProfile(t, r);
  const id = profile.meta.scenario_id;
  const scenario = path.join(tmp(), id), preparer = path.join(scenario, "preparer");
  fs.mkdirSync(preparer, { recursive: true });
  fs.writeFileSync(path.join(preparer, `${id}_profile.json`), JSON.stringify(profile));
  if (built) {
    // Stand in for the skill: every target as its line, one off by $5.
    const lines = Object.fromEntries(Object.entries(profile.return_targets as Record<string, number>).map(([k, v]) => [k, { amount: k === "1040.1a" ? v + 5 : v }]));
    fs.writeFileSync(path.join(preparer, `${id}_answer_key.json`), JSON.stringify({ lines }));
  }
  return { scenario, id, t, r };
}

test("plan: From a workpaper needs a packet, forms for its year, and no labelled errors", () => {
  const base: GenerateSettings = {
    kind: "workpaper", profile: "", seed: 0, years: [], tiers: [], packet: "",
    worksheets: true, itemize: false, errors: 0, scan: "fax", copyBOnly: true,
  };
  assert.match(validate(base, FORMS) ?? "", /Pick a workpaper packet/);
  assert.match(validate({ ...base, packet: path.join(tmp(), "nope") }, FORMS) ?? "", /doesn't exist/);
  const { scenario, id } = skillPacket(false);
  const ok = { ...base, packet: scenario };
  assert.equal(validate(ok, FORMS), null);
  assert.match(validate({ ...ok, errors: 2 }, FORMS) ?? "", /Labelled errors/);
  assert.match(validate({ ...ok, workpaper: true }, FORMS) ?? "", /other way/);

  const [step] = planSteps(ok);
  assert.equal(step.label, `2025 return from ${id}`);
  const profile = path.join(scenario, "preparer", `${id}_profile.json`);
  assert.deepEqual(step.args.slice(0, 7), ["fill:common", "--", "--profile", `workpaper:${profile}`, "-y", "2025", "--seed"]);
  for (const a of ["--merge", "--clean", "--worksheets"]) assert.ok(step.args.includes(a), a);
  assert.equal(step.args[step.args.indexOf("--merge-name") + 1], `${id}_return.pdf`);
  assert.equal(step.args[step.args.indexOf("--scan") + 1], "fax");
  assert.equal(step.args[step.args.indexOf("--copies") + 1], "B");
});

test("after the fill: the run card's summary of how the return ties to the skill", () => {
  for (const built of [true, false]) {
    const { scenario, id, t, r } = skillPacket(built);
    // Our answer key as the fill writes it (the same household the profile came from).
    const key = path.join(tmp(), `${id}_return.json`);
    fs.writeFileSync(key, JSON.stringify({ schemaVersion: 1, packet: { file: `${id}_return.pdf` }, households: [{ taxpayer: t, return: r }] }));
    const w = locatePacket(scenario);
    const s = summarizeReturn(addWorkpaperSection(key, w), w);
    assert.equal(s.scenarioId, id);
    assert.equal(s.comparedWith, built ? "skill" : "profile");
    assert.equal(s.ties, s.lines - (built ? 1 : 0));
    assert.deepEqual(s.differs.map((d) => d.key), built ? ["1040.1a"] : []);
    assert.equal(s.packet, undefined);                 // no client documents in the stand-in
    assert.equal(JSON.parse(fs.readFileSync(key, "utf8")).workpaper.scenarioId, id);
  }
});
