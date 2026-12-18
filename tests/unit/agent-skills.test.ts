/**
 * What AI agents (Codex, Claude Code) rely on: `npm run -s generate` prints nothing but its result on stdout,
 * gives the answer key's summary for the households `fill --profile` makes, finds what `--topic` asks for, and
 * the skills in .claude/skills and .agents/skills are the same files.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { loadProfile } from "../../src/faker/profiles";
import { computeReturn } from "../../src/tax/compute";
import { summary } from "../../src/packet/answer-key";
import { TOPICS } from "../../src/faker/topics";

const ROOT = path.resolve(__dirname, "..", "..");
const run = (...args: string[]) => execFileSync(process.execPath, ["--require", "ts-node/register/transpile-only", "scripts/generate.ts", ...args],
  { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

test("the skills in .claude/skills and .agents/skills are the same files", () => {
  const list = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? list(path.join(dir, e.name)).map((f) => path.join(e.name, f)) : [e.name])).sort();
  const claude = path.join(ROOT, ".claude", "skills"), codex = path.join(ROOT, ".agents", "skills");
  const files = list(claude);
  assert.deepEqual(list(codex), files);
  assert.ok(files.includes(path.join("generate-returns", "SKILL.md")));
  for (const f of files) assert.equal(fs.readFileSync(path.join(codex, f), "utf8"), fs.readFileSync(path.join(claude, f), "utf8"), `${f} differs; copy .claude/skills over .agents/skills`);
  for (const f of files.filter((x) => x.endsWith("SKILL.md"))) {
    const head = fs.readFileSync(path.join(claude, f), "utf8").match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
    assert.match(head, /^name: [a-z0-9-]+$/m, `${f}: name`);
    assert.match(head, /^description: .{50,}$/m, `${f}: description`);
  }
});

test("generate: stdout is JSON only, and the summary is the answer key's for the household fill makes", () => {
  const out = JSON.parse(run("rivera_mfj", "--seed", "103", "--count", "2"));
  assert.equal(out.profile, "rivera_mfj");
  assert.deepEqual(out.households.map((h: any) => h.seed), [103, 104]);
  const make = loadProfile("rivera_mfj");
  for (const h of out.households) {
    const t = make(h.seed, 2025);
    assert.deepEqual(h.summary, JSON.parse(JSON.stringify({ ...summary(computeReturn(t)), filingStatus: t.filingStatus })));
    assert.ok(h.forms.includes("f1040"));
    assert.match(h.fill, new RegExp(`--profile rivera_mfj -y 2025 --seed ${h.seed} `));
  }
});

test("generate: an inline spec, markdown, topics, and errors on stderr with exit 1", () => {
  const spec = JSON.parse(run("--spec", '{"match":{"filingStatus":"HOH"}}', "--seed", "5"));
  assert.equal(spec.households[0].household.filingStatus, "HOH");
  assert.match(spec.households[0].fill, /^Save the spec/);
  const md = run("young_family", "--seed", "101", "--format", "md");
  assert.match(md, /^# young_family, 2025/);
  assert.match(md, /\| AGI \(11\) \| \$[\d,]+ \|/);
  for (const x of ["ptpSale", "unrecaptured1250"]) assert.ok(x in TOPICS);
  const found = JSON.parse(run("k1_investor", "--topic", "ptpSale,unrecaptured1250", "--count", "2"));
  assert.equal(found.search.found, 2);
  for (const h of found.households) for (const x of ["ptpSale", "unrecaptured1250"]) assert.ok(h.topics.includes(x), `seed ${h.seed}: ${x}`);
  const bad = spawnSync(process.execPath, ["--require", "ts-node/register/transpile-only", "scripts/generate.ts", "no_such_profile"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout, "");
  assert.match(bad.stderr, /No profile "no_such_profile"/);
});
