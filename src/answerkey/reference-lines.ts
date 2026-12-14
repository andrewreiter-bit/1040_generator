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
   * For a Form 1120-S or 1065 packet: page 1's main lines, Schedule K, the totals of Schedules L, M-1 and M-2,
   * Form 1125-E's total, Form 1125-A's inventories and cost of goods sold, Form 4562 lines 14, 17 and 22, and
   * Form 8825's lines 19 to 23, Form 4797's line 17, Schedule A (Form 8825)'s total for each property (line 31), and Schedule M-3 (Form 1065)
   * Part I line 11 and Part II line 26, columns (a) and (d), and Schedule D's lines 7 and 15.
   * Totals stand for Schedule B's payer rows and Schedule E's row per K-1. $0 values are left out, as is a line
   * that repeats an amount already listed from the same form (1z after 1a).
   */
  short?: boolean;
}

/** Forms in the short list, and which of their lines (all if no test; the test sees the line and the map key). */
const SHORT: Record<string, ((line: string | null, key: string) => boolean) | null> = {
  f1040: null, f1040sr: null, f1040s1: null, f1040s2: null, f1040s3: null, f1040sa: null, f1040sb: null, f1040sd: null, f1040se: null,
  fw2: (l) => l === "1" || l === "2",
  // Income boxes: 1-11 on a partnership K-1, 1-10 on an S corporation's, 1-8 on an estate or trust's.
  f1065sk1: (l) => /^\d+/.test(l ?? "") && parseInt(l!) <= 11,
  f1120ssk1: (l) => /^\d+/.test(l ?? "") && parseInt(l!) <= 10,
  f1041sk1: (l) => /^\d+/.test(l ?? "") && parseInt(l!) <= 8,
  // Form 1120-S: item F, page 1's receipts, cost of goods sold, payroll, depreciation and totals, Schedule K, and the totals of
  // Schedules L, M-1 and M-2; Form 1125-E's total.
  f1120s: (_, k) => /^(F\.totalAssets|line(1a|1c|2|6|7|8|14|21|22)|K\w+|L(15|24|27)\.[bd]|M1\.line[18]|M2\.line[178]\.a)$/.test(k),
  f1125e: (_, k) => k === "line2",
  // Form 1065: item F, page 1's receipts, cost of goods sold, salaries, guaranteed payments and totals, Schedule K, the Analysis
  // of Net Income, and the totals of Schedules L, M-1 and M-2.
  f1065: (_, k) => /^(F\.totalAssets|line(1a|1c|2|8|9|10|22|23)|K\w+|analysis\.line1|L(14|21|22)\.[bd]|M1\.line[159]|M2\.line[139])$/.test(k),
  f8825: (_, k) => /^line(19\.[A-D5-8]|20a|20b|21|23)$/.test(k),
  f4797: (_, k) => k === "line17" || k === "line7" || k === "line18b",
  f4562: (_, k) => /^line(14|17|22)$/.test(k),
  f1125a: (_, k) => /^line[178]$/.test(k),
  f8825sa: (_, k) => /^line31\.[A-D]$/.test(k),
  // Part I line 11; and Part II line 26 when Parts II and III replace Schedule M-1.
  f1065sm3: (_, k) => k === "line11" || /^part2\.line26\.[ad]$/.test(k),
  // Schedule D: the net short- and long-term gains.
  f1120ssd: (_, k) => /^line(7|15)$/.test(k),
  f1065sd: (_, k) => /^line(7|15)$/.test(k),
  // Schedule K-2: total gross income and net income, and each foreign tax.
  f1065sk2: (_, k) => /^partII\.line(24|55)\.g$|^partIII\.s4\.line1\.[A-F]\.g$/.test(k),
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
const fromEntity = (formId: string) => /^(fw2|fw2g|f1099|f1098|f1095|f3921|f3922|f5498)|sk[13]$/.test(formId);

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
  if (id === "f8995ab") return { form: "8995-A", schedule: "B", title: "Form 8995-A, Schedule B" };
  if (id === "f8825sa") return { form: "8825", schedule: "A", title: "Schedule A (Form 8825)" };
  if (id === "f1065sm3") return { form: "1065", schedule: "M-3", title: "Schedule M-3 (Form 1065)" };
  if (id === "f1065sb1") return { form: "1065", schedule: "B-1", title: "Schedule B-1 (Form 1065)" };
  if (id === "f1065sc") return { form: "1065", schedule: "C", title: "Schedule C (Form 1065)" };
  if (id === "f1120ssd") return { form: "1120-S", schedule: "D", title: "Schedule D (Form 1120-S)" };
  if (id === "f1065sd") return { form: "1065", schedule: "D", title: "Schedule D (Form 1065)" };
  if (id === "f1065sk2") return { form: "1065", schedule: "K-2", title: "Schedule K-2 (Form 1065)" };
  if (id === "f1065sk3") return { form: "1065", schedule: "K-3", title: "Schedule K-3 (Form 1065)" };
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
  f1040s1: { "4": "Other gains or (losses) from Form 4797" },
  f1041sk1: { "1": "Interest income" },
  f1040sse: { "2": "Net profit or (loss) from Schedule C and Schedule K-1 (Form 1065), box 14, code A" },
  f1065sk1: { "1": "Ordinary business income (loss)" },
  f1120ssk1: { "1": "Ordinary business income (loss)" },
};

