/**
 * ui/server/plan.ts — the pure parts of the UI server: what a Generate request turns into (the
 * commands to run) and whether the machine is ready (prerequisite checks). Kept free of HTTP so
 * tests can call them directly.
 */
import fs from "fs";
import path from "path";
import { fillArgs, locatePacket, WorkpaperPacket } from "../../src/workpaper/return";

export const TIERS = ["10pg", "10pg:hsa", "50pg", "100pg", "500pg", "1000pg", "2000pg"] as const;
export type Tier = (typeof TIERS)[number];
export const SCANS = ["light", "office", "fax"] as const;

/** What the Generate screen sends. */
export interface GenerateSettings {
  kind: "returns" | "tiers" | "workpaper";
  profile: string;          // returns and tiers
  packet?: string;          // workpaper: a skill-built scenario folder or a profile .json (src/workpaper/return.ts)
  seed: number;
  years: number[];          // returns: one packet per year (seed + year − 2022, as generate_returns.sh does)
  tiers: Tier[];            // tiers: one packet per tier, all for the same household
  worksheets: boolean;      // returns only
  itemize: boolean;         // returns only (FORCE_ITEMIZE=1)
  errors: number;           // returns only; 0 = none
  scan: "" | (typeof SCANS)[number];
  copyBOnly: boolean;
  workpaper?: boolean;      // returns only: Tax Workpaper Builder profile (and build, if the skill is set up)
  plant?: number;           // with workpaper: issues planted in the client documents (src/workpaper/plant.ts)
}

export interface Step {
  label: string;
  args: string[];                    // passed to `npm run`
  env: Record<string, string>;
}

const NAME = /^[A-Za-z0-9_-]+$/;

/** The profiles in profiles/: factory_<name>.ts files and <name>.json specs. */
export function listProfiles(root: string): string[] {
  const dir = path.join(root, "profiles");
  if (!fs.existsSync(dir)) return [];
  const names = new Set<string>();
  for (const f of fs.readdirSync(dir)) {
    const m = f.match(/^factory_([A-Za-z0-9_-]+)\.ts$/) ?? f.match(/^([A-Za-z0-9_-]+)\.json$/);
    if (m) names.add(m[1]);
  }
  return [...names].sort();
}

/** Years with both forms_<year>/ and templates_<year>/ present. */
export function availableYears(root: string): number[] {
  return fs.readdirSync(root)
    .map((f) => f.match(/^forms_(\d{4})$/)?.[1])
    .filter((y): y is string => !!y && fs.existsSync(path.join(root, `templates_${y}`)))
    .map(Number)
    .sort();
}

/** The packet a "From a workpaper" request names, or the reason it can't be used. */
export function packetFor(s: GenerateSettings): WorkpaperPacket | string {
  if (!s.packet?.trim()) return "Pick a workpaper packet, or enter the folder of one.";
  try { return locatePacket(s.packet); } catch (e) { return (e as Error).message; }
}

