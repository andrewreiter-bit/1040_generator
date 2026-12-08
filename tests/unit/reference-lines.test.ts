/**
 * Reference lines for a document reader evaluation (src/answerkey/reference-lines.ts), from a small
 * hand-made answer key shaped like the ones the fill writes.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { formOf, norm, parseAmount, referenceLines } from "../../src/answerkey/reference-lines";

const KEY = {
  packet: { file: "sample_return.pdf", taxYear: 2025 },
  households: [{
    taxpayer: {
      firstName: "Pat", lastName: "Example", filingStatus: "HOH", state: "SD",
      dependents: [{ firstName: "Sam", lastName: "Example", relationship: "Child", sex: "male" }],
    },
  }],
  errors: [{ id: "E2", type: "transposition", household: 0, description: "Form 1040 line 25a shows 64193.45 instead of 61493.45." }],
  returnSummary: { page: 1, pages: 1, sections: [{ id: "income", title: "Income", lines: [{ label: "Total income", amount: 400 }, { label: "Blank", amount: 0 }] }] },
  documents: [
    {
      formId: "f1040", household: 0, document: "f1040", pages: { start: 2, end: 3 },
      fields: [
        { key: "firstName", label: "First name", type: "name", value: "Pat", page: 2, rect: [0, 0, 1, 1] },
        { key: "dep1.relationship", label: "Relationship", type: "relationship", value: "Son", page: 2, rect: [0, 0, 1, 1] },
        { key: "ssn", label: "SSN", type: "ssn", value: "400-00-0001", page: 2, rect: [0, 0, 1, 1] },
        { key: "line1a", line: "1a", label: "Income. Attach Form(s) W-2 here. If you did n", type: "dollar_amount", value: "400", page: 2, rect: [1, 2, 3, 4] },
        { label: "1z. Add lines 1a through 1h.", type: "dollar_amount", value: "400", page: 2, rect: [1, 2, 3, 4] },
        { key: "line9", line: "9", label: "9. Add lines 1z, 2b, 3b, 4b, 5b, 6b, 7a, and 8.", type: "dollar_amount", value: "400", page: 2, rect: [1, 2, 3, 4] },
        { key: "line10", line: "10", label: "10. Adjustments to income.", type: "dollar_amount", value: "-25", page: 2, rect: [1, 2, 3, 4] },
        { key: "line25a", line: "25a", label: "Payments and Refundable Credits. 25. Federal income tax withheld from: a. Form(s) W-2.", type: "dollar_amount", value: "64193.45", page: 3, rect: [1, 2, 3, 4], error: "E2", expected: "61493.45" },
        { key: "line35a", line: "35a", label: "35a. Amount.", type: "dollar_amount", value: "e-file", page: 3, rect: [1, 2, 3, 4] },
      ],
    },
    {
      formId: "fw2", household: 0, document: "W-2 #1 (primary, Acme, Widgets and Co.)", pages: { start: 4, end: 5 },
      fields: [
        { key: "CopyB.box1", line: "1", label: "1. Wages, tips, other compensation.", type: "dollar_amount", value: "400.00", page: 4, rect: [5, 5, 6, 6] },
        { key: "Copy2.box1", line: "1", label: "1. Wages, tips, other compensation.", type: "dollar_amount", value: "400.00", page: 5, rect: [5, 5, 6, 6] },
        { key: "CopyB.box12a.code", line: "12a", label: "12a. Code.", type: "dollar_amount", value: "D", page: 4, rect: [0, 0, 1, 1] },
        { key: "CopyB.box12a.amount", line: "12a", label: "12a. Amount.", type: "dollar_amount", value: "50", page: 4, rect: [0, 0, 1, 1] },
        { key: "CopyB.employerEin", label: "b. Employer identification number", type: "employer_ein", value: "12-3456789", page: 4, rect: [0, 0, 1, 1] },
      ],
    },
    {
      formId: "f1065sk1", household: 0, document: "K-1 (1065) #1 (primary, Sample Partners LP)", pages: { start: 6, end: 7 },
      fields: [{ key: "line1", line: "1", label: "Part I I I. Partner's Share. 1. Ordinary business income (loss).", type: "dollar_amount", value: "(120)", page: 6, rect: [0, 0, 1, 1] }],
      worksheets: [{ id: "qdcg", title: "Qualified Dividends and Capital Gain Tax Worksheet — Line 16", page: 3, lines: [{ line: "10", label: "The smaller of line 1 or line 4", amount: 75, from: "x" }] }],
      statements: [{ id: "A", title: "Section 199A information", page: 7, lines: [{ label: "QBI or qualified PTP items", amount: -120 }, { label: "W-2 wages", amount: 0 }] }],
    },
  ],
};

test("reference lines: return overview, form fields, W-2 copies, entities and planted errors", () => {
  const r = referenceLines(KEY);
  const by = (src: string) => r.lines.find((l) => l.source === src)!;
  assert.deepEqual(r.lines.map((l) => l.line), r.lines.map((_, i) => i + 1));
  assert.deepEqual(r.entities, ["Acme, Widgets and Co.", "Sample Partners LP"]);
  assert.deepEqual(r.planted_errors.map((e) => e.id), ["E2"]);

  // Overview: text lines matched on keywords, the dependent with the relationship the 1040 prints.
  assert.deepEqual(by("taxpayer.filingStatus").keywords, [["head of household"], ["hoh"]]);
  assert.deepEqual(by("taxpayer.state").keywords, [["south dakota"]]);
  assert.match(by("taxpayer.dependents[0]").reference, /^Sam Example, Son\./);
  assert.equal(by("taxpayer.name").kind, "text");

  // 1040 lines: bare-number lines anchor on "line N", lettered ones on the line itself; names for generic labels.
  const l1a = by("f1040:line1a"), l9 = by("f1040:line9");
  assert.deepEqual([l1a.amounts, l1a.item, l1a.anchors[0], l1a.pages], [[400], "Wages from Form(s) W-2, box 1", ["1a"], [2]]);
  assert.deepEqual(l9.anchors[0], ["line 9"]);
  assert.deepEqual(by("f1040:1z. Add lines 1a through 1h.").locators, [{ form: "1040", schedule: null, line: "1z" }]);
  assert.equal(by("f1040:line10").negative, true);
  assert.equal(by("f1040:line10").reference, "($25). Form 1040, line 10");
  assert.equal(by("f1040:line25a").item, "Federal income tax withheld from: Form(s) W-2");
  assert.deepEqual(by("f1040:line25a").planted_error, { id: "E2", correct: "61493.45" });
  assert.ok(!r.lines.some((l) => l.source === "f1040:ssn" || l.source === "f1040:line35a"), "identifiers and text values aren't amounts");

  // W-2: the copies are one line with both pages; box 12 named by its code; the EIN left out.
  const w1 = r.lines.filter((l) => /^fw2:Copy\w+\.box1$/.test(l.source));
  assert.equal(w1.length, 1);
  assert.deepEqual(w1[0].pages, [4, 5]);
  assert.deepEqual(w1[0].anchors[0], ["acme widgets and co", "box 1"]);
  assert.equal(r.lines.find((l) => /box12a\.amount$/.test(l.source))!.item, "Code D amount");
  assert.ok(!r.lines.some((l) => /employerEin/.test(l.source)));

  // K-1: a parenthesized loss, its statement line, no $0 statement line; the return summary without its $0.
  const k1 = by("f1065sk1:line1");
  assert.deepEqual([k1.amounts, k1.negative, k1.locators![0]], [[120], true, { form: "1065", schedule: "K-1", line: "1" }]);
  assert.equal(r.lines.filter((l) => l.source === "f1065sk1:statement A").length, 1);
  assert.equal(r.lines.filter((l) => l.source.startsWith("returnSummary")).length, 1);

  // Lines that share an amount point at each other.
  assert.ok(l1a.same_amount_lines!.includes(l9.line));
  assert.ok(by("f1065sk1:statement A").same_amount_lines!.includes(k1.line));
});

/** Every amount line can be found: its own item and reference, as an answer, hit one anchor alternative. */
function unmatchable(lines: ReturnType<typeof referenceLines>["lines"]) {
  return lines.filter((l) => {
    if (l.kind !== "amount") return false;
    const said = ` ${norm(`${l.item} ${l.reference}`)} `;
    return !l.anchors.some((alt) => alt.every((w) => said.includes(` ${w} `)));
  });
}

