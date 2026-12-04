/**
 * npm run workpaper:return -- <skill scenario folder | profile .json> [--out <folder>] [--seed <n>]
 *
 * The reverse of workpaper:profile: files the return a Tax Workpaper Builder client packet supports.
 * Give it a scenario folder the skill built (<out>/<scenario_id>/) or a profile .json. From a folder it
 * reads preparer/<scenario_id>_profile.json, whose ID numbers are the ones on the client documents.
 *
 * It fills the return with `npm run fill:common -- --profile workpaper:<profile>` for the profile's tax
 * year, into a return/ folder beside the skill's output (or --out), then adds a `workpaper` section to
 * our answer key: what wasn't carried, the lines expected to differ, the planted issues, and our lines
 * against the skill's answer key (or, with no build yet, the profile's return_targets). It exits with 1
 * only when a line differs that no expected-difference or not-carried note names.
 */
import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { fromWorkpaperProfile, linesNamed } from "../src/workpaper/from-profile";
import { compareWithSkill, LineComparison, toWorkpaperProfile } from "../src/workpaper/profile";

const money = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** The profile, the skill's answer key if built, and the scenario folder, from a folder or a file. */
export function locate(input: string): { profile: string; skillKey?: string; scenario: string } {
  const full = path.resolve(input);
  let profile: string;
  if (fs.statSync(full).isDirectory()) {
    const preparer = fs.existsSync(path.join(full, "preparer")) ? path.join(full, "preparer") : full;
    const own = path.join(preparer, `${path.basename(full)}_profile.json`);
    const any = fs.readdirSync(preparer).filter((f) => f.endsWith("_profile.json")).sort();
    if (fs.existsSync(own)) profile = own;
    else if (any.length === 1) profile = path.join(preparer, any[0]);
    else throw new Error(any.length ? `More than one *_profile.json in ${preparer}; name the one to use.` : `No *_profile.json in ${preparer}.`);
  } else profile = full;
  const dir = path.dirname(profile);
  const scenario = path.basename(dir) === "preparer" ? path.dirname(dir) : dir;
  const id = JSON.parse(fs.readFileSync(profile, "utf8"))?.meta?.scenario_id;
  const key = id ? path.join(scenario, "preparer", `${id}_answer_key.json`) : "";
  return { profile, scenario, skillKey: key && fs.existsSync(key) ? key : undefined };
}

function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
  const outArg = flag("--out"), seed = flag("--seed") ?? "1";
  if (!args[0]) { console.error("Usage: npm run workpaper:return -- <skill scenario folder | profile .json> [--out <folder>] [--seed <n>]"); process.exit(2); }

  const { profile, skillKey, scenario } = locate(args[0]);
  const p = JSON.parse(fs.readFileSync(profile, "utf8"));
  const id: string = p.meta?.scenario_id ?? path.basename(profile, ".json");
  const year = String(p.meta?.tax_year ?? "");
  if (!/^\d{4}$/.test(year)) throw new Error(`${profile} has no meta.tax_year.`);
  const out = path.resolve(outArg ?? path.join(scenario, "return"));
  const conv = fromWorkpaperProfile(p);                    // fails here, before the fill, if the profile can't be read

  const name = `${id}_return.pdf`;
  console.log(`Filing ${id} (${year}) from ${profile}\n  into ${out}`);
  const fill = spawnSync("npm", ["run", "-s", "fill:common", "--", "--profile", `workpaper:${profile}`, "-y", year,
    "--seed", seed, "--merge", "--clean", "--merge-name", name], {
    cwd: path.resolve(__dirname, ".."), env: { ...process.env, OUTPUT_DIR: out }, stdio: "inherit", shell: process.platform === "win32",
  });
  if (fill.status !== 0) { console.error("The fill failed; see above."); process.exit(fill.status ?? 1); }

  const keyFile = path.join(out, `${id}_return.json`);
  const key = JSON.parse(fs.readFileSync(keyFile, "utf8"));
  const h = key.households[0];

  // Our lines as the skill names them, with our Schedule C ids put back to the profile's.
  const ours = toWorkpaperProfile(h.taxpayer, h.return).profile;
  const targets: Record<string, number> = {};
  for (const [k, v] of Object.entries(ours.return_targets as Record<string, number>)) {
    const m = k.match(/^SchC\.(.+)\.31$/);
    const i = m ? ours.schedule_c.findIndex((s: any) => s.id === m[1]) : -1;
    targets[i >= 0 && conv.scheduleCIds[i] ? `SchC.${conv.scheduleCIds[i]}.31` : k] = v;
  }
  const against = skillKey ? JSON.parse(fs.readFileSync(skillKey, "utf8"))
    : { lines: Object.fromEntries(Object.entries(p.return_targets ?? {}).map(([k, v]) => [k, { amount: v }])) };
  // A line that differs is explained when a note names it: an expected difference, or something not carried.
  const expected = linesNamed(conv.expectedDifferences), missing = linesNamed(conv.notCarried);
  const rows: (LineComparison & { why?: "expected" | "not carried" })[] = compareWithSkill(targets, against)
    .filter((r) => skillKey || r.skill !== null)
    .map((r) => (r.ties ? r : { ...r, ...(expected.has(r.key) ? { why: "expected" as const } : missing.has(r.key) ? { why: "not carried" as const } : {}) }));

  key.workpaper = {
    profile, scenarioId: id,
    comparedWith: skillKey ?? (rows.length ? `${profile} (return_targets)` : null),
    notCarried: conv.notCarried, expectedDifferences: conv.expectedDifferences, plantedIssues: conv.plantedIssues,
    lines: rows,
  };
  fs.writeFileSync(keyFile, JSON.stringify(key, null, 2) + "\n");

  console.log(`\n${path.join(out, name)}\n${keyFile}`);
  if (rows.length) {
    console.log(`\nAgainst ${skillKey ? "the skill's answer key" : "the profile's return_targets (no build found)"}:`);
    console.log(`${"Line".padEnd(14)}${"Our return".padStart(15)}${"Skill".padStart(15)}`);
    for (const r of rows) console.log(`${r.key.padEnd(14)}${money(r.ours).padStart(15)}${money(r.skill).padStart(15)}  ${r.ties ? "ties" : r.why ? `differs (${r.why})` : "DIFFERS"}`);
    const ties = rows.filter((r) => r.ties).length, unexpected = rows.filter((r) => !r.ties && !r.why);
    const explained = rows.length - ties - unexpected.length;
    console.log(`\n${ties} of ${rows.length} lines tie${explained ? `; ${explained} differ for a reason named below` : ""}${unexpected.length ? `; ${unexpected.length} differ unexplained` : ""}.`);
    if (unexpected.length) process.exitCode = 1;
  } else console.log("\nNo skill answer key or return_targets to compare with.");
  if (conv.expectedDifferences.length) console.log(`\nExpected differences:\n  ${conv.expectedDifferences.join("\n  ")}`);
  if (conv.notCarried.length) console.log(`\nNot carried:\n  ${conv.notCarried.join("\n  ")}`);
  if (conv.plantedIssues.length) console.log(`\nPlanted issues (left as the documents show them): ${conv.plantedIssues.map((x) => x.id).join(", ")}`);
}

if (require.main === module) {
  try { main(); } catch (e) { console.error((e as Error).message); process.exit(1); }
}
