/**
 * src/workpaper/combined.ts — one answer key for a return and its client documents, with what was planted
 * on both sides:
 *
 *   return     our labelled errors (`--errors`, src/packet/errors.ts) in the return packet
 *   documents  issues planted in the Tax Workpaper Builder profile (src/workpaper/plant.ts), which the
 *              skill's build carries into the client documents
 *
 * Every document issue is a trap whose correct handling is our computed return, so one return is right
 * for both: the answer key's `households[].return`. It's written when the profile is (from what was
 * planted), and checked against the skill's answer key once the skill has built the packet.
 */
import fs from "fs";
import path from "path";
import { DocumentIssue } from "./plant";

export interface CombinedIssue {
  id: string;
  side: "return" | "documents";
  type: string;
  document: string;
  line?: string;
  expected?: string;          // the right value (on the return, or on the document)
  actual?: string;            // what's shown, or what taking the trap gives
  description: string;
  expectedAction: string;
}

export interface SkillCheck {
  ties: number;
  lines: number;
  differs: string[];                 // lines that don't tie (a document issue should never cause one)
  plantedRegistered: string[];       // our document issues whose documents the skill's findings flag as planted
  findings: string[];                // the skill's other warnings and errors
}

export interface CombinedKey {
  schemaVersion: 1;
  scenarioId: string;
  taxYear: number;
  return: { answerKey: string; packet: string; household: number };   // paths relative to this key's folder
  documents: { profile: string; folder?: string; packet?: string; skillAnswerKey?: string };
  correctReturn: string;
  issues: CombinedIssue[];
  skillCheck?: SkillCheck;
}

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Our error records name forms by ID and lines by field key: f1040, line25a → Form 1040, line 25a. */
const docName = (d: string) => (/^f1040$/i.test(d) ? "Form 1040" : d.replace(/^f1040s(\w+)$/i, (_m, x: string) => `Schedule ${x.toUpperCase()}`));
const lineName = (l?: string) => l?.replace(/^line\s*/i, "line ");
/** "61493.45" → "$61,493.45"; anything else (an SSN, "present") as it is. */
const amount = (v: unknown) => (typeof v === "string" && /^-?[\d,]+\.\d{2}$/.test(v.trim()) ? money(Number(v.replace(/,/g, ""))) : v === undefined ? undefined : String(v));
const at = (e: any) => [docName(e.document), lineName(e.line)].filter(Boolean).join(" ");

/** What the reviewer should do about one of our labelled errors (src/packet/errors.ts). */
function returnAction(e: any): string {
  switch (e.type) {
    case "math":
    case "transposition":
      return `Correct the return: ${at(e)} should be ${amount(e.expected)}.`;
    case "source-mismatch":
      return `The copy in the return packet shows ${amount(e.actual)}; the client's document and the return use ${amount(e.expected)}. Replace the copy.`;
    case "ssn-mismatch":
      return `The copy in the return packet shows SSN ${e.actual}; the client's document and the return show ${e.expected}. Replace the copy.`;
    case "missing-document":
      return `Put the ${e.document} back in the return packet; the client documents have it and the return relies on it.`;
    case "missing-schedule":
      return `Add ${e.document} to the return; the return relies on it.`;
    default:
      return "Correct it to match the return in the answer key.";
  }
}

export function combinedKey(args: {
  ourKey: any; ourKeyFile: string; household: number; profileFile: string; scenarioId: string; taxYear: number; planted: DocumentIssue[];
  base: string;   // the folder the combined key goes in
}): CombinedKey {
  const { ourKey, household } = args;
  const errors = (ourKey.errors ?? []).filter((e: any) => (e.household ?? 0) === household);
  const issues: CombinedIssue[] = [
    ...errors.map((e: any): CombinedIssue => ({
      id: e.id, side: "return", type: e.type, document: docName(e.document), ...(e.line ? { line: lineName(e.line) } : {}),
      ...(e.expected ? { expected: amount(e.expected) } : {}), ...(e.actual ? { actual: amount(e.actual) } : {}),
      description: e.description, expectedAction: returnAction(e),
    })),
    ...args.planted.map((x): CombinedIssue => ({
      id: x.id, side: "documents", type: x.type, document: x.document, line: x.line,
      expected: money(x.expected), actual: money(x.actual), description: x.description, expectedAction: x.expectedAction,
    })),
  ];
  const rel = (p: string) => path.relative(args.base, p).split(path.sep).join("/");
  return {
    schemaVersion: 1, scenarioId: args.scenarioId, taxYear: args.taxYear,
    return: { answerKey: rel(args.ourKeyFile), packet: rel(path.join(path.dirname(args.ourKeyFile), ourKey.packet?.file ?? "")), household },
    documents: { profile: rel(args.profileFile) },
    correctReturn: `The return in ${path.basename(args.ourKeyFile)} (households[${household}].return) is right for both the return packet and the client documents: `
      + "every document issue is a trap whose correct handling gives that return.",
    issues,
  };
}

