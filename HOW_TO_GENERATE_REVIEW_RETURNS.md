# How to generate returns for review

This produces complete, merged sample returns (Form 1040 with every schedule, form and source document the household needs) for tax year 2025. Each one is checked for internal consistency before you hand it off. A full run takes about a minute.

All data is synthetic: names, SSNs, EINs, employers and addresses are generated. None of it belongs to a real person.

## The profiles

| Profile | What it is | Same household every run? |
|---|---|---|
| `original_random` | A **random household**: filing status, income mix, dependents and deductions all change with the seed. | Same seed, same household |
| `jordan_single` | **Consistent persona:** Jordan Taylor, single, Springfield IL. Fixed identity; income amounts vary with the seed. | Identity fixed |
| `rivera_mfj` | **Consistent persona:** the Rivera family, married filing jointly with children, Columbus OH. Fixed identity; income amounts vary with the seed. | Identity fixed |
| `retired_single` | A low-income single retiree or person on disability with a small pension, built to claim the credit for the elderly or the disabled (Schedule R). | Same seed, same household |

| `k1_investor` | The random household plus, for 2025, a large investor's paperwork. Earlier years are the plain random household. It includes:<br>• 10–25 Schedules K-1 (partnerships, S corporations and trusts), each with its statement page, plus a W-2 from each S corporation the household works in<br>• 20–60 stock trades on 1–3 brokers' consolidated statements, which also carry each account's dividends (1099-DIV) and interest (1099-INT), instead of separate 1099s<br>• depreciation on any Schedule C<br>• four quarterly estimated tax payments covering roughly what would otherwise be due (Form 1040 line 26), so the return ends with a small refund or balance due<br>Returns run about 150–250 pages, with worksheets. | Same seed, same household |

The first three are the main review set; `retired_single` is optional. `young_family` is an example JSON profile spec. To describe your own kind of household without writing code, run `npm run profile:new` (a short wizard), or see [Profiles: describing a household in JSON](docs/profiles.md). For a K-1-heavy set, use `k1_investor`. Or fill one directly with `npm run fill:k1 -- --seed 101`, which also puts the entity's cover letter in front of each K-1.

## Steps

Run everything from the project folder.

**1. One-time setup** (skip if already done):

```bash
npm install
```

**2. Start with an empty review folder**, so nothing from an earlier run gets mixed in (dated copies from earlier runs are kept):

```bash
rm -rf output/review && mkdir -p output/review
```

**3. Generate, check and collect each profile.** The number after the profile name is the *seed*. Seed 100 produces the same returns every time; use a different number to get different households.

```bash
for p in original_random jordan_single rivera_mfj retired_single; do ./generate_returns.sh $p 100 && npm run -s validate -- --profiles $p --base-seed 100 --gate 3 && cp output/${p}_20[0-9][0-9]_return.{pdf,json} output/review/; done
```

Each profile should end with `✓ all gated checks passed`. That line means the validator re-checked the same returns (same seeds) and found the forms consistent with each other and with the household's data. If a profile prints `✗`, don't send its returns; see "If something fails" below.

**4. Write the manifest for the set,** then send the folder:

```bash
npm run manifest -- output/review
```

**5. Make a dated copy to send:**

```bash
npm run stamp -- output/review
```

This copies the set to `output/<date>_review/` (for example `output/2026-12-02_review/`) and puts the date in front of every file name, so `rivera_mfj_2025_return.pdf` becomes `2026-12-02_rivera_mfj_2025_return.pdf`. A second run on the same day goes to `2026-12-02_review_v2/`, with files named `2026-12-02_v2_…`. Each answer key is updated to point at its renamed PDF, records the run (`packet.run`: date, version and the original file name), and the folder gets its own manifest. `output/review/` stays as it was.

**Send the dated folder** (upload it to Google Drive as is). There are 12 PDFs, one per profile per year, each with its answer key (see below), plus the manifest. Since the date leads every name, files from different runs sort by run, and each folder is one version of the set.

## What the reviewers will see

