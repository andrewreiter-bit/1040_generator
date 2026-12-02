import { useEffect, useMemo, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { api, PacketInfo, RunInfo } from "./api";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

type Rect = [number, number, number, number];
interface Field { pdfField?: string; key?: string; label?: string; value?: string; page?: number; rect?: Rect; doc: string }
interface Sheet { id: string; title: string; page?: number; lines?: any[]; doc: string }
type Tab = "errors" | "worksheets" | "documents" | "page" | "summary";

const money = (v: unknown) =>
  typeof v === "number" ? v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v ?? "");

export function Review() {
  const [runs, setRuns] = useState<RunInfo[]>([]);
  const [packet, setPacket] = useState<PacketInfo | null>(null);
  const [key, setKey] = useState<any>(null);
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1.25);
  const [tab, setTab] = useState<Tab>("errors");
  const [highlight, setHighlight] = useState<{ page: number; rects: Rect[] } | null>(null);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [onlyWorksheets, setOnlyWorksheets] = useState(false);
  const [error, setError] = useState("");

  const refresh = () => api.runs().then(setRuns).catch((e) => setError(e.message));
  useEffect(() => { refresh(); }, []);

  // Load the chosen packet and its answer key.
  useEffect(() => {
    if (!packet) return;
    let cancelled = false;
    setDoc(null); setKey(null); setPage(1); setHighlight(null); setError("");
    api.key(packet.key).then((k) => {
      if (cancelled) return;
      setKey(k);
      setTab(k.errors?.length ? "errors" : (k.returnSummary || (k.documents ?? []).some((d: any) => d.worksheets?.length)) ? "worksheets" : "documents");
    }).catch((e) => setError(e.message));
    const task = pdfjs.getDocument(api.fileUrl(packet.pdf));
    task.promise.then((d) => { if (!cancelled) setDoc(d); }).catch((e) => setError(`Couldn't open the PDF: ${e.message}`));
    return () => { cancelled = true; task.destroy(); };
  }, [packet]);

  // Everything in the key that points at a page.
  const fields = useMemo<Field[]>(() =>
    (key?.documents ?? []).flatMap((d: any) => (d.fields ?? []).map((f: any) => ({ ...f, doc: d.document }))), [key]);
  const sheets = useMemo<Sheet[]>(() => {
    if (!key) return [];
    const out: Sheet[] = [];
    if (key.returnSummary) out.push({ id: "summary", title: "Return summary", page: key.returnSummary.page, lines: key.returnSummary.sections?.flatMap((s: any) => [{ heading: s.title }, ...s.lines]), doc: "" });
    for (const d of key.documents ?? []) {
      for (const f of d.frontMatter ?? []) out.push({ ...f, doc: d.document });
      for (const w of d.worksheets ?? []) out.push({ ...w, doc: d.document });
    }
    return out.sort((a, b) => (a.page ?? 0) - (b.page ?? 0));
  }, [key]);
  const errors: any[] = key?.errors ?? [];
  const pageCount = doc?.numPages ?? key?.packet?.pageCount ?? 0;
  const go = (p: number) => { if (p >= 1 && p <= pageCount) setPage(p); };

  function showError(e: any) {
    const pages: number[] = e.pages ?? [];
    if (!pages.length) { setHighlight(null); return; }
    const want = new Set<string>(e.pdfFields ?? []);
    const inDoc = fields.filter((f) => f.doc === e.document && f.rect && f.page);
    const byName = inDoc.filter((f) => want.has(f.pdfField ?? "") || (e.line && (f.key === e.line || f.key?.endsWith(`.${e.line}`) || f.key === `line${e.line}`)));
    // Information returns have no line keys: fall back to the fields showing the wrong amount.
    const plain = (v: unknown) => String(v ?? "").replace(/[$,\s]/g, "");
    const hits = byName.length ? byName : e.actual ? inDoc.filter((f) => plain(f.value) === plain(e.actual)) : [];
    const first = hits.find((f) => pages.includes(f.page!))?.page ?? pages[0];
    setPage(first);
    setHighlight({ page: first, rects: hits.filter((f) => f.page === first).map((f) => f.rect!) });
  }

  // Keyboard: left/right arrows turn pages.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement)?.tagName === "INPUT") return;
      if (ev.key === "ArrowRight") go(page + 1);
      if (ev.key === "ArrowLeft") go(page - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const docOnPage = (key?.documents ?? []).find((d: any) => d.pages && page >= d.pages.start && page <= d.pages.end);
  const errorPages = new Set<number>(errors.flatMap((e) => e.pages ?? []));

  return (
    <div className="review">
      <aside className="card picker">
        <div className="picker-head"><h2>Packets</h2><button className="link" onClick={refresh}>Refresh</button></div>
        <label><input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} /> With errors</label>
        <label><input type="checkbox" checked={onlyWorksheets} onChange={(e) => setOnlyWorksheets(e.target.checked)} /> With worksheets</label>
        {runs.length === 0 && <p className="muted">No packets in output/ yet. Make some on the Generate screen.</p>}
        {runs.map((r) => {
          const shown = r.packets.filter((p) => (!onlyErrors || p.errors > 0) && (!onlyWorksheets || p.worksheets));
          if (!shown.length) return null;
          return (
            <div key={r.folder} className="run">
              <div className="run-name">{r.folder.replace(/^output\/?/, "") || "output"}</div>
              {shown.map((p) => (
                <button key={p.pdf} className={`packet ${packet?.pdf === p.pdf ? "active" : ""}`} onClick={() => setPacket(p)}>
                  <span>{p.pdf.split("/").pop()}</span>
                  <span className="badges">
                    {p.pageCount ? <i>{p.pageCount} pp</i> : null}
                    {p.errors ? <i className="bad">{p.errors} error{p.errors === 1 ? "" : "s"}</i> : null}
                    {p.worksheets ? <i>worksheets</i> : null}
                    {p.scan ? <i>scan</i> : null}
                  </span>
                </button>
              ))}
            </div>
          );
        })}
      </aside>

      <section className="viewer card">
        {!packet && <p className="muted">Pick a packet on the left.</p>}
        {error && <p className="banner bad">{error}</p>}
        {packet && (
          <>
            <div className="toolbar">
              <button onClick={() => go(page - 1)} disabled={page <= 1}>‹</button>
              <span>Page <input className="small" type="number" value={page} min={1} max={pageCount} onChange={(e) => go(Number(e.target.value))} /> of {pageCount}</span>
              <button onClick={() => go(page + 1)} disabled={page >= pageCount}>›</button>
              <span className="spacer" />
              <button onClick={() => setScale((s) => Math.max(0.5, s - 0.25))}>−</button>
              <span>{Math.round(scale * 100)}%</span>
              <button onClick={() => setScale((s) => Math.min(3, s + 0.25))}>+</button>
              <a href={api.fileUrl(packet.pdf)} target="_blank" rel="noreferrer">Open PDF</a>
            </div>
            <div className="page-info muted">
              {docOnPage ? docOnPage.document : "—"}
              {errorPages.has(page) && <b className="bad"> · has an error</b>}
            </div>
            {doc && <PageView doc={doc} page={page} scale={scale} rects={highlight?.page === page ? highlight.rects : []} />}
          </>
        )}
      </section>

      <aside className="card keypanel">
        {key && (
          <>
            <nav className="subtabs">
              {([["errors", `Errors (${errors.length})`], ["worksheets", `Worksheets (${sheets.length})`], ["documents", "Documents"], ["page", "This page"], ["summary", "Summary"]] as [Tab, string][]).map(([t, label]) => (
                <button key={t} className={t === tab ? "tab active" : "tab"} onClick={() => setTab(t)}>{label}</button>
              ))}
            </nav>
            {tab === "errors" && (errors.length === 0 ? <p className="muted">No labelled errors in this packet.</p> : errors.map((e) => (
              <div key={e.id} className="item" onClick={() => showError(e)}>
                <div><b>{e.id}</b> <span className="pill">{e.type}</span> {e.inPacket === false && <span className="pill bad">not in packet</span>}</div>
                <div>{e.description}</div>
                {e.expected !== undefined && <div className="muted">Expected {e.expected} · shows {e.actual}</div>}
                {e.pages?.length ? <div className="muted">Pages {e.pages.join(", ")}</div> : null}
                {e.removedAmounts && (
                  <details><summary>Its amounts</summary>
                    <table><tbody>{Object.entries(e.removedAmounts).map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{String(v)}</td></tr>)}</tbody></table>
                  </details>
                )}
              </div>
            )))}
            {tab === "worksheets" && (sheets.length === 0 ? <p className="muted">No worksheets in this packet. Tick "Worksheets and return summary" on the Generate screen to add them.</p> : sheets.map((w, i) => (
              <details key={`${w.id}-${i}`} className="item">
                <summary onClick={() => w.page && go(w.page)}><b>{w.title}</b> {w.page ? <span className="muted">p. {w.page}</span> : null}</summary>
                <table><tbody>{(w.lines ?? []).map((l: any, j: number) => l.heading
                  ? <tr key={j}><th colSpan={3}>{l.heading}</th></tr>
                  : <tr key={j} title={l.from ?? ""}><td>{l.line ?? ""}</td><td>{l.label}</td><td className="num">{l.amount !== undefined ? money(l.amount) : l.text ?? ""}</td></tr>)}</tbody></table>
              </details>
            )))}
            {tab === "documents" && (
              <table className="docs"><tbody>{(key.documents ?? []).map((d: any, i: number) => (
                <tr key={i} className={d.pages && page >= d.pages.start && page <= d.pages.end ? "current" : ""} onClick={() => d.pages && go(d.pages.start)}>
                  <td>{d.document}</td>
                  <td className="muted">{d.pages ? (d.pages.start === d.pages.end ? `p. ${d.pages.start}` : `pp. ${d.pages.start}–${d.pages.end}`) : ""}</td>
                  <td>{errors.some((e) => e.document === d.document) && <span className="pill bad">error</span>}{d.worksheets?.length ? <span className="pill">worksheet</span> : null}</td>
                </tr>
              ))}</tbody></table>
            )}
            {tab === "page" && <PageFields fields={fields.filter((f) => f.page === page)} onHover={(r) => setHighlight(r ? { page, rects: [r] } : null)} />}
            {tab === "summary" && <Summary k={key} />}
          </>
        )}
      </aside>
    </div>
  );
}

