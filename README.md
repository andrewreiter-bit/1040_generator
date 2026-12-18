# 1040 Form Builder

A Node.js/TypeScript application that downloads IRS tax forms, analyzes their fields, and fills them with realistic fake data for testing, development, and dataset generation.

Covers **173 IRS and SSA forms** across 14 categories — from core 1040 returns to W-2s, 1099s, business returns, international filings, and payroll forms. Generated PDFs contain semantically correct data: names in name fields, SSNs in SSN fields, addresses in address fields, and calculated totals that satisfy IRS line formulas.

---

> **Generating returns for review?** See [HOW_TO_GENERATE_REVIEW_RETURNS.md](HOW_TO_GENERATE_REVIEW_RETURNS.md).

## Table of Contents

- [Documentation](#documentation)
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
- [Output Files](#output-files)
- [Troubleshooting](#troubleshooting)

---

## Documentation

| Guide | What's in it |
|---|---|
| [The app](docs/ui.md) | Generate returns and page tiers, review packets beside their answer keys, and build profiles with checkboxes, in your browser without the command line: copy-and-paste setup for a Mac or PC, the options, and where the files go |
| [Using your own AI agent](AGENTS.md) | Codex or Claude Code in a clone of this repo: ask for test returns in plain English ("two returns with a PTP sale, as markdown"). The `generate-returns` and `profile-from-english` skills run `npm run -s generate`, which computes returns as JSON or markdown without PDFs, finds households with a feature (`--topic`) and prints the command that fills the packet |
| [How to generate returns for review](HOW_TO_GENERATE_REVIEW_RETURNS.md) | Step-by-step: the profiles, generating and checking a review set, the answer key and manifest, and packet options (itemized, Copy B, labelled errors, scan-like, K-1s) |
| [Profiles: describing a household in JSON](docs/profiles.md) | Build your own profile without code: the `npm run profile:new` wizard, describing it in plain English in Claude Code, the JSON spec format, `profile:check` and `profile:preview`, and tips |
| [Workpapers for a generated return](docs/workpaper.md) | Prototype: `npm run workpaper:profile` turns a return into a profile for the Tax Workpaper Builder skill, which builds the client documents and an Excel tie-out workpaper for the same household; `--compare` checks its lines against ours; `--plant` puts issues in the client documents, listed with the return's `--errors` in one combined answer key; `npm run workpaper:return` goes the other way, filing the return a skill-built client packet supports |
| [Reference lines for a document reader](docs/reference-lines.md) | `npm run reference-lines` writes the values a packet prints, with their lines, anchors and pages, in the document reader evaluation's reference-lines format, so a reader can be scored on synthetic packets |
| [Entity returns: Forms 1120-S and 1065](docs/entity-returns.md) | `npm run fill:1120s` and `npm run fill:1065` write the 1120-S or 1065 for each S corporation or partnership behind a household's K-1s, with every owner's K-1, built so the household's K-1 prints as it does on its 1040 |
| [How the generator works](docs/how-it-works.md) | The download, analyze and fill pipeline, formula resolution, project structure, supported forms and the template format |
| [Tax model and field maps](docs/tax-model.md) | How each part of the return is figured and mapped, what profiles draw, Schedules K-1, year-specific PDFs, tax year 2026, and what isn't modelled |
| [Tests and checks](docs/testing.md) | `npm test` and CI, the validator (`npm run validate`) and the TaxCalcBench answer key |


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
| `npm run ui` | Open the app in your browser (see [docs/ui.md](docs/ui.md)); `ui:dev` for hot reload |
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
| `npm run profile:new` | A short question-and-answer wizard that writes a JSON profile spec (`profiles/<name>.json`) and previews it |
| `npm run profile:check -- <name>` | Validate a spec, measure how often households match, and (`--fix`) set `maxAttempts` |
| `npm run profile:preview -- <name>` | Show what a profile produces (20 households: status, children, income, tax, forms) before generating packets |
| `npm run manifest -- <folder>` | Rebuild `manifest.csv` / `manifest.jsonl` from the packet answer keys in a folder |
| `npm run reference-lines -- <key .json>` | Write the packet's printed values as reference lines for a document reader evaluation; `--short` for the main lines only (see [docs/reference-lines.md](docs/reference-lines.md)) |
| `npm run fill:1120s -- --profile <p> --seed <n> [--errors n]` | Form 1120-S packets for the household's S corporations, with Schedules L, M-1, M-2, Form 1125-E, Form 1125-A for product businesses, Form 4562 for property placed in service during the year, Schedule D for capital gains and Form 8825 (with Schedule A for other deductions, and Form 4797 for furnishings or a building sold) for rental corporations, optionally with planted errors (see [docs/entity-returns.md](docs/entity-returns.md)) |
| `npm run fill:1065 -- --profile <p> --seed <n> [--errors n]` | Form 1065 packets for the household's partnerships, with Schedules L, M-1, M-2, the Analysis of Net Income, Schedules M-3 and C for $10 million of assets (with Form 8916-A from $50 million), Form 1125-A for product businesses, Form 4562 for property placed in service during the year, Schedule D for capital gains, Schedules K-2 and K-3 for foreign taxes and Form 8825 (with Schedule A for other deductions, and Form 4797 for furnishings or a building sold) for rental partnerships, optionally with planted errors (see [docs/entity-returns.md](docs/entity-returns.md)) |
| `npm run stamp -- <folder>` | Copy a finished set to `output/<date>_<folder>/` with the date (and a version on reruns) in every file name, ready to upload |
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
| `--worksheets` | off (on for `k1_investor`; `$WORKSHEETS`) | Add what tax software prints with a return. Filing instructions, an income-document list and Form 8879 go first; a federal return summary goes in front of Form 1040; computation, carryover and depreciation worksheets go behind the forms they support; and Form 8949 uses summary form with its attached statement when a box is crowded. See *Worksheets and the return summary* in the review how-to. |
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

## Output Files

Filled PDFs are written to `/output/` with the naming convention:

```text
{formId}_seed{seed}.pdf            # single submission
{formId}_seed{seed}_{index}.pdf    # batch submission (--count > 1)
merged_{timestamp}.pdf             # merged bundle (--merge)
```

The PDFs are **flattened** — form fields are rendered into the page content so values are visible in any PDF viewer without interactive form support.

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
