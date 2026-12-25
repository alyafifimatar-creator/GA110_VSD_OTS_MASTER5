#!/usr/bin/env python3
"""
4:6 screw rotor end-section generator (male 4 lobes, female 6 lobes).

Outputs (default: only when missing; use --force to regenerate):
  cad/exports/rotor_male_4.sldcrv     SolidWorks "Curve Through XYZ Points" (x y z, mm, closed, z=0)
  cad/exports/rotor_female_6.sldcrv
  cad/exports/rotor_male_4.csv        backups with polar columns
  cad/exports/rotor_female_6.csv
  cad/exports/rotor_params.json       centre distance, helix lead / wrap values to TYPE into SolidWorks
  public/models/rotor_profiles.json   used by the Three.js procedural fallback
  cad/exports/rotor_*_fallback.stl    only with --stl (twisted-extrusion meshes, no SolidWorks needed)

Method: the male profile is analytic. The female profile is its numerical conjugate
(envelope of the swept male in the female frame), 6-fold symmetrised, minus a radial clearance.
Clearance is then re-verified on an independent phase grid.

NOTE: this is a synthetic symmetric-lobe educational profile, NOT the proprietary Atlas Copco
asymmetric SRP profile. Replace the male_radius() function (or the CSVs) with real data if you have it.
"""
import argparse
import json
import struct
import sys
from dataclasses import dataclass, asdict
from pathlib import Path

import numpy as np

Z_MALE, Z_FEMALE = 4, 6
RATIO = Z_MALE / Z_FEMALE  # female speed = male speed * 4/6
ROOT = Path(__file__).resolve().parent.parent


@dataclass
class P:
    center_distance: float = 140.0  # mm
    male_tip_r: float = 70.0
    male_root_r: float = 42.0
    sharp: float = 2.0              # lobe narrowness exponent
    clearance: float = 0.08         # mm radial rotor-rotor
    length: float = 250.0           # mm rotor length for helix
    male_wrap_deg: float = 300.0    # male twist over length (female = wrap * 4/6, opposite hand)
    pts_male: int = 480
    pts_female: int = 720

    @property
    def female_outer_r(self):
        return self.center_distance - self.male_root_r - self.clearance


def male_radius(theta, p: P):
    s = (0.5 + 0.5 * np.cos(Z_MALE * theta)) ** p.sharp  # lobe tip at theta = 0
    return p.male_root_r + (p.male_tip_r - p.male_root_r) * s


def conjugate_female(p: P, n_theta=2880, n_phi=1440, n_bins=3600):
    th = np.linspace(0, 2 * np.pi, n_theta, endpoint=False)
    r = male_radius(th, p)
    px, py = r * np.cos(th), r * np.sin(th)
    raw = np.full(n_bins, np.inf)
    for phi in np.linspace(0, 2 * np.pi, n_phi, endpoint=False):
        c, s = np.cos(phi), np.sin(phi)
        X = c * px - s * py - p.center_distance
        Y = s * px + c * py
        ang = phi * RATIO
        ca, sa = np.cos(ang), np.sin(ang)
        qx, qy = ca * X - sa * Y, sa * X + ca * Y
        rho = np.hypot(qx, qy)
        psi = np.arctan2(qy, qx) % (2 * np.pi)
        idx = (psi / (2 * np.pi) * n_bins).astype(int) % n_bins
        m = rho <= p.female_outer_r
        np.minimum.at(raw, idx[m], rho[m])
    raw[np.isinf(raw)] = p.female_outer_r
    raw = raw.reshape(Z_FEMALE, -1).min(axis=0)       # 6-fold symmetry
    raw = np.tile(raw, Z_FEMALE)
    k = np.ones(5) / 5
    smooth = np.convolve(np.r_[raw[-2:], raw, raw[:2]], k, mode="valid")
    final = np.minimum(smooth, raw) - p.clearance      # never larger than the envelope
    return np.minimum(final, p.female_outer_r)


def female_radius_fn(prof):
    n = len(prof)
    psi = np.linspace(0, 2 * np.pi, n, endpoint=False)

    def f(a):
        return np.interp(a % (2 * np.pi), np.r_[psi, 2 * np.pi], np.r_[prof, prof[0]])
    return f


def verify(p: P, prof, n_phi=720):
    f = female_radius_fn(prof)
    th = np.linspace(0, 2 * np.pi, 4000, endpoint=False)
    r = male_radius(th, p)
    px, py = r * np.cos(th), r * np.sin(th)
    min_gap = np.inf
    for phi in (np.linspace(0, 2 * np.pi, n_phi, endpoint=False) + 0.3 * np.pi / n_phi):
        c, s = np.cos(phi), np.sin(phi)
        X, Y = c * px - s * py - p.center_distance, s * px + c * py
        ang = phi * RATIO
        ca, sa = np.cos(ang), np.sin(ang)
        qx, qy = ca * X - sa * Y, sa * X + ca * Y
        rho, psi = np.hypot(qx, qy), np.arctan2(qy, qx)
        near = rho < p.female_outer_r * 1.3
        min_gap = min(min_gap, float(np.min(rho[near] - f(psi[near]))))
    return min_gap


