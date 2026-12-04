#!/usr/bin/env ts-node
/**
 * ui/server/server.ts — the local web app behind `npm run ui`.
 *
 * Serves the built screens (ui/dist/) and a small JSON API on 127.0.0.1 only. Generating runs the
 * existing npm scripts one job at a time; each job writes into its own work folder, then
 * `npm run stamp` copies it to output/ui/<date>_<profile>[_vN]/ with the date in every file name,
 * and the job's settings are saved beside the packets (settings.json).
 *
 *   GET  /api/status            prerequisite checks, profiles, years, tiers
 *   GET  /api/jobs              all jobs this session (newest first)
 *   POST /api/jobs              queue a job (GenerateSettings)
 *   POST /api/jobs/:id/cancel   stop a queued or running job
 *   GET  /api/runs              folders under output/ with packets (for Review)
 *   GET  /api/profiles/:name    a JSON spec, to edit it
 *   POST /api/profiles/check    {spec} → is it valid, how often it matches, sample households (not saved)
 *   POST /api/profiles/save     {spec, overwrite} → profiles/<name>.json
 *   GET  /api/file?path=…       a file under output/ (PDF or answer key)
 *   POST /api/open {path}       show a folder under output/ in Finder
 *   POST /api/workpaper-skill   {path} → save where the Tax Workpaper Builder skill is (ui/server/workpaper.ts)
 */
import { spawn, ChildProcess } from "child_process";
import { validateSpec } from "../../src/faker/profile-spec";
import fs from "fs";
import http from "http";
import path from "path";
import { checkPrereqs, availableYears, listProfiles, listRuns, packetFor, profileKinds, saveSpec, planSteps, validate, wantsWorkpaper, GenerateSettings, TIERS, SCANS, Step } from "./plan";
import { writeWorkpaperProfiles } from "../../src/workpaper/files";
import { addWorkpaperSection, listPackets, returnPdfName, WorkpaperPacket } from "../../src/workpaper/return";
import { buildCommand, FromWorkpaperResult, profileResult, saveSkillPath, skillStatus, summarizeBuild, summarizeReturn, WorkpaperResult } from "./workpaper";

const ROOT = path.resolve(__dirname, "..", "..");
const OUTPUT = path.join(ROOT, "output");
const UI_OUT = path.join(OUTPUT, "ui");
const DIST = path.join(ROOT, "ui", "dist");
const PORT = Number(process.env.PORT ?? 5174);
const WINDOWS = process.platform === "win32";

/**
 * `npm run …` the same way on a Mac and a PC. Started from `npm run ui`, npm_execpath is npm's own
 * script, so it runs under this Node with no shell (on Windows `npm` is a .cmd file, which Node won't
 * start without one). On a Mac each job gets its own process group so Cancel can stop all of it.
 */
function npm(args: string[], env: Record<string, string>): ChildProcess {
  const opts = { cwd: ROOT, env: { ...process.env, FORCE_COLOR: "0", ...env }, windowsHide: true, detached: !WINDOWS };
  const npmCli = process.env.npm_execpath;
  return npmCli && /\.c?js$/.test(npmCli)
    ? spawn(process.execPath, [npmCli, ...args], opts)
    : spawn(WINDOWS ? "npm.cmd" : "npm", args, { ...opts, shell: WINDOWS });
}

/** Stop a job's process and everything it started. */
function stop(child: ChildProcess) {
  if (!child.pid) return;
  try {
    if (WINDOWS) spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
    else process.kill(-child.pid, "SIGTERM");
  } catch { /* already gone */ }
}

/** Open a folder in Finder or File Explorer, or a web page in the default browser. */
function openOnDesktop(target: string) {
  if (WINDOWS) spawn("cmd", ["/c", "start", "", target], { detached: true, windowsHide: true });
  else spawn(process.platform === "darwin" ? "open" : "xdg-open", [target], { detached: true });
}

/** Paths sent to the screens use / on every system. */
const posix = (p: string) => p.split(path.sep).join("/");

type State = "queued" | "running" | "done" | "failed" | "cancelled";
interface Job {
  id: string; settings: GenerateSettings; state: State; created: string;
  steps: { label: string; state: State }[];
  log: string[]; folder?: string; files: string[]; error?: string;
  workpaper?: WorkpaperResult[]; workpaperNote?: string;
  fromWorkpaper?: FromWorkpaperResult;
}
const jobs: Job[] = [];
let running: { job: Job; child?: ChildProcess } | null = null;

const MAX_LOG = 400;
const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");
function log(job: Job, text: string) {
  for (const line of strip(text).split(/\r?\n/)) if (line.trim()) job.log.push(line);
  if (job.log.length > MAX_LOG) job.log.splice(0, job.log.length - MAX_LOG);
}

