import { useEffect, useState } from "react";
import { api, Job, Settings, Status } from "./api";

const TIER_NOTES: Record<string, string> = {
  "10pg": "small return with a child", "10pg:hsa": "small return with an HSA", "50pg": "main schedules",
  "100pg": "K-1s and many 1099s", "500pg": "large investor", "1000pg": "several minutes", "2000pg": "several minutes",
};

export function Generate({ status, ready }: { status: Status; ready: boolean }) {
  const [s, setS] = useState<Settings>({
    kind: "returns", profile: status.profiles.includes("rivera_mfj") ? "rivera_mfj" : status.profiles[0] ?? "",
    seed: 100, years: status.years.includes(2025) ? [2025] : status.years.slice(0, 1), tiers: ["10pg", "50pg"],
    worksheets: false, itemize: false, errors: 0, scan: "", copyBOnly: false,
  });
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
    try { const job = await api.start(s); setJobs((j) => [job, ...j]); } catch (e) { setError((e as Error).message); }
  }

  const returns = s.kind === "returns";
  return (
    <div className="generate">
      <section className="card form">
        <h2>New run</h2>
        <div className="field">
          <span className="label">What to make</span>
          <label><input type="radio" checked={returns} onChange={() => set({ kind: "returns" })} /> Returns: one complete, tax-consistent packet per year</label>
          <label><input type="radio" checked={!returns} onChange={() => set({ kind: "tiers" })} /> Page tiers: long packets sized by page count, for volume testing</label>
        </div>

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

        {returns ? (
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
          {returns && <label><input type="checkbox" checked={s.worksheets} onChange={(e) => set({ worksheets: e.target.checked })} /> Worksheets and return summary</label>}
          {returns && <label><input type="checkbox" checked={s.itemize} onChange={(e) => set({ itemize: e.target.checked })} /> Always itemize (Schedule A)</label>}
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
        <button className="primary" disabled={!ready} onClick={start}>Generate</button>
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
  const what = job.settings.kind === "returns" ? job.settings.years.join(", ") : `${job.steps.length} tier${job.steps.length === 1 ? "" : "s"}`;
  return (
    <div className={`card job ${job.state}`}>
      <div className="job-head">
        <div>
          <strong>{job.settings.profile}</strong> · {what} · seed {job.settings.seed}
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
          <div className="muted">{job.folder}/ <button className="link" onClick={() => api.open(job.folder!)}>Show in Finder</button></div>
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
        </>
      )}
      <button className="link" onClick={() => setShowLog(!showLog)}>{showLog ? "Hide" : "Show"} log</button>
      {showLog && <pre className="log">{job.log.join("\n")}</pre>}
    </div>
  );
}

function labelFor(j: Job) {
  return { queued: "Waiting", running: "Running", done: "Done", failed: "Failed", cancelled: "Cancelled" }[j.state];
}
