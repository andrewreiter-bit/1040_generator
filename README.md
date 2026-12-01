# 1040 Form Builder

A Node.js/TypeScript application that downloads IRS tax forms, analyzes their fields, and fills them with realistic fake data for testing, development, and dataset generation.

Covers **173 IRS and SSA forms** across 14 categories — from core 1040 returns to W-2s, 1099s, business returns, international filings, and payroll forms. Generated PDFs contain semantically correct data: names in name fields, SSNs in SSN fields, addresses in address fields, and calculated totals that satisfy IRS line formulas.

---

> **Generating returns for review?** See [HOW_TO_GENERATE_REVIEW_RETURNS.md](HOW_TO_GENERATE_REVIEW_RETURNS.md).

## Table of Contents

- [Features](#features)
- [Prerequisites](#prerequisites)
- [Getting Started](#getting-started)
  - [Option A: VS Code Dev Container (recommended)](#option-a-vs-code-dev-container-recommended)
  - [Option B: Local Development](#option-b-local-development)
- [npm Scripts](#npm-scripts)
- [Usage](#usage)
  - [Full Pipeline](#full-pipeline)
  - [Step-by-Step](#step-by-step)
  - [Fill Specific Forms](#fill-specific-forms)
  - [Per-Form Counts](#per-form-counts)
  - [Reproducible Output](#reproducible-output)
  - [Batch Generation](#batch-generation)
  - [Merging into One PDF](#merging-into-one-pdf)
- [CLI Reference](#cli-reference)
- [How It Works](#how-it-works)
  - [Phase 1 — Download](#phase-1--download)
  - [Phase 2 — Analyze](#phase-2--analyze)
  - [Phase 3 — Fill](#phase-3--fill)
  - [Formula Resolution](#formula-resolution)
- [Project Structure](#project-structure)
- [Supported Forms](#supported-forms)
- [Template Format](#template-format)
- [Output Files](#output-files)
- [Troubleshooting](#troubleshooting)

---

## Features

- **173 forms** — 1040, W-2, 1099 series, Schedules A–SE, business returns (1065, 1120), payroll (940/941), international (FBAR, 5471), and more
- **Realistic fake data** — context-aware field resolution: names, SSNs, EINs, addresses, dates, dollar amounts all look authentic
- **Formula-aware fills** — calculated fields (totals, subtractions, percentages) are computed from their source lines rather than filled randomly
- **Per-form counts** — generate a different number of copies per form type in a single command (`f1040:3,fw2:5`)
- **PDF bundling** — merge all generated PDFs into a single document with `--merge`
- **Seed-based reproducibility** — the same seed always produces the same PDFs
- **JSON templates** — each form's field structure is persisted so re-analysis is not needed on every run
- **Dev Container ready** — zero-config setup in VS Code

---

## Prerequisites

**Option A — Dev Container:** VS Code + Docker Desktop (no local Node.js required)

**Option B — Local:** Node.js 20+, npm 9+

---

## Getting Started

### Option A: VS Code Dev Container (recommended)

1. Install [VS Code](https://code.visualstudio.com/) and the [Dev Containers extension](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers)
2. Install and start [Docker Desktop](https://www.docker.com/products/docker-desktop/)
3. Open this repository in VS Code
4. When prompted **"Reopen in Container"**, click it — or run **Dev Containers: Reopen in Container** from the Command Palette
5. Wait for the container to build and `npm install` to complete
6. Open a terminal inside VS Code and run:

```bash
npm run dev
```

### Option B: Local Development

```bash
git clone <repo-url>
cd 1040FormBuilder
npm install
npm run dev
```

---

## npm Scripts

All functionality is available through `npm run` commands. Pass additional flags after `--`.

| Script | Description |
|---|---|
| `npm run dev` | Full pipeline: download → analyze → fill all forms (1 submission) |
| `npm run download` | Download PDFs from IRS/SSA into `/forms/` |
| `npm run analyze` | Parse PDFs and generate JSON templates in `/templates/` |
| `npm run fill` | Fill forms with fake data, output to `/output/` |
| `npm run fill:batch` | Fill all forms with 5 unique submissions |
| `npm run fill:common` | Fill the 10 most common forms (1040, W-2, Schedules A–SE, 1099s) |
| `npm run fill:merge` | Fill all forms and merge output into one PDF |
| `npm run forms` | List all available form IDs and display names |
| `npm run fill:k1` | A 2025 `k1_investor` return: 10–25 K-1s with statements and cover letters (add `-- --seed <n>`) |
| `npm run fill:common:itemized` | Same forms as `fill:common`, with every household itemizing (Schedule A) |
| `npm run fill:10pg` … `fill:2000pg`, `fill:all-tiers` | Large single-taxpayer packets for volume testing (not tax-consistent) |
| `npm test` | Unit tests plus packet tests (the packet tests skip without `forms_2025/`); see *Tests and CI* |
| `npm run test:unit` | Unit tests only (about 3 seconds, no PDFs needed) |
| `npm run typecheck` | Type-check `src/`, `scripts/`, `profiles/` and `tests/` |
| `npm run manifest -- <folder>` | Rebuild `manifest.csv` / `manifest.jsonl` from the packet answer keys in a folder |
| `npm run validate` | Fill the common forms for each profile × year (2023–2025) and check household/cross-form consistency |
| `npm run build` | Compile TypeScript to `/dist/` |
| `npm run start` | Run the compiled build |

**Passing flags:** append `--` then your flags to any script:

```bash
npm run fill -- --forms f1040,fw2 --count 3 --seed 42
npm run fill -- --forms "f1040:3,fw2:5" --merge --merge-name bundle.pdf
npm run download -- --forms fw2,f1099int
npm run analyze -- --forms f1040
npm run dev -- --forms f1040,fw2 --count 5 --seed 99
```

---

## Usage

### Full Pipeline

Downloads missing forms, builds templates if needed, then generates one filled submission for every supported form:

```bash
npm run dev
```

This runs: download → analyze → fill for all 173 forms.

---

### Step-by-Step

Run each phase independently for more control:

```bash
# Step 1: Download PDFs from IRS/SSA into /forms/
npm run download

# Step 2: Analyze each PDF and save field metadata to /templates/
npm run analyze

# Step 3: Fill forms with fake data, write PDFs to /output/
npm run fill
```

---

### Fill Specific Forms

Pass a comma-separated list of form IDs with `--forms`:

```bash
npm run fill -- --forms f1040,fw2,f1040sa,f1040sb
```

To see all available form IDs:

```bash
npm run forms
```

Common form IDs:

| ID | Form |
|---|---|
| `f1040` | Form 1040 — Individual Income Tax Return |
| `fw2` | Form W-2 — Wages and Tax Statement |
| `fw4` | Form W-4 — Employee's Withholding Certificate |
| `fw9` | Form W-9 — Request for Taxpayer Identification |
| `f1040sa` | Schedule A — Itemized Deductions |
| `f1040sb` | Schedule B — Interest and Ordinary Dividends |
| `f1040sc` | Schedule C — Profit or Loss from Business |
| `f1040sd` | Schedule D — Capital Gains and Losses |
| `f1040se` | Schedule E — Supplemental Income and Loss |
| `f1099int` | Form 1099-INT — Interest Income |
| `f1099div` | Form 1099-DIV — Dividends and Distributions |
| `f1099nec` | Form 1099-NEC — Nonemployee Compensation |
| `f1099msc` | Form 1099-MISC — Miscellaneous Information |
| `f1099r` | Form 1099-R — Retirement Distributions |
| `f1040x` | Form 1040-X — Amended Return |
| `f1040es` | Form 1040-ES — Estimated Tax |
| `f2441` | Form 2441 — Child and Dependent Care |
| `f8863` | Form 8863 — Education Credits |
| `f8949` | Form 8949 — Capital Asset Sales |
| `f4868` | Form 4868 — Extension of Time to File |

Or fill the 10 most common forms in one command:

```bash
npm run fill:common
```

---

### Per-Form Counts

Append `:N` to any form ID to generate exactly N copies of that form, independent of the global `--count`:

```bash
# 3 copies of 1040, 5 copies of W-2, 1 copy of Schedule A
npm run fill -- --forms "f1040:3,fw2:5,f1040sa:1" --seed 50
```

Mix per-form counts with plain IDs — plain IDs fall back to the global `--count`:

```bash
# f1040 gets 4 copies, fw2 uses global count (2)
npm run fill -- --forms "f1040:4,fw2" --count 2 --seed 10
```

---

### Reproducible Output

Use `--seed` to pin the random data. The same seed always produces identical PDFs:

```bash
npm run fill -- --forms f1040,fw2 --seed 42
# Produces f1040_seed42.pdf and fw2_seed42.pdf — identical on every run
```

A seed and tax year always give the same household, whatever today's date: every profile measures ages at the end of the tax year, never from the system clock. (Before, `original_random` drew birth years back from the current year, so the same seed aged a year with each calendar year.)

---

### Batch Generation

Generate multiple unique submissions (each with a different taxpayer profile):

```bash
# 5 unique submissions for the top 10 forms
npm run fill:common -- --count 5 --seed 100

# Or manually specify forms and count
npm run fill -- --forms f1040,fw2,f1040sa --count 3 --seed 100
```

Shortcut for 5 submissions of all forms:

```bash
npm run fill:batch
```

---

### Merging into One PDF

Use `--merge` to combine all generated PDFs into a single multi-page document. Pages are ordered by form ID then submission index.

```bash
# Fill and bundle into one PDF
npm run fill -- --forms f1040,fw2,f1040sa --seed 77 --merge

# Give the bundle a specific name
npm run fill -- --forms f1040,fw2 --count 3 --merge --merge-name taxpayer_bundle.pdf

# Use the fill:merge shortcut (fills all forms, merges output)
npm run fill:merge
```

Combine per-form counts with merge for a fully custom bundle:

```bash
npm run fill -- --forms "f1040:2,fw2:3,f1040sa:1,f1099int:2" --seed 100 --merge --merge-name full_submission.pdf
```

---

## CLI Reference

All flags work the same way on `npm run dev` and `npm run fill`.

| Flag | Default | Description |
|---|---|---|
| `-c, --count <n>` | `1` | Global number of unique submissions per form |
| `-f, --forms <ids>` | all | Forms to fill. Use `id` or `id:N` for per-form counts |
| `-s, --seed <n>` | random | Base seed for reproducible output |
| `-y, --year <n>` | `2025` | Tax year. Forms and templates come from `forms_<year>/` and `templates_<year>/` when those exist (unless `FORMS_DIR` / `TEMPLATES_DIR` are set), so no folders are swapped |
| `-j, --concurrency <n>` | `3` | Max parallel operations |
| `-m, --merge` | off | Merge all generated PDFs into a single bundled PDF |
| `--merge-name <name>` | timestamped | Output filename for the merged PDF |
| `-p, --profile <name>` | built-in random | Household profile from `profiles/factory_<name>.ts` (`jordan_single`, `rivera_mfj`, `retired_single`, `original_random`). Recorded in the answer key and manifest |
| `--errors <n\|types>` | `0` (or `$ERRORS`) | Inject labelled errors into each return: a count of different random types, or a list of types (`math`, `transposition`, `source-mismatch`, `ssn-mismatch`, `missing-document`, `missing-schedule`). Each one is listed in the packet's answer key. Not with `--same-taxpayer` |
| `--error-seed <n>` | `0` | Pick different errors for the same households |
| `--scan <preset>` | `off` (or `$SCAN`) | Make the merged packet look scanned: `light` (200 dpi colour), `office` (150 dpi grayscale, tilted, soft) or `fax` (200 dpi black-and-white, more tilt, speckles). The result is image-only, with no text layer. Needs python3 with pypdfium2, Pillow and numpy (`PYTHON` picks the interpreter) |
| `--k1-letters` | off | Put the entity's cover letter in front of each K-1 |
| `--no-k1-statements` | off | Don't append the supplemental statements (§ 199A information, box detail, capital account, footnotes) to each K-1 |
| `--copies <which>` | `all` (or `$COPIES`) | Information-return copies to keep. `B` keeps only Copy B of each W-2, W-2G, 1099, 1098, 3921 and 5498 (the copy the taxpayer files with the return), dropping Copies A, 1, C, 2 and D and the instruction pages. Takes a list such as `B,C`. Forms without copies are always kept whole |
| `--download-only` | off | Download PDFs only; skip analyze and fill |
| `--analyze-only` | off | Download and build templates; skip fill |
| `--force-reanalyze` | off | Rebuild templates even if they already exist |

`npm run analyze` and `npm run download` accept a subset:

| Flag | Applies to | Description |
|---|---|---|
| `-f, --forms <ids>` | both | Comma-separated form IDs |
| `-y, --year <n>` | `analyze` | Tax year to stamp on templates |

---

## How It Works

### Phase 1 — Download

PDFs are fetched from `https://www.irs.gov/pub/irs-pdf/{slug}.pdf` (and `ssa.gov` for SSA-1099) with:

- **Caching** — forms are saved to `/cache/` and copied to `/forms/`; already-cached forms are not re-downloaded
- **Retry logic** — up to 3 retries with exponential backoff
- **Rate limiting** — 600ms stagger between requests to avoid IRS throttling

### Phase 2 — Analyze

Each PDF goes through a multi-step analysis:

1. **XFA extraction** — IRS PDFs embed their form structure in a compressed XFA (XML Forms Architecture) stream. Before pdf-lib loads the file (which strips XFA), the raw bytes are scanned for compressed streams. The XFA XML is decompressed with zlib and parsed to extract `<speak>` accessibility labels — the most accurate field descriptions available.

2. **Classification** — each AcroForm field is matched against 50+ regex rules using the XFA label as the primary signal. Fields are classified into semantic types: `first_name`, `last_name`, `ssn`, `dollar_amount`, `date`, `checkbox`, `signature`, etc.

3. **Formula detection** — XFA labels containing IRS calculation language ("Add lines 1a through 1h", "Subtract line 10 from line 9", "Multiply line 2 by 7.5%") are parsed into typed formula objects and stored in the template.

4. **Line number indexing** — IRS line numbers (e.g. `1a`, `11b`, `25d`) are extracted from labels using multiple patterns: direct prefix (`1b. text`), `Row:` prefix, `Page N.` / `Part I I.` / `Section B—` prefix stripping, bold `**Line N.**` format, `Caution:` prefix stripping, and a fallback scan for line numbers embedded mid-label. A secondary pass infers line numbers from the AcroForm field path (e.g. `.Line4b[`) for fields with generic labels, and a tertiary adjacency pass assigns `Xa` to fields immediately preceding an `Xb` field.

Results are saved as JSON templates in `/templates/{formId}.json`.

### Phase 3 — Fill

Filling uses a two-pass approach:

**Pass 1 — Non-calculated fields:** Every field without a formula is resolved using a context-aware resolver that uses the stored XFA label (`labelHint`) to pick the right value:

| Field type | Resolution logic |
|---|---|
| `first_name` | Spouse's name if label contains "spouse"; dependent's name if "Dependent N" |
| `ssn` | Spouse SSN or dependent SSN based on label context |
| `street_address` | Employer address if label mentions "employer"; apt number if "apt" |
| `dollar_amount` | Maps label keywords (wages, interest, dividends, capital gains) to taxpayer income totals |
| `employer_ein` | Returns second W-2's EIN if label says "employer 2" |
| `checkbox` | Always checked if `required`; 50% probability otherwise |

**Pass 2 — Calculated fields:** Formulas are evaluated against the values filled in Pass 1:

| Formula type | Example label |
|---|---|
| `add_range` | "Add lines 1a through 1h" |
| `add_list` | "Add lines 1z, 2b, 3b, 4b, 5b, 6b, 7a, and 8" |
| `subtract` | "Subtract line 10 from line 9" |
| `multiply` | "Multiply line 2 by 7.5% (0.075)" |
| `multiply_two_lines` | "Multiply line 3c by line 3f" |
| `divide_two_lines` | "Divide line 3d by line 3e" |
| `divide_const` | "Divide line 7 by 3.0" |
| `min_line_const` | "Enter the smaller of line 5d or $40,000" |
| `min_two_lines` | "Enter the smaller of line 6 or line 9" |
| `max_two_lines` | "Enter the larger of line 10a or line 10c" |
| `conditional_subtract` | "If line 33 is more than line 24, subtract line 24 from line 33" |
| `reference` | "Amount from line 11a" |

Pass 2 retries up to 3 times to handle dependency chains (e.g. line 15 depends on 11b which depends on 11a).

### Formula Resolution

Across all 173 forms, the system detects **1,435 calculated fields** with a **100% resolution and evaluation rate**. The formula engine handles every IRS calculation pattern found across the form library, including edge cases like skipped line numbers (lines absent from a form's AcroForm layer are treated as 0, matching IRS intent). The 12 supported formula types are:

| Formula type | Example label |
|---|---|
| `add_range` | "Add lines 1a through 1h" |
| `add_list` | "Add lines 1z, 2b, 3b, 4b, 5b, 6b, 7a, and 8" |
| `subtract` | "Subtract line 10 from line 9" |
| `multiply` | "Multiply line 2 by 7.5% (0.075)" |
| `multiply_two_lines` | "Multiply line 3c by line 3f" |
| `divide_two_lines` | "Divide line 3d by line 3e" |
| `divide_const` | "Divide line 7 by 3.0" |
| `min_line_const` | "Enter the smaller of line 5d or $40,000" |
| `min_two_lines` | "Enter the smaller of line 6 or line 9" |
| `max_two_lines` | "Enter the larger of line 10a or line 10c" |
| `conditional_subtract` | "If line 33 is more than line 24, subtract line 24 from line 33" |
| `reference` | "Amount from line 11a" |

Unresolvable formulas (where a referenced line number can't be found in the template) fall back to faker-generated values with a warning logged.

---

## Project Structure

```text
1040FormBuilder/
├── src/
│   ├── main.ts                    # Primary CLI entry point
│   ├── analyzer/
│   │   ├── index.ts               # PDF field extraction & classification
│   │   └── xfa-extractor.ts       # XFA XML decompression & label extraction
│   ├── downloader/
│   │   └── index.ts               # IRS/SSA PDF downloader with caching
│   ├── faker/
│   │   ├── taxpayer.ts            # FakeTaxpayer interface
│   │   ├── factory.ts             # createTaxpayer() — generates realistic fake data
│   │   └── resolver.ts            # Context-aware field value resolution
│   ├── filler/
│   │   ├── index.ts               # Two-pass PDF filler
│   │   └── formula-evaluator.ts   # IRS formula computation engine
│   ├── merger/
│   │   └── index.ts               # mergePdfs() — combines PDFs into one document
│   ├── pipeline/
│   │   ├── runner.ts              # Single-form pipeline orchestration
│   │   └── batch.ts               # Batch runner with FormSpec and parseFormSpecs
│   ├── registry/
│   │   └── forms.ts               # 173-form registry with URLs and categories
│   └── templates/
│       ├── classifier.ts          # Field type classification rules
│       ├── formula-parser.ts      # XFA label → formula object parser
│       ├── line-index.ts          # IRS line number ↔ PDF field name index
│       ├── schema.ts              # TypeScript types for templates and formulas
│       └── store.ts               # Template save/load/build
├── scripts/
│   ├── download.ts                # CLI: download forms
│   ├── analyze.ts                 # CLI: analyze PDFs → templates
│   ├── fill.ts                    # CLI: fill forms with fake data
│   └── download_missing.ts        # One-shot: download all missing forms
├── forms/                         # Downloaded IRS PDF files (not committed)
├── templates/                     # Generated JSON templates (173 files)
├── cache/                         # PDF download cache (not committed)
├── output/                        # Filled PDF output (not committed)
├── docs/
│   └── forms.md                   # Comprehensive form inventory reference
├── .devcontainer/                 # VS Code Dev Container configuration
├── package.json
└── tsconfig.json
```

---

## Supported Forms

173 forms across 14 categories:

| Category | Count | Examples |
|---|---|---|
| Core returns | 5 | 1040, 1040-SR, 1040-NR, 1040-X, 1040-ES |
| Schedules | 12 | A, B, C, D, E, F, H, J, SE, 1, 2, 3 |
| Supporting | 33 | 2106, 2210, 2441, 4562, 8283, 8863, 8949 |
| Information returns | 21 | 1099-INT, 1099-DIV, 1099-NEC, 1099-MISC, 1099-R |
| Schedule K-1 | 3 | K-1 (1065), K-1 (1120-S), K-1 (1041) |
| Business | 25 | 1065, 1120, 1120-S, 1125-A, 8594, 8886 |
| Fiduciary / Estate | 6 | 706, 709, 1041, 5227, 8971 |
| Exempt organizations | 8 | 990, 990-EZ, 990-PF, 1023, 4720, 8868 |
| Payroll | 16 | 940, 941, 944, W-2, W-3, W-4, W-9, W-7 |
| Retirement / ACA | 5 | 5498, 5500, 1094-B/C, 1095-A/B/C |
| International | 17 | 926, 1042, 3520, 5471, 8288, 8833, 8854, 8938 |
| Excise | 6 | 720, 730, 2290, 8027, 8611, 8849 |
| Admin / Practitioner | 13 | 2848, 3115, 7004, 8275, 8300, 8821, 8832, 8879 |
| ACA | 5 | 1094-B, 1094-C, 1095-A, 1095-B, 1095-C |

For the full list of form IDs: `npm run forms`

---

## Template Format

Each analyzed form produces a JSON template at `templates/{formId}.json`:

```json
{
  "formId": "f1040",
  "displayName": "Form 1040",
  "taxYear": 2025,
  "sourceUrl": "https://www.irs.gov/pub/irs-pdf/f1040.pdf",
  "generatedAt": "2026-04-07T00:00:00.000Z",
  "fields": [
    {
      "pdfFieldName": "topmostSubform[0].Page1[0].f1_47[0]",
      "fieldType": "dollar_amount",
      "labelHint": "Income. Attach Form(s) W-2 here...",
      "lineNumber": "1a",
      "required": false,
      "maxLength": 14
    },
    {
      "pdfFieldName": "topmostSubform[0].Page1[0].f1_57[0]",
      "fieldType": "dollar_amount",
      "labelHint": "1z. Add lines 1a through 1h.",
      "lineNumber": "1z",
      "required": false,
      "formula": {
        "op": { "kind": "add_range", "start": "1a", "end": "1h" },
        "floorAtZero": false,
        "rawLabel": "1z. Add lines 1a through 1h."
      }
    }
  ]
}
```

**Field types:** `first_name`, `last_name`, `full_name`, `ssn`, `ein`, `employer_ein`, `payer_tin`, `itin`, `ptin`, `ip_pin`, `street_address`, `city`, `state`, `zip_code`, `country`, `date`, `tax_year`, `dollar_amount`, `percentage`, `shares`, `phone_number`, `email`, `routing_number`, `account_number`, `filing_status`, `occupation`, `dependent_name`, `dependent_ssn`, `relationship`, `employer_name`, `payer_name`, `entity_name`, `business_name`, `checkbox`, `radio`, `signature`, `generic_number`, `generic_text`

**Formula types:** `add_range`, `add_list`, `subtract`, `multiply`, `multiply_two_lines`, `divide_two_lines`, `divide_const`, `min_line_const`, `min_two_lines`, `max_two_lines`, `conditional_subtract`, `reference`

---

## Output Files

Filled PDFs are written to `/output/` with the naming convention:

```text
{formId}_seed{seed}.pdf            # single submission
{formId}_seed{seed}_{index}.pdf    # batch submission (--count > 1)
merged_{timestamp}.pdf             # merged bundle (--merge)
```

The PDFs are **flattened** — form fields are rendered into the page content so values are visible in any PDF viewer without interactive form support.

### Blank vs. random fields

Fields that don't correspond to taxpayer data (e.g. Form 1040 line 1c tip income, W-2 box 14) are left **blank**, and checkboxes are left unchecked unless a rule sets them, so every amount on a return ties back to the household. Form 1040 uses an explicit per-year field map (`src/fieldmaps/f1040.ts`) for filing status, spouse, dependents, and the income/deduction lines.

Each household gets one W-2 per W-2 record (a spouse's W-2 carries the spouse's name and SSN on joint returns) and one 1099-INT / 1099-DIV per payer and one 1099-R per pension or IRA distribution; with several documents the files are named `{formId}_seed{seed}_doc{n}.pdf`. A form with no matching records (e.g. no interest payers) produces no 1099-INT. Form 1040 tax, credits, refund, and amount owed come from `src/tax/compute.ts`, which uses the verified 2023–2025 constants in `src/config/tax-year.ts` (brackets, Tax Table rule, qualified dividend/capital gain thresholds, CTC, standard deduction). Income it cannot yet carry to the 1040 (prior-year passive loss carryovers, rentals without active participation) is reported by `npm run validate` as `household-within-supported-scope` rather than dropped silently.

**Self-employment and the numbered schedules.** A profile's net business figure is broken into a full Schedule C (receipts, expense lines, standard-mileage vehicle, simplified home office) by `src/faker/schedule-c.ts`; line 31 always equals the drawn net figure. From that, `computeReturn` builds Schedule SE (per person), Schedule 1 (business income, unemployment, educator expenses, SE-tax and SE-health-insurance deductions, student loan interest), Form 8995 (QBI below the § 199A threshold), Schedule 2 (SE tax, Additional Medicare Tax / Form 8959, NIIT / Form 8960, both attached) and Schedule 3 (excess Social Security withheld, per employer EIN). Only the schedules a return needs are generated: one Schedule C per business, one Schedule SE per person who owes SE tax. Amounts keep cents by default; set `wholeDollars: true` on a taxpayer to round every line to whole dollars as e-filed returns do.

**Vehicle costs, non-qualified businesses and uncollected payroll tax.**
- *Vehicle costs.* About half of the standard-mileage vehicles drawn by the profiles also carry car loan interest, and most of those a personal property tax. Under the Schedule C line 9 instructions, line 9 holds only business miles × the rate plus parking and tolls. Pub 463 lets a self-employed person also deduct the business share (business ÷ total miles) of the interest and tax, so it goes on line 16b (interest) and line 23 (taxes). Gross receipts rise by that share, so line 31 still equals the drawn figure. TaxCalcBench reports the same share inside line 9. The totals agree to the cent, but with whole-dollar rounding the two separately rounded lines can be $1 off its single line 9 figure. That's why its two vehicle cases score within $1 rather than exactly.
- *Non-qualified businesses.* A Schedule C business marked `notQualifiedForQbi` stays on Schedules C, SE and 1 but is left out of Forms 8995 / 8995-A, including loss netting. Each QBI row keeps its Schedule C index (`businessIndex`), so names stay correct. The profiles don't draw this; it comes from the answer key's input.
- *Uncollected payroll tax.* W-2 box 12 codes A/B (uncollected Social Security / Medicare tax on tips) and M/N (the same on group-term life insurance) go to Schedule 2 line 13 and into Schedule 8812 line 22. Only the answer key supplies these codes: the profiles don't draw them, even though the W-2 map now fills box 12 (see the Saver's credit).

**Social Security benefits.** Profiles turn the drawn net benefits into a Form SSA-1099 (box 5, with Form W-4V withholding for about a third). Lines 6a/6b follow the Social Security Benefits Worksheet in the Form 1040 instructions: base amounts $25,000 / $32,000 joint, second tier $6,000 / $9,000, at most 85% taxable; married filing separately is assumed to have lived with the spouse (base $0) unless `mfsLivedWithSpouse: false`. Box 6 withholding goes on line 25b. Taxpayers can also be blind (additional standard deduction and the "blind" boxes). No SSA-1099 PDF is generated (the SSA issues it; there's no fillable IRS form).

**Disability pensions, IRA basis and the elderly credit.**
- *Line 1h.* A code 3 (disability) 1099-R received before minimum retirement age (`disabilityBeforeRetirementAge`) is wages on Form 1040 line 1h ("DIS"), not a pension: it counts in line 1z and as earned income for EIC, Schedule 8812 and Form 2441. Codes 4 (death) and C (§ 6050Y death benefits) are taxable as box 2a shows.
- *Form 8606* (`form8606`, `src/tax/ira-basis.ts`): with prior basis, line 10's ratio (basis ÷ year-end value + distributions + conversions, to 5 places) gives the nontaxable share of line 7 distributions (excluding rollovers and conversions) and line 8 Roth conversions; lines 15c + 18 replace box 2a for that person's IRA 1099-Rs, so a rolled-over distribution shows on 4a with nothing taxable. A code 1 IRA distribution with basis is reported as unsupported (Form 5329).
- *Schedule R* (`src/tax/elderly.ts`): Part I boxes 1–9 from age, filing status and permanent disability (`permanentlyDisabled`, with taxable disability income for those under 65); line 10 $5,000 / $7,500 / $3,750; line 11 the disability income; line 13 nontaxable Social Security; half of AGI over $7,500 ($10,000 MFJ, $5,000 MFS); 15% of the rest, limited to line 18 less Schedule 3 lines 1, 2 and 6l → Schedule 3 line 6d. It comes after Form 2441 and is taken off the later credit limits (Form 8863, Form 8880, Schedule 8812). Schedule R is attached only when line 22 is more than zero (the instructions stop at line 19 otherwise); before this, 220 of 9,000 profile returns (1,000 seeds × 3 profiles × 2023–2025) carried a $0 Schedule R. The wage-earning profiles draw line 1h and Form 8606 (see *Profile draws* below) but never reach a Schedule R credit; the `retired_single` profile (below) is built to.
- *Forms* (`src/fieldmaps/elderly-ira-casualty-noncash.ts`, 2023–2025): Schedule R (one per return; boxes 1–9 and lines 10–22), Form 8606 (one per person with basis; line 10 as a whole number and five decimals; lines 15a–15c sit on page 1 in 2023/2024 and page 2 in 2025), Form 4684 Section A (one per casualty event, properties A–D; lines 13–18 on the first copy) and Form 8283 Section A (four rows per copy). irs.gov's `f1040sr.pdf` is Schedule R, so the registry entry is relabelled (it had said Form 1040-SR). The 2023/2024 PDFs are the irs.gov prior-year forms; Form 8283 is continuous-use, so 2023 and 2024 use the December 2023 revision and 2025 the December 2025 one. The copies previously sitting in `forms_2023/` and `forms_2024/` were 2025 revisions (the downloader overwrite) and have been replaced. Sections B–D of Form 4684, Form 8283 Section B and Form 8606 Part III stay blank. The validator ties Schedule R line 22 to Schedule 3 line 6d, Form 4684 line 18 to Schedule A line 15, and Form 8606's taxable lines to 1040 line 4b; profiles now produce Form 8606, Form 4684 and Form 8283 (see *Profile draws* below), and `retired_single` produces Schedule R.

**Addresses.** Faker's en locale draws ZIP codes without regard to the state, so `src/faker/zip.ts` remaps each drawn ZIP into its state's USPS three-digit prefix range (`ZIP_PREFIX`; the first range each state is assigned, so a prefix inside it may not be in use). This covers the household, W-2 employers (box c, in the household's state) and every "City, ST ZIP" line: payers, care providers, schools, HSA trustees, ISO corporations, rental properties, donees and casinos. The remap draws nothing new, so a seed's household is unchanged apart from its ZIP codes. A lottery's payer is in the filer's state. The validator's `zip-in-state` check covers the home, W-2 and every "City, ST ZIP" string on the profile. Children drawn by `original_random` take the family surname, like the spouse; the surname draw is still made, so later draws don't move (`children-share-family-name`).

**Profile draws.** `src/faker/extras.ts` (`addExtras`) runs after every other draw in all four profile factories, so seeds keep their households. Every random value is drawn up front in a fixed order; the conditions only decide whether it's used. Rates below are per eligible household; the counts are per 900 profile returns a year (300 seeds × 3 profiles, 2025):

| Draw | Eligible | Rate | Per 900 |
|---|---|---|---|
| IRA basis (Form 8606): prior basis and year-end value; the code 7 IRA distributions are line 7, nothing converted | a person with a traditional IRA code 7 distribution and no code 1 | 60% | ~9 |
| Separated spouse (EIC on a separate return, § 32(d)(2)): apart for the last 6 months (60%) or legally separated (40%) | separate filers; 90% with an EIC child | 40% | ~60 (3 with EIC) |
| Disability pension (code 3, line 1h) with `permanentlyDisabled` | primary under 60 with wages, not MFS, no code 1 or Form 8606 | 4% | ~30 |
| Marketplace 1095-A on a separate return (no line A exception, so Form 8962 repays the advance) | MFS under 65 with no policy or HSA | 25% | ~18 |
| Part-year HSA coverage, 6–11 months (Form 8889 line 3 limitation chart) | HSA holders; skipped if code W exceeds the prorated limit; contributions capped under it | 25% | ~33 |
| Gambling winnings (W-2G), $1,200–$18,000, spouse 30% on joint returns | all | 5% | ~47 |
| Gambling losses up to the winnings, out of mortgage interest | itemizers with a W-2G | 50% | ~4 |
| Noncash gifts over $500 in 1–3 Form 8283 rows, out of cash gifts | itemizers with cash ≥ total + $500 | 20% | ~20 |
| Charity carryover ≤ $1,500 (line 13), out of cash gifts | itemizers with total gifts ≤ 15% of wages | 8% | ~11 |
| Investment interest with a 25% prior-year carryover (Form 4952), out of mortgage interest | itemizers with interest + nonqualified dividends ≥ $400 | 15% | ~15 |
| Federally declared disaster loss (Form 4684), sized so line 18 is $0 after the 10%-of-AGI floor | itemizers with wages ≥ $30,000 | 15% | ~13 |

- *Itemizers.* Each Schedule A item is moved out of an existing line, so line 17 still equals the drawn total (`schA-17-equals-profile-rule`).
- *W-2G kinds.* 35% of W-2Gs are state lottery prizes, with 24% regular gambling withholding when winnings exceed $5,000 and the payer in the filer's state. The rest are slots, keno, bingo or poker tournaments with nothing withheld: the W-2G instructions exempt bingo, keno and slots from regular withholding, and a poker tournament shows zero when the winner gives a TIN. Box 3 names the wager and its amount. Box 1 is treated as winnings net of the wager. The reporting thresholds are from the 2025 General Instructions for Certain Information Returns: $1,200 for bingo and slots, $1,500 for keno (net of the wager), and $600 otherwise, with lotteries also needing 300 times the wager. No poker figure is given, so poker tournaments are drawn only over $5,000 as a conservative choice. A draw under its game's threshold becomes slots.
- *Not drawn.* Form 8606 conversions and Part III, and qualified disaster losses. Schedule R credits come from the separate `retired_single` profile, since wage income keeps these households above the limit.
- *Seeds.* The extra values come after every existing draw, so a seed's household is unchanged; returns that draw a feature gain its documents, and an itemizer's Schedule A lines (or an HSA holder's contribution) shift as described above, so validator output for those seeds differs from earlier releases.

**Schedule R profile (`retired_single`).** A credit needs AGI under the Schedule R limit and over the standard deduction (otherwise there's no tax to offset). For a single filer with no Social Security that's $13,850–$17,500 in 2023, $14,600–$17,500 in 2024 and $15,750–$17,500 in 2025; married, head-of-household and separate filers have no such window (their standard deductions exceed the limits), and a 65+ single filer has none in 2025 (the senior deduction). So `profiles/factory_retired_single.ts` draws a single filer with one pension and nothing else:
- *Disabled* (every 2025 and 2026 seed; 70% in 2023/2024): 35–63, retired on permanent and total disability, with a code 3 pension before minimum retirement age (line 1h; Schedule R box 2 and line 11).
- *Elderly* (30% in 2023/2024): 66–80 with a fully taxable code 7 pension (box 1).
- *Income.* The pension is drawn from the standard deduction (plus the additional amount when 65+) + $300 up to $17,400 less interest, from the config constants; half have one 1099-INT of $5–$150. No wages and no Social Security (nontaxable benefits on line 13a would erase the credit, and SSDI recipients aren't Schedule R claimants). About 40% have 3% withheld.
- *Result.* Every seed gets a credit: about $8–$156 in 2023, $8–$124 in 2024 and $8–$75 in 2025 (1,000 seeds a year). Part II's line 2 checkbox (a physician's statement filed in an earlier year) stays blank.
- *Validator.* The profile is in the default set (`jordan_single`, `rivera_mfj`, `retired_single`), so `schR-22-equals-sch3-6d` and `schR-lines-tie-out` run on every default run.

**Pensions and IRAs (Form 1099-R).** After every other draw, `src/faker/retirement.ts` gives each person on the return (a spouse only when filing jointly) distributions that fit their age at year end: at 73+ an IRA required minimum distribution (code 7), often a pension and sometimes a qualified Roth distribution (code Q); at 61–72 sometimes a pension or IRA distribution; at 25–58 occasionally an early distribution (code 1, or code 2 when an exception applies) or a 401(k) direct rollover to an IRA (code G). Ages 59–60 draw nothing, so no code 7 falls before 59½. A quarter of pensions include employee contributions (box 5), making them partly taxable. `src/tax/retirement.ts` follows the Form 1040 instructions for lines 4a–5b. The IRA/SEP/SIMPLE box sends a distribution to lines 4a/4b, otherwise 5a/5b. When every distribution on the line is fully taxable, the total goes on 4b/5b and 4a/5a is left blank; otherwise 4a/5a is the total and 4b/5b the taxable part (0 for code G and Q). The 2025 form's line 4c/5c box 1 marks a rollover; 2023/2024 have no field for the "Rollover" note. Code 1 distributions owe the 10% additional tax on their taxable amount on Schedule 2 line 8, with the "Form 5329 not required" box checked, so Form 5329 is never needed. Box 4 withholding is part of line 25b. Distributions count in total income and in the Social Security worksheet and Form 8582 modified AGI, but not in earned income, EIC investment income or net investment income. One Form 1099-R per distribution is filled for 2023–2025 from that year's own PDF (the 2023/2024 copies are the irs.gov prior-year forms); its field names come from `src/fieldmaps/f1099r.layout.ts`, generated by `npx ts-node scripts/gen-1099r-map.ts`.

**Alternative minimum tax (Form 6251, Form 3921).** `src/tax/amt.ts` follows each year's Form 6251 and its instructions (amounts in `AMT`):
- *AMTI.* Line 1 is AGI less total deductions. In 2025, line 1a/1b adds back the Schedule 1-A senior deduction, which the AMT treats as a personal exemption. Line 2a adds back Schedule A taxes, or the standard deduction when not itemizing. Line 2i adds the incentive-stock-option spread on shares exercised and held. The other adjustments aren't modelled.
- *Exemption.* The year's exemption less 25% of AMTI over the phase-out start.
- *Tax.* 26%/28% with the year's breakpoint, or Part III's maximum capital gains rates when there are qualified dividends or a net capital gain. Part III reuses the regular Qualified Dividends and Capital Gain Tax Worksheet's lines 4 and 5, with no unrecaptured § 1250 gain.
- *AMT.* Tentative minimum tax less (regular tax + excess advance PTC repayment). It goes on Schedule 2 line 1 (2023) or line 2 (2024–2025), then into line 3 and 1040 line 17, so it also raises every credit limit after line 18. AMT is figured on every return; Form 6251 is attached when it's owed.
- *Why ISO exercises.* Profile households never owe AMT from income and the SALT/standard deduction add-back alone. So after every other draw, about 5% of households with a $90,000+ W-2 earner exercise an incentive stock option from that employer and hold the shares. One Form 3921 per exercise; the spread is $20,000–$350,000. About 3–4% of returns then owe AMT, typically $5,000–$80,000.
- *PDFs.* Form 3921 is a continuous-use form. Only the April 2025 revision is on irs.gov (the 2023/2024 prior-year links return 404), so it's used for all three years; box 2's date carries the year. The 2023/2024 Form 6251 PDFs are the irs.gov prior-year forms.

**Health savings accounts (Form 8889, Form 1099-SA).** `src/tax/hsa.ts` follows each year's Form 8889 and its instructions (limits in `HSA_LIMIT`, `HSA_CATCH_UP`), with one Part I and Part II per spouse who has an HSA:
- *Contributions (Part I).* Line 3 is the year's self-only or family limit ($3,850/$7,750, $4,150/$8,300, $4,300/$8,550), plus the $1,000 catch-up at 55+ (except under married family coverage, below). A person eligible for only part of the year (`HsaAccount.months`) gets the Line 3 Limitation Chart: each eligible month's amount, totalled and divided by 12. The family amount applies when the person or the spouse had family coverage (rule 1), including a spouse's family HSA on a separate return. The last-month rule is applied only when elected (`lastMonthRule`), since the 2025 instructions say you "may" treat yourself as eligible all year; the testing period (Part III) isn't modelled. When spouses have separate HSAs and family coverage, line 6 is split equally (the default; spouses may agree on another split), using the instructions' Steps 1–4 when family coverage wasn't every month, and a 55+ spouse's catch-up goes on line 7 (prorated by family months). Profiles give each household one HSA, so this two-HSA path is checked by a constructed case, not by seeds. Line 9 is the employer's contribution from W-2 box 12 code W. Line 13, the deduction, is the smaller of line 2 and line 12; it goes on Schedule 1 line 13 and is subtracted in the Form 8582 MAGI.
- *Distributions (Part II).* Line 14a is the 1099-SA's box 1, and line 15 is the part spent on qualified medical expenses. The taxable rest (line 16) goes on Schedule 1 line 8f, and the 20% additional tax (line 17b, waived at 65+) goes on Schedule 2 line 17c.
- *Profiles.* After every other draw, about 15% of households where everyone is under 65 and nobody has a Marketplace policy get an HSA, held by the main earner. Coverage is family on a joint return or with dependents. 60% also get an employer contribution of $250–$2,000 (code W). The holder contributes part of the remaining room, so there's never an excess. 45% take a distribution of $150–$4,000, and about 1 in 10 of those is partly non-medical.
- *Not modelled* (reported as unsupported): excess contributions (Form 5329), contributions at 65 or older, an HSA alongside Marketplace coverage, code W without HSA details, a spouse with family coverage for only part of the year, Part III (failing to stay HDHP-eligible), qualified HSA funding distributions and rollovers. Profiles draw full-year coverage only.
- *PDFs.* Form 1099-SA is a continuous-use form, so the April 2025 revision is used for all three years. The 2023/2024 Form 8889 PDFs are the irs.gov prior-year forms.

**Gambling winnings (Form W-2G).** `FakeTaxpayer.gamblingWinnings` puts each W-2G's box 1 on Schedule 1 line 8b and its box 4 withholding on Form 1040 line 25c. Gambling losses go on Schedule A line 16, up to the winnings. One W-2G is filled per record (a spouse's only on a joint return; `src/fieldmaps/w2g.ts`), all six copies alike; boxes 1–4 and 9 are filled, state/local and the race, cashier, window and ID boxes stay blank. W-2G is continuous-use: the December 2023 revision covers 2023–2025 winnings (irs.gov's January 2026 revision is for 2026 payments, with the $2,000 threshold "for calendar years after 2025"; no 2024 or 2025 file exists), so all three years use it. The validator ties Σ box 1 to Schedule 1 line 8b.

**Premium tax credit (Form 8962, Form 1095-A).** `src/tax/premium-tax-credit.ts` follows each year's Form 8962 and its instructions:
- *Household income.* Family size is the filer, the spouse on a joint return, and the dependents. Household income is AGI plus Social Security benefits not included in income (tax-exempt interest isn't modelled).
- *Poverty line.* Line 4 uses the prior year's table for Alaska, Hawaii, or the other 48 states and DC (`PTC_POVERTY_LINE`). Line 5 is the percentage, truncated; over 400% → 401.
- *Applicable figure.* Line 7 follows Table 2's enhanced schedule (0% up to 150%, up to 8.5% at 400% and above). It's reproduced exactly, including the round-half-up rows; all 251 rows match each year's table.
- *Contribution.* Line 8a is household income × line 7, rounded half up in exact integers.
- *Annual calculation.* Line 11 uses one full-year policy: PTC = min(premiums, SLCSP − contribution).
- *Reconciliation.* A net PTC goes to Schedule 3 line 9 → line 15 → 1040 line 31. Excess advance payments are repaid up to the year's Table 5 limit (`PTC_REPAYMENT_LIMIT`; no limit at 400%+) on Schedule 2 line 2 (2023) or line 1a (2024–2025) → line 3 → 1040 line 17. That amount is also part of line 18, so it raises every credit limit after it.
- *When Form 8962 is filed.* Only when there's a credit or advance payments to reconcile.
- *Separate returns.* A married-filing-separately filer without the line A exception (domestic abuse or spousal abandonment, `ptcMfsException`) can't take the PTC: lines 7–8 and 11(a)–(e) stay blank, line 24 is $0, and every advance payment is excess, repaid up to the Table 5 limit (the "all other filing statuses" column). With the exception the credit is figured as usual (the exception's 3-consecutive-year limit isn't tracked). Profiles draw it for some separate filers (see *Profile draws* below).
- *Not modelled* (reported as unsupported): household income under 100% of the poverty line, monthly amounts, policy allocation and the year-of-marriage election.
- *Profiles.* After every other draw, about 8% of households take a full-year Marketplace policy, when everyone is under 65 and the return isn't MFS. The SLCSP is age-rated from a 40-year-old's premium, and the enrolled plan costs 75–125% of it. The advance payments are what the Marketplace would figure from a projected income off by up to ±15%, so returns usually reconcile a small credit or repayment. The draw assumes no affordable employer coverage was offered, which the model can't represent.
- *Forms.* One Form 1095-A per policy (a twelfth of each amount per month, with December taking the rounding) and Form 8962 are mapped for 2023–2025. The 2023/2024 PDFs are the irs.gov prior-year forms.

**Education credits (Form 8863, Form 1098-T).** `src/tax/education.ts` follows each year's Form 8863 and its instructions (2023–2025 are the same):
- *Which credit.* Each student gets the American opportunity credit (AOTC) if eligible: the AOTC wasn't claimed for 4 prior years, the student was at least half-time in a degree program, hadn't finished 4 years of postsecondary education, and has no felony drug conviction. Otherwise the student falls back to the lifetime learning credit (LLC).
- *Expenses.* Adjusted expenses are 1098-T box 1 less box 5 (scholarships), plus course materials bought elsewhere (AOTC only).
- *AOTC amount.* 100% of the first $2,000 plus 25% of the next $2,000, phased out between $80,000 and $90,000 of MAGI ($160,000–$180,000 joint). 40% is refundable (1040 line 29) unless the under-24 conditions apply.
- *LLC amount.* 20% of up to $10,000, with the same phase-out.
- *Limit and order.* The nonrefundable part is capped by the Credit Limit Worksheet at 1040 line 18 less Schedule 3 line 2, and goes to Schedule 3 line 3. The order is now Form 2441 → Form 8863 → Form 8880 → the child tax credit.
- *Married filing separately.* No credit.
- *Profiles.* After every other draw, about 25% of filers 38 and older (not MFS) gain a college-age child, 18–23 and a full-time student. That child is appended after the existing dependents, since profiles otherwise draw only children 0–17. About 70% of student dependents get a 1098-T: tuition $4,000–$30,000, scholarships for about 40%, and course materials. Year in college follows age (a 22- or 23-year-old is a graduate student on the LLC). About 5% of filers and spouses aged 24–50 take part-time graduate courses (LLC).
- *Forms.* One Form 1098-T per student. One Form 8863 per student, with page 1 filled on the first copy only (more students → more copies of page 2). A second institution (line 22b) isn't modelled.
- *PDFs.* The 2023/2024 Forms 8863 and the 2023–2025 Forms 1098-T are the irs.gov prior-year forms (the installed 1098-T had been the 2026 one). The 1098-T map comes from `src/fieldmaps/f1098t.layout.ts`, generated by `npx ts-node scripts/gen-1098t-map.ts`.

**Child and dependent care credit (Form 2441).** `src/tax/dependent-care.ts` follows each year's Form 2441 and its instructions (checked for 2023 and 2025; the 2023, 2024 and 2025 forms print the same line 8 table):
- *Qualifying persons.* A qualifying child (the same relationship, residency and age tests as the child tax credit and EIC) under 13 at year end, or a disabled dependent who lived with the filer more than half the year.
- *Lines 3–6.* Line 3 is capped at $3,000 for one qualifying person or $6,000 for two or more. Earned income on lines 4/5 is each person's W-2 wages plus Schedule SE line 3 less the SE-tax deduction (line 5 is the spouse on a joint return, else line 4). Line 6 is the smallest of the three.
- *Lines 8–11.* The line 8 rate is 35% at AGI up to $15,000, down 1 point per $2,000, to 20% over $43,000. Line 10 is 1040 line 18 (Schedule 3 lines 1 and 6l aren't modelled). Line 11 goes to Schedule 3 line 2.
- *Married filing separately.* Only a filer considered unmarried can claim it, and line A is checked (§ 21(e)(4); 2025 Form 2441 instructions, "Married Persons Filing Separately"): the spouse didn't live in the home during the last 6 months of the year (`mfsApartLast6Months`, or apart all year), the filer paid more than half the cost of keeping up the home (`mfsPaidOverHalfHomeCost`), and the home was the qualifying person's main home for more than half the year (every qualifying person's is). Unlike EIC's separated-spouse rule, a written separation agreement alone doesn't count; a decree of separate maintenance makes the person unmarried for filing status altogether. Any other separate filer gets no credit (the exclusion for employer benefits isn't modelled).
- *Credit order.* This credit comes first. Form 8880's limit is line 18 less Schedule 3 line 2, and the child tax credit's limit (Schedule 8812 line 13) is line 18 less Schedule 3 lines 2 and 4.
- *Not modelled.* Part III (employer dependent care benefits, W-2 box 10), household-employee providers (Schedule H), deemed income for a student or disabled spouse, and line 9b (prior-year expenses). Those are reported as unsupported when they would change the credit.
- *Profiles.* After every other draw, about 45% of households with a qualifying child under 13 pay for care, as long as everyone who must work does and the return isn't married filing separately. Separated separate filers get the same draw from the profile extras (below), last, so it moves nothing else. That's $1,500–$9,000 per child, paid to one or two providers: a daycare center with an EIN, or a sitter with an SSN.
- *PDFs.* Form 2441 is mapped for 2023–2025 (2023/2024 share a layout; 2025 merges each provider's address into one field). The 2023/2024 PDFs are the irs.gov prior-year forms.

**Traditional IRA deduction (Schedule 1 line 20).** `src/tax/ira.ts` follows the IRA Deduction Worksheet in the 2023/2024 Form 1040 instructions, with 2025 amounts from Pub 590-A (`IRA_CONTRIBUTION_LIMIT`, `IRA_PHASEOUT_END`):
- *Nobody covered.* When neither spouse is covered by a workplace plan (W-2 box 13, which defaults to checked when box 12 shows a deferral), the deduction is the contribution, up to the limit and compensation.
- *Someone covered.* Modified AGI (line 9 less Schedule 1 lines 11–19a, 23, 25) is measured against the year's range: single, joint, the not-covered spouse of a covered person, or MFS living together. The deduction is the room × limit / range width, rounded up to $10 with a $200 minimum.
- *Linked figures.* The Social Security worksheet runs again with the deduction. Student loan interest MAGI subtracts it. Form 8880 line 1 counts traditional contributions.
- *Pub 590-A cases* (reported as unsupported): nondeductible contributions (Form 8606), a joint return with both traditional and Roth contributions, coverage plus Social Security benefits (Appendix B), and low joint compensation.
- *Profiles.* After every other draw, about 12% of people with wages contribute, only where nobody on the return is covered and nobody made Roth contributions. Those contributions are always fully deductible. The phase-out arithmetic is tested against hand-worked cases rather than profile draws.

**Saver's credit (Form 8880).** Each year's Form 8880 (its page 2 holds the instructions) drives `src/tax/savers-credit.ts`:
- *Eligibility.* Each person must be born on or before January 1 of the tax year minus 17 and not a full-time student (`fullTimeStudent`). Being claimed as a dependent also disqualifies, but the model has no flag for that.
- *Contributions.* Line 1 is Roth IRA contributions; traditional IRA contributions (and their deduction) aren't modelled. Line 2 is W-2 box 12 elective deferrals (codes D, E, F, G, H, S, AA, BB, EE).
- *Distributions.* Line 4 is the current year's Form 1099-R box 1 amounts other than rollovers (code G). On a joint return both spouses' amounts go in both columns. The two prior years and the filing season are assumed to have no distributions.
- *Credit.* Lines 5–7 cap each person at $2,000, and line 9 takes the rate from that year's AGI table (single, MFS and QSS share a column). Line 11 is Form 1040 line 18, because none of the Schedule 3 lines 1–3, 6d or 6l credits are modelled. Line 12 goes to Schedule 3 line 4, then line 8, then 1040 line 20.
- *Ordering with the child tax credit.* The child tax credit is limited to line 18 less the Saver's credit (Schedule 8812 Credit Limit Worksheet A, line 13).
- *Profiles.* After every other draw, about 40% of W-2s get a 401(k) deferral (box 12 code D, within the § 402(g) limit). Box 1 stays as drawn, boxes 3 and 5 rise by the deferral, and boxes 4 and 6 are refigured. The § 402(g) limit applies per person across all their W-2s. About 10% of people in households well under the Roth phase-out contribute to a Roth IRA, except a married-filing-separately filer who lived with their spouse (their phase-out is $0–$10,000).
- *W-2 map.* A non-strict W-2 map fills box 12a–d and box 13 "Retirement plan" (the W-2's `retirementPlan`, or a deferral in box 12); the resolver still fills every other box.
- *PDFs.* The 2023/2024 Form 8880 PDFs are the irs.gov prior-year forms.

**Alaska Permanent Fund dividends.** Every person on an Alaska household's return (a spouse only when filing jointly) receives that year's dividend, including any energy relief paid with it: $1,312 for 2023, $1,702 for 2024 and $1,000 for 2025 (`ALASKA_PFD` in `src/config/tax-year.ts`; no random draws, so seeds are unchanged). It goes on Schedule 1 line 8g and through line 9 to line 10. It counts in AGI, the Social Security worksheet and Form 8582 modified AGI, but it isn't earned income, EIC investment income or net investment income (the Form 8960 instructions exclude it).

**2025 senior deduction.** Schedule 1-A Part V (line 38 → Form 1040 line 13b): $6,000 for each spouse born before January 2, 1961 with an SSN, less 6% of modified AGI over $75,000 ($150,000 joint), not on separate returns. It applies whether or not the household itemizes, and Form 8995's "taxable income before QBI" is figured after it. Schedule 1-A is filled for 2025, all parts.

**Adoption credit (Form 8839 Part II, 2025 on).** `src/tax/adoption.ts` follows the 2025 Form 8839 and its instructions, and § 23 as amended by the OBBBA:
- *Amounts.* The maximum credit per child is $17,280 for 2025 and $17,670 for 2026 (`ADOPTION`). Up to $5,000 per child is refundable ($5,120 for 2026). The credit phases out pro rata as MAGI runs over $259,190 ($265,080 for 2026) across $40,000.
- *Line 5.* For a U.S. adoption that became final this year, line 5 is the qualified expenses paid last year and this year. For a child with special needs, it's the full line 4 amount, whatever was spent.
- *Refundable part.* Line 13 (lines 11b/11c) goes to Form 1040 line 30, which is now mapped.
- *Nonrefundable part.* The rest (line 14), plus any carryforward (line 15, `adoptionCreditCarryforward`), is limited by the Credit Limit Worksheet: Form 1040 line 18 less line 19 and Schedule 3 lines 1–4, 5b, 6d, 6f, 6g, 6l and 6m. It goes to Schedule 3 line 6c (now mapped; line 7 = 6c + 6d), and any excess carries forward as a nonrefundable credit (`carryforward`).
- *Credit order.* § 24(b)(3) leaves the adoption credit out of the child tax credit's limit, and § 23(c) subtracts the child tax credit from the adoption credit's limit. So the child tax credit comes first and the adoption credit after.
- *Not modelled:* foreign or unsuccessful adoptions, employer-provided adoption benefits (Part III, blank) and more than three children.
- *Form.* Form 8839 is filled for 2025 (Part I and Part II, matched to lines by position) and attached when line 13 or 18 is more than zero.
- *Profiles (2025 on, after every other draw).* About 1.5% of households with a child aged 12 or under adopted their youngest child, with the adoption final that year. 25% of those children have special needs. Expenses are $3,000–$30,000 this year, and 40% also had $1,000–$8,000 the year before. That's about 74 credits per 12,000 2025 returns, 20 of them with a carryforward.
- *Validator.* `8839-lines-from-household` checks lines 5, 11a and 11b per child. Lines 13 and 18 are tied to 1040 line 30 and Schedule 3 line 6c, and line 18 is checked against the remaining tax.

**Roth catch-up for high earners (2026).** From 2026, a participant whose prior-year FICA wages from the employer were over $150,000 (the 2025 threshold, Notice 2025-67) must make catch-up contributions as Roth (§ 414(v)(7)). The model has no prior year, so the W-2's box 5 stands in for it. The deferral above the base limit becomes box 12 code AA (designated Roth) and is included in boxes 1 and 16; boxes 3 and 5 don't change. In 2026, such a person aged 50 or over maxes out the deferral, with no extra draw. No profile W-2 is over $150,000, so this is checked on a constructed case: a 55-year-old earning $200,000 gets D $24,500 and AA $8,000, and box 1 and Form 1040 line 1a rise by $8,000. The same household in 2025 keeps an ordinary code D deferral.

**No tax on tips, overtime and car loan interest (Schedule 1-A Parts II–IV, 2025–2028).** `src/tax/additional-deductions.ts` follows the 2025 Schedule 1-A and its instructions (in the 2025 Form 1040 instructions) and §§ 224, 225 and 163(h)(4). Line 38 = lines 13 + 21 + 30 + 37, to Form 1040 line 13b (13a for 2026). Like the senior deduction, these are below the line and don't change AGI. Only the senior deduction is added back for AMT (Form 6251 line 1a); these three reduce AMTI.
- *Tips (Part II).* Employee tips are W-2 box 7 (Social Security tips) on a W-2 in a tipped occupation (`tippedOccupation`), which is method 1 in the 2025 instructions. With one employer the amount goes on line 4a; with more than one, line 4a is $0 and the Qualified Tips From More Than One Employer Worksheet total goes on line 4c. The cap is $25,000 per return (a joint couple shares it), reduced by $100 for each full $1,000 of MAGI over $150,000 ($300,000 joint). No Form 4137 (line 4b) and no self-employed tips (line 5). Box 7 is part of boxes 1 and 5 but not box 3, so boxes 3 and 7 add up to the Social Security wages; Schedule SE line 8a counts both.
- *Overtime (Part III).* Only the FLSA premium (`qualifiedOvertime`, the "half" of time-and-a-half), which is already in box 1. 2025 W-2s show it in box 14 as "FLSA OT PREM", the voluntary 2025 reporting the instructions describe. The cap is $12,500 ($25,000 joint), with the same phase-out as tips.
- *Both tips and overtime* require the recipient's SSN, and a married filer must file jointly. A separate filer with tips gets nothing.
- *Car loan interest (Part IV).* A loan (`vehicleLoans`) qualifies only if it was originated after 2024 by the taxpayer, for a new vehicle (original use with the taxpayer) with final assembly in the United States, for personal use, secured by a first lien. Line 22 lists up to two VINs with column (ii) (deducted elsewhere) and column (iii). The cap is $10,000, reduced by $200 for each $1,000, or part of $1,000, of MAGI over $100,000 ($200,000 joint): this one rounds up, while tips and overtime round down. There's no joint-return requirement. More than two VINs would need a statement, which isn't produced.
- *Profiles (2025 on, after every other draw, so 2023–2024 don't move):*
  - *Tips:* about 5% of W-2s paying up to $90,000 are tipped jobs, with box 7 at 25–60% of box 1. The five occupation names (waiters, bartenders, hairstylists, bellhops, nonrestaurant food servers) are illustrative and weren't checked against Treasury's list at IRS.gov/TippedOccupations; the 2026 W-2 box 14b occupation code will need that list.
  - *Overtime:* about 12% of other W-2s paying up to $120,000 carry a premium of 1.5–6% of wages.
  - *Car loans:* about 8% of households took out a loan for a vehicle that year, $22,000–$65,000 at 4–9%, with interest from the loan month. 85% are new and 65% U.S.-assembled, so some loans don't qualify. VINs have a valid check digit, and the first character marks U.S. (1, 4, 5) or foreign assembly.
  - *How often:* per 1,200 2025 returns (300 seeds × 4 profiles), 43 deduct tips, 95 overtime and 21 car loan interest.
- *Checks.* 2023 and 2024 output is identical to before. In 2025, only returns that drew tips, overtime or a loan changed (106 of 1,800 compared). The 2025 Form 6251 line 1a subtracts only Schedule 1-A line 37, and the 2026 draft has no adjustment for the other three. Renders of Parts II, III and IV were checked by hand.
- *Validator.* `w2-box7-box14-from-household` checks W-2 boxes 7 and 14. `sch1A-parts-II-IV-from-household` refigures lines 4c, 13, 14a, 21, the line 22 VINs, line 30 and line 38 from the filled W-2s and the loans, including the joint-return rule and both rounding directions.
- *For 2026:* the same rules apply (the amounts aren't indexed). The 2026 forms add W-2 box 12 codes TP and TT, the box 14b occupation code and Form 1098-VLI; those get mapped with the 2026 forms. The 2026 Schedule 1-A also adds two Part IV questions on the vehicle's original use and U.S. final assembly, which the loan record already carries.

**Itemized deductions and rentals.** Line 12 is the larger of the standard deduction (with the 65+ add-on) and Schedule A; Schedule A is filed only when it wins, unless the filer elects to itemize a smaller amount (`electToItemize`, line 18 box). A separate filer whose spouse itemizes has a $0 standard deduction (§ 63(c)(6)(A); `spouseItemizes`). Schedule A line 5a is the state income tax withheld on the return's own W-2s (box 17), or general sales taxes when elected (the line 5a box); with real estate and personal property tax it is capped at the year's SALT limit: $10,000 ($5,000 MFS) for 2023–2024. For 2025 it's $40,000 less 30% of AGI over $500,000, never below $10,000; a separate filer gets half the worksheet result, so $20,000 less 15% of AGI over $250,000, never below $5,000. Medical expenses are deductible above 7.5% of AGI.
- *Charity.* Lines 11–12 can be given by Pub 526 limit category (`charityByLimit`: 60% cash, 50% noncash, 30% cash/noncash/capital gain property), with the prior-year carryover on line 13. Pub 526 Worksheet 2 isn't modelled, so a return is reported as unsupported when a limit could bind: gifts plus carryover over 20% of AGI, unless they're all 60% cash within 60%.
- *Gambling losses* (line 16) are deductible up to the gambling winnings on Schedule 1 line 8b.
- *Casualty losses (Form 4684 Section A, `casualtyEvents`).* Per event: the smaller of basis or the drop in value, less insurance, less $100 ($500 for a qualified disaster loss). Federally declared disaster losses go on Schedule A line 15 after 10% of AGI; a net qualified disaster loss goes on line 16, or is added to the standard deduction when not itemizing; other personal casualty losses aren't deductible for 2018–2025 (no casualty gains modelled; a gain is reported as unsupported).
- *Investment interest (Form 4952, `investmentInterest`).* Line 3 is this year's interest plus last year's disallowed carryover. Line 4a is taxable interest and ordinary dividends, 4b the qualified part, 4d Schedule D line 16 when positive, and 4e the smaller of 4d and the net capital gain. Line 4g (the election, at most 4b + 4e) comes first out of the net capital gain, then qualified dividends, and that much isn't taxed at capital-gain rates (Schedule D Tax Worksheet line 3) or in Form 6251 Part III. Line 5 is $0 (miscellaneous itemized deductions aren't allowed 2018–2025). Line 8, the smaller of lines 3 and 6, goes on Schedule A line 9 and on Form 8960 line 9a. Form 4952 and its election apply only when the filer itemizes (the form is still reported, to carry line 7 forward, when the § 163(d) limit alone disallows the interest). Forms 8995/8995-A use the net capital gain before the line 4g election (Reg. 1.199A-1(b)(3)). The form is required unless interest and nonqualified dividends exceed the investment interest with no other investment expenses, no carryover and no election (the form's own exception); filing it answers Schedule D line 20 "No" ("…and you are not filing Form 4952?"), pointing to the Schedule D Tax Worksheet. Not modelled: annuities and royalties, the AMT refigure (Form 6251 line 2c), and a line 4g election alongside a QBI deduction (reported as unsupported). Form 4952 is filled for 2023–2025 (`src/fieldmaps/investment-interest.ts`; the 2023/2024 PDFs are the irs.gov prior-year forms, and the 2025 PDF is the prior-year copy since irs.gov's current one is the 2026 form) and refigured by the validator, tied to the 1040, Schedule D line 16 and Schedule A line 9. Profiles don't draw investment interest, so that check runs only on returns that carry it.
- The profiles draw prior-year carryovers and gambling losses (see *Profile draws* below), but not elections or limit categories; those come from the answer key.

**Profile Schedule A and rentals.** Profiles build Schedule A detail whose line 17 equals the drawn itemized total (or the capped SALT, if that is larger), and a rental property whose Schedule E line 21 equals the drawn rental figure (27.5-year straight-line depreciation on a building placed in service in an earlier year). Rental income flows through Schedule 1 line 5 and counts as net investment income (Form 8960 line 4a) and as EIC investment income. Profile rentals are active-participation rentals, not treated as a § 199A trade or business.

**QBI above the threshold (Form 8995-A).** When taxable income before the QBI deduction is over the § 199A threshold, the deduction per business is the smaller of 20% of QBI and the greater of 50% of W-2 wages or 25% of W-2 wages plus 2.5% of UBIA; inside the $50,000 ($100,000 joint) phase-in range Part III phases that limit in, and a specified service business is scaled by its applicable percentage (Schedule A) and drops out above the range. Losses are netted against profitable businesses pro rata (Schedule C). Profiles mark consulting and bookkeeping businesses as SSTBs, and about 30% of businesses have employees (Schedule C line 26 wages = W-2 wages, with an EIN) or qualified property (UBIA). Form 8995-A, Schedule A (Form 8995-A) and Schedule C (Form 8995-A, Rev. December 2022) are mapped for 2023–2025. irs.gov has no standalone 2023 Schedule A, so `forms_2023/f8995aa.pdf` is page 4 of the 2023 Form 8995/8995-A package, extracted with only that page's fields; its field numbers run two lower than 2024's and are zero-padded, which the map translates.

**Rental losses (Form 8582).** About a quarter of profile rentals run at a loss. Losses are limited by the passive activity rules (2025 Form 8582 instructions). Each Schedule E column is classed first:
- *Nonpassive* (not on Form 8582): a royalty that isn't from a trade or business (portfolio income); a rental a real estate professional (`realEstateProfessional`) materially participated in (§ 469(c)(7)); a self-rental's net income (code 7, Reg. 1.469-2(f)(6); only net income is recharacterized, so a self-rental loss stays passive).
- *Line 1 / Part IV*: rental real estate with active participation.
- *Line 2 / Part V*: other passive activities: rentals without active participation, royalties marked passive (`royaltyPassive`), and every rental when married filing separately and living with the spouse (the instructions' "must use Part V instead of Part IV").

No Form 8582 when the exception applies (line-1 activities only, loss ≤ $25,000 and modified AGI ≤ $100,000; halved for MFS living apart). Otherwise the $25,000 special allowance for line-1 losses is reduced by 50% of modified AGI over $100,000 (none for MFS living with the spouse), passive income from both lines is added, Part VI spreads the allowance over line-1 losses and Part VII the unallowed remainder over every passive loss, and Part VIII gives each column's allowed loss for Schedule E line 22 (printed inside the form's parentheses). A real estate professional's net from those rentals goes on Schedule E line 43.
- *QBI from rentals.* A column marked as a § 199A trade or business (`qbi`) adds a Form 8995/8995-A row for its allowed result; a loss Form 8582 suspends isn't QBI that year. Rentals carry no W-2 wages or UBIA. Rows (`QbiRow`) can come from a Schedule C or a Schedule E column.
- *Net investment income.* Form 8960 line 4a is Schedule E line 26; line 4b removes self-rental income recharacterized as nonpassive (Reg. 1.1411-4(g)(6)) and a real estate professional's materially participated rentals (the (g)(7) safe harbor, taking material participation as its 500 hours, which the inputs don't state). The unallowed part is carried forward (not yet tracked across years). Modified AGI follows the Form 8582 line 6 instructions (no passive loss or real estate professional's rental loss, taxable Social Security, SE-tax deduction, IRA or student loan interest deductions). Form 8582 is mapped for 2023–2025: the 2023/2024 maps are the 2025 map translated by short field name through `src/fieldmaps/f8582.index.ts`, generated by `npx ts-node scripts/gen-field-index.ts f8582`.

**Capital gains.** A profile's net capital gain is broken into 1–4 synthetic brokerage sales (`src/faker/capital.ts`) whose Form 8949 column (h) amounts add up to the drawn figure exactly. `src/tax/capital.ts` sets each sale's term from its dates (long-term only when sold after the first anniversary of purchase), applies wash-sale add-backs (code W) and accrued market discount (code D, taxed as interest on Schedule B), and builds Schedule D with capital loss carryovers and the $3,000 / $1,500 loss limit. Covered sales with no adjustments go straight to Schedule D lines 1a / 8a (Exception 1); everything else is listed on Form 8949, one copy per box pair, 11 rows per part. Only the § 1(h) net capital gain — the smaller of Schedule D lines 15 and 16 — gets the capital-gains tax rate, so short-term gains are taxed as ordinary income.

**Child tax credit, EIC and ACTC.** Dependents are sorted by the qualifying-child tests in `src/tax/household.ts` (relationship; under 19, under 24 and a student, or disabled; younger than the taxpayer or spouse; more than half the year in the U.S. home; an SSN valid for employment for CTC and EIC). The earned income credit (line 27) follows EIC Worksheet A/B with the EIC Table rule ($50 rows taxed at the midpoint); the additional child tax credit (line 28) follows Schedule 8812 Part II-A and II-B. Parameters are from Rev. Procs 2022-38 / 2023-34 / 2024-40 § 3.05–3.07. A separate (MFS) return gets EIC only under the separated-spouse rule (§ 32(d)(2), `separatedSpouse` in `household.ts`): a qualifying child who lived with the filer more than half the year, and either no shared principal home with the spouse for the last 6 months of the year (`mfsApartLast6Months`, or apart all year) or a written separation agreement or decree of separate maintenance with the spouses apart at year end (`mfsLegallySeparated`). The filer then isn't treated as married, so the non-joint EIC column applies. A separate filer without a qualifying child gets no EIC.
- *Reporting.* In 2023/2024 the box at the top of Schedule EIC is checked ("If you are separated from your spouse, filing a separate return, and meet the requirements to claim the EIC"). The 2025 forms move it to Form 1040's Dependents section ("Check if your filing status is MFS or HOH and you lived apart from your spouse for the last 6 months of 2025, or you are legally separated…"), and it's checked for every separate filer who meets the test, with or without EIC. Profile head-of-household filers are unmarried, so they never check it.
- *Profiles.* Separate filers are drawn as separated spouses (90% of those with an EIC child, 40% of the rest): 60% lived apart for the last 6 months (85% of them paid over half the cost of the home), 40% are legally separated. Both shared a home earlier in the year (`mfsLivedWithSpouse` is unchanged), so Social Security and IRA treatment don't change. Those who work and have a child under 13 get the usual care draw: per 1,000 `original_random` seeds a year, about 36 claim the dependent care credit and about 33 pay for care but don't qualify (legally separated only, or not over half the cost). Per 900 profile returns a year, about 60 separate filers meet the test and about 3 claim EIC (the rest earn too much).
- *Form 2441.* The "considered unmarried" test is modelled (see the dependent care credit); `mfs-2441-only-considered-unmarried` checks the credit and line A.
- *Validator.* `mfs-eic-only-separated-spouse` recomputes the test; `schEIC-separated-spouse-box` (2023/2024) and `1040-separated-spouse-box` (2025) check the boxes.
- *Answer key.* TY2025's `livedWithSpouse6Mos` ("Did you and your spouse have the same principal residence for the last 6 months") and `legallySeparated` map to the two fields. EIC no longer puts a separated filer out of scope.

**Schedules K-1 (2025 and later).** Partnership (Form 1065), S corporation (Form 1120-S) and estate or trust (Form 1041) K-1s are carried through the return (`src/tax/k1.ts`) and filled (`src/fieldmaps/k1.ts`, 2025 PDFs).
- **Engine.**
  - Schedule E Part II (line 28, columns (g)–(k)) and Part III (line 33), then line 41 to Schedule 1 line 5.
  - Passive activities go through Form 8582 with the rentals. Material participation makes a business nonpassive, and a limited partner can't actively participate.
  - Interest and dividends add to lines 2b, 3a and 3b and appear on Schedule B under the entity's name. Capital gains go to Schedule D lines 5 and 12.
  - Box 14 code A goes to Schedule SE line 2. Cash gifts go to Schedule A (and the 2026 line 12f). Investment interest goes to Form 4952. The § 199A amounts add rows to Form 8995 or 8995-A. Foreign taxes go to Schedule 3 line 1, within the $300 / $600 election.
- **Documents.**
  - One K-1 per entity: `f1065sk1`, `f1120ssk1` and `f1041sk1`. irs.gov publishes the 1120-S K-1 as `f1120ssk.pdf`.
  - Form 7203 for each S corporation with a loss, deduction or distribution.
  - Schedule E page 2. More than four partnership or S corporation K-1s, or more than two trust K-1s, add continuation copies of Schedule E, with totals on the first copy only.
  - `fill:common` includes all of these.
- **Draws** (`src/faker/k1.ts`).
  - They use the household's own seeded stream. Only the random profile gets them: about 10% of households with wages over $150,000 get 1–3 K-1s.
  - The persona profiles and 2023/2024 returns get none, and `K1S=0` turns them off.
  - Losses stay inside basis, and foreign taxes stay within the election (none for S corporations, whose K-1 has no foreign-tax box since 2021).
- **Supplemental statements** (`src/packet/k1-statements.ts`). Each K-1 gets the pages a real one carries, appended after the form:
  - **Statement A: § 199A information.** QBI, W-2 wages, UBIA and SSTB. The K-1 box (20 Z, 17 V or 14 I) reads "STMT", so these amounts are only on the statement.
  - **Statement B: box detail.** Cash gifts, investment interest, distributions and foreign taxes.
  - **Statement C: capital account and liabilities** (partnerships).
  - **Footnotes:** 0–3 per K-1, drawn from the household seed. They cover the K-3 domestic filing exception, passive grouping, participation, state apportionment, § 704(c) and at-risk notes, and are all information only.
  - **In the answer key,** each statement has its packet page, and every line says where it goes on the return (`flowsTo`) or that it's `informational`.
  - `--no-k1-statements` leaves them out.
- **Owner W-2s.** An S corporation owner who materially participates also gets a W-2 from that corporation (same name, EIN and address; reasonable compensation of $40,000–$150,000), which flows to the 1040 like any W-2.
- **Large K-1 returns.** The `k1_investor` profile is the random household plus 10–25 K-1s (2025 on). `npm run fill:k1 -- --seed <n>` fills one with cover letters, and runs about 150–250 pages.
- **Continuation copies** follow each form's instructions:
  - Schedule E page 2: four Part II and two Part III K-1s per copy.
  - Form 8995-A and its Schedules A and C: three businesses per copy, with lines 16–40 on the first only.
  - Form 8582: five activities per worksheet part per copy, with Parts I–III on the first only.
- **Cover letters.** `--k1-letters` puts the entity's letter in front of each K-1. The answer key gives its `coverLetterPage`, and every field and statement page allows for it.
- **Not modelled yet:** basis- or at-risk-suspended losses, debt basis, § 1231, sales of an interest and Form 1116.

**Tax year 2026 (engine only).** `computeReturn` and every profile support 2026; the PDFs don't yet. IRS hasn't published the final 2026 Form 1040 or its schedules (irs.gov still serves 2025), so `fill`, `fill:common` and `npm run validate` refuse 2026 with a clear error (`FORM_TAX_YEARS`, `assertFormYear` in `src/config/tax-year.ts`) rather than filling 2025 layouts. The forms get mapped once the finals post. The 2026 draft instructions already show new layouts: a new Schedule 3-A for the refundable credits, line 12f for the charitable deduction, lines 13a/13b swapped, Form 1040 lines 24a and 32a, a reorganized Schedule 2, Schedule C line 16b for vehicle loan interest, and Form 8995 lines 16–17 for the minimum deduction.
- *Amounts* (sources in the `tax-year.ts` header): Rev. Proc. 2025-32 § 4 (brackets, standard deduction $16,100 / $32,200 / $24,150, capital gains breakpoints, CTC $2,200 / $1,700 refundable, EIC, AMT exemptions, educator $350, QBI threshold, student loan phase-out); Rev. Proc. 2025-19 (HSA $4,400 / $8,750); Notice 2025-67 (IRA $7,500 + $1,100 catch-up, IRA phase-outs, Saver's credit, 401(k) $24,500); Rev. Proc. 2025-25 (PTC table); Pub. 15 (wage base $184,500); Alaska PFD $1,200. The QBI threshold differs for separate filers ($201,775 vs $201,750 single).
- *Rule changes* (OBBBA, each checked by hand on a 2026 profile return or a constructed high-income return):
  - *Premium tax credit:* the expanded 2021–2025 table expired. Table 2 runs from 2.10% to 9.96%, interpolated exactly; it matches every row of the 2026 draft Table 2. There's no PTC over 400% of the poverty line, and no repayment cap at any income. Poverty lines are $15,650 + $5,500 per person ($19,550 / $6,880 Alaska, $17,990 / $6,330 Hawaii). The Marketplace faker pays no advance above a projected 400%.
  - *AMT:* exemption phase-out at 50% from $500,000 ($1,000,000 joint); the separate-filer add-back starts at $640,200.
  - *QBI:* phase-in ranges of $75,000 / $150,000, and a $400 minimum deduction with at least $1,000 of active QBI (Schedule C businesses the filer materially participates in; rentals only for a real estate professional who materially participates). The deduction is the greater of the two (`qbiMinimum`).
  - *Dependent care credit:* 50%, down 1 point per $2,000 over $15,000 to 35%; then 1 point per $2,000 ($4,000 joint) over $75,000 ($150,000 joint) to 20%. Matches the 2026 Form 2441 line 8 schedule.
  - *Mileage:* 72.5¢ through June 30, 76¢ from July 1 (`standardMileageAmount`). Profiles split business miles evenly, with no new draw; a 2026 vehicle without the split is reported as unsupported. The 2026 Schedule C instructions put vehicle loan interest on line 16b and personal property tax on line 23, as this model already did.
  - *Charitable deduction for non-itemizers* (§ 170(p), line 12f): cash gifts to 60%-limit charities, up to $1,000 ($2,000 joint), from `charitableCashGifts` or an itemizer's cash gifts. It counts when choosing whether to itemize, reduces taxable income (and QBI's taxable income), and isn't added back for AMT (the 2026 Form 6251 line 1a uses line 14 less only the senior deduction). 2026 profiles: 60% of standard-deduction households give $100–$3,000.
  - *Schedule A:* charitable gifts only above 0.5% of AGI (`charityFloor`). This is applied to the year's gifts, not the carryover; the 2026 Schedule A instructions weren't out, so the ordering across Pub. 526 limit categories isn't modelled beyond the existing unsupported flag. Gambling losses are limited to 90%, and to winnings. State declared disasters count like federal ones (`kind: "state"`). The SALT cap is $40,400 less 30% of MAGI over $505,000, not below $10,000; separate filers get half of each.
  - *§ 68:* itemized deductions are reduced by 2/37 of the lesser of them or AGI less the Schedule 1-A and QBI deductions over the start of the 37% bracket (`itemizedLimitation`). When this would interact with a QBI deduction (a circular calculation), the return is reported as unsupported.
  - *Profiles for 2026 only:* W-2G amounts are mapped onto the $2,000 threshold, and the 401(k) and IRA catch-ups are $8,000 and $1,100. None of these 2026 draws moves a 2023–2025 household.
- *Also checked:* a State declared disaster gives the same line 15 as a federal one in 2026 and drops out in 2025. The § 68 reduction isn't reversed for AMT, since the 2026 draft Form 6251 has no adjustment for it. Schedule C line I ("payments that require Forms 1099") uses the $2,000 threshold from 2026.
- *Not modelled:* Trump accounts (Form 4547), the itemized educator expense deduction, mortgage insurance premiums, and the education credits' new SSN rule (every modelled filer has an SSN). The refundable adoption credit and the Roth catch-up rule are now modelled (see below).
- *For the forms phase:* `schA-17-equals-profile-rule` needs a 2026 variant, because the charitable floor, the 90% gambling cap and § 68 pull Schedule A line 17 below the profile's drawn total. Run the downloader for 2026 only after IRS posts the finals, and check the year printed on each PDF before installing it: irs.gov's current files are still the 2025 revisions.
- *Checks:* 2023–2025 households and returns are identical to before, apart from three new fields that are always $0 before 2026, and both answer keys are unchanged. 1,600 profile returns for 2026 compute with no crash, no `NaN` and no unsupported reason. There's no 2026 answer key or validator run until the forms exist.

**Year-specific PDFs.** Every form the generator fills has a field map for 2023, 2024 and 2025, built against that year's own PDF (`forms_<year>/`). If a future year's folder gets a needed schedule without a map, the 1040 totals still include it, but the schedule is left out of the merged PDF; `fill` prints a `NOT INCLUDED` warning and `npm run validate` fails `needed-schedules-have-year-maps`. To add a year: put its PDFs in `forms_<year>/`, run `FORMS_DIR=forms_<year> TEMPLATES_DIR=templates_<year> npm run analyze -- --year <year> --forms <ids>`, and extend the per-year field tables in `src/fieldmaps/`. Form 1099-B's map is generated from the templates by `npx ts-node scripts/gen-1099b-map.ts`. `f8812.pdf` is the old standalone Form 8812; Schedule 8812 is `f1040s8`.

To restore the old behaviour of filling every box with random values (useful for OCR/layout stress tests), set `FILL_UNMAPPED=random`.

### Tests and CI

`npm test` runs Node's built-in test runner (`node:test`, through `ts-node`, so nothing extra to install):

- **Unit tests** (`tests/unit/`, about 3 seconds, no PDFs needed):
  - **Engine arithmetic.** For every profile, 2023–2026 and 15 seeds, the Form 1040 adds up: line 11 = 9 − 10, line 15 = 11 − 12e − 12f − 13 − 13b, line 22 = 18 − 21, line 24 = 22 + 23, and the refund or amount owed is line 33 − 24.
  - **Reproducibility.** The same seed gives the same household and return.
  - **Snapshot.** The key 1040 lines for each profile, year and seeds 100–103 must match `tests/golden/engine-summary.json`. After an intended change to the engine or a profile, run `UPDATE_GOLDEN=1 npm test` and review that file's diff.
  - **Packet options:** `--copies`, `--errors` and `--scan` parsing, the scan geometry, the manifest (including upgrading an older header) and the profile loader.
- **Packet tests** (`tests/packets/`, about 30 seconds): fill real 2025 packets and check the answer key against the PDF, `--copies B`, `--errors`, `--scan fax` and the validator. They need `forms_2025/` and `templates_2025/`, which aren't in git, so they skip themselves without them. The scan test also skips without python3, pypdfium2, Pillow and numpy.

**CI** (`.github/workflows/ci.yml`) runs `npm run typecheck` and `npm test` on every pull request and push to `main`, on Node 22. Because the IRS forms aren't in git, CI runs the unit tests and skips the packet tests; run `npm test` locally before a PR that touches filling or the packet options.

### Consistency checks

`npm run validate` fills the common form set straight from the `forms_<year>` / `templates_<year>` snapshots (it does not touch `forms/`, `templates/`, or `src/faker/factory.ts`) and prints per-form metrics plus checks such as "exactly one filing status", "W-2 box 1 = 1040 line 1a", and "no text in numeric fields". Each check is tagged with the fix-plan phase that owns it; the command exits non-zero only for failing checks at or below `--gate` (default `1`).

```bash
npm run validate
npm run validate -- --profiles rivera_mfj --years 2025 --keep   # keep the filled PDFs
npm run validate -- --gate 2 --json report.json
```

### External answer key (TaxCalcBench)

`npm run answer-key` scores the federal calculation in `src/tax/compute.ts` against the hand-built TY2024 answer key in [TaxCalcBench](https://github.com/column-tax/tax-calc-bench) (51 federal returns, 19 Form 1040 lines each). The dataset is **not** included in this repo: TaxCalcBench is published for evaluation only and asks that its inputs and outputs never be used for model training or synthetic training-data generation. Keep a separate local clone and never copy its data into generated returns.

```bash
git clone --depth 1 https://github.com/column-tax/tax-calc-bench.git ../tax-calc-bench
TAXCALCBENCH_DIR=../tax-calc-bench npm run answer-key
npm run answer-key -- --bench-dir ../tax-calc-bench --case single-w2 --verbose
```

A case is scored only when every answer in its input is something the taxpayer model represents; the rest are listed as out of scope with the reason (e.g. Form 8949, Schedule 8812 Part II, EIC the household may qualify for), and the summary ranks those reasons to show what to support next. Cases the TaxCalcBench README lists as known issues are reported separately. The adapter rounds every line to whole dollars (`wholeDollars`), like MeF. `--verbose` (and any mismatch) also compares supporting-form amounts — Schedule C line 31, Schedule SE line 12, Schedule 1/2/3 totals, Form 8959, the QBI deduction — to show where a 1040 difference starts.

`single-eic-non-dependent-child` is kept out of scope: TaxCalcBench drops a child because the taxpayer "did not provide at least half of this person's support", but the qualifying-child tests have no such test (the child must not have supported themselves), so the law gives the 1-child EIC rather than the no-child amount the dataset expects.

Known ±$1 difference: `mfj-multiple-w2-schedule-c-qbi-income` — TaxCalcBench files Form 8995-A, which rounds 20% per business; Form 8995 (correct below the threshold) takes 20% of the total.

**TY2025 cases.** The run also scores TaxCalcBench's 10 TY2025 federal cases (`ty25-us-*`; `--year 2024|2025|all`). The 40 state cases aren't loaded: their expected output is the state return only, with no Form 1040 lines.
- *Source documents.* TY2025 gives the W-2s and 1099s as flattened PDFs; only the other answers are JSON (`remaining_data.json`, in TY2024's layout). `scripts/pdf-fill-text.py` (needs `python3` with `pypdf` installed for that interpreter; it runs with `-I`, so a `pip install --user` copy isn't seen, and the dev container doesn't include it. Without it the TY2025 run is skipped and TY2024 still scores) returns each typed-in value with its position plus the form's printed box numbers, and `src/answerkey/ty25-documents.ts` assigns each value to the nearest box number above it, then writes the answers TY2024 would have had. It reads W-2s, 1099-INTs, 1099-DIVs, W-2Gs, 1099-NECs (onto a sole Schedule C), Forms 1098 (box 1 interest and box 6 points to Schedule A line 8a; box 2 principal over $750,000, or $375,000 MFS, is out of scope) 1099-Rs (box 7's code and IRA/SEP/SIMPLE checkbox, box 2b's total-distribution box; the JSON's `f1099r` adds the owner, IRA type, Roth conversion and "before retirement age") and 1099-Bs (one sale each, filling the JSON's Form 8949 transactions in order; the Form 8949 category letter printed at the top says whether basis was reported, and the holding period from the dates decides the term, since one us-007 form marks a sale bought and sold in 2025 as long-term while the expected return follows the dates). A box where more than one amount lands puts the case out of scope rather than risk a misread. Any other document type, or a non-zero box that isn't modelled, puts the case out of scope. On a joint return, a W-2 or W-2G belongs to whoever's first name matches the prior-year Form 1040 (the cases share one SSN). The prior-year return also supplies the filers' SSNs (the inputs have none; the senior deduction needs one) and each dependent's relationship (same order as the inputs). Read at run time; nothing is cached.
- *Reader check.* Every W-2 and W-2G read from the PDFs matches the copy echoed in the case's expected return: 12 documents, including W-2 box 12 codes and box 13. 1099-INT box 1, 1099-DIV boxes 1a/1b, W-2 box 2 and 1099-NEC box 1 match the expected Form 1040 and Schedule C totals in every federal case. Two 1099 withholding totals differ, both explained: Social Security withholding (from the JSON) and a 1099-R the reader skips. In every case 1099-DIV boxes 1a and 1b are equal, so a swap of the two wouldn't show. Every 1099-B sale (4, in us-001, us-004 and us-007) matches the expected Form 8949's dates, proceeds and basis, and Form 1098 box 1 matches the expected Schedule A line 8a in us-001 and us-002.
- *Supporting forms that count.* Form 8889 lines 3, 5, 6, 8, 9, 11 and 12, Form 4952 lines 3, 4g, 6 and 8, Form 8582 lines 3, 10 and 11, Schedule E lines 25 and 26, Form 8995 line 2, Form 8962 lines 25, 27 and 29, and Form 8960 line 12 count toward the result like the 1040 lines (8889 line 13 reaches line 10 through Schedule 1 line 13). They're compared only when the expected return includes the form (TY2024's encode no Form 8995).
- *Results.* All 10 federal cases are in scope and match strictly: `ty25-us-001` (investment interest with the line 4g election, a 1098, a 1099-B and an ISO exercise that triggers AMT), `ty25-us-002` (casualty losses: a federally declared disaster on Schedule A line 15 and a qualified disaster loss added to the standard deduction; a nephew for EIC and the child tax credit), `ty25-us-003` (Form 8606 basis on a Roth conversion and an IRA distribution, a rollover, 1099-R codes 4 and C, the senior deduction), `ty25-us-004` (itemized deductions with Form 4952 lines given as answers, Form 8283, Form 8960 line 9b state tax, gambling income without a W-2G), `ty25-us-005`, `ty25-us-006`, `ty25-us-007`, `ty25-us-008`, `ty25-us-009` and `ty25-us-010` (a qualifying surviving spouse under 65 on disability: a code 3 pension before retirement age as line 1h wages, Schedule R, EIC and dependent care for a disabled adult son).
- *Judgment calls in the last four cases (us-002, us-003, us-004, us-010).*
  - `scha_gft.qualifiedContrCash` is treated as cash under the 60% limit (its label names no limit).
  - A person with IRA basis and an IRA 1099-R but no `f8606_di` distribution answer is treated as having rolled the distribution over (Form 8606 line 7 = $0); that's how us-003's taxpayer's $7,000 is nontaxable.
  - Dependents' relationships and the filers' SSNs come from the prior-year Form 1040, matched by row order. Checked: SSNs agree in all 10 federal cases and relationships wherever the expected return lists one.
  - Form 4952 is reported without itemizing when the § 163(d) limit alone disallows the interest (us-002's $4,000 carryforward).
  - Forms 8995/8995-A use net capital gain before the Form 4952 line 4g election (Reg. 1.199A-1(b)(3)); the earlier unsupported flag is gone.
  - Schedule R amounts come from the 2026-edition instructions (statutory, unchanged). The Form 8863 and Form 8880 limits now subtract the Schedule R credit; no case exercises that, and it wasn't checked against those worksheets.
- *Other TY2025 answers.* `f8960.additionalMods` is Form 8960 line 10 (`niitAdditionalModifications`). A spouse's student loan interest counts on a joint return (not deductible on a separate one). The business-property screener is accepted for a plain sale (`sell_business_property`, `disposition_type_sold`): the dataset has no answers for a sale's details, and the expected returns that answer it yes (us-004, us-007) file no Form 4797. A conversion to personal use or a like-kind, installment or casualty disposition stays out of scope.
- *Schedule E answers.* `scherentslist` maps property type (code 1–8), income (rents, or line 4 royalties for code 6), advertising, legal fees and the depreciation override (line 18 as given), active and material participation, `royalty_passive_portfolio`, `isQBI` and owner ("J" on a joint return checks QJV); `sche_gen` gives the real estate professional answer and Schedule E lines A/B. Out of scope: an explicit "not at risk", vehicle expenses, a property sold, personal-use days, a specified service, and a spouse's or joint property on a return that isn't joint. TY2025 dependents carry no relationship: a child of the current spouse is taken as the couple's child, and otherwise a child is assumed only when no credit turns on it.
- *Form 4952 and ISO answers.* `f4952` maps the interest paid, the prior-year carryover and the line 4g election; answers that override computed lines (4a, 4b, 4d, 4e) put the case out of scope. `f6251.stockOption`, the ISO bargain element, becomes one exercise with that spread (Form 6251 line 2i).
- *Schedule A answers.* `deduction_override` "maximize_deduction" takes the larger (us-004 notes "standard" yet its expected return itemizes the larger amount); "force_itemized" elects to itemize a smaller amount. `mfs_deduction` "spouse_itemized" zeroes a separate filer's standard deduction. `scha_gft.qualifiedContrCash` ("Qualified Contr Cash") is taken as cash under the 60% limit; its label doesn't say which limit applies, so the charity limit check still reports the return if any limit could bind. Living apart or legal separation on a separate return is accepted only when the return has no Social Security benefits, IRA deduction, EIC or dependents. Line 5a takes W-2 box 17 only, so an itemizing case with local income tax (W-2 box 19) or 1099 state withholding is put out of scope (none of the federal cases has either).
- *Known difference.* In `ty25-us-006` the filer files separately with 6 months of self-only coverage while the spouse has a family HSA. Rule 1 of the 2025 Form 8889 line 3 instructions ("use the family coverage amount if you or your spouse had an HDHP with family coverage"), and 26 U.S.C. 223(b)(5), which takes marital status from section 7703 (so it reaches a separate filer living with the spouse), put the filer on the family amount, and line 6 splits it with the spouse. So line 3 is $4,275 and line 12 is $137, where the benchmark has $2,150 and $150. Lines 9, 11 and 13 and every 1040 line agree. Those five lines are listed in `KNOWN_DIFFERENCES` and printed as "disagrees with benchmark" rather than failing the case.

`FORMS_DIR`, `TEMPLATES_DIR`, and `OUTPUT_DIR` env vars override the default `forms/`, `templates/`, and `output/` directories for any command.

---

## Troubleshooting

**`Error: PDF not found: forms/fXXXX.pdf`**
Run `npm run download` first, or use `npm run dev` which runs all phases automatically.

**`Error: No template found for fXXXX`**
Run `npm run analyze` to generate templates, or use `npm run dev` which runs all phases.

**Form has only generic numbers, not realistic data**
Re-run `npm run analyze` to regenerate templates with the latest classifier. Templates generated before XFA extraction was added won't have `labelHint` values.

**IRS download returns 403 or empty file**
A small number of IRS forms are not available as standalone PDFs (embedded in instruction booklets or require online submission). These are marked `pdfAvailable: false` in `src/registry/forms.ts` and skipped automatically.

**Calculated fields show wrong values**
Re-run `npm run analyze` to regenerate templates with the latest formula parser. Templates without `formula` or `lineNumber` fields will use faker for all values.

**Downloaded PDFs look correct but fields aren't filled**
Some IRS forms are XFA-only (no AcroForm layer). pdf-lib cannot write to these. The analyzer will report 0 fields and the filler will skip them.

**Container won't start**
Make sure Docker Desktop is running. On Apple Silicon, ensure the Docker image supports `linux/arm64` (the devcontainer Dockerfile uses `node:20-bookworm` which does).