def write_curve(path: Path, xy, stem):
    with open(path.with_suffix(".sldcrv"), "w", newline="\n") as fh:
        for x, y in xy:
            fh.write(f"{x:.5f} {y:.5f} 0.00000\n")
    with open(path.with_suffix(".csv"), "w", newline="\n") as fh:
        fh.write("idx,x_mm,y_mm,z_mm,r_mm,theta_deg\n")
        for i, (x, y) in enumerate(xy):
            fh.write(f"{i},{x:.5f},{y:.5f},0,{np.hypot(x, y):.5f},{np.degrees(np.arctan2(y, x)) % 360:.4f}\n")


def write_stl(path: Path, xy, length, wrap_deg, n_slices=48):
    """Twisted extrusion; profile is star-shaped about the origin so cap fans are valid."""
    tris = []
    xy = np.asarray(xy)
    n = len(xy)
    zs = np.linspace(0, length, n_slices + 1)
    rings = []
    for z in zs:
        a = np.radians(wrap_deg) * z / length
        c, s = np.cos(a), np.sin(a)
        rings.append(np.c_[c * xy[:, 0] - s * xy[:, 1], s * xy[:, 0] + c * xy[:, 1], np.full(n, z)])
    for k in range(n_slices):
        for i in range(n):
            j = (i + 1) % n
            a, b, c_, d = rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]
            tris += [(a, b, c_), (a, c_, d)]
    for k, flip in ((0, True), (n_slices, False)):
        ctr = np.array([0, 0, zs[k]])
        for i in range(n):
            j = (i + 1) % n
            a, b = rings[k][i], rings[k][j]
            tris.append((ctr, b, a) if flip else (ctr, a, b))
    with open(path, "wb") as fh:
        fh.write(b"4:6 rotor fallback".ljust(80, b" "))
        fh.write(struct.pack("<I", len(tris)))
        for t in tris:
            nrm = np.cross(t[1] - t[0], t[2] - t[0])
            ln = np.linalg.norm(nrm)
            nrm = nrm / ln if ln > 0 else nrm
            fh.write(struct.pack("<3f", *nrm))
            for v in t:
                fh.write(struct.pack("<3f", *v))
            fh.write(b"\0\0")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="regenerate even if files exist")
    ap.add_argument("--stl", action="store_true", help="also write fallback STL meshes")
    ap.add_argument("--out", default=str(ROOT / "cad" / "exports"))
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (ROOT / "public" / "models").mkdir(parents=True, exist_ok=True)
    mpath, fpath = out / "rotor_male_4", out / "rotor_female_6"
    need = args.force or not all(x.exists() for x in (
        mpath.with_suffix(".sldcrv"), fpath.with_suffix(".sldcrv"), mpath.with_suffix(".csv"), fpath.with_suffix(".csv")))
    p = P()
    if not need and not args.stl:
        print("OK: both .sldcrv (+ .csv) already exist; use --force to regenerate")
        return 0
    th = np.linspace(0, 2 * np.pi, p.pts_male, endpoint=False)
    rm = male_radius(th, p)
    male_xy = np.c_[rm * np.cos(th), rm * np.sin(th)]
    prof = conjugate_female(p)
    gap = verify(p, prof)
    ps = np.linspace(0, 2 * np.pi, p.pts_female, endpoint=False)
    rf = female_radius_fn(prof)(ps)
    female_xy = np.c_[rf * np.cos(ps), rf * np.sin(ps)]
    print(f"min rotor-rotor radial gap over mesh cycle: {gap:.4f} mm (target >= 0, nominal {p.clearance})")
    if gap < 0:
        print("FAIL: interference detected; increase --clearance or reduce lobe sharpness", file=sys.stderr)
        return 2
    if need:
        write_curve(mpath, male_xy, "male")
        write_curve(fpath, female_xy, "female")
        fw = p.male_wrap_deg * RATIO
        params = {
            "ratio": "4:6", "center_distance_mm": p.center_distance, "length_mm": p.length,
            "male": {"lobes": Z_MALE, "tip_r_mm": p.male_tip_r, "root_r_mm": p.male_root_r,
                     "wrap_deg": p.male_wrap_deg, "lead_mm_per_rev": round(p.length * 360 / p.male_wrap_deg, 3), "hand": "right"},
            "female": {"lobes": Z_FEMALE, "outer_r_mm": round(p.female_outer_r, 3), "root_r_mm": round(float(rf.min()), 3),
                       "wrap_deg": fw, "lead_mm_per_rev": round(p.length * 360 / fw, 3), "hand": "left",
                       "axis_offset_x_mm": p.center_distance},
            "min_gap_mm": round(gap, 4), "clearance_mm": p.clearance,
            "solidworks_note": "Type Pitch/Height/Revolutions in the Helix/Spiral dialog by hand; do not set via API (Error 438).",
        }
        (out / "rotor_params.json").write_text(json.dumps(params, indent=2))
        (ROOT / "public" / "models" / "rotor_profiles.json").write_text(json.dumps({
            "centerDistance": p.center_distance, "length": p.length, "maleWrapDeg": p.male_wrap_deg,
            "male": male_xy[::4].round(3).tolist(), "female": female_xy[::6].round(3).tolist()}))
        print(f"wrote {mpath}.sldcrv/.csv, {fpath}.sldcrv/.csv, rotor_params.json, public/models/rotor_profiles.json")
    if args.stl:
        write_stl(out / "rotor_male_4_fallback.stl", male_xy, p.length, p.male_wrap_deg)
        write_stl(out / "rotor_female_6_fallback.stl", female_xy, p.length, -p.male_wrap_deg * RATIO)
        print("wrote fallback STLs (female axis NOT offset; Blender script applies centre distance)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
