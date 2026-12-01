/**
 * Household profiles: profiles/factory_<name>.ts, each exporting `createTaxpayer(seed, taxYear)`, or a
 * JSON spec, profiles/<name>.json (see profile-spec.ts), which picks, adjusts and adds to a base profile.
 *
 * `fill --profile <name>` (and the validator) load a profile by name, so nothing is copied over
 * src/faker/factory.ts any more. Without a profile, the built-in random generator
 * (src/faker/factory.ts, the same as profiles/factory_original_random.ts) is used.
 */
import fs from "fs";
import path from "path";
import { FakeTaxpayer } from "./taxpayer";
import { createTaxpayer as createRandomTaxpayer } from "./factory";
import { ProfileSpec, readSpec, specHousehold } from "./profile-spec";

export type TaxpayerFactory = (seed?: number, taxYear?: number) => FakeTaxpayer;

const profilesDir = () => path.resolve(__dirname, "..", "..", "profiles");

/** "jordan_single", "factory_jordan_single.ts" or "profiles/factory_jordan_single.ts" → "jordan_single". */
export function profileName(raw: string): string {
  return path.basename(raw.trim()).replace(/^factory_/, "").replace(/\.(ts|json)$/, "");
}

export function listProfiles(): string[] {
  return fs.readdirSync(profilesDir()).filter((f) => /^factory_.+\.ts$/.test(f) || /^[a-z0-9_]+\.json$/.test(f)).map(profileName).sort();
}

/** The JSON spec for a profile name, or undefined when it's a .ts profile (or doesn't exist). */
export function loadSpec(name: string): ProfileSpec | undefined {
  const file = path.join(profilesDir(), `${profileName(name)}.json`);
  if (!fs.existsSync(file)) return undefined;
  const spec = readSpec(file);
  if (spec.name !== profileName(name)) throw new Error(`${file}: "name" is "${spec.name}" but the file is ${profileName(name)}.json; they must match`);
  return spec;
}

/** The taxpayer factory for a profile, or the built-in random one when `name` is empty. */
export function loadProfile(name?: string): TaxpayerFactory {
  if (!name || !name.trim()) return createRandomTaxpayer;
  const clean = profileName(name);
  const spec = loadSpec(clean);
  if (spec) {
    if (profileName(spec.base ?? "original_random") === clean) throw new Error(`profiles/${clean}.json: "base" can't be the spec itself`);
    const base = loadProfile(spec.base ?? "original_random");
    return (seed?: number, taxYear = 2025) => specHousehold(spec, base, seed, taxYear).taxpayer;
  }
  const file = path.join(profilesDir(), `factory_${clean}.ts`);
  if (!fs.existsSync(file)) throw new Error(`Profile "${clean}" not found (profiles/factory_${clean}.ts). Available: ${listProfiles().join(", ")}`);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require(file);
  if (typeof mod.createTaxpayer !== "function") throw new Error(`profiles/factory_${clean}.ts does not export createTaxpayer`);
  return mod.createTaxpayer;
}
