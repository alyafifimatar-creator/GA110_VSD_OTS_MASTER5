// Oil loop + cooler pack. The aftercooler (air cooler) and the oil cooler sit in ONE housing and are cooled by
// ONE variable-speed fan, so fan speed, fouling and ambient temperature act on both at the same time.
import { THERMAL } from './constants'

export interface ThermalState {
  oilC: number            // oil temperature at element injection (lumped)
  dischargeC: number      // element outlet
  outletC: number         // compressor outlet (air leaving the aftercooler)
  coolerApproachC: number // oil cooler leg: oil leaving cooler minus cooling air in
  thermoOpenFrac: number  // fraction of oil sent through the oil cooler
  sepDpBar: number
  fanFrac: number         // shared fan speed 0..1
}
export const newThermal = (ambient: number): ThermalState => ({
  oilC: ambient + 40, dischargeC: ambient + 45, outletC: ambient + 8, coolerApproachC: 0, thermoOpenFrac: 0, sepDpBar: 0.15, fanFrac: 0,
})

export function thermalStep(
  s: ThermalState, dt: number,
  i: { shaftKw: number; rpmFrac: number; oilFlowFrac: number; tbvStuck: number; flowFrac: number; ambientC: number; coolerFouling: number; sepClog: number; loaded: boolean; running: boolean },
) {
  const foul = Math.max(0.05, 1 - THERMAL.foulEffect * i.coolerFouling) // shared by both coolers (same fins, same air)

  // shared fan: set by the hotter of the oil circuit and the compressor outlet air
  const fanTarget = i.running
    ? Math.min(1, Math.max(THERMAL.fanMin, (s.oilC - 65) / 25, (s.outletC - i.ambientC - 10) / 10))
    : 0
  s.fanFrac += (fanTarget - s.fanFrac) * Math.min(1, dt / THERMAL.fanLagS)
  if (!i.running && s.fanFrac < 0.01) s.fanFrac = 0

  // oil side
  const { oilC } = s
  s.thermoOpenFrac = Math.max(i.tbvStuck, Math.min(1, Math.max(0, (oilC - THERMAL.thermoOpenC) / (THERMAL.thermoFullC - THERMAL.thermoOpenC))))
  const oilFlow = i.running ? THERMAL.oilFlowKgPerSAtMax * i.oilFlowFrac : 0
  const ua = THERMAL.coolerUaWperK * (0.3 + 0.7 * s.fanFrac) * foul * s.thermoOpenFrac
  const heatInW = i.running ? i.shaftKw * 1000 * 0.82 : 0
  const heatOutW = ua * (oilC - i.ambientC)
  const ambLossW = 120 * (oilC - i.ambientC)
  s.oilC += ((heatInW - heatOutW - ambLossW) / THERMAL.oilCapJperK) * dt
  s.oilC = Math.max(i.ambientC, s.oilC)
  const mc = oilFlow * s.thermoOpenFrac
  const outlet = mc > 1e-3 ? oilC - heatOutW / (mc * THERMAL.cpOil) : oilC
  s.coolerApproachC = Math.max(0, outlet - i.ambientC)

  // element outlet
  const rise = i.running ? (i.shaftKw * 1000 * 0.35) / Math.max(THERMAL.oilFlowKgPerSAtMax * 0.08 * THERMAL.cpOil, oilFlow * THERMAL.cpOil) : 0
  s.dischargeC += (s.oilC + rise + (i.loaded ? 0 : 6) - s.dischargeC) * Math.min(1, dt / 8)

  // air side: aftercooler in the same pack, same fan and same fouling
  let outletTarget = i.ambientC
  if (i.running) {
    const dTin = Math.max(0, s.dischargeC - 5 - i.ambientC)
    const airflow = Math.max(0.05, s.fanFrac) ** 0.8
    const approach = Math.min(dTin, (THERMAL.aftercoolerApproachK * (dTin / 60)) / (airflow * foul))
    outletTarget = i.ambientC + approach
  }
  s.outletC += (outletTarget - s.outletC) * Math.min(1, dt / 20)

  // separator delta-P
  const dpTarget = 0.12 + 0.55 * i.flowFrac ** 2 * (1 + 2.2 * i.sepClog) + 1.1 * i.sepClog
  s.sepDpBar += (dpTarget - s.sepDpBar) * Math.min(1, dt / 5)
}
