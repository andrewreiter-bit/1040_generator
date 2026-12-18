# 1040 Generator: notes for AI coding agents

This repository builds synthetic US individual tax returns (Form 1040 and its schedules, with the W-2s, 1099s and K-1s behind them) as test data. Every household is made up from a seed. Codex reads this file; Claude Code reads it through `CLAUDE.md`.

## Setup

Node.js 20 or later. From the repository root:

```bash
npm ci
```

That's all a return needs. The blank 2025 IRS forms are in `forms/`.

## Skills

Each skill is in `.agents/skills/` (Codex) and `.claude/skills/` (Claude Code). The two copies are the same, and a test checks that they stay that way.

- **generate-returns** (`.agents/skills/generate-returns/SKILL.md`): test returns for a topic or a kind of household, their lines as JSON or markdown, explaining a line, and filling the PDFs.
- **profile-from-english** (`.agents/skills/profile-from-english/SKILL.md`): turning a plain-English description into a reusable profile, `profiles/<name>.json`.

## Commands

Always use `npm run -s` (silent), so npm's banner stays out of output you read.

| What | Command |
|---|---|
| Compute returns as JSON (no PDFs) | `npm run -s generate -- <profile> --seed 1 --count 3` |
| The same as markdown | add `--format md` |
| Households with a feature | `npm run -s generate -- k1_investor --topic ptpSale --count 2` (list: `--topics`) |
| A one-off kind of household | `npm run -s generate -- --spec '{"match":{"filingStatus":"HOH"}}'` |
| Preview a profile | `npm run -s profile:preview -- <profile> --seeds 10` |
| Check a profile spec | `npm run -s profile:check -- <name> --json --fix` |
| Fill the PDF packet and answer key | `npm run fill:common -- --profile <profile> -y 2025 --seed 1 --merge` |

The profiles are the files in `profiles/`. `docs/profiles.md` documents the spec format, and `docs/tax-model.md` the tax rules the engine follows.

## Ground rules

- **Synthetic data only.** Never put a real person's name, SSN or financial details into a profile, spec or output.
- **Years:**
  - 2025 is the main year.
  - 2023 and 2024 are kept as regression checks.
  - 2026 returns compute, but they have no PDFs until the IRS publishes the final 2026 forms.
- **Output stays out of git.** Packets go to `output/`, which is ignored. Don't commit `output/`, `cache/`, `forms_<year>/` or `templates_<year>/`.
- **Report wrong lines; don't patch around them.** A line that looks wrong is a bug to report with its profile, seed, year and line. Change the tax engine (`src/tax/`) only when asked. After a change, run `npm run typecheck` and `npm test`.
