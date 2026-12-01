# Profiles: describing a household in JSON

A profile decides what kind of household a return is built for. The built-in profiles are TypeScript files (`profiles/factory_*.ts`). To describe a new kind of household without writing code, put a JSON **profile spec** in `profiles/<name>.json`. It works everywhere a profile name does:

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
| **`identity`** | | |
| `identity.firstName`, `identity.spouseFirstName` | text | The filer's and, on a joint return, the spouse's first name. |
| `identity.lastName` | text | The family surname. A spouse or child who had the old surname gets the new one. |
| **`add`** | | |
| `add.itemize` | `true` / `false` | Every return itemizes, with Schedule A detail worth 1.15–1.8 times the standard deduction (as `FORCE_ITEMIZE=1`). |
| `add.k1s` | `[min, max]` | This many Schedules K-1 (2025 and later), with statements, plus a W-2 from each S corporation the household works in. |

Form IDs are the file names in `forms_2025/` without `.pdf`. The common ones are `f1040sa` to `f1040se` (Schedules A–E), `f1040sc` (Schedule C), `f1040sse` (Schedule SE), `f8863` (education credits), `f2441` (child care), `f8962` (premium tax credit), `f8889` (HSA), `fw2g`, `f1099int`, `f1099div`, `f1099b`, `f1099r` and `f1065sk1`.

## Previewing a spec

`npm run profile:preview -- <name>` builds 20 households (`--seeds`, `--base-seed`, `-y` to change that) and prints:

- each household: filing status, children, age, state, wages, AGI, total tax, refund or amount owed, and the number of documents
- how many candidates each needed, and the share of base households that match
- how often each form appears, and the AGI range
- anything outside the model, which the validator would report

## Tips

- **Matching only finds what the base profile can produce.** For example, the random profile draws at most two W-2s, so no spec can ask for four. Things it can't produce need an add-on.
- **Narrow specs are slow.** A state code alone keeps about 1 in 50 households. Combined with other conditions, a spec can run out of attempts. The preview shows the match rate; widen a range or raise `maxAttempts` if it's low.
- **Spec problems are reported in plain words** when the spec is loaded, for example `match.children: must be [min, max] with min ≤ max` or `no form "f9999"`.
- **2023 and 2024 returns** are built the same way. K-1 add-ons apply from 2025.