function PageView({ doc, page, scale, rects }: { doc: pdfjs.PDFDocumentProxy; page: number; scale: number; rects: Rect[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [viewport, setViewport] = useState<any>(null);
  useEffect(() => {
    let task: any;
    let cancelled = false;
    doc.getPage(page).then((p) => {
      if (cancelled || !canvas.current) return;
      const vp = p.getViewport({ scale });
      const ratio = window.devicePixelRatio || 1;
      const c = canvas.current;
      c.width = Math.floor(vp.width * ratio); c.height = Math.floor(vp.height * ratio);
      c.style.width = `${vp.width}px`; c.style.height = `${vp.height}px`;
      task = p.render({ canvasContext: c.getContext("2d")!, viewport: vp, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined });
      task.promise.catch(() => {});
      setViewport(vp);
    });
    return () => { cancelled = true; task?.cancel(); };
  }, [doc, page, scale]);
  return (
    <div className="page-wrap">
      <div className="page">
        <canvas ref={canvas} />
        {viewport && rects.map((r, i) => {
          const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(r);
          return <div key={i} className="hl" style={{ left: Math.min(x1, x2) - 3, top: Math.min(y1, y2) - 3, width: Math.abs(x2 - x1) + 6, height: Math.abs(y2 - y1) + 6 }} />;
        })}
      </div>
    </div>
  );
}

function PageFields({ fields, onHover }: { fields: Field[]; onHover: (r: Rect | null) => void }) {
  if (!fields.length) return <p className="muted">No filled fields on this page (instructions, a worksheet or a statement).</p>;
  return (
    <table className="fields"><tbody>{fields.map((f, i) => (
      <tr key={i} onMouseEnter={() => f.rect && onHover(f.rect)} onMouseLeave={() => onHover(null)}>
        <td title={f.pdfField}>{f.label ?? f.key}</td><td className="num">{f.value}</td>
      </tr>
    ))}</tbody></table>
  );
}

function Summary({ k }: { k: any }) {
  return (
    <>
      <p className="muted">
        {k.packet?.profile} · tax year {k.packet?.taxYear} · {k.packet?.pageCount} pages
        {k.flags?.taxConsistent === false && " · not tax-consistent"}{k.flags?.scan && ` · scan ${k.flags.scan}`}
      </p>
      {(k.households ?? []).map((h: any) => (
        <div key={h.household} className="item">
          <b>{h.taxpayer?.firstName} {h.taxpayer?.lastName}</b> <span className="muted">seed {h.seed}</span>
          <table><tbody>{Object.entries(h.summary ?? {}).map(([name, v]) => (
            <tr key={name}><td>{name.replace(/([A-Z])/g, " $1").toLowerCase()}</td><td className="num">{typeof v === "number" ? money(v) : String(v)}</td></tr>
          ))}</tbody></table>
        </div>
      ))}
    </>
  );
}
