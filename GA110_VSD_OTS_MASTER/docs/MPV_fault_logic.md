# Minimum pressure valve (MPV): model logic and drills P6 to P10

All numbers below come from the simulator (headless runs), with the compressor at 7 bar setpoint. They show how the model behaves; they are not measurements of a real GA 110 VSD+.

## 0. Power budget used by the model
Shaft power at full speed 110 kW (nominal motor power). Motor and converter efficiency 0.95 gives 115.8 kW at the motor input. Dryer 7.0 kW, cooling fan 10.0 kW at the rated point (it varies with the cube of the fan speed, capped at 1.6 times) and other loads 3.4 kW add 20.4 kW: total 136.2 kW (instruction book 10.6). The split of the 20.4 kW is an assumption.

## 1. Healthy valve (the reference)
| Item | Logic in the model |
|---|---|
| Valve setting | 4.5 bar vessel pressure, set by the pressure regulator M (trainer). |
| Valve position | Target = (vessel pressure - 4.5) / 0.3 bar, limited to 0..100 %. The position follows the target with a first-order lag of 0.3 s x the "lag factor". The panel shows this position as "Min. press. valve % open". |
| Flow vessel to network | Q = 0.867 x position x (vessel pressure - net pressure), in m3/s of free air. At full flow (0.39 m3/s) and 100 % open this gives 0.45 bar between vessel and network (valve, after cooler, water separator, dryer). |
| Check valve | Built in. No air flows from the network back into the vessel. |
| Vessel | 0.3 m3. Pressure changes with element flow in, valve flow out, venting (blow-off) and any back-flow. |
| Network | 3 m3. Pressure changes with valve flow in, plant demand and any network leak out. |
| Oil circuit | Oil flows to the suction side because of the vessel pressure: flow is proportional to the square root of vessel pressure. Oil injection pressure at the element = vessel pressure - 2.5 bar x (flow)^2: about 4.7 bar at full load, about 2.9 bar when the vessel is held at 4.5 bar. |
| Protections | Oil injection pressure below 2 bar: warning. Below 1.2 bar (provisional): shutdown, after 10 s of running. Vessel pressure limiter at 8.3 bar (section 4). Vessel pressure above 12 bar: safety valve opens, shutdown. |

## 2. P6 Large network leak (healthy valve, for contrast)
A leak of 3.5 x maximum FAD pulls the network down to about 1.2 bar. The valve closes as the vessel falls to 4.5 bar and then throttles: the vessel is held at about 4.54 bar, the valve sits at about 14 % open, the oil injection pressure stays at about 2.9 bar, the temperatures stay normal. The compressor keeps running at maximum speed with the warning "Net pressure low at maximum speed".

## 3. P7 Minimum pressure valve stuck open (plus the same leak)
Faults injected: stuck open = 1, network leak = 3.5 x maximum FAD.
1. Position is forced to 100 % whatever the pressure. The panel shows 100 % even when the vessel is below the 4.5 bar setting: that is the symptom.
2. The valve no longer holds the vessel, so vessel pressure = net pressure + the pressure drop at full flow (about 0.5 bar).
3. The check valve is defeated: back-flow from the network into the vessel is allowed (6 x the leak conductance).
4. Sequence after injection: net 5.4 bar at 5 s, 3.0 bar at 20 s, 1.85 bar at 40 s, 1.5 bar at 60 s. Vessel 6.0, 3.5, 2.35, 2.0 bar. Oil injection pressure 3.7, 2.2, 1.5, 1.3 bar. Oil flow falls to about 55 %.
5. Warnings: "Net pressure low at maximum speed" at 3 s, "Low oil injection pressure" at 24 s, shutdown "Low oil injection pressure" at 76 s (injection pressure below 1.2 bar).
Temperatures do not rise much in the model because the pressure ratio, and so the heat, is low.

## 4. P8 Minimum pressure valve stuck closed (restricted), with the vessel pressure limiter
Fault injected: restriction 0.92, developing over 20 s. A restricted valve can open only 8 % of its stroke.
1. The valve position is limited to 1 - 0.92 = 8 %, and the panel shows about 8 % open.
2. Flow through the valve = 0.867 x 0.08 x (vessel - net). Passing 0.3 m3/s would need the vessel about 4.3 bar above the network.
3. **Vessel pressure limiter (new).** The limit is 8.3 bar (the maximum working pressure of the compressor, trainer). The controller predicts the vessel pressure one second ahead.
   - Speed reduction: between 8.0 and 8.3 bar the speed ceiling is lowered linearly, down to the minimum speed at 8.3 bar.
   - Stop: if the predicted vessel pressure reaches 8.3 bar, the compressor stops (event "Stop: vessel pressure ... would pass the limit").
   - Restart: only when the vessel is below 7.6 bar AND the network needs air (network pressure back at the setpoint) AND the 18 s minimum stop time has passed. There is no fixed restart timer.
4. High demand (90 %): within about 20 s the speed is cut to about 1350 rpm, then it creeps back up to about 2400 rpm as the network falls. The vessel is held at about 8.15 to 8.26 bar (peak 8.27 bar), the network sags from 7 bar to about 4.7 bar after 100 s. Warnings: "Vessel pressure near its limit", "Net pressure low at maximum speed". No safety valve trip.
5. Low demand (12 %): the speed is already at the minimum, so the vessel keeps rising: the compressor stops about 23 s after the fault, the vessel falls through the restricted valve into the network, and the compressor restarts when the vessel is below 7.6 bar and the network has fallen to the setpoint (restarts at about 49 s, 75 s, 98 s). The vessel peaked at 8.30 bar in the test, never above the limit.
6. The power budget is now: shaft power at most 110 kW, total electrical input at most about 136 kW including dryer, fan and other loads.

## 5. P9 Minimum pressure valve sluggish
Fault injected: lag factor 40 (response time 12 s instead of 0.3 s), 70 % demand. The drill stops the compressor manually (the vessel is vented with a time constant of 8 s) and restarts it 40 s later.
1. During the stop the sluggish valve closes slowly (open 100 % to 0 % over about 30 s). The network falls only because of plant demand.
2. At the restart the vessel pressure rises from about 0 bar. The valve starts to open when the vessel passes 4.5 bar, but follows with the 12 s lag.
3. Compared with a healthy valve: the vessel runs up to about 2.3 bar above net pressure (about 1.0 bar healthy) and stays more than 1 bar above for about 7 s; the valve is only about 31 % open after 10 s (about 74 % healthy).
4. The effect on network pressure is small. A sluggish valve is mostly visible in the valve position and the vessel-to-network difference. Pressure hunting under a sluggish valve is not reproduced by this model: the vessel is small and the loop stays stable.

## 6. P10 Check valve (built into the MPV) leaking
Fault injected: leak 1 (conductance 0.15 m3/s per bar), compressor stopped manually, no plant demand. After the stop the blow-off valve vents the vessel, and the network air flows back through the leaking check valve into the vessel and out of the vent: the network pressure keeps falling after the compressor has stopped.

## 7. What the Elektronikon panel shows
- "Min. press. valve % open" is the valve position described above.
- "Vessel pressure", "Oil p. after cooler", "Oil p. after filter" and "Oil p. injection" are simulator values; the oil injection pressure is also in the measured-values list.