/** Schedule L rows (Form 1120-S): the row's name; a "less" row's (b)/(d) column is the net of its pair. */
const SCH_L: Record<string, string> = {
  "1": "Cash", "2a": "Trade notes and accounts receivable", "2b": "Less allowance for bad debts", "3": "Inventories", "10a": "Buildings and other depreciable assets",
  "10b": "Less accumulated depreciation", "15": "Total assets", "16": "Accounts payable", "17": "Mortgages, notes, bonds payable in less than 1 year",
  "19": "Loans from shareholders", "20": "Mortgages, notes, bonds payable in 1 year or more", "22": "Capital stock", "23": "Additional paid-in capital",
  "24": "Retained earnings", "27": "Total liabilities and shareholders' equity",
};
const SCH_L_NET: Record<string, string> = { "2b": "Trade notes and accounts receivable, net", "10b": "Buildings and other depreciable assets, net" };
const SCH_M1: Record<string, string> = {
  "1": "Net income (loss) per books", "3a": "Depreciation recorded on books not on Schedule K", "3": "Expenses recorded on books not on Schedule K",
  "4": "Add lines 1 through 3", "6a": "Depreciation on Schedule K not charged against book income", "6": "Deductions on Schedule K not charged against book income",
  "7": "Add lines 5 and 6", "8": "Income (loss) (Schedule K, line 18)",
};
const SCH_M2: Record<string, string> = {
  "1": "Balance at beginning of tax year", "2": "Ordinary income from page 1, line 22", "3": "Other additions", "4": "Loss from page 1, line 22",
  "5": "Other reductions", "6": "Combine lines 1 through 5", "7": "Distributions", "8": "Balance at end of tax year",
};
const F8825: Record<string, string> = {
  "2a": "Gross rents", "2c": "Total rental real estate income", "3": "Advertising", "5": "Cleaning and maintenance", "7": "Insurance",
  "8": "Interest", "9": "Legal and other professional fees", "10": "Real estate taxes", "11": "Repairs", "12": "Utilities",
  "13": "Wages and salaries", "14": "Depreciation", "17": "Other deductions", "18": "Total rental real estate expenses", "19": "Income or (loss)",
};
/**
 * Form 4797, as filled for an entity's furnishings sale (Part III property A, the summary and Part II). The
 * names avoid "line N", since each line's anchor is its own line number and many lines hold the same amount.
 */
const F4797: Record<string, string> = {
  "1a": "Gross proceeds reported on Form 1099-B or 1099-S", "6": "Gain from line 32", "7": "Net section 1231 gain or (loss)",
  "8": "Nonrecaptured net section 1231 losses from prior years", "9": "Line 7 less line 8 (to Schedule D)",
  "11": "Loss from line 7", "12": "Gain from line 7 or amount from line 8", "18b": "Ordinary gain or (loss), redetermined",
  "30": "Total gains for all properties", "31": "Total ordinary income from recapture",
  "32": "Section 1231 gain from Part III", "13": "Gain from Part III", "17": "Ordinary gains and losses, combined",
};
/** Form 4797 Part III, by property column (furnishings in A; a building in A or B). */
const F4797_III: Record<string, string> = {
  "20": "Gross sales price", "21": "Cost or other basis", "22": "Depreciation allowed or allowable", "23": "Adjusted basis", "24": "Total gain",
  "25a": "Section 1245 depreciation", "25b": "Section 1245 gain (recapture)", "26a": "Additional depreciation after 1975",
  "26b": "Section 1250 recapture (applicable percentage)", "26c": "Line 24 less additional depreciation", "26d": "Additional depreciation after 1969 and before 1976",
  "26e": "Smaller of line 26c or 26d", "26g": "Section 1250 gain (recapture)",
};
/** Form 4797 Part I line 2, by column. */
const F4797_LINE2: Record<string, string> = { d: "Gross sales price", e: "Depreciation allowed or allowable", f: "Cost or other basis", g: "Gain or (loss)" };
/** Schedule A (Form 8825): the lines used here (line 30 holds only guaranteed payments), and line 31 (each property's Form 8825 line 17). */
const F8825SA: Record<string, string> = {
  "4": "Common charges", "9": "Homeowner association fee", "11": "Landscaping", "13": "Management fee", "14": "Other taxes",
  "20": "Turnover expenses", "30": "Other (guaranteed payments to partners)", "31": "Total other deductions",
};
/** Schedule M-3 (Form 1065) Part I: the amounts filled here (box C's receipts beside the box). */
const F1065SM3: Record<string, [string, string]> = {
  "line4a": ["4a", "Worldwide consolidated net income (loss) from income statement source"],
  "line11": ["11", "Net income (loss) per income statement of the partnership"],
  "line12a.assets": ["12a", "Total assets, included on Part I, line 4"],
  "line12a.liabilities": ["12a", "Total liabilities, included on Part I, line 4"],
  "C.amount": ["C", "Total receipts for the tax year"],
};
/** Schedule M-3 (Form 1065) Parts II and III: the lines filled here, and the four columns. */
const F1065SM3_PART2: Record<string, string> = {
  "6": "U.S. dividends", "11": "Interest income", "15": "Cost of goods sold", "21a": "Book gain or loss on dispositions of assets",
  "21b": "Gross capital gains from Schedule D", "21c": "Gross capital losses from Schedule D", "21d": "Net gain (loss) from Form 4797",
  "21g": "Other gain (loss) on disposition of assets", "23": "Total income (loss) items",
  "24": "Total expense/deduction items", "25": "Other items with no differences", "26": "Reconciliation totals",
};
const F1065SM3_PART3: Record<string, string> = {
  "9": "Guaranteed payments", "13": "Charitable contribution of cash and tangible property", "25": "Depreciation", "26": "Bad debt expense",
  "27": "Interest expense", "31": "Total expense/deduction items",
};
const F1065SM3_COLUMN: Record<string, [string, string]> = {
  a: ["per income statement", "income statement"], b: ["temporary difference", "temporary difference"],
  c: ["permanent difference", "permanent difference"], d: ["per tax return", "tax return"],
};
/** Form 8916-A: the no-difference lines and totals filled here (cost of goods sold, interest income and expense). */
const F8916A: Record<string, [string, string]> = {
  "part1.line7": ["7", "Cost of goods sold, other items with no differences"], "part1.line8": ["8", "Total cost of goods sold"],
  "part2.line6": ["6", "Other interest income"], "part2.line7": ["7", "Total interest income"],
  "part3.line4": ["4", "Other interest expense"], "part3.line5": ["5", "Total interest expense"],
};
/** Schedule D (Form 1120-S or 1065): lines 1a and 8a by column, and the net lines. */
// Schedules K-2 and K-3 (Form 1065): Part II's lines, Part III Section 2's, and the columns.
const K2_PART2: Record<string, string> = {
  "1": "Sales", "2": "Gross income from performance of services", "3": "Gross rental real estate income", "5": "Guaranteed payments",
  "6": "Interest income", "7": "Ordinary dividends", "8": "Qualified dividends", "11": "Net short-term capital gain",
  "12": "Net long-term capital gain", "15": "Net section 1231 gain", "24": "Total gross income", "25": "Expenses allocable to sales income",
  "26": "Expenses allocable to gross income from performance of services", "27": "Net short-term capital loss",
  "28": "Net long-term capital loss", "30": "Net section 1231 loss", "33": "Allocable rental expenses—depreciation, depletion, and amortization",
  "34": "Allocable rental expenses—other than depreciation, depletion, and amortization", "37": "Depreciation not included on line 33 or line 35",
  "38": "Charitable contributions", "41": "Other interest expense—business", "42": "Other interest expense—investment",
  "43": "Other interest expense—passive activity", "54": "Total deductions", "55": "Net income (loss)",
};
const K2_ASSETS: Record<string, string> = {
  "1": "Total average value of assets", "6a": "Total assets used for apportionment", "6b": "Assets attracting business interest expense",
  "6c": "Assets attracting investment interest expense", "6d": "Assets attracting passive activity interest expense",
};
const K2_COLUMN: Record<string, string> = {
  a: "U.S. source", b: "foreign branch category income", c: "passive category income", d: "general category income",
  e: "other category income", f: "sourced by partner", g: "total",
};
const ENTITY_SD: Record<string, string> = { "1a": "Short-term totals from Form 1099-B (basis reported)", "8a": "Long-term totals from Form 1099-B (basis reported)",
  "7": "Net short-term capital gain or (loss)", "15": "Net long-term capital gain or (loss)" };