test("reference lines: every amount line's own description meets one of its anchors", () => {
  const r = referenceLines(KEY);
  assert.deepEqual(unmatchable(r.lines).map((l) => l.source), []);
  assert.deepEqual(r.lines.find((l) => l.source.endsWith(":worksheet qdcg"))!.anchors[0], ["worksheet", "10"]);
});

test("reference lines: --forms and --fields-only narrow the lines", () => {
  const only1040 = referenceLines(KEY, { forms: ["f1040"] });
  assert.ok(only1040.lines.every((l) => l.kind === "text" || l.source.startsWith("f1040:")));
  const fields = referenceLines(KEY, { fieldsOnly: true });
  assert.ok(!fields.lines.some((l) => /statement|returnSummary|worksheet/.test(l.source)));
  assert.throws(() => referenceLines(KEY, { household: 3 }), /household 3/);
});

test("reference lines: the short list keeps the main lines once, without zeros, statements or extra boxes", () => {
  const key = structuredClone(KEY) as any;
  key.documents[0].fields.push({ key: "line11a", line: "11a", label: "11a. Subtract line 10 from line 9.", type: "dollar_amount", value: "0", page: 2, rect: [0, 0, 1, 1] });
  key.documents[1].fields.push({ key: "CopyB.box3", line: "3", label: "3. Social security wages.", type: "dollar_amount", value: "410.00", page: 4, rect: [0, 0, 1, 1] });
  key.documents.push({ formId: "f8582", household: 0, document: "f8582", pages: { start: 8, end: 8 },
    fields: [{ key: "line1a", line: "1a", label: "1a. Activities with net income.", type: "dollar_amount", value: "900", page: 8, rect: [0, 0, 1, 1] }] });
  const r = referenceLines(key, { short: true });
  const src = r.lines.map((l) => l.source);
  assert.ok(src.includes("f1040:line1a") && src.includes("f1040:line25a") && src.includes("f1065sk1:line1"));
  assert.ok(!src.includes("f1040:1z. Add lines 1a through 1h.") && !src.includes("f1040:line9"), "1z and 9 repeat 1a's 400");
  assert.ok(!src.includes("f1040:line11a"), "no $0 lines");
  assert.ok(!src.some((s) => /box3$|^f8582|statement|worksheet|returnSummary/.test(s)), "W-2 boxes 1 and 2 only; no supporting forms, statements or summary");
  assert.ok(src.some((s) => s.startsWith("fw2:")) && src.includes("taxpayer.filingStatus"));
});

