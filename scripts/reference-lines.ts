/**
 * npm run reference-lines -- <answer key .json> [--household <n>] [--forms f1040,f1040s1] [--short | --fields-only] [--out <file>]
 *
 * Writes reference lines for the document reader evaluation from one of our return answer keys: one line
 * per value the packet prints (form fields, K-1 and 1099 statements, worksheets, the return summary page),
 * with the amounts, anchors, locators and pages the reader's scoring scripts match against, plus the return
 * overview (names, filing status, year, state, dependents) as text lines. See src/answerkey/reference-lines.ts.
 * The output goes beside the key as <key>_reference_lines.json unless --out says otherwise.
 */
import fs from "fs";
import { referenceLines } from "../src/answerkey/reference-lines";

function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
  const on = (name: string) => { const i = args.indexOf(name); return i >= 0 ? (args.splice(i, 1), true) : false; };
  const household = Number(flag("--household") ?? 0), forms = flag("--forms")?.split(",").filter(Boolean);
  const out = flag("--out"), fieldsOnly = on("--fields-only"), short = on("--short");
  if (!args[0] || !Number.isInteger(household)) {
    console.error("Usage: npm run reference-lines -- <answer key .json> [--household <n>] [--forms f1040,f1040s1] [--short | --fields-only] [--out <file>]");
    process.exit(2);
  }
  const key = JSON.parse(fs.readFileSync(args[0], "utf8"));
  if (!Array.isArray(key.documents)) {
    console.error(`${args[0]} has no printed documents to take values from`
      + (key.packet?.note ? `: ${key.packet.note}.` : " (is it a return answer key?)."));
    process.exit(2);
  }
  const r = referenceLines(key, { household, forms, fieldsOnly, short });
  const file = out ?? args[0].replace(/\.json$/, "") + (household ? `_h${household}` : "") + (short ? "_reference_lines_short.json" : "_reference_lines.json");
  fs.writeFileSync(file, JSON.stringify(r, null, 2) + "\n");
  const amounts = r.lines.filter((l) => l.kind === "amount");
  const shared = amounts.filter((l) => l.same_amount_lines).length;
  console.log(`${file}\n  ${r.lines.length} lines: ${amounts.length} amounts, ${r.lines.length - amounts.length} text; `
    + `${r.entities.length} entities; ${amounts.filter((l) => l.planted_error).length} planted errors; ${shared} amounts shared with another line`);
}

main();