/** After the skill's build: do its lines still tie, and did its checks flag our document issues as planted? */
export function checkAgainstSkill(k: CombinedKey, skillKey: any, compare: { ties: number; lines: number; differs: string[]; findings: string[] },
  where: { folder: string; skillAnswerKey: string; base: string }): CombinedKey {
  const planted = (skillKey?.findings ?? []).filter((f: any) => f.planted).map((f: any) => String(f.doc));
  const registered = k.issues.filter((i) => i.side === "documents").filter((i) => {
    const ref = (skillKey?.planted_issues ?? []).find((p: any) => p.id === i.id)?.doc_ref ?? "";
    return planted.some((d: string) => ref.includes(d));
  }).map((i) => i.id);
  const packet = path.join(where.folder, "client_documents", "00_Client_Packet_Combined.pdf");
  const rel = (p: string) => path.relative(where.base, p).split(path.sep).join("/");
  return {
    ...k,
    documents: {
      ...k.documents, folder: rel(where.folder), skillAnswerKey: rel(where.skillAnswerKey),
      ...(fs.existsSync(packet) ? { packet: rel(packet) } : {}),
    },
    skillCheck: { ties: compare.ties, lines: compare.lines, differs: compare.differs, plantedRegistered: registered, findings: compare.findings },
  };
}

/** The same key for a person to read. */
export function combinedMarkdown(k: CombinedKey): string {
  const cell = (s?: string) => (s ?? "").replace(/\|/g, "\\|");
  const table = (side: CombinedIssue["side"]) => {
    const rows = k.issues.filter((i) => i.side === side);
    if (!rows.length) return ["None."];
    return ["| ID | Type | Where | Expected | Shown | What's wrong | What to do |", "|---|---|---|---|---|---|---|",
      ...rows.map((i) => `| ${i.id} | ${i.type} | ${cell([i.document, i.line].filter(Boolean).join(", "))} | ${cell(i.expected)} | ${cell(i.actual)} | ${cell(i.description)} | ${cell(i.expectedAction)} |`)];
  };
  const L = [
    `# Combined answer key: ${k.scenarioId} (${k.taxYear})`, "",
    `- Return packet: ${k.return.packet} (answer key ${k.return.answerKey})`,
    `- Client documents: ${k.documents.packet ?? k.documents.folder ?? "not built yet"} (profile ${k.documents.profile})`, "",
    k.correctReturn, "",
    `## In the return packet (${k.issues.filter((i) => i.side === "return").length})`, "", ...table("return"), "",
    `## In the client documents (${k.issues.filter((i) => i.side === "documents").length})`, "", ...table("documents"), "",
    "For a document issue, Expected is the line on the right return and Shown is what that line would be if the trap were taken.", "",
  ];
  if (k.skillCheck) {
    const s = k.skillCheck, docs = k.issues.filter((i) => i.side === "documents").length;
    const missed = k.issues.filter((i) => i.side === "documents" && !s.plantedRegistered.includes(i.id)).map((i) => i.id);
    L.push("## Checked against the skill's build", "",
      `- ${s.ties} of ${s.lines} lines tie with the skill's answer key${s.differs.length ? ` (differs: ${s.differs.join(", ")})` : ""}.`,
      `- The skill's checks flag ${s.plantedRegistered.length} of ${docs} document issue${docs === 1 ? "" : "s"} as planted${s.plantedRegistered.length ? `: ${s.plantedRegistered.join(", ")}` : ""}.${missed.length ? ` Not flagged: ${missed.join(", ")}.` : ""}`,
      ...(s.findings.length ? [`- Other findings: ${s.findings.join("; ")}`] : []), "");
  } else L.push("The skill hasn't built the client documents yet.", "");
  return L.join("\n");
}

export function writeCombined(file: string, k: CombinedKey) {
  fs.writeFileSync(file, JSON.stringify(k, null, 2) + "\n");
  fs.writeFileSync(file.replace(/\.json$/, ".md"), combinedMarkdown(k));
}
