import { useEffect, useMemo, useState } from "react";
import { api, Status } from "./api";
import { FORMS, INCOME, STATUSES, STATUS_LABELS, SpecForm, emptyForm, fromSpec, toSpec } from "./spec-form";

const money = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const CONDITION_NAMES: Record<string, string> = {
  filingStatus: "filing status", children: "children", dependents: "dependents", age: "age", state: "state",
  wages: "wages", agi: "AGI", forms: "required forms", withoutForms: "excluded forms", income: "kinds of income",
};

export function Profiles({ status, onSaved }: { status: Status; onSaved: () => void }) {
  const [f, setF] = useState<SpecForm>(emptyForm());
  const [check, setCheck] = useState<any>(null);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const spec = useMemo(() => toSpec(f), [f]);
  const set = (patch: Partial<SpecForm>) => { setF((old) => ({ ...old, ...patch })); setCheck(null); setMessage(null); };
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const setRange = (k: keyof SpecForm["ranges"], i: 0 | 1, v: string) => {
    const r = [...f.ranges[k]] as [string, string]; r[i] = v; set({ ranges: { ...f.ranges, [k]: r } });
  };
  const specs = status.profileKinds.filter((p) => p.kind === "spec").map((p) => p.name);
  const exists = status.profiles.includes(spec.name);
  const builtin = status.profileKinds.some((p) => p.name === spec.name && p.kind === "builtin");
  const nameOk = /^[a-z0-9_]+$/.test(spec.name);

  async function load(name: string) {
    if (!name) { setF(emptyForm()); setCheck(null); return; }
    try { setF(fromSpec(await api.spec(name))); setCheck(null); setMessage(null); } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
  }

  async function runCheck() {
    setChecking(true); setMessage(null);
    try {
      const r = await api.checkSpec({ ...spec, name: nameOk ? spec.name : "draft" });
      setCheck(r);
      // As profile:check --fix: raise maxAttempts so each household is almost always found.
      if (r.valid && r.matchRate > 0 && r.recommendedMaxAttempts > (f.maxAttempts ?? 500)) setF((old) => ({ ...old, maxAttempts: r.recommendedMaxAttempts }));
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    setChecking(false);
  }

  async function save() {
    if (exists && !confirm(`Replace profiles/${spec.name}.json?`)) return;
    try {
      const r = await api.saveSpec(spec, exists);
      setMessage({ ok: true, text: `Saved ${r.file}. It's now in the Generate screen's profile list.` });
      onSaved();
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
  }

  // Check automatically a moment after the form stops changing.
  useEffect(() => {
    if (!nameOk) return;
    const t = setTimeout(runCheck, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify({ ...spec, maxAttempts: undefined })]);

  const range = (k: keyof SpecForm["ranges"], label: string, hint: string) => (
    <label className="field">
      <span className="label">{label}</span>
      <span className="range">
        <input placeholder="min" value={f.ranges[k][0]} onChange={(e) => setRange(k, 0, e.target.value)} />
        to
        <input placeholder="max" value={f.ranges[k][1]} onChange={(e) => setRange(k, 1, e.target.value)} />
      </span>
      <small>{hint}</small>
    </label>
  );

  return (
    <div className="profiles">
      <section className="card form">
        <div className="row">
          <label className="field">
            <span className="label">Start from</span>
            <select onChange={(e) => load(e.target.value)} defaultValue="">
              <option value="">A blank profile</option>
              {specs.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="label">Draw households from</span>
            <select value={f.base} onChange={(e) => set({ base: e.target.value })}>
              {status.profiles.filter((p) => p !== spec.name).map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
        </div>
        <div className="row">
          <label className="field">
            <span className="label">Name</span>
            <input value={f.name} placeholder="retired_couple_fl" onChange={(e) => set({ name: e.target.value.toLowerCase().replace(/[\s-]+/g, "_") })} />
            <small className={f.name && !nameOk ? "bad" : ""}>Lowercase letters, digits and underscores.{builtin && " That's a built-in profile; pick another name."}</small>
          </label>
          <label className="field grow">
            <span className="label">Description</span>
            <input value={f.description} placeholder="One sentence" onChange={(e) => set({ description: e.target.value })} />
          </label>
        </div>

        <h3>Who they are</h3>
        <div className="field">
          <span className="label">Filing status <small>(none ticked: any)</small></span>
          <div className="checks">
            {STATUSES.map((s) => <label key={s}><input type="checkbox" checked={f.filingStatus.includes(s)} onChange={() => set({ filingStatus: toggle(f.filingStatus, s) })} /> {STATUS_LABELS[s]}</label>)}
          </div>
        </div>
        <div className="row wrap">
          {range("children", "Children", "Sons, daughters, stepchildren, foster children")}
          {range("age", "Age of the main filer", "At the end of the year")}
        </div>
        <label className="field">
          <span className="label">States</span>
          <input value={f.states} placeholder="FL, AZ" onChange={(e) => set({ states: e.target.value })} />
          <small>Two-letter codes. Each one narrows the search a lot.</small>
        </label>

        <h3>Income</h3>
        <div className="row wrap">
          {range("wages", "W-2 wages", "Both spouses on a joint return; 80k works")}
          {range("agi", "Adjusted gross income", "Form 1040 line 11")}
        </div>
        <div className="field">
          <span className="label">Must have</span>
          <div className="checks">
            {INCOME.map(([k, label]) => <label key={k}><input type="checkbox" checked={f.income.includes(k)} onChange={() => set({ income: toggle(f.income, k) })} /> {label}</label>)}
          </div>
        </div>

        <h3>Forms</h3>
        <div className="field">
          <span className="label">The return must include</span>
          <div className="checks">
            {FORMS.map(([k, label]) => <label key={k}><input type="checkbox" checked={f.forms.includes(k)} onChange={() => set({ forms: toggle(f.forms, k), withoutForms: f.withoutForms.filter((x) => x !== k) })} /> {label}</label>)}
          </div>
        </div>
        <div className="field">
          <span className="label">The return must not include</span>
          <div className="checks">
            {FORMS.map(([k, label]) => <label key={k}><input type="checkbox" checked={f.withoutForms.includes(k)} onChange={() => set({ withoutForms: toggle(f.withoutForms, k), forms: f.forms.filter((x) => x !== k) })} /> {label}</label>)}
          </div>
        </div>

        <h3>Add to every household</h3>
        <div className="checks">
          <label><input type="checkbox" checked={f.itemize} onChange={(e) => set({ itemize: e.target.checked })} /> Itemized deductions (Schedule A)</label>
          <label><input type="checkbox" checked={f.depreciation} onChange={(e) => set({ depreciation: e.target.checked })} /> Depreciation on each business</label>
          <label><input type="checkbox" checked={f.estimatedPayments} onChange={(e) => set({ estimatedPayments: e.target.checked })} /> Quarterly estimated payments</label>
        </div>
        <div className="row wrap">
          {range("trades", "Stock trades on broker statements", "Replaces the household's stock sales")}
          {range("k1s", "Schedules K-1", "2025 and later")}
        </div>

        <h3>Names <small>(optional)</small></h3>
        <div className="row wrap">
          <label className="field"><span className="label">First name</span><input value={f.firstName} onChange={(e) => set({ firstName: e.target.value })} /></label>
          <label className="field"><span className="label">Spouse's first name</span><input value={f.spouseFirstName} onChange={(e) => set({ spouseFirstName: e.target.value })} /></label>
          <label className="field"><span className="label">Family surname</span><input value={f.lastName} onChange={(e) => set({ lastName: e.target.value })} /></label>
        </div>
      </section>

      <section className="side">
        <div className="card">
          <div className="side-head">
            <h2>Check</h2>
            <button onClick={runCheck} disabled={!nameOk || checking}>{checking ? "Checking…" : "Check again"}</button>
          </div>
          {!nameOk && <p className="muted">Give the profile a name to check it.</p>}
          {checking && !check && <p className="muted">Trying sample households…</p>}
          {check && !check.valid && <div className="banner bad"><ul>{check.errors.map((e: string) => <li key={e}>{e.replace(/^profile:?\s*/, "")}</li>)}</ul></div>}
          {check?.valid && <CheckResult r={check} />}
        </div>
        <div className="card">
          <h2>Profile file</h2>
          <pre className="log">{JSON.stringify(spec, null, 2)}</pre>
          {message && <p className={message.ok ? "banner ok" : "banner bad"}>{message.text}</p>}
          <button className="primary" disabled={!nameOk || builtin || !check?.valid || !check.matchRate} onClick={save}>
            {exists ? "Replace" : "Save"} profiles/{nameOk ? spec.name : "…"}.json
          </button>
          {nameOk && check?.valid && !check.matchRate && <p className="muted">Nothing matches yet, so it can't be saved. Loosen the conditions above.</p>}
        </div>
      </section>
    </div>
  );
}

function CheckResult({ r }: { r: any }) {
  const pct = r.matchRate * 100;
  const hh = (r.households ?? []).filter((h: any) => !h.error);
  return (
    <>
      <p>
        {r.matchRate ? <><b>{pct < 1 ? pct.toFixed(2) : pct.toFixed(1)}%</b> of {r.sample} sample households match.</> : <b className="bad">No sample household matches.</b>}
      </p>
      {r.mostRestrictive?.length > 0 && (
        <p className="muted">Rules out the most: {r.mostRestrictive.map((x: any) => `${CONDITION_NAMES[x.condition] ?? x.condition} (${Math.round(x.share * 100)}%)`).join(", ")}.</p>
      )}
      {hh.length > 0 && (
        <table className="preview">
          <thead><tr><th>Seed</th><th>Household</th><th>Status</th><th>Kids</th><th>Age</th><th>St</th><th>AGI</th><th>Refund / owed</th></tr></thead>
          <tbody>{hh.map((h: any) => (
            <tr key={h.seed}>
              <td>{h.seed}</td><td>{h.name}</td><td>{h.filingStatus}</td><td>{h.children}</td><td>{h.age}</td><td>{h.state}</td>
              <td className="num">{money(h.agi)}</td>
              <td className="num">{h.refund ? <span className="good">+{money(h.refund)}</span> : h.amountOwed ? `−${money(h.amountOwed)}` : "$0"}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      {(r.households ?? []).some((h: any) => h.error) && <p className="muted">Some seeds found no match; saving raises the number of tries.</p>}
      {Object.keys(r.forms ?? {}).length > 0 && (
        <p className="muted">Forms: {Object.entries(r.forms).sort((a: any, b: any) => b[1] - a[1]).map(([id, n]) => `${id} ${n}/${hh.length}`).join(", ")}</p>
      )}
      {Object.keys(r.unsupported ?? {}).length > 0 && <p className="muted">Outside the model: {Object.keys(r.unsupported).join("; ")}</p>}
    </>
  );
}