const ENTITY_SD_COLUMN: Record<string, [string, string]> = { d: ["proceeds", "proceeds"], e: ["cost or other basis", "cost"], h: ["gain or (loss)", "gain"] };
const F4562: Record<string, string> = {
  "14": "Special depreciation allowance", "17": "MACRS deductions for assets placed in service in prior tax years", "22": "Total depreciation",
};
const F4562_CLASS: Record<string, string> = {
  "19b": "5-year property", "19c": "7-year property", "19e": "15-year property", "19i": "Residential rental property", "19j": "Nonresidential real property",
};
const F4562_COLUMN: Record<string, [string, string]> = { c: ["basis for depreciation", "basis"], g: ["depreciation deduction", "depreciation deduction"] };
const F1120S_PAGE1: Record<string, string> = { "1a": "Gross receipts or sales", "2": "Cost of goods sold", "3": "Gross profit", "14": "Depreciation" };
const F1125A: Record<string, string> = {
  "1": "Inventory at beginning of year", "2": "Purchases", "3": "Cost of labor", "4": "Additional section 263A costs", "5": "Other costs",
  "6": "Total", "7": "Inventory at end of year", "8": "Cost of goods sold",
};
/** Form 1065's Schedule L rows, page 1 lines and Schedules M-1 and M-2 (its line numbers differ from the 1120-S's). */
const SCH_L_1065: Record<string, string> = {
  "1": "Cash", "2a": "Trade notes and accounts receivable", "2b": "Less allowance for bad debts", "3": "Inventories", "9a": "Buildings and other depreciable assets",
  "9b": "Less accumulated depreciation", "11": "Land", "14": "Total assets", "16": "Mortgages, notes, bonds payable in less than 1 year",
  "18": "All nonrecourse loans", "19b": "Mortgages, notes, bonds payable in 1 year or more", "21": "Partners' capital accounts",
  "22": "Total liabilities and capital",
};
const SCH_L_1065_NET: Record<string, string> = { "2b": "Trade notes and accounts receivable, net", "9b": "Buildings and other depreciable assets, net" };
const F1065_PAGE1: Record<string, string> = {
  "1a": "Gross receipts or sales", "2": "Cost of goods sold", "3": "Gross profit", "9": "Salaries and wages (other than to partners)", "16a": "Depreciation", "16c": "Depreciation, net",
  "23": "Ordinary business income (loss)",
};
const F1065_K: Record<string, string> = { "9a": "Net long-term capital gain (loss)", "9c": "Unrecaptured section 1250 gain", "10": "Net section 1231 gain (loss)" };
const SCH_M1_1065: Record<string, string> = {
  "1": "Net income (loss) per books", "3": "Guaranteed payments (other than health insurance)", "5": "Add lines 1 through 4",
  "9": "Income (loss) (Analysis of Net Income (Loss) per Return, line 1)",
};
const SCH_M2_1065: Record<string, string> = {
  "1": "Balance at beginning of year", "2a": "Capital contributed, cash", "3": "Net income (loss)", "5": "Add lines 1 through 4",
  "6a": "Distributions, cash", "8": "Add lines 6 and 7", "9": "Balance at end of year",
};
/** Form 8582 Part IX, by map key: [line, name]. */
const F8582_IX: Record<string, [string, string]> = {
  "1a": ["1a", "Net loss plus prior year unallowed loss"], "1b": ["1b", "Net income"], "1c": ["1c", "Net loss, column (b)"],
  unallowed: ["1c", "Unallowed loss, column (d)"], allowed: ["1c", "Allowed loss, column (e)"],
};
/** The Analysis of Net Income (Loss) per Return is a part of Form 1065 without a schedule letter. */
const ANALYSIS = "Analysis of Net Income (Loss)";
const F1120S_K: Record<string, string> = { "8a": "Net long-term capital gain (loss)", "8c": "Unrecaptured section 1250 gain", "9": "Net section 1231 gain (loss)" };

