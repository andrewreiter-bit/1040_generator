# Entity returns: Forms 1120-S and 1065

`npm run fill:1120s` writes the Form 1120-S returns for the S corporations behind a household's Schedules K-1. Each corporation gets its own packet: the 1120-S (with Schedules B, K, L, M-1 and M-2), Form 1125-E when total receipts reach $500,000, Form 8825 for a rental corporation, Schedule D when Schedule K has capital gains, then every shareholder's K-1 with its statements. An answer key sits beside each packet. `npm run fill:1065` does the same for the partnerships behind the household's 1065 K-1s (see [Form 1065](#form-1065)).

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
  - Gross receipts are what it takes to reach line 22, plus cost of goods sold for a product business (see [Form 1125-A](#form-1125-a)).
  - Depreciation (line 14) is on the K-1's § 199A UBIA plus some older, fully depreciated property. About a third of the corporations also placed property in service during 2025, so they attach Form 4562 and line 14 is its line 22 (see [Form 4562](#form-4562)).
- **Header and Schedule B:** the business activity (a specified service trade when the K-1 says so), the dates, the accounting method, and the Schedule B answers.
- **Form 1125-E** lists every paid officer with their share of the stock and the time they give the business. Its total is page 1 line 7, or Form 8825 line 13 for a rental corporation (line 3). It's attached when total receipts (line 1a, Form 8825's rents, and Schedule K's income and net gains) are $500,000 or more.

## Rental corporations: Form 8825

About 40% of the S corporation K-1s report rental real estate income (box 2) instead of ordinary business income. Their corporations have no trade or business:

- **Page 1** is blank down to line 22, which is zero, and so is Schedule K line 1.
- **Form 8825** lists one to four properties (single-family, multi-family or commercial) in the corporation's state, with no personal use, or up to eight on page 2 (see [Form 8825 page 2 and Form 4797](#form-8825-page-2-and-form-4797)). All are rented the whole year, except a property bought during the year (see [Rental property bought during the year](#rental-property-bought-during-the-year)). Line 23 is Schedule K line 2, the household's box 2 divided by its share.
- **Each property's expenses** come from its value: insurance, real estate taxes, repairs, cleaning, utilities, mortgage interest, legal fees, some advertising, and straight-line depreciation on the building (27.5 years, or 39 for commercial). Its rents are its expenses plus its share of the net income. A large loss or profit means more property, so rents always cover at least half of each property's expenses, and at most 2.5 times the corporation's.
- **The working owner** (a household owner with a W-2 from the corporation) is paid from the rental activity: Form 8825 line 13, and Form 1125-E line 3. The employer's social security and Medicare tax on those wages goes on line 17, through Schedule A (Form 8825) line 14 (see [Schedule A (Form 8825)](#schedule-a-form-8825)). The made-up shareholders are passive investors.
- **§ 199A statement.** When the household's rental K-1 has one (see the tax model's K-1 statements), every shareholder's does. Its figures are the corporation's trades or businesses' (`rentalEnterprises`): the properties not leased triple net, their W-2 wages (the working owner's pay) and their buildings held at year end, shared by stock. A rental partnership's statement is the same, with no W-2 wages.
- **Rev. Proc. 2019-38 statement.** An entity relying on the safe harbor attaches its statement behind Form 8825: each rental real estate enterprise (residential, commercial) with its properties' addresses and categories, the properties acquired and disposed of during the year, the triple-net properties it leaves out, and the representation that the requirements were met. An entity with both enterprises aggregates them (Statement A-1 on each K-1).
- **Triple-net leases.** About 35% of commercial properties are leased triple net, from their own seeded stream: its cleaning and maintenance, insurance, repairs, taxes and utilities lines are empty, and so are Schedule A's common charges and landscaping. The property's rents still cover its other costs.
- **The books** carry the buildings (line 10a) and land (line 12) on Schedule L, and the mortgages on lines 17 and 20, paid down slowly. Book and tax depreciation are both straight-line, so Schedule M-1 has no difference.
- **Form 8825's page 2** (properties 5 to 8) is attached only when there are more than four.

## The books: Schedules L, M-1 and M-2

The books come from a second seeded stream, so adding them didn't move page 1's draws. They tie together the way a reviewer checks them:

- **Schedule L balances** at both dates, and line 15 at year end is item F.
- **Depreciation.** Line 10a is the depreciable property; it grows by the cost of anything placed in service during the year. Line 10b, accumulated depreciation per books, moves by the books' straight-line depreciation, which differs from page 1 line 14 in about two-thirds of corporations, and in every corporation that takes a special allowance on Form 4562.
- **Schedule M-1.** That book-tax depreciation difference is the only M-1 item (line 3a or 6a), so line 8 equals Schedule K line 18. Nothing else can differ: a nondeductible expense or tax-exempt income would reach box 16 of the household's K-1, which is fixed.
- **Schedule M-2.** Column (a), the accumulated adjustments account, moves by Schedule K line 18 less distributions, and it never ends negative. Columns (b) to (d) are blank. About a quarter of the corporations were C corporations before their S election (item A later than item E); they're taken to have no accumulated earnings and profits left, so column (c) and Schedule K line 17c stay blank. Earnings and profits would bring the tax on excess passive investment income (line 23a), which would change the household's K-1.
- **Retained earnings** (line 24) move by book income (M-1 line 1) less distributions. They differ from the accumulated adjustments account by the cumulative book-tax depreciation difference.
- **Cash method:** no receivables or payables. Notes payable appear when page 1 has interest; loans from shareholders sometimes.
- **Small corporations** (Schedule B question 11 Yes: receipts and assets both under $250,000) leave Schedules L and M-1 blank, as the form allows. None of the current profiles produce one.