function run(job: Job, args: string[], env: Record<string, string>): Promise<number> {
  return follow(job, npm(["run", "-s", ...args], env));
}

/** Log a job's child process until it ends; Cancel stops it. */
function follow(job: Job, child: ChildProcess): Promise<number> {
  return new Promise((resolve) => {
    running = { job, child };
    child.stdout!.on("data", (d) => log(job, String(d)));
    child.stderr!.on("data", (d) => log(job, String(d)));
    child.on("close", (code) => resolve(code ?? 1));
  });
}

async function runJob(job: Job, steps: Step[]) {
  job.state = "running";
  const work = path.join(UI_OUT, `.work_${job.id}`);
  fs.mkdirSync(work, { recursive: true });
  try {
    for (const [i, step] of steps.entries()) {
      if ((job.state as State) === "cancelled") return;
      job.steps[i].state = "running";
      log(job, `▶ ${step.label}`);
      const code = await run(job, step.args, { ...step.env, OUTPUT_DIR: work });
      if ((job.state as State) === "cancelled") { job.steps[i].state = "cancelled"; return; }
      if (code !== 0) { job.steps[i].state = "failed"; throw new Error(`${step.label} failed (exit ${code}); see the log.`); }
      job.steps[i].state = "done";
    }
    // From a workpaper: our lines beside the skill's, into the answer key before it's copied.
    let packet: WorkpaperPacket | undefined;
    if (job.settings.kind === "workpaper") {
      const w = packetFor(job.settings);
      if (typeof w === "string") throw new Error(w);
      packet = w;
      const section = addWorkpaperSection(path.join(work, returnPdfName(w).replace(/\.pdf$/, ".json")), w);
      job.fromWorkpaper = summarizeReturn(section, w);
      log(job, `${w.scenarioId}: ${job.fromWorkpaper.ties} of ${job.fromWorkpaper.lines} lines tie`);
    }
    // Dated copy with the date in every file name, then the settings beside it.
    const before = new Set(fs.readdirSync(UI_OUT));
    const name = packet ? `${packet.scenarioId}_from_workpaper` : job.settings.profile + (job.settings.kind === "tiers" ? "_tiers" : "");
    const code = await run(job, ["stamp", "--", work, "--name", name], {});
    if (code !== 0) throw new Error("Making the dated copy failed; see the log.");
    const made = fs.readdirSync(UI_OUT).find((f) => !before.has(f) && !f.startsWith("."));
    if (!made) throw new Error("The dated copy wasn't found.");
    job.folder = path.join(UI_OUT, made);
    const { kind, profile, seed, years, tiers, worksheets, itemize, errors, scan, copyBOnly } = job.settings;
    const saved = kind === "returns"
      ? { kind, profile, seed, years, worksheets, itemize, errors, scan, copyBOnly, workpaper: wantsWorkpaper(job.settings), plant: wantsWorkpaper(job.settings) ? job.settings.plant ?? 0 : 0 }
      : kind === "workpaper" ? { kind, packet: packet!.profile, scenarioId: packet!.scenarioId, taxYear: packet!.taxYear, worksheets, scan, copyBOnly }
      : { kind, profile, seed, tiers, scan, copyBOnly };
    fs.writeFileSync(path.join(job.folder, "settings.json"), JSON.stringify({ ...saved, created: job.created }, null, 2));
    job.files = fs.readdirSync(job.folder).filter((f) => f.endsWith(".pdf")).sort();
    if (wantsWorkpaper(job.settings)) await workpapers(job, steps.length);
    if ((job.state as State) === "cancelled") return;
    job.state = "done";
  } catch (e) {
    if ((job.state as State) !== "cancelled") { job.state = "failed"; job.error = (e as Error).message; log(job, `✗ ${job.error}`); }
  } finally {
    running = null;
    fs.rmSync(work, { recursive: true, force: true });
    next();
  }
}

/**
 * "With workpaper": a Tax Workpaper Builder profile per return into <run>/workpaper/, then, if the skill is
 * set up here, its build for each one and how its answer key ties to our return. A failed build is shown
 * on that return's workpaper line; the returns themselves are already made.
 */
