# PLAN_OTS: GA 110 VSD+ Operator Training Simulator (4:6 screw rotors)

## 1. Workstreams and milestones
| # | Workstream | Deliverable | Done when | Status |
|---|---|---|---|---|
| M0 | Workspace + profiles | scripts/generate_screw_profiles_4_6.py, cad/exports/*.sldcrv/.csv | both .sldcrv exist, min gap >= 0 | DONE (verified) |
| M1 | Reference analysis | docs/reference_notes.md, docs/reference_frames/ | scope + scenario ranking agreed; (V) constants checked vs manual | Notes done; constants TO VERIFY |
| M2 | CAD / rotor geometry | SolidWorks rotors + housing STEP AP214, STL | rotors mesh at 140 mm centre distance, no interference | Generator done and verified (gap 0.021 mm); SolidWorks build is a manual step (section 3) |
| M3 | Asset prep | public/models/compressor_cutaway.glb | six contract names, loads in three.js | DONE: Python build ships in the master folder (scripts/make_glb_python.py); Blender 5.2.2 pipeline verified by the trainer |
| M4 | Physics / PID core | src/simulation/*, src/scenarios.ts | `npm run sim:test` all PASS; calibrated to leaflet FAD and manual kW | DONE: vessel pressure + minimum pressure valve, oil circuit and pressure, shared-fan cooler pack, 13 drills |
| M5 | 2D HMI | ElektronikonPanel, PidDiagramSvg, PerformanceCurves, ReportView | all values live, no console errors | DONE and checked by the trainer (diagram redrawn from the Atlas Copco drawing and legend) |
| M6 | 3D cutaway viewport | Viewport3D.tsx | rotors locked 4:6, 3 view modes, click labels | DONE (GLB or procedural fallback) |
| M7 | Fault drills | FaultInjectorPanel + scenarios | each drill shows its listed symptoms | DONE: 13 drills (P1 to P13), verified by headless tests; instructor review of wording still open |
| M8 | QA + export | verification commands (section 6), build | clean `npm run build`, 60 fps target | Build verified |

## 2. Decision matrix: SolidWorks vs Blender vs procedural Three.js
| Need | SolidWorks | Blender 5.2.2 LTS | Procedural Three.js |
|---|---|---|---|
| Parametric rotor lobes (4:6), exact helix, shaft/bearing fits | **Yes** | No | No |
| Housing/gearbox/bearing assemblies, STEP AP214 | **Yes** (existing bridge task) | No | No |
| STL export with locked coordinates | **Yes** | - | - |
| Mesh cleanup, merge doubles, normals, origins | No | **Yes** | - |
| LOD / decimation (web budget) | No | **Yes** | - |
| Cutaway shell (boolean), naming contract, PBR, .glb | No | **Yes** | - |
| No CAD available / quick demo / CI | - | - | **Yes** (twisted-extrusion rotors from rotor_profiles.json) |
| Animation (rotor rpm, fan) | No | No | **Yes** (runtime, tied to simulated rpm) |
Rule: geometry that must be dimensionally right goes through SolidWorks; anything about look, weight or naming goes through Blender; the viewport always works without either.

## 3. SolidWorks bridge checklist (safe spec)
Guardrails for the COM/macro task:
1. **Document guard first**: `ActiveDoc.GetType() == swDocPART (1)`; if it is a Drawing (e.g. `Draw1`, type 3) or Assembly, abort with an ASCII message. Never call part-only APIs otherwise.
2. Keep shaft/housing/gearbox assemblies in their own bridge task; the rotor task only creates rotor parts.
3. Do **not** use `HelixSpiralFeatureData` late binding and do **not** set `HelixPitch` / `RevolutionCount` through properties (Error 438). Create the helix/sweep **in the UI**, typing the values from `cad/exports/rotor_params.json`.
4. All `MsgBox` / log text ASCII English only (no mojibake).
5. Wrap each API call: check return value / `Nothing`, log, never `On Error Resume Next` blindly.

Rotor build recipe (per rotor), UI or minimal macro:
1. New Part, mm. Front Plane sketch -> Insert > Curve > **Curve Through XYZ Points** -> Browse -> `cad/exports/rotor_male_4.sldcrv` (or `rotor_female_6.sldcrv`) -> tick **Closed curve** -> OK.
2. Exit curve; sketch is the profile. Use **Convert Entities** onto a new sketch on Front Plane.
3. Insert > Curve > **Helix/Spiral** on that circle sketch: Height-and-Pitch = length 250 mm, pitch = `lead_mm_per_rev` (male 300 right-hand, female 450 left-hand), start angle 0. Type values by hand.
4. **Swept Boss/Base**: Profile = converted curve sketch, Path = helix, Options: Orientation = **Follow path** won't give a lobe twist; use **Specify twist value** with twist along path = `wrap_deg` (male 300, female 200 opposite hand), or loft with rotated sections if your version lacks it.
5. Female part: save as its own part; in the assembly place at X = 140 mm, with a Gear/Mechanical mate 4:6 (male:female).
6. Check: Evaluate > **Interference Detection** over one mesh cycle (rotate the male), expected none (gap >= 0.02 mm).
7. Export: STEP AP214 (File > Save As > STEP, "Export as: Solid") and STL (binary, mm, coordinate system = part origin) into `cad/exports/`.
8. For Blender: housing/bearing/fan STLs must be named `housing_outer.stl`, `bearing_end_frames.stl`, `cooling_fan.stl`. Blender cannot read STEP: export STL from SolidWorks (or convert with FreeCAD/CadQuery).
Fallback without SolidWorks: `python scripts/generate_screw_profiles_4_6.py --stl` writes `rotor_*_fallback.stl`.

## 4. Blender 5.2.2 LTS pipeline
`blender -b --python scripts/prep_screw_element.py -- --exports cad/exports --out public/models/compressor_cutaway.glb`
- Imports STL/OBJ/PLY (STEP unsupported), scales mm to m, applies transforms, merges doubles, fixes normals, centres rotor axes, offsets the female rotor 140 mm.
- Enforces names: Rotor_Male, Rotor_Female, Housing_Outer, Housing_Cutaway, Bearing_End_Frames, Cooling_Fan (aborts if any is missing).
- Missing housing/bearing/fan sources become placeholder primitives; missing rotors abort with a clear message.
- Decimates per part, builds Housing_Cutaway by Boolean (front half removed), assigns PBR materials, exports GLB (Y-up, extras on).
- Naming/axis contract for the viewer: rotor axis = node-local **Y**; female node offset X = 0.14 m.
- Not run in this session: Blender is not installed in the sandbox. Run the verify command and report errors; API names used: `wm.stl_import`, `wm.obj_import`, `export_scene.gltf`.

## 5. Simulation, HMI and viewport (as built)
- src/simulation: `compressor.ts` (FAD, kW, SER, receiver dP/dt), `pidController.ts` (anti-windup PID + load/unload/auto-stop), `thermal.ts` (thermostat, cooler approach, outlet temp, separator dP), `engine.ts` (fixed 50 ms step, alarms, trips, fault ramps), `selfTest.ts`.
- src/scenarios.ts: 5 ordered drills with objectives, symptoms, recovery, intensity scaling.
- src/components: ElektronikonPanel, PidDiagramSvg (click-to-select, shared with 3D), PerformanceCurves, FaultInjectorPanel, Viewport3D.
- Viewport3D: GLB if all six names exist, else procedural; rotors locked: female = -male x 4/6; visual speed 1/30 of real to avoid aliasing; Exterior / Cutaway / Hide shell; click label with live data.

## 6. Verification commands
```bash
# 0. Easiest: double-click RUN_SIMULATOR.bat. The commands below are the manual equivalents.
# 1. Profiles (idempotent; --force to regenerate; prints min gap, must be >= 0)
python scripts/generate_screw_profiles_4_6.py --force --stl
test -s cad/exports/rotor_male_4.sldcrv && test -s cad/exports/rotor_female_6.sldcrv && echo PROFILES_OK

# 2a. 3D model with Python only (ships pre-built): python scripts/make_glb_python.py   (expect GLB_OK)
# 2b. Blender export, higher quality (expect OTS_EXPORT_OK and a .glb under 5 MB)
blender -b --python scripts/prep_screw_element.py -- --exports cad/exports --out public/models/compressor_cutaway.glb

# 3. Simulation + TypeScript build
npm install
npm run sim:test      # all PASS
npm run build         # tsc --noEmit + vite build

# 4. Zero-console-error startup (open DevTools Console, expect no red entries)
npm run dev           # http://localhost:5173
# Optional headless check with Playwright:
#   npx playwright install chromium && node -e "const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage();const e=[];p.on('console',m=>m.type()==='error'&&e.push(m.text()));p.on('pageerror',x=>e.push(String(x)));await p.goto('http://localhost:5173');await p.waitForTimeout(4000);console.log(e.length?e:'NO_CONSOLE_ERRORS');await b.close()})()"
```
Optional frames: `ffmpeg -i ref.mp4 -vf fps=1/5 docs/reference_frames/f_%03d.png`.

## 7. Risk register
| Risk | L | I | Mitigation / owner action |
|---|---|---|---|
| COM/API version mismatch (SW 2027 vs earlier typelib) | M | H | Late-bound calls only for proven APIs; log `RevisionNumber`; do helix by UI |
| Error 438 on helix property setters | H | M | Never set HelixPitch/RevolutionCount; type values in the PropertyManager |
| Drawing (Draw1) treated as Part | M | H | Mandatory `GetType()==1` guard at macro start; abort with ASCII message |
| Missing .sldcrv files | L | M | Generator creates both + .csv if absent; verify step 1 |
| Rotor mesh interference / wrong clearance | M | H | Generator reports min gap; SolidWorks Interference Detection over a full cycle |
| Synthetic profile is not the real Atlas Copco profile | H | M | Label as educational; swap `male_radius()` or the CSV when real data exists |
| Placeholder constants wrong (kW, FAD, thresholds) | H | H | Verify every (V) constant vs the manual before use; keep in constants.ts only |
| Blender 5.x Python API changes | M | M | Script uses `wm.*_import` and glTF exporter; run once, fix names if reported |
| Browser frame budget (rotors ~25k tris each at slices=64) | M | M | Decimate to < 150k tris total; viewport 1/30 speed; pixel ratio cap 2 |
| 404 console noise if GLB absent on non-SPA hosts | L | L | Viewport probes with HEAD; ship the GLB or accept one network line |
| Training fidelity (gains, thermal constants are tuned, not measured) | M | M | Calibrate against site logs; document as qualitative trainer |

## 8. Master folder (single source of truth)
This folder is complete: nothing has to be copied in from anywhere else.
- `RUN_SIMULATOR.bat`: installs packages on first run, starts the app and opens the browser.
- `RUN_TESTS.bat`: runs the 3D-free simulation checks.
- `REBUILD_3D_MODEL.bat`: regenerates rotor profiles and the 3D model (Python), then Blender if it is installed.
- `public/models/compressor_cutaway.glb` ships ready-made. `cad/exports/` holds the .sldcrv, .csv and fallback STL files.
- `docs/source_documents/` holds every manual, leaflet and drawing the model is based on, with an index.
Still open: confirm the PROVISIONAL values (minimum speed, stop timers, temperature and oil pressure alarm levels, valve K opening temperatures); trainee assessment scoring; the measured-values list is now implemented from section 3.6 of the older manual (docs/source_documents/10): confirm names and values against the VSD+ Elektronikon.
