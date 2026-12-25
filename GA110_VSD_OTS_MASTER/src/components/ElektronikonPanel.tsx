import type { Snapshot } from '../simulation/engine'
import { measuredSections } from '../measured'
import type { OtsEngine } from '../simulation/engine'

const Row = ({ k, v, u }: { k: string; v: string; u: string }) => (
  <div className="lcd-row"><span>{k}</span><b>{v}</b><i>{u}</i></div>
)

export default function ElektronikonPanel({ s, engine }: { s: Snapshot; engine: OtsEngine }) {
  const status = s.tripped ? 'SHUTDOWN' : s.state === 'STOPPED' ? 'STOPPED' : s.state === 'LOADED' ? 'RUNNING' : `AUTO STOP (restart in ${Math.max(0, 18 - s.autoStopS).toFixed(0)} s min.)`
  return (
    <section className="panel">
      <h2>Elektronikon</h2>
      <div className={`lcd ${s.tripped ? 'lcd-red' : s.alarms.length ? 'lcd-amber' : ''}`}>
        <div className="lcd-big">{s.p.toFixed(2)}<small> bar(e)</small></div>
        <div className="lcd-status">{status} {s.auto ? 'AUTO' : 'MANUAL'}</div>
        <Row k="Setpoint" v={s.sp.toFixed(2)} u="bar" />
        <Row k="Motor speed" v={s.rpm.toFixed(0)} u="rpm" />
        <Row k="Speed command" v={s.rpmCmd.toFixed(0)} u="rpm" />
        <Row k="Speed ceiling" v={s.rpmMaxNow.toFixed(0)} u="rpm" />
        <Row k="Vessel pressure" v={s.pVessel.toFixed(2)} u="bar" />
        <Row k="Min. press. valve" v={(s.mpvOpen * 100).toFixed(0)} u="% open" />
        <Row k="Oil p. after cooler" v={s.oilPCooler.toFixed(2)} u="bar" />
        <Row k="Oil p. after filter" v={s.oilPFilter.toFixed(2)} u="bar" />
        <Row k="Oil p. injection" v={s.oilPInj.toFixed(2)} u="bar" />
        <Row k="Oil flow" v={s.running ? (s.oilFlowFrac * 100).toFixed(0) : '--'} u="% nom." />
        <Row k="Flow (FAD)" v={(s.fad * 1000).toFixed(0)} u="l/s" />
        <Row k="Motor shaft power" v={s.shaftKw.toFixed(1)} u="kW" />
        <Row k="Total input power" v={s.inKw.toFixed(1)} u="kW" />
        <Row k="  motor + converter" v={s.motorInKw.toFixed(1)} u="kW" />
        <Row k="  dryer / fan / other" v={`${s.dryerKw.toFixed(1)} / ${s.fanKw.toFixed(1)} / ${s.otherKw.toFixed(1)}`} u="kW" />
        <Row k="Spec. energy" v={s.ser > 0 ? s.ser.toFixed(2) : '--'} u="kW/(m3/min)" />
        <Row k="Element outlet" v={s.dischargeC.toFixed(0)} u="C" />
        <Row k="Compressor outlet" v={s.running ? s.outletC.toFixed(0) : '--'} u="C" />
        <Row k="Fan (shared)" v={(s.fanFrac * 100).toFixed(0)} u="%" />
        <Row k="Oil to element" v={s.oilC.toFixed(0)} u="C" />
        <Row k="Cooler approach" v={s.running && s.thermoFrac >= 0.05 ? s.approachC.toFixed(0) : 'bypass'} u="K" />
        <Row k="Separator dP" v={s.sepDp.toFixed(2)} u="bar" />
        <Row k="Starts" v={String(s.starts)} u="" />
        <Row k="Supply" v={(s.supplyFrac * 100).toFixed(0)} u="%" />
      </div>
      <details className="measured">
        <summary>Measured data (Elektronikon menu list)</summary>
        {(() => { const d = engine.reportData(); return measuredSections(s, d.stats, d.shutdowns).map((sec) => (
          <div key={sec.title}>
            <h3>{sec.title}</h3>
            <table><tbody>{sec.rows.map((r) => (
              <tr key={r.name} className={`b-${r.basis}`} title={r.note ?? ''}>
                <td>{r.name}</td><td><b>{r.value}</b> {r.unit}</td><td>{r.basis === 'model' ? '' : r.basis === 'none' ? 'not modelled' : r.basis}</td>
              </tr>))}</tbody></table>
          </div>)) })()}
      </details>
      <div className="alarms">
        {s.alarms.length === 0 ? <span className="ok">No active warnings</span> :
          s.alarms.map((a) => <div key={a.id + a.text} className={a.level === 'SHUTDOWN' ? 'al-red' : 'al-amber'}>{a.level}: {a.text}</div>)}
      </div>
      <div className="btn-row">
        <button onClick={() => engine.start()} disabled={s.tripped}>Start</button>
        <button onClick={() => engine.stop()}>Stop</button>
        <button onClick={() => engine.ackTrip()} disabled={!s.tripped}>Reset trip</button>
        <button onClick={() => { engine.auto = !engine.auto }}>{s.auto ? 'Go manual' : 'Go auto'}</button>
      </div>
      <label className="slider">Setpoint {s.sp.toFixed(1)} bar
        <input type="range" min={4} max={8.3} step={0.1} value={s.sp} onChange={(e) => engine.setSetpoint(+e.target.value)} />
      </label>
      {!s.auto && (
        <label className="slider">Manual speed
          <input type="range" min={1000} max={3872} step={50} defaultValue={2000} onChange={(e) => { engine.rpmManual = +e.target.value }} />
        </label>
      )}
    </section>
  )
}
