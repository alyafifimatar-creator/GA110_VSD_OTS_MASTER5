import { Chart } from './PerformanceCurves'
import type { ChangeEvent } from 'react'
import type { OtsEngine, Snapshot } from '../simulation/engine'
import type { Trend } from '../useSimulation'
import { CMP, CTRL, LIMITS, OIL } from '../simulation/constants'
import { byId } from '../scenarios'
import { measuredSections } from '../measured'

const f = (x: number, d = 1) => x.toFixed(d)
const hms = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function Table({ rows, head }: { rows: (string | number)[][]; head?: string[] }) {
  return (
    <table className="rt">
      {head && <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>}
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
    </table>
  )
}

export interface ReportInfo { trainee: string; trainer: string; plant: string; comments: string }

function Field({ label, value, onChange, area }: { label: string; value: string; onChange: (v: string) => void; area?: boolean }) {
  return (
    <div className={`rfield ${area ? 'rwide' : ''}`}>
      <span className="rlabel">{label}</span>
      {area
        ? <textarea className="no-print" rows={4} value={value} onChange={(e: ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)} />
        : <input className="no-print" value={value} onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)} />}
      <span className="only-print rval">{value || '\u00a0'}</span>
    </div>
  )
}

export default function ReportView({ engine, s, trend, info, onInfo }: { engine: OtsEngine; s: Snapshot; trend: Trend[]; info: ReportInfo; onInfo: (i: ReportInfo) => void }) {
  const { stats: S, events, serAvg } = engine.reportData()
  const sc = s.scenarioId ? byId(s.scenarioId) : undefined
  const state = s.tripped ? 'SHUTDOWN' : s.state === 'LOADED' ? 'RUNNING' : s.state === 'AUTO_STOP' ? 'AUTO STOP' : 'STOPPED'
  const ink = { p: '#0a6b2a', rpm: '#0b4f9c', kw: '#b3480c', fad: '#5b2d91', t: '#a31515' }
  const marks = engine.reportData(true).events.filter((e) => e.text.startsWith('Drill injected') || e.text === 'Start command').map((e) => ({ x: e.t, label: e.text.startsWith('Drill') ? 'drill' : 'start' }))
  const pick = (k: keyof Trend) => trend.map((t) => [t.t, t[k]] as [number, number])
  return (
    <div className="report">
      <h1>GA 110 VSD+ Operator Training Simulator: session report</h1>
      <p className="rmeta">Generated {new Date().toLocaleString()} &nbsp;|&nbsp; Simulation time {hms(s.t)} &nbsp;|&nbsp; Machine model: GA 110 VSD+, 50 Hz, 8.5 bar, Full-Feature, air-cooled</p>

      <h2>Session details</h2>
      <div className="rfields">
        <Field label="Trainee" value={info.trainee} onChange={(v) => onInfo({ ...info, trainee: v })} />
        <Field label="Trainer" value={info.trainer} onChange={(v) => onInfo({ ...info, trainer: v })} />
        <Field label="Plant / unit" value={info.plant} onChange={(v) => onInfo({ ...info, plant: v })} />
        <Field label="Date" value={new Date().toLocaleDateString()} onChange={() => undefined} />
        <Field area label="Comments" value={info.comments} onChange={(v) => onInfo({ ...info, comments: v })} />
      </div>

      <h2>1. Status at report time</h2>
      <Table head={['Parameter', 'Value', 'Parameter', 'Value']} rows={[
        ['State', state, 'Net pressure', `${f(s.p, 2)} bar(e)`],
        ['Setpoint', `${f(s.sp, 2)} bar(e)`, 'Plant demand', `${f(s.demandFrac * 100, 0)} % of max FAD`],
        ['Motor speed', `${f(s.rpm, 0)} rpm`, 'Speed ceiling now', `${f(s.rpmMaxNow, 0)} rpm`],
        ['Delivered flow (FAD)', `${f(s.fad * 1000, 0)} l/s`, 'Total input power', `${f(s.inKw)} kW (motor shaft ${f(s.shaftKw)} kW; dryer ${f(s.dryerKw)}, fan ${f(s.fanKw)}, other ${f(s.otherKw)})`],
        ['Specific energy', s.ser > 0 ? `${f(s.ser, 2)} kW/(m3/min)` : 'n/a (stopped)', 'Supply voltage', `${f(s.supplyFrac * 100, 0)} %`],
        ['Element outlet temp.', s.running ? `${f(s.dischargeC, 0)} C` : `${f(s.dischargeC, 0)} C (cooling down)`, 'Oil temperature', `${f(s.oilC, 0)} C`],
        ['Cooler approach', s.running && s.thermoFrac >= 0.05 ? `${f(s.approachC, 0)} K` : 'bypass', 'Oil through cooler', s.running ? `${f(s.thermoFrac * 100, 0)} %` : 'n/a (stopped)'],
        ['Separator delta-P', `${f(s.sepDp, 2)} bar`, 'Shared cooler fan', `${f(s.fanFrac * 100, 0)} %`],
        ['Compressor outlet temp.', s.running ? `${f(s.outletC, 0)} C` : 'n/a (stopped)', 'Outlet limits (warn / shutdown)', `${LIMITS.outletWarnC} / ${LIMITS.outletShutC} C`],
        ['Air intake valve', `${f(s.inletPos * 100, 0)} %`, 'Ambient temperature', `${f(s.faults.ambientC, 0)} C`],
        ['Vessel pressure', `${f(s.pVessel, 2)} bar(e)`, 'Minimum pressure valve', `${f(s.mpvOpen * 100, 0)} % open (setting ${CMP.mpvOpenBar} bar)`],
        ['Oil pressure after cooler', `${f(s.oilPCooler, 2)} bar`, 'Oil pressure after filter', `${f(s.oilPFilter, 2)} bar`],
        ['Oil injection pressure (element)', `${f(s.oilPInj, 2)} bar (minimum 2 bar)`, 'Oil flow', s.running ? `${f(s.oilFlowFrac * 100, 0)} % of nominal` : 'n/a (stopped)'],
        ['Dew point of vessel air', `${f(s.dewPointC, 0)} C`, 'Thermostatic valve K opening', `${f(s.kOpen * 100, 0)} %`],
      ]} />

      <h2>2. Alarms</h2>
      {s.alarms.length === 0 ? <p>No active warnings or shutdowns.</p> :
        <Table head={['Level', 'Message']} rows={s.alarms.map((a) => [a.level, a.text])} />}

      <h2>3. Session statistics</h2>
      <Table head={['Item', 'Value', 'Item', 'Value']} rows={[
        ['Running time', hms(S.runS), 'Starts (incl. automatic restarts)', s.starts],
        ['Energy used', `${f(S.energyKwh, 2)} kWh`, 'Air delivered (FAD basis)', `${f(S.airM3, 0)} m3`],
        ['Average specific energy', serAvg > 0 ? `${f(serAvg, 2)} kW/(m3/min)` : 'n/a', 'Peak input power', `${f(S.maxInKw)} kW`],
        ['Net pressure min / max', S.runS > 0 ? `${f(S.minP, 2)} / ${f(S.maxP, 2)} bar` : 'n/a', 'Peak motor speed', `${f(S.maxRpm, 0)} rpm`],
        ['Peak element outlet temp.', `${f(S.maxElemC, 0)} C`, 'Peak cooler approach', S.maxApproachC > 0 ? `${f(S.maxApproachC, 0)} K` : 'n/a'],
        ['Peak separator delta-P', `${f(S.maxSepDp, 2)} bar`, 'Alarm limits (element / separator)', `${LIMITS.elementWarnC}/${LIMITS.elementShutC} C, ${LIMITS.sepDpWarnBar}/${LIMITS.sepDpShutBar} bar`],
      ]} />

      <h2>4. Fault drill</h2>
      {sc ? (<>
        <p><b>P{sc.priority}: {sc.title}</b> ({sc.loop})</p>
        <p>{sc.brief}</p>
        <p><b>Objectives</b></p><ul>{sc.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
        <p><b>Expected symptoms</b></p><ul>{sc.symptoms.map((o) => <li key={o}>{o}</li>)}</ul>
        <p><b>Recovery actions</b></p><ul>{sc.recovery.map((o) => <li key={o}>{o}</li>)}</ul>
        <p>Fault values now: valve lag x{f(s.faults.valveLag)}, supply dip {f(s.faults.supplyDip * 100, 0)} %, ambient {f(s.faults.ambientC, 0)} C, cooler fouling {f(s.faults.coolerFouling * 100, 0)} %, separator clogging {f(s.faults.sepClog * 100, 0)} %, network leak {f(s.faults.netLeak, 1)} x max FAD, minimum pressure valve {s.faults.mpvStuckOpen > 0.5 ? 'stuck open' : s.faults.mpvRestrict > 0 ? `restricted ${f(s.faults.mpvRestrict * 100, 0)} %` : s.faults.mpvLag > 1 ? `sluggish x${f(s.faults.mpvLag, 0)}` : 'normal'}, check valve leak {f(s.faults.checkLeak * 100, 0)} %, air intake valve {s.faults.intakeStuckOpen > 0.5 ? 'stuck open' : s.faults.intakeStuckClosed > 0.5 ? 'stuck closed' : s.faults.valveLag > 1 ? 'sluggish' : 'normal'}.</p>
      </>) : <p>No drill active.</p>}

      <h2>5. Event log (latest {events.length})</h2>
      {events.length === 0 ? <p>No events.</p> : <Table head={['Sim time', 'Event']} rows={events.map((e) => [hms(e.t), e.text])} />}

      <h2>6. Trends</h2>
      {trend.length < 3 ? <p>Not enough data yet (run the simulator for at least a few seconds).</p> : (
        <div className="rcharts">
          <Chart title="Net pressure (green) and vessel pressure (blue)" xl="s" yl="bar" series={[{ name: 'net', color: ink.p, pts: pick('p') }, { name: 'vessel', color: ink.rpm, pts: pick('pv') }]}
            refs={[{ y: s.sp, label: 'setpoint', color: '#0b4f9c' }, { y: s.sp + CTRL.indirectStopBar, label: 'indirect stop', color: '#a31515' }, { y: CMP.mpvOpenBar, label: 'MPV setting 4.5 bar', color: '#7a5c00' }]} marks={marks} />
          <Chart title="Oil injection pressure at the element" xl="s" yl="bar" series={[{ name: 'oil', color: ink.kw, pts: pick('oilP') }]} refs={[{ y: LIMITS.oilPressWarnBar, label: 'minimum 2 bar', color: '#a31515' }]} />
          <Chart title="Motor speed" xl="s" yl="rpm" series={[{ name: 'rpm', color: ink.rpm, pts: pick('rpm') }]} />
          <Chart title="Total input power" xl="s" yl="kW" series={[{ name: 'kW', color: ink.kw, pts: pick('kw') }]} />
          <Chart title="Flow (FAD)" xl="s" yl="l/s" series={[{ name: 'fad', color: ink.fad, pts: pick('fad') }]} />
          <Chart title="Element outlet temperature" xl="s" yl="C" series={[{ name: 'T', color: ink.t, pts: pick('tEl') }]} />
        </div>)}
      {trend.length >= 3 && <p className="rnote">Pressure chart: dashed lines = current setpoint and indirect stop level; dotted vertical lines = start command and drill injection.</p>}

      <h2>7. Elektronikon measured data</h2>
      {measuredSections(s, S, engine.reportData().shutdowns).map((sec) => (
        <div key={sec.title}>
          <p><b>{sec.title}</b></p>
          <Table head={['Name', 'Value', 'Basis / note']} rows={sec.rows.map((r) => [r.name, `${r.value} ${r.unit}`.trim(), r.basis === 'model' ? (r.note ?? '') : `${r.basis === 'none' ? 'not modelled' : r.basis}${r.note ? ': ' + r.note : ''}`])} />
        </div>))}

      <h2>8. Machine data and model basis</h2>
      <Table head={['Item', 'Value', 'Source / status']} rows={[
        ['Rotors', '4 male : 6 female lobes, centre distance 140 mm (generated profile)', 'Educational profile, not the Atlas Copco profile'],
        ['Effective working pressure', '7 bar(g), maximum 8.3 bar(g)', 'Instruction book 10.6'],
        ['Motor speed at 7 bar(g)', `${CMP.rpmMax} rpm`, 'Instruction book 10.6'],
        ['Total input power at max speed', `${CMP.inputKwAtMax} kW`, 'Instruction book 10.6 (motor, converter, dryer, fan and other loads)'],
        ['Motor shaft power at max speed', `${CMP.ratedKw} kW`, 'Nominal motor power (leaflet); the model is calibrated to it'],
        ['Dryer / fan / other loads at the rated point', '7.0 / 10.0 / 3.4 kW', 'ASSUMED split of the 20.4 kW difference; motor + converter efficiency 0.95 (assumed)'],
        ['Vessel pressure limit', `${CMP.vesselLimitBar} bar`, 'Speed is reduced near the limit; the compressor stops when the vessel would pass it and restarts when the vessel is below 7.6 bar and the network needs air'],
        ['FAD at 7 bar(g)', '101 to 390 l/s (6.1 to 23.4 m3/min)', 'GA 110-160 VSD+ leaflet'],
        ['Minimum motor speed', `about ${CMP.rpmMin} rpm`, 'ESTIMATE from FAD range: verify on the Elektronikon'],
        ['Indirect / direct stop above setpoint', `${CTRL.indirectStopBar} / ${CTRL.directStopBar} bar`, 'Regulating system section (typical)'],
        ['Minimum stop time / restart delay', `${CTRL.minStopS} s / ${CTRL.restartDelayS} s`, 'Older GA VSD manual: provisional'],
        ['Element outlet warning / shutdown', `${LIMITS.elementWarnC} / ${LIMITS.elementShutC} C`, 'Older GA VSD manual: provisional'],
        ['Separator delta-P warning / shutdown', `${LIMITS.sepDpWarnBar} / ${LIMITS.sepDpShutBar} bar`, 'Older GA VSD manual: provisional'],
        ['Safety valve', `${LIMITS.safetyValveBar} bar`, 'Instruction book 10.4'],
        ['Minimum pressure valve opening', `${CMP.mpvOpenBar} bar`, 'Set by the pressure regulator (confirmed by the trainer)'],
        ['Oil injection pressure warning / shutdown', `${LIMITS.oilPressWarnBar} / ${LIMITS.oilPressShutBar} bar`, '2 bar minimum from the trainer; shutdown level PROVISIONAL'],
        ['Thermostatic valve K opens', `${OIL.kOpenC} to ${OIL.kFullC} C element outlet`, 'PROVISIONAL'],
        ['Ambient limit', `${LIMITS.ambientMaxC} C`, 'Instruction book 10.3 (50 C high-ambient Pack)'],
      ]} />
      <p className="rnote">Training simulator report. Thermal, receiver and controller-tuning parameters are modelled estimates, not measured machine data. Do not use for operating decisions on a real compressor.</p>
    </div>
  )
}