/** Returns an error message, or null when the settings can run. */
export function validate(s: GenerateSettings, root: string): string | null {
  if (s.kind !== "returns" && s.kind !== "tiers" && s.kind !== "workpaper") return "Pick returns, page tiers or a workpaper.";
  if (s.scan && !(SCANS as readonly string[]).includes(s.scan)) return `Unknown scan style "${s.scan}".`;
  if (s.kind === "workpaper") {
    const w = packetFor(s);
    if (typeof w === "string") return w;
    if (!availableYears(root).includes(w.taxYear)) return `The packet is for ${w.taxYear}, and there are no forms for it (forms_${w.taxYear}/ and templates_${w.taxYear}/ are needed).`;
    if (s.errors) return "Labelled errors aren't offered for a return from a workpaper: they'd change the lines that tie to the skill.";
    if (s.workpaper) return "With workpaper makes a workpaper from a return; this goes the other way.";
    return null;
  }
  if (!NAME.test(s.profile ?? "") || !listProfiles(root).includes(s.profile)) return `No profile named "${s.profile}".`;
  if (!Number.isInteger(s.seed) || s.seed < 0 || s.seed > 1e9) return "The seed must be a whole number from 0 to 1,000,000,000.";
  if (s.kind === "returns") {
    if (!s.years?.length) return "Pick at least one tax year.";
    const have = availableYears(root);
    const missing = s.years.filter((y) => !have.includes(y));
    if (missing.length) return `No forms for ${missing.join(", ")} (forms_${missing[0]}/ and templates_${missing[0]}/ are needed).`;
    if (!Number.isInteger(s.errors) || s.errors < 0 || s.errors > 10) return "Errors per return must be 0 to 10.";
    if (s.plant && (!Number.isInteger(s.plant) || s.plant < 0 || s.plant > 4)) return "Document issues must be 0 to 4.";
    if (s.plant && !s.workpaper) return "Document issues are planted in the workpaper's client documents; tick With workpaper.";
  } else {
    if (s.workpaper) return "With workpaper is for returns only; page tiers aren't tax-consistent.";
    if (!s.tiers?.length) return "Pick at least one page tier.";
    const bad = s.tiers.filter((t) => !(TIERS as readonly string[]).includes(t));
    if (bad.length) return `Unknown tier ${bad.join(", ")}.`;
  }
  return null;
}

/** Does this request want workpapers? Returns only: page tiers aren't tax-consistent. */
export const wantsWorkpaper = (s: GenerateSettings) => s.kind === "returns" && !!s.workpaper;

/** The commands for a request, in order. Each writes one merged packet and its answer key. */
export function planSteps(s: GenerateSettings): Step[] {
  const look: string[] = [];
  if (s.scan) look.push("--scan", s.scan);
  if (s.copyBOnly) look.push("--copies", "B");
  if (s.kind === "workpaper") {
    // The household and its ID numbers come from the packet, so the seed changes nothing that's shown.
    const w = packetFor(s);
    if (typeof w === "string") throw new Error(w);
    return [{ label: `${w.taxYear} return from ${w.scenarioId}`, args: fillArgs(w, 1, [...look, ...(s.worksheets ? ["--worksheets"] : [])]), env: {} }];
  }
  const shared = ["--profile", s.profile, "--merge", "--clean", ...look];
  if (s.kind === "tiers") {
    // Same household in every tier: one seed, the 2025 forms (the tiers' own default year).
    return s.tiers.map((t) => ({
      label: `${t.replace(":", " ")} packet`,
      args: [`fill:${t}`, "--", ...shared, "--seed", String(s.seed), "--merge-name", `${s.profile}_return_${t.replace(":", "_")}.pdf`],
      env: {},
    }));
  }
  const suffix = [s.itemize && "itemized", s.copyBOnly && "copyB", s.errors && "errors", s.scan && `scan-${s.scan}`].filter(Boolean).join("_");
  // Each year's seed is base + (year - 2022), as generate_returns.sh does, so 2025 is seed + 3 whichever
  // other years are ticked, and the app and the script make the same household.
  return [...s.years].sort().map((year) => {
    const args = ["fill:common", "--", ...shared, "-y", String(year), "--seed", String(s.seed + year - 2022),
      "--merge-name", `${s.profile}_${year}${suffix ? `_${suffix}` : ""}_return.pdf`];
    if (s.worksheets) args.push("--worksheets");
    if (s.errors) args.push("--errors", String(s.errors));
    return { label: `${year} return`, args, env: (s.itemize ? { FORCE_ITEMIZE: "1" } : {}) as Record<string, string> };
  });
}

export interface Check { name: string; ok: boolean; detail: string; fix?: string }

