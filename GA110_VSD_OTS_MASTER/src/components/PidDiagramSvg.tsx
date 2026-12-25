import type { Snapshot } from '../simulation/engine'

// Layout follows the Atlas Copco GA flow drawing for the GA 110-160 VSD+ AC FF (air-cooled Full-Feature).
// Letters A..Y follow the legend of that drawing ("Flow diagrams GA", GA 90+-160 VSD+). The aftercooler (P) and the
// oil cooler (O) are ONE cooler pack cooled by ONE variable-speed fan.

const f0 = (x: number) => x.toFixed(0), f1 = (x: number) => x.toFixed(1), f2 = (x: number) => x.toFixed(2)
const C = { air0: '#6cc4f5', air: '#1fa5a5', dry: '#d9eefb', mix: '#8cc63f', oil: '#f5b800', sig: '#7dff9b' }

export const LEGEND: [string, string][] = [
  ['A', 'Air inlet'], ['B', 'Intake filter'], ['C', 'Air intake valve (load-unload)'], ['D', 'Motor'], ['E', 'Compression element'],
  ['F', 'Blow-off silencer'], ['G', 'Solenoid valve: load/unload (left) and blow-off (right)'], ['H', 'Air/oil separator vessel'], ['I', 'Thermostatic bypass valve'],
  ['J', 'Oil filter: large one feeds element and motor, small fine filter feeds the bearings'], ['K', 'Thermostatic valve'], ['L', 'Safety valve'], ['M', 'Pressure regulator'], ['N', 'Minimum pressure valve'],
  ['O', 'Oil cooler'], ['P', 'After cooler'], ['Q', 'Water separator (with condensate drain)'], ['R', 'Refrigerant compressor (dryer)'], ['S', 'Condenser (dryer)'],
  ['T', 'Liquid refrigerant dryer/filter'], ['U', 'Thermostatic expansion valve'], ['V', 'Dryer heat exchanger'], ['W', 'Hot gas bypass valve'], ['X', 'Accumulator'], ['Y', 'Air out'],
]

interface Detail { title: string; role: string; live: (s: Snapshot) => [string, string][]; watch: string[] }

/** 3D part names and aliases -> diagram node ids */
const ALIAS: Record<string, string> = {
  Rotor_Male: 'airend', Rotor_Female: 'airend', Housing_Outer: 'airend', Housing_Cutaway: 'airend',
  Bearing_End_Frames: 'motor', Cooling_Fan: 'fan',
}
const nodeIdFor = (sel: string) => ALIAS[sel] ?? sel

