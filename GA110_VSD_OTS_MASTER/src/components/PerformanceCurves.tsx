import { CMP } from '../simulation/constants'
import { fadM3s, ser, shaftKw, totalInputKw } from '../simulation/compressor'
import { AUX } from '../simulation/constants'
import type { Snapshot } from '../simulation/engine'
import type { Trend } from '../useSimulation'

export interface Series { name: string; color: string; pts: [number, number][] }
const W = 300, H = 130, M = { l: 38, r: 8, t: 14, b: 22 }

export interface Ref { y: number; label: string; color?: string }
export interface Mark { x: number; label: string }

export function Chart({ title, xl, yl, series, marker, refs, marks }: {
  title: string; xl: string; yl: string; series: Series[]; marker?: [number, number]; refs?: Ref[]; marks?: Mark[]
}) {
  const all = series.flatMap((s) => s.pts)
  const xs = all.map((p) => p[0]), ys = [...all.map((p) => p[1]), ...(refs ?? []).map((r) => r.y)]
  const x0 = Math.min(...xs), x1 = Math.max(...xs)
  let y0 = Math.min(...ys), y1 = Math.max(...ys)
  if (y1 - y0 < 1e-9) { y0 -= 1; y1 += 1 }
  const sx = (x: number) => M.l + ((x - x0) / (x1 - x0 || 1)) * (W - M.l - M.r)
  const sy = (y: number) => H - M.b - ((y - y0) / (y1 - y0)) * (H - M.t - M.b)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={title}>
      <text x={M.l} y={10} className="ct">{title}</text>
      <line x1={M.l} y1={H - M.b} x2={W - M.r} y2={H - M.b} className="ax" />
      <line x1={M.l} y1={M.t} x2={M.l} y2={H - M.b} className="ax" />
      <text x={M.l - 4} y={M.t + 4} className="tk" textAnchor="end">{y1.toFixed(y1 > 20 ? 0 : 2)}</text>
      <text x={M.l - 4} y={H - M.b} className="tk" textAnchor="end">{y0.toFixed(y0 > 20 ? 0 : 2)}</text>
      <text x={M.l} y={H - 8} className="tk">{x0.toFixed(0)}</text>
      <text x={W - M.r} y={H - 8} className="tk" textAnchor="end">{x1.toFixed(0)} {xl}</text>
      <text x={W - M.r} y={10} className="tk" textAnchor="end">{yl}</text>
      {(refs ?? []).map((r) => (
        <g key={r.label}>
          <line x1={M.l} x2={W - M.r} y1={sy(r.y)} y2={sy(r.y)} stroke={r.color ?? '#888'} strokeWidth={1} strokeDasharray="4 3" />
          <text x={M.l + 3} y={sy(r.y) + 9} className="tk" fill={r.color ?? '#888'}>{r.label}</text>
        </g>
      ))}
      {(marks ?? []).filter((m) => m.x >= x0 && m.x <= x1).map((m, i) => (
        <g key={i}>
          <line x1={sx(m.x)} x2={sx(m.x)} y1={M.t} y2={H - M.b} stroke="#c47a00" strokeWidth={1} strokeDasharray="2 3" />
          <text x={sx(m.x) + 2} y={H - M.b - 3} className="tk" fill="#c47a00">{m.label}</text>
        </g>
      ))}
      {series.map((s) => (
        <polyline key={s.name} fill="none" stroke={s.color} strokeWidth={1.5}
          points={s.pts.map(([x, y]) => `${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(' ')}>
          <title>{s.name}</title>
        </polyline>
      ))}
      {marker && marker[0] >= x0 && marker[0] <= x1 && <circle cx={sx(marker[0])} cy={sy(marker[1])} r={4} className="mk" />}
    </svg>
  )
}

const RPMS = Array.from({ length: 25 }, (_, i) => CMP.rpmMin + ((CMP.rpmMax - CMP.rpmMin) * i) / 24)
const PRESS = [{ p: 5, c: '#5fb4ff' }, { p: 7, c: '#7dff9b' }, { p: 8.3, c: '#ffb454' }]

export default function PerformanceCurves({ s, trend }: { s: Snapshot; trend: Trend[] }) {
  const curve = (f: (r: number, p: number) => number): Series[] =>
    PRESS.map(({ p, c }) => ({ name: `${p} bar`, color: c, pts: RPMS.map((r) => [r, f(r, p)] as [number, number]) }))
  const run = s.running
  return (
    <section className="panel">
      <h2>Performance curves <small>(markers = operating point; lines 5 / 7 / 9 bar)</small></h2>
      <Chart title="FAD vs speed" xl="rpm" yl="l/s" series={curve((r, p) => fadM3s(r, p) * 1000)} marker={run ? [s.rpm, s.fad * 1000 || fadM3s(s.rpm, s.p) * 1000] : undefined} />
      <Chart title="Total input power vs speed (shaft 110 kW max)" xl="rpm" yl="kW" series={curve((r, p) => totalInputKw(shaftKw(r, p), AUX.fanRefFrac, true))} marker={run ? [s.rpm, s.inKw] : undefined} />
      <Chart title="Specific energy (SER) vs speed" xl="rpm" yl="kW/(m3/min)" series={curve((r, p) => ser(totalInputKw(shaftKw(r, p), AUX.fanRefFrac, true), fadM3s(r, p)))}
        marker={run && s.ser > 0 ? [s.rpm, s.ser] : undefined} />
      {trend.length > 2 && (
        <Chart title="Trend: net pressure (last 4 min)" xl="s" yl="bar" series={[{ name: 'p', color: '#7dff9b', pts: trend.slice(-240).map((t) => [t.t, t.p]) }]} />
      )}
    </section>
  )
}
