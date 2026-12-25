// Fault drills, ordered by training priority. Faults are injected as absolute values scaled by intensity (0..1).
// GA VSD+ regulation: the compressor does not idle unloaded. It stops at SP + 0.3 bar once at minimum speed
// (direct stop at SP + 1 bar) and restarts when pressure is back at the setpoint.
export interface Faults {
  valveLag: number      // multiplier on inlet valve time constant (1 = healthy)
  supplyDip: number     // fraction of voltage lost (0 = healthy)
  ambientC: number
  coolerFouling: number // 0..1
  sepClog: number       // 0..1
  mpvStuckOpen: number  // 1 = minimum pressure valve stuck open (also defeats its check valve)
  mpvRestrict: number   // 0..1 = how far the valve is stuck towards closed
  mpvLag: number        // multiplier on minimum pressure valve response time
  checkLeak: number     // 0..1 = leakage of the built-in check valve
  intakeStuckOpen: number   // 1 = air intake valve stuck open
  intakeStuckClosed: number // 1 = air intake valve stuck closed
  netLeak: number       // extra network leak, in multiples of max FAD
  tbvStuck: number      // 0..1 = thermostatic bypass valve stuck towards 'all oil through the cooler'
  humidity: number      // ambient relative humidity 0..1
}
export const HEALTHY: Faults = { valveLag: 1, supplyDip: 0, ambientC: 25, coolerFouling: 0, sepClog: 0, mpvStuckOpen: 0, mpvRestrict: 0, mpvLag: 1, checkLeak: 0, intakeStuckOpen: 0, intakeStuckClosed: 0, netLeak: 0, tbvStuck: 0, humidity: 0.6 }

