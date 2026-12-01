/**
 * Scan-like packets: `fill --merge --scan <preset>` turns the merged packet into an image-only PDF that
 * looks scanned (tilt, shift, blur, noise, paper tint, compression), via scripts/scan.py
 * (python3 with pypdfium2, Pillow and numpy).
 *
 *   light    200 dpi colour, tilt up to 0.4°, light noise
 *   office   150 dpi grayscale, tilt up to 1.2°, soft focus, grey paper, JPEG
 *   fax      200 dpi black-and-white, tilt up to 2°, speckles
 *
 * The answer key's rectangles are moved to where each field lands on its tilted, shifted page.
 */
import fs from "fs-extra";
import path from "path";
import { execFileSync } from "child_process";

export const SCAN_PRESETS = ["light", "office", "fax"] as const;
export type ScanPreset = (typeof SCAN_PRESETS)[number];

export interface ScanPageTransform { angle: number; dx: number; dy: number }
export interface ScanInfo { preset: ScanPreset; dpi: number; seed: number; pages: ScanPageTransform[] }

export function parseScan(value: string | undefined): ScanPreset | null {
  const v = (value ?? "").trim().toLowerCase();
  if (!v || v === "off" || v === "none") return null;
  if (!(SCAN_PRESETS as readonly string[]).includes(v)) throw new Error(`--scan: expected ${SCAN_PRESETS.join(", ")} or off, got "${value}"`);
  return v as ScanPreset;
}

/** Replace `pdfPath` with a scan-like copy; returns each page's tilt and shift. */
export function scanPdf(pdfPath: string, preset: ScanPreset, seed: number): ScanInfo {
  const script = path.join(__dirname, "..", "..", "scripts", "scan.py");
  const tmp = pdfPath.replace(/\.pdf$/i, "") + ".scan-tmp.pdf";
  let out: string;
  try {
    out = execFileSync(process.env.PYTHON ?? "python3", [script, pdfPath, tmp, preset, String(seed)], { maxBuffer: 64 * 1024 * 1024 }).toString();
  } catch (err) {
    fs.removeSync(tmp);
    const stderr = String((err as { stderr?: Buffer }).stderr ?? "").trim();
    const msg = stderr ? stderr.split("\n").pop() : (err as Error).message.split("\n")[0];
    throw new Error(`scan failed (needs python3 with pypdfium2, Pillow and numpy; set PYTHON to use another interpreter): ${msg}`);
  }
  fs.moveSync(tmp, pdfPath, { overwrite: true });
  const parsed = JSON.parse(out) as Omit<ScanInfo, "seed">;
  return { ...parsed, seed };
}

/** Where a rectangle on an unscanned page lands on the scanned one: the bounding box of its tilted, shifted corners. */
export function scanRect(rect: [number, number, number, number], t: ScanPageTransform, size: [number, number]): [number, number, number, number] {
  const [cx, cy] = [size[0] / 2, size[1] / 2];
  const th = (t.angle * Math.PI) / 180;
  const [c, s] = [Math.cos(th), Math.sin(th)];
  const pts = [[rect[0], rect[1]], [rect[2], rect[1]], [rect[0], rect[3]], [rect[2], rect[3]]].map(([x, y]) => [
    cx + c * (x - cx) - s * (y - cy) + t.dx,
    cy + s * (x - cx) + c * (y - cy) + t.dy,
  ]);
  const r = (n: number) => Math.round(n * 100) / 100;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [r(Math.min(...xs)), r(Math.min(...ys)), r(Math.max(...xs)), r(Math.max(...ys))];
}
