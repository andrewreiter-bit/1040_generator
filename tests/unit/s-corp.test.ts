/**
 * S corporations derived from a household's Schedules K-1 (src/entity/s-corp.ts), their books (Schedules L,
 * M-1 and M-2), the Form 1120-S and 1125-E maps, and the planted-error options.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { includedK1s } from "../../src/tax/k1";
import { SCorpReturn, SHARES_OUTSTANDING, sCorporations } from "../../src/entity/s-corp";
import { rentalEnterprises } from "../../src/entity/common";
import { getFieldMap } from "../../src/fieldmaps";
import { SCORP_ERROR_TYPES, parseSCorpErrors } from "../../src/entity/s-corp-errors";

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));

function corporations() {
  const out: Array<{ seed: number; profile: string; c: SCorpReturn; t: ReturnType<ReturnType<typeof loadProfile>> }> = [];
  let skipped = 0;
  for (const profile of ["k1_investor", "original_random"]) {
    const make = loadProfile(profile);
    for (let seed = 100; seed < 160; seed++) {
      const t = make(seed, 2025);
      for (const r of sCorporations(t)) "corp" in r ? out.push({ seed, profile, c: r.corp, t }) : skipped++;
    }
  }
  return { out, skipped };
}
const { out: CORPS, skipped } = corporations();

test("S corporations: enough are built to test", () => {
  assert.ok(CORPS.length >= 100, `${CORPS.length} built, ${skipped} skipped`);
});

test("S corporations: the household's K-1 is the one on its 1040, unchanged", () => {
  for (const { t, c, seed } of CORPS) {
    const hh = c.shareholders.filter((s) => s.household);
    assert.equal(hh.length, 1, `seed ${seed}`);
    assert.equal(hh[0].k1, includedK1s(t)[c.k1Index], `seed ${seed} ${c.name}: the same K-1 object`);
    // Officer pay is the owner's W-2 from the corporation.
    const w2 = round2((t.w2Records ?? []).filter((w) => w.employerEin === c.ein).reduce((a, w) => a + w.wages, 0));
    assert.equal(hh[0].wages, w2, `seed ${seed} ${c.name}`);
  }
});

test("S corporations: Schedule K is the sum of the K-1s, to the cent, and allocations are pro rata", () => {
  for (const { c, seed } of CORPS) {
    const at = `seed ${seed} ${c.name}`;
    const k1s = c.shareholders.map((s) => s.k1);
    const of = (key: keyof (typeof k1s)[number]) => sum(k1s.map((k) => Number(k[key] ?? 0)));
    assert.equal(of("ordinaryIncome"), c.k.line1, `${at}: line 1`);
    assert.equal(of("rentalRealEstate"), c.k.line2, `${at}: line 2`);
    assert.equal(of("interest"), c.k.line4, `${at}: line 4`);
    assert.equal(of("ordinaryDividends"), c.k.line5a, `${at}: line 5a`);
    assert.equal(of("qualifiedDividends"), c.k.line5b, `${at}: line 5b`);
    assert.equal(of("shortTermGain"), c.k.line7, `${at}: line 7`);
    assert.equal(of("longTermGain"), c.k.line8a, `${at}: line 8a`);
    assert.equal(of("charitableCash"), c.k.line12a, `${at}: line 12a`);
    assert.equal(of("investmentInterest"), c.k.line12c, `${at}: line 12c`);
    assert.equal(of("distributions"), c.k.line16d, `${at}: line 16d`);
    if (c.k.qbi) assert.equal(sum(k1s.map((k) => k.qbi!.w2Wages)), c.k.qbi.w2Wages, `${at}: § 199A W-2 wages`);
    assert.equal(round2(c.k.line18), round2(c.k.line1 + c.k.line2 + c.k.line4 + c.k.line5a + c.k.line7 + c.k.line8a + (c.k.line9 ?? 0) - c.k.line12a - c.k.line12c), `${at}: line 18`);
    // Percentages make 100%, shares make 1,000, and each K-1's share of a sizable total is near its percentage.
    assert.equal(Math.round(sum(c.shareholders.map((s) => s.pct)) * 1000) / 1000, 100, at);
    assert.equal(c.shareholders.reduce((a, s) => a + s.shares, 0), SHARES_OUTSTANDING, at);
    for (const s of c.shareholders) {
      assert.ok(s.pct > 0 && s.shares > 0, at);
      if (Math.abs(c.k.line2) > 1000) assert.ok(Math.abs(s.k1.rentalRealEstate / c.k.line2 - s.pct / 100) < 0.002, `${at}: ${s.lastName}'s box 2 share`);
      if (Math.abs(c.k.line1) > 1000) assert.ok(Math.abs(s.k1.ordinaryIncome / c.k.line1 - s.pct / 100) < 0.002, `${at}: ${s.lastName}'s box 1 share`);
    }
  }
});

test("S corporations: page 1 adds up and its payroll is the corporation's W-2 wages", () => {
  for (const { c, seed } of CORPS.filter((x) => !x.c.form8825)) {
    const p = c.page1, at = `seed ${seed} ${c.name}`;
    assert.equal(round2(p.grossReceipts - p.returns), p.balance, `${at}: 1c`);
    // A product business's cost of goods sold (Form 1125-A line 8) is page 1 line 2; line 3 is what's left.
    assert.equal(p.totalIncome, round2(p.balance - (c.form1125A?.line8 ?? 0)), at);
    assert.equal(p.totalDeductions, sum([p.officers, p.salaries, p.repairs, p.badDebts, p.rents, p.taxes, p.interest, p.depreciation, p.advertising, p.pension, p.benefits]), `${at}: line 21`);
    assert.equal(round2(p.totalIncome - p.totalDeductions), p.ordinary, `${at}: line 22`);
    assert.equal(p.ordinary, c.k.line1, at);
    assert.ok(p.grossReceipts > 0 && p.salaries >= 0, at);
    assert.equal(round2(p.officers + p.salaries + (c.form1125A?.line3 ?? 0)), c.k.qbi!.w2Wages, `${at}: officers + salaries + production labor = W-2 wages`);
  }
});

test("S corporations: the 1120-S map fills from the corporation", () => {
  const t = loadProfile("k1_investor")(103, 2025);
  const results = sCorporations(t);
  const c = results.find((r): r is { corp: SCorpReturn } => "corp" in r && !r.corp.form8825)!.corp;
  const map = getFieldMap("f1120s", 2025)!;
  const view = { ...t, document: { source: t, sCorp: c } };
  const value = (key: string) => Object.values(map.fields).find((f) => f.key === key)!.value!(view);
  assert.equal(value("name"), c.name);
  assert.equal(value("line22"), c.page1.ordinary.toFixed(2));
  assert.equal(value("K1"), c.k.line1.toFixed(2));
  assert.equal(value("I.shareholders"), String(c.shareholders.length));
  assert.equal(value("formula.f3_7"), "", "line 3c's template formula stays blank");
  assert.equal(value("line1a"), c.page1.grossReceipts.toFixed(2));
  assert.equal(value("line14"), c.page1.depreciation ? c.page1.depreciation.toFixed(2) : "");
  assert.equal(value("L15.d"), c.totalAssets.toFixed(2));
  assert.equal(value("M1.line8"), c.k.line18.toFixed(2));
  assert.equal(value("M2.line8.a"), c.books.m2.line8.toFixed(2));
  assert.equal(value("L1.a"), "", "Schedule L's shaded columns stay blank");
  assert.equal(value("L10a.a"), c.books.begin.depreciable ? c.books.begin.depreciable.toFixed(2) : "");
});

test("S corporations: Schedule L balances, ties to item F and rolls forward with Schedules M-1 and M-2", () => {
  for (const { c, seed } of CORPS) {
    const b = c.books, at = `seed ${seed} ${c.name}`;
    for (const [when, x] of [["beginning", b.begin], ["end", b.end]] as const) {
      assert.equal(x.totalAssets, x.totalLiabilitiesEquity, `${at}: ${when} line 15 = line 27`);
      assert.equal(x.totalAssets, round2(x.cash + x.receivables - x.allowance + (x.inventory ?? 0) + x.depreciable - x.accumulatedDepreciation + x.land), `${at}: ${when} line 15`);
      assert.ok(x.cash >= 0 && x.totalAssets > 0, `${at}: ${when} cash`);
      assert.ok(x.accumulatedDepreciation >= 0 && x.accumulatedDepreciation <= x.depreciable, `${at}: ${when} line 10b`);
      if (c.accounting === "cash") assert.equal(x.receivables + x.payables, 0, `${at}: cash method carries no receivables or payables`);
    }
    assert.equal(b.end.totalAssets, c.totalAssets, `${at}: line 15 (d) = item F`);
    // Less fully depreciated furnishings and any building sold during the year (Form 4797).
    const soldDepreciation = (c.form8825?.sale?.cost ?? 0) + (c.form8825?.buildingSale?.depreciation ?? 0);
    assert.equal(round2(b.end.accumulatedDepreciation - b.begin.accumulatedDepreciation + soldDepreciation), b.bookDepreciation, `${at}: line 10b moves by book depreciation`);
    // M-1: book income less distributions is the change in retained earnings; line 8 is Schedule K line 18.
    assert.equal(round2(b.end.retainedEarnings - b.begin.retainedEarnings), round2(b.m1.line1 - c.k.line16d), `${at}: line 24 roll-forward`);
    assert.equal(b.m1.line8, c.k.line18, `${at}: M-1 line 8 = K line 18`);
    assert.equal(round2(b.m1.line4 - b.m1.line7), b.m1.line8, `${at}: M-1 line 8 = 4 - 7`);
    const taxDepreciation = round2(c.page1.depreciation + sum((c.form8825?.properties ?? []).map((p) => p.depreciation)));
    assert.equal(round2(b.m1.line3a - b.m1.line6a), round2(b.bookDepreciation - taxDepreciation), `${at}: M-1 depreciation`);
    // M-2 column (a): its year's changes are Schedule K line 18; it never ends negative.
    const m = b.m2;
    assert.equal(round2(m.line2 + m.line3 - m.line4 - m.line5), c.k.line18, `${at}: M-2 lines 2-5 = K line 18`);
    assert.equal(round2(m.line1 + m.line2 + m.line3 - m.line4 - m.line5), m.line6, `${at}: M-2 line 6`);
    assert.equal(round2(m.line6 - m.line7), m.line8, `${at}: M-2 line 8`);
    assert.equal(m.line7, c.k.line16d, `${at}: M-2 line 7 = distributions`);
    assert.ok(m.line1 >= 0 && m.line8 >= 0, `${at}: AAA not negative`);
    assert.ok(c.totalAssets < 10_000_000, `${at}: no Schedule M-3`);
  }
});

test("S corporations: a rental corporation's Form 8825 reaches Schedule K line 2, with page 1 blank", () => {
  const rentals = CORPS.filter((x) => x.c.form8825);
  assert.ok(rentals.length >= 50, `${rentals.length} rental corporations`);
  for (const { c, seed, t } of rentals) {
    const F = c.form8825!, at = `seed ${seed} ${c.name}`;
    assert.equal(F.net, c.k.line2, `${at}: line 23 = Schedule K line 2`);
    assert.equal(c.k.line1, 0, at);
    assert.equal(c.page1.totalDeductions + c.page1.grossReceipts + c.page1.officers, 0, `${at}: page 1 is blank`);
    assert.ok(F.properties.length >= 1 && F.properties.length <= 4, at);
    for (const p of F.properties) {
      assert.equal(p.expenses, sum([p.advertising, p.cleaning, p.insurance, p.interest, p.legal, p.taxes, p.repairs, p.utilities, p.wages, p.depreciation, p.other ?? 0]), `${at}: line 18`);
      assert.equal(round2(p.rents - p.expenses), p.net, `${at}: line 19`);
      assert.ok(p.rents >= 0.5 * p.expenses, `${at}: rents cover half the costs`);
      // A property bought or sold during the year is rented only part of it (tests/unit/form4562.test.ts).
      assert.ok((p.bought || p.sold || p.fairRentalDays > 300) && p.fairRentalDays <= 365, at);
    }
    assert.equal(F.income, sum(F.properties.map((p) => p.rents)), `${at}: line 20a`);
    assert.equal(F.expenses, sum(F.properties.map((p) => p.expenses)), `${at}: line 20b`);
    // The working owner's pay is on line 13; the other shareholders are investors.
    assert.equal(sum(F.properties.map((p) => p.wages)), c.officersElsewhere, at);
    assert.equal(c.officersElsewhere, c.shareholders.find((s) => s.household)!.wages, at);
    for (const s of c.shareholders.filter((x) => !x.household)) assert.ok(!s.officer && s.k1.activeParticipation === false, at);
    const kept = F.properties.filter((p) => !p.sold);
    // A § 199A statement (a rental trade or business) goes to every shareholder or none, and they add up to the
    // corporation's trades or businesses to the cent: the properties not leased triple net.
    const hh = c.shareholders.find((s) => s.household)!.k1;
    assert.ok(c.shareholders.every((s) => !!s.k1.qbi === !!hh.qbi), at);
    if (hh.qbi) {
      const all = (key: "qbi" | "w2Wages" | "ubia") => sum(c.shareholders.map((s) => s.k1.qbi![key]));
      const ents = rentalEnterprises(F, hh.qbi.rental!.safeHarbor);
      for (const key of ["qbi", "w2Wages", "ubia"] as const) {
        assert.equal(all(key), sum(ents.map((e) => e[key])), `${at}: ${key}`);
        assert.equal(c.k.qbi![key], all(key), `${at}: Schedule K ${key}`);
      }
      assert.equal(all("ubia"), sum(kept.filter((p) => !p.tripleNet).map((p) => p.building)), at);
      assert.equal(all("w2Wages"), sum(F.properties.filter((p) => !p.tripleNet).map((p) => p.wages)), at);
      if (!F.properties.some((p) => p.tripleNet)) assert.ok(Math.abs(all("qbi") - c.k.line2) <= 0.05, `${at}: QBI is line 2`);
      assert.ok(c.shareholders.every((s) => s.k1.qbi!.rental === c.k.qbi!.rental || JSON.stringify(s.k1.qbi!.rental) === JSON.stringify(c.k.qbi!.rental)), at);
    }
    // Schedule L: the buildings and land, depreciated straight-line (book = tax). A building sold is gone by year end.
    assert.equal(c.books.end.depreciable, sum(kept.map((p) => p.building)), at);
    assert.equal(c.books.end.land, sum(kept.map((p) => p.land)), at);
    assert.equal(c.books.bookDepreciation, sum(F.properties.map((p) => p.depreciation)), at);
    assert.equal(c.books.m1.line3a + c.books.m1.line6a, 0, at);
    assert.equal(c.totalReceipts, round2(F.income + c.k.line4 + c.k.line5a + Math.max(0, c.k.line7) + Math.max(0, c.k.line8a) + Math.max(0, c.k.line9 ?? 0)), `${at}: total receipts`);
    if (!c.form1125E) continue;
    const e = getFieldMap("f1125e", 2025)!;
    const view = { ...t, document: { source: t, sCorp: c } };
    const ev = (key: string) => Object.values(e.fields).find((f) => f.key === key)!.value!(view);
    assert.deepEqual([ev("line2"), ev("line3"), ev("line4")], [c.officersElsewhere.toFixed(2), c.officersElsewhere.toFixed(2), "0.00"], at);
  }
  const { c, t } = rentals[0];
  const map = getFieldMap("f8825", 2025)!;
  const view = { ...t, document: { source: t, sCorp: c } };
  const value = (key: string) => Object.values(map.fields).find((f) => f.key === key)!.value!(view);
  const A = c.form8825!.properties[0];
  assert.equal(value("line1.A.address"), A.address);
  assert.equal(value("line2a.A"), A.rents.toFixed(2));
  assert.equal(value("line14.A"), A.depreciation.toFixed(2));
  assert.equal(value("line19.A"), A.net.toFixed(2));
  assert.equal(value("line23"), c.k.line2.toFixed(2));
  assert.equal(Object.keys(map.fields).find((n) => map.fields[n].key === "line14.A"), "topmostSubform[0].Page1[0].Table_Lines2-17[0].Line14[0].f1_99[0]");
  const k1120 = getFieldMap("f1120s", 2025)!;
  const kv = (key: string) => Object.values(k1120.fields).find((f) => f.key === key)!.value!(view);
  assert.equal(kv("K2"), c.k.line2.toFixed(2));
  assert.equal(kv("L12.d"), c.books.end.land.toFixed(2));
  assert.equal(kv("line22"), "0.00");
});

test("S corporations: Form 1125-E is attached at $500,000 of receipts and lists the officers' pay on line 7", () => {
  let attached = 0;
  for (const { c, seed, t } of CORPS) {
    const at = `seed ${seed} ${c.name}`;
    assert.equal(c.form1125E, c.totalReceipts >= 500_000 && c.page1.officers + c.officersElsewhere > 0, at);
    assert.equal(c.smallCorporation, c.totalReceipts < 250_000 && c.totalAssets < 250_000, at);
    const officers = c.shareholders.filter((s) => s.officer);
    assert.equal(sum(officers.map((s) => s.wages)), round2(c.page1.officers + c.officersElsewhere), `${at}: officers' pay`);
    for (const s of officers) assert.ok(s.timePct > 0 && s.timePct <= 100, at);
    if (!c.form1125E) continue;
    attached++;
    const map = getFieldMap("f1125e", 2025)!;
    const view = { ...t, document: { source: t, sCorp: c } };
    const value = (key: string) => Object.values(map.fields).find((f) => f.key === key)!.value!(view);
    assert.equal(value("line2"), round2(c.page1.officers + c.officersElsewhere).toFixed(2), at);
    assert.equal(value("line4"), c.page1.officers.toFixed(2), at);
    assert.equal(value("officer1.name"), `${officers[0].firstName} ${officers[0].lastName}`, at);
    assert.equal(value(`officer${officers.length + 1}.name`), "", at);
  }
  assert.ok(attached > 0);
});

test("S corporations: a small corporation leaves Schedules L and M-1 blank and still fills M-2", () => {
  const { c, t } = CORPS[0];
  const small = { ...c, smallCorporation: true };
  const map = getFieldMap("f1120s", 2025)!;
  const view = { ...t, document: { source: t, sCorp: small } };
  const value = (key: string) => Object.values(map.fields).find((f) => f.key === key)!.value!(view);
  for (const key of ["L15.d", "L27.b", "L1.d", "M1.line1", "M1.line4", "M1.line8"]) assert.equal(value(key), "", key);
  assert.equal(value("M2.line8.a"), c.books.m2.line8.toFixed(2));
  assert.equal(value("F.totalAssets"), c.totalAssets.toFixed(2));
  assert.equal(value("B11.smallCorporation.yes"), "Yes");
});

test("S corporations: --errors takes a count or the entity error types", () => {
  assert.equal(parseSCorpErrors("0"), null);
  assert.deepEqual(parseSCorpErrors("2"), { count: 2 });
  assert.deepEqual(parseSCorpErrors("99"), { count: SCORP_ERROR_TYPES.length });
  assert.deepEqual(parseSCorpErrors("math, missing-k1"), { types: ["math", "missing-k1"] });
  assert.throws(() => parseSCorpErrors("ssn-mismatch"), /unknown type/);
});
