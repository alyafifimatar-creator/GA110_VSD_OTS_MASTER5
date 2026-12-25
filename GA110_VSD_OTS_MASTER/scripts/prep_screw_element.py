"""
Blender 5.2 LTS CLI: normalise the screw-element assets and export public/models/compressor_cutaway.glb

  blender -b --python scripts/prep_screw_element.py -- --exports cad/exports --out public/models/compressor_cutaway.glb

Inputs (first match wins, per object): <exports>/<stem>.stl | .obj | .ply
  Rotor_Male           rotor_male_4(.stl|_fallback.stl)
  Rotor_Female         rotor_female_6(...)
  Housing_Outer        housing_outer.*      (placeholder generated if missing)
  Bearing_End_Frames   bearing_end_frames.* (placeholder generated if missing)
  Cooling_Fan          cooling_fan.*        (placeholder generated if missing)
  Housing_Cutaway      derived: Housing_Outer minus a cut box (Boolean applied)
STEP is NOT imported by Blender; convert STEP->STL/OBJ first (SolidWorks STL export, FreeCAD or CadQuery).

Contract: glTF units = metres (mm sources scaled x0.001), exported Y-up. Rotors keep their
Blender +Z axis, which becomes glTF +Y (rotate nodes about local Y). Each node carries extras "axis" and "ots_part"; the web
viewer reads these and rotates about the right local axis.
"""
import math
import sys
from pathlib import Path

import bpy
import bmesh

CENTER_DISTANCE_MM = 140.0
NAMES = ["Rotor_Male", "Rotor_Female", "Housing_Outer", "Housing_Cutaway", "Bearing_End_Frames", "Cooling_Fan"]
SOURCES = {
    "Rotor_Male": ["rotor_male_4", "rotor_male_4_fallback"],
    "Rotor_Female": ["rotor_female_6", "rotor_female_6_fallback"],
    "Housing_Outer": ["housing_outer"],
    "Bearing_End_Frames": ["bearing_end_frames"],
    "Cooling_Fan": ["cooling_fan"],
}
DECIMATE_RATIO = {"Rotor_Male": 0.5, "Rotor_Female": 0.5, "Housing_Outer": 0.6, "Bearing_End_Frames": 0.7, "Cooling_Fan": 0.7}
MATERIALS = {  # name: (base colour, metallic, roughness)
    "MAT_Rotor_Male": ((0.15, 0.35, 0.80, 1), 0.9, 0.30),
    "MAT_Rotor_Female": ((0.80, 0.30, 0.10, 1), 0.9, 0.30),
    "MAT_Housing": ((0.55, 0.58, 0.60, 1), 0.7, 0.45),
    "MAT_Bearing": ((0.25, 0.25, 0.28, 1), 0.85, 0.35),
    "MAT_Fan": ((0.10, 0.10, 0.12, 1), 0.1, 0.6),
}
MAT_FOR = {"Rotor_Male": "MAT_Rotor_Male", "Rotor_Female": "MAT_Rotor_Female", "Housing_Outer": "MAT_Housing",
           "Housing_Cutaway": "MAT_Housing", "Bearing_End_Frames": "MAT_Bearing", "Cooling_Fan": "MAT_Fan"}


def arg(flag, default):
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    return a[a.index(flag) + 1] if flag in a else default


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def import_mesh(path: Path):
    before = set(bpy.data.objects)
    ext = path.suffix.lower()
    if ext == ".stl":
        bpy.ops.wm.stl_import(filepath=str(path))
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=str(path))
    elif ext == ".ply":
        bpy.ops.wm.ply_import(filepath=str(path))
    else:
        raise RuntimeError(f"Unsupported format {path.name}")
    new = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    if not new:
        raise RuntimeError(f"No mesh imported from {path}")
    bpy.ops.object.select_all(action="DESELECT")
    for o in new:
        o.select_set(True)
    bpy.context.view_layer.objects.active = new[0]
    if len(new) > 1:
        bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def find_source(exports: Path, stems):
    for s in stems:
        for ext in (".stl", ".obj", ".ply"):
            p = exports / (s + ext)
            if p.exists():
                return p
    return None


def normalise(obj, name, mm=True, origin="geometry_bounds_xy"):
    obj.name = name
    obj.data.name = name + "_mesh"
    if mm:
        obj.scale = (0.001, 0.001, 0.001)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    # merge doubles, fix normals, shade smooth
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-6)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth()
    # origin on the rotor/axis centre line: XY bounds centre, Z = start of the part
    xs = [v.co.x for v in obj.data.vertices]
    ys = [v.co.y for v in obj.data.vertices]
    zs = [v.co.z for v in obj.data.vertices]
    cx, cy, cz = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, min(zs)
    if name.startswith("Rotor_"):
        cx = cy = 0.0  # keep profile axis (profiles are generated about their own origin)
    for v in obj.data.vertices:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= cz
    obj.location = (0, 0, 0)


