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

- **The household's people.** Names, dates of birth and SSNs come straight from our return, with `meta.preserve_ids: true`, so the skill keeps the household's SSNs as they are. Dependents have a birth year only, so the month and day of their date of birth come from their SSN (the same every run), and a child born during the year is covered on Form 1095-A from that date. `preserve_ids` covers only the household: the skill replaces any issuer EIN that fails its format rules (prefixes such as 96 or 97 are never issued), and the converter names each one, because that document will then show a different number from our return.
- **Every information return we model:** W-2s, 1099-INT, 1099-DIV, 1099-R, SSA-1099, 1099-G, 1098-T, 1098-E and 1095-A, plus Schedules K-1. Payers in our model without an address (1099-INT and 1099-DIV payers, student loan lenders) get a PO box in the household's city.
- **Publicly traded partnership K-1s,** as limited partnership K-1s whose section 199A statement has one line: the PTP's income (box 1, plus any section 751 gain on units sold), marked PTP, with no W-2 wages or UBIA. Without it the skill would make up a line marked "not a PTP", with estimated wages and UBIA. Units sold during the year carry over too:
  - box 20, code AB: the section 751 gain;
  - a footnote with the K-1's sales schedule: the units, dates, proceeds, original cost, adjusted basis, the capital gain or loss and its Form 8949 code B adjustment, and any unrecaptured section 1250 gain;
  - item L's other decrease: the capital of the units sold, so the capital account foots;
  - the final K-1 box, when every unit is sold;
  - item K at year end, since the skill fills only that column. Item J keeps the beginning percentage in both columns, and the converter says so.

  The broker's sale stays at the original cost, as the 1099-B reports it.
- **One brokerage statement per broker,** with every sale and any consolidated 1099-INT and 1099-DIV. The skill doesn't fill Form 1099-B, so sales always appear on a broker statement. A sale whose basis the broker didn't report gets a client note in the organizer with the basis from the client's records, so the amount on the return has a source.
- **Schedule C from our computed lines,** so its net profit matches ours. The P&L's expense lines that the skill has no field for (such as depreciation or commissions) go in its "other expenses" list.
- **Rentals, with the documents behind them.** Our model has a rental's mortgage interest and depreciation but no lender or asset list, so the converter makes them up: a Form 1098 from a local lender for the interest, and the building as a fixed asset (residential, straight line over 27.5 years, mid-month, in service a few years back) whose basis gives this year's depreciation exactly. The skill prints the prior-year depreciation schedule for it.
- **`return_targets`:** our Form 1040 lines 1a, 2b, 3a, 3b, 4b, 5b, 6b, 7, 8, 9, 10, 11, 25a, 25b and 26, Schedule 1 lines 3 and 5, and each Schedule C's line 31. One exception: a disability pension received before minimum retirement age (1099-R code 3) is wages on our line 1h, as the Form 1040 instructions require, but the skill puts every 1099-R on line 5b. So the 1040.5b target is our line 5b plus that pension, and `meta.notes` says so. Line 1a doesn't include it on either side, and lines 9 and 11 are the same.

## Where they differ

The skill computes income through AGI only; tax, credits and the refund are ours alone. The converter names anything it can't carry, in its output and in the profile's `meta.notes`. These are the gaps it knows about:

- **Not in the skill's profile:** HSAs, Schedule A, dependent care, ISOs, W-2G gambling winnings, investment interest, IRA contributions, educator expenses, vehicle loan interest, adoption, self-employed health insurance. Any of these that changes AGI also leaves line 10 or 11 short.
- **In the profile, but not counted by the skill:** unemployment (1099-G box 1), the early withdrawal penalty, K-1 guaranteed payments, K-1 self-employment earnings, a K-1's net section 1231 gain or loss and unrecaptured section 1250 gain, nonrecaptured section 1231 losses from prior years (`prior_year.nonrecaptured_1231_losses`) (1065 boxes 10 and 9c, 1120-S boxes 9 and 8c; the skill has no Form 4797, Schedule D line 11 or Schedule 1 line 4), rental income on an estate or trust K-1, and federal tax withheld on a broker statement (line 25b).
- **PTP units sold:** the skill counts the broker's sale at its original cost. It has no Form 4797 line 10 for the section 751 gain and no code B adjustment on Form 8949, so lines 7 to 11 differ by those amounts. Section 469(k), which nets each PTP on its own, isn't applied either. Read back, box 20 code AB is named as not carried: nothing ties it to the broker's sale.
- **Counted differently:** the skill treats every rental as passive and uses a simplified Form 8582; it reads an IRA's taxable amount from 1099-R box 2a, ignoring Form 8606 basis; and it puts a disability pension received before minimum retirement age on line 5b, where we report it as wages on line 1h (the 5b target allows for this, so it ties).

A difference outside this list is worth a look: one of the two engines is wrong.

`tests/unit/workpaper-profile.test.ts` redoes the skill's arithmetic (its `calc.py`) on profiles from every built-in profile: the income lines, Schedule C, rentals and retirement for every household, and lines 6b, 8, 9, 10, 11, 25a, 25b and 26 for households with nothing left out that changes them, no K-1s and no rental loss. It checks each lands on our line, within $1 as the skill's own check does: the student loan interest worksheet rounds its phase-out fraction to three places, the skill doesn't. It doesn't run the skill, so a full build is the real test.

## A return from a workpaper

The reverse direction files the return that one of the skill's client packets supports. Give `npm run workpaper:return` a scenario folder the skill built, or a profile .json:

```bash
npm run workpaper:return -- output/2026-12-04_review/workpaper/RIVERA-2025-103
```

