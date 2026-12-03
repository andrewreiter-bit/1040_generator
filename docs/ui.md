# The app: generating returns without the command line

The 1040 Generator has a small app that runs in your web browser. It does the same work as the `npm run` commands, so you don't need a terminal once it's set up. It runs only on your own computer: nothing is sent anywhere.

It has three screens: **Generate** makes packets, **Review** shows a packet beside its answer key, and **Profiles** builds a new kind of household with checkboxes.

## One-time setup (Mac)

1. Install Node.js from [nodejs.org](https://nodejs.org) (the LTS version).
2. Get the project folder, and the `forms_2025/` and `templates_2025/` folders, from a developer. Put those two folders inside the project folder.
3. In Finder, double-click **Start 1040 Generator.command** in the project folder. The first time, macOS may say it's from an unidentified developer: right-click it, choose **Open**, then **Open** again.

The first start installs the packages (a minute or two). After that a Terminal window opens and the app opens in your browser at http://localhost:5174. **Leave the Terminal window open while you use the app**; close it to stop.

## One-time setup (Windows PC)

1. Install Node.js from [nodejs.org](https://nodejs.org): download the **LTS** Windows installer (`.msi`), run it and accept the defaults. You don't need the optional "Tools for Native Modules".
2. Get the project folder, and the `forms_2025/` and `templates_2025/` folders, from a developer. If they come as a `.zip`, right-click it, choose **Extract All**, and use the extracted folder: the app can't run from inside the zip. Put the two forms folders inside the project folder.
3. In File Explorer, double-click **Start 1040 Generator.cmd** in the project folder. (If File Explorer hides file extensions, it shows as **Start 1040 Generator**, with a gear icon.) The first time, Windows may say "Windows protected your PC": click **More info**, then **Run anyway**.

The first start installs the packages (a minute or two). After that a black Command Prompt window stays open and the app opens in your browser at http://localhost:5174. **Leave that window open while you use the app**; close it to stop. If Windows Firewall asks about Node.js, you can click **Cancel**: the app only talks to your own computer.

## If something is missing

If something is missing (Node.js, the packages, the forms), the app says so at the top of the page and what to do.

Developers can start it with `npm run ui` instead.

## Generate

1. **What to make.**
   - **Returns**: one complete, tax-consistent packet per tax year, with its answer key. The same as `./generate_returns.sh`.
   - **Page tiers**: long packets sized by page count (10 to 2,000 pages) for volume and layout testing. They aren't tax-consistent. The same as `npm run fill:<tier>`.
2. **Profile** and **seed.** The profile is the kind of household; the seed picks the household. The same profile and seed always give the same household, so you can make it again later. Each year uses its own seed, the one you pick plus (year − 2022): 2025 is seed + 3, as `generate_returns.sh` does, so the app and the script make the same household.
3. **Tax years** (returns) or **tiers**. Only years whose forms are in the project folder are listed. 2026 appears once its forms are downloaded.
4. **Options.**
   - *Worksheets and return summary*: the computation worksheets and a one-page summary in front of Form 1040.
   - *Always itemize*: every return gets Schedule A.
   - *Copy B only*: W-2s, 1099s and 1098s keep only the copy the taxpayer files with, instead of every copy.
   - *Labelled errors*: plants that many mistakes in each return and lists them in its answer key.
   - *Scan look*: makes the packet look scanned (image only, slightly tilted and noisy): light, office or fax.
5. Click **Generate**. The run appears on the right with a progress bar. You can queue more runs; they go one at a time. **Cancel** stops a run.

When a run finishes it lists its packets, each with **Open**, **Download** and **Answer key**, and **Show folder** opens its folder in Finder or File Explorer.

## Review

Review lists every packet under `output/`, grouped by folder, newest first, including ones made with the `npm run` commands. Each shows its page count and badges for labelled errors, worksheets and the scan look. Tick **With errors** or **With worksheets** to list only those. **Refresh** picks up new packets.

Pick a packet and it opens in the middle; the answer key is on the right:

- **Errors**: each labelled error, with what the return should show and what it shows. Click one to go to its page; the wrong amount is outlined in orange. A missing document lists the amounts it would have had.
- **Worksheets**: the filing instructions, income documents list, return summary and computation worksheets, line by line. Click a title to go to its page.
- **Documents**: every document in the packet and its pages; the one you're on is shaded. Click to go to it.
- **This page**: every filled field on the current page and its value. Point at a row to outline that field.
- **Summary**: the household and the return's main totals (income, AGI, tax, refund or amount owed).

Turn pages with the arrows, the page box or the ← → keys; − and + zoom. **Open PDF** opens the file in a new tab.

## Profiles

A profile decides what kind of household a return is built for. The Profiles screen writes a new one, a JSON profile spec in `profiles/<name>.json` ([docs/profiles.md](profiles.md) explains the format), by ticking boxes instead of editing the file:

1. **Start from** a blank profile or one of your saved specs. Built-in profiles (`factory_*.ts`) can't be edited here, but any profile can be the one households are **drawn from**.
2. Give it a **name** (lowercase, such as `retired_couple_fl`) and a one-sentence **description**.
3. Tick or fill in what every household must have. Leave a box empty to accept anything; a range with only one end filled is open at the other (age `65` to blank means 65 and over).
   - **Who they are:** filing status, children, the main filer's age, states.
   - **Income:** W-2 wages, AGI, and kinds of income (Social Security, a pension, rental property, a business and so on).
   - **Forms** the return must or must not include.
   - **Add to every household:** itemized deductions, depreciation, estimated payments, broker-statement trades, Schedules K-1.
   - **Names**, if you want a particular surname.
4. **Check** runs on its own a moment after you stop changing things: how many of 400 sample households match, which conditions rule out the most, and eight sample households (2025) with their AGI and refund or amount owed. If nothing matches, loosen the condition named first.
5. **Save** writes `profiles/<name>.json`. It also sets `maxAttempts` high enough for the match rate, as `npm run profile:check -- --fix` does. Saving over an existing spec asks first. The new profile appears in the Generate screen's list straight away.

The **Profile file** box shows the JSON as you go, the same file a developer would write by hand.

## Where the files go

Each run gets its own folder under `output/ui/`, named with the date and profile, and every file name starts with the date, so runs can sit side by side (for example in Google Drive):

```
output/ui/2026-12-02_rivera_mfj/
  2026-12-02_rivera_mfj_2025_return.pdf
  2026-12-02_rivera_mfj_2025_return.json    the answer key
  manifest.csv, manifest.jsonl              one row per packet
  settings.json                             what you picked, to make the run again
```

A second run of the same profile on the same day goes to `2026-12-02_rivera_mfj_v2/`, with files named `2026-12-02_v2_…`. Page tiers go to `<date>_<profile>_tiers/`. This is the same dated copy that `npm run stamp` makes.

## For developers

- `npm run ui` builds the screens (`ui/dist/`) and starts the server (`ui/server/server.ts`) on 127.0.0.1:5174, then opens the browser. `NO_OPEN=1` skips the browser; `PORT` changes the port.
- `npm run ui:dev` (Mac and Linux; it uses `sh`) runs the server and Vite's dev server (http://127.0.0.1:5173, hot reload, `/api` passed through to 5174).
- `npm run ui:typecheck` checks the screens; `npm run typecheck` covers the server.
- The server runs the existing npm scripts one job at a time, each into a work folder (`OUTPUT_DIR`), then `npm run stamp` makes the dated copy. `ui/server/plan.ts` turns a request into the commands and holds the prerequisite checks; `tests/unit/ui-plan.test.ts` tests it.
- File requests are limited to `output/`. Jobs live in memory, so the list clears when the server stops; the folders stay.
- `GET /api/runs` (`listRuns` in `plan.ts`) finds the packets for Review: any folder up to three levels under `output/` with answer keys whose PDF exists.
- Profiles: `POST /api/profiles/check` runs `ui/server/profile-tool.ts` in a child process (the spec on stdin, JSON out; nothing is saved), and `POST /api/profiles/save` validates with `validateSpec` and writes the file (`saveSpec` in `plan.ts`; it won't replace a built-in profile, or an existing spec without `overwrite`). The form ↔ spec mapping is `ui/web/src/spec-form.ts`.
- The screens are React + TypeScript (`ui/web/`), built with Vite; Review draws pages with pdf.js (`pdfjs-dist`). Highlights use each field's `rect` from the answer key.
