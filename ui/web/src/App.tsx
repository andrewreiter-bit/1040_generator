import { useEffect, useState } from "react";
import { api, Status } from "./api";
import { Generate } from "./Generate";
import { Review } from "./Review";

const SCREENS = ["Generate", "Review", "Profiles"] as const;

export function App() {
  const [screen, setScreen] = useState<(typeof SCREENS)[number]>("Generate");
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api.status().then(setStatus).catch((e) => setError(e.message)); }, []);

  const failing = status?.checks.filter((c) => !c.ok) ?? [];
  return (
    <>
      <header>
        <h1>1040 Generator</h1>
        <nav>
          {SCREENS.map((s) => (
            <button key={s} className={s === screen ? "tab active" : "tab"} onClick={() => setScreen(s)}>{s}</button>
          ))}
        </nav>
      </header>
      <main className={screen === "Review" ? "wide" : ""}>
        {error && <p className="banner bad">Can't reach the generator: {error}. Is the terminal window still open?</p>}
        {failing.length > 0 && (
          <div className="banner bad">
            <strong>Not ready yet</strong>
            <ul>{failing.map((c) => <li key={c.name}><b>{c.name}:</b> {c.detail}. {c.fix}</li>)}</ul>
          </div>
        )}
        {screen === "Generate" && status && <Generate status={status} ready={failing.length === 0} />}
        {screen === "Review" && <Review />}
        {screen === "Profiles" && <p className="muted">The Profiles screen is coming next.</p>}
      </main>
    </>
  );
}
