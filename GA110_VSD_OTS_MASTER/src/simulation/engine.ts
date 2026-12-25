import { CMP, CTRL, LIMITS, OIL } from './constants'
import { HEALTHY, type Faults, byId } from '../scenarios'
import { fadM3s, fanKw, motorInputKw, receiverDpDt, rpmCeilingAtPressure, rpmFrac, ser, shaftKw, totalInputKw } from './compressor'
import { AUX } from './constants'
import { loadLogic, newPid, pidStep, resetPid, type LoadState, type PidState } from './pidController'
import { newThermal, thermalStep, type ThermalState } from './thermal'

export type Alarm = { id: string; level: 'WARNING' | 'SHUTDOWN'; text: string }

export interface Snapshot {
  t: number; p: number; sp: number; rpm: number; rpmCmd: number; rpmMaxNow: number
  state: LoadState; fad: number; demand: number; shaftKw: number; inKw: number; ser: number
  oilC: number; dischargeC: number; outletC: number; approachC: number; thermoFrac: number; sepDp: number; fanFrac: number
  inletPos: number; blowoffPos: number; supplyFrac: number; running: boolean; auto: boolean
  tripped: boolean; alarms: Alarm[]; faults: Faults; scenarioId: string | null; demandFrac: number
  autoStopS: number; starts: number
  motorInKw: number; dryerKw: number; fanKw: number; otherKw: number; vesselLimited: boolean; vesselHold: boolean
  pVessel: number; mpvOpen: number; oilPCooler: number; oilPFilter: number; oilPInj: number; oilFlowFrac: number; kOpen: number; dewPointC: number
}

/** Dew point of saturated-by-humidity ambient air after compression to pAbs (Magnus formula). */
export function dewPointC(pAbsBar: number, tAmbC: number, rh: number): number {
  const psat = (t: number) => 0.6112 * Math.exp((17.62 * t) / (243.12 + t))
  const pv = Math.max(1e-4, rh) * psat(tAmbC) * (pAbsBar / CMP.pAtm)
  const l = Math.log(pv / 0.6112)
  return (243.12 * l) / (17.62 - l)
}

export interface SessionStats {
  simS: number; runS: number; energyKwh: number; airM3: number
  maxP: number; minP: number; maxRpm: number; maxElemC: number; maxSepDp: number; maxApproachC: number; maxInKw: number
  bandS: number[] // seconds run in the speed bands 1-20, 20-40, 40-60, 60-80, 80-100 % of maximum speed
}
export interface LogEvent { t: number; text: string }
const newStats = (): SessionStats => ({ simS: 0, runS: 0, energyKwh: 0, airM3: 0, maxP: 0, minP: 99, maxRpm: 0, maxElemC: 0, maxSepDp: 0, maxApproachC: 0, maxInKw: 0, bandS: [0, 0, 0, 0, 0] })

export class OtsEngine {
  t = 0
  p = CTRL.setpointBar
  sp = CTRL.setpointBar
  rpm = 0
  rpmCmd = 0
  rpmManual = 2000
  auto = true
  runRequest = false
  tripped = false
  state: LoadState = 'STOPPED'
  autoStopS = 0
  starts = 0
  demandFrac = 0.6
  inletPos = 0
  blowoffPos = 1
  faults: Faults = { ...HEALTHY }
  private faultTarget: Faults = { ...HEALTHY }
  private faultRamp = 0
  scenarioId: string | null = null
  private pid: PidState = newPid()
  private th: ThermalState = newThermal(HEALTHY.ambientC)
  private fad = 0
  private shaft = 0
  private demand = 0
  private alarms: Alarm[] = []
  private tripText = ''
  private demandArmed = false // plant demand applies from the first start, so the trainee is not behind from t = 0
  private stats: SessionStats = newStats()
  private events: LogEvent[] = []
  private prevWarn = new Set<string>()
  private rpmMaxNow: number = CMP.rpmMax
  pV = CTRL.setpointBar + 0.4      // separator vessel pressure, bar(g)
  mpvOpen = 1
  oilFlowFrac = 0
  oilPCooler = 0
  oilPFilter = 0
  oilPInj = 0
  private shutdowns: LogEvent[] = []
  kOpen = 0
  dewC = 0
  private sinceStartS = 0
  private pendingStartAt = 0
  private vLimitFactor = 1
  private pVRate = 0
  private vessHold = false

