// Elektronikon-style VSD speed PID plus the GA VSD+ stop/restart regulation (no load/unload cycling).
import { CMP, CTRL } from './constants'

/** STOPPED = manual stop or trip. LOADED = running and regulating. AUTO_STOP = stopped by regulation, restarts by itself. */
export type LoadState = 'STOPPED' | 'LOADED' | 'AUTO_STOP'

export interface PidState { integ: number; prevMeas: number; out: number }
export const newPid = (): PidState => ({ integ: 0, prevMeas: CTRL.setpointBar, out: CMP.rpmMin })
export function resetPid(s: PidState, meas: number) { s.integ = 0; s.prevMeas = meas; s.out = CMP.rpmMin }

/** Derivative on measurement. Positive error = pressure low = speed up. Returns the rpm command. */
export function pidStep(s: PidState, sp: number, meas: number, dt: number, rpmCeil: number): number {
  const err = sp - meas
  const d = -(meas - s.prevMeas) / dt
  s.prevMeas = meas
  const unsat = CMP.rpmMin + CTRL.kp * err + s.integ + CTRL.kd * d
  const hi = rpmCeil
  const sat = Math.min(hi, Math.max(CMP.rpmMin, unsat))
  // conditional integration anti-windup
  if (sat === unsat || (unsat > sat && err < 0) || (unsat < sat && err > 0)) {
    s.integ += CTRL.ki * err * dt
    s.integ = Math.min(CMP.rpmMax, Math.max(-CMP.rpmMax, s.integ))
  }
  s.out = sat
  return sat
}

export function loadLogic(
  state: LoadState, p: number, sp: number, atMinRpm: boolean, autoStopS: number, runRequest: boolean, vesselOk = true,
): LoadState {
  if (!runRequest) return 'STOPPED'
  if (state === 'STOPPED') return p < sp + CTRL.indirectStopBar && vesselOk ? 'LOADED' : 'AUTO_STOP'
  if (state === 'LOADED') {
    if (p >= sp + CTRL.directStopBar) return 'AUTO_STOP'                       // direct stop
    if (p >= sp + CTRL.indirectStopBar && atMinRpm) return 'AUTO_STOP'         // indirect stop
    return 'LOADED'
  }
  // AUTO_STOP: restart when the network wants air (pressure back at the setpoint), the vessel pressure is below the restart level
  // and the minimum stop time has passed. There is no fixed restart timer apart from the minimum stop time.
  if (p <= sp && vesselOk && autoStopS >= CTRL.minStopS + CTRL.restartDelayS) return 'LOADED'
  return 'AUTO_STOP'
}