const DETAILS: Record<string, Detail> = {
  filter: { title: 'B  Intake filter', role: 'Cleans the intake air before the air intake valve. A clogged filter lowers suction pressure and flow.', live: () => [['Normal pressure drop', 'below 0.05 bar']], watch: ['Filter fouling is not simulated as a fault in this version'] },
  inlet: { title: 'C  Air intake valve (the load-unload valve)', role: 'Opens when the compressor runs and closes when it stops. A slow valve starves the element right after a (re)start while the PID demands speed.',
    live: (s) => [['Position', `${f0(s.inletPos * 100)} %`], ['State', s.state], ['Valve lag factor', `x${f1(s.faults.valveLag)}`]],
    watch: ['Drill P1: sluggish, pressure sags after a restart', 'Drill P11: stuck open, vessel pressure leaks away through the element during stops', 'Drill P12: stuck closed, no air is drawn in', 'Normal lag factor is x1.0'] },
  airend: { title: 'E  Compression element, 4 male : 6 female lobes', role: 'Compresses air with oil injection. The female rotor turns at 4/6 of male speed in the opposite direction. Delivered flow is proportional to speed. Compressed air and oil leave through a non-return (check) valve to the separator vessel.',
    live: (s) => [['Male rotor speed', `${f0(s.rpm)} rpm`], ['Female rotor speed', `${f0((s.rpm * 4) / 6)} rpm`], ['Flow (FAD)', `${f0(s.fad * 1000)} l/s`], ['Element outlet', `${f0(s.dischargeC)} C`]],
    watch: ['Element outlet warning 114 C, shutdown 120 C (provisional)', 'Flow falls if the speed ceiling is lowered by low supply voltage or high pressure'] },
  motor: { title: 'D  Motor + VSD converter', role: 'Drives the male rotor. Speed follows the pressure PID between about 1000 and 3872 rpm. The motor is cooled by oil flowing through its cooling channels (per the manual).',
    live: (s) => [['Motor shaft power', `${f1(s.shaftKw)} kW (nominal 110 kW)`], ['Total input power', `${f1(s.inKw)} kW`], ['Speed / command', `${f0(s.rpm)} / ${f0(s.rpmCmd)} rpm`], ['Speed ceiling', `${f0(s.rpmMaxNow)} rpm`], ['Supply', `${f0(s.supplyFrac * 100)} %`], ['Specific energy', s.ser > 0 ? `${f2(s.ser)} kW/(m3/min)` : '--']],
    watch: ['Drill P3: speed ceiling falls with supply voltage, trip below 80 %', 'High specific energy at low flow means part-load inefficiency'] },
  coupling: { title: 'Rotating coupling, motor to compression element', role: 'Connects the motor shaft to the male rotor, so both turn at the same speed. The female rotor is driven by the male rotor at 4/6 of that speed in the opposite direction. The striped sleeve turns faster as the speed rises (slow-motion drawing).',
    live: (s) => [['Speed (motor = male rotor)', `${f0(s.rpm)} rpm`], ['Shaft power', `${f1(s.shaftKw)} kW`], ['Shaft torque', s.rpm > 1 ? `${f0((s.shaftKw * 1000) / ((s.rpm * 2 * Math.PI) / 60))} N m` : '--'], ['Female rotor speed', `${f0((s.rpm * 4) / 6)} rpm`]],
    watch: ['Coupling wear or misalignment is not simulated as a fault in this version', 'Torque follows the airend load: it rises with pressure and falls when the compressor runs unloaded'] },
  nrv: { title: 'Check valve (CV) / non-return valve, element to separator', role: 'Prevents blow-back of compressed air and oil into the element when the compressor stops. It is named in the instruction book (CV) and the leaflet text, but it has no letter in the VSD+ drawing legend.', live: () => [['Modelled', 'static (no fault)']], watch: ['Not simulated as a fault in this version'] },
  sep: { title: 'H  Air/oil separator vessel (receiver, AR)', role: 'Most oil is removed centrifugally in the vessel and almost all the rest by the separator element. The sump is the oil tank. Vessel air pressure pushes the oil from the bottom of the vessel through the oil circuit to the motor (cooling), the element (sealing, cooling, lubrication) and the bearings (lubrication). Delta-P across the separator element rises as it clogs or as flow rises.',
    live: (s) => [['Vessel pressure', `${f2(s.pVessel)} bar`], ['Net pressure', `${f2(s.p)} bar`], ['Separator delta-P', `${f2(s.sepDp)} bar`], ['Oil pressure after filter', `${f2(s.oilPFilter)} bar`], ['Oil injection pressure', `${f2(s.oilPInj)} bar`]],
    watch: ['Drill P5: delta-P climbs, specific energy creeps up (the element works against vessel pressure plus delta-P)', 'Vessel pressure must stay at or above the minimum pressure valve setting (4.5 bar) while running', 'After a manual stop the vessel is vented; after an automatic stop it stays pressurised'] },
  safety: { title: 'L  Safety valve', role: 'Opens if vessel pressure exceeds its setting (12 bar per the instruction book, section 10.4).', live: (s) => [['Net pressure', `${f2(s.p)} bar`], ['Opens at', '12 bar']], watch: ['The model trips the compressor above 12 bar on net pressure'] },
  mpv: { title: 'N  Minimum pressure valve (MPV), with built-in check valve', role: 'Critical valve. It stays shut until the vessel pressure reaches its setting (4.5 bar, set by the pressure regulator M). That keeps the vessel pressurised whatever the network pressure, so oil is always pushed to the motor, element and bearings. Its built-in check valve stops network air flowing back into the vessel. Because all oil injection points lead to the suction side, the oil flows through the pressure difference between the vessel (about 7 bar at full load) and the injection point (about 4.5 bar); holding the vessel at 4.5 bar or more keeps the injection pressure at 2 bar or more for proper lubrication at start-up.',
    live: (s) => [['Opening', `${f0(s.mpvOpen * 100)} %`], ['Vessel pressure', `${f2(s.pVessel)} bar`], ['Net pressure', `${f2(s.p)} bar`], ['Setting', '4.5 bar']],
    watch: ['Drill P6: a burst pipe collapses the network but the valve holds the vessel at about 4.5 bar', 'Drill P7: stuck open, vessel pressure follows the network and oil pressure and flow collapse', 'Drill P8: stuck closed or restricted, the opening shows only about 8 % and vessel pressure climbs to about 11 bar', 'Drill P9: sluggish, the opening follows the vessel pressure 40x slower after a restart. Drill P10: leaking check valve, network bleeds back after a stop'] },
  regulator: { title: 'M  Pressure regulator', role: 'Controls the setting of the minimum pressure valve (confirmed by the trainer). A line from the separator vessel passes through it to the valve.', live: (s) => [['Valve setting', '4.5 bar'], ['Vessel pressure', `${f2(s.pVessel)} bar`]], watch: ['A wrong regulator setting would shift the minimum vessel pressure: not simulated as a separate fault'] },
  yload: { title: 'G  Solenoid valve: load / unload', role: 'The left solenoid valve on the control line (confirmed by the trainer). It controls the load-unload action of the air intake valve (C).',
    live: (s) => [['Solenoid', s.state === 'LOADED' ? 'energised (green)' : 'de-energised'], ['Compressor state', s.state], ['Air intake valve', `${f0(s.inletPos * 100)} %`]], watch: ['Shown green while the compressor is loaded', 'Drill P1: sluggish air intake valve. Drills P11 and P12: valve stuck open or stuck closed'] },
  yvent: { title: 'G  Solenoid valve: blow-off', role: 'The right solenoid valve (confirmed by the trainer). It opens the blow-off path to the silencer (F) and vents the vessel after a manual stop or emergency stop. On an automatic stop it stays closed so the vessel keeps its pressure.',
    live: (s) => [['Solenoid', s.blowoffPos > 0.5 ? 'energised (green)' : 'de-energised'], ['Vent', s.blowoffPos > 0.5 ? 'open' : 'closed'], ['Vessel pressure', `${f2(s.pVessel)} bar`]], watch: ['Shown green while the vessel is vented (manual stop or trip): assumed, please confirm', 'Closed during automatic stops'] },
  silencer: { title: 'F  Blow-off silencer', role: 'Quietens the air released when the vessel and control line are vented.', live: (s) => [['Vent', s.blowoffPos > 0.5 ? 'venting' : 'closed']], watch: ['Not simulated as a fault in this version'] },
  pt: { title: 'Net pressure transducer', role: 'Measures network pressure at the air outlet (after the dryer) and feeds the Elektronikon pressure controller.', live: (s) => [['Net pressure', `${f2(s.p)} bar(e)`], ['Setpoint', `${f2(s.sp)} bar(e)`]], watch: ['Pressure holds within about 0.1 bar of setpoint at steady demand'] },
  pic: { title: 'Elektronikon pressure controller (PIC)', role: 'Compares net pressure with setpoint and commands motor speed. Stops the motor at SP + 0.3 bar once at minimum speed (direct stop at SP + 1 bar) and restarts when pressure is back at the setpoint. Running parameters also set the speed of the shared cooling fan.',
    live: (s) => [['Setpoint', `${f2(s.sp)} bar`], ['Net pressure', `${f2(s.p)} bar`], ['Speed command', `${f0(s.rpmCmd)} rpm`], ['Fan speed', `${f0(s.fanFrac * 100)} %`], ['State', s.state]],
    watch: ['Below the minimum-speed flow the compressor stops and restarts automatically', 'Fan speed follows the hotter of oil temperature and compressor outlet temperature'] },
  after: { title: 'P  After cooler in the cooler pack', role: 'Cools the compressed air after the minimum pressure valve. It shares one housing, one fan and the same fins with the oil cooler, so fouling or high ambient affects both coolers together.',
    live: (s) => [['Compressor outlet temp.', s.running ? `${f0(s.outletC)} C` : '--'], ['Ambient', `${f0(s.faults.ambientC)} C`], ['Fan (shared)', `${f0(s.fanFrac * 100)} %`], ['Fouling (pack)', `${f0(s.faults.coolerFouling * 100)} %`]],
    watch: ['Outlet warning 66 C, shutdown 80 C (provisional)', 'Drill P4: outlet air and oil temperatures rise together'] },
  ocool: { title: 'O  Oil cooler in the cooler pack', role: 'Rejects oil heat to the cooling air. Oil only flows through it when the thermostatic bypass valve opens. Approach = oil leaving the cooler minus cooling air in.',
    live: (s) => [['Approach (cooler leg)', s.running && s.thermoFrac >= 0.05 ? `${f0(s.approachC)} K` : 'bypass'], ['Oil through cooler', s.running ? `${f0(s.thermoFrac * 100)} %` : 'n/a'], ['Oil pressure after cooler', `${f2(s.oilPCooler)} bar`], ['Fan (shared)', `${f0(s.fanFrac * 100)} %`], ['Fouling (pack)', `${f0(s.faults.coolerFouling * 100)} %`]],
    watch: ['Drill P4: fan at 100 % but temperatures keep rising', 'Clean the whole pack: aftercooler and oil cooler share the fins'] },
  fan: { title: 'Cooling fan (one variable-speed fan for the whole cooler pack)', role: 'One frequency-controlled fan blows air through the after cooler (P) and the oil cooler (O) at the same time. Per the manual the oil temperature is controlled by regulating fan speed, to avoid overcooling and condensation in the vessel.',
    live: (s) => [['Fan speed', `${f0(s.fanFrac * 100)} %`], ['Oil to element', `${f0(s.oilC)} C`], ['Compressor outlet', s.running ? `${f0(s.outletC)} C` : '--'], ['Ambient', `${f0(s.faults.ambientC)} C`]],
    watch: ['Fan at 100 % with rising temperatures means the pack is fouled or ambient is too high', 'The drawing shows one fan over both coolers (the leaflet text says "fans" for the whole GA 90+ to 160 range)', 'The same airflow also ventilates the enclosure and the electrical panel (leaflet)'] },
  trap: { title: 'Q  Water separator with automatic condensate drain', role: 'A low pressure-drop water (moisture) separator removes the condensate formed in the after cooler; an automatic drain discharges it.', live: () => [['Modelled', 'static (no fault)']], watch: ['Not simulated as a fault in this version'] },
  dryer: { title: 'V  Integrated refrigerant dryer (Full-Feature)', role: 'Air passes the dryer heat exchanger (V). The refrigerant circuit has a refrigerant compressor (R), condenser (S), liquid refrigerant dryer/filter (T), thermostatic expansion valve (U), hot gas bypass valve (W) and accumulator (X). It brings the pressure dew point to about 3 C.',
    live: () => [['Pressure dew point', 'about 3 C'], ['Modelled', 'static (no fault)']], watch: ['Dryer pressure drop and power are not modelled separately in this version'] },
  tbv: { title: 'I  Thermostatic bypass valve', role: 'Lets cold oil bypass the oil cooler so the compressor reaches its operating temperature quickly at start-up and holds it at low load. It opens gradually from about 70 C (fully open about 85 C in this model).',
    live: (s) => [['Oil through cooler', s.running ? `${f0(s.thermoFrac * 100)} %` : 'n/a'], ['Oil to element', `${f0(s.oilC)} C`]], watch: ['Fully open with oil still hot means the pack cannot reject the heat'] },
  ofilt: { title: 'J  Oil filter (large), feeds element and motor', role: 'The large high-efficiency filter passes the large oil flow to the element injection and to the motor cooling channels (thick lines after it).', live: (s) => [['Oil pressure after filter', `${f2(s.oilPFilter)} bar`], ['Oil injection pressure (element)', `${f2(s.oilPInj)} bar`], ['Oil flow', s.running ? `${f0(s.oilFlowFrac * 100)} % of nominal` : 'n/a'], ['Oil temperature', `${f0(s.oilC)} C`]], watch: ['Oil injection pressure is about 4.5 bar at full load with the vessel at about 7 bar; below 2 bar raises a warning, below 1.2 bar a shutdown (provisional)', 'Filter clogging is not simulated as a separate fault'] },
  ofilt2: { title: 'J  Fine oil filter, feeds the bearings', role: 'The small fine filter gives the bearings (element and motor) extra clean oil. The line after it is thinner because it carries only a small oil flow.', live: (s) => [['Oil temperature', `${f0(s.oilC)} C`], ['Total oil flow', s.running ? `${f0(s.oilFlowFrac * 100)} % of nominal` : 'n/a']], watch: ['Clogging of this filter is not simulated as a separate fault'] },
  oilinj: { title: 'Oil injection pressure sensor (at the element)', role: 'Pressure sensor after the injection orifice to the element (confirmed by the trainer). The same value is in the Elektronikon measured-values list. All injection points lead to the suction side, so the oil flows because of the difference between the vessel pressure and this pressure.',
    live: (s) => [['Oil injection pressure', `${f2(s.oilPInj)} bar`], ['Vessel pressure', `${f2(s.pVessel)} bar`], ['Warning below', '2.0 bar'], ['Shutdown below', '1.2 bar (provisional)']], watch: ['About 4.5 bar at full load with the vessel at about 7 bar', 'At least 2 bar at start-up once the minimum pressure valve has brought the vessel to 4.5 bar', 'Drill P7: falls below the warning when the minimum pressure valve is stuck open'] },
  tvalve: { title: 'K  Thermostatic valve', role: 'Per the instruction book, the oil injection valve opens at higher ambient temperatures to send more oil to the element and keep the element outlet temperature low. It sits on the oil line before the element and lubrication points.',
    live: (s) => [['Opening', `${f0(s.kOpen * 100)} %`], ['Element outlet', `${f0(s.dischargeC)} C`], ['Extra oil flow', `${f0(s.kOpen * 35)} %`]], watch: ['Opens from about 95 C to 110 C element outlet (provisional): more oil flow lowers the element temperature rise'] },
}

