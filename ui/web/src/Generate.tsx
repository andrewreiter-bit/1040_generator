import { useEffect, useState } from "react";
import { api, FromWorkpaperResult, Job, PacketChoice, Settings, SkillStatus, Status, WorkpaperResult } from "./api";

const TIER_NOTES: Record<string, string> = {
  "10pg": "small return with a child", "10pg:hsa": "small return with an HSA", "50pg": "main schedules",
  "100pg": "K-1s and many 1099s", "500pg": "large investor", "1000pg": "several minutes", "2000pg": "several minutes",
};

export function Generate({ status, ready, onStatus }: { status: Status; ready: boolean; onStatus: () => void }) {
  const [s, setS] = useState<Settings>({
    kind: "returns", profile: status.profiles.includes("rivera_mfj") ? "rivera_mfj" : status.profiles[0] ?? "",
    seed: 100, years: status.years.includes(2025) ? [2025] : status.years.slice(0, 1), tiers: ["10pg", "50pg"],
    worksheets: false, itemize: false, errors: 0, scan: "", copyBOnly: false, workpaper: false, plant: 0,
    packet: status.packets?.[0]?.folder ?? "",
  });
  const [otherPacket, setOtherPacket] = useState(!status.packets?.length);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [error, setError] = useState("");
  const set = (patch: Partial<Settings>) => setS((old) => ({ ...old, ...patch }));
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  // Poll: every second while anything is queued or running, otherwise now and then (other tabs).
  const busy = jobs.some((j) => j.state === "queued" || j.state === "running");
  useEffect(() => {
    api.jobs().then(setJobs).catch(() => {});
    const t = setInterval(() => api.jobs().then(setJobs).catch(() => {}), busy ? 1000 : 4000);
    return () => clearInterval(t);
  }, [busy]);

  async function start() {
    setError("");
    // "With workpaper" is for returns only, and labelled errors aren't offered from a workpaper; both stay
    // set (but hidden) while another kind is picked.
    const settings = { ...s, workpaper: s.kind === "returns" && s.workpaper, errors: s.kind === "workpaper" ? 0 : s.errors,
      plant: s.kind === "returns" && s.workpaper ? s.plant : 0 };
    try { const job = await api.start(settings); setJobs((j) => [job, ...j]); } catch (e) { setError((e as Error).message); }
  }

  const returns = s.kind === "returns", fromWorkpaper = s.kind === "workpaper";
  return (
    <div className="generate">
      <section className="card form">
        <h2>New run</h2>
        <div className="field">
          <span className="label">What to make</span>
          <label><input type="radio" checked={returns} onChange={() => set({ kind: "returns" })} /> Returns: one complete, tax-consistent packet per year</label>
          <label><input type="radio" checked={s.kind === "tiers"} onChange={() => set({ kind: "tiers" })} /> Page tiers: long packets sized by page count, for volume testing</label>
          <label><input type="radio" checked={fromWorkpaper} onChange={() => set({ kind: "workpaper" })} /> From a workpaper: the return a Tax Workpaper Builder client packet supports</label>
        </div>

        {fromWorkpaper ? (
          <PacketPicker packets={status.packets} value={s.packet ?? ""} other={otherPacket}
            onChange={(packet, other) => { set({ packet }); setOtherPacket(other); }} />
        ) : (
        <div className="row">
          <label className="field">
            <span className="label">Profile</span>
            <select value={s.profile} onChange={(e) => set({ profile: e.target.value })}>
              {status.profiles.map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="label">Seed</span>
            <input type="number" min={0} value={s.seed} onChange={(e) => set({ seed: Number(e.target.value) })} />
            <small>Same seed, same household.</small>
          </label>
        </div>
        )}

        {fromWorkpaper ? null : returns ? (
          <div className="field">
            <span className="label">Tax years</span>
            {status.years.map((y) => (
              <label key={y}><input type="checkbox" checked={s.years.includes(y)} onChange={() => set({ years: toggle(s.years, y) })} /> {y}</label>
            ))}
            {!status.years.includes(2026) && <small>2026 appears here once its forms are downloaded.</small>}
          </div>
        ) : (
          <div className="field">
            <span className="label">Tiers</span>
            {status.tiers.map((t) => (
              <label key={t}><input type="checkbox" checked={s.tiers.includes(t)} onChange={() => set({ tiers: toggle(s.tiers, t) })} /> {t.replace(":", " ")} <small>({TIER_NOTES[t]})</small></label>
            ))}
            <small>Tiers use the 2025 forms and aren't tax-consistent.</small>
          </div>
        )}

        <div className="field">
          <span className="label">Options</span>
          {s.kind !== "tiers" && <label><input type="checkbox" checked={s.worksheets} onChange={(e) => set({ worksheets: e.target.checked })} /> Worksheets and return summary</label>}
          {returns && <label><input type="checkbox" checked={s.itemize} onChange={(e) => set({ itemize: e.target.checked })} /> Always itemize (Schedule A)</label>}
          {returns && <label><input type="checkbox" checked={s.workpaper} onChange={(e) => set({ workpaper: e.target.checked })} /> With workpaper (Tax Workpaper Builder)</label>}
          {returns && s.workpaper && <SkillSetup skill={status.workpaper} onSaved={onStatus} />}
          {returns && s.workpaper && (
            <div className="indent">
              <label>Document issues per return{" "}
                <input type="number" className="small" min={0} max={4} value={s.plant ?? 0} onChange={(e) => set({ plant: Number(e.target.value) })} />
              </label>
              <small className="hint">Planted in the client documents. With these or labelled errors, a combined answer key lists both.</small>
            </div>
          )}
          <label><input type="checkbox" checked={s.copyBOnly} onChange={(e) => set({ copyBOnly: e.target.checked })} /> Copy B only for W-2s and 1099s</label>
          {returns && (
            <label>Labelled errors per return{" "}
              <input type="number" className="small" min={0} max={10} value={s.errors} onChange={(e) => set({ errors: Number(e.target.value) })} />
            </label>
          )}
          <label>Scan look{" "}
            <select value={s.scan} onChange={(e) => set({ scan: e.target.value })}>
              <option value="">None (clean PDF)</option>
              {status.scans.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
        </div>

        {error && <p className="banner bad">{error}</p>}
        <button className="primary" disabled={!ready || (fromWorkpaper && !s.packet?.trim())} onClick={start}>Generate</button>
      </section>

      <section className="jobs">
        <h2>Runs</h2>
        {jobs.length === 0 && <p className="muted">Nothing yet. Finished runs go to output/ui/, in a folder named with the date.</p>}
        {jobs.map((j) => <JobCard key={j.id} job={j} onCancel={() => api.cancel(j.id).then(() => api.jobs().then(setJobs))} />)}
      </section>
    </div>
  );
}

function JobCard({ job, onCancel }: { job: Job; onCancel: () => void }) {
  const [showLog, setShowLog] = useState(false);
  const done = job.steps.filter((x) => x.state === "done").length;
  const fw = job.settings.kind === "workpaper";
  const what = fw ? "from a workpaper" : job.settings.kind === "returns" ? job.settings.years.join(", ") : `${job.steps.length} tier${job.steps.length === 1 ? "" : "s"}`;
  const who = fw ? job.fromWorkpaper?.scenarioId ?? (job.settings.packet ?? "").split(/[\\/]/).filter(Boolean).pop() : job.settings.profile;
  return (
    <div className={`card job ${job.state}`}>
      <div className="job-head">
        <div>
          <strong>{who}</strong> · {what}{fw ? "" : ` · seed ${job.settings.seed}`}
          <div className="muted">{new Date(job.created).toLocaleTimeString()} · {labelFor(job)}</div>
        </div>
        {(job.state === "queued" || job.state === "running") && <button onClick={onCancel}>Cancel</button>}
      </div>
      {job.state === "running" && (
        <>
          <progress max={job.steps.length} value={done} />
          <div className="muted">{job.steps.find((x) => x.state === "running")?.label ?? "Making the dated copy"}… ({done} of {job.steps.length})</div>
        </>
      )}
      {job.error && <p className="banner bad">{job.error}</p>}
      {job.state === "done" && job.folder && (
        <>
          <div className="muted">{job.folder}/ <button className="link" onClick={() => api.open(job.folder!)}>Show folder</button></div>
          <ul className="files">
            {job.files.map((f) => {
              const p = `${job.folder}/${f}`;
              return (
                <li key={f}>
                  {f}{" "}
                  <a href={api.fileUrl(p)} target="_blank" rel="noreferrer">Open</a>{" "}
                  <a href={api.fileUrl(p, true)}>Download</a>{" "}
                  <a href={api.fileUrl(p.replace(/\.pdf$/, ".json"))} target="_blank" rel="noreferrer">Answer key</a>
                </li>
              );
            })}
          </ul>
          {job.workpaper && <Workpapers results={job.workpaper} note={job.workpaperNote} />}
          {job.fromWorkpaper && <FromWorkpaper result={job.fromWorkpaper} />}
        </>
      )}
      <button className="link" onClick={() => setShowLog(!showLog)}>{showLog ? "Hide" : "Show"} log</button>
      {showLog && <pre className="log">{job.log.join("\n")}</pre>}
    </div>
  );
}

/** Where the skill is, or how to point the app at it. Shown under "With workpaper". */
function SkillSetup({ skill, onSaved }: { skill?: SkillStatus; onSaved: () => void }) {
  const [folder, setFolder] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  async function save() {
    setError("");
    try { await api.saveSkill(folder); setEditing(false); onSaved(); } catch (e) { setError((e as Error).message); }
  }
  // The screens are rebuilt in place, so an app started before this option existed serves them without it.
  if (!skill) return <small className="warn">Restart the app to use this option: close its window, then run npm run ui again.</small>;
  const askFolder = editing || !skill.scripts;
  return (
    <div className="skill">
      {skill.ready
        ? <small>Each return also gets the skill's client documents, tie-out workbook and answer key. {skill.detail}.{" "}
            {!editing && <button className="link" onClick={() => setEditing(true)}>Change</button>}</small>
        : <small className={skill.scripts ? "warn" : "muted"}>{skill.detail}. {skill.fix}</small>}
      {askFolder && (
        <div className="row">
          <input type="text" placeholder="Folder that holds skills/build-workpaper-packet" value={folder} onChange={(e) => setFolder(e.target.value)} />
          <button onClick={save} disabled={!folder.trim()}>Save</button>
        </div>
      )}
      {error && <small className="warn">{error}</small>}
    </div>
  );
}

/** A run's workpapers: one line per return, with how it ties and links to what the skill made. */
function Workpapers({ results, note }: { results: WorkpaperResult[]; note?: string }) {
  return (
    <div className="workpapers">
      <span className="label">Workpaper</span>
      <ul className="files">
        {results.map((w) => (
          <li key={w.scenarioId}>
            {w.taxYear} · {w.scenarioId}:{" "}
            {w.error ? <span className="bad-text">{w.error}</span>
              : w.built ? <span className={w.differs?.length ? "bad-text" : "ok-text"}>{w.ties} of {w.lines} lines tie{w.differs?.length ? ` (differs: ${w.differs.join(", ")})` : ""}</span>
              : "profile only"}{" "}
            <a href={api.fileUrl(w.profile)} target="_blank" rel="noreferrer">Profile</a>{" "}
            {w.combined && <><a href={api.fileUrl(w.combined)} target="_blank" rel="noreferrer">Combined answer key</a>{" "}</>}
            {w.packet && <><a href={api.fileUrl(w.packet)} target="_blank" rel="noreferrer">Client documents</a>{" "}</>}
            {w.workbook && <><a href={api.fileUrl(w.workbook, true)}>Workbook</a>{" "}</>}
            {w.answerKey && <><a href={api.fileUrl(w.answerKey)} target="_blank" rel="noreferrer">Skill answer key</a>{" "}</>}
            {w.folder && <button className="link" onClick={() => api.open(w.folder!)}>Show folder</button>}
            {w.combined && (
              <div className="muted">
                Planted: {w.returnErrors ?? 0} in the return, {w.planted ?? 0} in the client documents
                {w.plantedRegistered !== undefined && w.planted ? ` (the skill's checks flag ${w.plantedRegistered} as planted)` : ""}
              </div>
            )}
            {(w.notCarried.length > 0 || (w.findings?.length ?? 0) > 0) && (
              <div className="muted">{[...(w.findings ?? []), ...w.notCarried.map((x) => `Not carried: ${x}`)].join(" · ")}</div>
            )}
          </li>
        ))}
      </ul>
      {note && <small className="muted">{note}</small>}
    </div>
  );
}

/** Which skill-built packet to file: one found under output/, or a folder or profile typed in. */
function PacketPicker({ packets, value, other, onChange }: {
  packets?: PacketChoice[]; value: string; other: boolean; onChange: (packet: string, other: boolean) => void;
}) {
  if (!packets) return <p className="warn">Restart the app to use this option: close its window, then run npm run ui again.</p>;
  return (
    <div className="field">
      <span className="label">Workpaper packet</span>
      <select value={other ? "" : value} onChange={(e) => (e.target.value ? onChange(e.target.value, false) : onChange("", true))}>
        {packets.map((p) => (
          <option key={p.folder} value={p.folder}>{p.scenarioId} · {p.taxYear}{p.built ? "" : " · profile only"} · {p.folder}</option>
        ))}
        <option value="">Another folder or profile…</option>
      </select>
      {other && <input type="text" placeholder="The skill's scenario folder (holding preparer/), or a profile .json" value={value} onChange={(e) => onChange(e.target.value, true)} />}
      <small>
        {packets.length ? "Packets the skill built under output/, newest first. " : "No packets the skill built were found under output/. "}
        The return uses the packet's household and ID numbers; the seed doesn't apply. Its lines are checked against the skill's answer key.
      </small>
    </div>
  );
}

/** A return made from a workpaper: how its lines tie to the skill's, and what wasn't carried. */
function FromWorkpaper({ result: r }: { result: FromWorkpaperResult }) {
  const money = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const unexplained = r.differs.filter((d) => !d.why).length;
  const against = r.comparedWith === "skill" ? "the skill's answer key" : "the profile's return targets (the skill hasn't built it)";
  return (
    <div className="workpapers">
      <span className="label">Against the workpaper</span>
      {r.comparedWith
        ? <div className={unexplained ? "bad-text" : "ok-text"}>{r.ties} of {r.lines} lines tie with {against}{r.differs.length > unexplained ? `; ${r.differs.length - unexplained} differ for a reason named below` : ""}{unexplained ? `; ${unexplained} differ unexplained` : ""}</div>
        : <div className="muted">Nothing to compare with: no skill answer key or return targets.</div>}
      {r.differs.length > 0 && (
        <table className="differs">
          <thead><tr><th>Line</th><th>Our return</th><th>Skill</th><th></th></tr></thead>
          <tbody>{r.differs.map((d) => (
            <tr key={d.key}><td>{d.key}</td><td>{money(d.ours)}</td><td>{money(d.skill)}</td><td className={d.why ? "muted" : "bad-text"}>{d.why ?? "unexplained"}</td></tr>
          ))}</tbody>
        </table>
      )}
      <ul className="files">
        {r.packet && <li><a href={api.fileUrl(r.packet)} target="_blank" rel="noreferrer">Client documents</a></li>}
        {r.answerKey && <li><a href={api.fileUrl(r.answerKey)} target="_blank" rel="noreferrer">Skill answer key</a></li>}
      </ul>
      <div className="muted">
        {[
          r.plantedIssues ? `${r.plantedIssues} planted issue${r.plantedIssues === 1 ? "" : "s"}, left as the documents show them` : "",
          ...r.expectedDifferences.map((x) => `Expected difference: ${x}`),
          ...r.notCarried.map((x) => `Not carried: ${x}`),
        ].filter(Boolean).join(" · ")}
      </div>
    </div>
  );
}

function labelFor(j: Job) {
  return { queued: "Waiting", running: "Running", done: "Done", failed: "Failed", cancelled: "Cancelled" }[j.state];
}
