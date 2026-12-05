/**
 * Packet tests: run `fill` and the validator end to end. They need the IRS forms in forms_2025/ and
 * templates_2025/, which aren't in git, so they skip themselves when those folders are missing (as in CI).
 * The scan test also skips without python3 + pypdfium2, Pillow and numpy.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync, spawnSync } from "child_process";
import { PDFDocument } from "pdf-lib";

const ROOT = path.resolve(__dirname, "..", "..");
const haveForms = fs.existsSync(path.join(ROOT, "forms_2025")) && fs.existsSync(path.join(ROOT, "templates_2025"));
const skip = haveForms ? false : "needs forms_2025/ and templates_2025/ (not in git)";
const havePython = spawnSync(process.env.PYTHON ?? "python3", ["-c", "import pypdfium2, PIL, numpy"]).status === 0;
const COMMON = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).scripts["fill:common"].match(/--forms (\S+)/)[1];

const out = fs.mkdtempSync(path.join(os.tmpdir(), "packets-"));

/** Run fill for one 2025 packet; returns its answer key and page count. */
async function fill(name: string, ...args: string[]) {
  execFileSync(process.execPath, ["--require", "ts-node/register/transpile-only", path.join(ROOT, "scripts", "fill.ts"),
    ...(args.includes("--forms") ? [] : ["--forms", COMMON]), "-y", "2025", "--seed", "101", "--merge", "--clean", "--merge-name", `${name}.pdf`, ...args], {
    cwd: ROOT, env: { ...process.env, OUTPUT_DIR: out, FORMS_DIR: "", TEMPLATES_DIR: "", COPIES: "", ERRORS: "", SCAN: "" }, stdio: "pipe",
  });
  const key = JSON.parse(fs.readFileSync(path.join(out, `${name}.json`), "utf8"));
  const pages = (await PDFDocument.load(fs.readFileSync(path.join(out, `${name}.pdf`)), { ignoreEncryption: true })).getPageCount();
  return { key, pages };
}

test("a normal packet and its answer key agree", { skip }, async () => {
  const { key, pages } = await fill("plain", "--profile", "jordan_single");
  assert.equal(key.packet.pageCount, pages);
  assert.equal(key.packet.profile, "jordan_single");
  assert.equal(key.flags.taxConsistent, true);
  assert.equal(key.documents[0].formId, "f1040");
  for (const d of key.documents) {
    assert.ok(d.pages.start >= 1 && d.pages.end <= pages && d.pages.start <= d.pages.end, d.formId);
    for (const f of d.fields) if (f.page !== undefined) assert.ok(f.page >= d.pages.start && f.page <= d.pages.end, `${d.formId} ${f.pdfField}`);
  }
  const s = key.households[0].summary;
  assert.ok(s.agi > 0 && s.refund * s.amountOwed === 0);
  const csv = fs.readFileSync(path.join(out, "manifest.csv"), "utf8");
  assert.match(csv, /^packet,answerKey,/);
  assert.match(csv, /\nplain\.pdf,plain\.json,/);
});

test("--copies B keeps one page per information return and the same return", { skip }, async () => {
  const all = await fill("all", "--profile", "jordan_single");
  const b = await fill("copyb", "--profile", "jordan_single", "--copies", "B");
  assert.ok(b.pages < all.pages, `${b.pages} vs ${all.pages}`);
  assert.deepEqual(b.key.households[0].summary, all.key.households[0].summary);
  for (const d of b.key.documents) if (/^(fw2|f1099)/.test(d.formId)) assert.equal(d.pages.end, d.pages.start, d.formId);
  assert.equal(b.key.flags.copies, "B");
});

