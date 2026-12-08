# Entity returns: Form 1120-S

`npm run fill:1120s` writes the Form 1120-S returns for the S corporations behind a household's Schedules K-1. Each corporation gets its own packet: the 1120-S, then every shareholder's K-1 with its statements. An answer key sits beside each packet. This is stage 1 of the entity returns; the 1065 follows the same pattern.

```bash
npm run fill:1120s -- --profile k1_investor --seed 103
```

| Option | What it does |
|---|---|
| `--profile <name>` | The household profile (default: the built-in random households) |
| `--seed <n>` | The household seed, the same as `fill:common --seed` |
| `-y 2025` | The tax year (2025 only for now) |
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
- **Header and Schedule B:** the business activity (a specified service trade when the K-1 says so), the dates, the accounting method, and the Schedule B answers.

Everything is drawn from the corporation's own seeded stream, so the household and its 1040 packet don't change. `npm test` checks this with the 1040 snapshot test.

## The answer key

The key has the same structure as a 1040 packet's: `packet` (with `returnType: "1120-S"`), `documents` with every field's value, page and position, and the K-1 statements. It also has an `entity` section:

- `corporation`: the corporation's details, shareholders, page 1 and Schedule K.
- `derivedFrom`: the household's profile, seed and year, and which of its K-1s the corporation came from.

The household block is the household's, so a corporation can be traced back to the 1040 it feeds.

## Not built yet

A corporation that needs one of these is skipped, and the command says why:

- **Rental real estate (K-1 box 2).** It's reported on Form 8825. About 40% of the S corporation K-1s are rental.
- **An owner's W-2 larger than the corporation's W-2 wages** as the K-1 implies them. This is about 1%; fixing it would change the household's K-1.

Still to come, in stage 2 unless noted:

- **Schedule L (balance sheet), M-1 and M-2.** Item F, total assets, is filled now; Schedule L will match it.
- **Form 1125-E** (officer compensation), required when total receipts are $500,000 or more.
- **Schedule D (Form 1120-S)** behind Schedule K lines 7 and 8a.
- **Form 4562 and Form 1125-A.** Page 1 has no depreciation or cost of goods sold until these are mapped.
- **Planted errors (`--errors`) and the reference-lines exporter** for entity packets.
- **Form 8825**, in stage 3.