  constructor() { this.reset() }

  reset() {
    this.t = 0; this.p = CTRL.setpointBar; this.pV = CTRL.setpointBar + 0.4; this.mpvOpen = 1; this.oilFlowFrac = 0; this.oilPFilter = this.pV; this.oilPCooler = this.pV; this.oilPInj = this.pV; this.shutdowns = []; this.kOpen = 0; this.sinceStartS = 0; this.demandArmed = false; this.pendingStartAt = 0; this.vLimitFactor = 1; this.vessHold = false; this.sp = CTRL.setpointBar; this.rpm = 0; this.state = 'STOPPED'
    this.tripped = false; this.runRequest = false; this.autoStopS = 0; this.starts = 0; this.inletPos = 0; this.blowoffPos = 1
    this.faults = { ...HEALTHY }; this.faultTarget = { ...HEALTHY }; this.faultRamp = 0; this.scenarioId = null
    this.pid = newPid(); this.th = newThermal(this.faults.ambientC); this.demandFrac = 0.6; this.alarms = []; this.tripText = ''
    this.stats = newStats(); this.events = []; this.prevWarn = new Set(); this.log('Plant reset')
  }

  private log(text: string) { this.events.push({ t: this.t, text }); if (this.events.length > 300) this.events.shift() }

  start() { if (!this.tripped && !this.runRequest) { this.runRequest = true; this.log('Start command') } }
  stop() { if (this.runRequest) { this.runRequest = false; this.log('Stop command') } }
  ackTrip() { if (this.tripped) this.log('Shutdown acknowledged'); this.tripped = false; this.tripText = '' }
  setSetpoint(bar: number) { this.sp = Math.min(CTRL.setpointMax, Math.max(CTRL.setpointMin, bar)) }
  setDemand(frac: number) { this.demandFrac = Math.min(1, Math.max(0, frac)); this.demandArmed = true }
  setFault<K extends keyof Faults>(k: K, v: Faults[K]) { this.faults[k] = v; this.faultTarget[k] = v }
  private resetFaults() { this.faults = { ...HEALTHY }; this.faultTarget = { ...HEALTHY }; this.faultRamp = 0; this.scenarioId = null }
  clearFaults() { this.resetFaults(); this.log('Faults cleared') }

  injectScenario(id: string, intensity = 1) {
    const s = byId(id)
    if (!s) return
    this.resetFaults()
    for (const [k, v] of Object.entries(s.faults) as [keyof Faults, number][]) {
      const base = HEALTHY[k]
      this.faultTarget[k] = base + (v - base) * intensity
    }
    this.faultRamp = s.rampS ?? 0
    if (!this.faultRamp) this.faults = { ...this.faultTarget }
    if (s.demandFrac !== undefined) this.demandFrac = s.demandFrac
    this.demandArmed = true
    if (s.forceAutoStop && this.runRequest && this.state === 'LOADED') { this.state = 'AUTO_STOP'; this.autoStopS = 0 }
    if (s.forceStop && this.runRequest) this.stop()
    this.pendingStartAt = s.restartAfterS ? this.t + s.restartAfterS : 0
    this.scenarioId = id
    this.log(`Drill injected: P${s.priority} ${s.title} (intensity ${intensity.toFixed(2)})`)
  }