interface Node { id: string; x: number; y: number; w: number; h: number; label?: string; val?: (s: Snapshot) => string; part?: string; lines?: string[]; shape?: 'rect' | 'circle'; fill?: string; tx?: number; ty?: number; ta?: 'start' | 'middle' | 'end'; inline?: boolean; more?: (s: Snapshot) => string[] }

const NODES: Node[] = [
  { id: 'filter', x: 200, y: 62, w: 100, h: 64, fill: '#2b3a46', lines: ['Intake filter'], tx: 250, ty: 98 },
  { id: 'inlet', x: 340, y: 181, w: 40, h: 24, fill: '#244a66', lines: ['Air intake valve'], val: (s) => `${f0(s.inletPos * 100)} %`, tx: 332, ty: 168, ta: 'end' },
  { id: 'airend', x: 340, y: 205, w: 145, h: 62, fill: '#3a4650', lines: ['Compression element'], val: (s) => `${f0(s.rpm)} rpm`, tx: 412, ty: 232, part: 'Rotor_Male' },
  { id: 'motor', x: 205, y: 190, w: 115, h: 95, fill: '#3a4650', lines: ['Motor + VSD'], val: (s) => `${f0(s.inKw)} kW`, tx: 262, ty: 230, part: 'Bearing_End_Frames' },
  { id: 'sep', x: 580, y: 300, w: 72, h: 170, fill: '#2f4a1f', lines: ['Separator', 'vessel'], val: (s) => `pV ${f1(s.pVessel)} bar`, more: (s) => [`dP ${f2(s.sepDp)}`], tx: 616, ty: 352 },
  { id: 'mpv', x: 762, y: 200, w: 36, h: 50, fill: '#1c5f66' },
  { id: 'trap', x: 642, y: 62, w: 50, h: 66, fill: '#1c5f66', lines: ['Water', 'sep.'], tx: 698, ty: 98, ta: 'start' },
  { id: 'dryer', x: 470, y: 50, w: 130, h: 70, fill: '#1d3b52', lines: ['Refrigerant dryer', '(Full-Feature)'], val: () => 'dew pt ~3 C', tx: 535, ty: 76 },
  { id: 'pic', x: 105, y: 305, w: 92, h: 62, fill: '#1f3b2a', lines: ['Elektronikon', 'PIC'], val: (s) => `SP ${f1(s.sp)} bar`, tx: 151, ty: 327 },
  { id: 'after', x: 754, y: 52, w: 46, h: 110, fill: '#1c5f66' },
  { id: 'ocool', x: 806, y: 52, w: 46, h: 110, fill: '#7a5c00' },
  { id: 'after', x: 858, y: 92, w: 140, h: 20, lines: ['Outlet air'], val: (s) => (s.running ? `${f0(s.outletC)} C` : '--'), tx: 862, ty: 106, ta: 'start', fill: '#10202a', inline: true },
  { id: 'ocool', x: 858, y: 114, w: 140, h: 20, lines: ['Oil cooler'], val: (s) => (s.running && s.thermoFrac >= 0.05 ? `${f0(s.approachC)} K` : 'bypass'), tx: 862, ty: 128, ta: 'start', fill: '#10202a', inline: true },
  { id: 'fan', x: 858, y: 136, w: 140, h: 20, lines: ['Shared fan'], val: (s) => `${f0(s.fanFrac * 100)} %`, tx: 862, ty: 150, ta: 'start', fill: '#10202a', part: 'Cooling_Fan', inline: true },
  { id: 'oilinj', x: 353, y: 300, w: 14, h: 14, shape: 'circle', fill: '#1f3b2a', lines: ['Oil inj. p.'], val: (s) => `${f1(s.oilPInj)} bar`, tx: 372, ty: 304, ta: 'start' },
  { id: 'tbv', x: 815, y: 432, w: 36, h: 24, fill: '#7a5c00', lines: ['Thermostatic', 'bypass'], val: (s) => (s.running ? `${f0(s.thermoFrac * 100)} %` : 'n/a'), tx: 728, ty: 404, ta: 'end' },
  { id: 'ofilt', x: 865, y: 425, w: 50, h: 60, fill: '#7a5c00', lines: ['Oil', 'filter'], tx: 890, ty: 450 },
  { id: 'ofilt2', x: 922, y: 372, w: 32, h: 34, fill: '#7a5c00', lines: ['Fine filter'], tx: 938, ty: 364 },
  { id: 'pt', x: 438, y: 38, w: 16, h: 16, shape: 'circle', fill: '#1f3b2a', lines: ['PT'], val: (s) => `${f2(s.p)} bar`, tx: 346, ty: 50, ta: 'start', inline: true },
]