## Planted errors

`--errors 2` plants two different errors in each packet; `--errors math,missing-k1` plants those. The household's K-1 is never changed or removed. Each error is in the key's `errors` list with the printed value, the correct one and its page; `entity.corporation` keeps the correct figures.

| Type | What's wrong |
|---|---|
| `math` | A total is off by a round amount, so it no longer adds up: page 1 line 21, or a rental corporation's Form 8825 line 20b |
| `k1-mismatch` | A made-up shareholder's K-1 box no longer matches their share of Schedule K |
| `balance-sheet` | Schedule L line 15, end of year, no longer matches item F or line 27 |
| `officer-comp` | Form 1125-E's total no longer matches its officers or page 1 line 7 (skipped without a 1125-E) |
| `m1-mismatch` | Schedule M-1 line 8 no longer equals Schedule K line 18 (skipped for a small corporation) |
| `missing-k1` | A made-up shareholder's K-1 is left out, so the packet has fewer K-1s than item I counts |
| `depreciation` | Form 4562 line 22 no longer adds up or matches page 1 line 14, or a rental's Form 8825 line 14 for the property bought during the year (skipped without a Form 4562) |
| `cogs` | Form 1125-A line 8 no longer equals line 6 less line 7, or page 1 line 2 (skipped without a Form 1125-A) |

Everything is drawn from the corporation's own seeded stream, so the household and its 1040 packet don't change. `npm test` checks this with the 1040 snapshot test.

## The answer key

The key has the same structure as a 1040 packet's: `packet` (with `returnType: "1120-S"`), `documents` with every field's value, page and position, and the K-1 statements. It also has an `entity` section:

- `corporation`: the corporation's details, shareholders, page 1, Schedule K and the books (`books`: Schedule L at both dates, M-1 and M-2).
- `derivedFrom`: the household's profile, seed and year, and which of its K-1s the corporation came from.

The household block is the household's, so a corporation can be traced back to the 1040 it feeds.

`npm run reference-lines -- <key>.json` works on these keys too. The overview names the corporation, its state, business activity, accounting method and number of shareholders. Lines from Schedules K, L, M-1 and M-2 name their schedule ("Form 1120-S, Schedule L, line 15") and anchor on it, because their line numbers repeat page 1's. Form 8825 lines name their property ("Repairs, property B (2761 Luettgen Cape)") and anchor on it. `--short` keeps page 1's main lines, Schedule K, the totals of Schedules L, M-1 and M-2, Form 1125-E's total, and Form 8825's lines 19 to 23.

## Form 1065

`npm run fill:1065` writes the Form 1065 returns for the partnerships behind a household's Schedules K-1 (Form 1065), on the same pattern and with the same options:

```bash
npm run fill:1065 -- --profile k1_investor --seed 104
```

Each partnership gets its own packet: the 1065 (page 1, Schedule B with the partnership representative, Schedule K, the Analysis of Net Income (Loss), Schedules L, M-1 and M-2), Schedule B-1 when the household partner holds 50% or more (a self-rental lessee), Schedules M-3 and C for one with $10 million of assets (and Form 8916-A from $50 million), Form 8825 for a rental partnership, Schedule D when Schedule K has capital gains, Schedule K-2 when it has foreign taxes, then every partner's K-1 with its statements (and its Schedule K-3). Packets are named `<profile>_2025_seed<seed>_1065_<partnership>.pdf`.

### Where the numbers come from

