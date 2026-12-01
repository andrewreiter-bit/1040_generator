import path from "path";

/**
 * Working directories, resolved at call time so callers (e.g. the validator)
 * can point a run at a year snapshot via env vars without swapping folders:
 *
 *   FORMS_DIR=forms_2024 TEMPLATES_DIR=templates_2024 OUTPUT_DIR=/tmp/out
 */
function dirFromEnv(envVar: string, fallback: string): string {
  const v = process.env[envVar];
  return path.resolve(process.cwd(), v && v.trim() ? v : fallback);
}

export const formsDir     = (): string => dirFromEnv("FORMS_DIR", "forms");
export const templatesDir = (): string => dirFromEnv("TEMPLATES_DIR", "templates");
export const outputDir    = (): string => dirFromEnv("OUTPUT_DIR", "output");

/**
 * Point forms/templates at the year's snapshot (forms_<year>, templates_<year>) when it exists and
 * FORMS_DIR / TEMPLATES_DIR aren't already set, so a year can be filled without swapping folders.
 * Returns the folders in use.
 */
export function useYearFolders(year: number): { forms: string; templates: string } {
  const fs = require("fs") as typeof import("fs");
  const set = (envVar: string, dir: string) => {
    if (process.env[envVar]?.trim()) return;
    if (fs.existsSync(path.resolve(process.cwd(), dir))) process.env[envVar] = dir;
  };
  set("FORMS_DIR", `forms_${year}`);
  set("TEMPLATES_DIR", `templates_${year}`);
  return { forms: path.relative(process.cwd(), formsDir()), templates: path.relative(process.cwd(), templatesDir()) };
}
