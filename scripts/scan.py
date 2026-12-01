#!/usr/bin/env python3
"""
Make a scan-like copy of a PDF: every page is rendered to an image, then tilted, shifted, blurred,
speckled and compressed like a page that went through a scanner or fax, and saved as an image-only
PDF with the same page sizes (no text layer).

    python3 scripts/scan.py <in.pdf> <out.pdf> <preset> <seed>

Presets: light (200 dpi colour, barely tilted), office (150 dpi grayscale, tilted, soft, JPEG),
fax (200 dpi black-and-white, more tilt, speckles).

Prints JSON on stdout: {"preset", "dpi", "pages": [{"angle", "dx", "dy"}]}. Each page's content was
rotated `angle` degrees counter-clockwise about the page centre, then moved (dx, dy) PDF points
(x right, y up), so a point p maps to  centre + R(angle)·(p − centre) + (dx, dy).

Needs: pypdfium2, Pillow, numpy.
"""
import json
import math
import random
import sys

import numpy as np
import pypdfium2 as pdfium
from PIL import Image, ImageFilter

PRESETS = {
    "light":  dict(dpi=200, gray=False, angle=0.4, shift=3,  blur=0.0, noise=1,  speckle=0.0,    contrast=0.97, tint=(252, 251, 248), jpeg=70, bw=False),
    "office": dict(dpi=150, gray=True,  angle=1.2, shift=8,  blur=0.5, noise=3,  speckle=0.0003, contrast=0.90, tint=(244, 244, 244), jpeg=60, bw=False),
    "fax":    dict(dpi=200, gray=True,  angle=2.0, shift=12, blur=0.9, noise=12, speckle=0.0015, contrast=1.00, tint=(255, 255, 255), jpeg=0,  bw=True),
}


def scan_page(img: Image.Image, p: dict, rnd: random.Random):
    scale = p["dpi"] / 72.0
    angle = rnd.uniform(-p["angle"], p["angle"])
    dx_pt = rnd.uniform(-p["shift"], p["shift"])
    dy_pt = rnd.uniform(-p["shift"], p["shift"])
    mode = "L" if p["gray"] else "RGB"
    img = img.convert(mode)
    fill = p["tint"][0] if mode == "L" else p["tint"]
    # PIL: rotate counter-clockwise about the centre, then translate (pixels, x right, y down).
    img = img.rotate(angle, resample=Image.BICUBIC, expand=False, fillcolor=fill,
                     translate=(dx_pt * scale, -dy_pt * scale))
    if p["blur"]:
        img = img.filter(ImageFilter.GaussianBlur(p["blur"]))
    a = np.asarray(img).astype(np.float32)
    # Paper tint and faded ink: map 0..255 into [ink, paper].
    paper = np.array(p["tint"][0] if mode == "L" else p["tint"], dtype=np.float32)
    ink = 255.0 * (1 - p["contrast"])
    a = ink + (a / 255.0) * (paper - ink)
    nprnd = np.random.default_rng(rnd.randrange(2**32))
    if p["noise"]:
        a = a + nprnd.normal(0, p["noise"], a.shape[:2] + ((1,) if a.ndim == 3 else ()))
    if p["speckle"]:
        dots = nprnd.random(a.shape[:2]) < p["speckle"]
        a[dots] = 30
    a = np.clip(a, 0, 255).astype(np.uint8)
    out = Image.fromarray(a, mode)
    if p["bw"]:
        out = out.point(lambda v: 255 if v > 150 else 0).convert("1")
    return out, {"angle": round(angle, 4), "dx": round(dx_pt, 2), "dy": round(dy_pt, 2)}


def main():
    src, dst, preset, seed = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
    if preset not in PRESETS:
        sys.exit(f"unknown scan preset {preset!r}; use one of {', '.join(PRESETS)}")
    p = PRESETS[preset]
    rnd = random.Random(seed)
    pdf = pdfium.PdfDocument(src)
    pages, info = [], []
    for i in range(len(pdf)):
        img = pdf[i].render(scale=p["dpi"] / 72.0, grayscale=p["gray"]).to_pil()
        out, t = scan_page(img, p, rnd)
        pages.append(out)
        info.append(t)
    pdf.close()
    save = dict(save_all=True, append_images=pages[1:], resolution=float(p["dpi"]))
    if p["jpeg"]:
        save["quality"] = p["jpeg"]
    pages[0].save(dst, "PDF", **save)
    json.dump({"preset": preset, "dpi": p["dpi"], "pages": info}, sys.stdout)


if __name__ == "__main__":
    main()