- **Partnership totals** are the household's K-1 amounts divided by its share, as for the S corporations, and the household's K-1 prints as it does on its 1040.
- **Other partners.** Two or three made-up partners hold the rest, none of them 50% or more. The household partner holds 50% or more only when it rents the partnership its building (a self-rental, 51–90%): Schedule B question 2b is then Yes, and Schedule B-1 Part II lists the household partner (its SSN, United States citizenship and percentage). Question 2a (an entity owning 50%) is always No: every partner is an individual. Each partner's profit, loss and capital percentages are the same. Their K-1s split the remainder of each total by their percentages; Schedule K is the sum of all the K-1s to the cent.
- **Entity type** (Schedule B question 1) follows the name: an "LP" is a limited partnership, with at least one general partner; an "LLC" is a limited liability company, whose member-managers are its general partners.
- **Guaranteed payments** aren't pro rata. They're paid to a partner for their work: the household's (from its K-1) plus any made-up general partner who works in the business. Their total is page 1 line 10 and Schedule K line 4. A rental partnership pays only the household's, and deducts them on Form 8825 rather than page 1; see [Schedule A (Form 8825)](#schedule-a-form-8825).
- **Self-employment earnings** (box 14, code A) follow each partner: a general partner's ordinary income plus guaranteed payments; a limited partner's guaranteed payments only.
- **Page 1** is built backward from line 23 as the 1120-S's is from line 22. Salaries (line 9) are the K-1's § 199A W-2 wages. They don't include the partners' own pay, which is guaranteed payments. There's no advertising line, so rent and repairs absorb what a large loss needs.
- **Debt is the partners' item K.** Nonrecourse and qualified nonrecourse loans (Schedule L line 18) are shared by percentage. Recourse debt (lines 16 and 19b) is the general partners' alone. The household's K-1 prints the same item K at both dates, so the debt doesn't change during the year. Interest (page 1 line 15, or Form 8825 line 8) is that debt times a drawn rate.
- **Rental partnerships** (box 2) have a blank page 1 and their properties on Form 8825, as rental S corporations do. The difference is that the mortgages are the partners' item K debt, spread over the properties by value at no more than 75% of it. There are no wages.

### The books

The books are on the tax basis, as every K-1's item L is:

- **Schedule M-1.** Book and tax depreciation are the same, Form 4562's special allowance included. Line 1 (net income per books) is the partners' item L current-year amounts added up, line 3 is guaranteed payments, and line 9 is the Analysis of Net Income line 1.
- **Schedule M-2** is the partners' item L added up. Line 1 and line 9 are Schedule L line 21 at the two dates.
- **Analysis of Net Income.** Line 2 splits line 1 by partner. Every partner is an individual: general or limited, active when they materially participate in a business. A rental partnership's income is passive, but guaranteed payments from it are pay for services, not rental income, so they're active.
- **Schedule L balances** at both dates, and line 14 at year end is item F. Cash is what makes it balance. When the property needs more than the capital and debt provide, the made-up partners' beginning capital is raised.
- **Schedule B question 4** (the small-partnership test) is answered as the figures say. The schedules are completed either way, as the form allows, and item L is on every K-1. None of the current profiles produce one.

### Schedule M-3

A partnership with total assets of $10 million or more at the end of the year (or total receipts of $35 million or more) files Schedule M-3. One with less than $50 million of total assets may complete only Part I and keep Schedule M-1 in place of Parts II and III. That's what's built for those, and their packets hold Schedule M-3's first page only. From $50 million, Parts II and III are completed and Schedule M-1 is left blank:

- **Why it's filed.** Box A (total assets). Box C would carry total receipts, but no partnership here reaches $35 million.
- **Part I.** The partnership files no SEC Form 10-K and prepares no non-tax-basis income statement, so lines 1a to 1c are No and lines 2 to 3b are skipped. Line 4a is net income per its books and records, on the tax basis (line 4b), and line 11 repeats it: Schedule M-1 line 1, as the form's note requires. Lines 5a to 10 are blank. Line 12a is the partnership's own total assets and liabilities at year end (Schedule L line 14, and lines 16 to 19b).
- **Parts II and III** ($50 million or more). The books are on the tax basis, so each item's amount is in columns (a) and (d):
  - Part II: U.S. dividends (line 6), interest income (line 11) and cost of goods sold (line 15, negative). Capital gains follow the instructions' pattern: the book gain on line 21a column (a), reversed in column (b), and Schedule K lines 8 and 9a as gross gains (line 21b) and losses (line 21c) in columns (b) and (d).
  - Part III: charitable contributions (line 13), depreciation (line 25), bad debts (line 26), and interest (line 27, investment interest included).
  - Guaranteed payments (Part III line 9) are the one difference. They're a book expense in column (a), but income on Schedule K line 4, so column (c) is their negative and column (d), the deduction less Schedule K line 4, is zero.
  - Line 25 of Part II, other items with no differences, is everything else: receipts, rents, the remaining expenses, and foreign taxes (withholding, which the instructions send there when nothing differs). So line 26 column (d) is the Analysis of Net Income line 1, and column (a) is Part I line 11.
- **Form 8916-A** goes with Parts II and III. It details interest income (Part II line 6, "Other interest income", and the total on line 7), interest expense (Part III lines 4 and 5) and cost of goods sold (Part I lines 7 and 8), all with no differences. The partnership's name and EIN go in the common parent's boxes. The form is Rev. December 2026, the current one.
- **Schedule C (Form 1065)** follows, as it does for every Schedule M-3 filer. All six answers are No: no transfers with partners needing disclosure under Regs. § 1.707-8, nothing on Part II lines 7 and 8 (no income from other partnerships), no intangible assets moving to or from related persons, and no change in an accounting principle or tax accounting method.
- **Item J** on page 1 ("Schedules C and M-3 are attached") is checked.

Over the first 200 `k1_investor` households, 414 of the 2,074 partnerships built file Schedule M-3 (184 of them rental), with a median of $17.4 million of total assets. 34 of them complete Parts II and III and attach Form 8916-A (16 rental, up to $127 million). Some rental partnerships were built before, but smaller: a property bought during the year, or Schedule A (Form 8825) items, had taken them over $10 million (seven of them) or $50 million (two), so they fell back to a draw without it. Now they keep the first draw.

Schedule C has no amounts, so it adds no reference lines. The answer key names Schedule M-3 Part I lines from the form ("Schedule M-3 (Form 1065), line 11") and anchors them on the schedule, since its line numbers repeat page 1's. Parts II and III repeat each other's line numbers too, so their cells are named by line, column and part ("Interest income, per tax return (Part II)") and anchor on all three; Form 8916-A's are named the same way. `--short` keeps Part I line 11, and Part II line 26's columns (a) and (d) in place of Schedule M-1's totals.

### Planted errors

`--errors` works as for the 1120-S, with these types:

| Type | What's wrong |
|---|---|
| `math` | Page 1 line 22, or a rental partnership's Form 8825 line 20b, is off by a round amount |
| `k1-mismatch` | A made-up partner's K-1 box no longer matches their share of Schedule K |
| `balance-sheet` | Schedule L line 14, end of year, no longer matches item F or line 22 |
| `guaranteed-payments` | Page 1 line 10 no longer matches Schedule K line 4c and the K-1s (skipped when there are none, and for a rental partnership, which deducts them on Form 8825) |
| `capital-account` | A made-up partner's item L ending capital no longer follows from the lines above it |
| `m2-mismatch` | Schedule M-2 line 9 no longer equals Schedule L line 21, end of year |
| `missing-k1` | A made-up partner's K-1 (and its Schedule K-3) is left out, so the packet has fewer K-1s than item I counts |
| `depreciation` | Form 4562 line 22 no longer adds up or matches page 1 lines 16a and 16c, or a rental's Form 8825 line 14 for the property bought during the year (skipped without a Form 4562) |
| `cogs` | Form 1125-A line 8 no longer equals line 6 less line 7, or page 1 line 2 (skipped without a Form 1125-A) |

### The answer key

The key is the 1120-S's, with `returnType: "1065"` and `entity.partnership` holding the partners, page 1, Schedule K, the Analysis of Net Income and the books. `npm run reference-lines` names the partnership, its entity type, activity, accounting method and number of partners. Lines from the Analysis of Net Income read "Form 1065, Analysis of Net Income (Loss), line 1".

### What's skipped

Over the first 200 `k1_investor` households, 2,074 of the 2,075 partnership K-1s get a 1065 (732 of them rental). The other one is skipped, and the command says why:

- **Form 8990** (1): gross receipts over $31 million with business interest.

Publicly traded partnerships aren't in these counts: no 1065 is built for them (thousands of partners).

One simplification is not skipped: **loss-year syndicates**. About a quarter of the partnerships (516 of the 2,074) have an ordinary or rental loss, mostly allocated to limited or nonparticipating partners, plus interest expense. Strictly, such a partnership is a tax shelter (§§ 448(d)(3) and 1256(e)(3)(B)): it can't use the cash method, and it must file Form 8990 (Schedule B question 24c). For now they're built as ordinary partnerships: more than half use the cash method and all answer No to question 24.

## Form 4562

About half the business corporations and partnerships placed property in service during 2025, so they attach Form 4562 (an S corporation or partnership files one only then, or for § 179, listed property or new amortization). Over the first 200 `k1_investor` households that's 330 of the 1,046 S corporations built and 649 of the 2,074 partnerships. Rental entities that bought a property during the year attach one for it; see below.

- **The additions** are one to three assets: computer and office equipment (5-year property), furniture and machinery (7-year), and qualified improvement property (15-year, straight line). Their cost is 5% to 40% of the K-1's § 199A UBIA, which already includes them (property placed in service during the year is qualified property), so the K-1 doesn't change. Older property's MACRS is line 17, on the rest of the UBIA.
- **Special allowance (line 14).** Property acquired after January 19, 2025 takes the 100% allowance. About a fifth of the assets were acquired before then and placed in service by April; they take 40%, and MACRS on the rest goes on line 19 with the half-year convention (200% declining balance, or straight line for the 15-year property). No more than 40% of the cost is placed in service in October to December, so the mid-quarter convention never applies.
- **Line 22** is page 1's depreciation: Form 1120-S line 14, or Form 1065 lines 16a and 16c.
- **Nothing reaches the household's K-1**, which is fixed. There's no § 179 expense, which would pass through on Schedule K and every K-1. Property that takes the special allowance has no AMT depreciation adjustment (§ 168(k)(2)(G)), so Schedule K's AMT line stays blank.
- **The books.** Schedule L's depreciable property grows by the additions' cost. A corporation's books depreciate them straight-line, unless its books already follow tax, so the allowance adds to the Schedule M-1 depreciation difference. A partnership's books are on the tax basis and take the allowance too.
- **Part I (§ 179), Parts V and VI** are blank.
- **The answer key** names line 14 (special depreciation allowance), line 17, each line 19 row's basis and deduction ("7-year property, depreciation deduction"), and line 22. `--short` keeps lines 14, 17 and 22.

The additions come from their own seeded stream, so an entity without a Form 4562 prints as it did before: over the first 200 `k1_investor` households, every such corporation and partnership is identical to the earlier output. With `--errors`, the new `depreciation` type changes which errors are drawn, in every packet. Higher receipts moved one partnership from the Schedule M-3 skip to the Form 8990 skip.

### Rental property bought during the year

About three in ten rental corporations and partnerships with two or more properties bought the last of them during 2025. Over the first 200 `k1_investor` households that's 87 of the 388 rental S corporations and 174 of the 732 rental partnerships.

- **One Form 4562 per property.** A separate Form 4562 goes with each activity, and each Form 8825 property is its own. The others were placed in service in earlier years, so they need none. The header names the activity "Rental real estate, Form 8825 property C" (or whichever column it is).
- **The building** goes on line 19i (residential rental property, 27.5 years) or 19j (nonresidential real property, 39 years), straight line with the mid-month convention. Column (b) is the month and year placed in service, January to November, and the first year's rate is from Pub. 946 Tables A-6 and A-7a.
  - Buildings don't take the special allowance (§ 168(k)(2)(A)), and there was no earlier property in the activity, so lines 14 and 17 are blank.
  - Real property placed in service after 1998 has no AMT depreciation adjustment, so the K-1s' AMT items stay blank.
- **Line 22** is that property's Form 8825 line 14. The other properties' depreciation stays as it was.
- **A part year.** The property's running costs (insurance, taxes, repairs, cleaning, utilities, legal fees and advertising) are for the part of the year it was owned, counted from the middle of the month. Its fair rental days are no more than the days owned. Its rents still cover at least half its expenses.
- **Bought for cash.** The new property has no mortgage and no interest. A partnership's debt (the partners' item K) is spread over the other properties, as it is the same at both dates.
- **The books.** Schedule L's buildings (1120-S line 10a, 1065 line 9a) and land (line 12, or line 11) include the new property at year end but not at January 1. Cash at January 1 is correspondingly higher. Book and tax depreciation are still the same, so Schedule M-1 doesn't change.
- **The answer key** names row 19i or 19j's basis and depreciation deduction ("Residential rental property, depreciation deduction") and line 22. It doesn't list column (b), as it doesn't list other dates.

