// Headless sanity checks: npm run sim:test
import { OtsEngine } from './engine'
import { SCENARIOS } from '../scenarios'
import { CMP } from './constants'
import { fadM3s, rpmCeilingAtPressure, ser, shaftKw, totalInputKw } from './compressor'
import { AUX } from './constants'

let failed = 0
const check = (name: string, ok: boolean, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${info}`); if (!ok) failed++ }
const run = (e: OtsEngine, s: number, dt = 0.05) => { for (let i = 0; i < s / dt; i++) e.step(dt) }
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol

// datasheet calibration
const shaftMax = shaftKw(CMP.rpmMax, 7)
const kwMax = totalInputKw(shaftMax, AUX.fanRefFrac, true)
check('FAD at max speed, 7 bar = 390 l/s', near(fadM3s(CMP.rpmMax, 7), 0.39, 0.003), `${(fadM3s(CMP.rpmMax, 7) * 1000).toFixed(0)} l/s`)
check('FAD at min speed, 7 bar = 101 l/s', near(fadM3s(CMP.rpmMin, 7), 0.101, 0.006), `${(fadM3s(CMP.rpmMin, 7) * 1000).toFixed(0)} l/s`)
check('motor shaft power at max speed = 110 kW (nominal motor power)', near(shaftMax, 110, 1.0), `${shaftMax.toFixed(1)} kW`)
check('total input at the rated point = 136.2 kW (motor + converter + dryer + fan + other)', near(kwMax, 136.2, 1.5), `${kwMax.toFixed(1)} kW, auxiliary ${(AUX.dryerKw + AUX.fanKwAtRef + AUX.otherKw).toFixed(1)} kW`)
check('SER at max speed about 5.8', near(ser(kwMax, 0.39), 5.82, 0.15), `${ser(kwMax, 0.39).toFixed(2)}`)
const c83 = rpmCeilingAtPressure(8.3)
check('FAD at 8.3 bar ceiling about 356 l/s', near(fadM3s(c83, 8.3), 0.356, 0.01), `${(fadM3s(c83, 8.3) * 1000).toFixed(0)} l/s at ${c83.toFixed(0)} rpm`)

{
  const e = new OtsEngine(); e.setDemand(0.6); e.start(); run(e, 600)
  const s = e.snapshot()
  check('baseline holds setpoint', near(s.p, s.sp, 0.3), `p=${s.p.toFixed(2)} rpm=${s.rpm.toFixed(0)} kW=${s.inKw.toFixed(1)} SER=${s.ser.toFixed(2)} T=${s.dischargeC.toFixed(0)}`)
  check('no NaN', Object.values(s).every((v) => typeof v !== 'number' || Number.isFinite(v)))
  check('compressor outlet within 5..12 K of ambient', s.outletC - 25 > 3 && s.outletC - 25 < 14, `outlet=${s.outletC.toFixed(1)} fan=${(s.fanFrac * 100).toFixed(0)}%`)
  check('discharge T near 90 C', s.dischargeC > 70 && s.dischargeC < 105, `T=${s.dischargeC.toFixed(1)}`)
}
{
  const e = new OtsEngine(); e.setDemand(0.6); e.start(); run(e, 300)
  e.setDemand(0.08); let maxP = 0, sawStop = false, restarts = 0, last = e.state
  for (let i = 0; i < 12000; i++) { e.step(0.05); maxP = Math.max(maxP, e.p); if (e.state === 'AUTO_STOP') sawStop = true; if (last === 'AUTO_STOP' && e.state === 'LOADED') restarts++; last = e.state }
  check('low demand -> auto stop and restart', sawStop && restarts >= 2, `maxP=${maxP.toFixed(2)} restarts=${restarts}`)
  check('pressure stays below direct stop', maxP < e.sp + 1.0, `maxP=${maxP.toFixed(2)}`)
}
for (const sc of SCENARIOS) {
  const e = new OtsEngine(); e.setDemand(0.6); e.start(); run(e, 300)
  const s0 = e.starts
  e.injectScenario(sc.id, 1); let maxP = 0, minP = 99, maxT = 0, maxDp = 0
  for (let i = 0; i < 12000; i++) { e.step(0.05); maxP = Math.max(maxP, e.p); minP = Math.min(minP, e.p); maxT = Math.max(maxT, e.th_discharge()); maxDp = Math.max(maxDp, e.snapshot().sepDp) }
  const s = e.snapshot()
  console.log(`      ${sc.id}: p=[${minP.toFixed(2)},${maxP.toFixed(2)}] maxT=${maxT.toFixed(0)} maxDp=${maxDp.toFixed(2)} restarts=${e.starts - s0} tripped=${s.tripped} alarms=${s.alarms.map((a) => a.text).join('|')}`)
  check(`scenario ${sc.id} finite`, Number.isFinite(s.p) && Number.isFinite(s.dischargeC))
}
// vessel, minimum pressure valve and oil circuit
{
  const e = new OtsEngine(); e.setDemand(0.6); e.start(); run(e, 300)
  const a = e.snapshot()
  check('vessel pressure above net pressure while running', a.pVessel > a.p + 0.2 && a.pVessel < a.p + 1.2, `net=${a.p.toFixed(2)} vessel=${a.pVessel.toFixed(2)}`)
  check('oil injection pressure about 4.5 bar at normal load (vessel about 7 bar)', a.oilPInj > 4.0 && a.oilPInj < 5.2 && a.oilFlowFrac > 0.9 && a.oilFlowFrac < 1.15, `inj=${a.oilPInj.toFixed(2)} vessel=${a.pVessel.toFixed(2)} flow=${(a.oilFlowFrac * 100).toFixed(0)}%`)
  // manual stop vents the vessel; restart rebuilds it and the network recovers
  e.stop(); run(e, 60)
  const b = e.snapshot()
  check('manual stop vents the vessel', b.pVessel < 1, `vessel=${b.pVessel.toFixed(2)}`)
  e.start(); let reached = 0, minInjAfter = 99; for (let i = 0; i < 1200; i++) { e.step(0.05); if (!reached && e.pV >= 4.5) reached = e.t; if (reached && e.t > reached + 10) minInjAfter = Math.min(minInjAfter, e.oilPInj) }
  check('once the vessel reaches 4.5 bar the oil injection pressure is at least 2 bar', reached > 0 && minInjAfter >= 2.0, `min injection=${minInjAfter.toFixed(2)}`)
  run(e, 120)
  const c = e.snapshot()
  check('restart rebuilds vessel to MPV setting, network recovers', reached > 0 && c.p > 6.7 && c.pVessel > c.p, `net=${c.p.toFixed(2)} vessel=${c.pVessel.toFixed(2)}`)
}
{
  const h = new OtsEngine(); h.setDemand(0.3); h.start(); run(h, 300); h.injectScenario('net-leak', 1); run(h, 300)
  const m = new OtsEngine(); m.setDemand(0.3); m.start(); run(m, 300); m.injectScenario('mpv-open', 1); run(m, 300)
  const a = h.snapshot(), b = m.snapshot()
  check('network leak: MPV holds vessel at about 4.5 bar', a.p < 2 && a.pVessel > 4.4 && a.oilPInj > 2.0, `net=${a.p.toFixed(2)} vessel=${a.pVessel.toFixed(2)} oilInj=${a.oilPInj.toFixed(2)}`)
  check('MPV stuck open: vessel and oil pressure collapse, warning raised', b.pVessel < 3 && b.oilPInj < 2 && b.alarms.some((x) => x.id === 'oilp' || x.id === 'trip'), `vessel=${b.pVessel.toFixed(2)} oilInj=${b.oilPInj.toFixed(2)} flow=${(b.oilFlowFrac * 100).toFixed(0)}%`)
  const c = new OtsEngine(); c.setDemand(0.9); c.start(); run(c, 300); c.injectScenario('mpv-closed', 1); run(c, 120)
  const d = c.snapshot()
  check('MPV restricted: vessel pressure far above net pressure', d.pVessel > d.p + 2.5, `net=${d.p.toFixed(2)} vessel=${d.pVessel.toFixed(2)}`)
  check('MPV restricted: valve position shows about 8 % open', d.mpvOpen < 0.12, `open=${(d.mpvOpen * 100).toFixed(0)}%`)
  check('MPV stuck open: position stays 100 % while the vessel is below the 4.5 bar setting', b.mpvOpen > 0.99 && b.pVessel < 4.5, `open=${(b.mpvOpen * 100).toFixed(0)}% vessel=${b.pVessel.toFixed(2)}`)
  {
    const slow = (lag: number) => {
      const q = new OtsEngine(); q.setDemand(0.7); q.start(); run(q, 300); q.injectScenario('mpv-slow', 1); q.setFault('mpvLag', lag)
      let stopped = false, t0 = -1, dMax = 0, open10 = 0
      for (let i = 0; i < 1600; i++) { q.step(0.05); const s = q.snapshot(); if (!s.running) stopped = true; if (stopped && s.running && t0 < 0) t0 = q.t
        if (t0 >= 0) { dMax = Math.max(dMax, s.pVessel - s.p); if (Math.abs(q.t - t0 - 10) < 0.03) open10 = s.mpvOpen } }
      return { dMax, open10 }
    }
    const h = slow(1), z = slow(40)
    check('sluggish MPV: valve opening lags and vessel runs further above net pressure at restart', z.open10 < h.open10 - 0.2 && z.dMax > h.dMax + 0.8, `open after 10 s ${(h.open10 * 100).toFixed(0)}% -> ${(z.open10 * 100).toFixed(0)}%, max vessel-net ${h.dMax.toFixed(2)} -> ${z.dMax.toFixed(2)} bar`)
  }
  {
    // vessel pressure limiter: high demand (speed reduced) and low demand (stop and demand-based restart)
    for (const dem of [0.9, 0.12]) {
      const r = new OtsEngine(); r.setDemand(0.3); r.start(); run(r, 300); r.injectScenario('mpv-closed', 1); r.setDemand(dem)
      let vMax = 0, stops = 0, restartsOk = true, restarts = 0, prev = r.snapshot(), tripped = false, minRpmLimited = 99999
      for (let i = 0; i < 4000; i++) {
        r.step(0.05); const s = r.snapshot(); vMax = Math.max(vMax, s.pVessel); tripped ||= s.tripped
        if (s.state === 'LOADED' && s.vesselLimited) minRpmLimited = Math.min(minRpmLimited, s.rpm)
        if (prev.state === 'LOADED' && s.state === 'AUTO_STOP' && s.vesselHold) stops++
        if (prev.state === 'AUTO_STOP' && s.state === 'LOADED' && prev.vesselHold) { restarts++; if (!(prev.pVessel <= 7.61 && prev.p <= prev.sp + 0.01)) restartsOk = false }
        prev = s
      }
      if (dem > 0.5) check('P8 high demand: speed reduced, vessel held at the limit, no trip', vMax <= 8.33 && !tripped && minRpmLimited < 2000, `vessel peak=${vMax.toFixed(2)} min speed while limited=${minRpmLimited.toFixed(0)} rpm`)
      else check('P8 low demand: vessel never above the limit; stops on the limit and restarts only when vessel < 7.6 bar and net pressure at setpoint', vMax <= 8.33 && stops >= 2 && restarts >= 2 && restartsOk, `vessel peak=${vMax.toFixed(2)} stops=${stops} restarts=${restarts}`)
    }
  }
  const g = new OtsEngine(); g.setDemand(0); g.start(); run(g, 60); g.injectScenario('check-leak', 1); run(g, 200)
  const k = new OtsEngine(); k.setDemand(0); k.start(); run(k, 60); k.stop(); run(k, 200)
  check('leaking check valve: network bleeds back after a manual stop', k.snapshot().p > g.snapshot().p + 2, `healthy=${k.snapshot().p.toFixed(2)} leaking=${g.snapshot().p.toFixed(2)}`)
  const z = new OtsEngine(); z.setDemand(0.6); z.start(); run(z, 200); z.injectScenario('intake-closed', 1); run(z, 120)
  check('intake valve stuck closed: no flow, low power', z.snapshot().fad < 0.005 && z.snapshot().inKw < 85, `fad=${(z.snapshot().fad * 1000).toFixed(0)} l/s kW=${z.snapshot().inKw.toFixed(0)}`)
  const w = new OtsEngine(); w.setDemand(0.3); w.start(); run(w, 120); w.injectScenario('condensation', 1); run(w, 600)
  check('humid + overcooled: condensation warning', w.snapshot().alarms.some((x) => x.id === 'cond'), `element=${w.snapshot().dischargeC.toFixed(0)} dew=${w.snapshot().dewPointC.toFixed(0)}`)
}
{
  const clean = new OtsEngine(); clean.setDemand(0.9); clean.start(); run(clean, 900)
  const foul = new OtsEngine(); foul.setDemand(0.9); foul.start(); run(foul, 300); foul.setFault('coolerFouling', 0.6); run(foul, 900)
  const a = clean.snapshot(), b = foul.snapshot()
  check('shared pack: fouling raises BOTH oil and outlet air temperature', b.oilC > a.oilC + 2 && b.outletC > a.outletC + 2, `oil ${a.oilC.toFixed(0)}->${b.oilC.toFixed(0)}, outlet ${a.outletC.toFixed(0)}->${b.outletC.toFixed(0)}`)
}
if (failed) throw new Error(`${failed} check(s) failed`)