  step(dt: number) {
    this.t += dt
    if (this.pendingStartAt > 0 && this.t >= this.pendingStartAt) { this.pendingStartAt = 0; this.start() }
    if (this.faultRamp > 0) {
      for (const k of Object.keys(this.faults) as (keyof Faults)[]) {
        const d = this.faultTarget[k] - this.faults[k]
        const rate = Math.abs(this.faultTarget[k] - HEALTHY[k]) / this.faultRamp
        this.faults[k] += Math.sign(d) * Math.min(Math.abs(d), rate * dt)
      }
    }
    const f = this.faults
    const supplyFrac = 1 - f.supplyDip
    // speed ceiling: supply voltage and the pressure-dependent power limit
    const supplyCeil = CMP.rpmMax * Math.min(1, Math.max(0.5, 0.5 + ((supplyFrac - 0.8) / 0.15) * 0.5))
    const pCal = Math.max(0, this.pV + this.th.sepDpBar - CMP.refElementLoss) // element outlet pressure in the calibration frame
    this.rpmMaxNow = Math.min(supplyCeil, rpmCeilingAtPressure(pCal))
    // vessel pressure limiter: reduce speed as the vessel approaches its limit (stop below)
    const pPred = this.pV + Math.max(0, this.pVRate) * CMP.vesselLookaheadS
    this.vLimitFactor = Math.min(1, Math.max(0, (CMP.vesselLimitBar - pPred) / CMP.vesselLimitBandBar))
    if (this.vLimitFactor < 1) this.rpmMaxNow = CMP.rpmMin + (this.rpmMaxNow - CMP.rpmMin) * this.vLimitFactor
    if (supplyFrac < LIMITS.supplyMinFrac && this.rpm > 0) this.trip('VSD undervoltage')

    // regulation
    const run = this.runRequest && !this.tripped
    const atMin = this.rpm <= CMP.rpmMin * 1.03
    // stop on the vessel pressure limit when the speed cannot be reduced any further
    if (this.state === 'LOADED' && pPred >= CMP.vesselLimitBar) {
      this.state = 'AUTO_STOP'; this.autoStopS = 0; this.vessHold = true
      this.log(`Stop: vessel pressure ${this.pV.toFixed(2)} bar and rising, would pass the limit (${CMP.vesselLimitBar} bar). Restarts when the vessel is below ${CMP.vesselRestartBar} bar and the network needs air`)
    }
    const vesselOk = this.pV <= CMP.vesselRestartBar
    const prev = this.state
    this.state = loadLogic(this.state, this.p, this.sp, atMin, this.autoStopS, run, vesselOk)
    if (this.state === 'LOADED') this.vessHold = false
    this.autoStopS = this.state === 'AUTO_STOP' ? this.autoStopS + dt : 0
    if (prev !== this.state) {
      if (prev === 'LOADED' && this.state === 'AUTO_STOP') this.log(this.p >= this.sp + CTRL.directStopBar ? `Direct stop at ${this.p.toFixed(2)} bar` : `Indirect stop at minimum speed, ${this.p.toFixed(2)} bar`)
      else if (this.state === 'LOADED') this.log(prev === 'AUTO_STOP' ? `Automatic restart at ${this.p.toFixed(2)} bar` : `Running, pressure ${this.p.toFixed(2)} bar`)
      else if (this.state === 'AUTO_STOP') this.log('Start requested but pressure above stop level: waiting')
      else if (this.state === 'STOPPED') this.log('Compressor stopped')
    }
    if (prev !== 'LOADED' && this.state === 'LOADED') { resetPid(this.pid, this.p); this.starts++; this.demandArmed = true }

    let target = 0
    if (this.state === 'LOADED') {
      target = this.auto ? pidStep(this.pid, this.sp, this.p, dt, this.rpmMaxNow) : this.rpmManual
      target = Math.min(this.rpmMaxNow, Math.max(CMP.rpmMin, target))
    }
    this.rpmCmd = target
    const up = CTRL.rampUpRpmPerS * dt
    const down = (this.state === 'LOADED' ? CTRL.rampDownRpmPerS : CTRL.coastRpmPerS) * dt
    this.rpm = this.rpm < target ? Math.min(target, this.rpm + up) : Math.max(target, this.rpm - down)
    if (this.state !== 'LOADED' && this.rpm < 1) this.rpm = 0

    // valves: inlet follows the run state (lagged); blow-off vents the separator only after a manual stop or trip
    const a = Math.min(1, dt / (1.2 * f.valveLag))
    const inletTarget = f.intakeStuckOpen > 0.5 ? 1 : f.intakeStuckClosed > 0.5 ? 0 : this.state === 'LOADED' ? 1 : 0
    this.inletPos += (inletTarget - this.inletPos) * a
    this.blowoffPos += ((this.state === 'STOPPED' ? 1 : 0) - this.blowoffPos) * Math.min(1, dt / 1.2)

    // airend -> separator vessel -> minimum pressure valve -> network
    const running = this.rpm > 1
    this.sinceStartS = running ? this.sinceStartS + dt : 0
    this.fad = running ? fadM3s(this.rpm, pCal) * this.inletPos : 0
    const loadedKw = running ? shaftKw(this.rpm, pCal) : 0
    const idleKw = running ? CMP.ratedKw * CMP.idleKwFrac * rpmFrac(this.rpm) : 0
    this.shaft = idleKw + (loadedKw - idleKw) * this.inletPos

    // valve position: follows the vessel pressure above the setting; a stuck-closed valve can only travel (1 - restriction) of its stroke
    const openTarget = f.mpvStuckOpen > 0.5 ? 1 : Math.min(1 - f.mpvRestrict, Math.min(1, Math.max(0, (this.pV - CMP.mpvOpenBar) / CMP.mpvBandBar)))
    this.mpvOpen += (openTarget - this.mpvOpen) * Math.min(1, dt / (CMP.mpvBaseLagS * f.mpvLag))
    const qVp = CMP.mpvConductance * this.mpvOpen * Math.max(0, this.pV - this.p)
    const backG = CMP.checkLeakG * (f.checkLeak + (f.mpvStuckOpen > 0.5 ? 6 : 0))
    const qBack = this.p > this.pV ? backG * (this.p - this.pV) : 0
    const ventRate = (this.blowoffPos > 0.05 ? this.blowoffPos / CMP.ventTauS : 0) + (f.intakeStuckOpen > 0.5 && !running ? 1 / CMP.intakeLeakTauS : 0)
    const pVbefore = this.pV
    this.pV = Math.max(0, this.pV + ((CMP.pAtm * (this.fad - qVp + qBack)) / CMP.vesselM3 - this.pV * ventRate) * dt)
    this.pVRate += ((this.pV - pVbefore) / dt - this.pVRate) * Math.min(1, dt / 0.3)

    const leakFlow = f.netLeak * CMP.fadMaxM3s * ((this.p + CMP.pAtm) / (CMP.refPressureBar + CMP.pAtm))
    this.demand = (this.demandArmed ? this.demandFrac : 0) * CMP.fadMaxM3s * ((this.p + CMP.pAtm) / (CMP.refPressureBar + CMP.pAtm)) + leakFlow
    this.p = Math.max(0, this.p + receiverDpDt(qVp - qBack, this.demand) * dt)

    // oil circuit: vessel air pressure pushes the oil through cooler and filter to motor, element and bearings
    this.kOpen = Math.min(1, Math.max(0, (this.th.dischargeC - OIL.kOpenC) / (OIL.kFullC - OIL.kOpenC)))
    const presTerm = Math.min(1.2, Math.sqrt(Math.max(0, this.pV) / OIL.refVesselBar)) // oil flows to the suction side because of the vessel pressure
    const oilTarget = running ? (1 + OIL.kExtraFlow * this.kOpen) * presTerm : 0
    this.oilFlowFrac += (oilTarget - this.oilFlowFrac) * Math.min(1, dt / OIL.flowLagS)
    this.oilPCooler = Math.max(0, this.pV - OIL.dpCoolerRated * (this.th.thermoOpenFrac * this.oilFlowFrac) ** 2)
    this.oilPFilter = Math.max(0, this.oilPCooler - OIL.dpFilterRated * this.oilFlowFrac ** 2)
    this.oilPInj = Math.max(0, this.pV - OIL.dpTotalRated * this.oilFlowFrac ** 2) // at the injection point of the element
    this.dewC = dewPointC(this.pV + CMP.pAtm, f.ambientC, f.humidity)

    thermalStep(this.th, dt, {
      shaftKw: this.shaft, rpmFrac: rpmFrac(this.rpm), oilFlowFrac: this.oilFlowFrac, tbvStuck: f.tbvStuck, flowFrac: this.fad / CMP.fadMaxM3s, ambientC: f.ambientC,
      coolerFouling: f.coolerFouling, sepClog: f.sepClog, loaded: this.state === 'LOADED', running,
    })
    this.evaluateAlarms(supplyFrac)
    const S = this.stats, inKw = totalInputKw(this.shaft, this.th.fanFrac, running)
    S.simS += dt; S.energyKwh += (inKw * dt) / 3600; S.airM3 += this.fad * dt
    if (running) {
      S.bandS[Math.min(4, Math.max(0, Math.floor((this.rpm / CMP.rpmMax) * 5)))] += dt
      S.runS += dt; S.maxRpm = Math.max(S.maxRpm, this.rpm); S.maxInKw = Math.max(S.maxInKw, inKw)
      S.maxElemC = Math.max(S.maxElemC, this.th.dischargeC); if (this.th.thermoOpenFrac >= 0.05) S.maxApproachC = Math.max(S.maxApproachC, this.th.coolerApproachC)
    }
    if (S.runS > 0) { S.maxP = Math.max(S.maxP, this.p); S.minP = Math.min(S.minP, this.p) }
    S.maxSepDp = Math.max(S.maxSepDp, this.th.sepDpBar)
  }

