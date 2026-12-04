/**
 * src/workpaper/return.ts — the return a Tax Workpaper Builder client packet supports: find the packet's
 * profile, the fill command for it, and, once filled, our lines beside the skill's answer key (written
 * into our answer key as its `workpaper` section). Shared by `npm run workpaper:return` and the app's
 * "From a workpaper" option.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { FromWorkpaper, fromWorkpaperProfile, linesNamed } from "./from-profile";
import { compareWithSkill, LineComparison, toWorkpaperProfile } from "./profile";

export interface WorkpaperPacket {
  profile: string;        // the profile .json (absolute)
  scenario: string;       // the scenario folder (the profile's preparer/ folder's parent)
  skillKey?: string;      // the skill's answer key, once it has built the packet
  scenarioId: string;
  taxYear: number;
}

/** A line of our return beside the skill's; `why` says why a line that doesn't tie is expected to differ. */
export interface ReturnLine extends LineComparison { why?: "expected" | "not carried" }

export interface WorkpaperSection {
  profile: string;
  scenarioId: string;
  comparedWith: string | null;
  notCarried: string[];
  expectedDifferences: string[];
  plantedIssues: FromWorkpaper["plantedIssues"];
  lines: ReturnLine[];
}

/** ~ means the home folder. */
const expand = (p: string) => path.resolve(p.trim().replace(/^~(?=$|[\\/])/, os.homedir()));

/**
 * The profile, the skill's answer key if built, and the scenario folder, from a scenario folder the skill
 * built (<out>/<scenario_id>/, read from preparer/<scenario_id>_profile.json) or a profile .json.
 */
export function locatePacket(input: string): WorkpaperPacket {
  const full = expand(input);
  if (!fs.existsSync(full)) throw new Error(`${input} doesn't exist.`);
  let profile: string;
  if (fs.statSync(full).isDirectory()) {
    const preparer = fs.existsSync(path.join(full, "preparer")) ? path.join(full, "preparer") : full;
    const own = path.join(preparer, `${path.basename(full)}_profile.json`);
    const any = fs.readdirSync(preparer).filter((f) => f.endsWith("_profile.json")).sort();
    if (fs.existsSync(own)) profile = own;
    else if (any.length === 1) profile = path.join(preparer, any[0]);
    else throw new Error(any.length ? `More than one *_profile.json in ${preparer}; name the one to use.` : `No *_profile.json in ${preparer}.`);
  } else profile = full;
  let p: any;
  try { p = JSON.parse(fs.readFileSync(profile, "utf8")); } catch { throw new Error(`${profile} isn't a JSON file.`); }
  const taxYear = Number(p?.meta?.tax_year);
  if (!p?.household || !Number.isInteger(taxYear)) throw new Error(`${profile} isn't a Tax Workpaper Builder profile (no household or meta.tax_year).`);
  const dir = path.dirname(profile);
  const scenario = path.basename(dir) === "preparer" ? path.dirname(dir) : dir;
  const scenarioId = String(p.meta.scenario_id ?? path.basename(profile, ".json").replace(/_profile$/, ""));
  const key = path.join(scenario, "preparer", `${scenarioId}_answer_key.json`);
  return { profile, scenario, scenarioId, taxYear, ...(fs.existsSync(key) ? { skillKey: key } : {}) };
}

/** The merged PDF's name; its answer key is the same name with .json. */
export const returnPdfName = (w: WorkpaperPacket) => `${w.scenarioId}_return.pdf`;

/** `npm run` arguments that fill the packet's return (OUTPUT_DIR says where). `extra` goes to fill. */
export function fillArgs(w: WorkpaperPacket, seed = 1, extra: string[] = []): string[] {
  return ["fill:common", "--", "--profile", `workpaper:${w.profile}`, "-y", String(w.taxYear), "--seed", String(seed),
    "--merge", "--clean", "--merge-name", returnPdfName(w), ...extra];
}

/**
 * After the fill: our lines as the skill names them (with our Schedule C ids put back to the profile's)
 * beside the skill's answer key, or the profile's return_targets before a build. Writes the result into
 * our answer key as `workpaper` and returns it.
 */
export function addWorkpaperSection(keyFile: string, w: WorkpaperPacket): WorkpaperSection {
  const p = JSON.parse(fs.readFileSync(w.profile, "utf8"));
  const conv = fromWorkpaperProfile(p);
  const key = JSON.parse(fs.readFileSync(keyFile, "utf8"));
  const h = key.households[0];
  const ours = toWorkpaperProfile(h.taxpayer, h.return).profile;
  const targets: Record<string, number> = {};
  for (const [k, v] of Object.entries(ours.return_targets as Record<string, number>)) {
    const m = k.match(/^SchC\.(.+)\.31$/);
    const i = m ? ours.schedule_c.findIndex((s: any) => s.id === m[1]) : -1;
    targets[i >= 0 && conv.scheduleCIds[i] ? `SchC.${conv.scheduleCIds[i]}.31` : k] = v;
  }
  const against = w.skillKey ? JSON.parse(fs.readFileSync(w.skillKey, "utf8"))
    : { lines: Object.fromEntries(Object.entries(p.return_targets ?? {}).map(([k, v]) => [k, { amount: v }])) };
  // A line that differs is explained when a note names it: an expected difference, or something not carried.
  const expected = linesNamed(conv.expectedDifferences), missing = linesNamed(conv.notCarried);
  const lines: ReturnLine[] = compareWithSkill(targets, against)
    .filter((r) => w.skillKey || r.skill !== null)
    .map((r) => (r.ties ? r : { ...r, ...(expected.has(r.key) ? { why: "expected" as const } : missing.has(r.key) ? { why: "not carried" as const } : {}) }));
  const section: WorkpaperSection = {
    profile: w.profile, scenarioId: w.scenarioId,
    comparedWith: w.skillKey ?? (lines.length ? `${w.profile} (return_targets)` : null),
    notCarried: conv.notCarried, expectedDifferences: conv.expectedDifferences, plantedIssues: conv.plantedIssues, lines,
  };
  key.workpaper = section;
  fs.writeFileSync(keyFile, JSON.stringify(key, null, 2) + "\n");
  return section;
}

/** Lines that don't tie and that no note explains. */
export const unexplained = (s: WorkpaperSection) => s.lines.filter((r) => !r.ties && !r.why);

export interface PacketChoice { folder: string; scenarioId: string; taxYear: number; built: boolean }

/**
 * Skill-built packets under a folder (a few levels down): every <scenario>/preparer/<id>_profile.json,
 * newest first. `built` is whether the skill's answer key is there.
 */
export function listPackets(top: string, depth = 5): PacketChoice[] {
  const found: (PacketChoice & { mtime: number })[] = [];
  const walk = (dir: string, d: number) => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    if (entries.some((e) => e.isDirectory() && e.name === "preparer")) {
      try {
        const w = locatePacket(dir);
        found.push({ folder: dir, scenarioId: w.scenarioId, taxYear: w.taxYear, built: !!w.skillKey, mtime: fs.statSync(w.profile).mtimeMs });
      } catch { /* not a packet */ }
      return;
    }
    if (d >= depth) return;
    for (const e of entries) if (e.isDirectory() && !e.name.startsWith(".")) walk(path.join(dir, e.name), d + 1);
  };
  walk(top, 0);
  return found.sort((a, b) => b.mtime - a.mtime).map(({ mtime, ...c }) => c);
}
