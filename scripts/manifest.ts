#!/usr/bin/env ts-node
/**
 * scripts/manifest.ts — rebuild manifest.csv / manifest.jsonl from the answer keys in a folder.
 *
 * Usage:
 *   npm run manifest                    # output/
 *   npm run manifest -- output/review   # a hand-picked subset
 */
import chalk from "chalk";
import fs from "fs-extra";
import { rebuildManifest } from "../src/packet/manifest";
import { outputDir } from "../src/config/paths";

(async () => {
  const dir = process.argv[2] ?? outputDir();
  if (!(await fs.pathExists(dir))) { console.error(chalk.red(`No such folder: ${dir}`)); process.exit(1); }
  const { csv, rows } = await rebuildManifest(dir);
  console.log(chalk.green(`✓ ${rows} packet${rows === 1 ? "" : "s"} → ${csv} (and manifest.jsonl)`));
})();
