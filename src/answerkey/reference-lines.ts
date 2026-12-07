/**
 * Reference lines for a document reader evaluation, from one of our return answer keys.
 *
 * The output follows the "reference lines" schema the document reader experiment scores against
 * (one line per value, with `amounts` or `keywords`, `anchors`, `locators` and `pages`), so its
 * reach and cited-right scripts can run on synthetic packets. Every value is what the packet
 * prints, on the page it prints it: a planted error is listed as printed, with the right value
 * beside it. Extra fields (`value`, `negative`, `positions`, `planted_error`, `same_amount_lines`,
 * `source`) are ours; a reader of the original schema can ignore them.
 */

export interface Locator { form: string; schedule: string | null; line: string | null }
export interface Position { page: number; rect: number[] }

export interface ReferenceLine {
  line: number;
  table: string;
  item: string;
  reference: string;
  file: string;
  kind: "amount" | "text";
  amounts?: number[];
  keywords?: string[][];
  anchors: string[][];
  locators?: Locator[];
  pages: number[];
  /** The value as printed (amount lines). */
  value?: string;
  /** Printed as a negative or in parentheses; `amounts` holds the absolute value, as in the original schema. */
  negative?: true;
  /** Where each copy of the value sits: PDF points [x0, y0, x1, y1], origin at the page's bottom-left. */
  positions?: Position[];
  /** This printed value is a planted error; `correct` is what the line should say. */
  planted_error?: { id: string; correct: string };
  /** Other lines in this file with the same (nonzero) amount: an answer giving it can match any of them. */
  same_amount_lines?: number[];
  /** Where the line came from in the answer key: form id and field key, statement or worksheet. */
  source: string;
}

export interface ReferenceLines {
  note: string;
  file: string;
  tax_year: number;
  household: number;
  entities: string[];
  planted_errors: { id: string; type: string; description: string }[];
  lines: ReferenceLine[];
}

export interface ReferenceOptions {
  /** Which household of the packet (default 0). */
  household?: number;
  /** Keep only these form ids (e.g. f1040, f1040s1); default all. */
  forms?: string[];
  /** Leave out the K-1 and 1099 statements, worksheets and the return summary page. */
  fieldsOnly?: boolean;
  /**
   * A short list near the size of a hand-written one: the return overview, Form 1040 and Schedules 1-3, A, B, D
   * and E, W-2 boxes 1 and 2, the income boxes of each K-1, each 1099's boxes and the consolidated 1099's summary.
   * Totals stand for Schedule B's payer rows and Schedule E's row per K-1. $0 values are left out, as is a line
   * that repeats an amount already listed from the same form (1z after 1a).
   */
  short?: boolean;
}

/** Forms in the short list, and which of their lines (all if no test). */
const SHORT: Record<string, ((line: string | null) => boolean) | null> = {
  f1040: null, f1040sr: null, f1040s1: null, f1040s2: null, f1040s3: null, f1040sa: null, f1040sb: null, f1040sd: null, f1040se: null,
  fw2: (l) => l === "1" || l === "2",
  // Income boxes: 1-11 on a partnership K-1, 1-10 on an S corporation's, 1-8 on an estate or trust's.
  f1065sk1: (l) => /^\d+/.test(l ?? "") && parseInt(l!) <= 11,
  f1120ssk1: (l) => /^\d+/.test(l ?? "") && parseInt(l!) <= 10,
  f1041sk1: (l) => /^\d+/.test(l ?? "") && parseInt(l!) <= 8,
};
const inShort = (formId: string) => formId in SHORT || /^f1099/.test(formId);

const STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

const FILING_STATUS: Record<string, { name: string; keywords: string[][] }> = {
  Single: { name: "Single", keywords: [["single"]] },
  MFJ: { name: "Married filing jointly", keywords: [["married filing jointly"], ["married filing joint"], ["mfj"]] },
  MFS: { name: "Married filing separately", keywords: [["married filing separately"], ["married filing separate"], ["mfs"]] },
  HOH: { name: "Head of household", keywords: [["head of household"], ["hoh"]] },
  QSS: { name: "Qualifying surviving spouse", keywords: [["qualifying surviving spouse"], ["qss"]] },
};