- **What's in each PDF.** Each file is one complete return: Form 1040, then every attached schedule and form, then the source documents (W-2s, 1099s, 1098s, 1095-A, W-2G and so on).
- **Page counts.** The PDFs run 20–80 pages because each W-2 and 1099 includes all of its copies (A, B, C, 1, 2, D), as the IRS form prints them. Reviewers can skip the duplicate copies; Copy B is the one the taxpayer files with.
- **Schedules K-1.** Some 2025 `original_random` households (about 1 in 10 with wages over $150,000) have partnership, S corporation or trust K-1s. Their packets add the K-1s, Schedule E page 2 (with continuation copies when there are more than four) and Form 7203 for S corporations. Each K-1 is followed by its supplemental statement page: § 199A information (the K-1 box reads "STMT"), box detail, the capital account and a few footnotes.
- **Years.** 2025. 2023 and 2024 are kept as regression checks, not for review; `YEARS="2023 2024 2025" ./generate_returns.sh <profile> 100` still makes them. 2026 returns can't be produced until the IRS publishes the final 2026 forms (expected December–January).
- **Blank fields.** Fields the household has no data for are left blank on purpose, rather than filled with placeholder numbers.
- **Known limitations.** [Tax model and field maps](docs/tax-model.md) lists what isn't modelled; look for the "Not modelled" notes in each section. For a review, the main ones are:
  - Schedule 1-A tips use W-2 box 7. The five tipped-occupation names are illustrative, not from Treasury's official list.
  - On Schedule C, vehicle loan interest goes on line 16b and personal property tax on line 23, as the Schedule C instructions direct (some tax software puts both on line 9).

## Answer key (`<packet>.json`)

Every merged packet gets a JSON answer key with the same name beside it, so test and data-science teams can score extraction without reading the PDFs. It contains:

- **`packet`:**
  - the file name, page count, tax year and profile
  - the seeds and git commit, which together reproduce it exactly
- **`flags`:**
  - `taxConsistent`: `false` for the `fill:Npg` page-tier packets, whose W-2 and 1099 amounts come from separate made-up payers and don't flow to the 1040. Use those for volume and layout testing only.
  - `itemizedForced`: `true` when made with `FORCE_ITEMIZE=1`.
  - `copies`: `"all"`, or `"B"` when made with Copy B only (see below).
  - `errors`: the number of labelled errors injected (see below).
  - `scan`: the scan preset, or `null` for a normal packet (see below).
- **`households`:**
  - the household's input data
  - for tax-consistent packets, the full computed return, plus a `summary` of the key 1040 lines (AGI, taxable income, total tax, refund or amount owed)
- **`documents`,** in packet order, each with:
  - the form, title and page range (1-based, in the merged PDF)
  - every filled field (checkboxes only when checked), with:
    - `key`: the project's name for the line, such as `line11`, when the form has a field map
    - `line`, `label` and `value`
    - `page`: the page in the merged PDF
    - `rect`: `[x0, y0, x1, y1]` in PDF points, origin bottom-left; `pageSizes` gives each page's size in the same units
  - for a K-1, its `statements`: each with its packet `page`, and every line's amount or text, plus where it goes on the return (`flowsTo`) or `informational: true`
  - with worksheets (see below), the `worksheets` behind Form 1040, Schedule 1 and Schedule 8812, with the same line detail plus `from` (where a value is taken from); and at the top level, `returnSummary` (its page and sections)

Notes:

- **Comb-box fields.** SSNs, EINs and account numbers in comb boxes are stored without separators, but the PDF prints them one digit per box, so a plain text extract shows spaces between the digits.
- **No answer key:** add `--no-answer-key` to a `fill` command.

## Manifest (`manifest.csv`, `manifest.jsonl`)

The manifest lists every packet in a folder, one row each, so a set can be filtered (for example "every 2025 packet with Schedule C") and regenerated later:

- **Columns:**
  - which packet: file, answer-key file, generation time, git commit, profile, tax year and seeds
  - its flags: `taxConsistent` and `itemizedForced`, and `copies`, `errors` and `scan` (`errors` lists the injected error types, `scan` the scan preset), `k1Count` and `k1StatementPages`, and `worksheetPages` (the last column)
  - its size: page count, file size and number of documents
  - its forms, in packet order (`;`-separated)
  - its key 1040 numbers: filing status, AGI, taxable income, total tax, and refund or amount owed (blank for page-tier packets)