/**
 * Form 1120-S and Form 1125-E fields, named from their map keys: the schedule (K, L, M-1, M-2) matters
 * because their line numbers repeat page 1's. Null: not an amount a reader would be asked for.
 * Undefined: not one of these forms' keyed fields (named from its label as usual).
 */
function entityField(formId: string, key: string, fields: any[]): { schedule: string | null; line: string; item: string; anchor?: string[]; phrase?: string; only?: boolean } | null | undefined {
  if (formId === "f1120s") {
    if (/^(B\.activityCode|I\.shareholders)$/.test(key)) return null;
    let m = key.match(/^line(\w+)$/);
    if (m && F1120S_PAGE1[m[1]]) return { schedule: null, line: m[1], item: F1120S_PAGE1[m[1]] };
    if ((m = key.match(/^K(\d+[a-z]?)$/))) return F1120S_K[m[1]] ? { schedule: "K", line: m[1], item: F1120S_K[m[1]] } : { schedule: "K", line: m[1], item: "" };
    if ((m = key.match(/^L(\d+[a-z]?)\.([abcd])$/))) {
      const when = m[2] === "a" || m[2] === "b" ? "beginning of year" : "end of year";
      const net = (m[2] === "b" || m[2] === "d") && SCH_L_NET[m[1]];
      return { schedule: "L", line: m[1], item: `${net || SCH_L[m[1]] || `Line ${m[1]}`}, ${when}, column (${m[2]})` };
    }
    if ((m = key.match(/^M1\.line(\w+?)(\.depreciation)?$/))) return { schedule: "M-1", line: m[1], item: SCH_M1[m[1]] ?? `Line ${m[1]}` };
    if ((m = key.match(/^M2\.line(\d)\.a$/))) return { schedule: "M-2", line: m[1], item: `${SCH_M2[m[1]]}, accumulated adjustments account` };
    return undefined;
  }
  if (formId === "f1065") {
    if (/^(C\.activityCode|I\.k1Count)$/.test(key)) return null;
    let m = key.match(/^line(\w+)$/);
    if (m && F1065_PAGE1[m[1]]) return { schedule: null, line: m[1], item: F1065_PAGE1[m[1]] };
    if ((m = key.match(/^K(\d+[a-z]?)$/))) return { schedule: "K", line: m[1], item: F1065_K[m[1]] ?? "" };
    if ((m = key.match(/^L(\d+[a-z]?)\.([abcd])$/))) {
      const when = m[2] === "a" || m[2] === "b" ? "beginning of year" : "end of year";
      const net = (m[2] === "b" || m[2] === "d") && SCH_L_1065_NET[m[1]];
      return { schedule: "L", line: m[1], item: `${net || SCH_L_1065[m[1]] || `Line ${m[1]}`}, ${when}, column (${m[2]})` };
    }
    if ((m = key.match(/^M1\.line(\w+)$/))) return { schedule: "M-1", line: m[1], item: SCH_M1_1065[m[1]] ?? `Line ${m[1]}` };
    if ((m = key.match(/^M2\.line(\w+)$/))) return { schedule: "M-2", line: m[1], item: SCH_M2_1065[m[1]] ?? `Line ${m[1]}` };
    if (key === "analysis.line1") return { schedule: ANALYSIS, line: "1", item: "Net income (loss)" };
    if ((m = key.match(/^analysis\.(2[ab])\.(active|passive)$/))) {
      return { schedule: ANALYSIS, line: m[1], item: `${m[1] === "2a" ? "General" : "Limited"} partners, individual (${m[2]})` };
    }
    return undefined;
  }
  if (formId === "f8825") {
    if (/^line1\./.test(key)) return null;   // property type codes and day counts
    if (key === "line21") return { schedule: null, line: "21", item: "Net gain from dispositions of rental real estate", anchor: ["form 8825", "line 21"], only: true };
    const m = key.match(/^line(\w+)\.([A-D5-8])$/);
    if (m) {
      const address = String(fields.find((g: any) => g.key === `line1.${m[2]}.address`)?.value ?? "");
      return { schedule: null, line: m[1], item: `${F8825[m[1]] ?? `Line ${m[1]}`}, property ${m[2]}${address ? ` (${address.split(",")[0]})` : ""}`,
        anchor: [`property ${m[2].toLowerCase()}`, norm(m[1])] };
    }
    return undefined;
  }
  if (formId === "f8825sa") {
    const m = key.match(/^line(\d+)\.([A-D])$/);
    // A second copy (properties 5–8) uses the same keys: the column's heading names its property.
    const p = m && String(fields.find((g: any) => g.key === `property.${m[2]}`)?.value || m[2]);
    if (m) return { schedule: null, line: m[1], item: `${F8825SA[m[1]] ?? `Line ${m[1]}`}, property ${p}`, anchor: [`property ${p!.toLowerCase()}`, norm(m[1])] };
    return null;   // the property letters over the columns
  }
  if (formId === "f1065sc") return null;   // name, EIN and Yes/No answers only
  if (formId === "f1065sb1") return null;   // name, EIN and the majority partner's name, SSN, citizenship and percentage: no lines
  if (formId === "f1120ssd" || formId === "f1065sd") {
    const m = key.match(/^line(1a|8a|7|15)(?:\.([deh]))?$/);
    if (!m) return null;   // name, EIN and the opportunity fund question
    // Lines 7 and 15 repeat Schedule K's gains, and column (h) usually repeats them, so those name Schedule D
    // and the line and get no phrase anchor ("net short" would meet Schedule K's line too).
    if (!m[2]) return { schedule: null, line: m[1], item: ENTITY_SD[m[1]], anchor: ["schedule d", m[1]], phrase: "" };
    const [col, word] = ENTITY_SD_COLUMN[m[2]];
    return { schedule: null, line: m[1], item: `${ENTITY_SD[m[1]]}, ${col}`, anchor: ["schedule d", m[1], word], ...(m[2] === "h" ? { phrase: "" } : {}) };
  }
  if (formId === "f1065sk2" || formId === "f1065sk3") {
    // Every cell names its part, line, row and column: a line's rows, its columns (U.S. source and total are
    // often the same amount) and the K-2 and each K-3 repeat amounts, so anchors carry all four.
    const k = formId === "f1065sk2" ? "schedule k 2" : "schedule k 3";
    const country = (pre: string) => String(fields.find((g: any) => g.key === `${pre}.country`)?.value ?? "");
    let m = key.match(/^partII\.line(\d+)(?:\.([ABC]))?\.([a-g])$/);
    if (m) {
      const [, line, row, col] = m;
      const where = row ? `${country(`partII.line${line}.${row}`)} (row ${row})` : line === "24" ? "all countries" : "";
      return { schedule: "Part II", line, item: `${K2_PART2[line] ?? `Line ${line}`}${where ? `, ${where}` : ""}, column (${col}) ${K2_COLUMN[col]}`,
        anchor: [k, "part ii", `line ${line}`, ...(row ? [`row ${row.toLowerCase()}`] : line === "24" ? ["all countries"] : []), `column ${col}`], phrase: "", only: true };
    }
    if ((m = key.match(/^partIII\.s2\.line(\w+)\.([a-g])$/))) {
      const [, line, col] = m;
      return { schedule: "Part III, Section 2", line, item: `${K2_ASSETS[line] ?? `Line ${line}`}, column (${col}) ${K2_COLUMN[col]}`,
        anchor: [k, "section 2", `line ${line}`, `column ${col}`], phrase: "", only: true };
    }
    if ((m = key.match(/^partIII\.s4\.line1\.([A-F])\.(d\.foreign|g)$/))) {
      const [, row, col] = m;
      const pre = `partIII.s4.line1.${row}`;
      const type = String(fields.find((g: any) => g.key === `${pre}.type`)?.value ?? "");
      const what = type === "WHTD" ? "withholding on dividends" : type === "WHTI" ? "withholding on interest" : type;
      return { schedule: "Part III, Section 4", line: "1", item: `Foreign taxes, ${country(pre)} ${what} (row ${row}), ${col === "g" ? "column (g) total" : "column (d) passive category income, foreign"}`,
        anchor: [k, "section 4", `row ${row.toLowerCase()}`, `column ${col[0]}`], phrase: "", only: true };
    }
    return null;   // names, numbers, check boxes, country codes and types of tax
  }
  if (formId === "f8916a") {
    const m = key.match(/^(part[123]\.line\d)\.([abcd])$/);
    const x = m && F8916A[m[1]];
    if (!x) return null;   // names and EINs
    const part = { "1": "I", "2": "II", "3": "III" }[m![1][4]]!;
    const [col, word] = F1065SM3_COLUMN[m![2]];
    return { schedule: null, line: x[0], item: `${x[1]}, ${col} (Part ${part})`, anchor: [`part ${part.toLowerCase()}`, x[0], word] };
  }
  if (formId === "f1065sm3") {
    const p = key.match(/^part([23])\.line(\w+)\.([abcd])$/);
    if (p) {
      const name = (p[1] === "2" ? F1065SM3_PART2 : F1065SM3_PART3)[p[2]] ?? `Line ${p[2]}`;
      const [col, word] = F1065SM3_COLUMN[p[3]];
      // "U.S. dividends" would give the phrase "u s", which any "U.S." meets; line 21d's "net gain" would meet
      // Form 8825 line 21 (the same amount), so it has none.
      return { schedule: null, line: p[2], item: `${name}, ${col} (Part ${p[1] === "2" ? "II" : "III"})`, anchor: [`part ${p[1] === "2" ? "ii" : "iii"}`, norm(p[2]), word],
        ...(p[1] === "2" && p[2] === "6" ? { phrase: "dividends" } : p[1] === "2" && p[2] === "21d" ? { phrase: "" } : {}) };
    }
    const x = F1065SM3[key];
    return x ? { schedule: null, line: x[0], item: x[1] } : null;   // name, EIN and the checkboxes
  }
  if (formId === "f8582") {
    // Part IX: three blocks of the same lines, each named by the form or schedule its block is for.
    const m = key.match(/^partIX\.(\d)\.(1a|1b|1c|unallowed|allowed)$/);
    if (m) {
      const form = fields.find((f) => f.key === `partIX.${m[1]}.form`)?.value ?? `form ${m[1]}`;
      const [line, name] = F8582_IX[m[2]];
      return { schedule: "Part IX", line, item: `${name} (${form})`, anchor: ["part ix", norm(line), norm(String(form))], only: true };
    }
    const t = key.match(/^partIX\.total\.(1c|unallowed|allowed)$/);
    if (t) return { schedule: "Part IX", line: "1c", item: `Total, ${F8582_IX[t[1]][1]}`, anchor: ["part ix", "total"], only: true };
    return undefined;
  }
  if (formId === "f1125a") {
    const m = key.match(/^line(\d)$/);
    if (m) return { schedule: null, line: m[1], item: F1125A[m[1]], anchor: [norm(F1125A[m[1]])] };
    return null;   // the method checkboxes
  }
  if (formId === "f4797") {
    // Every amount names its line, and Part III's and line 2's their column or row: the same amount is often on
    // several lines (a gain on lines 24, 26c, 30 and 32, a sale's price on 20 and 24).
    let m = key.match(/^line(\d+[a-g]?)\.([A-D])$/);
    if (m) {
      if (!F4797_III[m[1]]) return null;
      return { schedule: null, line: m[1], item: `${F4797_III[m[1]]}, property ${m[2]}`, anchor: ["form 4797", `line ${norm(m[1])}`, `property ${m[2].toLowerCase()}`], only: true };
    }
    if ((m = key.match(/^line2\.(\d)\.([defg])$/))) {
      return { schedule: null, line: "2", item: `${F4797_LINE2[m[2]]}, line 2 row ${m[1]}`, anchor: ["form 4797", "line 2", `row ${m[1]}`, norm(F4797_LINE2[m[2]])], phrase: "", only: true };
    }
    m = key.match(/^line(\w+)$/);
    if (!m || !F4797[m[1]]) return null;   // the descriptions and dates
    return { schedule: null, line: m[1], item: F4797[m[1]], anchor: ["form 4797", `line ${norm(m[1])}`], only: true };
  }
  if (formId === "f4562") {
    let m = key.match(/^line(\d+)$/);
    if (m && F4562[m[1]]) return { schedule: null, line: m[1], item: F4562[m[1]] };
    if ((m = key.match(/^line(19[a-j])\.([bcdefg])$/))) {
      const col = F4562_COLUMN[m[2]];
      if (!col) return null;   // month and year placed in service, recovery period, convention and method
      return { schedule: null, line: m[1], item: `${F4562_CLASS[m[1]] ?? `Line ${m[1]}`}, ${col[0]}`, anchor: [norm(F4562_CLASS[m[1]] ?? m[1]), col[1]] };
    }
    return undefined;
  }
  if (formId === "f1125e") {
    const m = key.match(/^officer(\d+)\.(\w+)$/);
    if (m) {
      if (m[2] !== "compensation") return null;
      const name = fields.find((g: any) => g.key === `officer${m[1]}.name`)?.value;
      return { schedule: null, line: "1", item: `Compensation of officer${name ? ` ${name}` : ""}`, ...(name ? { anchor: [norm(String(name)), "compensation"] } : {}) };
    }
    if (key === "line2") return { schedule: null, line: "2", item: "Total compensation of officers" };
    if (key === "line4") return { schedule: null, line: "4", item: "Compensation of officers, less line 3" };
  }
  return undefined;
}