/** What the start screen shows: is everything in place to generate? */
export function checkPrereqs(root: string): Check[] {
  const major = Number(process.versions.node.split(".")[0]);
  const years = availableYears(root);
  const forward = years.filter((y) => y >= 2025);
  const profiles = listProfiles(root);
  return [
    { name: "Node.js", ok: major >= 20, detail: `version ${process.versions.node}`, fix: "Install Node.js 20 or later from nodejs.org." },
    { name: "Packages", ok: fs.existsSync(path.join(root, "node_modules", "pdf-lib")), detail: "node_modules", fix: "Run npm install in the project folder." },
    { name: "Tax forms", ok: forward.length > 0, detail: forward.length ? `forms for ${forward.join(", ")}` : "no forms_2025/ folder",
      fix: "Copy the forms_2025/ and templates_2025/ folders into the project folder (ask a developer for them)." },
    { name: "Profiles", ok: profiles.length > 0, detail: `${profiles.length} profile${profiles.length === 1 ? "" : "s"}`, fix: "The profiles/ folder is missing or empty." },
  ];
}

/** Paths sent to the screens use / on every system (Windows uses a backslash on disk). */
const toPosix = (p: string) => p.split(path.sep).join("/");

export interface PacketInfo {
  pdf: string; key: string;           // paths relative to the project root
  profile?: string; taxYear?: number; pageCount?: number;
  errors: number; worksheets: boolean; scan?: string | null; taxConsistent?: boolean;
}
export interface RunInfo { folder: string; modified: string; packets: PacketInfo[] }

/**
 * Every folder under output/ (three levels down) that holds answer keys, newest first, with a line
 * per packet for the Review screen's picker. Work folders of running jobs (.work_*) are skipped.
 */
export function listRuns(root: string, outputDir = path.join(root, "output")): RunInfo[] {
  const runs: RunInfo[] = [];
  const walk = (dir: string, depth: number) => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    const packets: PacketInfo[] = [];
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth < 3 && !e.name.startsWith(".")) walk(full, depth + 1); continue; }
      if (!e.name.endsWith(".json") || e.name.startsWith("manifest") || e.name === "settings.json") continue;
      let k: any;
      try { k = JSON.parse(fs.readFileSync(full, "utf8")); } catch { continue; }
      if (!k?.schemaVersion || !k.packet?.file) continue;
      const pdf = path.join(dir, k.packet.file);
      if (!fs.existsSync(pdf)) continue;
      packets.push({
        pdf: toPosix(path.relative(root, pdf)), key: toPosix(path.relative(root, full)),
        profile: k.packet.profile, taxYear: k.packet.taxYear, pageCount: k.packet.pageCount,
        errors: Array.isArray(k.errors) ? k.errors.length : 0,
        worksheets: !!k.returnSummary || (k.documents ?? []).some((d: any) => d.worksheets?.length),
        scan: k.flags?.scan ?? null, taxConsistent: k.flags?.taxConsistent,
      });
    }
    if (packets.length) {
      packets.sort((a, b) => a.pdf.localeCompare(b.pdf));
      runs.push({ folder: toPosix(path.relative(root, dir)) || ".", modified: fs.statSync(dir).mtime.toISOString(), packets });
    }
  };
  walk(outputDir, 0);
  return runs.sort((a, b) => b.modified.localeCompare(a.modified));
}

/** The profiles with their kind: built-in TypeScript profiles can't be edited from the app; JSON specs can. */
export function profileKinds(root: string): { name: string; kind: "builtin" | "spec" }[] {
  return listProfiles(root).map((name) => ({
    name, kind: fs.existsSync(path.join(root, "profiles", `factory_${name}.ts`)) ? "builtin" : "spec",
  }));
}

/**
 * Write profiles/<name>.json from the Profiles screen. Returns an error message, or null when saved.
 * `problems` is what validateSpec found (the server passes it in, so this stays free of the faker code).
 */
export function saveSpec(root: string, spec: any, problems: string[], overwrite: boolean): { status: number; error?: string } {
  if (problems.length) return { status: 400, error: problems.join("\n") };
  const name = String(spec?.name ?? "");
  if (fs.existsSync(path.join(root, "profiles", `factory_${name}.ts`))) return { status: 409, error: `"${name}" is a built-in profile; pick another name.` };
  const file = path.join(root, "profiles", `${name}.json`);
  if (fs.existsSync(file) && !overwrite) return { status: 409, error: `profiles/${name}.json already exists.` };
  fs.writeFileSync(file, JSON.stringify(spec, null, 2) + "\n");
  return { status: 200 };
}
