# Reference lines for a document reader evaluation

`npm run reference-lines` turns a return's answer key into the "reference lines" a document reader is scored against: one line per value the packet prints, with what an answer must contain to count as finding it. The format follows the document reader experiment's `reference-lines.json` (`note`, `entities`, `lines` of `amounts` or `keywords`, `anchors`, `locators` and `pages`), so its reach and cited-right scripts can run on our synthetic packets as well as on real client files. Every value is synthetic.

```bash
npm run reference-lines -- output/<set>/<packet>.json
```

It writes `<packet>_reference_lines.json` beside the key. Options:

| Option | What it does |
|---|---|
| `--household <n>` | Which household of a multi-household packet (default 0); the file name gets `_h<n>` |
| `--forms f1040,f1040s1` | Only these form ids (no return summary lines) |
| `--short` | A short list, near the size of a hand-written one (see below); the file name ends `_reference_lines_short.json` |
| `--fields-only` | Form fields only: no K-1 or 1099 statements, worksheets or return summary page |
| `--out <file>` | Write somewhere else |

## The short list

The full file lists every printed value: 1,339 lines for the seed-103 `k1_investor` packet, against 107 in the hand-written file for a real client. If the reader is asked about each line, that is about 12 times the calls, and its reach can't be compared with a short list's. `--short` keeps what a preparer would check by hand:

- the return overview (names, filing status, year, state, dependents)
- Form 1040 and Schedules 1, 2, 3, A, B, D and E, with only the totals of Schedule B's payer rows and Schedule E's row per K-1
- W-2 boxes 1 and 2
- each K-1's income boxes (1-11 on a partnership's, 1-10 on an S corporation's, 1-8 on an estate or trust's)
- each 1099's boxes, and the consolidated 1099's summary

It leaves out $0 values, the supporting forms (8995-A, 7203, 8582, 8949 and the rest), statements, worksheets and the return summary page. It also leaves out a line that repeats an amount already listed from the same form, such as 1z after 1a or 11b after 11a. The seed-103 packet comes to 166 lines. Most are from its 25 K-1s; a household with a couple of W-2s and 1099s comes to far fewer.

## Form 1120-S packets

The exporter reads the keys `npm run fill:1120s` writes, too (see [entity-returns.md](entity-returns.md)):