test("reference lines: Schedule E rows are named by column and entity, totals by column", () => {
  const key = structuredClone(KEY) as any;
  key.documents.push({ formId: "f1040se", household: 0, document: "f1040se", pages: { start: 8, end: 9 }, fields: [
    { key: "line28.A.a", line: "28", label: "28. Row: A. Column: (a) Name.", type: "text", value: "Sample Partners LP", page: 9, rect: [0, 0, 1, 1] },
    { key: "line28.A.h", label: "Row: A. Column: Passive Income and Loss. (h) Passive income from Schedule K-1.", type: "dollar_amount", value: "500", page: 9, rect: [0, 0, 1, 1] },
    { key: "line28.A.g", label: "Row: A. Column: Passive Income and Loss. (g) Passive loss allowed (attach Form 8582 if required).", type: "dollar_amount", value: "70", page: 9, rect: [0, 0, 1, 1] },
    { key: "line29b.g", line: "29b", label: "29b. Totals. (g) Passive loss allowed (attach Form 8582 if required).", type: "dollar_amount", value: "70", page: 9, rect: [0, 0, 1, 1] },
    { key: "line34b.c", line: "34b", label: "34b. Totals. (c) Passive deduction or loss allowed (attach Form 8582 if", type: "dollar_amount", value: "30", page: 9, rect: [0, 0, 1, 1] },
  ] });
  const r = referenceLines(key);
  const by = (src: string) => r.lines.find((l) => l.source === src)!;
  assert.equal(by("f1040se:line28.A.h").item, "Passive income from Schedule K-1, column (h), row A (Sample Partners LP)");
  assert.deepEqual(by("f1040se:line28.A.h").anchors.slice(0, 2), [["schedule e", "28"], ["sample partners lp", "28"]]);
  assert.equal(by("f1040se:line28.A.g").item, "Passive loss allowed, column (g), row A (Sample Partners LP)");
  assert.equal(by("f1040se:line29b.g").item, "Total passive loss allowed, column (g)");
  assert.equal(by("f1040se:line34b.c").item, "Total passive deduction or loss allowed, column (c)");
  assert.deepEqual(unmatchable(r.lines).map((l) => l.source), []);
});

