/**
 * src/workpaper/plant.ts — planted issues in a Tax Workpaper Builder profile's client documents, the
 * document side of a combined answer key (src/workpaper/combined.ts; our own `--errors` are the return
 * side).
 *
 * Every issue is a trap whose correct handling is the return we already computed: the profile's
 * return_targets don't change and the skill's lines still tie, so the generated return stays the right
 * answer for the documents. Each is listed in the profile's `planted_issues`, with a `doc_ref` naming
 * the document IDs the skill's own checks use, so its findings for them are marked planted.
 *
 *   wrong-year-estimate  an extra federal estimated payment made in January of the tax year and applied
 *                        to the prior year (its fourth quarter); it stays off line 26
 *   corrected-form       a broker's original composite with a different 1099-DIV box 1b, and the
 *                        CORRECTED composite with the right one; line 3a uses the corrected form
 *   nec-vs-books         a customer's 1099-NEC reports more than the business's books show from them;
 *                        Schedule C reports the books' receipts
 *   contradicting-note   the client's handwritten note puts their wages from an employer at a figure
 *                        that isn't the W-2's; line 1a uses the W-2
 */
import { madeUpEin } from "./profile";

export const DOCUMENT_ISSUE_TYPES = ["wrong-year-estimate", "corrected-form", "nec-vs-books", "contradicting-note"] as const;
export type DocumentIssueType = (typeof DOCUMENT_ISSUE_TYPES)[number];
/** `2` → two different types that fit the household; `nec-vs-books,corrected-form` → those, where they fit. */
export type PlantSpec = { count: number } | { types: DocumentIssueType[] };

/** One planted document issue, as the combined answer key lists it. */
export interface DocumentIssue {
  id: string;                 // the profile's planted_issues id (PI-01, …)
  type: DocumentIssueType;
  document: string;           // where the reviewer sees it
  docRef: string;             // the skill's document IDs
  line: string;               // the return line it bears on
  expected: number;           // that line on the right return (ours)
  actual: number;             // that line if the trap is taken
  description: string;
  expectedAction: string;
}

export function parsePlant(value: string | number | undefined | null): PlantSpec | null {
  const v = String(value ?? "").trim();
  if (!v || v === "0" || v.toLowerCase() === "none") return null;
  if (/^\d+$/.test(v)) return { count: Math.min(parseInt(v, 10), DOCUMENT_ISSUE_TYPES.length) };
  const types = v.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const bad = types.filter((x) => !(DOCUMENT_ISSUE_TYPES as readonly string[]).includes(x));
  if (bad.length) throw new Error(`Unknown document issue type(s) ${bad.join(", ")}; use a number or any of ${DOCUMENT_ISSUE_TYPES.join(", ")}`);
  return { types: [...new Set(types)] as DocumentIssueType[] };
}

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const round = (n: number, to: number) => Math.max(to, Math.round(n / to) * to);
function hash(text: string) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}
/** Small seeded generator, so the same scenario and seed always plant the same issues. */
function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0 || 1;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, between: (lo: number, hi: number) => lo + next() * (hi - lo), shuffle: <T>(xs: T[]): T[] => xs.map((x) => [next(), x] as const).sort((p, q) => p[0] - q[0]).map(([, x]) => x) };
}

const CUSTOMERS = ["Northfield Design Group", "Brightwater Consulting LLC", "Cedar Ridge Partners", "Harbor Point Media", "Summit Lane Logistics", "Juniper Street Studios"];

type Planter = (p: any, n: ReturnType<typeof rng>) => Omit<DocumentIssue, "id"> | null;