export interface Scenario {
  id: string
  priority: number
  title: string
  loop: string
  brief: string
  objectives: string[]
  symptoms: string[]
  recovery: string[]
  faults: Partial<Faults>
  /** seconds over which faults develop (default: instant) */
  rampS?: number
  /** optional demand step (fraction of max FAD) applied at injection */
  demandFrac?: number
  /** put the compressor into regulation stop at injection, so it must restart under the fault */
  forceAutoStop?: boolean
  /** stop the compressor manually at injection (vessel is vented) */
  forceStop?: boolean
  /** start the compressor again this many seconds after injection (used with forceStop) */
  restartAfterS?: number
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'slow-valve', priority: 1, title: 'Air intake valve sluggish at restart', loop: 'Pressure PID <-> air intake valve <-> stop/restart logic',
    brief: 'The air intake valve opens 14x slower. The compressor is forced into an automatic stop at high demand; on restart the PID asks for speed but little air flows until the valve opens, so pressure sags well below setpoint.',
    objectives: ['Tell an actuator problem from a PID tuning problem', 'Recognise pressure sag with speed demand pegged at its ceiling', 'Explain what each restart costs the network when the inlet valve is slow'],
    symptoms: ['Net pressure sags more than 1 bar below setpoint after the restart', 'Speed command runs to its ceiling while delivered flow is low', 'Warning: net pressure low at maximum speed; pressure recovers once the valve is open'],
    recovery: ['Reduce demand while troubleshooting', 'Raise a work order for the air intake valve / load-unload solenoid', 'Do not retune the PID before the valve is checked'],
    faults: { valveLag: 14 }, demandFrac: 0.6, forceAutoStop: true,
  },
  {
    id: 'demand-drop', priority: 2, title: 'Sudden demand reduction', loop: 'Pressure PID, speed floor, stop/restart logic',
    brief: 'Plant air demand falls from about 60% to 12% of max FAD, below the minimum-speed flow of the compressor.',
    objectives: ['Watch speed fall to the minimum while pressure keeps rising', 'Explain the indirect stop at setpoint + 0.3 bar and the automatic restart', 'Explain why the VSD saves energy compared with load/unload at part load'],
    symptoms: ['Speed ramps down to its minimum', 'Pressure rises to setpoint + 0.3 bar and the compressor stops', 'Power falls to zero while stopped; restart when pressure returns to setpoint'],
    recovery: ['No fault: confirm the stop/restart cycle', 'Check minimum stop time so the machine does not short-cycle'],
    faults: {}, demandFrac: 0.12,
  },
  {
    id: 'supply-dip', priority: 3, title: 'Drive / supply disturbance', loop: 'VSD power supply -> speed ceiling',
    brief: 'Mains voltage sags 12%; the converter derates speed, and trips on undervoltage if it deepens beyond 20%.',
    objectives: ['Link the speed ceiling to supply voltage', 'See pressure sag when demand exceeds the derated FAD', 'Know the warning versus trip difference'],
    symptoms: ['Max rpm falls below the speed the demand requires', 'Net pressure droops below setpoint', 'At more than 20% dip the VSD trips (undervoltage)'],
    recovery: ['Reduce demand / shed loads', 'Report supply quality; reset the trip once the supply is stable'],
    faults: { supplyDip: 0.12 }, demandFrac: 0.8,
  },
  {
    id: 'hot-fouled', priority: 4, title: 'High ambient + fouled cooler pack', loop: 'Oil loop / thermal',
    brief: 'Ambient rises to the 46 C limit while the cooler pack fins are 90% blocked. The aftercooler and oil cooler share one housing and one variable-speed fan, so both lose cooling together.',
    objectives: ['Explain why oil temperature and compressor outlet air temperature rise together (one pack, one fan)', 'Predict the compressor outlet warning (66 C) and element outlet warning (114 C)', 'Choose load shedding versus cleaning the cooler pack'],
    symptoms: ['Fan runs at 100% but both temperatures keep rising', 'Compressor outlet (air) temperature and oil temperature climb together', 'Warning, then shutdown on whichever limit is reached first'],
    recovery: ['Reduce demand to cut heat', 'Clean the cooler pack (both coolers) and improve room ventilation'],
    faults: { ambientC: 46, coolerFouling: 0.9 }, rampS: 90, demandFrac: 0.95,
  },
  {
    id: 'sep-dp', priority: 5, title: 'Rising separator delta-P', loop: 'Oil separator / service',
    brief: 'The separator element clogs progressively; delta-P climbs and power rises.',
    objectives: ['Trend separator delta-P versus flow', 'Know the warning (0.8 bar) and shutdown (1.0 bar) levels', 'Plan the element replacement'],
    symptoms: ['Delta-P above normal at the same flow', 'Specific energy creeps up', 'Service warning at 0.8 bar'],
    recovery: ['Schedule the element change', 'Reduce demand to limit delta-P until the service window'],
    faults: { sepClog: 0.7 }, rampS: 240, demandFrac: 0.8,
  },
  {
    id: 'net-leak', priority: 6, title: 'Large network leak (minimum pressure valve protects the element)', loop: 'Minimum pressure valve <-> vessel pressure <-> oil flow',
    brief: 'A burst pipe takes the network down. The minimum pressure valve (set at 4.5 bar by the regulator) keeps the separator vessel pressurised, so the element still gets oil whatever the network pressure.',
    objectives: ['Explain why the vessel pressure stays at the minimum pressure valve setting while the network collapses', 'Read vessel pressure, oil pressure after the filter and oil flow', 'Explain why the compressor keeps running at maximum speed'],
    symptoms: ['Net pressure falls far below the setpoint, speed at its ceiling', 'Vessel pressure holds at about 4.5 bar', 'Oil pressure after the filter stays healthy, so temperatures stay normal'],
    recovery: ['Find and isolate the leak', 'Stop the compressor if the leak cannot be isolated'],
    faults: { netLeak: 3.5 }, demandFrac: 0.3,
  },
  {
    id: 'mpv-open', priority: 7, title: 'Minimum pressure valve stuck open (with a large network leak)', loop: 'Minimum pressure valve <-> oil flow <-> temperature',
    brief: 'The valve cannot hold the minimum vessel pressure and its built-in check valve is defeated. With the network collapsing, the vessel pressure collapses with it and oil is no longer pushed through the circuit.',
    objectives: ['Link low vessel pressure to low oil pressure after the filter and low oil flow', 'Explain what low oil flow means for sealing, cooling and lubrication of the element, motor and bearings', 'Explain why this valve is critical'],
    symptoms: ['Vessel pressure follows the falling network pressure instead of holding at 4.5 bar', 'Oil pressure after cooler and filter falls below the warning level, oil flow falls to about 45%', 'Warning: low oil pressure (shutdown if it keeps falling)'],
    recovery: ['Stop the compressor before the element is damaged', 'Replace or repair the minimum pressure valve'],
    faults: { mpvStuckOpen: 1, netLeak: 3.5 }, demandFrac: 0.3,
  },
  {
    id: 'mpv-closed', priority: 8, title: 'Minimum pressure valve stuck closed (restricted)', loop: 'Minimum pressure valve <-> vessel pressure limiter <-> speed',
    brief: 'The valve can open only 8% of its stroke. Air cannot leave the separator vessel freely, so the vessel pressure climbs. The controller keeps the vessel below its 8.3 bar limit by reducing the speed, and stops the compressor if the speed cannot be reduced enough. The network is starved meanwhile.',
    objectives: ['Read the valve opening (about 8%) against the vessel pressure', 'Explain why speed is reduced and the network pressure sags while the vessel sits at the limit', 'Explain the stop at the limit and the restart: vessel below 7.6 bar and the network needing air, not a fixed timer'],
    symptoms: ['Minimum pressure valve opening shows about 8%', 'Warning: vessel pressure near its limit, speed reduced; the vessel is held at about 8.2 bar (limit 8.3 bar)', 'Network pressure sags from 7 bar to about 4.7 bar at high demand; at low demand the compressor stops at the limit and restarts when the vessel is below 7.6 bar and the network pressure is back at the setpoint'],
    recovery: ['Stop the compressor and isolate the network demand', 'Inspect or replace the minimum pressure valve and its regulator'],
    faults: { mpvRestrict: 0.92 }, rampS: 20, demandFrac: 0.9,
  },
  {
    id: 'mpv-slow', priority: 9, title: 'Minimum pressure valve sluggish', loop: 'Minimum pressure valve <-> start-up pressure build-up',
    brief: 'The valve responds 40x slower (12 s instead of 0.3 s). The compressor is stopped manually, the vessel is vented, and 40 s later it restarts: the valve has to open from closed and cannot follow the rising vessel pressure.',
    objectives: ['Watch the valve opening climb slowly while vessel pressure races past the 4.5 bar setting', 'See the network pressure sag more than with a healthy valve', 'Distinguish a sluggish valve from a sluggish air intake valve (P1)'],
    symptoms: ['After the restart the vessel pressure runs up to about 2.3 bar above the network pressure for several seconds (about 1 bar with a healthy valve)', 'Valve opening is only about 30% ten seconds after the start (about 75% when healthy) and takes about half a minute to reach 100%', 'The effect on network pressure itself is small: this fault is mostly seen in the valve position and the vessel-to-network pressure difference'],
    recovery: ['Raise a work order for the minimum pressure valve and its regulator', 'Reduce demand while troubleshooting'],
    faults: { mpvLag: 40 }, demandFrac: 0.7, forceStop: true, restartAfterS: 40,
  },
  {
    id: 'check-leak', priority: 10, title: 'Check valve (built into the minimum pressure valve) leaking', loop: 'Minimum pressure valve check valve <-> network blow-back',
    brief: 'The compressor is stopped manually. Because the check valve leaks, network air flows back into the separator vessel and out through the blow-off valve.',
    objectives: ['Notice net pressure falling after a stop', 'Explain blow-back and why the check valve is built in', 'Relate it to restart difficulty and wasted air'],
    symptoms: ['Net pressure keeps falling after the compressor has stopped', 'Vessel pressure follows it down'],
    recovery: ['Isolate the network from the compressor', 'Repair or replace the minimum pressure valve'],
    faults: { checkLeak: 1 }, demandFrac: 0, forceStop: true,
  },
  {
    id: 'intake-open', priority: 11, title: 'Air intake valve stuck open', loop: 'Air intake valve <-> vessel pressure retention',
    brief: 'The valve cannot close. After an automatic stop the vessel pressure leaks away backwards through the element and the compressor restarts against an empty vessel.',
    objectives: ['Link vessel pressure loss during stops to a slow restart', 'Watch the network sag while vessel pressure rebuilds toward 4.5 bar', 'Explain the oil flow dip at restart'],
    symptoms: ['Vessel pressure falls during every automatic stop', 'Slow start-up: net pressure sags before the minimum pressure valve opens', 'Brief rise in element temperature at restart'],
    recovery: ['Raise a work order for the air intake valve and the load-unload solenoid'],
    faults: { intakeStuckOpen: 1 }, demandFrac: 0.5, forceAutoStop: true,
  },
  {
    id: 'intake-closed', priority: 12, title: 'Air intake valve stuck closed', loop: 'Air intake valve <-> flow',
    brief: 'The valve cannot open. The motor turns the element but no air is drawn in.',
    objectives: ['Recognise high speed with no flow and low power', 'Explain why net pressure keeps falling', 'Separate this from a drive or supply problem'],
    symptoms: ['Speed climbs to its ceiling', 'Delivered flow stays near zero and input power is low', 'Warning: net pressure low at maximum speed'],
    recovery: ['Stop the compressor', 'Check the air intake valve and the load-unload solenoid'],
    faults: { intakeStuckClosed: 1 }, demandFrac: 0.6,
  },
  {
    id: 'condensation', priority: 13, title: 'Humid ambient + overcooled oil (condensation risk)', loop: 'Thermostatic bypass valve <-> oil temperature <-> dew point',
    brief: 'In hot, humid air the thermostatic bypass valve sticks so all oil goes through the cooler. At light load the element runs too cold and water condenses in the separator vessel.',
    objectives: ['Compare element outlet temperature with the vessel air dew point', 'Explain why fan speed and the bypass valve keep the oil warm', 'Know what condensation does to the oil'],
    symptoms: ['Element outlet temperature falls toward the dew point', 'Warning: condensation risk'],
    recovery: ['Repair the thermostatic bypass valve', 'Increase load or reduce cooling'],
    faults: { tbvStuck: 1, ambientC: 38, humidity: 0.95 }, demandFrac: 0.3,
  },
]
export const byId = (id: string) => SCENARIOS.find((s) => s.id === id)