test("--errors records each injected error", { skip }, async () => {
  const { key } = await fill("errors", "--errors", "math,transposition,ssn-mismatch,missing-document");
  assert.equal(key.flags.errors, key.errors.length);
  assert.ok(key.errors.length >= 3, JSON.stringify(key.errors.map((e: { type: string }) => e.type)));
  for (const e of key.errors) {
    assert.notEqual(e.expected, e.actual, e.id);
    if (e.inPacket) assert.ok(e.pages.length > 0, `${e.id} has no pages`);
    else assert.equal(e.type, "missing-document");
  }
  const marked = key.documents.flatMap((d: { fields: Array<{ error?: string }> }) => d.fields).filter((f: { error?: string }) => f.error);
  assert.ok(marked.length > 0);
});

test("--errors picks the same errors every run (documents fill in parallel, but the list keeps queue order)", { skip }, async () => {
  // A household with several W-2s and 1099s, so a missing document has many to choose from. One at a time
  // (-j 1) the documents finish in queue order; eight at a time they don't, and the picks must still match.
  const pick = (k: any) => k.errors.map((e: any) => [e.type, e.document, e.line ?? "", e.expected, e.actual].join(" | "));
  const runs = [];
  for (const [name, j] of [["same1", "1"], ["same2", "8"], ["same3", "8"]]) {
    runs.push(pick((await fill(name, "--profile", "k1_investor", "--seed", "103", "-j", j, "--errors", "missing-document,source-mismatch,transposition")).key));
  }
  assert.ok(runs[0].length >= 2, JSON.stringify(runs[0]));
  assert.deepEqual(runs[1], runs[0]);
  assert.deepEqual(runs[2], runs[0]);
});

test("--scan fax makes an image-only packet with moved rectangles", { skip: skip || (havePython ? false : "needs python3 with pypdfium2, Pillow, numpy") }, async () => {
  const { key, pages } = await fill("scan", "--forms", "f1040,fw2", "--scan", "fax");
  assert.equal(key.flags.scan, "fax");
  assert.equal(key.packet.scan.pages.length, pages);
  const f = key.documents[0].fields.find((x: { rect?: number[] }) => x.rect);
  assert.ok(f.rectUnscanned && f.rect.join() !== f.rectUnscanned.join());
});

test("K-1s carry their statements, and the answer key places them", { skip }, async () => {
  // The first random-profile household with K-1s (found here, so a change in the draws can't break it).
  const { loadProfile } = await import("../../src/faker/profiles");
  const create = loadProfile(undefined);
  let seed = 1;
  while (!create(seed, 2025).k1s?.length) seed++;
  execFileSync(process.execPath, ["--require", "ts-node/register/transpile-only", path.join(ROOT, "scripts", "fill.ts"),
    "--forms", COMMON, "-y", "2025", "--seed", String(seed), "--merge", "--clean", "--merge-name", "k1.pdf"], {
    cwd: ROOT, env: { ...process.env, OUTPUT_DIR: out, FORMS_DIR: "", TEMPLATES_DIR: "", COPIES: "", ERRORS: "", SCAN: "", K1S: "" }, stdio: "pipe",
  });
  const key = JSON.parse(fs.readFileSync(path.join(out, "k1.json"), "utf8"));
  const k1Docs = key.documents.filter((d: { formId: string }) => /sk1$/.test(d.formId));
  assert.ok(k1Docs.length > 0, `seed ${seed}: no K-1 documents`);
  for (const d of k1Docs) {
    for (const st of d.statements ?? []) assert.ok(st.page >= d.pages.start && st.page <= d.pages.end, `${d.formId} statement ${st.id} page ${st.page}`);
    // A K-1 with a § 199A statement points to it from the box ("STMT").
    if (d.statements?.some((x: { id: string }) => x.id === "A")) assert.ok(d.fields.some((f: { value: string }) => f.value === "STMT"), `${d.formId}: § 199A box should read STMT`);
  }
  const row = fs.readFileSync(path.join(out, "manifest.csv"), "utf8").trim().split("\n").pop()!.split(",");
  assert.equal(Number(row[row.length - 2]), k1Docs.length, "manifest k1Count");
});

