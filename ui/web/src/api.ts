export interface Check { name: string; ok: boolean; detail: string; fix?: string }
/** Is the Tax Workpaper Builder skill set up on this machine (ui/server/workpaper.ts)? */
export interface SkillStatus { ready: boolean; scripts?: string; detail: string; fix?: string }
export interface Status {
  checks: Check[]; profiles: string[]; profileKinds: { name: string; kind: "builtin" | "spec" }[]; years: number[]; tiers: string[]; scans: string[];
  workpaper?: SkillStatus;   // missing from a server started before the option existed
  packets?: PacketChoice[];  // skill-built packets under output/ (missing from an older server)
}
/** A packet the Tax Workpaper Builder skill built: <scenario>/preparer/<id>_profile.json. `built`: its answer key is there. */
export interface PacketChoice { folder: string; scenarioId: string; taxYear: number; built: boolean }
export type State = "queued" | "running" | "done" | "failed" | "cancelled";
export interface Settings {
  kind: "returns" | "tiers" | "workpaper"; profile: string; seed: number; years: number[]; tiers: string[];
  packet?: string;           // workpaper: a scenario folder or profile .json
  plant?: number;            // with workpaper: issues planted in the client documents
  worksheets: boolean; itemize: boolean; errors: number; scan: string; copyBOnly: boolean; workpaper: boolean;
}
/** One return's workpaper: the profile, and the skill's build if it ran. Paths are under output/. */
export interface WorkpaperResult {
  taxYear: number; scenarioId: string; profile: string; built: boolean; error?: string;
  ties?: number; lines?: number; differs?: string[]; findings?: string[]; notCarried: string[];
  planted?: number; returnErrors?: number; combined?: string; plantedRegistered?: number;
  folder?: string; packet?: string; workbook?: string; answerKey?: string;
}
/** A return made from a workpaper: how its lines tie to the skill's. Paths are under output/ when given. */
export interface FromWorkpaperResult {
  scenarioId: string; taxYear: number; comparedWith: "skill" | "profile" | null; ties: number; lines: number;
  differs: { key: string; ours: number; skill: number | null; why?: string }[];
  expectedDifferences: string[]; notCarried: string[]; plantedIssues: number;
  scenario: string; packet?: string; answerKey?: string;
}
export interface Job {
  id: string; settings: Settings; state: State; created: string;
  steps: { label: string; state: State }[]; log: string[]; folder?: string; files: string[]; error?: string;
  workpaper?: WorkpaperResult[]; workpaperNote?: string;
  fromWorkpaper?: FromWorkpaperResult;
}

export interface PacketInfo {
  pdf: string; key: string; profile?: string; taxYear?: number; pageCount?: number;
  errors: number; worksheets: boolean; scan?: string | null; taxConsistent?: boolean;
}
export interface RunInfo { folder: string; modified: string; packets: PacketInfo[] }

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body as T;
}
const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const api = {
  status: () => call<Status>("/api/status"),
  runs: () => call<RunInfo[]>("/api/runs"),
  key: (path: string) => call<any>(`/api/file?path=${encodeURIComponent(path)}`),
  spec: (name: string) => call<any>(`/api/profiles/${name}`),
  checkSpec: (spec: unknown) => call<any>("/api/profiles/check", post({ spec })),
  saveSpec: (spec: unknown, overwrite: boolean) => call<{ ok: boolean; file: string }>("/api/profiles/save", post({ spec, overwrite })),
  jobs: () => call<Job[]>("/api/jobs"),
  start: (s: Settings) => call<Job>("/api/jobs", post(s)),
  cancel: (id: string) => call<Job>(`/api/jobs/${id}/cancel`, post({})),
  saveSkill: (path: string) => call<SkillStatus>("/api/workpaper-skill", post({ path })),
  open: (path: string) => call<{ ok: boolean }>("/api/open", post({ path })),
  fileUrl: (path: string, download = false) => `/api/file?path=${encodeURIComponent(path)}${download ? "&download" : ""}`,
};
