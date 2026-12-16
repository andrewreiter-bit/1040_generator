/**
 * PTP unit sales: about 25% of the household's PTP K-1s (src/faker/k1.ts addPtps) sold units during the year, half
 * of them every unit. Its own seeded stream, drawn right after the PTPs.
 *
 * The K-1's sales schedule (`ptpSale`) gives the units, dates, proceeds, the partner's cost, the units' adjusted basis
 * (their share of the partner's capital before the sale: cost plus income less losses and distributions since) and
 * the ordinary gain under § 751(a) (box 20 code AB, mostly depreciation recapture). The broker's Form 1099-B is a
 * covered, long-term sale reporting the cost as basis, so Form 8949 corrects it in column (g) with code B: the
 * capital gain is proceeds − adjusted basis − § 751 gain. Liabilities relieved add to both the amount realized and the
 * basis, so they're left out of both, as PTP sales schedules do.
 *
 * A partial sale's gain is drawn to cover the PTP's suspended losses (§ 751 gain at least the prior-year loss plus
 * any current loss, and the capital gain never negative), so every loss is allowed against the PTP's own income and
 * gain. A partial sale at a capital loss (a passive loss, partly suspended) and one whose gain frees only part of the
 * losses aren't drawn. About 40% of entire dispositions are at a loss instead (their own stream, keyed on the seed
 * and the EIN, so the other draws don't move): the § 751 recapture as drawn, with no floor, and the units sold for
 * less than their adjusted basis plus that gain, a capital loss. Selling every unit frees every loss (§ 469(g)),
 * so the PTP may end with an overall loss.
 *
 * About half the sales at a capital gain report part of it (5–30%) as unrecaptured § 1250 gain: the partner's share
 * of what the PTP's buildings would give on a sale (Reg. 1.1(h)-1(b)(3)), drawn from the same per-K-1 stream.
 *
 * The K-1 changes with the sale: item L's "other decrease" is the capital of the units sold, items J and K drop by
 * the fraction sold (to zero when every unit is sold), and selling every unit makes it the final K-1.
 */
import { Faker, en } from "@faker-js/faker";
import { CapitalAssetSale, FakeTaxpayer } from "./taxpayer";
import { fakeEin } from "./tin";

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const money = (f: Faker, min: number, max: number) => round2(f.number.float({ min, max, fractionDigits: 2 }));
const date = (f: Faker, year: number, months: [number, number]) =>
  `${String(f.number.int({ min: months[0], max: months[1] })).padStart(2, "0")}/${String(f.number.int({ min: 1, max: 28 })).padStart(2, "0")}/${year}`;

const capitalOf = (s: CapitalAssetSale) => round2(s.proceeds - s.ptp!.adjustedBasis - s.ptp!.section751Gain);

/**
 * Draws the sales, and keeps every K-1's sales schedule linked to exactly one 1099-B sale whatever ran before: a
 * profile may draw the K-1s again (the same PTPs, from their own stream), or replace the brokerage sales afterwards
 * (addTrades), so this may run more than once. A sale whose K-1 is gone (or a second one for the same K-1) is
 * dropped; a K-1 whose sale is gone gets it back from its schedule. Every PTP K-1 takes the same draws each time, so
 * a second run draws what the first did.
 */
