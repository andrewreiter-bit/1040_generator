/**
 * src/faker/topics.ts — named features a household or its return can have, for `npm run generate --topic`:
 * the seeds a profile gives for something no profile spec can ask for (a PTP sale, a self-rental, § 1231 gain on a
 * K-1). Checked on the finished household and return, so anything a profile draws counts. Each is a test of what's
 * there, not a promise of how often: most K-1 topics need the k1_investor profile (10–25 K-1s).
 */
import type { FakeTaxpayer } from "./taxpayer";
import type { computeReturn } from "../tax/compute";

type Return = ReturnType<typeof computeReturn>;
interface Topic { description: string; test: (t: FakeTaxpayer, r: Return) => boolean }

const k1 = (t: FakeTaxpayer) => t.k1s ?? [];
const ptpCapital = (s: NonNullable<FakeTaxpayer["k1s"]>[number]["ptpSale"]) => (s ? s.proceeds - s.adjustedBasis - s.section751Gain : 0);

export const TOPICS: Record<string, Topic> = {
  ptp: { description: "A publicly traded partnership K-1 (§ 469(k))", test: (t) => k1(t).some((k) => k.ptp) },
  ptpSale: { description: "PTP units sold: § 751 gain on Form 4797 line 10, the rest on Form 8949 (code B)", test: (t) => k1(t).some((k) => k.ptpSale) },
  ptpEntireSale: { description: "Every unit of a PTP sold (final K-1; § 469(g) frees its losses)", test: (t) => k1(t).some((k) => k.ptpSale?.entire) },
  ptpCapitalLoss: { description: "PTP units sold at a capital loss", test: (t) => k1(t).some((k) => ptpCapital(k.ptpSale) < 0) },
  ptpPriorYearLoss: { description: "A PTP with suspended losses from earlier years", test: (t) => k1(t).some((k) => (k.priorYearPtpLoss ?? 0) > 0) },
  unrecaptured1250: { description: "Unrecaptured § 1250 gain on Schedule D line 19", test: (_t, r) => (r.capital.scheduleD?.line19 ?? 0) > 0 },
  section1231Gain: { description: "Net § 1231 gain on a K-1 (a building the entity sold)", test: (t) => k1(t).some((k) => (k.section1231Gain ?? 0) > 0) },
  section1231Loss: { description: "Net § 1231 loss on a K-1", test: (t) => k1(t).some((k) => (k.section1231Gain ?? 0) < 0) },
  selfRental: { description: "A rental leased to the household's own business (Schedule E code 7)", test: (t) => (t.rentals ?? []).some((p) => p.lessee) },
  reitDividends: { description: "§ 199A (qualified REIT) dividends", test: (t) => k1(t).some((k) => k.section199aDividends) || t.dividend1099s.some((d) => d.section199aDividends) },
  realEstateProfessional: { description: "A real estate professional (§ 469(c)(7))", test: (t) => !!t.realEstateProfessional },
  guaranteedPayments: { description: "K-1 guaranteed payments (1065 box 4)", test: (t) => k1(t).some((k) => k.guaranteedPayments) },
  form8582: { description: "Form 8582: passive activity losses to limit", test: (_t, r) => !!r.form8582 },
};
export type TopicName = keyof typeof TOPICS;

/** The topics a household and its return have. */
export const topicsOf = (t: FakeTaxpayer, r: Return): string[] => Object.entries(TOPICS).filter(([, x]) => x.test(t, r)).map(([k]) => k);
