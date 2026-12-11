/**
 * Real estate professionals (§ 469(c)(7)) drawn with the K-1s (src/faker/k1.ts addRealEstateProfessional), and what
 * the 1040 does with them: their materially participated rental K-1s aren't passive (no Form 8582 activity, not net
 * investment income), and Schedule E line 43 reports those rentals' net.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProfile } from "../../src/faker/profiles";
import { computeReturn } from "../../src/tax/compute";
import { includedK1s, k1Activities } from "../../src/tax/k1";
import { getFieldMap } from "../../src/fieldmaps";

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));
const make = loadProfile("k1_investor");
const ALL = Array.from({ length: 200 }, (_, i) => make(i + 1, 2025));
const REPS = ALL.filter((t) => t.realEstateProfessional);

test("real estate professionals: about 5% of k1_investor households, each with a rental they materially participate in", () => {
  assert.ok(REPS.length >= 6 && REPS.length <= 20, `${REPS.length} of 200`);
  for (const t of REPS) {
    const who = t.occupation === "Real estate investor" ? "primary" : t.spouseOccupation === "Real estate investor" ? "spouse" : undefined;
    assert.ok(who, `seed ${t.seed}: occupation`);
    assert.ok(who === "primary" || t.filingStatus === "MFJ", `seed ${t.seed}`);
    const mine = (t.k1s ?? []).filter((k) => (k.owner ?? "primary") === who);
    assert.ok(mine.some((k) => k.rentalRealEstate && k.materialParticipation), `seed ${t.seed}: a materially participated rental`);
    // Their only wages besides their own rental entities' are a part-time job's.
    const rentalEins = new Set(mine.filter((k) => k.rentalRealEstate).map((k) => k.ein));
    const outside = sum((t.w2Records ?? []).filter((w) => (w.employee ?? "primary") === who && !rentalEins.has(w.employerEin)).map((w) => w.wages));
    assert.ok(outside < 40_000, `seed ${t.seed}: outside wages ${outside}`);
  }
  // The draw is the household's own: a household with no candidate never is one.
  assert.ok(ALL.filter((t) => !t.realEstateProfessional).some((t) => (t.k1s ?? []).some((k) => k.rentalRealEstate && k.materialParticipation)));
});

test("real estate professionals: materially participated rental K-1s are nonpassive, and their net is Schedule E line 43", () => {
  const map = getFieldMap("f1040se", 2025)!;
  const line43 = Object.values(map.fields).find((f) => f.key === "line43")!;
  for (const t of REPS) {
    const r = computeReturn(t), at = `seed ${t.seed}`;
    const k1s = includedK1s(t);
    const mp = k1s.filter((k) => k.rentalRealEstate && k.materialParticipation);
    const partI = (r.scheduleE?.columns ?? []).filter((c) => c.property.materialParticipation).map((c) => c.net);
    assert.equal(r.scheduleELine43, sum([...partI, ...mp.map((k) => k.rentalRealEstate)]), `${at}: line 43`);
    assert.equal(String(line43.value!(t)).replace(/,/g, ""), r.scheduleELine43!.toFixed(2), `${at}: printed`);
    // Their rental activities are nonpassive (off Form 8582), and so not net investment income.
    const acts = k1Activities(t, k1s).filter((a) => a.kind === "rental");
    for (const k of mp) assert.ok(acts.filter((a) => k1s[a.k1] === k).every((a) => a.cls === "nonpassive"), `${at}: ${k.entityName} not passive`);
  }
  // A household that isn't one has no line 43.
  assert.ok(ALL.filter((t) => !t.realEstateProfessional).slice(0, 20).every((t) => computeReturn(t).scheduleELine43 === undefined));
});