/** Schedules of Form 1040, by the letters after "f1040s" in our form ids. */
const SCHEDULES: Record<string, string> = {
  "1": "1", "1a": "1-A", "2": "2", "3": "3", a: "A", b: "B", c: "C", d: "D", e: "E", f: "F", h: "H", j: "J",
  r: "R", se: "SE", ei: "EIC", "8": "8812", lep: "LEP",
};

/** Form ids whose documents come from a payer or entity (named in the document's last parenthesis). */
const fromEntity = (formId: string) => /^(fw2|fw2g|f1099|f1098|f1095|f3921|f3922|f5498)|sk1$/.test(formId);

/** Our form id → the form, schedule and title a reader would name. */
export function formOf(formId: string): { form: string; schedule: string | null; title: string } {
  const id = formId.toLowerCase();
  const k1 = id.match(/^f(1065|1120s|1041)sk1$/);
  if (k1) {
    const form = k1[1] === "1120s" ? "1120-S" : k1[1];
    return { form, schedule: "K-1", title: `Schedule K-1 (Form ${form})` };
  }
  if (id === "f1040sr") return { form: "1040-SR", schedule: null, title: "Form 1040-SR" };
  const sch = id.match(/^f1040s(.+)$/);
  if (sch && SCHEDULES[sch[1]]) return { form: "1040", schedule: SCHEDULES[sch[1]], title: `Schedule ${SCHEDULES[sch[1]]}` };
  if (id === "f1099bc") return { form: "1099", schedule: "Consolidated", title: "Consolidated Form 1099" };
  if (id === "f8995ac") return { form: "8995-A", schedule: "C", title: "Form 8995-A, Schedule C" };
  const w = id.match(/^f?w(\d+)([a-z]*)$/);
  if (w) { const form = `W-${w[1]}${w[2].toUpperCase()}`; return { form, schedule: null, title: `Form ${form}` }; }
  const m = id.match(/^f(\d+)([a-z]*)$/);
  if (m) { const form = m[2] ? `${m[1]}-${m[2].toUpperCase()}` : m[1]; return { form, schedule: null, title: `Form ${form}` }; }
  return { form: formId, schedule: null, title: formId };
}

/** Lowercase words and digits only, as the original anchors are written ("il 1040", "k 1 p"). */
export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** A printed number: "1,234.56", "-1234", "(1,234)", "$12", "6.93%". Null if it isn't one. */
export function parseAmount(v: unknown): { amount: number; negative: boolean } | null {
  const s = String(v ?? "").trim().replace(/\s/g, "");
  const m = s.match(/^(\()?(-)?\$?([\d,]*\.?\d+)\)?%?$/);
  if (!m || (m[1] && !s.endsWith(")"))) return null;
  const amount = Number(m[3].replace(/,/g, ""));
  if (!Number.isFinite(amount)) return null;
  return { amount, negative: !!(m[1] || m[2]) && amount !== 0 };
}

const money = (x: number, negative: boolean) => {
  const body = Number.isInteger(x) ? x.toLocaleString("en-US") : x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return negative ? `($${body})` : `$${body}`;
};

/** Fields that print a number but aren't an amount a reader would be asked for. */
const ID_TYPES = new Set(["ssn", "employer_ein", "zip_code", "routing_number", "account_number", "phone_number", "ptin", "date", "itin", "ip_pin", "payer_tin"]);
const ID_KEY = /(^|\.)(.*pin|efin.*|taxyear|year|ssn|tin|ein|zip|phone|routing|account(number)?|control)$/i;

