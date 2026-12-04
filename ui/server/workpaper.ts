/**
 * ui/server/workpaper.ts — the app's "With workpaper" option. After a run's returns are made, it writes
 * a Tax Workpaper Builder profile per return (src/workpaper/files.ts) and, if the skill is set up on this
 * machine, runs the skill's build (its own Python) and lines its answer key up against our return.
 *
 * The skill lives outside the repo. Where it is comes from, in order: WORKPAPER_SKILL_DIR, the folder
 * saved from the Generate screen (output/ui/.workpaper-skill.json), or ~/Downloads/Tax workpaper builder.
 * Kept free of HTTP so tests can call it directly.
 */
import { spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { BuildSummary, compareBuild, refreshCombined, skillAnswerKeyPath, WrittenProfile } from "../../src/workpaper/files";
import { WorkpaperPacket, WorkpaperSection } from "../../src/workpaper/return";

export const SKILL_SETTING = ".workpaper-skill.json";
const MODULES = ["reportlab", "openpyxl", "pypdf"];
const WINDOWS = process.platform === "win32";
const PYTHONS: string[][] = WINDOWS ? [["py", "-3"], ["python"], ["python3"]] : [["python3"], ["python"]];
const PIP = WINDOWS ? `py -3 -m pip install ${MODULES.join(" ")}` : `python3 -m pip install ${MODULES.join(" ")}`;

/**
 * The skill's scripts/ folder (the one with build.py), given that folder, the skill's folder
 * (build-workpaper-packet) or the plugin folder above it. ~ means the home folder.
 */
export function scriptsDir(p: string | undefined): string | null {
  if (!p?.trim()) return null;
  const full = path.resolve(p.trim().replace(/^~(?=$|[\\/])/, os.homedir()));
  for (const dir of [full, path.join(full, "scripts"), path.join(full, "skills", "build-workpaper-packet", "scripts")]) {
    if (fs.existsSync(path.join(dir, "build.py"))) return dir;
  }
  return null;
}

export function savedSkillPath(uiOut: string): string | undefined {
  try { return JSON.parse(fs.readFileSync(path.join(uiOut, SKILL_SETTING), "utf8")).path || undefined; } catch { return undefined; }
}

/** Saves the folder typed on the Generate screen. Returns an error, or null. An empty path clears it. */
export function saveSkillPath(uiOut: string, p: string): string | null {
  const file = path.join(uiOut, SKILL_SETTING);
  if (!p.trim()) { fs.rmSync(file, { force: true }); return null; }
  if (!scriptsDir(p)) return `No build.py under ${p}. Pick the folder that holds skills/build-workpaper-packet (or that skill folder itself).`;
  fs.mkdirSync(uiOut, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ path: p.trim() }, null, 2) + "\n");
  return null;
}

export interface SkillStatus {
  ready: boolean;         // the skill and a Python that can run it were both found
  scripts?: string;       // the skill's scripts/ folder
  python?: string[];      // command (and first args) to run its build.py
  detail: string;
  fix?: string;
}

/** Is the skill on this machine, and a Python with its packages? Checked when the app loads and before each run. */
export function skillStatus(uiOut: string, pythons = PYTHONS): SkillStatus {
  const tried = [process.env.WORKPAPER_SKILL_DIR, savedSkillPath(uiOut), path.join(os.homedir(), "Downloads", "Tax workpaper builder")];
  const scripts = tried.map(scriptsDir).find(Boolean) ?? undefined;
  if (!scripts) {
    return {
      ready: false, detail: "The Tax Workpaper Builder skill wasn't found, so a run writes the workpaper profiles only",
      fix: "Enter the skill's folder below to also build the client documents and tie-out workbook.",
    };
  }
  let missing = "";
  for (const cmd of pythons) {
    const r = spawnSync(cmd[0], [...cmd.slice(1), "-c", `import ${MODULES.join(", ")}`], { encoding: "utf8", timeout: 20_000, windowsHide: true });
    if (r.error) continue;                          // not installed under this name
    if (r.status === 0) return { ready: true, scripts, python: cmd, detail: `Skill found at ${scripts}` };
    missing ||= r.stderr.match(/No module named '([^']+)'/)?.[1] ?? "";
  }
  return {
    ready: false, scripts,
    detail: missing ? `The skill was found, but Python is missing its ${missing} package, so a run writes the workpaper profiles only`
      : "The skill was found, but not Python 3, so a run writes the workpaper profiles only",
    fix: missing ? `Run ${PIP} in a terminal, then reload this page.` : `Install Python 3 from python.org, run ${PIP}, then reload this page.`,
  };
}