def decimate(obj, ratio):
    m = obj.modifiers.new("Decimate", "DECIMATE")
    m.ratio = ratio
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=m.name)


def make_placeholder(name):
    cd = CENTER_DISTANCE_MM / 1000.0
    if name == "Housing_Outer":
        bpy.ops.mesh.primitive_cube_add(size=1)
        o = bpy.context.active_object
        o.scale = (0.22 + cd, 0.30, 0.30)
        o.location = (cd / 2, 0, 0.125)
    elif name == "Bearing_End_Frames":
        bpy.ops.mesh.primitive_cylinder_add(radius=0.11, depth=0.03)
        o = bpy.context.active_object
        o.location = (0, 0, -0.02)
        bpy.ops.mesh.primitive_cylinder_add(radius=0.11, depth=0.03)
        o2 = bpy.context.active_object
        o2.location = (0, 0, 0.27)
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        o2.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.join()
    elif name == "Cooling_Fan":
        bpy.ops.mesh.primitive_cylinder_add(radius=0.16, depth=0.03, vertices=8)
        o = bpy.context.active_object
        o.location = (cd / 2, 0.25, 0.125)  # behind the housing (glTF -Z), clear of the cutaway view
        o.rotation_euler = (math.pi / 2, 0, 0)
    else:
        raise ValueError(name)
    o = bpy.context.active_object
    o.name = name
    # keep the fan origin at its centre so the viewer can spin it in place
    bpy.ops.object.transform_apply(location=(name != "Cooling_Fan"), rotation=True, scale=True)
    return o


def build_cutaway(housing):
    cut = housing.copy()
    cut.data = housing.data.copy()
    cut.name = "Housing_Cutaway"
    cut.data.name = "Housing_Cutaway_mesh"
    bpy.context.collection.objects.link(cut)
    xs = [v.co.x for v in cut.data.vertices]
    ys = [v.co.y for v in cut.data.vertices]
    zs = [v.co.z for v in cut.data.vertices]
    bpy.ops.mesh.primitive_cube_add(size=1)
    box = bpy.context.active_object
    box.name = "_cutter"
    # remove the front (-Y) half of the shell so both rotors are visible
    box.scale = ((max(xs) - min(xs)) * 1.2, (max(ys) - min(ys)) * 0.5, (max(zs) - min(zs)) * 1.2)
    box.location = ((max(xs) + min(xs)) / 2, min(ys) + box.scale.y / 2 - 0.001, (max(zs) + min(zs)) / 2)
    mod = cut.modifiers.new("Cut", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.object = box
    mod.solver = "EXACT"
    bpy.context.view_layer.objects.active = cut
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(box, do_unlink=True)
    return cut


def make_materials():
    out = {}
    for n, (col, met, rough) in MATERIALS.items():
        m = bpy.data.materials.new(n)
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = col
        b.inputs["Metallic"].default_value = met
        b.inputs["Roughness"].default_value = rough
        out[n] = m
    return out


def main():
    exports = Path(arg("--exports", "cad/exports")).resolve()
    out = Path(arg("--out", "public/models/compressor_cutaway.glb")).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    reset_scene()
    objs, used = {}, []
    for name in ("Rotor_Male", "Rotor_Female", "Housing_Outer", "Bearing_End_Frames", "Cooling_Fan"):
        src = find_source(exports, SOURCES[name])
        if src:
            o = import_mesh(src)
            normalise(o, name)
            used.append(f"{name} <- {src.name}")
        elif name.startswith("Rotor_"):
            raise SystemExit(f"ERROR: {name} source missing in {exports}. Run scripts/generate_screw_profiles_4_6.py --stl or export STL from SolidWorks.")
        else:
            o = make_placeholder(name)
            used.append(f"{name} <- placeholder primitive")
        objs[name] = o
    # female axis offset by centre distance (generator writes it about its own origin)
    objs["Rotor_Female"].location.x = CENTER_DISTANCE_MM / 1000.0
    bpy.context.view_layer.update()
    for n, r in DECIMATE_RATIO.items():
        decimate(objs[n], r)
    objs["Housing_Cutaway"] = build_cutaway(objs["Housing_Outer"])
    mats = make_materials()
    for n, o in objs.items():
        o.data.materials.clear()
        o.data.materials.append(mats[MAT_FOR[n]])
        o["axis"] = "blenderZ" if n.startswith("Rotor_") or n == "Bearing_End_Frames" else "blenderY"
        o["ots_part"] = n
    missing = [n for n in NAMES if n not in bpy.data.objects]
    if missing:
        raise SystemExit(f"ERROR: naming contract broken, missing {missing}")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", export_apply=True, export_yup=True,
                              export_extras=True, export_materials="EXPORT")
    print("OTS_EXPORT_OK", out, out.stat().st_size, "bytes")
    for u in used:
        print("  ", u)


main()