async function workpapers(job: Job, first: number) {
  const folder = job.folder!;
  const out = path.join(folder, "workpaper");
  job.steps[first].state = "running";
  log(job, `▶ ${job.steps[first].label}`);
  const { written } = writeWorkpaperProfiles(folder, out, { plant: job.settings.plant ? { count: job.settings.plant } : null });
  for (const w of written) {
    log(job, `${path.basename(w.file)}  ${w.scenarioId}${w.notCarried.length ? `  (not carried: ${w.notCarried.join("; ")})` : ""}`);
    if (w.combined) log(job, `  combined answer key: ${w.returnErrors} in the return, ${w.planted.length} in the documents${w.planted.length ? ` (${w.planted.map((x) => x.type).join(", ")})` : ""}`);
  }
  job.steps[first].state = "done";
  const skill = skillStatus(UI_OUT);
  const profileOnly = profileResult;
  // One build step per profile written (the plan guessed one per year when the job was queued).
  job.steps.splice(first + 1, job.steps.length, ...(skill.ready ? written.map((w) => ({ label: `${w.taxYear} workpaper`, state: "queued" as State })) : []));
  job.workpaper = written.map(profileOnly);
  if (!skill.ready) { job.workpaperNote = `${skill.detail}.`; log(job, job.workpaperNote); return; }
  for (const [n, w] of written.entries()) {
    const step = job.steps[first + 1 + n];
    step.state = "running";
    log(job, `▶ ${step.label}: the skill's build for ${w.scenarioId}`);
    const c = buildCommand(skill, w.file, out);
    const code = await follow(job, spawn(c.cmd, c.args, {
      cwd: c.cwd, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" }, windowsHide: true, detached: !WINDOWS,
    }));
    if ((job.state as State) === "cancelled") { step.state = "cancelled"; return; }
    const r = code === 0 ? summarizeBuild(w, out) : { ...profileOnly(w), error: `The skill's build failed (exit ${code}); see the log.` };
    job.workpaper[n] = r;
    step.state = r.error ? "failed" : "done";
    log(job, r.error ?? `${w.scenarioId}: ${r.ties} of ${r.lines} lines tie${r.differs?.length ? ` (differs: ${r.differs.join(", ")})` : ""}`);
  }
}

function next() {
  if (running) return;
  const job = [...jobs].reverse().find((j) => j.state === "queued");
  if (job) void runJob(job, planSteps(job.settings));
}

/** Check and preview a draft spec in a child process (ui/server/profile-tool.ts); at most a minute. */
function checkSpec(spec: unknown): Promise<unknown> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--require", "ts-node/register/transpile-only", path.join(__dirname, "profile-tool.ts")], { cwd: ROOT });
    let out = "", err = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), 60_000);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", () => {
      clearTimeout(timer);
      try { resolve(JSON.parse(out.trim().split("\n").pop() ?? "")); }
      catch { resolve({ valid: false, errors: [err.trim().split("\n").pop() || "The check took too long or failed."] }); }
    });
    child.stdin.end(JSON.stringify(spec));
  });
}

/** A path under output/, or null if it points anywhere else. */
function insideOutput(p: string): string | null {
  const full = path.resolve(ROOT, p);
  return full === OUTPUT || full.startsWith(OUTPUT + path.sep) ? full : null;
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".json": "application/json", ".pdf": "application/pdf", ".csv": "text/csv", ".md": "text/plain; charset=utf-8",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on("end", () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
  });
}

