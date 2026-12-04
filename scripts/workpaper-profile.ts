/**
 * npm run workpaper:profile -- <answer key .json | folder> [--out <folder>]
 * npm run workpaper:profile -- --compare <our answer key .json> <skill's *_answer_key.json>
 *
 * Writes one client profile per household for the Tax Workpaper Builder skill (src/workpaper/profile.ts),
 * by default into a workpaper/ folder beside the answer keys. Build each with the skill:
 *   cd "<skill>/scripts" && python3 build.py <profile.json> --out <folder>
 * then --compare lines the skill's answer key up against our return.
 */
import fs from "fs";
import path from "path";
import { compareWithSkill, toWorkpaperProfile } from "../src/workpaper/profile";

const money = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function answerKeys(target: string): string[] {
  if (fs.statSync(target).isFile()) return [target];
  return fs.readdirSync(target).filter((f) => f.endsWith(".json") && !f.startsWith("manifest") && f !== "settings.json" && !f.endsWith("_workpaper_profile.json"))
    .map((f) => path.join(target, f));
}

function convert(target: string, outArg?: string) {
  let written = 0;
  for (const file of answerKeys(target)) {
    let key: any;
    try { key = JSON.parse(fs.readFileSync(file, "utf8")); } catch { continue; }
    if (!key?.schemaVersion || !Array.isArray(key.households)) continue;
    if (key.flags?.taxConsistent === false) { console.log(`skip ${path.basename(file)}: page-tier packet (not tax-consistent)`); continue; }
    const out = outArg ?? path.join(path.dirname(file), "workpaper");
    fs.mkdirSync(out, { recursive: true });
    key.households.forEach((h: any, i: number) => {
      if (!h.taxpayer || !h.return) return;
      const { profile, notCarried } = toWorkpaperProfile(h.taxpayer, h.return, { sourceFile: path.basename(file) });
      const name = `${path.basename(file, ".json")}${key.households.length > 1 ? `_h${i + 1}` : ""}_workpaper_profile.json`;
      fs.writeFileSync(path.join(out, name), JSON.stringify(profile, null, 1) + "\n");
      written++;
      console.log(`${path.join(out, name)}\n  ${profile.meta.scenario_id}  AGI ${money(h.return.agi)}`
        + (notCarried.length ? `\n  not carried: ${notCarried.join("\n               ")}` : ""));
    });
  }
  if (!written) { console.error("No tax-consistent answer keys found."); process.exit(1); }
}

function compare(oursFile: string, skillFile: string) {
  const ours = JSON.parse(fs.readFileSync(oursFile, "utf8"));
  const skill = JSON.parse(fs.readFileSync(skillFile, "utf8"));
  const h = ours.households[0];
  const { profile, notCarried } = toWorkpaperProfile(h.taxpayer, h.return, { sourceFile: path.basename(oursFile) });
  const rows = compareWithSkill(profile.return_targets, skill);
  console.log(`${"Line".padEnd(14)}${"Our return".padStart(15)}${"Skill".padStart(15)}  `);
  for (const r of rows) console.log(`${r.key.padEnd(14)}${money(r.ours).padStart(15)}${money(r.skill).padStart(15)}  ${r.ties ? "ties" : "DIFFERS"}`);
  const off = rows.filter((r) => !r.ties);
  console.log(`\n${rows.length - off.length} of ${rows.length} lines tie.`);
  if (notCarried.length) console.log(`Not carried to the skill: ${notCarried.join("; ")}.`);
  const findings = (skill.findings ?? []).filter((f: any) => f.severity !== "info" && !f.planted);
  if (findings.length) { console.log("\nSkill findings:"); for (const f of findings) console.log(`  ${f.severity} ${f.check} ${f.doc}: ${f.message}`); }
  process.exit(off.length ? 1 : 0);
}

const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
if (args[0] === "--compare") compare(args[1], args[2]);
else {
  const out = flag("--out");
  if (!args[0]) { console.error("Usage: npm run workpaper:profile -- <answer key .json | folder> [--out <folder>]"); process.exit(2); }
  convert(args[0], out);
}
