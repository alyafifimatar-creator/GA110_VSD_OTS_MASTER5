// Elektronikon "Measured data", counters, inputs, parameters and saved data, following the menu flow of the instruction book
// (section 3.6 Control programs). Names are the Elektronikon menu names. Where the simulator has no model for a value the row
// is marked "not modelled" instead of showing an invented number.
import type { Snapshot, SessionStats } from './simulation/engine'
import { CMP, CTRL, LIMITS } from './simulation/constants'

export type Basis = 'model' | 'estimate' | 'static' | 'none'
export interface MRow { name: string; value: string; unit: string; basis: Basis; note?: string }
export interface MSection { title: string; rows: MRow[] }

const f = (x: number, d = 1) => x.toFixed(d)
const hours = (sec: number) => f(sec / 3600, 2)
const NONE = (name: string, note?: string): MRow => ({ name, value: '--', unit: '', basis: 'none', note })

export function measuredSections(s: Snapshot, st: SessionStats, shutdowns: { t: number; text: string }[]): MSection[] {
  const run = s.running
  const bands = ['1-20', '20-40', '40-60', '60-80', '80-100']
  const hh = (t: number) => `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`
  return [
    {
      title: 'Measured data: pressures, temperatures, speed',
      rows: ([
        { name: 'Compressor Outlet (pressure)', value: f(s.p, 2), unit: 'bar', basis: 'model' },
        { name: 'Compressor Speed', value: f(s.rpm, 0), unit: 'rpm', basis: 'model' },
        { name: 'Compressor Outlet (temperature)', value: run ? f(s.outletC, 0) : '--', unit: 'C', basis: 'model', note: `warning ${LIMITS.outletWarnC} / shutdown ${LIMITS.outletShutC} (provisional)` },
        { name: 'Element Outlet', value: f(s.dischargeC, 0), unit: 'C', basis: 'model', note: `warning ${LIMITS.elementWarnC} / shutdown ${LIMITS.elementShutC} (provisional)` },
        { name: 'Cooling Medium (cooling air)', value: f(s.faults.ambientC, 0), unit: 'C', basis: 'model' },
        { name: 'Ambient Air', value: f(s.faults.ambientC, 0), unit: 'C', basis: 'model' },
        { name: 'Oil Injection (oil temperature)', value: f(s.oilC, 0), unit: 'C', basis: 'model' },
        { name: 'Oil Injection (pressure at the element)', value: f(s.oilPInj, 2), unit: 'bar', basis: 'model', note: `sensor after the injection orifice to the element; about 4.5 bar at full load, 2 bar minimum (trainer); shutdown ${LIMITS.oilPressShutBar} provisional` },
        { name: 'Dp Oil Separator', value: f(s.sepDp, 2), unit: 'bar', basis: 'model', note: `warning ${LIMITS.sepDpWarnBar} / shutdown ${LIMITS.sepDpShutBar} (provisional)` },
        { name: 'Dp Air Filter', value: '0.02', unit: 'bar', basis: 'static', note: 'example value from the manual page; filter fouling not simulated' },
        { name: 'Dryer PDP', value: run ? '3' : '--', unit: 'C', basis: 'static', note: 'about 3 C pressure dew point (chapter 10)' },
        { name: 'Oil Bypass Position', value: run ? f((1 - s.thermoFrac) * 100, 0) : '--', unit: '%', basis: 'model', note: '100 % = all oil bypasses the oil cooler' },
        { name: 'Fan Speed', value: f(s.fanFrac * 100, 0), unit: '%', basis: 'model', note: 'one fan for aftercooler and oil cooler' },
      ] as MRow[]).concat([
        NONE('Refrigerant (dryer)', 'dryer refrigerant circuit not simulated'),
        NONE('Condensing Pressure', 'dryer not simulated'),
        NONE('Dp DD Filter', 'option not fitted in the model'),
        NONE('Energy Rec. Water In / Out', 'no energy recovery in the model'),
        NONE('Motor Winding 1U1 / 1V1 / 1W1', 'motor temperatures not modelled'),
        NONE('Motor Bearing D-end / ND-end', 'bearing temperatures not modelled'),
        NONE('Motor D-end / ND-end', 'not modelled'),
        NONE('Element 1 ND-end', 'not modelled'),
        NONE('Gearbox', 'not modelled'),
      ]),
    },
    {
      title: 'Simulator additions: vessel and oil circuit (not on the Elektronikon menu list)',
      rows: [
        { name: 'Motor shaft power', value: f(s.shaftKw, 1), unit: 'kW', basis: 'model', note: 'nominal motor power 110 kW' },
        { name: 'Total input power', value: f(s.inKw, 1), unit: 'kW', basis: 'model', note: 'motor + converter + dryer + fan + other' },
        { name: 'Dryer / fan / other power', value: `${f(s.dryerKw, 1)} / ${f(s.fanKw, 1)} / ${f(s.otherKw, 1)}`, unit: 'kW', basis: 'estimate', note: 'split of the 20.4 kW auxiliary load at the rated point is an assumption' },
        { name: 'Vessel pressure', value: f(s.pVessel, 2), unit: 'bar', basis: 'model', note: `minimum pressure valve setting 4.5 bar; limit ${CMP.vesselLimitBar} bar` },
        { name: 'Minimum pressure valve opening', value: f(s.mpvOpen * 100, 0), unit: '%', basis: 'model' },
        { name: 'Oil pressure after oil cooler', value: f(s.oilPCooler, 2), unit: 'bar', basis: 'model' },
        { name: 'Oil pressure after oil filter', value: f(s.oilPFilter, 2), unit: 'bar', basis: 'model' },
        { name: 'Oil flow', value: run ? f(s.oilFlowFrac * 100, 0) : '--', unit: '% of nominal', basis: 'model' },
        { name: 'Thermostatic valve K opening', value: f(s.kOpen * 100, 0), unit: '%', basis: 'estimate', note: 'opening temperatures are provisional' },
        { name: 'Dew point of vessel air', value: f(s.dewPointC, 0), unit: 'C', basis: 'model' },
      ],
    },
    {
      title: 'Counters',
      rows: [
        { name: 'Running Hours', value: hours(st.runS), unit: 'h', basis: 'model' },
        { name: 'Motor Starts', value: String(s.starts), unit: '', basis: 'model', note: 'includes automatic restarts' },
        { name: 'Module Hours', value: hours(st.simS), unit: 'h', basis: 'model', note: 'simulated time since reset' },
        { name: 'Accumulated Volume', value: f(st.airM3, 0), unit: 'm3', basis: 'model' },
        ...bands.map((b, i): MRow => ({ name: `VSD ${b}% RPM`, value: hours(st.bandS[i]), unit: 'h', basis: 'model', note: 'hours run in this band of maximum speed' })),
      ],
    },
    {
      title: 'Inputs and protections (digital)',
      rows: ['Emergency Stop', 'Remote Start/Stop', 'Remote Load/Unload', 'Overload Motor', 'Aux. Equipment Overload', 'Electr. Condensate Drain', 'High Pressure Dryer', 'Overload Dryer Fan', 'Condensate Drain Dryer']
        .map((n): MRow => ({ name: n, value: 'OK', unit: '', basis: 'static', note: 'not simulated' })),
    },
    {
      title: 'Parameters (Elektronikon menu "Modify parameters")',
      rows: [
        { name: 'Setpoint 1', value: f(s.sp, 1), unit: 'bar', basis: 'model' },
        NONE('Setpoint 2', 'second setpoint not modelled'),
        { name: 'Indirect Stop Level 1', value: f(CTRL.indirectStopBar, 1), unit: 'bar', basis: 'static' },
        { name: 'Direct Stop Level 1', value: f(CTRL.directStopBar, 1), unit: 'bar', basis: 'static' },
        { name: 'Minimum Speed', value: f(CMP.rpmMin, 0), unit: 'rpm', basis: 'estimate', note: 'estimate from the FAD range: read it on the machine' },
        { name: 'Minimum Stop Time', value: String(CTRL.minStopS), unit: 's', basis: 'estimate', note: 'older-manual value; the menu example page shows 5 s' },
        { name: 'Permissive Start Time', value: String(CTRL.restartDelayS), unit: 's', basis: 'estimate', note: 'the menu example page shows 0 s' },
        NONE('Proportional Band / Integration Time', 'the simulator uses its own tuned PID gains'),
        NONE('Maximum RPM Reduction', 'not modelled'),
      ],
    },
    {
      title: 'Saved data: last shutdowns',
      rows: [0, 1, 2].map((i): MRow => shutdowns[i]
        ? { name: `Last Shutdown ${i + 1}`, value: shutdowns[i].text, unit: `at ${hh(shutdowns[i].t)}`, basis: 'model' }
        : { name: `Last Shutdown ${i + 1}`, value: '--', unit: '', basis: 'none', note: 'none recorded' }),
    },
  ]
}
