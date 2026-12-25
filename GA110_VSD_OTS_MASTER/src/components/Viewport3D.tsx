import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { ROTOR } from '../simulation/constants'
import type { Snapshot } from '../simulation/engine'

export type ViewMode = 'exterior' | 'cutaway' | 'hidden'
const PARTS = ['Rotor_Male', 'Rotor_Female', 'Housing_Outer', 'Housing_Cutaway', 'Bearing_End_Frames', 'Cooling_Fan'] as const
const VISUAL_SLOWDOWN = 30 // rotors spin at real rpm / 30 so frames do not alias

const INFO: Record<string, (s: Snapshot) => string> = {
  Rotor_Male: (s) => `Male rotor, 4 lobes, ${s.rpm.toFixed(0)} rpm (driven by motor)`,
  Rotor_Female: (s) => `Female rotor, 6 lobes, ${(s.rpm * ROTOR.ratio).toFixed(0)} rpm (= male x 4/6, opposite direction)`,
  Housing_Outer: (s) => `Element housing. Outlet temperature ${s.dischargeC.toFixed(0)} C`,
  Housing_Cutaway: (s) => `Element housing (cutaway). Outlet temperature ${s.dischargeC.toFixed(0)} C`,
  Bearing_End_Frames: (s) => `Bearing end frames. Oil to element ${s.oilC.toFixed(0)} C`,
  Cooling_Fan: (s) => `Cooler fan at ${(s.fanFrac * 100).toFixed(0)}% . Cooler approach ${s.approachC.toFixed(0)} K`,
}

interface Prof { length: number; maleWrapDeg: number; male: number[][]; female: number[][] }

function twisted(profile: number[][], lengthMm: number, wrapDeg: number, slices = 64): THREE.BufferGeometry {
  const n = profile.length, k = 0.001
  const pos: number[] = [], idx: number[] = []
  for (let s = 0; s <= slices; s++) {
    const z = (lengthMm * s) / slices, a = (wrapDeg * Math.PI / 180) * (z / lengthMm), c = Math.cos(a), sn = Math.sin(a)
    for (const [x, y] of profile) pos.push((c * x - sn * y) * k, (sn * x + c * y) * k, z * k)
  }
  for (let s = 0; s < slices; s++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = s * n + i, b = s * n + j, c = (s + 1) * n + j, d = (s + 1) * n + i
    idx.push(a, b, c, a, c, d)
  }
  const c0 = pos.length / 3; pos.push(0, 0, 0)
  const c1 = c0 + 1; pos.push(0, 0, lengthMm * k)
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(c0, j, i); idx.push(c1, slices * n + i, slices * n + j) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx)
  g.rotateX(-Math.PI / 2) // rotor axis Z -> Y, same mapping as the Blender glTF export
  g.computeVertexNormals()
  return g
}

function analyticProfile(): Prof {
  const male: number[][] = [], female: number[][] = []
  for (let i = 0; i < 160; i++) {
    const t = (i / 160) * 2 * Math.PI
    const rm = 42 + 28 * (0.5 + 0.5 * Math.cos(4 * t)) ** 2
    male.push([rm * Math.cos(t), rm * Math.sin(t)])
    const rf = 70 + 27.9 * (0.5 - 0.5 * Math.cos(6 * t)) ** 0.8
    female.push([rf * Math.cos(t), rf * Math.sin(t)])
  }
  return { length: 250, maleWrapDeg: 300, male, female }
}

