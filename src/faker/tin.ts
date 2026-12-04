/**
 * Taxpayer identification numbers that pass IRS/SSA format rules.
 *
 *   EIN  PP-NNNNNNN   the prefix must be one the IRS issues: never 00, 07, 08, 09, 17, 18, 19, 28, 29, 49,
 *                     69, 70, 78, 79, 89, 96 or 97 (IRM 21.7.13.2.4)
 *   SSN  AAA-GG-SSSS  area 001–899 except 666; group 01–99; serial 0001–9999; never a well-known sample number
 *
 * The generators draw a number the way they always have and pass it through validEinPrefix / validSsnParts,
 * which only move an invalid part to the nearest valid one. The random draws are the same, so a household
 * keeps every other value, and every number that was already valid, for the same seed.
 */
import type { Faker } from "@faker-js/faker";

export const INVALID_EIN_PREFIXES: ReadonlySet<number> = new Set([0, 7, 8, 9, 17, 18, 19, 28, 29, 49, 69, 70, 78, 79, 89, 96, 97]);
export const SAMPLE_SSNS: ReadonlySet<string> = new Set(["078-05-1120", "219-09-9999", "123-45-6789"]);

/** An EIN prefix the IRS issues: the next one up that is (96 and 97 go to 98; 00–09 to 10). */
export function validEinPrefix(prefix: number): number {
  let p = Math.max(1, Math.min(99, Math.trunc(prefix)));
  while (INVALID_EIN_PREFIXES.has(p)) p++;
  return p;
}

/** A random EIN: two-digit prefix drawn from 10–99 (moved to a valid one), then seven digits. */
export function fakeEin(faker: Faker): string {
  return `${String(validEinPrefix(faker.number.int({ min: 10, max: 99 }))).padStart(2, "0")}-${faker.string.numeric(7)}`;
}

/** SSN parts made valid: group "00" becomes "01", serial "0000" becomes "0001". */
export function validSsn(area: number | string, group: string, serial: string): string {
  const ssn = `${String(area).padStart(3, "0")}-${group === "00" ? "01" : group}-${serial === "0000" ? "0001" : serial}`;
  return SAMPLE_SSNS.has(ssn) ? `${ssn.slice(0, 7)}${String((Number(ssn.slice(7)) % 9999) + 1).padStart(4, "0")}` : ssn;
}

/** A random SSN for a dependent or care provider: area 100–665, then a group and serial (never 00 / 0000). */
export function fakeDependentSsn(faker: Faker): string {
  return validSsn(faker.number.int({ min: 100, max: 665 }), faker.string.numeric(2), faker.string.numeric(4));
}

export function isValidEin(v: string): boolean {
  const m = /^(\d{2})-(\d{7})$/.exec(v);
  return !!m && !INVALID_EIN_PREFIXES.has(Number(m[1])) && Number(m[2]) !== 0;
}

export function isValidSsn(v: string): boolean {
  const m = /^(\d{3})-(\d{2})-(\d{4})$/.exec(v);
  if (!m) return false;
  const area = Number(m[1]);
  return area >= 1 && area <= 899 && area !== 666 && m[2] !== "00" && m[3] !== "0000" && !SAMPLE_SSNS.has(v);
}
