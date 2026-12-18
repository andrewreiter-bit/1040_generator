---
name: profile-from-english
description: Turn a plain-English description of a household ("a retired couple in Florida with Social Security, a pension and a rental") into a JSON profile spec for this 1040 generator (profiles/<name>.json), check it, preview it and explain what it does and doesn't capture. Use whenever someone asks to make, build, save or add a reusable profile or persona for a kind of taxpayer, family or return, even if they don't say "profile" or "spec". For returns to look at now (a topic or a kind of household, without saving a profile), use generate-returns instead.
---

# Profile from plain English

Turn a description of a household into a profile spec (`profiles/<name>.json`), make sure it works, and tell the person exactly what it will and won't produce. The spec format is documented in `docs/profiles.md`; read its **Fields** table if anything here is unclear.

## Steps

1. **Read the request for conditions.** Pull out filing status, children, age, state, income kinds and levels, forms or credits, itemizing, K-1s, and names. Use the vocabulary table below. Don't invent conditions the person didn't ask for. A spec with fewer conditions matches more households and finishes faster.
2. **Choose a name:** lowercase with underscores, short and descriptive (`retired_couple_fl`). Check that `profiles/<name>.json` and `profiles/factory_<name>.ts` don't exist. If one does, pick another name or ask before replacing it.
3. **Write the spec** to `profiles/<name>.json`. Include a one-sentence `description` in the person's own words.
4. **Check it** with `npm run -s profile:check -- <name> --json --fix`. This validates the spec, measures the match rate on 400 sample households, lists the most restrictive conditions, and writes a big enough `maxAttempts`.
   - **Errors:** fix the spec and check again.
   - **`ok: false` (nothing matched):** the combination is too rare. Drop or widen the least important condition (usually `state`, a narrow `age`, or an exact `children` count), say which one and why, and check again. Never quietly drop something the person stressed.
   - **A match rate under 0.2%** works but is slow. Mention it.
   - **`recommendedMaxAttempts` hits the 20,000 cap** (a rate under about 0.04%). Some households may still not be found, and previews take several seconds per seed. Offer the person the choice: keep it as is, or loosen the condition that rules out the most. Don't loosen something they stressed without asking.
   - **A check rate based on only a few matches is noisy.** If `matchRate × sample` is under 10, trust the preview's "about N% of base households match" figure more than the check's.
5. **Preview** with `npm run -s profile:preview -- <name> --seeds 10`. Read the table and confirm the households fit the description. If they don't, adjust and repeat from step 4.
6. **Report back:**
   - the file
   - how each part of the description maps to the spec, including approximations ("'high earner' → wages $200k+")
   - anything that couldn't be expressed, and why
   - the match rate and what the preview showed (AGI range, which forms appear)
   - the next commands:
     ```bash
     npm run profile:preview -- <name> --seeds 20
     npm run -s generate -- <name> --seed 101 --count 3 --format md
     npm run fill:common -- --profile <name> -y 2025 --seed 101 --merge
     ./generate_returns.sh <name> 100
     ```

## Vocabulary

The base profile is the random household (`original_random`). The percentages show how often a 2025 random household has each feature, so conditions with low percentages are the expensive ones. Several conditions multiply: "MFJ in Florida" is about 25% × 2% = 0.5%.