- **The `.jsonl` version** has the same rows plus a count for each form.
- **Automatic.** Every `fill` run that merges a packet adds its row to `output/manifest.csv` and `output/manifest.jsonl`. Clearing `output/` (step 2) starts a new manifest.
- **Rebuilding.** `npm run manifest -- <folder>` writes a fresh manifest from the answer keys in any folder. That's how step 4 makes one for just the review set.
- **Blank profile.** The profile column is filled when the packet comes from `generate_returns.sh`, and blank when `fill` is run directly.
- **Skipping it.** Add `--no-manifest` to a `fill` command.

## Packets by page count

The page tiers build one large packet for one taxpayer, sized by page count, for volume and layout testing. They fill many copies of the same forms with made-up payers, so the amounts don't flow through to the 1040: use them to test how a system handles long packets, not to check tax math (their answer keys say `taxConsistent: false`).

| Command | Packet | What's in it |
|---|---|---|
| `npm run fill:10pg` | `return_10pg_child.pdf` | 1040, Schedules 1, 3 and 8812, a W-2, a 1099-INT |
| `npm run fill:10pg:hsa` | `return_10pg_hsa.pdf` | 1040, Schedules 1 and 3, Form 8889, two W-2s, a 1099-INT |
| `npm run fill:50pg` | `return_50pg.pdf` | the main schedules (A–E, SE), Forms 4562, 8582, 8949, 8959, 8960, 8995, 6251, W-2s, 1098, 1099s |
| `npm run fill:100pg` | `return_100pg.pdf` | adds Forms 1116, 4797, 4952, 8283, 8938, five K-1s, ten Forms 8949 |
| `npm run fill:500pg` | `return_500pg.pdf` | 80 Forms 8949, 30 K-1s, 65 1099s |
| `npm run fill:1000pg` | `return_1000pg.pdf` | 150 Forms 8949, Forms 5471, 8621, 8865, 50 K-1s |
| `npm run fill:2000pg` | `return_2000pg.pdf` | 350 Forms 8949, Form 3520, 100 K-1s, 250 1099s |

**Page counts.** The name is the size with Copy B only. By default every information return (W-2, 1099, 1098) keeps all its copies, so a packet runs about two and a half times its name (`fill:10pg` is 25 pages, `fill:50pg` 101). Add `--copies B` to get close to the name (9 and 41 pages).

**All tiers for one taxpayer.** `fill:all-tiers` runs every tier in turn, passing along whatever you add after `--`. Give it a profile and seed so every tier is the same household:

```bash
npm run fill:all-tiers -- --profile rivera_mfj --seed 100 --copies B
```

This writes the seven packets (with their answer keys) to `output/`. The 1000- and 2000-page tiers take several minutes each.

**All tiers for each taxpayer.** The tiers use the same file names every run, so move each taxpayer's packets into a folder of their own before the next one:

```bash
rm -rf output/tiers && mkdir -p output/tiers
```

```bash
for p in original_random jordan_single rivera_mfj retired_single; do npm run -s fill:all-tiers -- --profile $p --seed 100 --copies B && mkdir -p output/tiers/$p && mv output/return_*pg*.{pdf,json} output/tiers/$p/ && npm run -s manifest -- output/tiers/$p; done
```

Each taxpayer's folder, such as `output/tiers/rivera_mfj/`, ends up with the seven packets, their answer keys and a manifest. Then make a dated copy to send:

```bash
npm run stamp -- output/tiers --name page_tiers
```

This writes `output/<date>_page_tiers/`, with a folder per taxpayer. The file names get the date and the taxpayer, for example `2026-12-02_rivera_mfj_return_50pg.pdf`, so a file shared on its own still says whose it is.

Leave out `--copies B` for the full-copy packets. A single tier works the same way, for example `npm run fill:500pg -- --profile jordan_single --seed 100`. Without `--profile` the tiers use a random household; without `--seed` a different one each run. The tiers don't take `--errors` or `--worksheets`; they do take `--scan`.

## Returns with Schedule A (itemized)

