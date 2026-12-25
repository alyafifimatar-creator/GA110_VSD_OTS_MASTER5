// GA 110 VSD+ (50 Hz, 8.5 bar, Full-Feature, air-cooled). Sources:
//  - Instruction book 9829 3178 63, section 10.6 (speed, power, pressures)
//  - GA 110-160 VSD+ leaflet (FAD 101-390 l/s at 7 bar, working pressure 5..8.3 bar(e))
//  - Older GA VSD manual 2920 1728 05 (Elektronikon factory settings): PROVISIONAL, verify on the machine
export const ROTOR = { maleLobes: 4, femaleLobes: 6, ratio: 4 / 6, centerDistanceMm: 140 }

export const CMP = {
  ratedKw: 110,             // installed motor power: the shaft power at maximum speed is calibrated to this (trainer)
  inputKwAtMax: 136.2,      // TOTAL electrical input at max speed, 7 bar(g), air-cooled: motor + converter + dryer + fan + other (instruction book 10.6)
  rpmMin: 1000,             // ESTIMATE from FAD 101 vs 390 l/s; read the real value on the Elektronikon
  rpmMax: 3872,             // motor shaft speed at 7 bar(g)
  fadMaxM3s: 0.390,         // FAD at rpmMax, 7 bar(g)
  fadMinM3s: 0.101,         // FAD at rpmMin, 7 bar(g) (leaflet), used by the self-test
  refPressureBar: 7,
  pAtm: 1.0,                // bar(a), reference condition
  nPoly: 1.15,              // effective polytropic exponent of oil-flooded compression
  receiverM3: 3.0,          // receiver + network volume (assumption)
  idleKwFrac: 0.22,         // fraction of rated kW drawn with the inlet closed (assumption)
  driveEff: 0.95,           // motor + VSD efficiency at full load (assumption)
  vesselLimitBar: 8.3,      // vessel pressure limit = maximum working pressure of the compressor (leaflet, Full-Feature); confirm
  vesselLimitBandBar: 0.3,  // speed is reduced linearly over this band below the limit
  vesselLookaheadS: 1.0,    // the limiter works on the vessel pressure predicted this many seconds ahead (inflow continues while the speed falls)
  vesselRestartBar: 7.6,    // after a stop on the limit, restart only when the vessel is below this AND the network demands air
  vesselM3: 0.3,            // separator vessel volume (assumption)
  mpvOpenBar: 4.5,          // minimum pressure valve opening pressure, set by the pressure regulator (confirmed by the trainer)
  mpvBandBar: 0.3,          // pressure band over which the valve goes from closed to fully open
  mpvConductance: 0.867,    // m3/s FAD per bar across the downstream path: 0.45 bar at rated flow
  mpvBaseLagS: 0.3,         // valve response time when healthy
  checkLeakG: 0.15,         // m3/s per bar of back-flow when the check valve leaks
  ventTauS: 8,              // vessel pressure decay time constant with the blow-off valve open
  intakeLeakTauS: 20,       // vessel decay through the element when the air intake valve is stuck open and the machine is stopped
  refElementLoss: 1.1,      // element outlet pressure minus net pressure at rated flow (valve, coolers, separators, dryer, separator element)
  pressureCeilSlope: 0.0508,// speed ceiling falls this fraction per bar above 7 bar (matches 356 l/s at 8.3 bar)
}

export const CTRL = {
  setpointBar: 7.0, setpointMin: 4, setpointMax: 7.5, // 7.5: the vessel runs about 0.5 bar above the network, and must stay below the 8.3 bar limit
  indirectStopBar: 0.3,     // stop at SP + 0.3 once at minimum speed (manual: typically 0.3)
  directStopBar: 1.0,       // immediate stop at SP + 1.0 (manual: typically 1)
  minStopS: 15, restartDelayS: 3,   // older-manual factory values (provisional)
  rampUpRpmPerS: 800, rampDownRpmPerS: 1200, coastRpmPerS: 1500,
  kp: 5000, ki: 1200, kd: 300,      // rpm per bar, rpm per bar*s, rpm*s per bar (tuned for this model)
}

export const LIMITS = {
  elementWarnC: 114, elementShutC: 120,   // PROVISIONAL (older GA VSD factory settings)
  sepDpWarnBar: 0.8, sepDpShutBar: 1.0,   // older-manual factory settings
  outletWarnC: 66, outletShutC: 80,       // compressor outlet (after aftercooler): PROVISIONAL, older GA VSD manual
  safetyValveBar: 12,                     // section 10.4
  supplyMinFrac: 0.8,
  oilPressWarnBar: 2.0, oilPressShutBar: 1.2, // oil injection pressure: 2 bar minimum for proper lubrication (trainer); shutdown level PROVISIONAL
  condensationMarginK: 8, condensationGraceS: 180,  // warn when element outlet is within this margin of the vessel air dew point
  ambientMaxC: 46,                        // section 10.3 (50 for the high-ambient Pack variant)
}

export const THERMAL = {
  oilCapJperK: 90000, cpOil: 2000, oilFlowKgPerSAtMax: 2.4, coolerUaWperK: 2400,
  thermoOpenC: 70, thermoFullC: 85, fanKwMax: 2.2,
  fanMin: 0.3, fanLagS: 6,     // shared cooler-pack fan: minimum speed fraction and speed lag
  foulEffect: 0.85,            // fouling lowers heat transfer of BOTH coolers (same fins)
  aftercoolerApproachK: 6,     // air approach at full fan, clean pack, 60 K air-side temperature difference
}

export const OIL = {
  // Trainer: all oil injection points (element, motor, bearings) lead to the suction side. Oil flows because of the pressure
  // difference between the vessel (about 7 bar at full load) and the oil injection point (about 4.5 bar at full load).
  // The minimum pressure valve keeps the vessel at 4.5 bar or more, which keeps the injection pressure at 2 bar or more at start-up.
  refVesselBar: 7.0,        // vessel pressure at full load (flow is proportional to the square root of vessel pressure)
  dpTotalRated: 2.5,        // vessel minus oil injection pressure at nominal flow (7 - 4.5)
  dpCoolerRated: 0.35, dpFilterRated: 0.45,   // bar at nominal oil flow, parts of the 2.5 bar (assumptions)
  kOpenC: 95, kFullC: 110,  // thermostatic valve K starts / finishes opening (element outlet temperature, PROVISIONAL)
  kExtraFlow: 0.35,         // extra oil flow fraction when K is fully open
  flowLagS: 2, graceS: 10,
}

/** Electrical power budget at the rated point (136.2 kW total = shaft 110 kW / 0.95 + 20.4 kW of dryer, fan and other loads).
 *  The split of the 20.4 kW is an ASSUMPTION of the trainer exercise: confirm with the Atlas Copco data. */
export const AUX = {
  dryerKw: 7.0,        // refrigerant dryer, while the compressor runs
  fanKwAtRef: 10.0,    // cooling fan power at the rated point (fan speed = fanRefFrac)
  fanRefFrac: 0.67,    // fan speed fraction the simulator reaches at the rated point (full load, 25 C ambient)
  fanCapFactor: 1.6,   // fan power cannot exceed this multiple of fanKwAtRef
  otherKw: 3.4,        // converter cooling, controller, drains, heating and other loads
}
