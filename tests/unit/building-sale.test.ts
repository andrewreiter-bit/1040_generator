/**
 * A rental building an entity sold during the year (Form 4797): the entity's Form 4797 (the building in Part III,
 * its land on Part I line 2), Schedule K's net § 1231 gain and unrecaptured § 1250 gain, the household's K-1,
 * and the 1040 side: Form 4797 Part I, Schedule D lines 11 and 19, the Unrecaptured Section 1250 Gain Worksheet,
 * the Schedule D Tax Worksheet and Form 6251 Part III's 25% lines. A building sold at a loss: both rows on Part I
 * line 2, an ordinary loss on the 1040 (Form 4797 lines 11, 17 and 18b, Schedule 1 line 4), and Form 8582's
 * Part IX split of a passive rental's unallowed loss between Schedule E and Form 4797.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { computeReturn, ordinary1231, scheduleDTaxWorksheet, splitAcrossForms } from "../../src/tax/compute";
import { form6251 } from "../../src/tax/amt";
import { cents } from "../../src/tax/rounding";
import { computeCapital, section1231Lookback } from "../../src/tax/capital";
import { partnerships } from "../../src/entity/partnership";
import { sCorporations } from "../../src/entity/s-corp";
import { FakeTaxpayer } from "../../src/faker/taxpayer";

const r2 = (x: number) => Math.round(x * 100) / 100;
const sum = (xs: number[]) => r2(xs.reduce((a, b) => a + b, 0));
const make = loadProfile("k1_investor");
const HOUSEHOLDS = Array.from({ length: 40 }, (_, i) => make(100 + i, 2025));

test("a household K-1's gains match its entity's Form 4797 and Schedule K, in both packets", () => {
  let entities = 0, losses = 0;
  for (const t of HOUSEHOLDS) {
    const all = [
      ...partnerships(t).flatMap((r) => ("partnership" in r ? [{ c: r.partnership as any, owners: r.partnership.partners as any[], gain: r.partnership.k.line10 ?? 0, u: r.partnership.k.line9c ?? 0 }] : [])),
      ...sCorporations(t).flatMap((r) => ("corp" in r ? [{ c: r.corp as any, owners: r.corp.shareholders as any[], gain: r.corp.k.line9 ?? 0, u: r.corp.k.line8c ?? 0 }] : [])),
    ];
    for (const { c, owners, gain, u } of all) {
      const bs = c.form8825?.buildingSale;
      const k = t.k1s![c.k1Index];
      const at = `seed ${t.seed} ${c.name}`;
      if (!bs) {
        assert.ok(!k.section1231Gain && !gain, `${at}: no sale, no § 1231 gain`);
        continue;
      }
      entities++;
      // Form 4797: the building's gain is price less adjusted basis; all straight-line, so no § 1250 recapture.
      assert.equal(bs.buildingGain, r2(bs.buildingPrice - (bs.building - bs.depreciation)), `${at}: line 24`);
      assert.equal(bs.landGain, r2(bs.landPrice - bs.land), `${at}: land, line 2 (g)`);
      assert.equal(bs.gain, r2(bs.buildingGain + bs.landGain), `${at}: line 7`);
      if (bs.gain < 0) {
        losses++;
        assert.ok(bs.buildingGain < 0 && bs.landGain < 0, `${at}: building and land both sold at a loss`);
        assert.equal(bs.unrecaptured, 0, `${at}: no unrecaptured § 1250 gain`);
        assert.equal(k.unrecaptured1250Gain, undefined, at);
      } else {
        assert.ok(bs.buildingGain > 0 && bs.landGain > 0, `${at}: sold at a gain`);
        assert.equal(bs.unrecaptured, Math.min(bs.depreciation, bs.buildingGain), `${at}: unrecaptured § 1250 gain`);
      }
      assert.ok(bs.currentDepreciation > 0 && bs.currentDepreciation < bs.depreciation, at);
      const p = c.form8825.properties[bs.property];
      assert.ok(p.sold && !p.bought && p.mortgage === 0 && p.interest === 0, `${at}: the sold property`);
      assert.equal(p.depreciation, bs.currentDepreciation, `${at}: Form 8825 line 14`);
      // Schedule K is the K-1s' sum, and each K-1 the owner's share.
      assert.equal(gain, bs.gain, `${at}: Schedule K net § 1231 gain`);
      assert.equal(u, bs.unrecaptured, `${at}: Schedule K unrecaptured § 1250 gain`);
      assert.ok(Math.abs(sum(owners.map((o) => o.k1.section1231Gain ?? 0)) - gain) <= 0.01 * owners.length, `${at}: K-1s add up`);
      const mine = owners.find((o) => o.household)!.k1;
      assert.equal(mine.section1231Gain, k.section1231Gain, `${at}: the 1040 packet's K-1 is the entity's`);
      assert.equal(mine.unrecaptured1250Gain ?? 0, k.unrecaptured1250Gain ?? 0, at);
      // Every owner's capital account (or the household's stock basis) absorbs a loss.
      if (bs.gain < 0) for (const o of owners) if (o.k1.capitalAccount) assert.ok(o.k1.capitalAccount.ending >= 0, `${at}: capital account`);
      assert.ok(Math.abs(k.section1231Gain! - r2(gain * k.ownershipPct / 100)) <= 0.01, `${at}: household share`);
    }
  }
  assert.ok(entities >= 5 && losses >= 1, `${entities} entities with a building sale, ${losses} at a loss`);
});

test("the 1040: K-1 § 1231 gains reach Form 4797 line 7, Schedule D lines 11 and 19, and the tax worksheet", () => {
  let n = 0, l = 0;
  for (const t of HOUSEHOLDS) {
    const gains = (t.k1s ?? []).filter((k) => k.section1231Gain);
    const r = computeReturn(t);
    const f = r.capital.form4797, d = r.capital.scheduleD;
    // A PTP sale's § 751 gain (line 10) is also part of lines 17 and 18b (tests/unit/ptp-sale.test.ts).
    const l10 = r2((f?.line10 ?? []).reduce((a, x) => a + x.gain, 0));
    if (!gains.length) { assert.ok(!f || (!f.rows.length && l10), `seed ${t.seed}`); continue; }
    const at = `seed ${t.seed}`;
    assert.ok(f, at);
    assert.equal(f.rows.length, gains.length, `${at}: one line 2 row per K-1`);
    // These households' passive losses are all allowed (no Form 8582 carryforward), so line 2 is the K-1s.
    if (!r.form8582?.unallowedCarryforward) assert.equal(f.line7, sum(gains.map((k) => k.section1231Gain!)), `${at}: line 7`);
    if (f.line7 < 0) {
      l++;
      assert.deepEqual([f.line11, f.line17, f.line18b], [-f.line7, r2(f.line7 + l10), r2(f.line7 + l10)], `${at}: lines 11, 17 and 18b`);
      assert.equal(r.schedule1.otherGains, r2(f.line7 + l10), `${at}: Schedule 1 line 4`);
      assert.equal(d?.line11 ?? 0, 0, `${at}: nothing on Schedule D line 11`);
      continue;
    }
    // Prior years' nonrecaptured § 1231 losses (line 8) make that much of the gain ordinary (lines 12, 17, 18b).
    const lb = sum((t.nonrecaptured1231Losses ?? []).map((x) => x.loss));
    const l8 = Math.min(lb, f.line7);
    if (lb) {
      assert.deepEqual([f.line8, f.line9, f.line12, f.line17, f.line18b], [l8, r2(f.line7 - l8), l8, r2(l8 + l10), r2(l8 + l10)], `${at}: lines 8, 9, 12, 17 and 18b`);
      assert.equal(r.schedule1.otherGains, r2(l8 + l10), `${at}: Schedule 1 line 4`);
    } else assert.equal(r.schedule1.otherGains, l10, at);
    if (f.line7 - l8 <= 0) { assert.equal(d?.line11 ?? 0, 0, `${at}: all of it ordinary`); continue; }
    n++;
    assert.ok(d, at);
    assert.equal(d.line11, r2(f.line7 - l8), `${at}: Schedule D line 11`);
    assert.equal(d.line15, r2(d.line8a.gain + d.line8b.gain + d.line9.gain + d.line10.gain + d.line11 + d.line12 + d.line13 + d.line14), `${at}: line 15`);
    const w = d.unrecaptured1250;
    if (d.bothGains) {
      assert.ok(w, `${at}: the worksheet`);
      assert.equal(w.line5, sum(gains.map((k) => k.unrecaptured1250Gain ?? 0)), `${at}: worksheet line 5`);
      assert.equal(w.line7, Math.min(w.line6, f.line7), `${at}: worksheet line 7`);
      assert.equal(w.line8, f.line8 ?? 0, `${at}: worksheet line 8 is Form 4797 line 8`);
      assert.equal(w.line9, Math.max(0, r2(w.line7 - w.line8)), `${at}: worksheet line 9`);
      assert.equal(d.line19, w.line18, `${at}: Schedule D line 19`);
      assert.ok(d.line19 >= 0 && d.line19 <= r2(w.line5 + w.line10), at);
    } else assert.equal(d.line19, 0, at);
    const s = r.worksheets.scheduleDTax;
    if (d.line19 > 0 && r.taxableIncome > 0) {
      assert.ok(s, `${at}: Schedule D Tax Worksheet`);
      assert.equal(s.line11, d.line19, at);
      assert.ok(s.line47 <= s.line46, at);
      assert.equal(r.worksheets.qdcg, undefined, `${at}: not the Qualified Dividends worksheet too`);
      const p3 = r.form6251.partIII;
      if (p3) assert.equal(p3.l14, d.line19, `${at}: Form 6251 line 14`);
    }
  }
  assert.ok(n >= 10 && l >= 1, `${n} households with a net K-1 § 1231 gain, ${l} with a net loss`);
});

test("passive K-1 rental losses are freed by the same activity's § 1231 gain (Form 8582)", () => {
  let n = 0;
  for (const t of HOUSEHOLDS) {
    const r = computeReturn(t);
    if (!r.k1 || !r.form8582) continue;
    const offset = r.scheduleE?.columns.length ?? 0;
    r.k1.activities.forEach((a, j) => {
      const g = t.k1s![a.k1].section1231Gain ?? 0;
      if (a.kind !== "rental" || a.cls === "nonpassive" || !g) return;
      const act = r.form8582!.activities[offset + j];
      n++;
      assert.equal(act.net, r2(a.net + g), `seed ${t.seed} activity ${j}`);
      if (a.net < 0 && g >= -a.net) assert.equal(act.unallowed, 0, `seed ${t.seed}: a gain at least the loss frees it`);
      if (g < 0 && !act.unallowed) assert.equal(r.capital.form4797!.rows.find((x) => x.k1 === a.k1)!.gain, g, `seed ${t.seed}: all of the loss on Form 4797`);
    });
  }
  assert.ok(n >= 3, `${n} passive rental activities with a gain`);
});

// Single, 2025: $500,000 taxable, $200,000 net long-term gain (Schedule D lines 15 and 16), $80,000 of it
// unrecaptured § 1250 gain. Hand-worked from the 2025 Schedule D instructions.
const SINGLE = { taxYear: 2025, filingStatus: "Single" } as unknown as FakeTaxpayer;
const SCHD = { line15: 200_000, line16: 200_000, line19: 80_000 };

test("Schedule D Tax Worksheet: unrecaptured § 1250 gain at 25%, the rest at 15%", () => {
  const w = scheduleDTaxWorksheet(500_000, 0, undefined, SCHD, SINGLE, cents);
  const expect: Record<string, number> = {
    line7: 200_000, line9: 200_000, line10: 200_000, line11: 80_000, line12: 80_000, line13: 120_000, line14: 380_000,
    line15: 48_350, line16: 48_350, line17: 48_350, line18: 300_000, line19: 197_300, line20: 197_300, line21: 300_000, line22: 0,
    line23: 120_000, line25: 120_000, line27: 500_000, line28: 300_000, line29: 200_000, line30: 120_000, line31: 18_000, line32: 120_000,
    line33: 0, line34: 0, line35: 80_000, line36: 500_000, line37: 500_000, line38: 0, line39: 80_000, line40: 20_000,
    // 2025 single brackets on $300,000: 1,192.50 + 4,386 + 12,072.50 + 22,548 + 17,032 + 17,316.25.
    line44: 74_547.25, line45: 112_547.25,
  };
  for (const [k, v] of Object.entries(expect)) assert.equal(w[k as keyof typeof w], v, k);
  assert.equal(w.line47, Math.min(112_547.25, w.line46!));
});

test("Form 6251 Part III: Schedule D line 19 taxed at 25% (lines 35-37)", () => {
  const f = form6251(SINGLE, {
    agi: 515_750, totalDeductions: 15_750, isoAdjustment: 0, seniorDeduction: 0, itemizes: false, scheduleALine7: 0, standardDeduction: 15_750,
    taxableIncome: 500_000, qualifiedDividends: 0, netCapitalGain: 200_000, regularTax: 112_547.25, excessAptc: 0, R: cents,
    scheduleD: { line19: 80_000, line10: 200_000, line13: 120_000, line14: 380_000, line21: 300_000 },
  });
  assert.equal(f.line6, 427_650);   // $515,750 less the $88,100 exemption
  const p = f.partIII!;
  assert.deepEqual([p.l13, p.l14, p.l15, p.l16, p.l17], [120_000, 80_000, 200_000, 200_000, 227_650]);
  assert.deepEqual([p.l20, p.l21, p.l22, p.l24, p.l27, p.l30, p.l31, p.l32, p.l33], [380_000, 0, 120_000, 120_000, 300_000, 120_000, 18_000, 120_000, 0]);
  assert.deepEqual([p.l35, p.l36, p.l37], [347_650, 80_000, 20_000]);
  assert.equal(p.l18, 59_189);   // 26% of $227,650
  assert.equal(p.l38, 97_189);
});

test("Form 8582 Part IX: an activity's unallowed loss shared between Schedule E and Form 4797", () => {
  // Rental loss $30,000 on Schedule E and a $10,000 § 1231 loss on Form 4797; $24,000 of the $40,000 is
  // unallowed. Ratios 0.75 and 0.25: $18,000 and $6,000 unallowed, $12,000 and $4,000 allowed.
  const rows = splitAcrossForms([{ form: "Sch E, line 28", net: -30_000 }, { form: "Form 4797, line 2", net: -10_000 }], 24_000, cents);
  assert.deepEqual(rows.map((r) => [r.loss, r.income, r.net, r.ratio, r.unallowed, r.allowed]), [
    [30_000, 0, 30_000, 0.75, 18_000, 12_000],
    [10_000, 0, 10_000, 0.25, 6_000, 4_000],
  ]);
  // A gain on one form: all of the unallowed loss stays with the other (the § 1231 gain freed part of it).
  const gain = splitAcrossForms([{ form: "Sch E, line 28", net: -30_000 }, { form: "Form 4797, line 2", net: 12_000 }], 10_000, cents);
  assert.deepEqual(gain.map((r) => [r.net, r.unallowed, r.allowed]), [[30_000, 10_000, 20_000], [0, 0, 0]]);
  // Thirds: the last form takes the rounding, and the unallowed amounts add up.
  const thirds = splitAcrossForms([{ form: "A", net: -100 }, { form: "B", net: -200 }], 100, cents);
  assert.deepEqual(thirds.map((r) => r.unallowed), [33.33, 66.67]);
});

test("a passive rental's § 1231 loss over its limit: Part IX on Form 8582, the allowed part on Form 4797", () => {
  // Take a household whose K-1 rental (passive) sold a building at a loss, with no special allowance, and give it
  // one other passive K-1 with income of half that activity's loss: half the loss is allowed, split by Part IX.
  let checked = 0;
  for (const base of HOUSEHOLDS.concat(Array.from({ length: 160 }, (_, i) => make(1 + i, 2025)))) {
    const i = (base.k1s ?? []).findIndex((k) => (k.section1231Gain ?? 0) < 0 && k.rentalRealEstate < 0);
    if (i < 0) continue;
    const k = { ...base.k1s![i], materialParticipation: false, activeParticipation: false };
    const half = r2(-(k.rentalRealEstate + k.section1231Gain!) / 2);
    const other = { ...k, entityName: "Other Rental LP", rentalRealEstate: half, section1231Gain: undefined, unrecaptured1250Gain: undefined };
    const t = { ...base, k1s: [k, other], rentals: [], seed: base.seed } as FakeTaxpayer;
    const r = computeReturn(t);
    const f = r.form8582;
    if (!f?.partIX?.length) continue;
    checked++;
    const ix = f.partIX[0].rows;
    const s = r2(-k.section1231Gain!), loss = r2(-k.rentalRealEstate);
    assert.deepEqual(ix.map((x) => x.net), [loss, s], `seed ${base.seed}: lines 1c`);
    const act = f.activities[f.partIX[0].activity];
    assert.equal(r2(ix[0].unallowed + ix[1].unallowed), act.unallowed, "column (d) total is Part VII's");
    // Only the allowed part reaches Form 4797 (none of it, when the whole activity loss is unallowed).
    assert.equal(r.capital.form4797?.rows[0].gain ?? 0, r2(-ix[1].allowed) + 0, "Form 4797 line 2 is the allowed part");
    assert.equal(r.schedule1.otherGains, r2(-ix[1].allowed) + 0, "Schedule 1 line 4");
    assert.equal(r2(ix[0].allowed + ix[1].allowed), act.allowed, "column (e) total is Part VIII's");
    assert.ok(Math.abs(act.allowed - half) <= 0.01 && ix[1].allowed > 0, "half allowed, some of it on Form 4797");
    break;
  }
  assert.equal(checked, 1, "a household to try it on");
});

test("Form 4797 line 8: prior years' § 1231 losses make part of this year's gain ordinary", () => {
  // A $50,000 net § 1231 gain ($20,000 of it unrecaptured § 1250 gain) and $30,000 of nonrecaptured losses:
  // line 8 $30,000 and line 12 $30,000 (ordinary, Schedule 1 line 4); line 9 $20,000 to Schedule D line 11. The
  // worksheet takes line 8 out of the 25% gain first: line 7 $20,000, line 9 zero, so Schedule D line 19 is zero.
  const t = { taxYear: 2025, filingStatus: "Single", capitalSales: [] } as unknown as FakeTaxpayer;
  const gains = { shortTerm: 0, longTerm: 0, section1231: [{ k1: 0, description: "Example LP K-1", gain: 50_000 }], unrecaptured1250: 20_000 };
  const c = computeCapital(t, 0, cents, { ...gains, lookback: [{ year: 2024, loss: 30_000 }] });
  const f = c.form4797!;
  assert.deepEqual([f.line7, f.line8, f.line9, f.line12, f.line17, f.line18b], [50_000, 30_000, 20_000, 30_000, 30_000, 30_000]);
  assert.equal(c.scheduleD!.line11, 20_000);
  assert.equal(c.capitalGain, 20_000);
  const w = c.scheduleD!.unrecaptured1250!;
  assert.deepEqual([w.line7, w.line8, w.line9, w.line18], [20_000, 30_000, 0, 0]);
  assert.equal(c.scheduleD!.line19, 0);
  // Losses of more than the gain: all of it ordinary, and no Schedule D for it.
  const all = computeCapital(t, 0, cents, { ...gains, lookback: [{ year: 2024, loss: 80_000 }] });
  assert.deepEqual([all.form4797!.line8, all.form4797!.line9, all.form4797!.line18b], [50_000, 0, 50_000]);
  assert.equal(all.scheduleD, undefined);
  assert.equal(all.capitalGain, 0);
  // None: lines 8, 9 and 12 stay empty, and the gain is Schedule D's.
  const none = computeCapital(t, 0, cents, gains);
  assert.equal(none.form4797!.line8, undefined);
  assert.equal(none.scheduleD!.line11, 50_000);
});

// A household with one rental K-1 that sold a building, a real estate professional who materially participates
// (the rental isn't passive), with the K-1's box 2 result and § 1231 amount set by the test.
const REPRO_BASE = HOUSEHOLDS.find((t) => (t.k1s ?? []).some((k) => k.section1231Gain && k.rentalRealEstate))!;
const reProWith = (r: number, s: number, rePro = true) => {
  const k = { ...REPRO_BASE.k1s!.find((x) => x.section1231Gain && x.rentalRealEstate)!, rentalRealEstate: r, section1231Gain: s, unrecaptured1250Gain: undefined, materialParticipation: true };
  return computeReturn({ ...REPRO_BASE, k1s: [k], rentals: [], realEstateProfessional: rePro, nonrecaptured1231Losses: undefined } as FakeTaxpayer);
};

test("Form 8582 modified AGI: a real estate professional's rental counts as one activity, box 2 and § 1231 together", () => {
  const magi = (r: number, s: number) => reProWith(r, s).form8582!.modifiedAgi;
  // An overall loss is left out, whatever its parts.
  assert.equal(magi(-20_000, -5_000), magi(-20_000, -1_000), "overall loss: the § 1231 loss doesn't count");
  assert.equal(magi(10_000, -30_000), magi(-20_000, -1_000), "overall loss: box 2 income doesn't count either");
  assert.equal(magi(-20_000, 5_000), magi(-20_000, -1_000), "overall loss: nor a § 1231 gain");
  // Overall income counts, net.
  assert.equal(r2(magi(20_000, -5_000) - magi(20_000, -1_000)), -4_000, "overall income: net of the § 1231 loss");
  assert.equal(r2(magi(-5_000, 20_000) - magi(-1_000, 20_000)), -4_000, "overall income: net of the box 2 loss");
});

test("Form 8582 modified AGI counts a § 1231 gain that prior-year losses make ordinary (Schedule 1 line 4)", () => {
  const t = HOUSEHOLDS.find((x) => (x.k1s ?? []).reduce((a, k) => a + (k.section1231Gain ?? 0), 0) > 0 && x.k1s!.some((k) => k.rentalRealEstate))!;
  const without = computeReturn({ ...t, nonrecaptured1231Losses: undefined } as FakeTaxpayer);
  const withLb = computeReturn({ ...t, nonrecaptured1231Losses: [{ year: t.taxYear - 1, loss: 1_000_000 }] } as FakeTaxpayer);
  assert.ok(withLb.schedule1.otherGains > 0, "some of the gain is ordinary");
  assert.equal(withLb.form8582!.modifiedAgi, without.form8582!.modifiedAgi, "the same income either way");
});

test("Form 8960 line 5b: a real estate professional's rental's § 1231 gain or loss isn't net investment income", () => {
  for (const s of [-15_000, 15_000]) {
    const r = reProWith(20_000, s), f = r.form8960;
    assert.equal(f.line5a, r2(r.capitalGain + r.schedule1.otherGains), `${s}: line 5a`);
    assert.equal(f.line5b, -s, `${s}: line 5b takes it back out`);
    assert.equal(f.line5d, r2(f.line5a + f.line5b), `${s}: line 5d`);
    // A passive rental keeps it in.
    assert.equal(reProWith(20_000, s, false).form8960.line5b, 0, `${s}: passive`);
  }
});

test("§ 1231 lookback by year: oldest first, the oldest year's rest expires, this year's loss carries", () => {
  // 2025: losses from 2020 ($10,000), 2022 ($15,000) and 2024 ($5,000); a $12,000 gain recaptures 2020 and $2,000
  // of 2022. 2020 is used up, so nothing expires; $13,000 of 2022 and $5,000 of 2024 carry to 2026. A 2019 loss
  // is outside the window and doesn't count.
  const losses = [{ year: 2024, loss: 5_000 }, { year: 2020, loss: 10_000 }, { year: 2022, loss: 15_000 }, { year: 2019, loss: 9_000 }];
  const a = section1231Lookback(2025, losses, 12_000, cents)!;
  assert.deepEqual(a.rows.map((x) => [x.year, x.recaptured, x.left]), [[2020, 10_000, 0], [2022, 2_000, 13_000], [2024, 0, 5_000]]);
  assert.equal(a.line8, 12_000);
  assert.equal(a.expired, 0);
  assert.deepEqual(a.carryforward, [{ year: 2022, loss: 13_000 }, { year: 2024, loss: 5_000 }]);
  // A $4,000 gain: $6,000 of 2020 is left, and expires (2020 is more than four years before 2026).
  const b = section1231Lookback(2025, losses, 4_000, cents)!;
  assert.equal(b.expired, 6_000);
  assert.equal(b.carryforwardTotal, 20_000);
  // A $3,000 net loss this year: nothing recaptured, 2020's $10,000 expires, and the 2025 loss joins the rest.
  const c = section1231Lookback(2025, losses, -3_000, cents)!;
  assert.deepEqual([c.line8, c.expired, c.currentLoss], [0, 10_000, 3_000]);
  assert.deepEqual(c.carryforward.map((x) => x.year), [2022, 2024, 2025]);
  assert.equal(c.carryforwardTotal, 23_000);
  // No prior losses and a gain: nothing.
  assert.equal(section1231Lookback(2025, [], 5_000, cents), undefined);
});

test("QBI: ordinary § 1231 amounts are the K-1 trade or business's (recaptured gain, or a net loss)", () => {
  // Shares of line 8 over the gains: $30,000 and $10,000 gains, a $5,000 loss; line 7 $35,000, line 8 $7,000.
  const f = { rows: [{ k1: 0, description: "A", gain: 30_000 }, { k1: 1, description: "B", gain: 10_000 }, { k1: 2, description: "C", gain: -5_000 }], line7: 35_000, line8: 7_000 };
  assert.deepEqual([...ordinary1231(f, cents)], [[0, 5_250], [1, 1_750]]);
  assert.deepEqual([...ordinary1231({ ...f, line8: undefined }, cents)], [], "no line 8: all capital");
  assert.deepEqual([...ordinary1231({ ...f, line7: -2_000, rows: f.rows.map((x) => ({ ...x, gain: -x.gain })) }, cents)], [[0, -30_000], [1, -10_000], [2, 5_000]], "a net loss: every row");

  // A real estate professional's rental K-1 with a § 199A statement (box 2 $20,000), so nothing is passive.
  const withQbi = (s: number, lookback?: number) => {
    const k = { ...REPRO_BASE.k1s!.find((x) => x.section1231Gain && x.rentalRealEstate)!, ordinaryIncome: 0, rentalRealEstate: 20_000, section1231Gain: s,
      unrecaptured1250Gain: undefined, materialParticipation: true, qbi: { qbi: 20_000, w2Wages: 0, ubia: 0, sstb: false } };
    const t = { ...REPRO_BASE, k1s: [k], rentals: [], realEstateProfessional: true,
      nonrecaptured1231Losses: lookback ? [{ year: REPRO_BASE.taxYear - 1, loss: lookback }] : undefined } as FakeTaxpayer;
    const r = computeReturn(t);
    return (r.form8995?.rows ?? []).find((x) => x.source.kind === "k1")?.qbi;
  };
  assert.equal(withQbi(50_000), 20_000, "a gain that's all capital isn't QBI");
  assert.equal(withQbi(50_000, 30_000), 50_000, "the $30,000 line 8 recaptures is");
  assert.equal(withQbi(-8_000), 12_000, "a net § 1231 loss reduces it");
});
