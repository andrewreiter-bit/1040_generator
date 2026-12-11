/**
 * Section 199A dividends (Form 1099-DIV box 5): qualified REIT dividends, from REITs or the mutual funds and ETFs
 * that hold them (Form 8995 line 6 / Form 8995-A line 28). Drawn AFTER every other draw, each payer from its own
 * seeded stream, so seeds keep their households; a payer already drawn is left alone, so profiles that add
 * brokerage accounts later (addTrades) call this again at their end.
 *
 *   About 45% of payers report box 5: 15–70% of their nonqualified ordinary dividends (box 1a less 1b). Box 5 is
 *   part of box 1a and never part of 1b: a section 199A dividend isn't a qualified dividend under § 1(h)(11).
 *   The 45-day holding period is taken as met: what box 5 reports is qualified.
 */
import { Faker, en } from "@faker-js/faker";
import { FakeTaxpayer } from "./taxpayer";

const round2 = (n: number) => Math.round(n * 100) / 100;

export function addSection199aDividends(t: FakeTaxpayer): void {
  t.dividend1099s.forEach((d, i) => {
    if (d.section199aDividends !== undefined) return;
    const f = new Faker({ locale: [en] });
    f.seed(t.seed * 7919 + 557 + 37 * i);
    const nonqualified = round2(d.ordinaryDividends - d.qualifiedDividends);
    const box5 = f.datatype.boolean({ probability: 0.45 }) && nonqualified > 0
      ? round2(nonqualified * f.number.float({ min: 0.15, max: 0.7, fractionDigits: 3 }))
      : 0;
    d.section199aDividends = box5;
  });
}
