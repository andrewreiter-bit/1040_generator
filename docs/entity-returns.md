# Entity returns: Form 1120-S

`npm run fill:1120s` writes the Form 1120-S returns for the S corporations behind a household's Schedules K-1. Each corporation gets its own packet: the 1120-S (with Schedules B, K, L, M-1 and M-2), Form 1125-E when total receipts reach $500,000, then every shareholder's K-1 with its statements. An answer key sits beside each packet. The 1065 will follow the same pattern.

```bash
npm run fill:1120s -- --profile k1_investor --seed 103
```

| Option | What it does |
|---|---|
| `--profile <name>` | The household profile (default: the built-in random households) |
| `--seed <n>` | The household seed, the same as `fill:common --seed` |
| `-y 2025` | The tax year (2025 only for now) |
| `--errors <n\|types>` | Plant labelled errors in each packet: a count, or types (see [Planted errors](#planted-errors)) |
| `--keep` | Keep the individual PDFs after merging |

Packets are named `<profile>_2025_seed<seed>_1120s_<corporation>.pdf`. They go in `output/`, or in `OUTPUT_DIR` if it's set.

## Where the numbers come from

The household's K-1 is the fixed point:

- **Corporation totals.** Every total is the household's K-1 amount divided by its ownership share.
- **The household's K-1** prints exactly as it does in the household's 1040 packet.
- **Other shareholders.** One to three made-up shareholders own the rest of the 1,000 shares. An S corporation has one class of stock, so their K-1s split the remainder of each total by their shares, and the last shareholder takes the rounding. Schedule K is the sum of all the K-1s to the cent.
- **Page 1** is built backward from line 22, ordinary business income (K-1 box 1):
  - Payroll is the corporation's W-2 wages from the K-1's § 199A statement.
  - Officer pay (line 7) is the household owner's W-2 from the corporation, plus any made-up officers' pay.
  - Salaries (line 8) are the rest of the payroll.
  - The other deductions are drawn: payroll taxes, rent, repairs, advertising, benefits and pension, and sometimes interest and bad debts.
  - Gross receipts are what it takes to reach line 22.
  - Depreciation (line 14) is on property placed in service before 2025, so no Form 4562 is attached; an S corporation attaches one only for property placed in service during the year. The property is the K-1's § 199A UBIA plus some older, fully depreciated property.
- **Header and Schedule B:** the business activity (a specified service trade when the K-1 says so), the dates, the accounting method, and the Schedule B answers.
- **Form 1125-E** lists every paid officer with their share of the stock and the time they give the business. Its total is page 1 line 7. It's attached when total receipts (line 1a plus Schedule K's income and net gains) are $500,000 or more.

## The books: Schedules L, M-1 and M-2

The books come from a second seeded stream, so adding them didn't move page 1's draws. They tie together the way a reviewer checks them:

- **Schedule L balances** at both dates, and line 15 at year end is item F.
- **Depreciation.** Line 10a is the depreciable property. Line 10b, accumulated depreciation per books, moves by the books' straight-line depreciation, which differs from page 1 line 14 in about two-thirds of corporations.
- **Schedule M-1.** That book-tax depreciation difference is the only M-1 item (line 3a or 6a), so line 8 equals Schedule K line 18. Nothing else can differ: a nondeductible expense or tax-exempt income would reach box 16 of the household's K-1, which is fixed.
- **Schedule M-2.** Column (a), the accumulated adjustments account, moves by Schedule K line 18 less distributions, and it never ends negative. Columns (b) to (d) are blank. About a quarter of the corporations were C corporations before their S election (item A later than item E); they're taken to have no accumulated earnings and profits left, so column (c) and Schedule K line 17c stay blank. Earnings and profits would bring the tax on excess passive investment income (line 23a), which would change the household's K-1.
- **Retained earnings** (line 24) move by book income (M-1 line 1) less distributions. They differ from the accumulated adjustments account by the cumulative book-tax depreciation difference.
- **Cash method:** no receivables or payables. Notes payable appear when page 1 has interest; loans from shareholders sometimes.
- **Small corporations** (Schedule B question 11 Yes: receipts and assets both under $250,000) leave Schedules L and M-1 blank, as the form allows. None of the current profiles produce one.

## Planted errors

`--errors 2` plants two different errors in each packet; `--errors math,missing-k1` plants those. The household's K-1 is never changed or removed. Each error is in the key's `errors` list with the printed value, the correct one and its page; `entity.corporation` keeps the correct figures.

| Type | What's wrong |
|---|---|
| `math` | Page 1 line 21 is off by a round amount, so it no longer adds up and line 22 no longer follows from it |
| `k1-mismatch` | A made-up shareholder's K-1 box no longer matches their share of Schedule K |
| `balance-sheet` | Schedule L line 15, end of year, no longer matches item F or line 27 |
| `officer-comp` | Form 1125-E lines 2 and 4 no longer match its officers or page 1 line 7 (skipped without a 1125-E) |
| `m1-mismatch` | Schedule M-1 line 8 no longer equals Schedule K line 18 (skipped for a small corporation) |
| `missing-k1` | A made-up shareholder's K-1 is left out, so the packet has fewer K-1s than item I counts |

Everything is drawn from the corporation's own seeded stream, so the household and its 1040 packet don't change. `npm test` checks this with the 1040 snapshot test.

## The answer key

The key has the same structure as a 1040 packet's: `packet` (with `returnType: "1120-S"`), `documents` with every field's value, page and position, and the K-1 statements. It also has an `entity` section:

- `corporation`: the corporation's details, shareholders, page 1, Schedule K and the books (`books`: Schedule L at both dates, M-1 and M-2).
- `derivedFrom`: the household's profile, seed and year, and which of its K-1s the corporation came from.

The household block is the household's, so a corporation can be traced back to the 1040 it feeds.

`npm run reference-lines -- <key>.json` works on these keys too. The overview names the corporation, its state, business activity, accounting method and number of shareholders. Lines from Schedules K, L, M-1 and M-2 name their schedule ("Form 1120-S, Schedule L, line 15") and anchor on it, because their line numbers repeat page 1's. `--short` keeps page 1's main lines, Schedule K, the totals of Schedules L, M-1 and M-2, and Form 1125-E's total.

## Not built yet

A corporation that needs one of these is skipped, and the command says why:

- **Rental real estate (K-1 box 2).** It's reported on Form 8825. About 40% of the S corporation K-1s are rental.
- **An owner's W-2 larger than the corporation's W-2 wages** as the K-1 implies them. This is about 1%; fixing it would change the household's K-1.

- **Total assets of $10 million or more.** These need Schedule M-3. None of the current profiles produce one.

Still to come:

- **Schedule D (Form 1120-S)** behind Schedule K lines 7 and 8a. Its PDF isn't in `forms_2025/` yet.
- **Form 4562** for property placed in service in 2025, and **Form 1125-A** for cost of goods sold. Page 1 has no new property or cost of goods sold until these are mapped.
- **Form 8825**, for the rental corporations.