/** The command that builds one profile into `out`, run from the skill's scripts/ folder (its build.py imports from there). */
export function buildCommand(status: SkillStatus, profileFile: string, out: string): { cmd: string; args: string[]; cwd: string } {
  if (!status.ready || !status.python || !status.scripts) throw new Error("The workpaper skill isn't set up.");
  return { cmd: status.python[0], args: [...status.python.slice(1), "build.py", profileFile, "--out", out], cwd: status.scripts };
}

/** What the run card shows for one return's workpaper; paths are absolute here, made relative by the server. */
export interface WorkpaperResult {
  taxYear: number;
  scenarioId: string;
  profile: string;
  built: boolean;
  error?: string;
  ties?: number;
  lines?: number;
  differs?: string[];
  findings?: string[];
  notCarried: string[];
  planted?: number;        // issues planted in the client documents
  returnErrors?: number;   // labelled errors in the return
  combined?: string;       // the combined answer key (.md), when either side has any
  plantedRegistered?: number; // document issues the skill's checks flag as planted
  folder?: string;         // <out>/<scenario_id>/
  packet?: string;         // client_documents/00_Client_Packet_Combined.pdf
  workbook?: string;       // preparer/<id>_Tie-out_Workpaper.xlsx
  answerKey?: string;      // preparer/<id>_Answer_Key.md
}

/** A return's workpaper before (or without) the skill's build: its profile, and what was planted on each side. */
export function profileResult(w: WrittenProfile): WorkpaperResult {
  return {
    taxYear: w.taxYear, scenarioId: w.scenarioId, profile: w.file, built: false, notCarried: w.notCarried,
    ...(w.combined ? { planted: w.planted.length, returnErrors: w.returnErrors, combined: w.combined.replace(/\.json$/, ".md") } : {}),
  };
}

/** After a build: find its files and compare its answer key with our return. */
export function summarizeBuild(w: WrittenProfile, out: string): WorkpaperResult {
  const base = profileResult(w);
  const keyFile = skillAnswerKeyPath(out, w.scenarioId);
  if (!fs.existsSync(keyFile)) return { ...base, error: "The skill's build didn't write an answer key; see the log." };
  let s: BuildSummary, registered: number | undefined;
  try {
    const ours = JSON.parse(fs.readFileSync(w.key, "utf8"));
    s = compareBuild(ours, JSON.parse(fs.readFileSync(keyFile, "utf8")), w.household, path.basename(w.key));
    if (w.combined) registered = refreshCombined(w.combined, keyFile, ours, w.household)?.skillCheck?.plantedRegistered.length;
  } catch (e) {
    return { ...base, error: `Couldn't read the skill's answer key: ${(e as Error).message}` };
  }
  const folder = path.join(out, w.scenarioId);
  const existing = (p: string) => (fs.existsSync(p) ? p : undefined);
  return {
    ...base, built: true, ties: s.ties, lines: s.rows.length, differs: s.differs, findings: s.findings,
    ...(registered !== undefined ? { plantedRegistered: registered } : {}),
    folder, packet: existing(path.join(folder, "client_documents", "00_Client_Packet_Combined.pdf")),
    workbook: existing(path.join(folder, "preparer", `${w.scenarioId}_Tie-out_Workpaper.xlsx`)),
    answerKey: existing(path.join(folder, "preparer", `${w.scenarioId}_Answer_Key.md`)),
  };
}

/** What the run card shows for a return made from a workpaper; paths are absolute here. */
export interface FromWorkpaperResult {
  scenarioId: string;
  taxYear: number;
  comparedWith: "skill" | "profile" | null;   // the skill's answer key, or the profile's return_targets before a build
  ties: number;
  lines: number;
  differs: { key: string; ours: number; skill: number | null; why?: string }[];
  expectedDifferences: string[];
  notCarried: string[];
  plantedIssues: number;
  scenario: string;        // the skill's scenario folder
  packet?: string;         // its client_documents/00_Client_Packet_Combined.pdf
  answerKey?: string;      // its preparer/<id>_Answer_Key.md
}

export function summarizeReturn(s: WorkpaperSection, w: WorkpaperPacket): FromWorkpaperResult {
  const existing = (p: string) => (fs.existsSync(p) ? p : undefined);
  return {
    scenarioId: w.scenarioId, taxYear: w.taxYear,
    comparedWith: w.skillKey ? "skill" : s.lines.length ? "profile" : null,
    ties: s.lines.filter((r) => r.ties).length, lines: s.lines.length,
    differs: s.lines.filter((r) => !r.ties).map(({ key, ours, skill, why }) => ({ key, ours, skill, ...(why ? { why } : {}) })),
    expectedDifferences: s.expectedDifferences, notCarried: s.notCarried, plantedIssues: s.plantedIssues.length,
    scenario: w.scenario,
    packet: existing(path.join(w.scenario, "client_documents", "00_Client_Packet_Combined.pdf")),
    answerKey: existing(path.join(w.scenario, "preparer", `${w.scenarioId}_Answer_Key.md`)),
  };
}
