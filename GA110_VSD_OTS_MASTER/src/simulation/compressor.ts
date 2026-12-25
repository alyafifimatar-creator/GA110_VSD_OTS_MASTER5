// Airend performance calibrated to the leaflet/manual: FAD 0.390 m3/s and 136.2 kW input at 3872 rpm, 7 bar(g).
import { AUX, CMP } from './constants'

export const rpmFrac = (rpm: number) => rpm / CMP.rpmMax

/** Volumetric efficiency vs net pressure (relative values matter; FAD is normalised at 7 bar). */
export function volEff(pBarG: number): number {
  const pr = (pBarG + CMP.pAtm) / CMP.pAtm
  return Math.max(0.3, 0.985 - 0.0155 * (pr - 1))
}

export function fadM3s(rpm: number, pBarG: number): number {
  return CMP.fadMaxM3s * rpmFrac(rpm) * (volEff(pBarG) / volEff(CMP.refPressureBar))
}

/** Power limit: above 7 bar the motor cannot reach full speed (356 l/s at 8.3 bar vs 390 l/s at 7 bar). */
export function rpmCeilingAtPressure(pBarG: number): number {
  const f = 1 - CMP.pressureCeilSlope * Math.max(0, pBarG - CMP.refPressureBar)
  return CMP.rpmMax * Math.min(1, Math.max(0.6, f))
}

/** Effective (polytropic-referred) efficiency, peaking at mid-high speed. */
export function isenEff(rpm: number): number {
  const x = rpmFrac(rpm)
  return 0.8708 - 0.30 * (x - 0.72) ** 2 - 0.05 * Math.max(0, 0.45 - x)
}

export function shaftKw(rpm: number, pBarG: number): number {
  const q = fadM3s(rpm, pBarG)
  const pr = (pBarG + CMP.pAtm) / CMP.pAtm
  const k = (CMP.nPoly - 1) / CMP.nPoly
  const wIdeal = q * CMP.pAtm * 100 * (1 / k) * (pr ** k - 1) // kW
  return wIdeal / isenEff(rpm)
}

/** Electrical input of the motor and converter only. */
export const motorInputKw = (shaft: number) => shaft / CMP.driveEff
export const fanKw = (fanFrac: number) => AUX.fanKwAtRef * Math.min(AUX.fanCapFactor, (fanFrac / AUX.fanRefFrac) ** 3)
/** Total electrical input: motor + converter + dryer + fan + other loads (the dryer and other loads only while running). */
export function totalInputKw(shaft: number, fanFrac: number, running: boolean): number {
  return motorInputKw(shaft) + (running ? AUX.dryerKw + AUX.otherKw + fanKw(fanFrac) : 0)
}
export const inputKw = motorInputKw
/** Specific energy in kW per (m3/min). */
export const ser = (inKw: number, fad: number) => (fad > 1e-4 ? inKw / (fad * 60) : 0)

/** dP/dt (bar/s) of receiver; flows are FAD m3/s referred to atmosphere. */
export const receiverDpDt = (qIn: number, qOut: number) => (CMP.pAtm * (qIn - qOut)) / CMP.receiverM3
