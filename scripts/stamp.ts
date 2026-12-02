#!/usr/bin/env ts-node
/**
 * scripts/stamp.ts — copy a finished set of packets into a dated folder, with the date in every file
 * name, so runs can sit side by side (for example in Google Drive) and be told apart.
 *
 *   output/review/rivera_mfj_2025_return.pdf
 *     → output/2026-12-02_review/2026-12-02_rivera_mfj_2025_return.pdf   (and its .json)
 *
 * A second run on the same day goes to 2026-12-02_review_v2/ with files named 2026-12-02_v2_…, and so on.
 * Each answer key's packet.file is updated to the new PDF name (the manifest finds PDFs through it),
 * packet.run records the date, version and original file name, and every folder gets a fresh manifest.
 * Subfolders (such as output/tiers/<profile>/) keep their structure, and their name goes into the file
 * names too (2026-12-02_rivera_mfj_return_50pg.pdf), so a file shared on its own still says whose it is.
 * The source folder is left as is.
 *
 * Usage:
 *   npm run stamp -- output/review                     # → output/<today>_review/
 *   npm run stamp -- output/tiers --name page_tiers    # → output/<today>_page_tiers/
 *   npm run stamp -- output/review --date 2026-12-01   # a different date
 */
import chalk from "chalk";
import fs from "fs-extra";
import path from "path";
import { Command } from "commander";
import { rebuildManifest } from "../src/packet/manifest";

const program = new Command()
  .argument("<folder>", "Folder of packets (PDFs with their .json answer keys)")
  .option("--name <name>", "Name after the date (default: the folder's own name)")
  .option("--date <yyyy-mm-dd>", "Date to stamp (default: today, local time)")
  .parse();

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

(async () => {
  const src = path.resolve(program.args[0]);
  const opts = program.opts<{ name?: string; date?: string }>();
  if (!(await fs.pathExists(src))) { console.error(chalk.red(`No such folder: ${src}`)); process.exit(1); }
  const date = opts.date ?? today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { console.error(chalk.red(`--date must look like 2026-12-02`)); process.exit(1); }
  const name = (opts.name ?? path.basename(src)).replace(/[^\w.-]+/g, "_");

  // The first free version for this date and name.
  let version = 1;
  const destFor = (v: number) => path.join(path.dirname(src), `${date}_${name}${v > 1 ? `_v${v}` : ""}`);
  while (await fs.pathExists(destFor(version))) version++;
  const dest = destFor(version);
  const prefix = `${date}${version > 1 ? `_v${version}` : ""}_`;

  let packets = 0;
  const folders: string[] = [];
  async function copyFolder(from: string, to: string, tag = "") {
    await fs.ensureDir(to);
    folders.push(to);
    for (const entry of (await fs.readdir(from, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(from, entry.name);
      if (entry.isDirectory()) { await copyFolder(file, path.join(to, entry.name), `${tag}${entry.name.replace(/[^\w.-]+/g, "_")}_`); continue; }
      if (!entry.name.endsWith(".json")) continue;
      let key: any;
      try { key = JSON.parse(await fs.readFile(file, "utf8")); } catch { continue; }
      if (!key?.schemaVersion || !key.packet?.file) continue;   // not an answer key (e.g. a manifest)
      const pdf = path.join(from, key.packet.file);
      const original = key.packet.file;
      key.packet.file = prefix + tag + original;
      key.packet.run = { date, version, originalFile: original };
      await fs.writeFile(path.join(to, prefix + tag + entry.name), JSON.stringify(key, null, 2));
      if (await fs.pathExists(pdf)) await fs.copy(pdf, path.join(to, key.packet.file));
      else console.warn(chalk.yellow(`  ! ${path.relative(src, pdf)} not found; copied its answer key only`));
      packets++;
    }
  }
  await copyFolder(src, dest);
  for (const f of folders) {
    const { rows } = await rebuildManifest(f);
    if (!rows) await fs.remove(path.join(f, "manifest.csv")).then(() => fs.remove(path.join(f, "manifest.jsonl")));
  }
  console.log(chalk.green(`✓ ${packets} packet${packets === 1 ? "" : "s"} → ${path.relative(process.cwd(), dest)}/`));
})();
