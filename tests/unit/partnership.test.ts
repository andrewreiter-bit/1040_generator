/**
 * Partnerships derived from a household's Schedules K-1 (src/entity/partnership.ts), their books (Schedules
 * L, M-1 and M-2, the Analysis of Net Income), the Form 1065 map, and the planted-error options.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { rentalEnterprises } from "../../src/entity/common";
import { includedK1s } from "../../src/tax/k1";
import { PartnershipReturn, partnerships } from "../../src/entity/partnership";
import { getFieldMap } from "../../src/fieldmaps";
import { PARTNERSHIP_ERROR_TYPES, parsePartnershipErrors } from "../../src/entity/partnership-errors";
import type { ScheduleK1 } from "../../src/faker/taxpayer";

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));

function built() {
  const out: Array<{ seed: number; c: PartnershipReturn; t: ReturnType<ReturnType<typeof loadProfile>> }> = [];
  const skipped: string[] = [];
  const make = loadProfile("k1_investor");
  for (let seed = 100; seed < 130; seed++) {
    const t = make(seed, 2025);
    for (const r of partnerships(t)) "partnership" in r ? out.push({ seed, c: r.partnership, t }) : skipped.push(r.skipped);
  }
  return { out, skipped };
}
const { out: ALL, skipped } = built();
const where = (seed: number, c: PartnershipReturn) => `seed ${seed} ${c.name}`;

test("partnerships: enough are built to test, of both kinds, and skips say why", () => {
  assert.ok(ALL.length >= 150, `${ALL.length} built, ${skipped.length} skipped`);
  assert.ok(ALL.some((x) => x.c.form8825) && ALL.some((x) => !x.c.form8825));
  assert.ok(ALL.some((x) => x.c.k.line4c > 0), "some pay guaranteed payments");
  for (const s of skipped) assert.match(s, /Schedule M-3|Form 8990/);
});

test("partnerships: the household's K-1 is the one on its 1040, unchanged; only a self-renting household holds 50%", () => {
  for (const { t, c, seed } of ALL) {
    const hh = c.partners.filter((x) => x.household);
    assert.equal(hh.length, 1, where(seed, c));
    assert.equal(hh[0].k1, includedK1s(t)[c.k1Index], `${where(seed, c)}: the same K-1 object`);
    assert.equal(sum(c.partners.map((x) => x.pct)), 100, where(seed, c));
    // Schedule B question 2b and Schedule B-1: the household partner, only when it rents the partnership its building.
    const lessor = (t.rentals ?? []).some((p) => p.propertyType === 7 && p.lessee?.ein === c.ein);
    assert.deepEqual(c.partners.filter((x) => x.pct >= 50).map((x) => !!x.household), lessor ? [true] : [], `${where(seed, c)}: Schedule B question 2`);
    if (c.entityType === "LP") assert.ok(c.partners.some((x) => x.general), `${where(seed, c)}: an LP has a general partner`);
    assert.ok(c.partners.length >= 3);
  }
});

test("partnerships: Schedule K is the sum of the K-1s to the cent; guaranteed payments and SE earnings follow each partner", () => {
  const boxes: Array<[keyof PartnershipReturn["k"], (k: ScheduleK1) => number]> = [
    ["line1", (k) => k.ordinaryIncome], ["line2", (k) => k.rentalRealEstate], ["line4c", (k) => k.guaranteedPayments], ["line5", (k) => k.interest],
    ["line6a", (k) => k.ordinaryDividends], ["line6b", (k) => k.qualifiedDividends], ["line8", (k) => k.shortTermGain], ["line9a", (k) => k.longTermGain],
    ["line13a", (k) => k.charitableCash], ["line13c", (k) => k.investmentInterest], ["line14a", (k) => k.selfEmploymentEarnings],
    ["line19a", (k) => k.distributions], ["line21", (k) => k.foreignTaxPaid],
  ];
  for (const { c, seed } of ALL) {
    for (const [line, get] of boxes) assert.equal(sum(c.partners.map((x) => get(x.k1))), c.k[line] as number, `${where(seed, c)} ${line}`);
    for (const x of c.partners.filter((p) => !p.household)) {
      const k = x.k1;
      if (!x.general) assert.equal(k.guaranteedPayments, 0, "only general partners are paid for their work here");
      assert.equal(k.selfEmploymentEarnings, round2((x.general ? k.ordinaryIncome : 0) + k.guaranteedPayments), `${where(seed, c)} box 14`);
      if (!x.general) assert.equal(k.liabilities!.recourse, 0, "recourse debt is the general partners'");
    }
    if (!c.form8825) assert.equal(c.page1.guaranteedPayments, c.k.line4c, "page 1 line 10 = Schedule K line 4c");
  }
});

test("partnerships: page 1 adds up; a rental partnership's Form 8825 reaches Schedule K line 2", () => {
  for (const { c, seed } of ALL) {
    const p = c.page1;
    if (c.form8825) {
      assert.equal(p.ordinary, 0);
      assert.equal(c.form8825.net, c.k.line2, where(seed, c));
      const debt = sum(c.partners.map((x) => x.k1.liabilities!.nonrecourse + x.k1.liabilities!.qualifiedNonrecourse + x.k1.liabilities!.recourse));
      assert.equal(sum(c.form8825.properties.map((x) => x.mortgage)), debt, `${where(seed, c)}: the mortgages are the partners' item K debt`);
      for (const x of c.form8825.properties) assert.ok(x.rents >= 0.5 * x.expenses - 0.01, `${where(seed, c)} rents`);
    } else {
      assert.equal(round2(p.balance - (c.form1125A?.line8 ?? 0) - p.totalDeductions), p.ordinary, where(seed, c));
      assert.equal(p.totalIncome, round2(p.balance - (c.form1125A?.line8 ?? 0)), `${where(seed, c)}: line 3 / line 8`);
      assert.equal(p.ordinary, c.k.line1);
      assert.equal(round2(p.salaries + p.guaranteedPayments + p.repairs + p.badDebts + p.rents + p.taxes + p.interest + p.depreciation + p.retirement + p.benefits), p.totalDeductions);
      assert.ok(p.grossReceipts > 0);
    }
  }
});

test("partnerships: a rental partnership's § 199A statement goes to every partner, from its trades or businesses", () => {
  const rentals = ALL.filter((x) => x.c.form8825);
  const withQbi = rentals.filter((x) => x.c.k.qbi);
  // About 60% of rental K-1s get one (fewer: a partnership whose properties are all leased triple net has none).
  assert.ok(withQbi.length > 0.4 * rentals.length && withQbi.length < 0.8 * rentals.length, `${withQbi.length} of ${rentals.length}`);
  const safe = withQbi.filter((x) => x.c.k.qbi!.rental!.safeHarbor).length;
  assert.ok(safe > 0.6 * withQbi.length && safe < 0.9 * withQbi.length, `${safe} of ${withQbi.length} on the safe harbor`);
  for (const { c, seed } of rentals) {
    const at = `seed ${seed} ${c.name}`, hh = c.partners.find((x) => x.household)!.k1;
    assert.ok(c.partners.every((x) => !!x.k1.qbi === !!hh.qbi), at);
    const F = c.form8825!;
    if (!hh.qbi) continue;
    const rq = hh.qbi.rental!;
    const ents = rentalEnterprises(F, rq.safeHarbor);
    assert.equal(rq.businesses.length, ents.length, at);
    // Under the safe harbor, residential and commercial properties are separate enterprises; under § 162, one.
    const cats = new Set(F.properties.filter((p) => !p.tripleNet).map((p) => (p.type === 4 ? "C" : "R")));
    assert.equal(rq.businesses.length, rq.safeHarbor ? cats.size : 1, at);
    const all = (key: "qbi" | "w2Wages" | "ubia") => sum(c.partners.map((x) => x.k1.qbi![key]));
    for (const key of ["qbi", "w2Wages", "ubia"] as const) {
      assert.equal(all(key), sum(ents.map((e) => e[key])), `${at}: ${key}`);
      assert.equal(c.k.qbi![key], all(key), `${at}: Schedule K ${key}`);
    }
    assert.equal(all("ubia"), sum(F.properties.filter((p) => !p.sold && !p.tripleNet).map((p) => p.building)), `${at}: UBIA`);
    assert.equal(all("w2Wages"), 0, `${at}: no payroll`);
    if (!F.properties.some((p) => p.tripleNet)) assert.ok(Math.abs(all("qbi") - c.k.line2) <= 0.05, `${at}: QBI is line 2`);
  }
});

test("partnerships: a commercial property leased triple net has no taxes, insurance, maintenance or utilities", () => {
  const props = ALL.flatMap((x) => x.c.form8825?.properties ?? []);
  const commercial = props.filter((p) => p.type === 4), nnn = commercial.filter((p) => p.tripleNet);
  assert.ok(nnn.length > 0.2 * commercial.length && nnn.length < 0.5 * commercial.length, `${nnn.length} of ${commercial.length}`);
  assert.ok(props.every((p) => !p.tripleNet || p.type === 4));
  for (const p of nnn) {
    assert.deepEqual([p.taxes, p.insurance, p.repairs, p.cleaning, p.utilities], [0, 0, 0, 0, 0], p.address);
    assert.ok(!p.scheduleA?.["4"] && !p.scheduleA?.["11"], p.address);
  }
});

test("partnerships: a rental partnership deducts the household's guaranteed payments on Schedule A (Form 8825) line 30", () => {
  const paying = ALL.filter((x) => x.c.form8825 && x.c.k.line4c > 0);
  assert.ok(paying.length >= 3, `${paying.length} rental partnerships with guaranteed payments`);
  for (const { c, seed } of paying) {
    const hh = c.partners.find((x) => x.household)!;
    assert.equal(c.k.line4c, hh.k1.guaranteedPayments, `${where(seed, c)}: only the household is paid`);
    assert.equal(c.page1.guaranteedPayments, 0, "page 1 line 10 stays blank");
    assert.equal(sum(c.form8825!.properties.map((x) => x.scheduleA?.["30"] ?? 0)), c.k.line4c, `${where(seed, c)}: line 30 adds up`);
    assert.equal(c.k.line14a, c.k.line4c, "self-employment earnings are the guaranteed payments alone");
    const active = round2(c.analysis.general.active + c.analysis.limited.active);
    assert.equal(active, c.k.line4c, `${where(seed, c)}: guaranteed payments are the active part of the Analysis`);
  }
  for (const { c } of ALL.filter((x) => x.c.form8825 && !x.c.k.line4c)) {
    assert.ok(c.form8825!.properties.every((x) => !x.scheduleA?.["30"]), "no line 30 without guaranteed payments");
  }
});

test("partnerships: Schedule L balances and its liabilities and capital are the partners' items K and L", () => {
  for (const { c, seed } of ALL) {
    for (const [when, bs] of [["begin", c.books.begin], ["end", c.books.end]] as const) {
      assert.equal(bs.totalAssets, bs.totalLiabilitiesCapital, `${where(seed, c)} ${when}`);
      assert.ok(bs.cash > 0, `${where(seed, c)} ${when} cash`);
      const k = c.partners.map((x) => x.k1.liabilities!);
      assert.equal(round2(bs.notesCurrent + bs.nonrecourse + bs.notesLongTerm), sum(k.map((l) => l.nonrecourse + l.qualifiedNonrecourse + l.recourse)));
      assert.equal(bs.capital, sum(c.partners.map((x) => x.k1.capitalAccount![when === "begin" ? "beginning" : "ending"])));
    }
    assert.equal(c.totalAssets, c.books.end.totalAssets);
    assert.equal(!!c.m3, c.totalAssets >= 10_000_000);
    assert.equal(!!c.m3?.parts, c.totalAssets >= 50_000_000);
  }
});

test("partnerships: M-1 reconciles to the Analysis of Net Income, and M-2 rolls the capital accounts", () => {
  for (const { c, seed } of ALL) {
    const k = c.k, { m1, m2 } = c.books;
    // Lines 1 through 11 (9c is within line 10), less 12 through 13e and 21.
    const line1 = round2(k.line1 + k.line2 + k.line4c + k.line5 + k.line6a + k.line8 + k.line9a + (k.line10 ?? 0) - k.line13a - k.line13c - k.line21);
    assert.equal(c.analysis.line1, line1, where(seed, c));
    assert.equal(round2(c.analysis.general.active + c.analysis.general.passive + c.analysis.limited.active + c.analysis.limited.passive), line1);
    assert.equal(m1.line9, line1);
    assert.equal(m1.line3, k.line4c);
    assert.equal(m1.line1, sum(c.partners.map((x) => x.k1.capitalAccount!.currentYear)), "book income is the partners' item L");
    assert.equal(m2.line1, c.books.begin.capital);
    assert.equal(m2.line9, c.books.end.capital);
    assert.equal(round2(m2.line5 - m2.line8), m2.line9);
    assert.equal(m2.line6a, k.line19a);
    for (const x of c.partners) {
      const ca = x.k1.capitalAccount!;
      assert.equal(round2(ca.beginning + ca.contributed + ca.currentYear - ca.withdrawals), ca.ending, `${where(seed, c)} ${x.lastName} item L`);
      const k1 = x.k1;
      assert.equal(ca.currentYear, round2(k1.ordinaryIncome + k1.rentalRealEstate + k1.interest + k1.ordinaryDividends + k1.shortTermGain + k1.longTermGain
        + (k1.section1231Gain ?? 0) - k1.charitableCash - k1.investmentInterest - k1.foreignTaxPaid), `${where(seed, c)} ${x.lastName}: item L follows the boxes`);
    }
  }
});

test("partnerships: the 1065 map fills from the partnership", () => {
  const { c, t } = ALL.find((x) => !x.c.form8825 && x.c.k.line4c > 0)!;
  const map = getFieldMap("f1065", 2025)!;
  const view = { ...t, document: { source: t, partnership: c } };
  const value = (key: string) => Object.values(map.fields).find((f) => f.key === key)!.value!(view);
  assert.equal(value("name"), c.name);
  assert.equal(value("line23"), c.page1.ordinary.toFixed(2));
  assert.equal(value("line10"), c.page1.guaranteedPayments.toFixed(2));
  assert.equal(value("K1"), c.k.line1.toFixed(2));
  assert.equal(value("K4c"), c.k.line4c.toFixed(2));
  assert.equal(value("I.k1Count"), String(c.partners.length));
  assert.equal(value("F.totalAssets"), c.totalAssets.toFixed(2));
  assert.equal(value("L14.d"), c.totalAssets.toFixed(2));
  assert.equal(value("L21.d"), c.books.end.capital.toFixed(2));
  assert.equal(value("M1.line9"), c.analysis.line1.toFixed(2));
  assert.equal(value("M2.line9"), c.books.m2.line9.toFixed(2));
  assert.equal(value("analysis.line1"), c.analysis.line1.toFixed(2));
  assert.equal(value("L1.a"), "", "Schedule L's shaded columns stay blank");
  assert.equal(value(c.entityType === "LP" ? "B1b.limitedPartnership" : "B1c.llc"), "Yes");
  assert.equal(value("B2b.individualOwns50.no"), "Yes");
  assert.equal(value("PR.lastName"), c.partners[c.representative].lastName);
  assert.equal(value("K3c"), "", "line 3c's template formula stays blank");
  // Form 8825 reads a rental partnership as it does a rental S corporation.
  const rental = ALL.find((x) => x.c.form8825)!;
  const f8825 = getFieldMap("f8825", 2025)!;
  const rv = { ...rental.t, document: { source: rental.t, partnership: rental.c } };
  assert.equal(Object.values(f8825.fields).find((f) => f.key === "line23")!.value!(rv), rental.c.form8825!.net.toFixed(2));
});

test("partnerships: --errors takes a count or the partnership error types", () => {
  assert.equal(parsePartnershipErrors("0"), null);
  assert.deepEqual(parsePartnershipErrors("3"), { count: 3 });
  assert.deepEqual(parsePartnershipErrors("99"), { count: PARTNERSHIP_ERROR_TYPES.length });
  assert.deepEqual(parsePartnershipErrors("guaranteed-payments, capital-account"), { types: ["guaranteed-payments", "capital-account"] });
  assert.throws(() => parsePartnershipErrors("officer-comp"), /unknown type/);
});

test("Schedule B-1: question 2b Yes and Part II lists the household partner, only for a self-rental lessee", () => {
  const b1 = getFieldMap("f1065sb1", 2025)!;
  const f1065 = getFieldMap("f1065", 2025)!;
  const val = (m: typeof b1, key: string, t: any) => Object.values(m.fields).find((f) => f.key === key)!.value!(t);
  let n = 0;
  for (const { t, c, seed } of ALL) {
    const view = { ...t, document: { source: t, partnership: c } };
    const hh = c.partners.find((x) => x.household)!;
    const lessor = (t.rentals ?? []).some((p) => p.propertyType === 7 && p.lessee?.ein === c.ein);
    assert.equal(val(f1065, "B2b.individualOwns50.yes", view) !== "Off" && val(f1065, "B2b.individualOwns50.yes", view) !== "", lessor, where(seed, c));
    if (!lessor) { assert.equal(val(b1, "partII.row1.name", view), "", where(seed, c)); continue; }
    n++;
    assert.equal(val(b1, "ein", view), c.ein, where(seed, c));
    assert.equal(val(b1, "partII.row1.name", view), `${hh.firstName} ${hh.lastName}`, where(seed, c));
    assert.equal(val(b1, "partII.row1.tin", view), hh.ssn, where(seed, c));
    assert.equal(val(b1, "partII.row1.percentage", view), `${hh.pct}%`, where(seed, c));
    assert.equal(val(b1, "partII.row2.name", view), "", where(seed, c));
  }
  assert.ok(n >= 3, `${n} Schedule B-1s`);
});