Only about 1 in 7 households itemizes, so most returns have no Schedule A. To get a set where **every** return itemizes and includes Schedule A, put `FORCE_ITEMIZE=1` in front of the same commands. The files are named `…_itemized_return.pdf`, so they don't overwrite the standard set.

```bash
for p in original_random jordan_single rivera_mfj; do FORCE_ITEMIZE=1 ./generate_returns.sh $p 100 && FORCE_ITEMIZE=1 npm run -s validate -- --profiles $p --base-seed 100 --gate 3 && cp output/${p}_*_itemized_return.{pdf,json} output/review/; done
```

Notes:

- **Same households.** Each one is the same as in the normal set (same seed): same people, wages and dependents. A household that took the standard deduction gets Schedule A detail (state and local taxes, mortgage interest and gifts to charity) totalling 1.15–1.8 times its standard deduction, so itemizing is the right choice. The validator checks those returns the same way.
- **Schedule A–related forms.** Because these households now itemize, some also get the related forms that come with itemizing, such as Form 4952 for investment interest, Form 8283 for noncash gifts and Form 4684 for disaster losses.
- **`retired_single` is left out.** A small-pension retiree wouldn't itemize, so the switch has no effect on that profile.
- **Without the generator script,** `npm run fill:common:itemized` fills the same forms as `npm run fill:common` with itemizing switched on. `fill:common` itself is unchanged.

## Copy B only

The IRS PDFs for W-2s, 1099s and 1098s hold every copy of the form (Copy A for the IRS, Copy 1 for the state, Copy B for the taxpayer, Copies C, 2 and D) plus cover and instruction pages, so a W-2 adds 11 pages to a packet. A real return carries only Copy B. Put `COPIES=B` in front of the commands to keep just that page of each one. The files are named `…_copyB_return.pdf`.

```bash
for p in original_random jordan_single rivera_mfj retired_single; do COPIES=B ./generate_returns.sh $p 100 && npm run -s validate -- --profiles $p --base-seed 100 --gate 3 && cp output/${p}_20[0-9][0-9]_copyB_return.{pdf,json} output/review/; done
```

Notes:

- **Same returns, fewer pages.** The households and every number are the same as the normal set; only the extra copies are gone. A typical 2025 packet goes from about 65 pages to about 23.
- **The answer key follows.** Page ranges and field pages match the shorter packet, and each W-2 or 1099 lists only its Copy B fields.
- **Untouched forms.** The 1040, its schedules and forms, Form 1095-A, K-1s and Form W-4 have no copies and are kept whole.
- **Combining.** It works with `FORCE_ITEMIZE=1` (files named `…_itemized_copyB_return.pdf`) and with any `fill` command: add `--copies B`, for example `npm run fill:common -- --merge --copies B` or `npm run fill:100pg -- --copies B`. The page tiers then come out shorter than their names.

## Returns with labelled errors

To test whether a tool catches mistakes, put `ERRORS=2` in front of the commands. Each return then gets two deliberate errors of different types, and its answer key says exactly what is wrong. The files are named `…_errors_return.pdf`.

```bash
for p in original_random jordan_single rivera_mfj retired_single; do ERRORS=2 ./generate_returns.sh $p 100 && cp output/${p}_20[0-9][0-9]_errors_return.{pdf,json} output/review/; done
```

The validator is left out on purpose: it checks that a return is correct, and these aren't.

**Error types:**

| Type | What's wrong in the packet |
|---|---|
| `math` | A Form 1040 total (line 9, 11, 15, 22, 24 or 33) is off by a round amount such as 90 or 1,000, so it no longer matches the lines it's figured from |
| `transposition` | Two neighbouring digits are swapped in a 1040 amount copied from a source document or schedule (line 1a, 2b, 3b, 12, 16 or 25a) |
| `source-mismatch` | A W-2 box 1 or 2, 1099-INT box 1, 1099-DIV box 1a or 1099-R box 1 or 2a is 5–25% off from what the 1040 was prepared from, on every copy |
| `ssn-mismatch` | The recipient's SSN on a W-2 or 1099 has one wrong digit, on every copy |
| `missing-document` | A W-2, 1099, 1098 or 1095-A whose amounts are on the 1040 is left out |
| `missing-schedule` | A schedule or form the 1040 relies on, such as Schedule B or Schedule 8812, is left out |