test("reference lines: form names, amounts and anchor words", () => {
  assert.deepEqual(formOf("f1040se"), { form: "1040", schedule: "E", title: "Schedule E" });
  assert.deepEqual(formOf("f1120ssk1"), { form: "1120-S", schedule: "K-1", title: "Schedule K-1 (Form 1120-S)" });
  assert.equal(formOf("f8995ac").title, "Form 8995-A, Schedule C");
  assert.equal(formOf("f1099div").form, "1099-DIV");
  assert.equal(formOf("fw2").form, "W-2");
  assert.deepEqual(parseAmount("(1,234.50)"), { amount: 1234.5, negative: true });
  assert.deepEqual(parseAmount("$-7"), null);
  assert.deepEqual(parseAmount("-7"), { amount: 7, negative: true });
  assert.equal(parseAmount("e-file"), null);
  assert.equal(parseAmount("12-3456789"), null);
  assert.equal(norm("K-1 (P)"), "k 1 p");
});

test("reference lines: a Form 1065 packet names its schedules, the Analysis of Net Income and the partnership", () => {
  const key = {
    packet: { file: "partnership.pdf", taxYear: 2025 },
    households: [{ taxpayer: { firstName: "Pat", lastName: "Example", filingStatus: "MFJ", state: "SD" } }],
    entity: { type: "1065", partnership: { name: "Acme Capital Partners LP", state: "MO", entityType: "LP", activity: "Professional services", product: "Engineering services", accounting: "accrual", partners: [{}, {}, {}] } },
    documents: [
      {
        formId: "f1065", household: 0, document: "Form 1065 (Acme Capital Partners LP)", pages: { start: 1, end: 6 },
        fields: [
          { key: "C.activityCode", label: "C. Business code number.", type: "dollar_amount", value: "541330", page: 1 },
          { key: "I.k1Count", label: "I. Number of Schedules K-1.", type: "tax_year", value: "3", page: 1 },
          { key: "line1a", label: "Caution: Include only trade or business income and expenses on lines 1a through 23 below.", type: "dollar_amount", value: "9000.00", page: 1 },
          { key: "line10", label: "10. Guaranteed payments to partners.", type: "dollar_amount", value: "700.00", page: 1 },
          { key: "line23", label: "23. Ordinary business income (loss). Subtract line 22 from line 8.", type: "dollar_amount", value: "500.00", page: 1 },
          { key: "K1", label: "Page 5. Schedule K. Partners’ Distributive Share Items. Income (Loss). 1. Ordinary business income (loss).", type: "dollar_amount", value: "500.00", page: 5 },
          { key: "K4c", label: "4c. Total. Add lines 4a and 4b.", type: "dollar_amount", value: "700.00", page: 5 },
          { key: "analysis.line1", label: "Page 6. Analysis of Net Income (Loss) per Return. 1. Net income (loss).", type: "dollar_amount", value: "1200.00", page: 6 },
          { key: "analysis.2b.passive", label: "Row: 2b. Limited partners. Column: (i i i) Individual (passive).", type: "dollar_amount", value: "300.00", page: 6 },
          { key: "L21.d", label: "Row: 21. Partners' capital accounts. Column: End of tax year. (d).", type: "tax_year", value: "4000.00", page: 6 },
          { key: "L9b.d", label: "Row: 9b. Less accumulated depreciation. Column: End of tax year. (d).", type: "tax_year", value: "250.00", page: 6 },
          { key: "M1.line3", label: "3. Guaranteed payments (other than health insurance).", type: "dollar_amount", value: "700.00", page: 6 },
          { key: "M2.line9", label: "9. Balance at end of year. Subtract line 8 from line 5.", type: "tax_year", value: "4000.00", page: 6 },
        ],
      },
    ],
  };
  const r = referenceLines(key);
  const by = (s: string) => r.lines.find((l) => l.source === s)!;
  assert.deepEqual(r.lines.filter((l) => l.kind === "text").map((l) => l.item), ["Partnership name", "Tax year", "State", "Entity type", "Business activity", "Partners", "Accounting method"]);
  assert.equal(by("entity.partnership.entityType").reference, "Domestic limited partnership. Form 1065, Schedule B, question 1");
  assert.equal(r.lines.find((l) => /activityCode|k1Count/.test(l.source)), undefined, "codes and counts aren't amounts");
  assert.deepEqual([by("f1065:line1a").item, by("f1065:line1a").reference], ["Gross receipts or sales", "$9,000. Form 1065, line 1a"]);
  assert.deepEqual(by("f1065:K1").locators?.[0], { form: "1065", schedule: "K", line: "1" });
  assert.equal(by("f1065:K4c").reference, "$700. Form 1065, Schedule K, line 4c");
  assert.deepEqual([by("f1065:analysis.line1").reference, by("f1065:analysis.line1").anchors[0]],
    ["$1,200. Form 1065, Analysis of Net Income (Loss), line 1", ["analysis of net income", "1"]]);
  assert.equal(by("f1065:analysis.2b.passive").item, "Limited partners, individual (passive)");
  assert.equal(by("f1065:L21.d").item, "Partners' capital accounts, end of year, column (d)");
  assert.equal(by("f1065:L9b.d").item, "Buildings and other depreciable assets, net, end of year, column (d)");
  assert.equal(by("f1065:M1.line3").reference, "$700. Form 1065, Schedule M-1, line 3");
  assert.equal(by("f1065:M2.line9").item, "Balance at end of year");
  assert.deepEqual(unmatchable(r.lines).map((l) => l.source), []);
  const short = referenceLines(key, { short: true });
  assert.deepEqual(short.lines.filter((l) => l.kind === "amount").map((l) => l.source),
    ["f1065:line1a", "f1065:line10", "f1065:line23", "f1065:analysis.line1", "f1065:L21.d"]);
});