  reportData(all = false) {
    const S = { ...this.stats, bandS: [...this.stats.bandS] }
    return { stats: S, shutdowns: [...this.shutdowns], events: all ? [...this.events] : this.events.slice(-60), serAvg: S.airM3 > 0 ? (S.energyKwh / S.airM3) * 60 : 0 }
  }

  private trip(text: string) {
    if (!this.tripped) { this.tripped = true; this.runRequest = false; this.tripText = text; this.log(`SHUTDOWN: ${text}`); this.shutdowns.unshift({ t: this.t, text }); this.shutdowns.length = Math.min(3, this.shutdowns.length) }
  }

  private evaluateAlarms(supplyFrac: number) {
    const a: Alarm[] = []
    const T = this.th
    if (T.dischargeC > LIMITS.elementShutC) this.trip('Compressor element outlet temperature')
    else if (T.dischargeC > LIMITS.elementWarnC) a.push({ id: 'dt', level: 'WARNING', text: 'High element outlet temperature' })
    if (T.outletC > LIMITS.outletShutC) this.trip('Compressor outlet temperature')
    else if (T.outletC > LIMITS.outletWarnC) a.push({ id: 'out', level: 'WARNING', text: 'High compressor outlet temperature' })
    if (T.sepDpBar > LIMITS.sepDpShutBar) this.trip('Oil separator delta-P')
    else if (T.sepDpBar > LIMITS.sepDpWarnBar) a.push({ id: 'sep', level: 'WARNING', text: 'Oil separator service (delta-P)' })
    if (this.pV > LIMITS.safetyValveBar) this.trip('Safety valve opened')
    if (this.state === 'LOADED' && this.vLimitFactor < 1) a.push({ id: 'vlim', level: 'WARNING', text: `Vessel pressure near its limit (${CMP.vesselLimitBar} bar): speed reduced` })
    if (this.vessHold && this.state === 'AUTO_STOP') a.push({ id: 'vhold', level: 'WARNING', text: 'Vessel pressure at its limit: compressor stopped, restarts when pressure falls and the network needs air' })
    if (this.sinceStartS > OIL.graceS) {
      if (this.oilPInj < LIMITS.oilPressShutBar) this.trip('Low oil injection pressure')
      else if (this.oilPInj < LIMITS.oilPressWarnBar) a.push({ id: 'oilp', level: 'WARNING', text: 'Low oil injection pressure: oil flow to element, motor and bearings may be insufficient' })
    }
    if (this.sinceStartS > LIMITS.condensationGraceS && T.dischargeC < this.dewC + LIMITS.condensationMarginK) a.push({ id: 'cond', level: 'WARNING', text: 'Condensation risk: element outlet close to the dew point of the vessel air' })
    if (supplyFrac < 0.95 && supplyFrac >= LIMITS.supplyMinFrac) a.push({ id: 'sup', level: 'WARNING', text: 'Supply voltage low: speed derated' })
    if (this.state === 'LOADED' && this.p > this.sp + CTRL.indirectStopBar + 0.35) a.push({ id: 'ovr', level: 'WARNING', text: 'Net pressure above stop level' })
    if (this.state === 'LOADED' && this.p < this.sp - 0.8 && this.rpm >= this.rpmMaxNow * 0.98) a.push({ id: 'low', level: 'WARNING', text: 'Net pressure low at maximum speed' })
    if (this.tripped) a.unshift({ id: 'trip', level: 'SHUTDOWN', text: this.tripText })
    const now = new Set(a.filter((x) => x.level === 'WARNING').map((x) => x.id))
    for (const w of a) if (w.level === 'WARNING' && !this.prevWarn.has(w.id)) this.log(`Warning: ${w.text}`)
    this.prevWarn = now
    this.alarms = a
  }