export function addPtpSales(t: FakeTaxpayer): void {
  const ks = t.k1s ?? [];
  const bump = (by: number) => { if (t.capitalGains != null) t.capitalGains = round2(t.capitalGains + by); };
  const linked = new Set<string>();
  if (t.capitalSales?.some((s) => s.ptp)) t.capitalSales = t.capitalSales.filter((s) => {
    if (!s.ptp) return true;
    if (ks.some((k) => k.ptpSale && k.ein === s.ptp!.ein) && !linked.has(s.ptp.ein)) { linked.add(s.ptp.ein); return true; }
    bump(-capitalOf(s));   // a profile that keeps the net of its sales counted it
    return false;
  });
  const ptps = ks.filter((k) => k.ptp && k.capitalAccount);
  // A household with only a bare net capital gain (no itemized sales) would lose it once a sale is listed.
  if (!ptps.length || (t.capitalGains != null && !t.capitalSales?.length)) return;
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 619);
  for (const k of ptps) {
    // The same draws for every PTP K-1, sold or not.
    const d = {
      go: f.datatype.boolean({ probability: 0.25 }), entire: f.datatype.boolean({ probability: 0.5 }), unitsHeld: f.number.int({ min: 200, max: 4000 }),
      part: f.number.float({ min: 0.2, max: 0.7, fractionDigits: 3 }), markup: f.number.float({ min: 1.25, max: 2.2, fractionDigits: 3 }),
      recapture: f.number.float({ min: 0.5, max: 0.95, fractionDigits: 3 }), cushion: money(f, 100, 800),
      price: f.number.float({ min: 0.75, max: 1.35, fractionDigits: 3 }), floor: money(f, 50, 500),
      dateAcquired: date(f, f.number.int({ min: t.taxYear - 10, max: t.taxYear - 2 }), [1, 12]), dateSold: date(f, t.taxYear, [2, 11]),
      brokerName: `${f.person.lastName()} Securities LLC`, brokerTin: fakeEin(f),
      account: `${f.string.alpha({ length: 3, casing: "upper" })}${f.number.int({ min: 1, max: 9 })}-${f.number.int({ min: 100000, max: 999999 })}`,
      cusip: f.string.alphanumeric({ length: 9, casing: "upper" }),
    };
    if (!k.ptpSale) {
      if (!d.go) continue;
      const unitsSold = d.entire ? d.unitsHeld : Math.max(1, Math.round(d.unitsHeld * d.part));
      const fraction = unitsSold / d.unitsHeld;
      const ca = k.capitalAccount!;
      const before = round2(ca.beginning + ca.contributed + ca.currentYear - ca.withdrawals);
      const adjustedBasis = d.entire ? before : round2(before * fraction);
      const cost = round2(adjustedBasis * d.markup);
      const losses = round2((k.priorYearPtpLoss ?? 0) + Math.max(0, -k.ordinaryIncome));
      const recapture = Math.max(0, round2((cost - adjustedBasis) * d.recapture));
      const lf = new Faker({ locale: [en] });
      lf.seed([t.seed, ...[...k.ein].map((c) => c.charCodeAt(0))]);
      const atLoss = d.entire && lf.datatype.boolean({ probability: 0.4 });
      // A price drop of 30–90% of what the units are worth to the partner (adjusted basis plus recapture).
      const capitalLoss = Math.max(money(lf, 300, 900), round2(Math.max(0, adjustedBasis + recapture) * lf.number.float({ min: 0.3, max: 0.9, fractionDigits: 3 })));
      const section751Gain = atLoss ? recapture : Math.max(recapture, round2(losses + d.cushion));
      const proceeds = atLoss ? Math.max(round2(adjustedBasis + section751Gain - capitalLoss), round2(d.floor))
        : Math.max(round2(cost * d.price), round2(adjustedBasis + section751Gain + d.floor));
      const has1250 = lf.datatype.boolean({ probability: 0.5 }), share1250 = lf.number.float({ min: 0.05, max: 0.3, fractionDigits: 3 });
      const capitalGain = round2(proceeds - adjustedBasis - section751Gain);
      const unrecaptured1250Gain = has1250 && capitalGain > 0 ? round2(capitalGain * share1250) : 0;
      k.ptpSale = { unitsHeld: d.unitsHeld, unitsSold, dateAcquired: d.dateAcquired, dateSold: d.dateSold, proceeds, cost, adjustedBasis, section751Gain, entire: d.entire,
        ...(unrecaptured1250Gain ? { unrecaptured1250Gain } : {}) };
      k.capitalAccount = { ...ca, other: -adjustedBasis, ending: round2(before - adjustedBasis) };
      k.ownershipPctEnding = d.entire ? 0 : Math.max(0.001, Math.round(k.ownershipPct * (1 - fraction) * 1000) / 1000);
      const L = k.liabilities ?? { nonrecourse: 0, qualifiedNonrecourse: 0, recourse: 0 };
      const keep = (x: number) => (d.entire ? 0 : round2(x * (1 - fraction)));
      k.liabilitiesEnding = { nonrecourse: keep(L.nonrecourse), qualifiedNonrecourse: keep(L.qualifiedNonrecourse), recourse: keep(L.recourse) };
      if (d.entire) k.finalK1 = true;
    } else if (linked.has(k.ein)) continue;

    // The 1099-B sale, from the schedule. The broker: one the owner already sells through, or a new one (on a
    // consolidated statement when the household's other brokers send those).
    const s = k.ptpSale!;
    const owner = k.owner === "spouse" ? "spouse" : "primary";
    const known = (t.capitalSales ?? []).find((x) => (x.owner ?? "primary") === owner && !x.ptp);
    const consolidated = known ? !!known.consolidated : (t.capitalSales ?? []).some((x) => x.consolidated);
    const sale: CapitalAssetSale = {
      owner, ...(known ? { brokerName: known.brokerName, brokerTin: known.brokerTin, ...(known.account ? { account: known.account } : {}) }
        : { brokerName: d.brokerName, brokerTin: d.brokerTin, account: d.account }), ...(consolidated ? { consolidated: true } : {}),
      description: `${s.unitsSold} UNITS ${k.entityName.toUpperCase()}`, cusip: d.cusip, quantity: s.unitsSold,
      dateAcquired: s.dateAcquired, dateSold: s.dateSold, proceeds: s.proceeds, costBasis: s.cost, reporting: "basisReported",
      ptp: { ein: k.ein, name: k.entityName, adjustedBasis: s.adjustedBasis, section751Gain: s.section751Gain },
    };
    t.capitalSales = [...(t.capitalSales ?? []), sale];
    linked.add(k.ein);
    bump(capitalOf(sale));   // a profile that keeps the net of its sales (addTrades) counts this one's capital gain too
  }
}