const rel = (p?: string) => p && posix(path.relative(ROOT, p));
const publicJob = (j: Job) => ({
  ...j, folder: rel(j.folder),
  workpaper: j.workpaper?.map((w) => ({
    ...w, profile: rel(w.profile), folder: rel(w.folder), packet: rel(w.packet), workbook: rel(w.workbook), answerKey: rel(w.answerKey), combined: rel(w.combined),
  })),
  // The skill's files open in the app only when they're under output/.
  fromWorkpaper: j.fromWorkpaper && {
    ...j.fromWorkpaper, scenario: underOutput(j.fromWorkpaper.scenario) ? rel(j.fromWorkpaper.scenario) : j.fromWorkpaper.scenario,
    packet: underOutput(j.fromWorkpaper.packet) ? rel(j.fromWorkpaper.packet) : undefined,
    answerKey: underOutput(j.fromWorkpaper.answerKey) ? rel(j.fromWorkpaper.answerKey) : undefined,
  },
});
const underOutput = (p?: string) => !!p && !path.relative(OUTPUT, p).startsWith("..") && !path.isAbsolute(path.relative(OUTPUT, p));
/** Skill-built packets under output/, for the "From a workpaper" picker. */
const packets = () => listPackets(OUTPUT).map((p) => ({ ...p, folder: rel(p.folder)! }));
/** What the Generate screen needs about the skill (not the Python command). */
const publicSkill = () => { const { ready, scripts, detail, fix } = skillStatus(UI_OUT); return { ready, scripts, detail, fix }; };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  try {
    if (url.pathname === "/api/status") {
      return send(res, 200, {
        checks: checkPrereqs(ROOT), profiles: listProfiles(ROOT), profileKinds: profileKinds(ROOT),
        years: availableYears(ROOT).filter((y) => y >= 2025), tiers: TIERS, scans: SCANS, workpaper: publicSkill(), packets: packets(),
      });
    }
    if (url.pathname === "/api/workpaper-skill" && req.method === "POST") {
      const error = saveSkillPath(UI_OUT, String((await readBody(req)).path ?? ""));
      return error ? send(res, 400, { error }) : send(res, 200, publicSkill());
    }
    if (url.pathname === "/api/profiles/check" && req.method === "POST") {
      const { spec } = await readBody(req);
      return send(res, 200, await checkSpec(spec));
    }
    if (url.pathname === "/api/profiles/save" && req.method === "POST") {
      const { spec, overwrite } = await readBody(req);
      const r = saveSpec(ROOT, spec, validateSpec(spec, "profile"), !!overwrite);
      return send(res, r.status, r.error ? { error: r.error } : { ok: true, file: `profiles/${spec.name}.json` });
    }
    const prof = url.pathname.match(/^\/api\/profiles\/([a-z0-9_]+)$/);
    if (prof) {
      const file = path.join(ROOT, "profiles", `${prof[1]}.json`);
      if (!fs.existsSync(file)) return send(res, 404, { error: "No such spec." });
      return send(res, 200, JSON.parse(fs.readFileSync(file, "utf8")));
    }
    if (url.pathname === "/api/runs") return send(res, 200, listRuns(ROOT, OUTPUT));
    if (url.pathname === "/api/jobs" && req.method === "GET") return send(res, 200, jobs.map(publicJob));
    if (url.pathname === "/api/jobs" && req.method === "POST") {
      const settings = (await readBody(req)) as GenerateSettings;
      // A packet picked from the list is relative to the project; ~ and absolute paths are left as typed.
      if (settings.kind === "workpaper" && settings.packet && !/^~|^[\\/]|^[A-Za-z]:/.test(settings.packet.trim())) settings.packet = path.join(ROOT, settings.packet.trim());
      const problem = validate(settings, ROOT);
      if (problem) return send(res, 400, { error: problem });
      const steps = planSteps(settings);
      // Workpaper steps run after the dated copy: the profiles, then (if the skill is set up) a build per year.
      const extra = !wantsWorkpaper(settings) ? []
        : ["Workpaper profiles", ...(skillStatus(UI_OUT).ready ? settings.years.map((y) => `${y} workpaper`) : [])];
      const job: Job = {
        id: Date.now().toString(36), settings, state: "queued", created: new Date().toISOString(),
        steps: [...steps.map((s) => s.label), ...extra].map((label) => ({ label, state: "queued" as State })), log: [], files: [],
      };
      jobs.unshift(job);
      next();
      return send(res, 201, publicJob(job));
    }
    const cancel = url.pathname.match(/^\/api\/jobs\/([\w]+)\/cancel$/);
    if (cancel && req.method === "POST") {
      const job = jobs.find((j) => j.id === cancel[1]);
      if (!job) return send(res, 404, { error: "No such job." });
      if (job.state === "queued" || job.state === "running") {
        job.state = "cancelled";
        if (running?.job === job && running.child) stop(running.child);
      }
      return send(res, 200, publicJob(job));
    }
    if (url.pathname === "/api/file") {
      const file = insideOutput(url.searchParams.get("path") ?? "");
      if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: "Not found." });
      res.writeHead(200, {
        "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream",
        ...(url.searchParams.has("download") ? { "Content-Disposition": `attachment; filename="${path.basename(file)}"` } : {}),
      });
      return fs.createReadStream(file).pipe(res);
    }
    if (url.pathname === "/api/open" && req.method === "POST") {
      const dir = insideOutput((await readBody(req)).path ?? "");
      if (!dir || !fs.existsSync(dir)) return send(res, 404, { error: "Not found." });
      openOnDesktop(dir);
      return send(res, 200, { ok: true });
    }
    // The built screens; any other path gets index.html.
    let file = path.join(DIST, path.normalize(url.pathname).replace(/^([/\\])+/, ""));
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, "index.html");
    if (!fs.existsSync(file)) { res.writeHead(500); return res.end("The screens aren't built yet: run npm run ui:build."); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    send(res, 500, { error: (e as Error).message });
  }
});

fs.mkdirSync(UI_OUT, { recursive: true });
server.listen(PORT, "127.0.0.1", () => {
  const url = `http://localhost:${PORT}`;
  console.log(`1040 Generator is running at ${url}  (Ctrl+C to stop)`);
  if (!process.env.NO_OPEN) openOnDesktop(url);
});