In the app, pick **From a workpaper** on the Generate screen ([docs/ui.md](ui.md#from-a-workpaper)).

From a folder it reads `preparer/<scenario_id>_profile.json`, the built profile, whose ID numbers are the ones printed on the client documents. It fills the return for the profile's tax year into a `return/` folder in the scenario folder (`--out` picks another), as `<scenario_id>_return.pdf` with its answer key. The answer key gets a `workpaper` section: what wasn't carried, the lines expected to differ, the skill's planted issues, and our lines beside the skill's answer key. With no build yet, it compares with the profile's `return_targets` instead. Each note that changes a line the skill checks starts with those lines, so a line that differs prints as `differs (expected)` or `differs (not carried)`. It exits with 1 only when a line differs that no note names.

The same profile works anywhere a profile name does, as `workpaper:<path>`, for its own tax year only:

```bash
npm run fill:common -- --profile "workpaper:$PWD/output/2026-12-04_review/workpaper/RIVERA-2025-103/preparer/RIVERA-2025-103_profile.json" -y 2025 --merge
```

**What counts as right.** The documents as the skill's engine counts them, so lines 1a through 11 and the payments tie to its answer key:

- **Planted issues stay planted.** A 1099-NEC that isn't tied to a Schedule C isn't counted (neither side counts it), a federal estimate applied to another year stays off line 26, and Schedule C receipts come from the books (`receipts_detail`), not the 1099-NECs.
- **Where the law counts something the skill leaves out,** our return counts it and the answer key names the line: unemployment, K-1 guaranteed payments, half the self-employment tax on K-1 self-employment earnings, a K-1's net section 1231 gain (lines 7, 9 and 11) or loss (Schedule 1 lines 4 and 10, and lines 8, 9 and 11), the early withdrawal penalty, broker withholding, and rental income on an estate or trust K-1. With Social Security in the household, each can also move line 6b, and the note says so.
- **Not carried,** and named: tax-exempt interest, foreign tax, a taxable state refund, 1041 box 5, 1099-R codes we don't model, and vehicle methods other than the standard mileage rate. The state refund and 1041 box 5 change lines 8, 9 and 11; tax-exempt interest can change taxable Social Security.
- **Other income** (1099-MISC box 3, and box 3 or box 8 substitute payments on a broker statement) goes on Schedule 1 line 8z, as in the skill. Going the other way, our line 8z items become a 1099-MISC box 3 in the profile.
- **Computed the skill's way:** depreciation from its fixed assets (MACRS half-year, or straight line mid-month for buildings), 2026 mileage split evenly across the July 1 rate change unless the profile says otherwise, the simplified home office, and royalties on Schedule E or Schedule C as the profile treats them.
- **Made up, from a seed fixed by the scenario ID:** the phone number and bank account. The return assumes no American opportunity credit was claimed in earlier years.

Everything after AGI is ours alone. A profile written from one of our returns comes back to the same lines, apart from what that profile couldn't carry: Rivera's return from its built packet ties on all 17 lines but has no dependent care credit, since the skill's profile has no place for it. The skill's own Harper example ties on all 18.

`tests/unit/workpaper-return.test.ts` round-trips our built-in profiles, checks a hand-written profile line by line, and adds each item the skill leaves out to a household on its own, with and without Social Security, to check its note names every line it moves.

## Planted issues on both sides

A review exercise needs mistakes to find. They can be planted on both sides of the same household, with one answer key for both:

- **In the return packet:** our labelled errors, from `--errors` when the return is made (math, transposed digits, a source document that disagrees, a wrong SSN, a missing document or schedule).
- **In the client documents:** `npm run workpaper:profile -- <keys> --plant <n|types>` plants issues in the profile, which the skill's build carries into the documents. `--plant-seed` varies which ones without changing the household.

| Type | In the client documents | The right handling |
|---|---|---|
| `wrong-year-estimate` | An extra federal estimated payment made in January and applied to the prior year | Leave it off line 26 |
| `corrected-form` | A broker's original composite with a different 1099-DIV box 1b, and a CORRECTED one | Use the corrected box 1b on line 3a |
| `nec-vs-books` | A customer's 1099-NEC reports more than the books show from them | Report the books' receipts on Schedule C line 1 |
| `contradicting-note` | The client's handwritten note puts their wages at a figure that isn't the W-2's | Use the W-2 on line 1a |

Each one is a trap whose right handling gives the return we already computed. So the profile's `return_targets` don't change, the skill's lines still tie, and the return in our answer key is right for both packets. Each goes in the profile's `planted_issues`, with a `doc_ref` naming the document IDs the skill's checks use. That way the skill marks its own warnings about them as planted, and the comparison doesn't show them as problems. A type the household has no place for is skipped and named: corrected forms need dividends on a broker composite (`k1_investor` has them), `nec-vs-books` needs a Schedule C, and `contradicting-note` needs a W-2.

When a household has an issue on either side, `<key>_combined_answer_key.json` (and a `.md` to read) goes beside its profile. It lists every issue, with its side, type, document and line, the right value and what's shown, and what the reviewer should do. For a document issue, "shown" is what the line would be if the trap were taken. `--compare` (or the app, after the skill's build) adds the build's result: whether the lines still tie, and which document issues the skill's own checks flagged as planted. The skill compares a client's handwritten note or email against the W-2s, so a contradicting note is flagged too; the summary names any document issue the checks missed.

```bash
npm run workpaper:profile -- output/2026-12-04_review --plant 3
```

In the app, tick *With workpaper* and set *Document issues per return*, together with *Labelled errors per return* ([docs/ui.md](ui.md#with-workpaper)).

`tests/unit/workpaper-combined.test.ts` checks each type's documents and `doc_ref`, that a planted profile still files our return, and the combined key before and after a stand-in build. `tests/unit/workpaper-profile.test.ts` redoes the skill's arithmetic on planted profiles and checks every line is unchanged.
