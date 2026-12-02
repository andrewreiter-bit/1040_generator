/**
 * ui/server/plan.ts — the pure parts of the UI server: what a Generate request turns into (the
 * commands to run) and whether the machine is ready (prerequisite checks). Kept free of HTTP so
 * tests can call them directly.
 */
import fs from "fs";
import path from "path";

export const TIERS = ["10pg", "10pg:hsa", "50pg", "100pg", "500pg", "1000pg", "2000pg"] as const;
export type Tier = (typeof TIERS)[number];
export const SCANS = ["light", "office", "fax"] as const;

/** What the Generate screen sends. */
export interface GenerateSettings {
  kind: "returns" | "tiers";
  profile: string;
  seed: number;
  years: number[];          // returns: one packet per year (seed + 1, + 2, … as generate_returns.sh does)
  tiers: Tier[];            // tiers: one packet per tier, all for the same household
  worksheets: boolean;      // returns only
  itemize: boolean;         // returns only (FORCE_ITEMIZE=1)
  errors: number;           // returns only; 0 = none
  scan: "" | (typeof SCANS)[number];
  copyBOnly: boolean;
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

/** Returns an error message, or null when the settings can run. */
export function validate(s: GenerateSettings, root: string): string | null {
  if (s.kind !== "returns" && s.kind !== "tiers") return "Pick returns or page tiers.";
  if (!NAME.test(s.profile ?? "") || !listProfiles(root).includes(s.profile)) return `No profile named "${s.profile}".`;
  if (!Number.isInteger(s.seed) || s.seed < 0 || s.seed > 1e9) return "The seed must be a whole number from 0 to 1,000,000,000.";
  if (s.scan && !(SCANS as readonly string[]).includes(s.scan)) return `Unknown scan style "${s.scan}".`;
  if (s.kind === "returns") {
    if (!s.years?.length) return "Pick at least one tax year.";
    const have = availableYears(root);
    const missing = s.years.filter((y) => !have.includes(y));
    if (missing.length) return `No forms for ${missing.join(", ")} (forms_${missing[0]}/ and templates_${missing[0]}/ are needed).`;
    if (!Number.isInteger(s.errors) || s.errors < 0 || s.errors > 10) return "Errors per return must be 0 to 10.";
  } else {
    if (!s.tiers?.length) return "Pick at least one page tier.";
    const bad = s.tiers.filter((t) => !(TIERS as readonly string[]).includes(t));
    if (bad.length) return `Unknown tier ${bad.join(", ")}.`;
  }
  return null;
}

/** The commands for a request, in order. Each writes one merged packet and its answer key. */
export function planSteps(s: GenerateSettings): Step[] {
  const shared = ["--profile", s.profile, "--merge", "--clean"];
  if (s.scan) shared.push("--scan", s.scan);
  if (s.copyBOnly) shared.push("--copies", "B");
  if (s.kind === "tiers") {
    // Same household in every tier: one seed, the 2025 forms (the tiers' own default year).
    return s.tiers.map((t) => ({
      label: `${t.replace(":", " ")} packet`,
      args: [`fill:${t}`, "--", ...shared, "--seed", String(s.seed), "--merge-name", `${s.profile}_return_${t.replace(":", "_")}.pdf`],
      env: {},
    }));
  }
  const suffix = [s.itemize && "itemized", s.copyBOnly && "copyB", s.errors && "errors", s.scan && `scan-${s.scan}`].filter(Boolean).join("_");
  return [...s.years].sort().map((year, i) => {
    const args = ["fill:common", "--", ...shared, "-y", String(year), "--seed", String(s.seed + i + 1),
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
