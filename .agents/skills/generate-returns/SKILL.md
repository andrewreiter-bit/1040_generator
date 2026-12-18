---
name: generate-returns
description: Generate synthetic Form 1040 test returns from this repo for a topic or kind of household ("a return with a PTP sale", "three HOH returns with EIC", "a K-1 investor with unrecaptured § 1250 gain"), show their lines as JSON or markdown, explain a line, and fill the PDF packet when asked. Use whenever someone wants test returns, test cases, sample returns or tax scenarios from the generator, or asks what a generated return shows on a line, even if they don't name a command. For saving a reusable household profile, use profile-from-english instead.
---

# Generate returns

`npm run -s generate` computes returns without filling PDFs. It prints JSON (or markdown) on stdout and messages on stderr. Always pass `-s`, so npm's own banner stays out of the output. Run every command from the repository root.

Each household comes from a profile and a seed. The same profile, seed and year always give the same household, so a seed is how you refer to a return later. Everything is synthetic: names, SSNs, EINs and amounts are made up. Never put real people's data into a spec.

## Steps

1. **Pick the households.** Use the first of these that fits the request:
   - **A topic** (a specific feature such as a PTP sale or a self-rental): `--topic`. Run `npm run -s generate -- --topics` for the list. Most K-1 topics need the `k1_investor` profile.
     ```bash
     npm run -s generate -- k1_investor --topic ptpSale,unrecaptured1250 --count 2
     ```
   - **A kind of household** (filing status, children, state, income kinds, forms): an inline spec. The fields are in `docs/profiles.md` (**Fields**), and the plain-English vocabulary is in `.claude/skills/profile-from-english/SKILL.md`.
     ```bash
     npm run -s generate -- --spec '{"match":{"filingStatus":"HOH","forms":["f1040sei"]}}' --count 3
     ```
     `match.forms` takes form IDs such as `f4797`, `f8582`, `f6251` or `f8960`. With `"base": "k1_investor"`, a spec draws from the K-1 households.
   - **A profile that already exists:** `npm run -s generate -- <name>`. The names are the files in `profiles/`: `original_random`, `young_family`, `k1_investor`, `retired_single`, `jordan_single` and `rivera_mfj`.
2. **Run it.** Use `--count N` for more households and `--seed S` for the first seed (default 1). Add `--format md` when the person wants markdown. Add `--year 2024` or `--year 2023` only when asked: 2025 is the default and the main year.
3. **Read the result.**
   - Each household has `seed`, `household` (who they are) and `summary`, the main Form 1040 lines: `wages` is line 1a, `agi` line 11, `deduction` line 12, `qbiDeduction` line 13a, `additionalDeductions` line 13b, `taxableIncome` line 15, `totalTax` line 24, and `refund` or `amountOwed`.
   - It also has `forms` (each form in the packet, with a count when there's more than one), `topics` (the features the household has) and `outsideModel` (anything the engine can't compute).
   - `search` says how many seeds a `--topic` run tried. When it found fewer than asked, its `note` says what to try next.
4. **Explain a line.** When asked how a line was figured, rerun that one household with `--full` and read `return`:
   - `return.capital`: Schedule D, Form 8949 and Form 4797;
   - `return.scheduleE` and `return.form8582`: rentals, K-1s and passive losses;
   - `return.k1`: each K-1's lines.

   `--full` is large (a K-1 investor runs to hundreds of KB), so use it for one household at a time. `docs/tax-model.md` explains the rules the engine follows.
5. **PDFs, only when asked.** Each household's `fill` field is the exact command. It writes the merged packet and an answer key (`<packet>.json`, the same `summary` plus every field filled) to `output/`. A spec has to be saved as `profiles/<name>.json` before it can be filled; the profile-from-english skill covers that.
   - A K-1 investor packet takes a minute or two. Run several seeds in one go with `--count N` on `fill:common`.
   - 2026 returns compute, but there are no 2026 PDFs until the IRS publishes the final forms.
   - 2023 and 2024 PDFs need the `forms_<year>/` and `templates_<year>/` folders, which aren't in git. Their returns compute without them.
6. **Report:**
   - which profile, spec or topic you used and why, and any part of the request it couldn't express;
   - the seeds;
   - the key lines in a table;
   - anything listed in `outsideModel`;
   - the command to reproduce the result.

   Don't paste the whole JSON unless asked.

## What it can't do

- **State returns:** only federal forms are produced.
- **Exact amounts or a hand-built household:** spec conditions are ranges. To get a given amount, find a seed close to it.
- **Topics the engine doesn't model:** foreign income, farm income, alimony, crypto as such, household employees and amended returns, among others. `docs/tax-model.md` has a *Not modelled* note for each area. Say so rather than approximating.
- **Changing the engine:** a wrong line is a bug to report, with the profile, seed, year and line. Don't edit the code to make a result match unless the person asks.
