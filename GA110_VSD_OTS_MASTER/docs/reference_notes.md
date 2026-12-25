# Reference notes: adapted from PCA-OTS-2030 (FCC wet-gas compressor trainer) to Atlas Copco GA 110 VSD+

## Scope and adaptation boundary
- Primary model: oil-injected rotary screw, 4 male lobes : 6 female lobes, VSD motor, Elektronikon controller.
  The female rotor runs at 4/6 of male speed, opposite direction.
- Kept from PCA-OTS-2030: the workflow (start-up -> steady state -> inject fault -> diagnose -> recover),
  cause-and-effect clarity (every alarm traceable to a loop in the process diagram), live P&ID with values,
  performance curves with an operating-point marker, and a fault injector with objectives and hints.
- NOT carried over: multi-stage centrifugal/turbine physics (surge map, anti-surge line, steam turbine governor).
  Only add a centrifugal/turbine mode if explicitly requested.

| PCA-OTS-2030 concept | GA 110 VSD+ equivalent in this OTS |
|---|---|
| Anti-surge / recycle valve | Inlet valve (and stop/restart logic) |
| Suction throttle / suction pressure loop | Net pressure PID acting on VSD speed |
| Turbine speed governor | VSD speed command, ramp limit, speed ceiling |
| Steam / power transient | Mains supply disturbance -> converter derate / undervoltage trip |
| Interstage cooler / lube oil system | Oil loop: thermostatic bypass, oil cooler, separator |
| Surge margin | Pressure margin to unload band; element outlet temperature margin |

## Control loops modelled
1. Pressure PID (Elektronikon): net pressure -> motor speed (about 1000..3872 rpm; minimum is an ESTIMATE from FAD 101 vs 390 l/s).
2. Regulation (GA VSD+ has no unloaded idling): indirect stop at SP + 0.3 bar once at minimum speed, direct stop at SP + 1 bar, automatic restart when pressure is back at SP after the minimum stop time (provisional 15 s + 3 s).
3. Inlet valve: first-order lag (fault: lag multiplier). The blow-off valve vents the separator only after a manual stop or trip.
4. Cooler pack: the aftercooler and the oil cooler are in ONE housing, cooled by ONE variable-speed fan (diagram layout follows the Atlas Copco flow drawing). Fan speed follows the hotter of oil temperature and compressor outlet air temperature; fouling and ambient affect both coolers together. Compressor outlet warning 66 C / shutdown 80 C are PROVISIONAL (older GA VSD manual).
5. Oil loop: thermostatic valve opens 70..85 C, cooler fan 30..100%, approach temperature, element outlet temperature.
5. Separator delta-P: grows with flow squared and element clogging.

## Scenario ranking (training priority)
1. Slow inlet valve at restart (loop-interaction mastery)
2. Sudden demand reduction
3. Drive / supply disturbance
4. High ambient + fouled oil cooler
5. Rising separator delta-P

## Power budget (trainer)
- Nominal motor power 110 kW: shaft power at full speed is calibrated to 110 kW. Total input 136.2 kW = 110 / 0.95 + dryer 7.0 + fan 10.0 + other 3.4 (assumed split).
- Vessel pressure limit 8.3 bar: speed reduced near the limit, stop if it would be passed, restart when the vessel < 7.6 bar and the network needs air.

## Oil circuit logic (trainer)
- Element, motor and bearing oil injection points all lead to the suction side. Oil flows because of the difference between the vessel pressure (about 7 bar at full load) and the injection point (about 4.5 bar at full load).
- The minimum pressure valve (opening 4.5 bar, set by the pressure regulator M) keeps the vessel at 4.5 bar or more, which keeps the injection pressure at 2 bar or more for proper lubrication at start-up.
- Model: oil flow is proportional to the square root of vessel pressure; injection pressure = vessel pressure minus 2.5 bar x (flow)^2.

## Oil filters and sensor (trainer)
- The large J filter feeds the large oil flow to the element and the motor; the small J filter is a fine filter that feeds the bearings with extra clean oil, so the line after it is thinner.
- The oil injection pressure sensor is after the injection orifice to the element (the left feed line).

## Flow diagram letters (GA 90+-160 VSD+ drawing, variant AC FF)
- A air inlet, B intake filter, C air intake valve, D motor, E compression element, F blow-off silencer, G solenoid valve (x2), H air/oil separator vessel, I thermostatic bypass valve, J oil filter (x2), K thermostatic valve, L safety valve, M pressure regulator, N minimum pressure valve, O oil cooler, P after cooler, Q water separator, R refrigerant compressor, S condenser, T liquid refrigerant dryer/filter, U thermostatic expansion valve, V dryer heat exchanger, W hot gas bypass valve, X accumulator, Y air out.
- Older instruction book 2920 1728 05 (GA VSD): check valve CV after the element, minimum pressure valve Vp with built-in check valve, oil path vessel -> oil cooler Co -> filters OF -> oil stop valve Vs -> oil injection valve -> element and lubrication points; fan speed regulates oil temperature.

## Flow diagram naming (GA 90+-160 VSD+ leaflet)
- Air: filter -> air intake (load-unload) valve -> element -> non-return valve -> oil separator -> minimum pressure valve -> aftercooler -> moisture separator with electronic drain -> outlet.
- Oil: receiver -> thermostatic bypass valve -> oil cooler -> high-efficiency oil filter -> oil stop valve -> element.
- The Y load / Y vent solenoids and the extra thermostatic valve are not explained in the leaflet: names are provisional.

## Calibration (GA 110 VSD+, 50 Hz, 8.5 bar, Full-Feature, air-cooled)
- FAD 390 l/s at 3872 rpm and 7 bar(g); 101 l/s at minimum speed (leaflet). 136.2 kW input at max speed (manual 10.6): SER 5.82 kW per m3/min. Speed ceiling falls above 7 bar so FAD is 356 l/s at 8.3 bar.
- Element outlet warning 114 C / shutdown 120 C and separator dP 0.8 / 1.0 bar come from the older GA VSD manual factory settings: PROVISIONAL, verify on the machine.

## Source data status
- Remaining estimates in src/simulation/constants.ts: minimum speed, stop timers, temperature alarm levels, receiver volume, efficiencies. Confirm on the machine.
- The project manual in the claude.ai Project is a page-image zip (no text layer); transcribe the data pages or OCR them.
- Rotor profile is a synthetic symmetric-lobe conjugate pair, not Atlas Copco's proprietary profile.
- docs/reference_frames/: optional screenshots only. Raw .mp4 is never read directly; extract frames with
  `ffmpeg -i ref.mp4 -vf fps=1/5 docs/reference_frames/f_%03d.png`.
