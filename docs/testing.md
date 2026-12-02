# Tests and checks

Four ways the project checks itself: the automated tests and CI, the validator (`npm run validate`), which fills whole returns and checks them form against form, an external answer key (TaxCalcBench), and a 2026 cross-check against the IRS Tax Withholding Estimator's test scenarios. For how the return is figured, see [Tax model and field maps](tax-model.md).

## Tests and CI

`npm test` runs Node's built-in test runner (`node:test`, through `ts-node`, so nothing extra to install):

- **Unit tests** (`tests/unit/`, about 3 seconds, no PDFs needed):
  - **Engine arithmetic.** For every profile, 2023–2026 and 15 seeds, the Form 1040 adds up: line 11 = 9 − 10, line 15 = 11 − 12e − 12f − 13 − 13b, line 22 = 18 − 21, line 24 = 22 + 23, and the refund or amount owed is line 33 − 24.
  - **Reproducibility.** The same seed gives the same household and return.
  - **Snapshot.** The key 1040 lines for each profile, year and seeds 100–103 must match `tests/golden/engine-summary.json`. After an intended change to the engine or a profile, run `UPDATE_GOLDEN=1 npm test` and review that file's diff.
  - **Packet options:** `--copies`, `--errors` and `--scan` parsing, the scan geometry, the manifest (including upgrading an older header) and the profile loader.
- **Packet tests** (`tests/packets/`, about 30 seconds): fill real 2025 packets and check the answer key against the PDF, `--copies B`, `--errors`, `--scan fax` and the validator. They need `forms_2025/` and `templates_2025/`, which aren't in git, so they skip themselves without them. The scan test also skips without python3, pypdfium2, Pillow and numpy.

**CI** (`.github/workflows/ci.yml`) runs `npm run typecheck` and `npm test` on every pull request and push to `main`, on Node 22. Because the IRS forms aren't in git, CI runs the unit tests and skips the packet tests; run `npm test` locally before a PR that touches filling or the packet options.

## Consistency checks

`npm run validate` fills the common form set straight from the `forms_<year>` / `templates_<year>` snapshots (it does not touch `forms/`, `templates/`, or `src/faker/factory.ts`) and prints per-form metrics plus checks such as "exactly one filing status", "W-2 box 1 = 1040 line 1a", and "no text in numeric fields". Each check is tagged with the fix-plan phase that owns it; the command exits non-zero only for failing checks at or below `--gate` (default `1`).

```bash
npm run validate
npm run validate -- --profiles rivera_mfj --years 2025 --keep   # keep the filled PDFs
npm run validate -- --gate 2 --json report.json
```

## 2026 cross-check (IRS Tax Withholding Estimator)

`npm run twe-check` runs the 2026 UAT scenarios of the IRS [Tax Withholding Estimator](https://github.com/IRS-Public/tax-withholding-estimator) through `computeReturn` and compares the annual computation: adjustments, AGI, deductions (with Schedule 1-A: senior, tips, overtime, car loan interest), QBI, taxable income, tax, child and other dependent credits, EITC, additional CTC, SE tax, Additional Medicare Tax, NIIT and total tax. It's the only independent check of the 2026 numbers until the IRS posts final forms. The withholding, refund and W-4 rows aren't compared; they depend on projected paychecks.

The scenarios are one CSV (public domain, CC0). It isn't in the repo; fetch it, pinned to the commit checked, into `cache/`:

```bash
mkdir -p cache/twe && curl -sL -o cache/twe/twe-uat-split-withholdings-2026-04-30.csv https://raw.githubusercontent.com/IRS-Public/tax-withholding-estimator/31e040b58d57c68d17309f8c1942969d2dae93b4/src/test/resources/csv/twe-uat-split-withholdings-2026-04-30.csv
```

```bash
npm run twe-check
```

`--verbose` prints every compared line; `--scenario 17` limits the run (scenario numbers repeat across the sheet's sections, so one number can match several). The adapter (`src/answerkey/twe.ts`) turns each column into a household: jobs into W-2s (401(k) deferrals projected for the year and taken out of box 1; tips and overtime on the W-2, with the deductible overtime premium one third of overtime pay at time-and-a-half or one quarter at double time, as the estimator does), pension "jobs" into Forms 1099-R, Social Security as the monthly benefit for the months received, self-employment as a Schedule C, and children from their ages. Its "Net pre-tax income" is checked against ours, so a mapping gap shows up apart from an engine difference. Inputs the model doesn't take are reported as out of scope with the reason: no valid SSN, credits entered as dollar amounts (adoption, education, AMT, foreign tax), rents, royalties and S corporation income, mortgage insurance premiums, alimony, moving expenses, HSA contributions, and EITC child counts that don't match the children's ages.

At the pinned commit: 86 scenarios, 45 match within $2, 2 differ, 39 out of scope. The two differences are on the estimator's side:

- *EITC $6 (Head of Household, wages only).* The estimator phases the credit out from actual earned income; the EIC Table (and this engine) uses the middle of the $50 row.
- *NIIT $456 (MFJ, salary, pension).* The estimator counts pension income as net investment income; a qualified-plan pension is excluded (§ 1411(c)(5)).

The first run found a real error: the Social Security Benefits Worksheet's line 10 was $6,000 / $9,000 joint instead of $9,000 / $12,000 (§ 86(c)), which taxed too much of the benefits in the band between the two base amounts. It applied to every year; none of the TaxCalcBench cases or review-set households fall in that band.

## External answer key (TaxCalcBench)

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
