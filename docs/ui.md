# The app: generating returns without the command line

The 1040 Generator has a small app that runs in your web browser. It does the same work as the `npm run` commands, so you don't need a terminal once it's set up. It runs only on your own computer: nothing is sent anywhere.

It has three screens: **Generate** makes packets, **Review** shows a packet beside its answer key, and **Profiles** builds a new kind of household with checkboxes.

## Setup

Setup takes about ten minutes. Each step is a command to copy and paste: on a Mac into **Terminal** (in Applications → Utilities), on a PC into **PowerShell** (search for it in the Start menu). Paste one block, press Return, and wait for it to finish before the next.

You'll need the forms file, `1040_forms_2025.zip`, from whoever runs the project. It holds the `forms_2025/` and `templates_2025/` folders, which aren't on GitHub. Save it to your **Downloads** folder.

### Mac

1. **Install Node.js.** Download the LTS installer from [nodejs.org](https://nodejs.org) and run it. Then check it worked (it prints a version such as `v24.11.0`):

   ```bash
   node --version
   ```

2. **Get the project.** This puts it in a folder called `1040_generator` in your home folder. If a box asks to install the "command line developer tools", click **Install**, wait for it to finish, and paste the command again.

   ```bash
   cd ~ && git clone https://github.com/andrewreiter-bit/1040_generator.git
   ```

3. **Add the forms and install the packages** (a minute or two):

   ```bash
   cd ~/1040_generator && unzip -oq ~/Downloads/1040_forms_2025.zip && npm install
   ```

4. **Start the app.** It opens in your browser at http://localhost:5174.

   ```bash
   cd ~/1040_generator && npm run ui
   ```

### Windows PC

1. **Install Node.js and Git.** Accept any prompts. Then **close PowerShell and open a new one**, so it can find them.

   ```powershell
   winget install -e --id OpenJS.NodeJS.LTS; winget install -e --id Git.Git
   ```

   In the new window, check they worked (each prints a version):

   ```powershell
   node --version; git --version
   ```

2. **Get the project.** This puts it in a folder called `1040_generator` in your home folder.

   ```powershell
   cd $HOME; git clone https://github.com/andrewreiter-bit/1040_generator.git
   ```

3. **Add the forms and install the packages** (a minute or two):

   ```powershell
   cd $HOME\1040_generator; Expand-Archive -Force "$HOME\Downloads\1040_forms_2025.zip" .; npm.cmd install
   ```

4. **Start the app.** It opens in your browser at http://localhost:5174. If Windows Firewall asks about Node.js, you can click **Cancel**: the app only talks to your own computer.

   ```powershell
   cd $HOME\1040_generator; npm.cmd run ui
   ```

   (Use `npm.cmd`, not `npm`: PowerShell's default settings can block plain `npm` with "running scripts is disabled on this system".)

## Every time after that

Start the app with the same command as step 4. **Leave the Terminal or PowerShell window open while you use the app**; close it, or press Ctrl+C in it, to stop.

| | Mac (Terminal) | PC (PowerShell) |
|---|---|---|
| Start the app | `cd ~/1040_generator && npm run ui` | `cd $HOME\1040_generator; npm.cmd run ui` |
| Get the latest version | `cd ~/1040_generator && git pull && npm install` | `cd $HOME\1040_generator; git pull; npm.cmd install` |

Getting the latest version keeps your forms folders, saved profiles and generated packets: they aren't part of what `git pull` changes.

Instead of typing the start command, you can double-click **Start 1040 Generator.command** (Mac) or **Start 1040 Generator.cmd** (PC) in the `1040_generator` folder. The first time, macOS may say it's from an unidentified developer (right-click it, choose **Open**, then **Open** again), and Windows may say "Windows protected your PC" (click **More info**, then **Run anyway**).

## If something goes wrong

- **The app says "Not ready yet"** at the top of the page: it names what's missing (Node.js, the packages, the forms) and what to do.
- **`command not found: npm`** (Mac) or **`npm.cmd is not recognized`** (PC): Node.js isn't installed, or the window was opened before it was. Close the window, open a new one and try again.
- **`unzip: cannot find or open`** or **`Expand-Archive: ... does not exist`**: the forms file isn't in Downloads under the name `1040_forms_2025.zip`. Move or rename it, then repeat step 3.
- **`destination path '1040_generator' already exists`**: the project is already there; skip to step 3.
- **The app shows no 2025 in the tax years**: the forms folders didn't land in the project folder. Repeat step 3.
- **Port 5174 is in use**: the app is probably already running in another window. Use that one, or close it first.

## For whoever sends the forms file

Make it once from the project folder (Mac):

```bash
cd ~/1040_generator && zip -rq ~/Desktop/1040_forms_2025.zip forms_2025 templates_2025
```

This puts `1040_forms_2025.zip` (about 35 MB) on your Desktop, with the two folders at its top level, ready to share on Google Drive. When the 2026 forms are ready, do the same with `forms_2026` and `templates_2026`.

## Generate

1. **What to make.**
   - **Returns**: one complete, tax-consistent packet per tax year, with its answer key. The same as `./generate_returns.sh`.
   - **Page tiers**: long packets sized by page count (10 to 2,000 pages) for volume and layout testing. They aren't tax-consistent. The same as `npm run fill:<tier>`.
   - **From a workpaper**: the return that a Tax Workpaper Builder client packet supports. See [From a workpaper](#from-a-workpaper) below.
2. **Profile** and **seed.** The profile is the kind of household; the seed picks the household. The same profile and seed always give the same household, so you can make it again later. Each year uses its own seed, the one you pick plus (year − 2022): 2025 is seed + 3, as `generate_returns.sh` does, so the app and the script make the same household.
3. **Tax years** (returns) or **tiers**. Only years whose forms are in the project folder are listed. 2026 appears once its forms are downloaded.
4. **Options.**
   - *Worksheets and return summary*: the computation worksheets and a one-page summary in front of Form 1040.
   - *Always itemize*: every return gets Schedule A.
   - *Copy B only*: W-2s, 1099s and 1098s keep only the copy the taxpayer files with, instead of every copy.
   - *Labelled errors*: plants that many mistakes in each return and lists them in its answer key.
   - *Scan look*: makes the packet look scanned (image only, slightly tilted and noisy): light, office or fax.
   - *With workpaper* (returns only): also makes each return's client file with the Tax Workpaper Builder skill, as in [docs/workpaper.md](workpaper.md). The app always writes the skill's profile for each return. If the skill is set up on your computer, it also runs the skill's build, which makes the client documents, the Excel tie-out workbook and the skill's answer key, and checks that they tie to the return. See [With workpaper](#with-workpaper) below.
5. Click **Generate**. The run appears on the right with a progress bar. You can queue more runs; they go one at a time. **Cancel** stops a run.

When a run finishes it lists its packets, each with **Open**, **Download** and **Answer key**, and **Show folder** opens its folder in Finder or File Explorer.

### With workpaper

The skill isn't part of this project. Each person who wants the full client file needs:

- **The skill's folder** on their computer, such as `Tax workpaper builder` in Downloads. The app looks there first. If it's somewhere else, tick *With workpaper* and enter that folder (the one that holds `skills/build-workpaper-packet`), then click **Save**. The app remembers it in `output/ui/.workpaper-skill.json`.
- **Python 3 with the skill's packages.** On a Mac, run `python3 -m pip install reportlab openpyxl pypdf` in Terminal. On a PC, run `py -3 -m pip install reportlab openpyxl pypdf`.

Under the option, the app says whether it found both. Without them, a run still writes the profile, and you can build it by hand later with the command in [docs/workpaper.md](workpaper.md).

**Document issues per return** (0 to 4), under the option, plants that many issues in each return's client documents: a payment applied to the wrong year, an original and a corrected broker form, a 1099-NEC that disagrees with the books, or a client note that contradicts a W-2. Each is a trap whose right handling is the return as made, so the lines still tie. When a return has document issues or *Labelled errors*, its workpaper gets a **combined answer key** listing both sides, with what's wrong and what to do about each ([docs/workpaper.md](workpaper.md#planted-issues-on-both-sides)).

When the run finishes, its card has a **Workpaper** line for each return. It shows how many of the return's lines the skill's figures tie to, such as "17 of 17 lines tie", and names any line that differs. It also has these links:

- **Profile:** the profile the skill was given.
- **Combined answer key:** every planted issue in the return and the client documents, when there are any. The line under it counts each side and how many document issues the skill's checks flagged as planted.
- **Client documents:** the skill's combined client packet (PDF).
- **Workbook:** the Excel tie-out workbook. Open it in Excel so its formulas calculate.
- **Skill answer key:** the skill's own answer key.
- **Show folder:** the skill's folder for that return.

The line also lists anything the skill can't take from the return, and any warnings from the skill.

### From a workpaper

This goes the other way: you start from a client packet the skill built, and the app files the return its documents support. It's the same as `npm run workpaper:return` ([docs/workpaper.md](workpaper.md#a-return-from-a-workpaper)).

1. Pick **From a workpaper** under *What to make*.
2. Pick the packet. The list shows every packet the skill built under `output/`, newest first, such as the ones a *With workpaper* run makes. A packet marked *profile only* hasn't been built yet, so its return is checked against the profile's return targets instead of the skill's answer key. For a packet somewhere else, pick **Another folder or profile…** and enter the skill's scenario folder (the one holding `preparer/`) or a profile .json.
3. The options that apply are *Worksheets and return summary*, *Copy B only* and *Scan look*. There's no profile or seed: the household and its ID numbers come from the packet, and the tax year is the packet's. Labelled errors aren't offered, since they'd change the lines that should tie.

The run goes to `output/ui/<date>_<scenario ID>_from_workpaper/`. Its card has an **Against the workpaper** section: how many lines tie with the skill's answer key, a table of any line that differs and why (an expected difference, something not carried, or unexplained), the number of planted issues left as the documents show them, and what wasn't carried. When the packet is under `output/`, it also links to the skill's **Client documents** and **Skill answer key**. The return's own answer key has the full comparison in its `workpaper` section.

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
  workpaper/                                with "With workpaper" only
    2026-12-02_rivera_mfj_2025_return_workpaper_profile.json
    RIVERA-2025-103/                        the skill's build: client_documents/ and preparer/
```

A second run of the same profile on the same day goes to `2026-12-02_rivera_mfj_v2/`, with files named `2026-12-02_v2_…`. Page tiers go to `<date>_<profile>_tiers/`. This is the same dated copy that `npm run stamp` makes.

## For developers

- `npm run ui` builds the screens (`ui/dist/`) and starts the server (`ui/server/server.ts`) on 127.0.0.1:5174, then opens the browser. `NO_OPEN=1` skips the browser; `PORT` changes the port.
- `npm run ui:dev` (Mac and Linux; it uses `sh`) runs the server and Vite's dev server (http://127.0.0.1:5173, hot reload, `/api` passed through to 5174).
- `npm run ui:typecheck` checks the screens; `npm run typecheck` covers the server.
- The server runs the existing npm scripts one job at a time, each into a work folder (`OUTPUT_DIR`), then `npm run stamp` makes the dated copy. `ui/server/plan.ts` turns a request into the commands and holds the prerequisite checks; `tests/unit/ui-plan.test.ts` tests it.
- With workpaper: after the dated copy, the server writes the profiles (`writeWorkpaperProfiles` in `src/workpaper/files.ts`, as `npm run workpaper:profile` does). Then, if `skillStatus` in `ui/server/workpaper.ts` finds the skill and a Python with `reportlab`, `openpyxl` and `pypdf`, it runs the skill's `build.py` for each profile from the skill's `scripts/` folder and compares the skill's answer key with the return (`summarizeBuild`). The skill is looked for in `WORKPAPER_SKILL_DIR`, then the folder saved from the screen, then `~/Downloads/Tax workpaper builder`. `tests/unit/ui-workpaper.test.ts` tests this with a stand-in for the build.
- File requests are limited to `output/`. Jobs live in memory, so the list clears when the server stops; the folders stay.
- `GET /api/runs` (`listRuns` in `plan.ts`) finds the packets for Review: any folder up to three levels under `output/` with answer keys whose PDF exists.
- Profiles: `POST /api/profiles/check` runs `ui/server/profile-tool.ts` in a child process (the spec on stdin, JSON out; nothing is saved), and `POST /api/profiles/save` validates with `validateSpec` and writes the file (`saveSpec` in `plan.ts`; it won't replace a built-in profile, or an existing spec without `overwrite`). The form ↔ spec mapping is `ui/web/src/spec-form.ts`.
- The screens are React + TypeScript (`ui/web/`), built with Vite; Review draws pages with pdf.js (`pdfjs-dist`). Highlights use each field's `rect` from the answer key.