/** The printed line for a field: its `line`, else from its key (line12b, box14) or label ("1z. Add ..."). */
function lineOf(f: { line?: string; key?: string; label?: string }): string | null {
  if (f.line) return f.line;
  const k = f.key?.replace(/^Copy\w+\./, "") ?? "";
  const m = k.match(/^(?:line|box)(\d+[a-z]?)/i) ?? k.match(/^([A-Z]\d?)\./);
  if (m) return /^[A-Z]/.test(m[1]) ? `item ${m[1]}` : m[1];
  const l = (f.label ?? "").match(/^(?:Page \d+\. [^.]*\. )?(\d+[a-z]?)\. /);
  return l ? l[1] : null;
}

const VERBS = /^(add|subtract|multiply|divide|combine|enter|if|skip|check|see|attach|amount|row|column|line|dollar|open|the|from|this)\b/i;

/** Names for lines whose IRS field label says only "Amount" or is cut off. */
const NAMES: Record<string, Record<string, string>> = {
  f1040: {
    "1a": "Wages from Form(s) W-2, box 1", "16": "Tax", "24": "Total tax", "33": "Total payments", "34": "Overpaid",
    "35a": "Refund", "36": "Applied to next year's estimated tax", "37": "Amount you owe", "38": "Estimated tax penalty",
  },
  f1041sk1: { "1": "Interest income" },
  f1040sse: { "2": "Net profit or (loss) from Schedule C and Schedule K-1 (Form 1065), box 14, code A" },
  f1065sk1: { "1": "Ordinary business income (loss)" },
  f1120ssk1: { "1": "Ordinary business income (loss)" },
};

/** K-1 item L's boxes, whose labels are cut off ("Close parenthesis"). */
const ITEM_L: Record<string, string> = {
  beginning: "Beginning capital account", contributed: "Capital contributed during the year", currentYear: "Current year net income (loss)",
  otherIncrease: "Other increase (decrease)", withdrawals: "Withdrawals and distributions", ending: "Ending capital account",
};

const phraseOf = (item: string) => {
  const words = norm(item.replace(/\([^)]*\)/g, " ")).split(" ").filter(Boolean);
  return words.length >= 2 && !VERBS.test(words[0]) ? words.slice(0, 2).join(" ") : null;
};

/** A readable item name from an IRS field label, and a two-word phrase from it to anchor on (if any). */
function describe(formId: string, label: string, line: string | null, sibling?: string): { item: string; phrase: string | null } {
  const named = line ? NAMES[formId]?.[line] : undefined;
  if (named) return { item: named, phrase: phraseOf(named) };
  let s = label.replace(/\s+/g, " ").trim();
  if (line) {
    // "Payments ... 25. Federal income tax withheld from: a. Form(s) W-2." → after "25." and "a."
    const m = line.match(/^(\d+)([a-z]?)$/);
    const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const at = m ? s.search(new RegExp(`(^|\\. )${esc(m[1])}${m[2] ? `${m[2]}?` : ""}\\. `)) : -1;
    if (at >= 0) {
      s = s.slice(at).replace(/^\. /, "").replace(new RegExp(`^${esc(m![1])}${m![2] ? `${m![2]}?` : ""}\\. `), "");
      if (m![2]) s = s.replace(new RegExp(`(^|: | )${m![2]}\\. `), "$1");
    }
  }
  // "Column: Passive Income and Loss. (h) Passive income from Schedule K-1": the column, not its group's heading.
  // A column's letter goes at the end: "Passive income from Schedule K-1, column (h)".
  let letter = "", group = "";
  const col = s.match(/Column: (?:Open parenthesis\. )?(?:([^.()]+)\. (?=\([a-z]\) ))?(?:\(([a-z])\) )?([^.]+)/);
  if (col) { s = col[3]; letter = col[2] ?? ""; group = col[1] ?? ""; }
  const total = s.match(/^(Totals\. )?\(([a-z])\) (.+)$/);   // Schedule E 29a/29b/34a/34b: "Totals. (g) Passive loss allowed"
  if (total) { s = `Total ${total[3].replace(/^./, (c) => c.toLowerCase())}`; letter = total[2]; }
  s = s.replace(/^(Part [IVX ]+\. [^.]*\. )+/, "").replace(/^Row: [^.]*\. /, "");
  let item = (s.split(/\. (?=[A-Z])/)[0] ?? s).replace(/[.:]$/, "").trim().slice(0, 90)
    .replace(/\s*\((attach|see|if)\b[^)]*\)?$/i, "")   // "(attach Form 8582 if required)", cut off or not
    .replace(/\s+See (the )?(Note|instructions)\b.*$/i, "");
  // A label cut off inside parentheses ("(enter the amount from Part V, column (c"): cut at the first one left open.
  const opens: number[] = [];
  for (let i = 0; i < item.length; i++) if (item[i] === "(") opens.push(i); else if (item[i] === ")") opens.pop();
  if (opens.length && opens[0] > 0) item = item.slice(0, opens[0]).trim();
  // A short column name under a group heading keeps the heading: "Overall gain or loss: gain".
  if (group && item && item.split(" ").length <= 2) item = `${group}: ${item.replace(/^./, (c) => c.toLowerCase())}`;
  if (letter && item && !/column \(/i.test(item)) item = `${item}, column (${letter})`;
  if (/^amount$/i.test(item) && sibling) item = `${sibling} amount`;
  else if (/^amount$/i.test(item) && line) item = `Line ${line} amount`;
  return { item: item || label.slice(0, 90), phrase: /^line \S+ amount$/i.test(item) ? null : phraseOf(item) };
}