async function loadProfiles(): Promise<Prof> {
  try {
    const r = await fetch('/models/rotor_profiles.json')
    if (r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')) return (await r.json()) as Prof
  } catch { /* use analytic */ }
  return analyticProfile()
}

function buildFallback(root: THREE.Group, prof: Prof) {
  const cd = ROTOR.centerDistanceMm / 1000, len = prof.length / 1000
  const mk = (name: string, geo: THREE.BufferGeometry, color: number, metal = 0.8, rough = 0.35) => {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, side: THREE.DoubleSide }))
    m.name = name; root.add(m); return m
  }
  mk('Rotor_Male', twisted(prof.male, prof.length, prof.maleWrapDeg), 0x2f6fd0, 0.9, 0.3)
  const f = mk('Rotor_Female', twisted(prof.female, prof.length, -prof.maleWrapDeg * ROTOR.ratio), 0xd0541a, 0.9, 0.3)
  f.position.x = cd
  const bx = 0.4, by = len + 0.02, bz = 0.26
  const hOut = mk('Housing_Outer', new THREE.BoxGeometry(bx, by, bz), 0x8a9298, 0.6, 0.5)
  hOut.position.set(cd / 2, len / 2, 0)
  const hCut = mk('Housing_Cutaway', new THREE.BoxGeometry(bx, by, bz / 2), 0x8a9298, 0.6, 0.5)
  hCut.position.set(cd / 2, len / 2, -bz / 4)
  const e1 = mk('Bearing_End_Frames', new THREE.BoxGeometry(bx, 0.03, bz), 0x3a3a40, 0.85, 0.35)
  e1.position.set(cd / 2, -0.025, 0)
  const e2 = new THREE.Mesh(e1.geometry, e1.material); e2.name = 'Bearing_End_Frames'; e2.position.set(cd / 2, len + 0.03, 0); root.add(e2)
  const fan = new THREE.Group(); fan.name = 'Cooling_Fan'
  const bm = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.6 })
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.012, 0.03), bm); b.name = 'Cooling_Fan'
    b.position.set(0.06 * Math.cos((i * Math.PI) / 3), 0.06 * Math.sin((i * Math.PI) / 3), 0)
    b.rotation.z = (i * Math.PI) / 3; fan.add(b)
  }
  fan.position.set(cd / 2, len / 2, -0.25); root.add(fan)
}

