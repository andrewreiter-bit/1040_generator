/** Every SSN and EIN a profile draws passes IRS/SSA format rules (src/faker/tin.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { listProfiles, loadProfile } from "../../src/faker/profiles";
import { INVALID_EIN_PREFIXES, isValidEin, isValidSsn, validEinPrefix, validSsn } from "../../src/faker/tin";

test("validEinPrefix leaves an issued prefix alone and moves the rest up to the next issued one", () => {
  for (let p = 1; p <= 99; p++) {
    const v = validEinPrefix(p);
    assert.ok(!INVALID_EIN_PREFIXES.has(v), `${p} → ${v}`);
    if (!INVALID_EIN_PREFIXES.has(p)) assert.equal(v, p);
    else assert.ok(v > p && v - p <= 3, `${p} → ${v}`);
  }
  assert.equal(validEinPrefix(96), 98);
  assert.equal(validEinPrefix(17), 20);
});

test("validSsn fixes a zero group or serial and steps off the sample numbers", () => {
  assert.equal(validSsn(123, "00", "0000"), "123-01-0001");
  assert.equal(validSsn(123, "45", "6789"), "123-45-6790");
  assert.equal(validSsn(78, "05", "1120"), "078-05-1121");
  assert.equal(validSsn(456, "78", "9012"), "456-78-9012");
  for (const bad of ["000-12-3456", "666-12-3456", "900-12-3456", "123-00-4567", "123-45-0000", "123-45-6789", "12-345-6789"]) {
    assert.equal(isValidSsn(bad), false, bad);
  }
  for (const bad of ["96-1234567", "07-1234567", "12-0000000", "123-456789"]) assert.equal(isValidEin(bad), false, bad);
});

/** Every SSN- or EIN-shaped value under a key that names one (ssn, spouseSSN, ein, tin, payerTin, employerEin …). */
function tins(x: unknown, path: string, out: [string, string][]) {
  if (Array.isArray(x)) x.forEach((v, i) => tins(v, `${path}[${i}]`, out));
  else if (x && typeof x === "object") {
    for (const [k, v] of Object.entries(x)) {
      const at = `${path}.${k}`;
      if (typeof v === "string" && v && /(ssn|ein|tin)$/i.test(k) && !/ptin$/i.test(k)) out.push([at, v]);
      else tins(v, at, out);
    }
  }
  return out;
}

test("every built-in profile draws only valid SSNs and EINs", () => {
  let checked = 0;
  for (const name of listProfiles()) {
    const make = loadProfile(name);
    for (let seed = 1; seed <= 40; seed++) {
      for (const [at, v] of tins(make(seed, 2025), `${name} seed ${seed}`, [])) {
        const ok = /^\d{3}-\d{2}-\d{4}$/.test(v) ? isValidSsn(v) : /^\d{2}-\d{7}$/.test(v) ? isValidEin(v) : false;
        assert.ok(ok, `${at}: ${v}`);
        checked++;
      }
    }
  }
  assert.ok(checked > 2000, `only ${checked} numbers checked`);
});