/** K-1 item L's boxes, whose labels are cut off ("Close parenthesis"). */
const ITEM_L: Record<string, string> = {
  beginning: "Beginning capital account", contributed: "Capital contributed during the year", currentYear: "Current year net income (loss)",
  otherIncrease: "Other increase (decrease)", withdrawals: "Withdrawals and distributions", ending: "Ending capital account",
};

const phraseOf = (item: string) => {
  const words = norm(item.replace(/\([^)]*\)/g, " ")).split(" ").filter(Boolean);
  return words.length >= 2 && !VERBS.test(words[0]) ? words.slice(0, 2).join(" ") : null;
};

/**
 * A worksheet's title phrase. One named for a schedule ("Schedule D Tax Worksheet") takes a third word, since
 * "schedule d" with a line number would also name that schedule's own line.
 */
const titlePhrase = (title: string) => {
  const p = phraseOf(title);
  return p && /^schedule [a-z0-9]+$/.test(p) ? norm(title).split(" ").slice(0, 3).join(" ") : p;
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
    // "(attach Form 8582 if required)" or "(attach Schedule D (Form 1120-S))", cut off or not
    .replace(/\s*\((attach|see|if)\b(?:[^()]|\([^()]*\)?)*\)?$/i, "")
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
  const corp = key.entity?.type === "1120-S" ? key.entity.corporation : undefined;
  const partnership = key.entity?.type === "1065" ? key.entity.partnership : undefined;
  if (partnership) {
    // An entity packet (fill:1065): the partnership, not the household whose K-1 it was derived from.
    const f1065 = (key.documents ?? []).find((d: any) => d.formId === "f1065");
    const p1 = f1065?.pages?.start ? [f1065.pages.start] : [];
    const p2 = f1065?.pages?.start ? [f1065.pages.start + 1] : [];
    const short = norm(String(partnership.name).replace(/,?\s+(lp|llc|llp)\.?$/i, ""));
    text("Partnership name", `${partnership.name}. Form 1065`, [[short]], p1, "entity.partnership.name");
    text("Tax year", `${taxYear}. Form 1065`, [[String(taxYear), "1065"]], p1, "packet.taxYear");
    if (STATES[partnership.state]) text("State", `${STATES[partnership.state]}. Form 1065 address`, [[norm(STATES[partnership.state])]], p1, "entity.partnership.state");
    text("Entity type", `${partnership.entityType === "LP" ? "Domestic limited partnership" : "Domestic limited liability company"}. Form 1065, Schedule B, question 1`,
      partnership.entityType === "LP" ? [["limited partnership"]] : [["limited liability company"], ["llc"]], p2, "entity.partnership.entityType");
    text("Business activity", `${partnership.activity}: ${partnership.product}. Form 1065, items A and B`, [[norm(partnership.product)]], p1, "entity.partnership.activity");
    text("Partners", `${partnership.partners.length}. Form 1065, item I`, [["partners", String(partnership.partners.length)], ["k 1", String(partnership.partners.length)]], p1, "entity.partnership.partners");
    text("Accounting method", `${partnership.accounting === "cash" ? "Cash" : "Accrual"}. Form 1065, item H`, [[partnership.accounting]], p1, "entity.partnership.accounting");
  }
  if (corp) {
    // An entity packet (fill:1120s): the corporation, not the household whose K-1 it was derived from.
    const f1120s = (key.documents ?? []).find((d: any) => d.formId === "f1120s");
    const p1 = f1120s?.pages?.start ? [f1120s.pages.start] : [];
    const short = norm(String(corp.name).replace(/,?\s+(inc|corp|co|llc|ltd)\.?$/i, ""));
    text("Corporation name", `${String(corp.name).replace(/\.$/, "")}. Form 1120-S`, [[short]], p1, "entity.corporation.name");
    text("Tax year", `${taxYear}. Form 1120-S`, [[String(taxYear), "1120 s"]], p1, "packet.taxYear");
    if (STATES[corp.state]) text("State", `${STATES[corp.state]}. Form 1120-S address`, [[norm(STATES[corp.state])]], p1, "entity.corporation.state");
    text("Business activity", `${corp.activity}: ${corp.product}. Form 1120-S, Schedule B, question 2`, [[norm(corp.product)]], f1120s?.pages?.start ? [f1120s.pages.start + 1] : [], "entity.corporation.activity");
    text("Shareholders", `${corp.shareholders.length}. Form 1120-S, item I`, [["shareholders", String(corp.shareholders.length)]], p1, "entity.corporation.shareholders");
    text("Accounting method", `${corp.accounting === "cash" ? "Cash" : "Accrual"}. Form 1120-S, Schedule B, question 1`, [[corp.accounting]], f1120s?.pages?.start ? [f1120s.pages.start + 1] : [], "entity.corporation.accounting");
  }
  const entityPacket = !!(corp || partnership);
  const names = [`${t.firstName} ${t.lastName}`, t.spouseFirstName ? `${t.spouseFirstName} ${t.spouseLastName}` : ""].filter(Boolean);
  if (!entityPacket) text("Taxpayer name(s)", `${names.join(" and ")}. Form 1040`, [[norm(t.lastName)]], pagesOf((f) => /name/i.test(f.type ?? "") || /^names?$|first|last/i.test(f.key ?? "")), "taxpayer.name");
  const fs = entityPacket ? undefined : FILING_STATUS[t.filingStatus];
  if (fs) text("Filing status", `${fs.name}. Form 1040`, fs.keywords, pagesOf((f) => f.type === "filing_status" || /filing/i.test(f.key ?? "")), "taxpayer.filingStatus");
  if (!entityPacket) text("Tax year", `${taxYear}. Form 1040`, [[String(taxYear), "1040"]], page1, "packet.taxYear");
  if (!entityPacket && STATES[t.state]) text("State of residence", `${STATES[t.state]}. Form 1040 address`, [[norm(STATES[t.state])]], pagesOf((f) => f.type === "state" || /state/i.test(f.key ?? "")), "taxpayer.state");
  const deps: any[] = entityPacket ? [] : t.dependents ?? [];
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
      const ent = entityField(doc.formId, String(f.key ?? ""), doc.fields ?? []);
      if (ent === null) continue;
      const line = ent ? ent.line : lineOf(f);
      if (opts.short) {
        const keep = SHORT[doc.formId];
        // Schedule B's payer rows and Schedule E's row per K-1 repeat the documents: their totals stay.
        const perPayer = /^(int|div)\d+\./.test(f.key ?? "") || /^line(28|33)\.[A-Z]\./.test(f.key ?? "");
        if (a.amount === 0 || (keep && !keep(line, String(f.key ?? ""))) || perPayer || listed.has(a.amount)) continue;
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
      if (ent) { if (ent.item) item = ent.item; phrase = ent.phrase ?? phraseOf(item); }
      // A part without a schedule letter (Form 1065's Analysis of Net Income) is named as it is.
      const isPart = ent?.schedule === ANALYSIS || /^Part /.test(ent?.schedule ?? "");
      const sched = ent?.schedule ? `${isPart ? "" : "Schedule "}${ent.schedule}, ` : "";
      const where = line ? `${fo.title}, ${sched}${/^item /.test(line) ? line : `${fo.schedule === "K-1" || /^W-/.test(fo.form) ? "box" : "line"} ${line}`}` : fo.title;
      const anchors: string[][] = [];
      // `only`: the cell's own anchor (with the entity, when there is one) and nothing else.
      if (ent?.only) anchors.push([...(entity ? [norm(entity)] : []), ...ent.anchor!]);
      else {
      if (ent?.schedule) anchors.push([isPart ? "analysis of net income" : `schedule ${norm(ent.schedule)}`, norm(line ?? "")]);
      if (ent?.anchor) anchors.push(ent.anchor);
      const lineWord = fo.schedule === "K-1" || /^W-/.test(fo.form) ? "box" : "line";
      if (entity) {
        if (line) anchors.push([norm(entity), /^item /.test(line) ? norm(line) : `${lineWord} ${norm(line)}`]);
        if (phrase) anchors.push([norm(entity), phrase]);
      } else if (line) {
        if (fo.form === "1040" && !fo.schedule) anchors.push([/^\d+$/.test(line) ? `line ${line}` : norm(line)]);
        else if (fo.schedule && fo.form === "1040") anchors.push([`schedule ${norm(fo.schedule)}`, norm(line)]);
        // Schedule M-3's line numbers repeat Form 1065 page 1's, so it anchors on the schedule, as Schedules K to M-2 do.
        // (Parts II and III repeat each other's line numbers too, so their cells anchor on the part and column instead.)
        else if (fo.schedule === "M-3") { if (!/^part[23]\./.test(String(f.key ?? ""))) anchors.push(["schedule m 3", norm(line)]); }
        // An entity's Schedule D repeats page 1's line numbers too, and anchors on "schedule d" (its own anchor).
        else if (fo.schedule === "D") { /* none */ }
        else if (!ent?.schedule) anchors.push([norm(fo.form), norm(line)]);
      }
      if (row && rowName) anchors.push([norm(String(rowName)), `${norm(line ?? "")}`].filter(Boolean));
      if (!entity && phrase) anchors.push([phrase]);
      }
      lines.push({
        table, item, reference: `${money(a.amount, a.negative)}. ${where}${entity ? ` (${entity})` : ""}`, file, kind: "amount",
        amounts: [a.amount], anchors, locators: [{ form: fo.form, schedule: ent?.only ? fo.schedule : ent?.schedule ?? fo.schedule, line }],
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
    const statement = (title: string, schedule: string, page: number, label: string, line: string | null, amount: number, source: string, own?: string[][]) => {
      if (amount === 0) return;
      const negative = amount < 0, abs = Math.abs(amount), phrase = phraseOf(label);
      lines.push({
        table: entity ? `${title}: ${entity}` : title, item: label.slice(0, 90),
        reference: `${money(abs, negative)}. ${fo.title}, ${schedule}${line ? `, line ${line}` : ""}${entity ? ` (${entity})` : ""}`,
        file, kind: "amount", amounts: [abs],
        anchors: own ?? [entity && phrase ? [norm(entity), phrase] : phrase ? [phrase] : [], entity ? [norm(entity)] : []].filter((x) => x.length),
        locators: [{ form: fo.form, schedule, line }], pages: [page], value: String(amount), ...(negative ? { negative: true as const } : {}), source,
      });
    };
    for (const st of doc.statements ?? []) {
      if (opts.short && !/summary/i.test(`${st.id} ${st.title}`)) continue;
      for (const l of st.lines ?? []) if (typeof l.amount === "number") statement(`${fo.title} statement`, `Statement ${st.id}: ${st.title}`, st.page, l.label, l.line ?? null, l.amount, `${doc.formId}:statement ${st.id}`);
      const tb = st.table;
      if (tb) for (const row of [...(tb.rows ?? []), ...(tb.totals ? [tb.totals] : [])]) for (const c of tb.columns ?? []) {
        // Schedules K-2 and K-3's translation statement repeats Section 4's amounts: its rows anchor on the
        // statement and the row (or its total), never on the entity alone.
        const k2 = /^f1065sk[23]$/.test(doc.formId)
          ? [[...(entity ? [norm(entity)] : []), norm(st.title), ...(row === tb.totals ? ["total"] : [norm(String(row.desc ?? "")).replace(/^[a-z]{2} /, "")])]] : undefined;
        if (c.money && typeof row[c.key] === "number") statement(`${fo.title} statement`, `Statement ${st.id}: ${st.title}`, st.page, `${row.desc ?? ""}: ${c.label}`, null, row[c.key], `${doc.formId}:statement ${st.id} table`, k2);
      }
    }
    if (!opts.short) for (const ws of doc.worksheets ?? []) for (const l of ws.lines ?? []) {
      if (typeof l.amount !== "number" || l.amount === 0) continue;
      const negative = l.amount < 0, abs = Math.abs(l.amount), phrase = phraseOf(String(l.label));
      // A line without a number (the carryover worksheet's, a statement's detail rows) is named by its words only.
      const ln = l.line == null || l.line === "" ? undefined : norm(String(l.line));
      lines.push({
        table: ws.title, item: String(l.label).slice(0, 90), reference: `${money(abs, negative)}. ${ws.title}${ln ? `, line ${l.line}` : ""}`,
        file, kind: "amount", amounts: [abs],
        // A reader names the worksheet by its title ("Qualified Dividends and Capital Gain Tax Worksheet, line 10").
        anchors: ln ? [["worksheet", ln], ...(titlePhrase(ws.title) ? [[titlePhrase(ws.title)!, ln]] : []), ...(phrase ? [[phrase]] : [])]
          : [...(titlePhrase(ws.title) ? [[titlePhrase(ws.title)!]] : []), ...(phrase ? [[phrase]] : [["worksheet"]])],
        locators: [{ form: fo.form, schedule: `Worksheet ${ws.id}`, line: ln ? l.line : null }], pages: [ws.page],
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
    note: `Reference lines for ${file} (tax year ${taxYear}, ${corp ? `Form 1120-S for ${corp.name}` : `household ${h}`}), written from its answer key by the 1040 generator. `
      + "Every value is synthetic and is what the packet prints, on the page it prints it. Amount lines match a value and one anchor "
      + "alternative; text lines match one keyword alternative. `amounts` are absolute values: `negative` marks a value printed as negative. "
      + (planted.length ? "Planted errors are listed as printed, with `planted_error.correct` beside them. " : "")
      + "`same_amount_lines` lists other lines with the same amount.",
    file, tax_year: taxYear, household: h, entities: [...entities], planted_errors: planted, lines: numbered,
  };
}
