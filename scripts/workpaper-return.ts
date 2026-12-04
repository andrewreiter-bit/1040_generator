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
 * only when a line differs that no expected-difference or not-carried note names. The app's "From a
 * workpaper" option does the same (src/workpaper/return.ts).
 */
import { spawnSync } from "child_process";
import path from "path";
import { addWorkpaperSection, fillArgs, locatePacket, returnPdfName, unexplained } from "../src/workpaper/return";

const money = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
  const outArg = flag("--out"), seed = Number(flag("--seed") ?? 1);
  if (!args[0]) { console.error("Usage: npm run workpaper:return -- <skill scenario folder | profile .json> [--out <folder>] [--seed <n>]"); process.exit(2); }

  const w = locatePacket(args[0]);
  const out = path.resolve(outArg ?? path.join(w.scenario, "return"));
  console.log(`Filing ${w.scenarioId} (${w.taxYear}) from ${w.profile}\n  into ${out}`);
  const fill = spawnSync("npm", ["run", "-s", ...fillArgs(w, seed)], {
    cwd: path.resolve(__dirname, ".."), env: { ...process.env, OUTPUT_DIR: out }, stdio: "inherit", shell: process.platform === "win32",
  });
  if (fill.status !== 0) { console.error("The fill failed; see above."); process.exit(fill.status ?? 1); }

  const pdf = path.join(out, returnPdfName(w)), keyFile = pdf.replace(/\.pdf$/, ".json");
  const s = addWorkpaperSection(keyFile, w);
  console.log(`\n${pdf}\n${keyFile}`);
  if (s.lines.length) {
    console.log(`\nAgainst ${w.skillKey ? "the skill's answer key" : "the profile's return_targets (no build found)"}:`);
    console.log(`${"Line".padEnd(14)}${"Our return".padStart(15)}${"Skill".padStart(15)}`);
    for (const r of s.lines) console.log(`${r.key.padEnd(14)}${money(r.ours).padStart(15)}${money(r.skill).padStart(15)}  ${r.ties ? "ties" : r.why ? `differs (${r.why})` : "DIFFERS"}`);
    const ties = s.lines.filter((r) => r.ties).length, bad = unexplained(s).length, explained = s.lines.length - ties - bad;
    console.log(`\n${ties} of ${s.lines.length} lines tie${explained ? `; ${explained} differ for a reason named below` : ""}${bad ? `; ${bad} differ unexplained` : ""}.`);
    if (bad) process.exitCode = 1;
  } else console.log("\nNo skill answer key or return_targets to compare with.");
  if (s.expectedDifferences.length) console.log(`\nExpected differences:\n  ${s.expectedDifferences.join("\n  ")}`);
  if (s.notCarried.length) console.log(`\nNot carried:\n  ${s.notCarried.join("\n  ")}`);
  if (s.plantedIssues.length) console.log(`\nPlanted issues (left as the documents show them): ${s.plantedIssues.map((x) => x.id).join(", ")}`);
}

if (require.main === module) {
  try { main(); } catch (e) { console.error((e as Error).message); process.exit(1); }
}