test("reference lines: a Form 1120-S packet names its schedules and the corporation", () => {
  const key = {
    packet: { file: "corp.pdf", taxYear: 2025 },
    households: [{ taxpayer: { firstName: "Pat", lastName: "Example", filingStatus: "MFJ", state: "SD" } }],
    entity: { type: "1120-S", corporation: { name: "Acme Services Inc.", state: "MO", activity: "Administrative services", product: "Janitorial services", accounting: "cash", shareholders: [{}, {}] } },
    documents: [
      {
        formId: "f1120s", household: 0, document: "Form 1120-S (Acme Services Inc.)", pages: { start: 1, end: 5 },
        fields: [
          { key: "B.activityCode", label: "B. Business activity code number", type: "dollar_amount", value: "561720", page: 1 },
          { key: "line22", line: "22", label: "22. Ordinary business income (loss).", type: "dollar_amount", value: "500.00", page: 1 },
          { key: "line14", label: "14. Depreciation from Form 4562 not claimed on Form 1125-A or elsewhere on return (attach Form 4562).", type: "dollar_amount", value: "90.00", page: 1 },
          { key: "K1", label: "Page 3. Schedule K. 1. Ordinary business income (loss).", type: "dollar_amount", value: "500.00", page: 3 },
          { key: "L15.d", label: "Row: 15. Total assets. Column: End of tax year. (d).", type: "tax_year", value: "2500.00", page: 4 },
          { key: "L10b.a", label: "Row: 10b. Less accumulated depreciation.", type: "tax_year", value: "300.00", page: 4 },
          { key: "M1.line8", label: "8. Income (loss) (Schedule K, line 18). Subtract line 7 from line 4.", type: "dollar_amount", value: "500.00", page: 5 },
          { key: "M2.line8.a", label: "Row: 8. Balance at end of tax year.", type: "dollar_amount", value: "1200.00", page: 5 },
        ],
      },
      {
        formId: "f8825", household: 0, document: "Form 8825 (Acme Services Inc.)", pages: { start: 7, end: 7 },
        fields: [
          { key: "line1.A.address", label: "Address", type: "city", value: "12 Elm St, Springfield, MO 65801", page: 7 },
          { key: "line1.A.fairRentalDays", label: "(d) Fair rental days", type: "dollar_amount", value: "350", page: 7 },
          { key: "line14.A", label: "Row: 19. Income or (loss) from each rental real estate property.", type: "dollar_amount", value: "120.00", page: 7 },
          { key: "line19.A", label: "Row: 19. Income or (loss) from each rental real estate property.", type: "dollar_amount", value: "-40.00", page: 7 },
          { key: "line23", label: "23. Net rental real estate income (loss).", type: "dollar_amount", value: "-40.00", page: 7 },
        ],
      },
      {
        formId: "f1125e", household: 0, document: "Form 1125-E (Acme Services Inc.)", pages: { start: 6, end: 6 },
        fields: [
          { key: "officer1.name", label: "Name", type: "full_name", value: "Jo Smith", page: 6 },
          { key: "officer1.timePct", label: "(c)", type: "percentage", value: "100", page: 6 },
          { key: "officer1.compensation", label: "(f)", type: "dollar_amount", value: "800.00", page: 6 },
          { key: "line2", label: "Line 2. Total compensation of officers.", type: "dollar_amount", value: "800.00", page: 6 },
        ],
      },
    ],
  };
  const r = referenceLines(key);
  const by = (s: string) => r.lines.find((l) => l.source === s)!;
  assert.deepEqual(r.lines.filter((l) => l.kind === "text").map((l) => l.item), ["Corporation name", "Tax year", "State", "Business activity", "Shareholders", "Accounting method"]);
  assert.equal(by("entity.corporation.name").reference, "Acme Services Inc. Form 1120-S");
  assert.equal(r.lines.find((l) => /activityCode|timePct/.test(l.source)), undefined, "codes and percentages aren't amounts");
  assert.deepEqual([by("f1120s:line14").item, by("f1120s:line14").reference], ["Depreciation", "$90. Form 1120-S, line 14"]);
  assert.deepEqual(by("f1120s:K1").locators?.[0], { form: "1120-S", schedule: "K", line: "1" });
  assert.deepEqual([by("f1120s:L15.d").item, by("f1120s:L15.d").anchors[0]], ["Total assets, end of year, column (d)", ["schedule l", "15"]]);
  assert.equal(by("f1120s:L10b.a").item, "Less accumulated depreciation, beginning of year, column (a)");
  assert.equal(by("f1120s:M1.line8").reference, "$500. Form 1120-S, Schedule M-1, line 8");
  assert.equal(by("f1120s:M2.line8.a").item, "Balance at end of tax year, accumulated adjustments account");
  assert.deepEqual(by("f1125e:officer1.compensation").anchors[0], ["jo smith", "compensation"]);
  // Form 8825: each property's lines name the property (line 14's PDF label is line 19's); day counts aren't amounts.
  assert.equal(r.lines.find((l) => /fairRentalDays/.test(l.source)), undefined);
  assert.deepEqual([by("f8825:line14.A").item, by("f8825:line14.A").reference, by("f8825:line14.A").anchors[0]],
    ["Depreciation, property A (12 Elm St)", "$120. Form 8825, line 14", ["property a", "14"]]);
  assert.equal(by("f8825:line19.A").item, "Income or (loss), property A (12 Elm St)");
  assert.deepEqual(unmatchable(r.lines).map((l) => l.source), []);
  const short = referenceLines(key, { short: true });
  assert.deepEqual(short.lines.filter((l) => l.kind === "amount").map((l) => l.source),
    ["f1120s:line22", "f1120s:line14", "f1120s:L15.d", "f1120s:M2.line8.a", "f8825:line19.A", "f1125e:line2"]);
});