  th_discharge() { return this.th.dischargeC }

  snapshot(): Snapshot {
    const running = this.rpm > 1
    const inKw = totalInputKw(this.shaft, this.th.fanFrac, running)
    return {
      motorInKw: motorInputKw(this.shaft), dryerKw: running ? AUX.dryerKw : 0, fanKw: running ? fanKw(this.th.fanFrac) : 0, otherKw: running ? AUX.otherKw : 0,
      vesselLimited: this.state === 'LOADED' && this.vLimitFactor < 1, vesselHold: this.vessHold && this.state === 'AUTO_STOP',
      t: this.t, p: this.p, sp: this.sp, rpm: this.rpm, rpmCmd: this.rpmCmd, rpmMaxNow: this.rpmMaxNow, state: this.state,
      fad: this.fad, demand: this.demand, shaftKw: this.shaft, inKw, ser: ser(inKw, this.fad),
      oilC: this.th.oilC, dischargeC: this.th.dischargeC, outletC: this.th.outletC, approachC: this.th.coolerApproachC, thermoFrac: this.th.thermoOpenFrac,
      sepDp: this.th.sepDpBar, fanFrac: this.th.fanFrac, inletPos: this.inletPos, blowoffPos: this.blowoffPos,
      supplyFrac: 1 - this.faults.supplyDip, running: this.rpm > 1, auto: this.auto, tripped: this.tripped,
      alarms: [...this.alarms], faults: { ...this.faults }, scenarioId: this.scenarioId, demandFrac: this.demandFrac,
      autoStopS: this.autoStopS, starts: this.starts,
      pVessel: this.pV, mpvOpen: this.mpvOpen, oilPCooler: this.oilPCooler, oilPFilter: this.oilPFilter, oilPInj: this.oilPInj, oilFlowFrac: this.oilFlowFrac, kOpen: this.kOpen, dewPointC: this.dewC,
    }
  }
}