export default function Viewport3D({ s, mode, onMode, selected, onSelect }: {
  s: Snapshot; mode: ViewMode; onMode: (m: ViewMode) => void; selected: string | null; onSelect: (id: string | null) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const live = useRef({ s, mode, selected })
  live.current = { s, mode, selected }
  const cbSel = useRef(onSelect); cbSel.current = onSelect
  const [source, setSource] = useState('loading')
  const [label, setLabel] = useState<{ x: number; y: number; part: string } | null>(null)

  useEffect(() => {
    const el = host.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    const low = new URLSearchParams(window.location.search).has('lowgfx')
    renderer.setPixelRatio(low ? 1 : Math.min(1.5, window.devicePixelRatio))
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x101418)
    const cam = new THREE.PerspectiveCamera(40, 1, 0.01, 20); cam.position.set(0.55, 0.42, 0.7)
    const ctl = new OrbitControls(cam, renderer.domElement); ctl.target.set(0.07, 0.125, 0); ctl.enableDamping = true
    scene.add(new THREE.HemisphereLight(0xffffff, 0x303844, 1.1))
    const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(1, 2, 1.5); scene.add(dl)
    const root = new THREE.Group(); scene.add(root)
    let disposed = false, raf = 0

    const resize = () => {
      const w = el.clientWidth || 600, h = el.clientHeight || 360
      renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize); ro.observe(el); resize()

    ;(async () => {
      let loaded = false
      try {
        const head = await fetch('/models/compressor_cutaway.glb', { method: 'HEAD' })
        if (head.ok && !(head.headers.get('content-type') ?? '').includes('text/html')) {
          const gltf = await new GLTFLoader().loadAsync('/models/compressor_cutaway.glb')
          if (disposed) return
          root.add(gltf.scene)
          const have = PARTS.filter((p) => gltf.scene.getObjectByName(p))
          if (have.length === PARTS.length) loaded = true
          else { root.remove(gltf.scene); console.warn('GLB missing contract names, using fallback:', PARTS.filter((p) => !have.includes(p))) }
        }
      } catch (e) { console.warn('GLB load failed, using procedural fallback', e) }
      if (disposed) return
      if (!loaded) buildFallback(root, await loadProfiles())
      if (disposed) return
      setSource(loaded ? 'GLB model' : 'procedural fallback')
    })()

    const named = (n: string) => root.getObjectByName(n)
    let theta = 0, fan = 0, last = performance.now(), appliedSel: string | null | undefined = undefined
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (low && now - last < 33) return // lowgfx: ~30 fps cap
      const dt = Math.min(0.1, (now - last) / 1000); last = now
      const { s: sn, mode: md, selected: sel } = live.current
      theta += ((sn.rpm * 2 * Math.PI) / 60 / VISUAL_SLOWDOWN) * dt
      const male = named('Rotor_Male'), female = named('Rotor_Female')
      if (male) male.rotation.y = theta                    // contract: rotor axis = local Y
      if (female) female.rotation.y = -theta * ROTOR.ratio // locked 4:6, opposite direction
      fan += sn.fanFrac * 12 * dt
      const fobj = named('Cooling_Fan'); if (fobj) fobj.rotation.z = fan
      const vis: Record<string, boolean> = {
        Housing_Outer: md === 'exterior', Housing_Cutaway: md === 'cutaway',
      }
      for (const [k, v] of Object.entries(vis)) { const o = named(k); if (o) o.visible = v }
      if (appliedSel !== sel) {
        appliedSel = sel
        root.traverse((o) => {
          const m = o as THREE.Mesh
          if (!m.isMesh) return
          const mat = m.material as THREE.MeshStandardMaterial
          if (mat && 'emissive' in mat) {
            let p: THREE.Object3D | null = m, part = ''
            while (p) { if ((PARTS as readonly string[]).includes(p.name)) { part = p.name; break } p = p.parent }
            mat.emissive.setHex(part && part === sel ? 0x335577 : 0x000000)
          }
        })
      }
      ctl.update(); renderer.render(scene, cam)
    }
    raf = requestAnimationFrame(loop)

    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
    const onClick = (ev: MouseEvent) => {
      const r = renderer.domElement.getBoundingClientRect()
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, cam)
      const hits = ray.intersectObjects(root.children, true).filter((h) => h.object.visible)
      for (const h of hits) {
        let p: THREE.Object3D | null = h.object
        while (p) {
          if ((PARTS as readonly string[]).includes(p.name)) {
            const part = p.name === 'Housing_Cutaway' ? 'Housing_Outer' : p.name
            cbSel.current(part); setLabel({ x: ev.clientX - r.left, y: ev.clientY - r.top, part: p.name }); return
          }
          p = p.parent
        }
      }
      cbSel.current(null); setLabel(null)
    }
    renderer.domElement.addEventListener('click', onClick)

    return () => {
      disposed = true; cancelAnimationFrame(raf); ro.disconnect(); renderer.domElement.removeEventListener('click', onClick)
      ctl.dispose(); renderer.dispose(); el.removeChild(renderer.domElement)
      root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose()) } })
    }
  }, [])

  return (
    <section className="panel viewport">
      <div className="vp-bar">
        <h2>3D screw element <small>({source}; rotors shown at 1/{VISUAL_SLOWDOWN} real speed)</small></h2>
        <div className="seg">
          {(['exterior', 'cutaway', 'hidden'] as ViewMode[]).map((m) => (
            <button key={m} className={mode === m ? 'on' : ''} onClick={() => onMode(m)}>{m === 'hidden' ? 'Hide shell' : m[0].toUpperCase() + m.slice(1)}</button>
          ))}
        </div>
      </div>
      <div ref={host} className="vp-host">
        {label && selected && (
          <div className="vp-label" style={{ left: Math.min(label.x + 12, 360), top: label.y + 12 }}>
            <b>{label.part}</b><br />{(INFO[label.part] ?? (() => ''))(s)}
          </div>
        )}
      </div>
    </section>
  )
}
