import { useEffect, useRef, useState } from 'react'
import { OtsEngine, type Snapshot } from './simulation/engine'

export interface Trend { t: number; p: number; rpm: number; kw: number; fad: number; tEl: number; pv: number; oilP: number }

export function useSimulation() {
  const engineRef = useRef<OtsEngine>(null as unknown as OtsEngine)
  if (!engineRef.current) engineRef.current = new OtsEngine()
  const engine = engineRef.current
  const [snap, setSnap] = useState<Snapshot>(() => engine.snapshot())
  const [trend, setTrend] = useState<Trend[]>([])
  const [speed, setSpeed] = useState(1)
  const [paused, setPaused] = useState(false)
  const ctl = useRef({ speed: 1, paused: false })
  ctl.current = { speed, paused }

  useEffect(() => {
    let raf = 0, last = performance.now(), acc = 0, pub = 0, tr = 0
    const DT = 0.05
    const tick = (now: number) => {
      const wall = Math.min(0.25, (now - last) / 1000)
      last = now
      if (!ctl.current.paused) {
        acc += wall * ctl.current.speed
        let n = 0
        while (acc >= DT && n < 400) { engine.step(DT); acc -= DT; n++; tr += DT }
        if (n === 400) acc = 0
      }
      pub += wall
      if (pub >= 0.066) {
        pub = 0
        const s = engine.snapshot()
        setSnap(s)
        if (tr >= 1) {
          tr = 0
          setTrend((h) => [...h.slice(-1799), { t: s.t, p: s.p, rpm: s.rpm, kw: s.inKw, fad: s.fad * 1000, tEl: s.dischargeC, pv: s.pVessel, oilP: s.oilPInj }])
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [engine])

  return { engine, snap, trend, speed, setSpeed, paused, setPaused, clearTrend: () => setTrend([]) }
}
