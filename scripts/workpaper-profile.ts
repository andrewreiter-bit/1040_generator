/**
 * npm run workpaper:profile -- <answer key .json | folder> [--out <folder>] [--plant <n|types>] [--plant-seed <n>]
 * npm run workpaper:profile -- --compare <our answer key .json> <skill's *_answer_key.json>
 *
 * Writes one client profile per household for the Tax Workpaper Builder skill (src/workpaper/profile.ts),
 * by default into a workpaper/ folder beside the answer keys. Build each with the skill:
 *   cd "<skill>/scripts" && python3 build.py <profile.json> --out <folder>
 * then --compare lines the skill's answer key up against our return. The app's "With workpaper" option
 * does both (ui/server/workpaper.ts).
 *
 * --plant plants issues in the client documents (src/workpaper/plant.ts): a count, or types
 * (wrong-year-estimate, corrected-form, nec-vs-books, contradicting-note). With planted issues, or labelled
 * errors in the return (`--errors` when it was made), a combined answer key lists both sides
 * (src/workpaper/combined.ts); --compare adds the skill's build to it.
 */
import fs from "fs";
import path from "path";
import { compareBuild, refreshCombined, writeWorkpaperProfiles } from "../src/workpaper/files";
import { parsePlant, PlantSpec } from "../src/workpaper/plant";

const money = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function convert(target: string, outArg: string | undefined, plant: PlantSpec | null, plantSeed: number) {
  const { written, skipped } = writeWorkpaperProfiles(target, outArg, { plant, plantSeed });
  for (const f of skipped) console.log(`skip ${path.basename(f)}: page-tier packet (not tax-consistent)`);
  for (const w of written) {
    console.log(`${w.file}\n  ${w.scenarioId}  AGI ${money(w.agi)}`
      + (w.notCarried.length ? `\n  not carried: ${w.notCarried.join("\n               ")}` : "")
      + (w.planted.length ? `\n  planted in the documents: ${w.planted.map((x) => `${x.id} ${x.type}`).join(", ")}` : "")
      + (w.plantSkipped.length ? `\n  no place to plant: ${w.plantSkipped.join(", ")}` : "")
      + (w.combined ? `\n  combined answer key: ${w.combined} (${w.returnErrors} in the return, ${w.planted.length} in the documents)` : ""));
  }
  if (!written.length) { console.error("No tax-consistent answer keys found."); process.exit(1); }
}

function compare(oursFile: string, skillFile: string) {
  const ours = JSON.parse(fs.readFileSync(oursFile, "utf8"));
  const skill = JSON.parse(fs.readFileSync(skillFile, "utf8"));
  const { rows, ties, notCarried, findings } = compareBuild(ours, skill, 0, path.basename(oursFile));
  console.log(`${"Line".padEnd(14)}${"Our return".padStart(15)}${"Skill".padStart(15)}  `);
  for (const r of rows) console.log(`${r.key.padEnd(14)}${money(r.ours).padStart(15)}${money(r.skill).padStart(15)}  ${r.ties ? "ties" : "DIFFERS"}`);
  console.log(`\n${ties} of ${rows.length} lines tie.`);
  if (notCarried.length) console.log(`Not carried to the skill: ${notCarried.join("; ")}.`);
  if (findings.length) { console.log("\nSkill findings:"); for (const f of findings) console.log(`  ${f}`); }
  // A combined answer key for this scenario, beside the folder the skill built into: add the build to it.
  const id = skill?.meta?.scenario_id ?? path.basename(skillFile).replace(/_answer_key\.json$/, "");
  const top = path.dirname(path.dirname(path.dirname(skillFile)));
  for (const f of fs.existsSync(top) ? fs.readdirSync(top).filter((x) => x.endsWith("_combined_answer_key.json")) : []) {
    const file = path.join(top, f);
    if (JSON.parse(fs.readFileSync(file, "utf8")).scenarioId !== id) continue;
    const k = refreshCombined(file, skillFile, ours);
    if (k?.skillCheck) console.log(`\nCombined answer key updated: ${file}\n  the skill's checks flag ${k.skillCheck.plantedRegistered.length} of ${k.issues.filter((i) => i.side === "documents").length} document issues as planted.`);
  }
  process.exit(ties < rows.length ? 1 : 0);
}

const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
if (args[0] === "--compare") compare(args[1], args[2]);
else {
  const out = flag("--out");
  let plant: PlantSpec | null = null;
  try { plant = parsePlant(flag("--plant")); } catch (e) { console.error((e as Error).message); process.exit(2); }
  const plantSeed = Number(flag("--plant-seed") ?? 0);
  if (!args[0]) { console.error("Usage: npm run workpaper:profile -- <answer key .json | folder> [--out <folder>] [--plant <n|types>] [--plant-seed <n>]"); process.exit(2); }
  convert(args[0], out, plant, plantSeed);
}
