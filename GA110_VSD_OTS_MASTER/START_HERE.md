# GA 110 VSD+ Operator Training Simulator: master folder

This folder is complete. Use it instead of every earlier copy (C:\ots, C:\ots-v2 ... C:\ots-v11). You never need to copy files between folders again.

## 1. Start it (first time)
1. Unzip `GA110_VSD_OTS_MASTER.zip` to a short path, for example `C:\GA110_OTS`. Avoid the Downloads folder.
2. Install Node.js (LTS) from https://nodejs.org if `node -v` does not print a version.
3. Double-click `RUN_SIMULATOR.bat`. The first run installs packages (about a minute, needs internet), then opens http://localhost:5173/ in your browser.
4. Leave the black window open while you use the simulator. Do not click inside it (clicking pauses it). Close it to stop the simulator.

## 2. Use it
Screen layout: Elektronikon panel and fault drills on the left, the process and control diagram (the core of the simulator) at the top centre, performance curves and the 3D view on the right.

1. Click **Start** in the Elektronikon panel. Pressure settles near 7.0 bar.
2. Click a drill (P1 to P13) in **Fault drills**, tick **Show hints** to see symptoms and recovery actions.
3. Click any component in the **Process & control diagram** or in the 3D view to see its details. The parts list under the diagram uses the Atlas Copco letters A to Y.
4. Open **Measured data (Elektronikon menu list)** under the Elektronikon panel to see every measured value, counter, input, parameter and the last three shutdowns, with a note on whether each value is simulated, estimated, static or not modelled.
5. Click **Report** (top bar), fill in trainee, trainer, plant and comments, then **Print / Save as PDF**. Switch off "Headers and footers" in the print dialog. The report page also has CSV downloads of the trend and the event log.
6. If the page is slow: add `?lowgfx` to the address; to hide the 3D view: `?no3d`.

## 3. Folder map
| Path | Content |
|---|---|
| `RUN_SIMULATOR.bat`, `RUN_TESTS.bat`, `REBUILD_3D_MODEL.bat` | double-click helpers |
| `src/` | the application (simulation core in `src/simulation`, drills in `src/scenarios.ts`, screens in `src/components`) |
| `public/models/` | `compressor_cutaway.glb` (3D model, ready-made) and `rotor_profiles.json` |
| `cad/exports/` | rotor curves for SolidWorks (`.sldcrv`, `.csv`), `rotor_params.json` (helix values to type by hand), fallback STL files |
| `scripts/` | profile generator, Python 3D-model builder, Blender 5.2 script |
| `docs/` | `reference_notes.md`, `MPV_fault_logic.md` (detailed logic of drills P6 to P10) and `source_documents/` (every manual, leaflet, drawing and your replies, with an index) |
| `PLAN_OTS.md` | project plan, SolidWorks and Blender procedures, verification commands, risk register |

## 4. What the simulator models
- Compressor GA 110 VSD+, 50 Hz, 8.5 bar, Full-Feature, air-cooled: 390 l/s at 3872 rpm and 7 bar; 101 l/s at the minimum speed. Motor shaft power 110 kW at full speed; total electrical input 136.2 kW = motor and converter + dryer 7.0 + fan 10.0 + other 3.4 kW (the split of the 20.4 kW is an assumption).
- Vessel pressure limiter at 8.3 bar: speed is reduced near the limit, the compressor stops if the vessel would pass it, and restarts when the vessel is below 7.6 bar and the network needs air. The setpoint can be set up to 7.5 bar.
- Regulation without unloaded idling: stop at setpoint + 0.3 bar (direct stop +1 bar) and automatic restart.
- Separator vessel pressure and the minimum pressure valve (opens at 4.5 bar, set by the pressure regulator), built-in check valve, blow-off and load/unload solenoids.
- Oil circuit (trainer's logic): all oil injection points (element, motor, bearings) lead to the suction side, so the oil flows because of the pressure difference between the vessel (about 7 bar at full load) and the injection point (about 4.5 bar at full load). The minimum pressure valve keeps the vessel at 4.5 bar or more, so the injection pressure stays at 2 bar or more for proper lubrication at start-up. The oil injection pressure sensor (after the injection orifice to the element) is marked on the diagram and is in the measured-values list; the pressures after the cooler and after the filter are simulator values shown in the Elektronikon panel list; extra oil flow from thermostatic valve K when hot.
- One cooler pack (aftercooler and oil cooler) cooled by one variable-speed fan; condensation warning from the vessel air dew point.
- Drills: P1 air intake valve sluggish, P2 demand drop, P3 supply disturbance, P4 hot + fouled cooler pack, P5 separator delta-P, P6 network leak, P7 minimum pressure valve stuck open, P8 stuck closed, P9 sluggish, P10 check valve leak, P11 air intake valve stuck open, P12 stuck closed, P13 humid + overcooled oil.

## 5. Values that are NOT yet confirmed on your machine (marked PROVISIONAL in the app and the report)
| Value | Used now | Where to confirm |
|---|---|---|
| Minimum motor speed | about 1000 rpm (estimate from FAD range) | Elektronikon |
| Minimum stop time and restart delay | 15 s and 3 s | Elektronikon settings |
| Element outlet warning and shutdown | 114 and 120 C | Elektronikon settings |
| Compressor outlet warning and shutdown | 66 and 80 C | Elektronikon settings |
| Oil injection pressure: warning 2.0 bar (trainer), shutdown 1.2 bar | 2.0 confirmed, 1.2 provisional | Elektronikon or Atlas Copco documentation |
| Minimum stop time and permissive start time | 15 s and 3 s | the control programs example page shows 5 s and 0 s: read yours on the machine |
| Valve K opening range | 95 to 110 C element outlet | Atlas Copco documentation |
| Dryer, fan and other loads (7.0, 10.0, 3.4 kW), motor and converter efficiency 0.95 | assumptions | Atlas Copco data or site measurement |
| Vessel pressure limit 8.3 bar and restart level 7.6 bar | trainer instruction (limit); restart level assumed | Atlas Copco documentation |
| Which solenoid is energised when: load/unload energised while loaded, blow-off energised while venting | assumption | Atlas Copco circuit diagram |
| Vessel volume, receiver volume, controller gains | assumptions | calibrate with site data |
Change them in `src/simulation/constants.ts`, then reload the page.

## 6. Rebuilding the 3D model
Double-click `REBUILD_3D_MODEL.bat`. It needs Python with `numpy` and `trimesh` (`python -m pip install numpy trimesh`). If Blender 5.2 is installed at the default path it also runs the higher-quality Blender pipeline, which uses your own SolidWorks STL files (`rotor_male_4.stl`, `rotor_female_6.stl`, `housing_outer.stl`, `bearing_end_frames.stl`, `cooling_fan.stl` in `cad/exports/`) when you add them.

## 7. If something goes wrong
- PowerShell says scripts are disabled: use the .bat files, or run commands with `npm.cmd` instead of `npm`.
- `npm install` fails with a network error: run `RUN_SIMULATOR.bat` again, or try another network.
- Page frozen: click the black window once and press Esc (QuickEdit pause). Do not click inside it afterwards.
- 3D title says "procedural fallback": the model file was missing or rejected; run `REBUILD_3D_MODEL.bat`.