**In the answer key:**

- **`errors`** lists each error with its id (`E1`, `E2`, …), type, document, line, the correct value (`expected`), the printed value (`actual`), a description and the packet pages it's on. A left-out document has `inPacket: false` and `removedAmounts`, the amounts it would have shown.
- **Affected fields** carry `error` (the id) and `expected`; their `value` is what's printed.
- **`households[].return`** is still the correct return.

Notes:

- **Choosing types.** `ERRORS=math,ssn-mismatch` injects exactly those. A type that has nowhere to go (for example `ssn-mismatch` with no W-2 or 1099) is skipped with a warning.
- **Same seed, same errors.** To get different errors on the same households, add `ERROR_SEED=5`, or `--error-seed 5` on a `fill` command.
- **Combining.** It works with `COPIES=B` (files named `…_copyB_errors_return.pdf`) and `FORCE_ITEMIZE=1`, and with `fill` directly, for example `npm run fill:common -- --merge --errors 2`. It can't be used with the `--same-taxpayer` page tiers, which aren't tax-consistent to begin with.

## Scan-like returns

To test extraction on returns that look scanned rather than printed from software, put `SCAN=office` in front of the commands. Every page of the packet is turned into an image, then tilted, shifted, softened, speckled and compressed. The files are named `…_scan-office_return.pdf`.

```bash
for p in original_random jordan_single rivera_mfj retired_single; do SCAN=office ./generate_returns.sh $p 100 && cp output/${p}_20[0-9][0-9]_scan-office_return.{pdf,json} output/review/; done
```

The validator isn't needed here, because the returns are the same as the normal set.

| Preset | Looks like | Size per page |
|---|---|---|
| `light` | a clean colour scan: 200 dpi, tilted up to 0.4°, faint noise | about 0.3–0.5 MB |
| `office` | an office copier scan: 150 dpi grayscale, tilted up to 1.2°, soft focus, grey paper, JPEG | about 0.2 MB |
| `fax` | a fax: 200 dpi black-and-white, tilted up to 2°, speckles | under 0.1 MB |

Notes:

- **No text layer.** The scanned packet is images only, so a tool has to read it with OCR.
- **The answer key follows the tilt.** Each field's `rect` is where it lands on the tilted, shifted page, and `rectUnscanned` is where it was before. `packet.scan` gives the preset, resolution and each page's tilt and shift.
- **Same seed, same scan.** The tilt and noise come from the packet's seed, so a run can be repeated exactly.
- **Needs Python.** It needs python3 with pypdfium2, Pillow and numpy, which this machine has. Set `PYTHON` to use another interpreter.
- **Combining.** It works with `COPIES=B`, `ERRORS=2` and `FORCE_ITEMIZE=1`, and with any `fill` command that merges, for example `npm run fill:100pg -- --scan fax`. Scanning takes about 20 seconds for a 65-page packet.

## Worksheets and the return summary

Tax software prints its computation worksheets with the return, a summary page in front, and filing instructions and Form 8879 ahead of everything. Add `WORKSHEETS=1` in front of the commands, or `--worksheets` to a `fill` command, to include them. The `k1_investor` profile and `npm run fill:k1` include them by default.