These draws come from their own seeded stream too. Over the first 200 `k1_investor` households, every rental entity that didn't buy a property is identical to the earlier output, and the entities built and skipped are the same: one that would be skipped is built as though it owned every property at January 1. A second property bought in the same year would need a second Form 4562, and isn't built.

## Schedule A (Form 8825)

Form 8825 line 17 (other deductions) is each property's total from Schedule A (Form 8825), line 31, which is attached after Form 8825 when any property has one. Its columns are Form 8825's: property C's amounts are in column C. Properties 5 to 8 (Form 8825 page 2) get a second copy, its columns headed 5 to 8. Over the first 200 `k1_investor` households, 304 of the 388 rental S corporations and 443 of the 732 rental partnerships attach one.

- **Other taxes (line 14).** A rental corporation's working owner is paid from the rental activity (Form 8825 line 13), so the corporation's share of social security and Medicare tax on those wages is here: 6.2% of W-2 box 3 and 1.45% of box 5, split among the properties as the wages are. Every rental corporation with a working owner has it. Unemployment taxes aren't included.
- **Drawn items.** More than half of rental entities have other deductions, drawn for each property:
  - a property manager's fee (line 13), 5% to 10% of the property's rents;
  - landscaping (line 11);
  - a homeowner association fee (line 9) for a single-family home;
  - turnover between tenants (line 20) for a residential property;
  - common charges (line 4) for a commercial one.
  
  A property bought during the year has the part of a year's.
