# Workpapers for a generated return (prototype)

The **Tax Workpaper Builder** skill, Blue J's `build-workpaper-packet` plugin by Tanner Gantzert, builds a synthetic client file from a client profile JSON. That file is the client's documents (W-2s, 1099s, brokerage statements, a P&L, rental statements, an organizer), an Excel tie-out workpaper, and an answer key. `npm run workpaper:profile` writes that profile from one of our returns. The skill then builds the documents and workpaper for the **same household**, so a review workflow gets three matching pieces:

| Piece | From |
|---|---|
| Client documents and the Excel tie-out workpaper | the skill |
| The return (Form 1040 and schedules, through the refund) | this generator |
| Answer keys | both: the skill's for the documents through AGI, ours for the return |

The skill isn't part of this repo. Install it from the plugin, or keep its folder anywhere; the steps below use its path.

In the app, tick **With workpaper** on the Generate screen to do all of this for a run: the profiles, the skill's build and the comparison ([docs/ui.md](ui.md#with-workpaper)).

## Steps

1. **Make the returns**, in the app or with `./generate_returns.sh`, as usual.
2. **Write the profiles.** Give an answer key or a whole run folder:

   ```bash
   npm run workpaper:profile -- output/2026-12-02_review
   ```

   This writes `<packet>_workpaper_profile.json` into a `workpaper/` folder beside the answer keys (`--out` picks another folder) and lists, for each household, anything the skill's profile can't hold.
3. **Build each one with the skill** (Python 3 with `reportlab`, `pypdf` and `openpyxl`):

   ```bash
   cd "$HOME/Downloads/Tax workpaper builder/skills/build-workpaper-packet/scripts" && python3 build.py ~/1040_generator/output/2026-12-02_review/workpaper/2026-12-02_rivera_mfj_2025_return_workpaper_profile.json --out ~/1040_generator/output/2026-12-02_review/workpaper
   ```

   The scenario folder, such as `workpaper/RIVERA-2025-103/`, holds `client_documents/` and `preparer/`. The skill's own **Return target** findings in `preparer/*_answer_key.json` say whether each of our lines ties.
4. **Compare** the skill's answer key with our return, line by line:

   ```bash
   npm run workpaper:profile -- --compare output/2026-12-02_review/2026-12-02_rivera_mfj_2025_return.json output/2026-12-02_review/workpaper/RIVERA-2025-103/preparer/RIVERA-2025-103_answer_key.json
   ```

   Lines within $1 tie, as in the skill's own check. It exits with 1 when a line differs, and lists the skill's warnings and errors.

## What the profile carries

- **The household's people.** Names, dates of birth and SSNs come straight from our return, with `meta.preserve_ids: true`, so the skill keeps the household's SSNs as they are. Dependents have a birth year only, so their date of birth is July 1 of that year. `preserve_ids` covers only the household: the skill replaces any issuer EIN that fails its format rules (prefixes such as 96 or 97 are never issued), and the converter names each one, because that document will then show a different number from our return.
- **Every information return we model:** W-2s, 1099-INT, 1099-DIV, 1099-R, SSA-1099, 1099-G, 1098-T, 1098-E and 1095-A, plus Schedules K-1. Payers in our model without an address (1099-INT and 1099-DIV payers, student loan lenders) get a PO box in the household's city.
- **One brokerage statement per broker,** with every sale and any consolidated 1099-INT and 1099-DIV. The skill doesn't fill Form 1099-B, so sales always appear on a broker statement. A sale whose basis the broker didn't report gets a client note in the organizer with the basis from the client's records, so the amount on the return has a source.
- **Schedule C from our computed lines,** so its net profit matches ours. The P&L's expense lines that the skill has no field for (such as depreciation or commissions) go in its "other expenses" list.
- **Rentals, with the documents behind them.** Our model has a rental's mortgage interest and depreciation but no lender or asset list, so the converter makes them up: a Form 1098 from a local lender for the interest, and the building as a fixed asset (residential, straight line over 27.5 years, mid-month, in service a few years back) whose basis gives this year's depreciation exactly. The skill prints the prior-year depreciation schedule for it.
- **`return_targets`:** our Form 1040 lines 1a, 2b, 3a, 3b, 4b, 5b, 6b, 7, 8, 9, 10, 11, 25a, 25b and 26, Schedule 1 lines 3 and 5, and each Schedule C's line 31. One exception: a disability pension received before minimum retirement age (1099-R code 3) is wages on our line 1h, as the Form 1040 instructions require, but the skill puts every 1099-R on line 5b. So the 1040.5b target is our line 5b plus that pension, and `meta.notes` says so. Line 1a doesn't include it on either side, and lines 9 and 11 are the same.

## Where they differ

The skill computes income through AGI only; tax, credits and the refund are ours alone. The converter names anything it can't carry, in its output and in the profile's `meta.notes`. These are the gaps it knows about:

- **Not in the skill's profile:** HSAs, Schedule A, dependent care, ISOs, W-2G gambling winnings, investment interest, IRA contributions, educator expenses, vehicle loan interest, adoption, self-employed health insurance. Any of these that changes AGI also leaves line 10 or 11 short.
- **In the profile, but not counted by the skill:** unemployment (1099-G box 1), the early withdrawal penalty, K-1 guaranteed payments, K-1 self-employment earnings, rental income on an estate or trust K-1, and federal tax withheld on a broker statement (line 25b).
- **Counted differently:** the skill treats every rental as passive and uses a simplified Form 8582; it reads an IRA's taxable amount from 1099-R box 2a, ignoring Form 8606 basis; and it puts a disability pension received before minimum retirement age on line 5b, where we report it as wages on line 1h (the 5b target allows for this, so it ties).

A difference outside this list is worth a look: one of the two engines is wrong.

`tests/unit/workpaper-profile.test.ts` redoes the skill's arithmetic (its `calc.py`) on profiles from every built-in profile: the income lines, Schedule C, rentals and retirement for every household, and lines 6b, 8, 9, 10, 11, 25a, 25b and 26 for households with nothing left out that changes them, no K-1s and no rental loss. It checks each lands on our line, within $1 as the skill's own check does: the student loan interest worksheet rounds its phase-out fraction to three places, the skill doesn't. It doesn't run the skill, so a full build is the real test.

## Next steps

- Plant errors on both sides: our `--errors` in the return, and the skill's `planted_issues` in the documents, in one combined answer key.
- A "With workpaper" option on the app's Generate screen, once the skill can be installed where the app runs.
- The reverse direction: a return from one of the skill's profiles.
