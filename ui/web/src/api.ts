export interface Check { name: string; ok: boolean; detail: string; fix?: string }
export interface Status { checks: Check[]; profiles: string[]; profileKinds: { name: string; kind: "builtin" | "spec" }[]; years: number[]; tiers: string[]; scans: string[] }
export type State = "queued" | "running" | "done" | "failed" | "cancelled";
export interface Settings {
  kind: "returns" | "tiers"; profile: string; seed: number; years: number[]; tiers: string[];
  worksheets: boolean; itemize: boolean; errors: number; scan: string; copyBOnly: boolean;
}
export interface Job {
  id: string; settings: Settings; state: State; created: string;
  steps: { label: string; state: State }[]; log: string[]; folder?: string; files: string[]; error?: string;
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
  open: (path: string) => call<{ ok: boolean }>("/api/open", post({ path })),
  fileUrl: (path: string, download = false) => `/api/file?path=${encodeURIComponent(path)}${download ? "&download" : ""}`,
};
