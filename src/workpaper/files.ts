/**
 * src/workpaper/files.ts — workpaper profiles on disk: write one per household for a folder of answer
 * keys, and line a skill build's answer key up against our return. Shared by
 * `npm run workpaper:profile` and the app's "With workpaper" option.
 */
import fs from "fs";
import path from "path";
import { compareWithSkill, LineComparison, toWorkpaperProfile } from "./profile";

export interface WrittenProfile {
  key: string;            // our answer key
  household: number;      // index into its households
  file: string;           // the workpaper profile written
  scenarioId: string;     // the skill names its output folder after this
  taxYear: number;
  agi: number;
  notCarried: string[];
}

export interface BuildSummary {
  rows: LineComparison[];
  ties: number;
  differs: string[];      // keys of lines that don't tie
  findings: string[];     // the skill's own warnings and errors, planted ones left out
  notCarried: string[];
}

/** Answer keys in a folder (or the one file given), skipping manifests, run settings and workpaper profiles. */
export function answerKeyFiles(target: string): string[] {
  if (fs.statSync(target).isFile()) return [target];
  return fs.readdirSync(target)
    .filter((f) => f.endsWith(".json") && !f.startsWith("manifest") && f !== "settings.json" && !f.endsWith("_workpaper_profile.json"))
    .sort()
    .map((f) => path.join(target, f));
}

/**
 * Writes `<key>[_h<n>]_workpaper_profile.json` for each household of each tax-consistent answer key, into
 * `out` (default: a workpaper/ folder beside the keys). `skipped` lists page-tier keys, which aren't
 * tax-consistent.
 */
export function writeWorkpaperProfiles(target: string, out?: string): { written: WrittenProfile[]; skipped: string[] } {
  const written: WrittenProfile[] = [], skipped: string[] = [];
  for (const file of answerKeyFiles(target)) {
    let key: any;
    try { key = JSON.parse(fs.readFileSync(file, "utf8")); } catch { continue; }
    if (!key?.schemaVersion || !Array.isArray(key.households)) continue;
    if (key.flags?.taxConsistent === false) { skipped.push(file); continue; }
    const dir = out ?? path.join(path.dirname(file), "workpaper");
    fs.mkdirSync(dir, { recursive: true });
    key.households.forEach((h: any, i: number) => {
      if (!h.taxpayer || !h.return) return;
      const { profile, notCarried } = toWorkpaperProfile(h.taxpayer, h.return, { sourceFile: path.basename(file) });
      const name = `${path.basename(file, ".json")}${key.households.length > 1 ? `_h${i + 1}` : ""}_workpaper_profile.json`;
      fs.writeFileSync(path.join(dir, name), JSON.stringify(profile, null, 1) + "\n");
      written.push({
        key: file, household: i, file: path.join(dir, name), scenarioId: profile.meta.scenario_id,
        taxYear: profile.meta.tax_year, agi: h.return.agi, notCarried,
      });
    });
  }
  return { written, skipped };
}

/** Where the skill's build puts its answer key: <out>/<scenario_id>/preparer/<scenario_id>_answer_key.json. */
export const skillAnswerKeyPath = (out: string, scenarioId: string) =>
  path.join(out, scenarioId, "preparer", `${scenarioId}_answer_key.json`);

/** Our return's lines (as the profile's return_targets) against what the skill's build computed. */
export function compareBuild(ourKey: any, skillKey: any, household = 0, sourceFile?: string): BuildSummary {
  const h = ourKey.households[household];
  const { profile, notCarried } = toWorkpaperProfile(h.taxpayer, h.return, { sourceFile });
  const rows = compareWithSkill(profile.return_targets, skillKey);
  const findings = (skillKey?.findings ?? [])
    .filter((f: any) => f.severity !== "info" && !f.planted)
    .map((f: any) => `${f.severity} ${f.check}${f.doc ? ` ${f.doc}` : ""}: ${f.message}`);
  return { rows, ties: rows.filter((r) => r.ties).length, differs: rows.filter((r) => !r.ties).map((r) => r.key), findings, notCarried };
}