/** The entity a document came from: the last parenthesis of its name, after any owner ("primary, Acme LP"). */
function entityOf(doc: any): string | null {
  if (!fromEntity(doc.formId)) return null;
  const m = String(doc.document ?? "").match(/\(([^()]*)\)\s*$/);
  if (!m) return null;
  return m[1].replace(/^(primary|spouse|joint|taxpayer)\s*,\s*/i, "").trim() || null;
}

export function referenceLines(key: any, opts: ReferenceOptions = {}): ReferenceLines {
  const h = opts.household ?? 0;
  const file: string = key.packet?.file ?? "";
  const taxYear: number = key.packet?.taxYear;
  const hh = key.households?.[h];
  if (!hh) throw new Error(`household ${h} isn't in this answer key (it has ${key.households?.length ?? 0})`);
  const t = hh.taxpayer;
  const docs: any[] = (key.documents ?? []).filter((d: any) => (d.household ?? 0) === h && (!opts.forms || opts.forms.includes(d.formId))
    && (!opts.short || inShort(d.formId)));
  const lines: Omit<ReferenceLine, "line">[] = [];
  const entities = new Set<string>();

  // ── Return overview: names, filing status, year, state, dependents (text) ──
  const f1040 = (key.documents ?? []).find((d: any) => (d.household ?? 0) === h && /^f1040(sr)?$/.test(d.formId));
  const first = (f1040?.fields ?? []).reduce((m: number | undefined, f: any) => (f.page && (m === undefined || f.page < m) ? f.page : m), undefined) ?? f1040?.pages?.start;
  const page1 = first ? [first] : [];
  const pagesOf = (pred: (f: any) => boolean) => {
    const ps = [...new Set<number>((f1040?.fields ?? []).filter(pred).map((f: any) => f.page))].sort((a, b) => a - b);
    return ps.length ? ps : page1;
  };
  const text = (item: string, reference: string, keywords: string[][], pages: number[], source: string, anchors: string[][] = []) =>
    lines.push({ table: "Return overview", item, reference, file, kind: "text", keywords, anchors, pages, source });
  const names = [`${t.firstName} ${t.lastName}`, t.spouseFirstName ? `${t.spouseFirstName} ${t.spouseLastName}` : ""].filter(Boolean);
  text("Taxpayer name(s)", `${names.join(" and ")}. Form 1040`, [[norm(t.lastName)]], pagesOf((f) => /name/i.test(f.type ?? "") || /^names?$|first|last/i.test(f.key ?? "")), "taxpayer.name");
  const fs = FILING_STATUS[t.filingStatus];
  if (fs) text("Filing status", `${fs.name}. Form 1040`, fs.keywords, pagesOf((f) => f.type === "filing_status" || /filing/i.test(f.key ?? "")), "taxpayer.filingStatus");
  text("Tax year", `${taxYear}. Form 1040`, [[String(taxYear), "1040"]], page1, "packet.taxYear");
  if (STATES[t.state]) text("State of residence", `${STATES[t.state]}. Form 1040 address`, [[norm(STATES[t.state])]], pagesOf((f) => f.type === "state" || /state/i.test(f.key ?? "")), "taxpayer.state");
  const deps: any[] = t.dependents ?? [];
  const depPages = pagesOf((f) => /^dep/i.test(f.key ?? "") || f.type === "relationship");
  if (deps.length) {
    text("Dependents", `${deps.length}. Form 1040, Dependents`, [["dependent"], ["dependents"]], depPages, "taxpayer.dependents");
    // Each one by name; the relationship printed on the form (Son, Daughter) is in the 1040's fields.
    const rel = (f1040?.fields ?? []).filter((f: any) => f.type === "relationship").map((f: any) => String(f.value));
    deps.forEach((d, i) => text(`Dependent ${i + 1}`, `${d.firstName} ${d.lastName}${rel[i] ? `, ${rel[i]}` : ""}. Form 1040, Dependents`,
      [[norm(d.firstName)]], depPages, `taxpayer.dependents[${i}]`, rel[i] ? [[norm(rel[i])], ["dependent"]] : [["dependent"]]));
  }

  // ── Amounts printed in form fields ──
  for (const doc of docs) {
    const fo = formOf(doc.formId);
    const entity = entityOf(doc);
    if (entity) entities.add(entity);
    const table = entity ? `${fo.title}: ${entity}` : fo.title;
    // One line per printed value; copies of the same box (W-2 copies A to D) share it.
    const groups = new Map<string, { f: any; positions: Position[] }>();
    for (const f of doc.fields ?? []) {
      if (ID_TYPES.has(f.type) || ID_KEY.test(f.key ?? "")) continue;
      const a = parseAmount(f.value);
      if (!a) continue;
      if (f.type === "tax_year" && a.amount === taxYear) continue;
      const line = lineOf(f);
      const id = `${(f.key ?? `${line}|${f.label}`).replace(/^Copy\w+\./, "")}|${f.value}`;
      const g = groups.get(id) ?? { f, positions: [] };
      if (f.page) g.positions.push({ page: f.page, rect: f.rect ?? [] });
      groups.set(id, g);
    }
    const listed = new Set<number>();   // short list: amounts already listed from this form
    for (const { f, positions } of groups.values()) {
      const a = parseAmount(f.value)!;
      const line = lineOf(f);
      if (opts.short) {
        const keep = SHORT[doc.formId];
        // Schedule B's payer rows and Schedule E's row per K-1 repeat the documents: their totals stay.
        const perPayer = /^(int|div)\d+\./.test(f.key ?? "") || /^line(28|33)\.[A-Z]\./.test(f.key ?? "");
        if (a.amount === 0 || (keep && !keep(line)) || perPayer || listed.has(a.amount)) continue;
        listed.add(a.amount);
      }
      const code = /\.amount$/.test(f.key ?? "") ? (doc.fields ?? []).find((g: any) => g.key === f.key.replace(/\.amount$/, ".code"))?.value : undefined;
      let { item, phrase } = describe(doc.formId, String(f.label ?? f.key ?? ""), line, code ? `Code ${code}` : undefined);
      // K-1 items J, K and L label each box only "Beginning" or "Ending": name it from the key ("Profit, beginning").
      if (/^item /.test(line ?? "") && !/\s/.test(item) && f.key) {
        const parts = String(f.key).split(".").slice(1).map((x: string) => x.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase());
        if (parts.length) { item = parts.join(", ").replace(/^./, (c: string) => c.toUpperCase()); phrase = null; }
      }
      const l = String(f.key ?? "").match(/^L\.(\w+)$/);
      if (line === "item L" && l && ITEM_L[l[1]]) { item = ITEM_L[l[1]]; phrase = phraseOf(item); }
      // Schedule E rows (line 28 A-D, line 33 A-B): name the row's partnership, S corporation, estate or trust.
      const row = String(f.key ?? "").match(/^line(28|33)\.([A-Z])\.([a-z])$/);
      const rowName = row ? (doc.fields ?? []).find((g: any) => g.key === `line${row[1]}.${row[2]}.a`)?.value : undefined;
      if (row) item = `${item}, row ${row[2]}${rowName ? ` (${rowName})` : ""}`;
      const where = line ? `${fo.title}, ${/^item /.test(line) ? line : `${fo.schedule === "K-1" || /^W-/.test(fo.form) ? "box" : "line"} ${line}`}` : fo.title;
      const anchors: string[][] = [];
      const lineWord = fo.schedule === "K-1" || /^W-/.test(fo.form) ? "box" : "line";
      if (entity) {
        if (line) anchors.push([norm(entity), /^item /.test(line) ? norm(line) : `${lineWord} ${norm(line)}`]);
        if (phrase) anchors.push([norm(entity), phrase]);
      } else if (line) {
        if (fo.form === "1040" && !fo.schedule) anchors.push([/^\d+$/.test(line) ? `line ${line}` : norm(line)]);
        else if (fo.schedule && fo.form === "1040") anchors.push([`schedule ${norm(fo.schedule)}`, norm(line)]);
        else anchors.push([norm(fo.form), norm(line)]);
      }
      if (row && rowName) anchors.push([norm(String(rowName)), `${norm(line ?? "")}`].filter(Boolean));
      if (!entity && phrase) anchors.push([phrase]);
      lines.push({
        table, item, reference: `${money(a.amount, a.negative)}. ${where}${entity ? ` (${entity})` : ""}`, file, kind: "amount",
        amounts: [a.amount], anchors, locators: [{ form: fo.form, schedule: fo.schedule, line }],
        pages: [...new Set(positions.map((p) => p.page))].sort((x, y) => x - y),
        value: String(f.value), ...(a.negative ? { negative: true as const } : {}), positions,
        ...(f.error ? { planted_error: { id: String(f.error), correct: String(f.expected ?? "") } } : {}),
        source: `${doc.formId}:${f.key ?? f.label}`,
      });
    }
    if (opts.fieldsOnly) continue;
    if (opts.short && doc.formId !== "f1099bc") continue;

    // ── Printed statements (K-1 detail, consolidated 1099) and worksheets ──
    // A $0 on a statement or worksheet is a blank to a reader: left out, so it can't be matched by chance.
    const statement = (title: string, schedule: string, page: number, label: string, line: string | null, amount: number, source: string) => {
      if (amount === 0) return;
      const negative = amount < 0, abs = Math.abs(amount), phrase = phraseOf(label);
      lines.push({
        table: entity ? `${title}: ${entity}` : title, item: label.slice(0, 90),
        reference: `${money(abs, negative)}. ${fo.title}, ${schedule}${line ? `, line ${line}` : ""}${entity ? ` (${entity})` : ""}`,
        file, kind: "amount", amounts: [abs],
        anchors: [entity && phrase ? [norm(entity), phrase] : phrase ? [phrase] : [], entity ? [norm(entity)] : []].filter((x) => x.length),
        locators: [{ form: fo.form, schedule, line }], pages: [page], value: String(amount), ...(negative ? { negative: true as const } : {}), source,
      });
    };
    for (const st of doc.statements ?? []) {
      if (opts.short && !/summary/i.test(`${st.id} ${st.title}`)) continue;
      for (const l of st.lines ?? []) if (typeof l.amount === "number") statement(`${fo.title} statement`, `Statement ${st.id}: ${st.title}`, st.page, l.label, l.line ?? null, l.amount, `${doc.formId}:statement ${st.id}`);
      const tb = st.table;
      if (tb) for (const row of [...(tb.rows ?? []), ...(tb.totals ? [tb.totals] : [])]) for (const c of tb.columns ?? []) {
        if (c.money && typeof row[c.key] === "number") statement(`${fo.title} statement`, `Statement ${st.id}: ${st.title}`, st.page, `${row.desc ?? ""}: ${c.label}`, null, row[c.key], `${doc.formId}:statement ${st.id} table`);
      }
    }
    if (!opts.short) for (const ws of doc.worksheets ?? []) for (const l of ws.lines ?? []) {
      if (typeof l.amount !== "number" || l.amount === 0) continue;
      const negative = l.amount < 0, abs = Math.abs(l.amount), phrase = phraseOf(String(l.label));
      lines.push({
        table: ws.title, item: String(l.label).slice(0, 90), reference: `${money(abs, negative)}. ${ws.title}, line ${l.line}`,
        file, kind: "amount", amounts: [abs],
        // A reader names the worksheet by its title ("Qualified Dividends and Capital Gain Tax Worksheet, line 10").
        anchors: [["worksheet", norm(String(l.line))], ...(phraseOf(ws.title) ? [[phraseOf(ws.title)!, norm(String(l.line))]] : []), ...(phrase ? [[phrase]] : [])],
        locators: [{ form: fo.form, schedule: `Worksheet ${ws.id}`, line: l.line ?? null }], pages: [ws.page],
        value: String(l.amount), ...(negative ? { negative: true as const } : {}), source: `${doc.formId}:worksheet ${ws.id}`,
      });
    }
  }

  // ── The return summary page ──
  const rs = key.returnSummary;
  if (rs && !opts.fieldsOnly && !opts.forms && !opts.short && h === 0) {
    const pages = Array.from({ length: rs.pages ?? 1 }, (_, i) => rs.page + i);
    for (const sec of rs.sections ?? []) for (const l of sec.lines ?? []) {
      if (typeof l.amount !== "number" || l.amount === 0) continue;
      const negative = l.amount < 0, abs = Math.abs(l.amount), phrase = phraseOf(String(l.label));
      lines.push({
        table: `Return summary: ${sec.title}`, item: String(l.label).slice(0, 90), reference: `${money(abs, negative)}. Return summary, ${sec.title}`,
        file, kind: "amount", amounts: [abs], anchors: phrase ? [["summary", phrase], [phrase]] : [["summary"]],
        locators: [{ form: "Return summary", schedule: sec.title, line: null }], pages,
        value: String(l.amount), ...(negative ? { negative: true as const } : {}), source: `returnSummary:${sec.id}`,
      });
    }
  }

  // Number the lines; note which share an amount (an answer with it can match any of them).
  const numbered: ReferenceLine[] = lines.map((l, i) => ({ line: i + 1, ...l }));
  const byAmount = new Map<number, number[]>();
  for (const l of numbered) if (l.kind === "amount" && l.amounts![0] !== 0) byAmount.set(l.amounts![0], [...(byAmount.get(l.amounts![0]) ?? []), l.line]);
  for (const l of numbered) {
    const same = l.kind === "amount" && l.amounts![0] !== 0 ? byAmount.get(l.amounts![0])!.filter((n) => n !== l.line) : [];
    if (same.length) l.same_amount_lines = same;
  }
  const planted = (key.errors ?? []).filter((e: any) => (e.household ?? 0) === h)
    .map((e: any) => ({ id: String(e.id), type: String(e.type), description: String(e.description ?? "") }));

  return {
    note: `Reference lines for ${file} (tax year ${taxYear}, household ${h}), written from its answer key by the 1040 generator. `
      + "Every value is synthetic and is what the packet prints, on the page it prints it. Amount lines match a value and one anchor "
      + "alternative; text lines match one keyword alternative. `amounts` are absolute values: `negative` marks a value printed as negative. "
      + (planted.length ? "Planted errors are listed as printed, with `planted_error.correct` beside them. " : "")
      + "`same_amount_lines` lists other lines with the same amount.",
    file, tax_year: taxYear, household: h, entities: [...entities], planted_errors: planted, lines: numbered,
  };
}
