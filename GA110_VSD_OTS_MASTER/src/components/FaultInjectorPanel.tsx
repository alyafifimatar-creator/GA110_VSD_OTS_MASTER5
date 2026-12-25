import { useState } from 'react'
import type { OtsEngine, Snapshot } from '../simulation/engine'
import { SCENARIOS } from '../scenarios'

export default function FaultInjectorPanel({ engine, s }: { engine: OtsEngine; s: Snapshot }) {
  const [intensity, setIntensity] = useState(1)
  const [hints, setHints] = useState(false)
  const active = SCENARIOS.find((x) => x.id === s.scenarioId)
  return (
    <section className="panel">
      <h2>Fault drills</h2>
      <label className="slider">Plant demand {(s.demandFrac * 100).toFixed(0)}% of max FAD (active from first start)
        <input type="range" min={0} max={1} step={0.01} value={s.demandFrac} onChange={(e) => engine.setDemand(+e.target.value)} />
      </label>
      <label className="slider">Intensity {intensity.toFixed(2)}
        <input type="range" min={0.2} max={1} step={0.05} value={intensity} onChange={(e) => setIntensity(+e.target.value)} />
      </label>
      <ol className="scen">
        {SCENARIOS.map((sc) => (
          <li key={sc.id} className={sc.id === s.scenarioId ? 'on' : ''}>
            <button onClick={() => engine.injectScenario(sc.id, intensity)}>
              <span className="pri">P{sc.priority}</span> {sc.title}
            </button>
          </li>
        ))}
      </ol>
      <div className="btn-row">
        <button onClick={() => engine.clearFaults()}>Clear faults</button>
        <button onClick={() => engine.reset()}>Reset plant</button>
        <button onClick={() => setHints((h) => !h)}>{hints ? 'Hide hints' : 'Show hints'}</button>
      </div>
      {active && (
        <div className="brief">
          <b>{active.title}</b> <em>({active.loop})</em>
          <p>{active.brief}</p>
          <p><b>Objectives:</b></p>
          <ul>{active.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
          {hints && (<>
            <p><b>Expected symptoms:</b></p>
            <ul>{active.symptoms.map((o) => <li key={o}>{o}</li>)}</ul>
            <p><b>Recovery actions:</b></p>
            <ul>{active.recovery.map((o) => <li key={o}>{o}</li>)}</ul>
          </>)}
        </div>
      )}
    </section>
  )
}