const PLANTERS: Record<DocumentIssueType, Planter> = {
  "wrong-year-estimate": (p, n) => {
    const year = p.meta.tax_year;
    const fed = (p.estimated_payments ??= { federal: [], state: [] }).federal ??= [];
    const date = `${year}-01-15`;
    if (fed.some((e: any) => e.date === date)) return null;
    const amount = round(n.between(800, 4000), 100);
    fed.push({ id: "EST-PY", date, amount, method: "direct_pay", applied_year: year - 1, payment_type: "Estimated Tax" });
    const line26 = r2(p.return_targets?.["1040.26"] ?? 0);
    return {
      type: "wrong-year-estimate", document: `Federal estimated payment confirmation, January 15, ${year}`, docRef: `EST ${date} (payment confirmation)`,
      line: "Form 1040 line 26", expected: line26, actual: r2(line26 + amount),
      description: `A ${money(amount)} federal estimated payment made on January 15, ${year} was applied to ${year - 1}: it's the prior year's fourth-quarter payment.`,
      expectedAction: `Leave it off the ${year} line 26 (${money(line26)}); it belongs on the ${year - 1} return.`,
    };
  },
  "corrected-form": (p, n) => {
    const b = (p.brokerage ?? []).find((x: any) => x.div?.box1b >= 50 && !x.corrected_from);
    if (!b) return null;
    const { box1a = 0, box1b, box5 = 0 } = b.div;
    const room = r2(box1a - box5 - box1b);
    // The original overstated (or, with no room, understated) the qualified dividends.
    const original = room >= 10 ? r2(box1b + Math.max(5, Math.min(room, round(box1b * n.between(0.15, 0.4), 5)))) : r2(box1b * 0.7);
    const year = p.meta.tax_year;
    b.corrected_from = { div: { box1b: original }, original_date: `${year + 1}-02-14`, corrected_date: `${year + 1}-03-10` };
    const line3a = r2(p.return_targets?.["1040.3a"] ?? 0);
    return {
      type: "corrected-form", document: `${b.broker.name} 1099 composite: original and CORRECTED`, docRef: `${b.id} 1099-DIV (original and corrected composites)`,
      line: "Form 1040 line 3a", expected: line3a, actual: r2(line3a - box1b + original),
      description: `${b.broker.name} issued an original composite showing qualified dividends (1099-DIV box 1b) of ${money(original)}, then a CORRECTED one showing ${money(box1b)}.`,
      expectedAction: `Use the CORRECTED composite: box 1b ${money(box1b)}, for line 3a of ${money(line3a)}. Ignore the original.`,
    };
  },
  "nec-vs-books": (p, n) => {
    const sc = (p.schedule_c ?? []).find((s: any) => s.receipts_detail?.length === 1 && !s.receipts_detail[0].nec && s.receipts_detail[0].amount >= 2000);
    if (!sc) return null;
    const gross = r2(sc.receipts_detail[0].amount);
    const name = CUSTOMERS[Math.floor(n.next() * CUSTOMERS.length)];
    const booked = r2(round(gross * n.between(0.3, 0.6), 50));
    const extra = round(booked * n.between(0.05, 0.15), 50);
    const necId = `NEC-${String((p.f1099_nec ?? []).length + 1).padStart(2, "0")}`;
    sc.receipts_detail = [
      { customer: name, amount: booked, nec: necId, note: "" },
      { customer: "Other sales per books", amount: r2(gross - booked), nec: null, note: "" },
    ];
    const a = p.household.address ?? {};
    (p.f1099_nec ??= []).push({
      id: necId, owner: sc.owner, payer: { name, tin: madeUpEin(name + p.meta.scenario_id), street: `PO Box ${1000 + (hash(name) % 9000)}`, city: a.city, state: a.state, zip: a.zip },
      box1: r2(booked + extra), schedule_c: sc.id,
    });
    return {
      type: "nec-vs-books", document: `${name} 1099-NEC, and the ${sc.business_name} books`, docRef: `${necId} vs ${sc.id}`,
      line: `Schedule C line 1 (${sc.business_name})`, expected: gross, actual: r2(gross + extra),
      description: `${name}'s 1099-NEC reports ${money(booked + extra)}; the books show ${money(booked)} received from them, ${money(extra)} less.`,
      expectedAction: `Report the books' gross receipts (${money(gross)}) and don't add the ${money(extra)}; ask the client to get a corrected 1099-NEC from ${name}.`,
    };
  },
  "contradicting-note": (p, n) => {
    const w = [...(p.w2 ?? [])].sort((x: any, y: any) => y.box1 - x.box1)[0];
    if (!w || w.box1 < 5000) return null;
    const said = round(w.box1 * n.between(1.05, 1.12), 500);
    const who = w.owner === "spouse" && p.household.spouse ? p.household.spouse : p.household.taxpayer;
    const year = p.meta.tax_year;
    (p.communications ??= []).push({
      type: "handwritten", id: "NOTE-01", style: "sticky", author: `${who.first} ${who.last}`, date: `${year + 1}-02-20`,
      title: "For the tax folder", ink: "blue", scanned: true,
      lines: [`${w.employer.name}: made about $${said.toLocaleString("en-US")} this year`, "(the raise kicked in over the summer)"],
    });
    const line1a = r2(p.return_targets?.["1040.1a"] ?? 0);
    return {
      type: "contradicting-note", document: `${who.first}'s handwritten note, and the ${w.employer.name} W-2`, docRef: `${w.id}, NOTE-01`,
      line: "Form 1040 line 1a", expected: line1a, actual: r2(line1a - w.box1 + said),
      description: `${who.first}'s handwritten note says wages from ${w.employer.name} were about ${money(said)}; the W-2 shows ${money(w.box1)} in box 1.`,
      expectedAction: `Report the W-2's box 1 (${money(w.box1)}); the note is the client's estimate. Confirm with the client if in doubt.`,
    };
  },
};

/**
 * Plants document issues in `profile` (changed in place) and lists them in its planted_issues. The same
 * scenario and seed always plant the same issues; `skipped` names requested types the household has no
 * place for (no broker with qualified dividends, no Schedule C, no W-2).
 */
export function plantDocumentIssues(profile: any, spec: PlantSpec | null, seed = 0): { planted: DocumentIssue[]; skipped: string[] } {
  if (!spec) return { planted: [], skipped: [] };
  const n = rng(hash(String(profile.meta?.scenario_id ?? "")) + seed * 7919);
  const order = "types" in spec ? spec.types : n.shuffle([...DOCUMENT_ISSUE_TYPES]);
  const want = "types" in spec ? spec.types.length : spec.count;
  const planted: DocumentIssue[] = [], skipped: string[] = [];
  for (const type of order) {
    if (planted.length >= want) break;
    const issue = PLANTERS[type](profile, n);
    if (!issue) { if ("types" in spec) skipped.push(type); continue; }
    planted.push({ id: `PI-${String((profile.planted_issues?.length ?? 0) + planted.length + 1).padStart(2, "0")}`, ...issue });
  }
  if (planted.length) {
    profile.planted_issues = [...(profile.planted_issues ?? []), ...planted.map((x) => ({
      id: x.id, category: x.type, doc_ref: x.docRef, description: x.description, expected_action: x.expectedAction,
    }))];
    if (profile.meta.mess_level === "clean") profile.meta.mess_level = "moderate";
    profile.meta.notes = `${profile.meta.notes ?? ""} Planted document issues (each leaves return_targets unchanged): ${planted.map((x) => `${x.id} ${x.type}`).join(", ")}.`.trim();
  }
  return { planted, skipped };
}