- The overview is the corporation's: its name, the year, its state, business activity, accounting method and number of shareholders.
- Lines from Schedules K, L, M-1 and M-2 name their schedule, as in "Form 1120-S, Schedule L, line 15", and anchor on it (`["schedule l", "15"]`), because their line numbers repeat page 1's. Schedule L lines say which date and column they're from: "Total assets, end of year, column (d)".
- Each Form 1125-E officer's pay anchors on the officer's name. The business activity code and the percentages aren't listed as amounts.
- Form 1125-A lines are named as printed ("Inventory at beginning of year", "Cost of labor") and anchor on that name.
- Form 4562 lines name the line ("Special depreciation allowance", "MACRS deductions for assets placed in service in prior tax years", "Total depreciation"), and each line 19 row its recovery class and column ("7-year property, depreciation deduction", "Residential rental property, basis for depreciation"). The month and year placed in service, recovery period, convention and method aren't listed.
- Form 8825 lines name their property and its street ("Depreciation, property A (12548 Ruecker Mews)") and anchor on the property (`["property a", "14"]`); page 2's properties go by their numbers ("property 5"). The property type codes and day counts aren't listed as amounts. Line 21 is "Net gain from dispositions of rental real estate", anchored only on its own line (`["form 8825", "line 21"]`).
- Form 4797 lines (an entity's furnishings or building sale, or an individual's K-1 § 1231 gain or loss) are named without "line N" ("Gross sales price, property A", "Section 1245 gain (recapture), property A", "Total ordinary income from recapture", "Net section 1231 gain or (loss)", "Gain or (loss), line 2 row 1") and each is anchored only on its own line, and Part III's on its property column (`["form 4797", "line 24", "property b"]`), since most of them hold the same amount. The descriptions and dates aren't listed. `--short` keeps lines 7, 17 and 18b. Form 8582 Part IX's amounts are named by the form their block is for ("Allowed loss, column (e) (Form 4797, line 2)") and anchored on `part ix`.
- Schedule A (Form 8825) lines name their line and property ("Management fee, property B"; line 30, which holds a rental partnership's guaranteed payments, is "Other (guaranteed payments to partners), property B"), and line 31 is "Total other deductions, property B". Form 8825 line 17 is "Other deductions".
- `--short` keeps item F, page 1 lines 1a, 1c, 6, 7, 8, 14, 21 and 22, Schedule K, Schedule L lines 15, 24 and 27, Schedule M-1 lines 1 and 8, Schedule M-2 lines 1, 7 and 8, Form 1125-E line 2, Form 8825 lines 19 (each property), 20a, 20b, 21 and 23, Schedule A (Form 8825) line 31 (each property), Form 4797 lines 7 and 17, Form 4562 lines 14, 17 and 22, Form 1125-A lines 1, 7 and 8, Schedule D lines 7 and 15, and each K-1's income boxes. The seed-103 packets come to 28 to 48 lines each.

## Form 1065 packets

The keys `npm run fill:1065` writes work the same way:

- The overview is the partnership's: its name, the year, its state, entity type (Schedule B question 1), business activity, accounting method and number of partners.
- Lines from Schedules K, L, M-1 and M-2 name their schedule. The Analysis of Net Income (Loss) is named as it is printed ("Form 1065, Analysis of Net Income (Loss), line 1") and anchors on it (`["analysis of net income", "1"]`). Its line 2 cells name the partner type: "Limited partners, individual (passive)".
- The business code and the number of K-1s aren't listed as amounts. Form 8825 lines are named as for an S corporation.
- Schedule D (Form 1120-S) and Schedule D (Form 1065) name lines 1a and 8a by column ("Long-term totals from Form 1099-B (basis reported), proceeds") and lines 7 and 15 from the form, and anchor on the schedule (`["schedule d", "8a", "proceeds"]`), since their line numbers repeat page 1's. Lines 7 and 15 repeat Schedule K's gains (and column (h) usually repeats them), so those have no phrase anchor: "net short" would also name Schedule K's line. Item names drop a form label's trailing "(attach Schedule D (Form 1120-S))" or "(see Schedule F (Form 1040) instructions)", as they already dropped "(attach Form 8582 if required)".
- Schedule M-3 (Form 1065) Part I lines are named from the form ("Schedule M-3 (Form 1065), line 11") and anchor on the schedule (`["schedule m 3", "11"]`), since its line numbers repeat page 1's. Parts II and III, and Form 8916-A, are named by line, column and part ("Interest income, per tax return (Part II)") and anchor on all three (`["part ii", "11", "tax return"]`).
- Schedules K-2 and K-3 (Form 1065) name each cell by part, line, row and column ("Interest income, AS (row B), column (c) passive category income"; "Foreign taxes, AS withholding on interest (row A), column (g) total"). Rows, columns, the K-2 and each K-3 repeat each other's amounts, so a cell anchors on all of them (`["schedule k 2", "part ii", "line 6", "row b", "column c"]`), and a K-3's on its partner (or, in the 1040 packet, its partnership) too. The Part I box 4 statement's rows anchor on the statement and the row, never the entity alone.
- `--short` keeps item F, page 1 lines 1a, 1c, 8, 9, 10, 22 and 23, Schedule K, the Analysis of Net Income line 1, Schedule L lines 14, 21 and 22, Schedule M-1 lines 1, 5 and 9, Schedule M-2 lines 1, 3 and 9, Form 8825's totals, Schedule A (Form 8825) line 31 (each property), Form 4797 lines 7 and 17, Schedule M-3 Part I line 11 (and Part II line 26, columns (a) and (d), when Parts II and III replace Schedule M-1), Form 4562 lines 14, 17 and 22, Form 1125-A lines 1, 7 and 8, Schedule D lines 7 and 15, Schedule K-2 lines 24 and 55 (column (g)) and each foreign tax, and each K-1's income boxes. The seed-104 packets come to 24 to 42 lines each.

## What's in a line

Each line has the original schema's fields:

- `kind` is `"amount"` or `"text"`.
- `amounts` holds the absolute value.
- `keywords` (on text lines) is a list of alternatives. An answer matches if it contains every word of one of them.
- `anchors` works the same way. An amount answer must also name one anchor alternative, such as `["line 9"]`, `["schedule e", "26"]`, or `["mann crona partners lp", "box 1"]`. Anchors are lowercase words and digits, like the original's.
- `locators` gives the form, schedule and printed line (`line12` prints as "12e" in 2025).
- `pages` lists the pages in the merged packet PDF where the value is printed.

Lines come from:

- **Return overview** (text): the taxpayer's names, filing status, tax year, state of residence, the number of dependents, and each dependent's name with the relationship the 1040 prints (Son, Daughter).
- **Form fields:** every printed amount on every form. Identifiers (SSNs, EINs, ZIP codes, account and routing numbers, dates, the tax year) are left out. The copies of a W-2 (A, 1, B, C, 2, D) count as one line, which lists every page the value is printed on.
- **Statements:** the K-1 detail statements and the consolidated 1099's sections, including table rows and totals.
- **Worksheets** printed in the packet (Qualified Dividends and Capital Gain, Credit Limit Worksheet A, ...).
- **The return summary page.**

$0 values on statements, worksheets and the summary are left out, because a reader sees them as blanks. A $0 printed in a form field stays in. A worksheet line without a line number (the Federal Carryover Worksheet's, a statement's detail rows) is anchored on its words and the worksheet's title, not on a line number.

Extra fields beyond the original schema (readers of the original format can ignore them):

| Field | Meaning |
|---|---|
| `value` | The value as printed |
| `negative` | The value prints as negative, or in parentheses, on the form. `amounts` holds the absolute value, as in the original, so this field keeps the sign |
| `positions` | `{page, rect}` for each copy: PDF points `[x0, y0, x1, y1]` from the page's bottom-left, for scoring where a citation points |
| `planted_error` | The printed value is a planted error (`--errors`). `correct` is what the line should say. The line keeps the printed value, because that is what a reader should report |
| `same_amount_lines` | Other lines with the same nonzero amount. An answer giving that amount matches any of them on the number alone, so the scorer has to check the anchor (line 1z repeats 1a, line 11b repeats 11a, and a K-1's business income often repeats on its § 199A statement) |
| `source` | Where the line came from in the answer key (form id and field key, statement or worksheet) |

The top level also has `file`, `tax_year`, `household` and `planted_errors` (the key's `errors` for that household).

## What it isn't

- **There's no state return.** We don't fill state returns.
- **There's no carryover report or basis worksheet.**
- **Packets don't chain across years.** One household's 2025 packet doesn't carry its 2024 carryovers.
- **There's nothing to export for 2026 yet.** A 2026 return has no filled PDF until the IRS posts the 2026 forms, so its key has no printed values. The tool says so and stops.

A real client file's reference lines are written by hand, and some lines are judgement calls (`check_by_hand`). This tool writes every printed value. For a list near the size of the original, pass `--short`, or filter by `table` or `source`.