const BADGES: [string, number, number][] = [
  ['A', 112, 50], ['B', 208, 70], ['C', 341, 186], ['D', 212, 200], ['E', 348, 214], ['F', 744, 170], ['G', 563, 198], ['G', 700, 198],
  ['H', 590, 308], ['I', 818, 428], ['J', 872, 432], ['J', 928, 378], ['K', 802, 510], ['L', 664, 330], ['M', 722, 211], ['N', 768, 206],
  ['O', 812, 58], ['P', 760, 58], ['Q', 648, 70], ['V', 476, 58], ['Y', 402, 92],
]

export default function PidDiagramSvg({ s, selected, onSelect }: { s: Snapshot; selected: string | null; onSelect: (id: string | null) => void }) {
  const P = (pts: number[][]) => pts.map((p) => p.join(',')).join(' ')
  const sel = selected ? nodeIdFor(selected) : null
  const hot = s.dischargeC > 105
  const oilCol = !s.running || s.oilFlowFrac > 0.7 ? C.oil : s.oilFlowFrac > 0.45 ? '#ff9f1a' : '#ff4d4d'
  const spin = s.fanFrac > 0.02
  const dur = spin ? `${(1.1 / s.fanFrac).toFixed(2)}s` : '1s'
  const d = sel ? DETAILS[sel] : undefined
  const loadSolenoidOn = s.state === 'LOADED'   // load/unload solenoid energised while the compressor is loaded
  const ventSolenoidOn = s.blowoffPos > 0.5     // blow-off solenoid energised while the vessel is being vented (assumption: confirm)
  const Valve = ({ x, y, on = false }: { x: number; y: number; on?: boolean }) => <path d={`M${x - 8},${y - 7} L${x + 8},${y + 7} L${x + 8},${y - 7} L${x - 8},${y + 7} Z`} fill={on ? '#17c964' : '#1d252c'} stroke={on ? '#7dffb0' : '#9fb0bf'} strokeWidth={on ? 2 : 1.5} style={on ? { filter: 'drop-shadow(0 0 5px #3dff8f)' } : undefined} />
  const hit = (id: string, part?: string) => ({
    className: `node ${sel === id ? 'sel' : ''}`, tabIndex: 0, onClick: () => onSelect(sel === id ? null : part ?? id),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') onSelect(sel === id ? null : part ?? id) },
  })
  return (
    <section className="panel">
      <h2>Process &amp; control diagram <small>(GA 110-160 VSD+ air-cooled Full-Feature; click a component)</small></h2>
      <svg viewBox="100 14 905 560" className="pid" role="img" aria-label="GA 110 VSD+ flow diagram">
        <g fill="none" strokeWidth={6} strokeLinejoin="round" strokeLinecap="butt">
          <polyline stroke={C.air0} points={P([[125, 75], [200, 75]])} />
          <polyline stroke={C.air0} points={P([[300, 112], [360, 112], [360, 181]])} />
          <polyline stroke={C.mix} points={P([[445, 267], [445, 340], [580, 340]])} />
          <polyline stroke={hot ? '#ff5a5a' : C.air} points={P([[652, 312], [780, 312], [780, 250]])} />
          <polyline stroke={C.air} points={P([[780, 200], [780, 162]])} />
          <polyline stroke={C.air} points={P([[754, 68], [692, 68]])} />
          <polyline stroke={C.air} points={P([[642, 68], [600, 68]])} />
          <polyline stroke={C.dry} points={P([[470, 68], [422, 68]])} />
          <polyline stroke={C.air} strokeWidth={2.5} strokeDasharray="7 5" points={P([[645, 300], [645, 178], [396, 178], [396, 193], [380, 193]])} />
          <polyline stroke={C.air} strokeWidth={2.5} strokeDasharray="7 5" points={P([[645, 178], [712, 178]])} />
          <polyline stroke={C.mix} strokeWidth={3} points={P([[668, 300], [668, 226], [716, 226]])} />
          <polyline stroke={C.air} strokeWidth={3} points={P([[754, 226], [762, 226]])} />
          <polyline stroke={oilCol} points={P([[652, 442], [815, 442]])} />
          <polyline stroke={oilCol} points={P([[732, 442], [732, 388], [815, 388], [815, 162]])} />
          <polyline stroke={oilCol} points={P([[837, 162], [837, 432]])} />
          <polyline stroke={oilCol} points={P([[851, 442], [865, 442]])} />
          <polyline stroke={oilCol} points={P([[890, 485], [890, 520], [360, 520], [360, 267]])} />
          <polyline stroke={oilCol} points={P([[890, 490], [250, 490], [250, 285]])} />
          <polyline stroke={oilCol} points={P([[785, 442], [785, 520]])} />
          <polyline stroke={oilCol} strokeWidth={4} points={P([[837, 388], [922, 388]])} />
          <polyline stroke={oilCol} strokeWidth={3} points={P([[945, 406], [945, 550], [220, 550], [220, 285]])} />
          <polyline stroke={oilCol} strokeWidth={3} points={P([[480, 550], [480, 267]])} />
          <polyline stroke={C.sig} strokeWidth={1.8} strokeDasharray="4 4" points={P([[446, 38], [446, 28]])} />
          <polyline stroke={C.sig} strokeWidth={1.8} strokeDasharray="4 4" points={P([[446, 54], [446, 68]])} />
          <polyline stroke={C.sig} strokeWidth={1.8} strokeDasharray="4 4" points={P([[130, 305], [130, 28], [800, 28], [800, 52]])} />
          <polyline stroke={C.sig} strokeWidth={1.8} strokeDasharray="4 4" points={P([[151, 305], [151, 296], [230, 296], [230, 285]])} />
          <polyline stroke={C.sig} strokeWidth={1.8} strokeDasharray="4 4" points={P([[353, 307], [330, 307], [330, 335], [197, 335]])} />
        </g>
        <polygon points="400,68 422,56 422,80" fill={C.dry} opacity={0.9} />
        <text x={414} y={96} className="lg">Air out</text>
        <polygon points="110,62 125,75 110,88" fill={C.air0} />
        <rect x={750} y={48} width={106} height={118} rx={4} fill="none" stroke="#8aa0b2" strokeWidth={1.5} strokeDasharray="5 3" />
        <text x={862} y={62} className="lg">Cooler pack:</text>
        <text x={862} y={76} className="lg">one housing, one fan</text>
        <rect x={580} y={430} width={72} height={40} fill="#c79700" opacity={0.85} />
        <rect x={642} y={118} width={50} height={14} fill="#46a35a" opacity={0.6} />
        <g {...hit('coupling')}>
          <rect x={320} y={214} width={20} height={44} rx={2} fill="#17484d" stroke="#5aa" strokeWidth={1.5} />
          <clipPath id="cpl"><rect x={322} y={217} width={16} height={38} /></clipPath>
          <g clipPath="url(#cpl)">
            <g className="cplspin" style={{ animationDuration: `${Math.max(0.15, (0.5 * 3872) / Math.max(s.rpm, 1)).toFixed(2)}s`, animationPlayState: s.rpm > 1 ? 'running' : 'paused' }}>
              {Array.from({ length: 10 }, (_, k) => <rect key={k} x={322} y={209 + k * 8} width={16} height={4} fill="#9fd8e0" />)}
            </g>
          </g>
          <text x={330} y={296} textAnchor="middle" className="lg">Coupling</text>
        </g>
        <Valve x={563} y={178} on={loadSolenoidOn} /><Valve x={700} y={178} on={ventSolenoidOn} />
        <Valve x={785} y={520} />
        <path d="M508,332 L522,340 L508,348 Z" fill="#1d252c" stroke="#9fb0bf" strokeWidth={1.5} /><line x1={522} y1={332} x2={522} y2={348} stroke="#9fb0bf" strokeWidth={2} />
        <g {...hit('yload')}><rect x={548} y={160} width={30} height={32} fill="transparent" /><text x={563} y={158} textAnchor="middle" className="lg">Load/unload</text></g>
        <g {...hit('yvent')}><rect x={686} y={160} width={30} height={32} fill="transparent" /><text x={700} y={158} textAnchor="middle" className="lg">Blow-off</text></g>
        <g {...hit('silencer')}><rect x={716} y={163} width={24} height={30} rx={3} fill="#5a6772" stroke="#9fb0bf" /></g>
        <g {...hit('regulator')}><rect x={716} y={214} width={38} height={24} rx={3} fill="#4d6a2a" stroke="#9fb0bf" /><text x={735} y={231} textAnchor="middle" className="nl">reg.</text></g>
        <g {...hit('safety')}><rect x={656} y={329} width={16} height={16} rx={2} fill="#5a6772" stroke="#9fb0bf" /><text x={678} y={342} className="lg">Safety valve</text></g>
        <g {...hit('mpv')}><text x={754} y={268} textAnchor="end" className="nl">Min. pressure</text><text x={754} y={283} textAnchor="end" className="nl">valve</text><text x={754} y={298} textAnchor="end" className="nv">{f0(s.mpvOpen * 100)} % open</text></g>
        <g {...hit('nrv')}><rect x={500} y={322} width={30} height={34} fill="transparent" /><text x={515} y={318} textAnchor="middle" className="lg">NRV</text></g>
        <g {...hit('tvalve')}><rect x={768} y={505} width={34} height={30} fill="transparent" /><text x={772} y={512} textAnchor="end" className="lg">Thermostatic valve</text></g>
        {NODES.map((n, i) => {
          const c = n.shape === 'circle'
          const lines = n.lines ?? []
          const tx = n.tx ?? n.x + n.w / 2, ta = n.ta ?? 'middle'
          return (
            <g key={n.id + i} {...hit(n.id, n.part)}>
              {c ? <circle cx={n.x + n.w / 2} cy={n.y + n.h / 2} r={n.w / 2} /> : <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={5} style={{ fill: n.fill }} />}
              {n.inline
                ? <text x={tx} y={n.ty} textAnchor={ta} className="nl">{lines[0]}: <tspan className="nv">{n.val ? n.val(s) : ''}</tspan></text>
                : <>
                  {lines.map((t, k) => <text key={k} x={tx} y={(n.ty ?? n.y + n.h / 2) + k * 15} textAnchor={ta} className="nl">{t}</text>)}
                  {n.val && <text x={tx} y={(n.ty ?? n.y + n.h / 2) + lines.length * 15} textAnchor={ta} className="nv">{n.val(s)}</text>}
                  {n.more && n.more(s).map((t, k) => <text key={'m' + k} x={tx} y={(n.ty ?? n.y + n.h / 2) + (lines.length + 1 + k) * 15} textAnchor={ta} className="nv">{t}</text>)}
                </>}
            </g>
          )
        })}
        <g {...hit('fan', 'Cooling_Fan')}>
          <circle cx={802} cy={107} r={38} className="fanring" />
          <g className="fanspin" style={{ animationDuration: dur, animationPlayState: spin ? 'running' : 'paused' }}>
            {Array.from({ length: 8 }, (_, k) => <rect key={k} x={800} y={72} width={4} height={30} rx={2} transform={`rotate(${k * 45} 802 107)`} fill="#aeb9c4" />)}
            <circle cx={802} cy={107} r={9} fill="#6d7b88" />
          </g>
        </g>
        {BADGES.map(([l, x, y], i) => (
          <g key={l + i} style={{ pointerEvents: 'none' }}><circle cx={x} cy={y} r={8.5} fill="#0e8bbf" /><text x={x} y={y + 4} textAnchor="middle" fill="#fff" fontSize={11} fontWeight={700}>{l}</text></g>
        ))}
        <text x={110} y={566} className="lg"><tspan fill={C.air0}>■ intake air</tspan>  <tspan fill={C.mix}>■ air/oil mix</tspan>  <tspan fill={C.air}>■ wet compressed air</tspan>  <tspan fill={C.dry}>■ dry air</tspan>  <tspan fill={C.oil}>■ oil (amber / red when flow is low)</tspan>  <tspan fill={C.sig}>■ signal</tspan></text>
      </svg>
      {d ? (
        <div className="detail">
          <h3>{d.title}</h3>
          <p>{d.role}</p>
          <table><tbody>{d.live(s).map(([k, v]) => <tr key={k}><td>{k}</td><td><b>{v}</b></td></tr>)}</tbody></table>
          <p><b>What to watch:</b></p>
          <ul>{d.watch.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      ) : (
        <p className="hint">{selected ? `No details for ${selected}.` : 'Click any component to see its function, live values and what to watch.'}</p>
      )}
      <details className="legend">
        <summary>Parts list (letters as in the Atlas Copco flow diagram)</summary>
        <table><tbody>{LEGEND.map(([l, n]) => <tr key={l}><td><b>{l}</b></td><td>{n}</td></tr>)}</tbody></table>
      </details>
    </section>
  )
}
