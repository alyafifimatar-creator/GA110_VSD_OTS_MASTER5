import { useRef, useState } from 'react'
import ElektronikonPanel from './components/ElektronikonPanel'
import FaultInjectorPanel from './components/FaultInjectorPanel'
import PerformanceCurves from './components/PerformanceCurves'
import PidDiagramSvg from './components/PidDiagramSvg'
import Viewport3D, { type ViewMode } from './components/Viewport3D'
import ReportView, { type ReportInfo } from './components/ReportView'
import { csvCell, downloadText } from './download'
import { useSimulation } from './useSimulation'

export default function App() {
  const { engine, snap, trend, speed, setSpeed, paused, setPaused } = useSimulation()
  const [mode, setMode] = useState<ViewMode>('cutaway')
  const [selected, setSelected] = useState<string | null>(null)
  const [showReport, setShowReport] = useState(false)
  const wasPaused = useRef(false)
  const openReport = () => { wasPaused.current = paused; setPaused(true); setShowReport(true) }
  const closeReport = () => { setShowReport(false); setPaused(wasPaused.current) }
  const [info, setInfo] = useState<ReportInfo>(() => {
    try { const v = localStorage.getItem('ots-report-info'); if (v) return JSON.parse(v) as ReportInfo } catch { /* storage unavailable */ }
    return { trainee: '', trainer: '', plant: '', comments: '' }
  })
  const updateInfo = (i: ReportInfo) => { setInfo(i); try { localStorage.setItem('ots-report-info', JSON.stringify(i)) } catch { /* ignore */ } }
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  const exportTrend = () => downloadText(`ots-trend-${stamp()}.csv`,
    ['time_s,pressure_bar,speed_rpm,input_kw,fad_ls,element_c', ...trend.map((t) => [t.t.toFixed(0), t.p.toFixed(3), t.rpm.toFixed(0), t.kw.toFixed(1), t.fad.toFixed(1), t.tEl.toFixed(1)].join(','))].join('\n') + '\n')
  const exportEvents = () => downloadText(`ots-events-${stamp()}.csv`,
    ['time_s,event', ...engine.reportData(true).events.map((e) => `${Math.floor(e.t)},${csvCell(e.text)}`)].join('\n') + '\n')
  const no3d = new URLSearchParams(window.location.search).has('no3d')
  return (
    <>
    <div className="app">
      <header>
        <h1>Atlas Copco GA 110 VSD+ <span>Operator Training Simulator</span></h1>
        <div className="hdr-ctl">
          <span>t = {snap.t.toFixed(0)} s</span>
          <button onClick={openReport}>Report</button>
          <button onClick={() => setPaused(!paused)}>{paused ? 'Resume' : 'Pause'}</button>
          {[1, 5, 20].map((x) => <button key={x} className={speed === x ? 'on' : ''} onClick={() => setSpeed(x)}>{x}x</button>)}
        </div>
      </header>
      <main>
        <div className="col-l"><ElektronikonPanel s={snap} engine={engine} /><FaultInjectorPanel s={snap} engine={engine} /></div>
        <div className="col-c">
          <PidDiagramSvg s={snap} selected={selected} onSelect={setSelected} />
        </div>
        <div className="col-r">
          <PerformanceCurves s={snap} trend={trend} />
          {no3d ? <section className="panel"><p className="hint">3D viewport disabled (?no3d in the address).</p></section>
            : <Viewport3D s={snap} mode={mode} onMode={setMode} selected={selected} onSelect={setSelected} />}
        </div>
      </main>
    </div>
    {showReport && (
      <div className="report-overlay">
        <div className="report-bar no-print">
          <button onClick={() => window.print()}>Print / Save as PDF</button>
          <button onClick={exportTrend}>Download trend CSV</button>
          <button onClick={exportEvents}>Download events CSV</button>
          <button onClick={closeReport}>Close</button>
          <span>Simulation is paused while the report is open.</span>
        </div>
        <ReportView engine={engine} s={snap} trend={trend} info={info} onInfo={updateInfo} />
      </div>
    )}
    </>
  )
}