| The person says | Spec | Share of households |
|---|---|---|
| single | `match.filingStatus: "Single"` | |
| married, couple, joint | `"MFJ"` (only use `"MFS"` if they say "separately") | MFJ 25% |
| single parent, head of household | `"HOH"` | 23% |
| widow(er) with a child | `"QSS"` | rare |
| no kids / N kids / kids | `match.children: [0, 0]` / `[N, N]` / `[1, 6]` | |
| any dependents, including parents or relatives | `match.dependents` | |
| young / in their 30s / middle-aged | `match.age: [22, 32]` / `[30, 39]` / `[45, 60]` | |
| retired, senior, elderly | `match.age: [65, 90]`, plus `income: ["socialSecurity"]` or `["pension"]` if they mention it. A single retiree with no job: `base: "retired_single"` instead (a pension, no W-2) | 65+ 13% |
| a state ("in Florida") | `match.state: ["FL"]` | about 2% per state |
| W-2 job, salary at a level ("$150k salary") | `match.wages: [lo, hi]` (both spouses together) | |
| total income at a level | `match.agi: [lo, hi]` | |
| implied income levels | "low income" → `agi: [0, 45000]`; "modest", "working family", "side gig" → `agi: [25000, 90000]`; "comfortable" → `agi: [90000, 200000]`; "high earner", "high-earning" → `wages: [200000, 2000000]`; "wealthy" → `agi: [500000, 10000000]`. Set the level the description implies even when no number is given, and say which range you chose. Without one, households span about $30k–$500k. | |
| Social Security | `match.income: ["socialSecurity"]` | 20% |
| pension, IRA or 401(k) distribution | `income: ["pension"]` (packets include 1099-R) | 25% |
| rental property, landlord | `income: ["rental"]` (Schedule E) | 18% |
| self-employed, side business, freelancer, gig | `income: ["selfEmployment"]` (Schedule C) | 20% |
| interest / dividends | `income: ["interest"]` / `["dividends"]` | 67% each |
| stock sales, investor, capital gains | `income: ["capitalGains"]` (1099-B, 8949, Schedule D) | 25% |
| active trader, lots of trades, brokerage statements | `add.trades: [lo, hi]` (on consolidated broker statements) | |
| business with equipment, depreciation | `add.depreciation: true` (needs Schedule C: `income: ["selfEmployment"]`) | |
| unemployment | `income: ["unemployment"]` | rare |
| gambling winnings | `income: ["gambling"]` (W-2G) | 5% |
| partnership, S corporation or trust income, K-1s | `add.k1s: [lo, hi]` for up to about 8. For 10 or more, use `base: "k1_investor"` (10–25 K-1s) instead. The draws mix entity types: about 60% partnerships, 30% S corporations (an owner who works in one also gets its W-2) and 10% trusts. You can't ask for one type only; say so when the person names one. | |
| itemizes, mortgage, big charitable giving | `add.itemize: true` | 11% naturally |
| college student, tuition | `match.forms: ["f8863"]` (education credit, 1098-T) | 3% |
| daycare, child care | `forms: ["f2441"]` | 22% |
| HSA | `forms: ["f8889"]` | 10% |
| Marketplace or ACA insurance | `forms: ["f8962"]` | 9% |
| earned income credit, low-income working family | `forms: ["f1040sei"]` (Schedule EIC) | 5% |
| owes AMT, stock options | `forms: ["f6251"]` or `["f3921"]` | 4% |
| name ("the Garcia family") | `identity: { "lastName": "Garcia" }`, plus `firstName` / `spouseFirstName` if given | |
| "no X" (no kids, no business) | the zero range, or `match.withoutForms` | |

Form IDs are the file names in `forms_2025/` (Schedule A is `f1040sa`, and so on). `match.forms` means the return includes that form. `match.income` means the household has that kind of income. Prefer `income` for income, because it reads naturally and doesn't depend on which forms a packet includes.

## What can't be expressed (say so, don't approximate silently)

- **Who the person is, beyond the tax facts:** sex or gender ("mom", "dad"), children's ages ("young kids", "teenagers"), occupations. Names can suggest a gender through `identity` if the person wants. Say the rest isn't a condition.
- **How many or how big:** a number of rentals or businesses ("a couple of rentals"), or the size of a business ("small"). `income` only says the kind of income is present. Suggest `agi` or `wages` ranges if the size matters.
- **No job at all, for couples and families.** Every household from the random profile has at least one W-2, at $25,000 or more each. So "retired" couples come out at 65+ but still earning wages. Say so. For a single retiree, `base: "retired_single"` has no W-2.
- **More of something than the base profile draws:** more than two W-2s, more than three rental properties, a set number of brokerage accounts. Suggest the closest condition.
- **Exact dollar amounts** ("$83,412 salary"). Use a range around it.
- **Income the generator doesn't model:** foreign income or foreign accounts, farm income, alimony, crypto as such, household employees, prior-year carryovers on request, and amended returns. Name them as not modelled; `docs/tax-model.md` has the "Not modelled" notes.
- **State tax returns:** only federal forms are produced.
- **A specific tax year's rules:** 2025 is the main year. 2023 and 2024 are kept as regression checks (no K-1s before 2025). 2026 returns compute (`npm run -s generate -- <name> -y 2026`), but there are no 2026 PDFs until the IRS publishes the final forms.

## Example

> "A retired couple in Florida with Social Security, a pension and a rental, the Alvarez family"

```json
{
  "name": "retired_couple_fl",
  "description": "A retired couple in Florida with Social Security, a pension and a rental, the Alvarez family",
  "match": {
    "filingStatus": "MFJ",
    "age": [65, 90],
    "state": ["FL"],
    "income": ["socialSecurity", "pension", "rental"]
  },
  "identity": { "lastName": "Alvarez" }
}
```

Here `profile:check` finds no match at all: it samples up to 8,000 households, and Florida with three income types and a 65+ joint couple is too rare. Following step 4, drop `state`, which rules out about 97% on its own, and tell the person Florida couldn't be kept. Checked again, the spec matches about 0.2–0.3% of households, and `--fix` sets `maxAttempts` to about 4,500. The preview then finds a household for every seed. Report that, and also the W-2 limitation: these couples still have W-2 wages.
