/**
 * Household profiles: profiles/factory_<name>.ts, each exporting `createTaxpayer(seed, taxYear)`.
 *
 * `fill --profile <name>` (and the validator) load a profile by name, so nothing is copied over
 * src/faker/factory.ts any more. Without a profile, the built-in random generator
 * (src/faker/factory.ts, the same as profiles/factory_original_random.ts) is used.
 */
import fs from "fs";
import path from "path";
import { FakeTaxpayer } from "./taxpayer";
import { createTaxpayer as createRandomTaxpayer } from "./factory";

export type TaxpayerFactory = (seed?: number, taxYear?: number) => FakeTaxpayer;

const profilesDir = () => path.resolve(__dirname, "..", "..", "profiles");

/** "jordan_single", "factory_jordan_single.ts" or "profiles/factory_jordan_single.ts" → "jordan_single". */
export function profileName(raw: string): string {
  return path.basename(raw.trim()).replace(/^factory_/, "").replace(/\.ts$/, "");
}

export function listProfiles(): string[] {
  return fs.readdirSync(profilesDir()).filter((f) => /^factory_.+\.ts$/.test(f)).map(profileName).sort();
}

/** The taxpayer factory for a profile, or the built-in random one when `name` is empty. */
export function loadProfile(name?: string): TaxpayerFactory {
  if (!name || !name.trim()) return createRandomTaxpayer;
  const clean = profileName(name);
  const file = path.join(profilesDir(), `factory_${clean}.ts`);
  if (!fs.existsSync(file)) throw new Error(`Profile "${clean}" not found (profiles/factory_${clean}.ts). Available: ${listProfiles().join(", ")}`);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require(file);
  if (typeof mod.createTaxpayer !== "function") throw new Error(`profiles/factory_${clean}.ts does not export createTaxpayer`);
  return mod.createTaxpayer;
}
