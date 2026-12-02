# Profiles: describing a household in JSON

A profile decides what kind of household a return is built for. The built-in profiles are TypeScript files (`profiles/factory_*.ts`). To describe a new kind of household without writing code, put a JSON **profile spec** in `profiles/<name>.json`. The easiest way is the wizard:

```bash
npm run profile:new
```

It asks a few questions, writes the spec and previews it (see [The wizard](#the-wizard) below). Or build one with checkboxes on the app's **Profiles** screen (`npm run ui`; see [the app](ui.md#profiles)), which checks and previews as you go. A spec works everywhere a profile name does:

```bash
npm run profile:preview -- young_family                 # see what it produces
npm run fill:common -- --profile young_family -y 2025 --seed 101 --merge
./generate_returns.sh young_family 100                  # 2023–2025 returns
npm run validate -- --profiles young_family --base-seed 100
```

## How a spec builds a household

1. **Pick.** Households are drawn from a base profile (by default the random one), and the first that matches `match` is kept. Each is already a consistent household, so every return ties out.
2. **Adjust.** Fields that are safe to change afterwards are overridden (`identity`, currently names).
3. **Add.** Add-ons are layered on (`add`: itemizing, Schedules K-1). Each draws from its own seeded stream, so nothing else in the household changes.

The same seed always gives the same household. The answer key and manifest record the seed you asked for, so `--profile <name> --seed <n>` reproduces it.

## Example

```json
{
  "name": "young_family",
  "description": "A married couple filing jointly in their 30s with two or three children and a W-2 income of $90,000–$200,000; they itemize.",
  "match": {
    "filingStatus": "MFJ",
    "children": [2, 3],
    "age": [28, 42],
    "wages": [90000, 200000]
  },
  "identity": { "lastName": "Nguyen" },
  "add": { "itemize": true }
}
```

## Fields

| Field | Type | Meaning |
|---|---|---|
| `name` | text | Required. Lowercase letters, digits and underscores; must match the file name (`young_family` → `profiles/young_family.json`). |
| `description` | text | Shown by `profile:preview`. |
| `base` | profile name | Where candidates come from. Default `original_random`. Can be any profile, including another spec. |
| `maxAttempts` | number | Candidates to try per household before giving up. Default 500, at most 20,000. |
| **`match`** | | All conditions must hold. Leave a condition out to accept anything. |
| `match.filingStatus` | `"Single"`, `"MFJ"`, `"MFS"`, `"HOH"`, `"QSS"`, or a list | Filing status. |
| `match.children` | `[min, max]` | Dependents who are the filer's child, stepchild or foster child. |
| `match.dependents` | `[min, max]` | All dependents. |
| `match.age` | `[min, max]` | The primary filer's age at the end of the year. |
| `match.state` | list of codes, e.g. `["CA", "NY"]` | The household's state. |
| `match.wages` | `[min, max]` | Total W-2 box 1 wages (both spouses on a joint return). |
| `match.agi` | `[min, max]` | Form 1040 line 11. |
| `match.forms` | list of form IDs | Forms the return must include, e.g. `["f1040sc", "f1099int", "f8863"]`. |
| `match.withoutForms` | list of form IDs | Forms the return must not include. |
| `match.income` | list | Kinds of income the household must have: `socialSecurity`, `pension`, `rental`, `selfEmployment`, `interest`, `dividends`, `capitalGains`, `unemployment`, `gambling`, `k1`. |
| **`identity`** | | |
| `identity.firstName`, `identity.spouseFirstName` | text | The filer's and, on a joint return, the spouse's first name. |
| `identity.lastName` | text | The family surname. A spouse or child who had the old surname gets the new one. |
| **`add`** | | |
| `add.itemize` | `true` / `false` | Every return itemizes, with Schedule A detail worth 1.15–1.8 times the standard deduction (as `FORCE_ITEMIZE=1`). |
| `add.trades` | `[min, max]` | Replace the household's stock sales with this many trades on 1–3 brokers' consolidated statements (no Form 1099-B per sale). Each statement also reports the account's dividends and interest, added to the household's Schedule B. |
| `add.depreciation` | `true` / `false` | Give each Schedule C business a depreciation deduction (line 13), moved from its supplies, office expense or repairs, so its net profit doesn't change. |
| `add.estimatedPayments` | `true` / `false` | Add four equal quarterly estimated tax payments (rounded up to $100) covering 85–115% of what the return would otherwise owe (Form 1040 line 26). Applied after everything else. |
| `add.k1s` | `[min, max]` | This many Schedules K-1 (2025 and later), with statements, plus a W-2 from each S corporation the household works in. The draws mix entity types: about 60% partnerships, 30% S corporations and 10% trusts. |

Form IDs are the file names in `forms_2025/` without `.pdf`. The common ones are `f1040sa` to `f1040se` (Schedules A–E), `f1040sc` (Schedule C), `f1040sse` (Schedule SE), `f8863` (education credits), `f2441` (child care), `f8962` (premium tax credit), `f8889` (HSA), `fw2g`, `f1099int`, `f1099div`, `f1099b`, `f1099r` and `f1065sk1`.

## The wizard

`npm run profile:new` asks, one question at a time (Enter skips any question but the name):

1. **Profile name.** Lowercase, such as `retired_couple_fl`. It won't overwrite an existing spec unless you add `-- --force`, and won't replace a built-in profile.
2. **Description.** One sentence.
3. **Filing status.** One or several, comma-separated, such as `MFJ` or `Single, HOH`.
4. **Number of children:** `2`, or a range such as `1-3`.
5. **The primary filer's age:** a range such as `30-45`, or `65+`.
6. **States.** Two-letter codes. Each narrows the search a lot.
7. **Total W-2 wages:** such as `80k-150k` or `200k+`.
8. **Forms the return must include,** picked by number from a list: business, rental or K-1s, stock sales, interest, dividends, pensions, education credit, child care, HSA, Marketplace insurance and gambling winnings.
9. **Whether every return itemizes.**
10. **How many Schedules K-1** to add (2025 on).
11. **A family surname.**

An answer it can't use, such as `two` for children or `3-1` for a range, is explained and asked again.

Before writing the spec, the wizard checks 400 sample households to see how often the conditions match. It then sets `maxAttempts` high enough that each household is almost always found. If nothing matches, it says which conditions rule out the most. Then it writes `profiles/<name>.json`, shows it, and previews 5 households (`--preview-seeds <n>` to change that, `--no-preview` to skip).

You can edit the file afterwards. Everything in [Fields](#fields) works, including the conditions the wizard doesn't ask about (`dependents`, `agi`, `withoutForms`, other forms) and other `identity` names.

## Checking a spec

`npm run profile:check -- <name>` validates a spec and measures how often base households match. It samples at least 400 households, and up to 8,000 for rare specs, until it has 10 matches. It reports the conditions that rule out the most and whether `maxAttempts` is big enough. `--fix` writes the recommended `maxAttempts`, and `--json` prints the result for scripts.

## From plain English (Claude Code)

In Claude Code, describe the household, for example "make a profile for a retired couple with Social Security, a pension and a rental". The project's `profile-from-english` skill (`.claude/skills/profile-from-english/SKILL.md`) does the rest:

1. It writes the spec and runs `profile:check --fix`.
2. If nothing matches, it loosens the least important condition and says which.
3. It previews the spec.
4. It reports how each part of the description was mapped, and anything that couldn't be expressed.

## Previewing a spec

`npm run profile:preview -- <name>` builds 20 households (`--seeds`, `--base-seed`, `-y` to change that) and prints:

- each household: filing status, children, age, state, wages, AGI, total tax, refund or amount owed, and the number of documents
- how many candidates each needed, and the share of base households that match
- how often each form appears, and the AGI range
- anything outside the model, which the validator would report

## Tips

- **Matching only finds what the base profile can produce.** For example, the random profile draws one or two W-2s ($25,000 or more each), so no spec can ask for four, or for a couple with no job. Things it can't produce need an add-on or another base, such as `retired_single` for a single retiree without wages.
- **Narrow specs are slow.** A state code alone keeps about 1 in 50 households. Combined with other conditions, a spec can run out of attempts. The preview shows the match rate; widen a range or raise `maxAttempts` if it's low.
- **Spec problems are reported in plain words** when the spec is loaded, for example `match.children: must be [min, max] with min ≤ max` or `no form "f9999"`.
- **2023 and 2024 returns** are built the same way. K-1 add-ons apply from 2025.