test("fill:k1: an investor packet with cover letters keeps every answer-key page right", { skip }, async () => {
  const k1Forms = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).scripts["fill:k1"].match(/--forms (\S+)/)[1];
  execFileSync(process.execPath, ["--require", "ts-node/register/transpile-only", path.join(ROOT, "scripts", "fill.ts"),
    "--profile", "k1_investor", "--forms", k1Forms, "-y", "2025", "--seed", "5", "--merge", "--clean", "--k1-letters", "--merge-name", "inv.pdf"], {
    cwd: ROOT, env: { ...process.env, OUTPUT_DIR: out, FORMS_DIR: "", TEMPLATES_DIR: "", COPIES: "", ERRORS: "", SCAN: "", K1S: "" }, stdio: "pipe",
  });
  const key = JSON.parse(fs.readFileSync(path.join(out, "inv.json"), "utf8"));
  const k1Docs = key.documents.filter((d: { formId: string }) => /sk1$/.test(d.formId));
  assert.ok(k1Docs.length >= 10, `${k1Docs.length} K-1s`);
  for (const d of k1Docs) {
    assert.equal(d.coverLetterPage, d.pages.start, `${d.document}: letter first`);
    for (const f of d.fields) assert.ok(f.page > d.coverLetterPage && f.page <= d.pages.end, `${d.document} ${f.key} on page ${f.page}`);
    for (const st of d.statements ?? []) assert.ok(st.page > d.coverLetterPage + (d.formId === "f1041sk1" ? 1 : 0), `${d.document} statement ${st.id}`);
  }
  const copies = (id: string) => key.documents.filter((d: { formId: string }) => d.formId === id).length;
  assert.ok(copies("f1040se") >= 3, `${copies("f1040se")} Schedule E copies`);
  // Trades come on consolidated broker statements, not a 1099-B each.
  const statements = key.documents.filter((d: { formId: string }) => d.formId === "f1099bc");
  assert.ok(statements.length >= 1 && copies("f1099b") === 0, `${statements.length} consolidated statements, ${copies("f1099b")} 1099-Bs`);
  for (const d of statements) {
    assert.equal(d.statements[0].page, d.pages.start, `${d.document}: summary first`);
    for (const st of d.statements) assert.ok(st.page >= d.pages.start && st.page <= d.pages.end, `${d.document} ${st.id}`);
  }
  // Form 8879 opens the packet, with the filing instructions and income-document list in front of it.
  const f8879 = key.documents[0];
  assert.equal(f8879.formId, "f8879", "Form 8879 first");
  assert.equal(f8879.frontMatter?.[0].page, 1, "filing instructions on page 1");
  for (const f of f8879.fields) assert.ok(f.page > f8879.frontMatter[f8879.frontMatter.length - 1].page - 1 && f.page <= f8879.pages.end, `8879 ${f.key} on page ${f.page}`);
  // k1_investor is a large preset: worksheets behind Form 1040 / Schedule 8812 and the summary in front.
  const f1040 = key.documents.find((d: { formId: string }) => d.formId === "f1040");
  assert.equal(key.returnSummary?.page, f1040.pages.start, "the return summary opens Form 1040");
  for (const f of f1040.fields) assert.ok(f.page > key.returnSummary.page + key.returnSummary.pages - 1 && f.page <= f1040.pages.end, `1040 ${f.key} on page ${f.page}`);
  for (const w of f1040.worksheets ?? []) assert.ok(w.page > f1040.fields.reduce((a: number, f: { page: number }) => Math.max(a, f.page), 0) && w.page <= f1040.pages.end, `${w.id} behind Form 1040`);
});

test("the validator passes for jordan_single 2025", { skip }, () => {
  execFileSync(process.execPath, ["--require", "ts-node/register/transpile-only", path.join(ROOT, "scripts", "validate.ts"),
    "--profiles", "jordan_single", "--years", "2025", "--base-seed", "100", "--gate", "3"], { cwd: ROOT, stdio: "pipe" });
});

test.after(() => fs.rmSync(out, { recursive: true, force: true }));