- **Guaranteed payments (line 30, "Other").** When the household's K-1 has guaranteed payments (box 4a) from a rental partnership, the partnership deducts them here, split among the properties by weight. The instructions don't name a line: a guaranteed payment is never income from a rental activity, and rental expenses go on Form 8825, but Schedule A has no line of its own for one. They're also Schedule K lines 4a and 4c, the household's self-employment earnings (box 14, code A, and Schedule K line 14a: rental income isn't self-employment income), and Schedule M-1 line 3. Page 1 line 10 stays blank. The made-up partners get none.
- **Nothing reaches the K-1.** Every item is a rental expense, so the property's rents are still its expenses plus its share of Schedule K line 2, and still cover at least half its expenses. Book and tax are the same, so Schedule M-1 doesn't change.
- **The other lines** (bad debts, § 481(a) adjustments, debt extinguishment costs, prepayment penalties and the rest) stay blank.
- **The answer key** names each line by property ("Management fee, property B"; line 30 is "Other (guaranteed payments to partners), property B"), Form 8825 line 17 ("Other deductions, property B"), and line 31 ("Total other deductions, property B"). `--short` keeps line 31 for each property.

The drawn items come from their own seeded stream. Every rental corporation with a working owner now differs from the earlier output, because of the payroll taxes, as does every entity with drawn items. Every other entity is identical. One partnership that was skipped for Schedule M-3 is now built: its properties' large losses needed less property to cover them once there were more expenses. No entity that was built before is skipped now: one that would be is built without the drawn items. Total receipts rise with rents, so eight corporations now reach the $500,000 that brings Form 1125-E.

Rental partnerships with guaranteed payments used to be skipped. Over the first 200 `k1_investor` households, 50 of the 51 are now built, with $13,000 to $85,000 of guaranteed payments (13 of them file Schedule M-3); the 51st has $76 million of assets and completes Schedule M-3 Parts II and III. Every other entity is identical.

## Form 1125-A

About a third of the business corporations and partnerships that aren't specified service trades sell products, so they have cost of goods sold on page 1 line 2 and attach Form 1125-A. Over the first 200 `k1_investor` households that's 192 of the 1,046 S corporations built and 354 of the 2,074 partnerships. Rental entities and specified service trades never do.

- **The business** is a manufacturer, a wholesaler or a retailer (business codes 311800, 332700, 337000, 423700, 424400, 441300 and 444100), and the header, Form 4562 and the business code all name it.
- **Cost of goods sold** (line 8) is 35% to 70% of net sales, so gross receipts are page 1's other deductions plus ordinary income plus cost of goods sold. Ending inventory (line 7) is 8% to 25% of cost of goods sold, and beginning inventory (line 1) within 15% of it. Purchases (line 2) are what's left.
- **Cost of labor** (line 3): a manufacturer's production payroll moves from page 1's salaries (1120-S line 8, 1065 line 9) to line 3, so page 1's wages plus line 3 are still the K-1's § 199A W-2 wages. Officers' pay stays on line 7 of the 1120-S, and partners' guaranteed payments on line 10 of the 1065. Wholesalers and retailers have no line 3. Payroll taxes stay on page 1.
- **Small business taxpayers.** Every entity with cost of goods sold has gross receipts of $31 million or less, so § 263A doesn't apply: line 4 is blank and question 9e is No. One that would pass $31 million, or would be skipped, is built as a service business instead, so the entities built and skipped are the same as before. The exception is the loss-year syndicates described above: 80 of the 354 partnerships with cost of goods sold have a loss and, as tax shelters, strictly couldn't use the small business exception from § 263A. Like the cash method, that simplification stays for now.
- **Accrual method.** Product businesses keep their books on the accrual method and value inventory at cost or, for about 30%, at the lower of cost or market (line 9a). There's no LIFO, no writedown and no change in valuation (9b, 9c and 9f).
- **The books.** Schedule L line 3 is the inventory: line 1 at January 1 and line 7 at year end. Cash is still what makes the balance sheet balance. Book and tax cost of goods sold are the same, so Schedule M-1 doesn't change.
- **The answer key** names every line of Form 1125-A, page 1 lines 2 (cost of goods sold) and 3 (gross profit), and Schedule L line 3 (inventories). `--short` keeps lines 1, 7 and 8 and page 1 line 2.

As with Form 4562, the draws come from their own seeded stream, so an entity without cost of goods sold prints as it did before: over the first 200 `k1_investor` households every one is identical. The new `cogs` error type changes which errors `--errors` draws.

## Schedule D

An S corporation or partnership with capital gains on Schedule K (1120-S lines 7 and 8a, 1065 lines 8 and 9a) attaches Schedule D (Form 1120-S) or Schedule D (Form 1065). Over the first 200 `k1_investor` households, 367 of the 1,046 corporations built and 765 of the 2,074 partnerships do.

- **The sales** are securities sold through a broker that reported their basis to the IRS, with no adjustments. So each part is one line, with no Form 8949: line 1a for short-term sales and line 8a for long-term, in columns (d) proceeds, (e) cost and (h) gain or (loss). A gain is 6% to 45% of the proceeds and a loss 4% to 30%, so proceeds less cost is the gain to the cent. Proceeds reach $21 million.
- **Lines 7 and 15** are the Schedule K gains, so nothing else on the return changes. Short-term gains can be losses (35 corporations, 80 partnerships). Long-term ones never are, as the household K-1s carry long-term gains only.
- **Nothing else is filled:** no installment sales, like-kind exchanges or capital gain distributions, and on the 1065 no gains from other partnerships (Schedule C (Form 1065) question 2 is No). The qualified opportunity fund question is No.
- **Built-in gains.** The 1120-S's page 2 is Part III, the built-in gains tax for a corporation that was once a C corporation. None here was (Schedule B question 8 and page 1 line 23b are blank), so the packet keeps page 1 only.
- **Schedule M-3.** A partnership with Parts II and III reports the same gains on Part II lines 21b (gains) and 21c (losses).
- **The answer key** names lines 1a and 8a by column ("Long-term totals from Form 1099-B (basis reported), proceeds") and lines 7 and 15 from the form, anchored on Schedule D since its line numbers repeat page 1's. Lines 7 and 15 (and column (h)) repeat Schedule K's amounts, so no anchor of theirs also names Schedule K's line. `--short` keeps lines 7 and 15.

The proceeds come from their own seeded stream, so every corporation and partnership is otherwise identical to the earlier output. Planted errors are placed as before (the same errors on the seed-1 and seed-2 packets as on the earlier output) and don't target Schedule D: a K-1 mismatch on box 7, 8a, 8 or 9a still reads against Schedule K and Schedule D's true figure.

## Schedules K-2 and K-3

A partnership with foreign taxes (Schedule K line 21) files Schedule K-2 (Form 1065), and gives each partner a Schedule K-3 with its K-1, unless an exception applies. The household's K-1s call their foreign taxes passive category, so they're taken as tax withheld at source on portfolio income. Dividends from Canada, the Netherlands or Australia carry the 15% treaty rate, and Australian interest carries 10%.

Over the first 200 `k1_investor` households, 321 of the 2,074 partnerships have foreign taxes:

| | Partnerships | What's filed |
|---|---:|---|
| Schedules K-2 and K-3 | 169 | Schedule K line 16a; every K-1's box 16; K-2 behind the other attachments and each K-3 behind its K-1 |
| Domestic filing exception | 33 | Schedule K line 16b; a notice first among every K-1's footnotes. These have $300 or less of passive-category taxes, and every partner here is a U.S. individual |
| Small partnership exception | 0 | Line 16b and the same notice. No partnership with foreign taxes meets all four Schedule B question 4 conditions |
| Taxes the dividends and interest can't explain | 119 | Neither: more than $300 of tax, but more than 15% of the dividends plus 10% of the interest. They'd need foreign business income, or smaller taxes on the household's K-1 |

What a filer's schedules hold:

- **The foreign income.** Dividends carry as much of the tax as 15% allows. The rest falls on interest at 10% (55 of the 169). Foreign dividends split between ordinary and qualified as Schedule K's do.
- **Part I** checks box 4, foreign tax translation. The statement behind K-2 and each K-3 gives each tax's country, the date it was withheld, the foreign-currency amount, the exchange rate and the dollars. An accrual-basis partnership uses the year's average rate (§ 986(a)(1)); a cash-basis one uses the rate on the day it was paid (§ 986(a)(2)).
- **Part II** sources every income and deduction line. U.S.-source amounts go in column (a) on a "US" row; the foreign dividends and interest go in column (c), passive category, on the country's row. Line 24 gives each country's total.
  - Interest expense goes on lines 41 to 43 in column (f), sourced by the partner. A limited partner's share under 10% goes in column (c) instead.
  - Creditable foreign taxes aren't deductions, so line 55 is the Analysis of Net Income line 1 plus Schedule K line 21.
- **Part III Section 2** (any general partner, or one with 10% or more) gives average Schedule L total assets on lines 1 and 6a. The foreign securities go in column (c), valued at a 3% dividend and 4% interest yield, and kept within the average cash, which is where Schedule L carries the portfolio. Line 6c is the whole portfolio; 6d (rental) or 6b (business) is the rest.
- **Part III Section 4** gives a row per country and type of tax (WHTD, WHTI), in passive category's Foreign column and the total. "Paid" or "Accrued" follows the accounting method.
- **The other parts** don't apply. Items C and E say so, and the packet keeps K-2's pages 1 to 8 and K-3's pages 1 to 9.
- **Each K-3** is the partner's share of every cell. Interest, dividends, gains, charity, investment interest, guaranteed payments and foreign taxes come from its K-1; the rest is split by percentage. So the K-3s add up to K-2 cell by cell, and the household's Section 4 total is its K-1's box 21.

**The household's K-1 reads the same in both packets.** Box 16 is checked in its 1040 packet too, its K-3 (with the statement) sits right behind it, and its footnotes carry the same notice. Box 21's statement line says the taxes are listed by country on Schedule K-3. The household still claims them directly on Schedule 3 line 1, since its total stays within the $300 ($600 joint) limit.

This applies to 2025 household packets. In the 2023 and 2024 regression years, and in the same-taxpayer size tiers (`fill:100pg` and up, which ask for a set number of K-1s), the K-1s print as before.

Without K-2, the K-1 footnotes are drawn as before. A partnership with foreign taxes, though, no longer claims the domestic filing exception unless it meets it.

**Packet size.** A filer's packet grows by 9 pages for K-2 and 10 per partner for K-3. Seed 17's Gibson Realty Partners LP has four partners and goes from 16 to 65 pages.

**The answer key** names each cell by part, line, row and column: "Interest income, AS (row B), column (c) passive category income", at "Schedule K-2 (Form 1065), Part II, line 6". Section 4 reads "Foreign taxes, AS withholding on interest (row A), column (g) total". The rows and columns repeat each other's amounts (column (a) and the total on a U.S. row), and so do the K-2 and each K-3, so a cell anchors on all of them: the schedule, the part or section, the line, the row and the column (`["schedule k 2", "part ii", "line 6", "row b", "column c"]`), plus the partner or partnership on a K-3. The statement's rows anchor on the statement and the row. `--short` keeps K-2's lines 24 and 55 (column (g)) and each foreign tax.

The countries, rates and dates come from their own seeded stream, so every partnership is otherwise identical to the earlier output. Schedule K line 16's two boxes had been mapped the wrong way round (both blank); they're now 16a and 16b as printed.

## Form 8825 page 2 and Form 4797

**Page 2.** A rental entity that drew four properties, each of which would be worth more than $2 million on average (land and building) once scaled to its net income, holds five to eight instead: as many as bring the average under $2 million, or eight. The extra properties come from slots drawn after the first four, so the first four are as they were; only the Form 8825 figures change (the K-1s, Schedule K line 2 and line 23 don't). Page 2 numbers its rows and columns rather than lettering them, so properties 5 to 8 go by their numbers there, and on Form 4562 (a property bought during the year is always the last one, so it can be property 5 to 8), Form 4797 and the planted errors. Their other deductions get a second Schedule A (Form 8825), headed 5 to 8. In the `k1_investor` households (seeds 1–200) this is 61 of the 732 rental partnerships (25 reach the cap of eight) and 2 of the 388 rental S corporations; a unit test also builds an S corporation's.

**Form 4797.** About 30% of rental entities (from their own seeded stream) sold appliances or furnishings out of one residential property during the year: not the property bought during the year, and one in service for six years or more. They were bought six or more years before (5-year MACRS, so fully depreciated, for the books too) and sold for less than they cost, so the basis is zero and the whole gain is § 1245 recapture: Form 4797 Part III property A (lines 19 to 25b), lines 30 and 31 (line 32 is zero), then Part II lines 13 and 17, which goes to Form 8825 line 21. The gain comes out of the properties' net income, so line 23 and Schedule K line 2 don't change. Part I and Part IV stay blank.

- **The books.** The furnishings' cost is on Schedule L line 10a (9a) and in its accumulated depreciation at January 1 and is gone at year end, so the net book value doesn't move.
- **Schedule M-3** (a rental partnership with $50 million of assets): the gain is in line 21a's book gain, reversed in column (b), and on line 21d in columns (b) and (d).
- **Schedule K-2** counts it in gross rental real estate income (Part II line 3), as Form 8825 does.
- An individual's Form 4797 uses the same field map for a K-1's net § 1231 gain (see [Rental building sold](#rental-building-sold)); the individual size tiers that include Form 4797 otherwise fill it as before.

**Line 1, column (c).** The December 2025 revision added codes for "other information" about acquisitions and dispositions, required only of an entity that files Schedule M-3. Such an entity enters C (taxable acquisition, § 1012) for the property bought during the year and G (taxable disposition, § 1001) for the one furnishings were sold out of, and a statement after Form 8825 describes each (dates, cost and where the amounts are reported; text only, so the answer key gets no new amounts). Others leave the column blank, as the instructions allow. Across seeds 1–200, 85 of the 180 rental partnerships with Schedule M-3 carry a code (57 C, 39 G); S corporations that would need Schedule M-3 are skipped, so none does.

Rescaling the properties moves total assets a little. Across seeds 1–200, four partnerships drop just under $10 million (no Schedule M-3) and one eight-property partnership under $50 million (Schedule M-1 instead of M-3 Parts II and III); none is skipped that wasn't before. A household's K-1 doesn't change, though its K-3 can, since it follows the partnership's gross income.

### Rental building sold

About 12% of the household's rental K-1s (partnerships and S corporations; not trusts) are from an entity that sold one of its rental buildings, with its land, during the year. The draw is in `drawBuildingSale` (`src/faker/k1.ts`, its own seeded stream), so the household K-1 and the entity return read the same sale: the K-1 gets the household's share of the net § 1231 gain (1065 box 10, 1120-S box 9) and of the unrecaptured § 1250 gain (box 9c, 8c), and item L's current-year increase includes the gain. In the `k1_investor` households (seeds 1–200) that is 134 of 1,139 eligible K-1s, in 99 households; 27 of the sales, in 25 households, are at a loss.

- **The sale.** A building of $250,000 to $1.5 million (single-family, multi-family or commercial), land 15% to 30% of the total, bought 3 to 20 years before and sold in February to November for 105% to 145% of what it cost. Depreciation is straight line, mid-month (27.5 or 39 years), so there is no § 1250 recapture (line 26g is zero) and the whole depreciation is unrecaptured § 1250 gain.
- **At a loss.** A building bought within the last ten years sells, 40% of the time, for 70% to 95% of its adjusted basis (the land for the same fraction of its cost): a net § 1231 loss and no unrecaptured § 1250 gain. These draws come after the rest, so a sale at a gain kept its figures when losses were added. A loss the household's capital account (partnership) or stock basis (S corporation, Form 7203) couldn't absorb is drawn again as a gain, so no § 1231 loss is limited by basis; the entity reads the choice from the K-1's sign.
- **Form 8825.** The sold property is one of the properties (never the one bought during the year; an entity with a sale has at least two). It is rented only until the sale, with no mortgage, and line 14 has its depreciation to the month of sale.
- **Form 4797.** The building is in Part III (the column after any furnishings: lines 19 to 24, 26a to 26g), and its gain goes through line 32 to Part I line 6. The land is a Part I line 2 row. Line 1a is the price of both (Form 1099-S), and line 7 is Schedule K's net § 1231 gain (1065 line 10, 1120-S line 9), with the unrecaptured gain on line 9c (8c). A building sold at a loss isn't Part III property: it is a Part I line 2 row above its land, with its depreciation in column (e), and line 7 is the net loss.
- **The books.** The building and land are on Schedule L at January 1 (with depreciation to then) and gone at year end. The gain is in book income (Schedule M-2; an S corporation's AAA). Schedule M-3 (Form 1065) puts it on Part II line 21g. Schedule K-2 Part II line 15 holds it as U.S. source. A loss reduces the AAA (Schedule M-2 line 5), is on M-3 line 21g as a negative amount, and is Schedule K-2 Part II line 30 (net § 1231 loss), U.S. source.
- **The 1040.** See [docs/tax-model.md](tax-model.md) (Schedules K-1).

## Not built yet

A corporation that needs one of these is skipped, and the command says why:

- **An owner's W-2 larger than the corporation's W-2 wages** as the K-1 implies them. This is about 1%; fixing it would change the household's K-1.

- **Total assets of $10 million or more.** These need Schedule M-3. Three of the 136 rental corporations in the test households (seeds 100–159 of `k1_investor` and the random households) are this large, all where the household owns a small share of a large profit or loss; no business corporation is.

Still to come:

- **Foreign business income** behind the larger foreign taxes on 119 partnerships, which get neither Schedule K-2 nor an exception (see [Schedules K-2 and K-3](#schedules-k-2-and-k-3)).