| Page | Where | Ties to |
|---|---|---|
| Filing instructions: the result, how the refund arrives (direct deposit to the account on the return) or how and by when to pay, signing Form 8879, record keeping | first page of the packet | Form 1040 lines 11, 24, 35a / 37 |
| Income documents received: every W-2, 1099, SSA-1099, W-2G, broker statement, K-1 and 1095-A, with payer, recipient, main amount, withholding and where it's reported | after the filing instructions | the forms listed |
| Form 8879, IRS e-file Signature Authorization: names and SSNs, lines 1–5 in whole dollars, the taxpayer's (and spouse's) PIN entered by the preparer, the preparer's EFIN and PIN (all synthetic) | after the document list, before the return summary | lines 1–5 = Form 1040 lines 11, 24, 25a + 25b, 35a, 37 |
| Federal return summary: filing information, income, deductions, tax and payments, the result, the effective rate | in front of Form 1040 | the Form 1040 lines it lists |
| Qualified Dividends and Capital Gain Tax Worksheet (lines 1–25) | behind Form 1040, when it's used | line 25 = Form 1040 line 16 |
| Social Security Benefits Worksheet (lines 1–18) | behind Form 1040, with benefits | line 1 = line 6a, line 18 = line 6b |
| IRA Deduction Worksheet (lines 1a–13, a column per spouse on a joint return) | behind Schedule 1 | line 13 = Schedule 1 line 20 |
| Student Loan Interest Deduction Worksheet (lines 1–9) | behind Schedule 1 | line 9 = Schedule 1 line 21; drawn from 2025 for about a quarter of households where someone is under 45 (Form 1098-E in the income documents list) |
| Credit Limit Worksheet A (lines 1–3) | behind Schedule 8812 | line 3 = Schedule 8812 line 13 |
| Federal Carryover Worksheet: amounts carried to next year (capital loss, passive losses by activity, QBI loss, investment interest, adoption credit), with the Capital Loss Carryover Worksheet (lines 1–13) when there's a capital loss carryover | behind Form 1040, last; only when something carries over | each line says where it goes next year, e.g. 2026 Schedule D line 14, Form 8582 line 1c |
| Form 8949 attached statement: every transaction by box, with box totals | behind Form 8949, when a box has more than 3 rows (Form 8949 then shows one "See attached statement" row per box) | each box's total = its Schedule D line (1b, 2, 3, 8b, 9, 10) |
| Depreciation and amortization report: assets, date placed in service, cost, method and life, prior, current and accumulated depreciation | behind Schedule E (one per rental) and each Schedule C | current total = Schedule E line 18 / Schedule C line 13 |

Every amount comes from the same calculation as the forms, so each worksheet ties out. Under a line, a small note shows where its value comes from and, after "»", where it goes. A packet with worksheets opens with the filing instructions, the document list and Form 8879, then the return summary and Form 1040. In the answer key, Form 8879 is the first document, and its `frontMatter` lists the instructions and document list with their pages. Each worksheet line has its line number, amount, where it comes from on the return (`from`), and, for the result line, where it goes (`flowsTo`). **Consolidated broker statements.** In the `k1_investor` profile, or with `add.trades` in a profile spec, each broker reports its trades on one consolidated statement (`f1099bc` in the answer key), not a Form 1099-B per sale. The statement has a summary by category (short- or long-term, basis reported or not), then each trade with its 1099-B boxes (1a–1g) and where it's reported: Schedule D line 1a/8a, or a Form 8949 box. These are always produced for such trades, with or without worksheets.

The page-tier presets (`fill:Npg`) never get worksheets, because their forms aren't tax-consistent. `WORKSHEETS=0` turns them off, including for `k1_investor`.

## Options

- **Different households:** change the seed, for example `./generate_returns.sh original_random 250`, and use the same number in the `validate` command.
- **One year, or without the generator:** `fill` takes the profile directly, for example `npm run fill:common -- --profile rivera_mfj -y 2024 --seed 102 --merge --clean --merge-name rivera_2024.pdf`. It reads that year's forms from `forms_2024/` and `templates_2024/` in place. The generator gives each year a fixed seed, base + (year − 2022): +1 for 2023, +2 for 2024, +3 for 2025. So seed 102 is the 2024 return of the seed-100 set, and the 2025 return is always seed 103.
- **More than one set:** run step 3 with several seeds, such as 100, 200 and 300. Copy each set into its own folder before the next run, since each run overwrites the files of the same name.

## If something fails

- **`Error: Missing year folder 'forms_2025'`**: the installed IRS forms are missing from the project folder. Ask whoever set up the project.
- **A `✗` from the validator:** the output names the failing check. Don't send those returns. Either try another seed, or save the output and pass it to the project's maintainer.
- **`git status` shows `src/faker/factory.ts` as changed:** that was left by the generator before it took `--profile` (it used to copy the profile over that file). Run `git checkout -- src/faker/factory.ts` once.
