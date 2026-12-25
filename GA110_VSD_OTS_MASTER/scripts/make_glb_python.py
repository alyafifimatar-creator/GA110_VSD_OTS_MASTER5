#!/usr/bin/env python3
"""
Builds public/models/compressor_cutaway.glb with Python only (no SolidWorks, no Blender), from the rotor profiles in
cad/exports/rotor_male_4.csv and rotor_female_6.csv. Follows the same naming and axis contract as scripts/prep_screw_element.py:
  Rotor_Male, Rotor_Female (axis = node-local Y, female node offset X = 0.14 m), Housing_Outer, Housing_Cutaway,
  Bearing_End_Frames, Cooling_Fan (spins about local Z). Units: metres, Y-up.
The Blender pipeline gives a higher-quality result (decimation, PBR from your own SolidWorks exports); run it afterwards to overwrite this file.
Usage:  python scripts/make_glb_python.py
"""
import json
import sys
from pathlib import Path

import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial

ROOT = Path(__file__).resolve().parent.parent
EXPORTS = ROOT / "cad" / "exports"
OUT = ROOT / "public" / "models" / "compressor_cutaway.glb"


def load_profile(name):
    data = np.loadtxt(EXPORTS / name, delimiter=",", skiprows=1, usecols=(1, 2))
    return data / 1000.0  # mm -> m


def mat(rgb, metal, rough):
    return PBRMaterial(baseColorFactor=[*rgb, 1.0], metallicFactor=metal, roughnessFactor=rough, doubleSided=True)


def finish(mesh, material):
    _ = mesh.vertex_normals  # make sure normals are exported
    mesh.visual = trimesh.visual.TextureVisuals(material=material)
    return mesh


def twisted(profile, length, wrap_deg, slices=48):
    n = len(profile)
    rings = []
    for k in range(slices + 1):
        a = np.radians(wrap_deg) * k / slices
        c, s = np.cos(a), np.sin(a)
        rings.append(np.c_[c * profile[:, 0] - s * profile[:, 1], s * profile[:, 0] + c * profile[:, 1], np.full(n, length * k / slices)])
    verts = np.vstack(rings)
    faces = []
    for k in range(slices):
        for i in range(n):
            j = (i + 1) % n
            a, b, c, d = k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i
            faces += [[a, b, c], [a, c, d]]
    c0 = len(verts)
    verts = np.vstack([verts, [0, 0, 0], [0, 0, length]])
    for i in range(n):
        j = (i + 1) % n
        faces += [[c0, j, i], [c0 + 1, slices * n + i, slices * n + j]]
    gl = np.c_[verts[:, 0], verts[:, 2], -verts[:, 1]]  # rotor axis Z -> glTF Y (same as the Blender export)
    return trimesh.Trimesh(gl, np.array(faces), process=False)


def translate(x, y, z):
    t = np.eye(4)
    t[:3, 3] = [x, y, z]
    return t


def main():
    params = json.loads((EXPORTS / "rotor_params.json").read_text())
    length = params["length_mm"] / 1000.0
    cd = params["center_distance_mm"] / 1000.0
    male = finish(twisted(load_profile("rotor_male_4.csv"), length, params["male"]["wrap_deg"]), mat((0.15, 0.35, 0.80), 0.9, 0.30))
    female = finish(twisted(load_profile("rotor_female_6.csv"), length, -params["female"]["wrap_deg"]), mat((0.80, 0.30, 0.10), 0.9, 0.30))
    grey = mat((0.55, 0.58, 0.60), 0.7, 0.45)
    cy = length / 2
    outer = finish(trimesh.creation.box(extents=(0.36, 0.30, 0.30)), grey)
    cut = finish(trimesh.creation.box(extents=(0.36, 0.30, 0.15)), grey)
    plate = trimesh.creation.box(extents=(0.36, 0.03, 0.30))
    plates = trimesh.util.concatenate([plate.copy().apply_translation([cd / 2, -0.025, 0]), plate.copy().apply_translation([cd / 2, length + 0.025, 0])])
    plates = finish(plates, mat((0.25, 0.25, 0.28), 0.85, 0.35))
    hub = trimesh.creation.cylinder(radius=0.03, height=0.04, sections=24)
    blades = [hub] + [trimesh.creation.box(extents=(0.30, 0.045, 0.008)).apply_transform(trimesh.transformations.rotation_matrix(np.radians(a), [0, 0, 1])) for a in (0, 60, 120)]
    fan = finish(trimesh.util.concatenate(blades), mat((0.10, 0.10, 0.12), 0.1, 0.6))

    scene = trimesh.Scene()
    scene.add_geometry(male, node_name="Rotor_Male", geom_name="Rotor_Male_mesh")
    scene.add_geometry(female, node_name="Rotor_Female", geom_name="Rotor_Female_mesh", transform=translate(cd, 0, 0))
    scene.add_geometry(outer, node_name="Housing_Outer", geom_name="Housing_Outer_mesh", transform=translate(cd / 2, cy, 0))
    scene.add_geometry(cut, node_name="Housing_Cutaway", geom_name="Housing_Cutaway_mesh", transform=translate(cd / 2, cy, -0.075))
    scene.add_geometry(plates, node_name="Bearing_End_Frames", geom_name="Bearing_End_Frames_mesh")
    scene.add_geometry(fan, node_name="Cooling_Fan", geom_name="Cooling_Fan_mesh", transform=translate(cd / 2, cy, -0.25))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(scene.export(file_type="glb"))
    # verify the naming contract from the file itself
    raw = OUT.read_bytes()
    jlen = int.from_bytes(raw[12:16], "little")
    gltf = json.loads(raw[20:20 + jlen])
    names = {n.get("name") for n in gltf["nodes"]}
    need = {"Rotor_Male", "Rotor_Female", "Housing_Outer", "Housing_Cutaway", "Bearing_End_Frames", "Cooling_Fan"}
    if not need <= names:
        print("ERROR: missing node names", need - names)
        return 1
    print(f"GLB_OK {OUT} {OUT.stat().st_size} bytes; nodes: {sorted(n for n in names if n)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
