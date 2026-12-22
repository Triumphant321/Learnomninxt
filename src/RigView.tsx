import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { useEffect, useRef, useState, type PointerEvent as PE } from 'react'
import { RotateCcw, Plus, Minus, ArrowDown, ArrowUp, Layers, Focus } from 'lucide-react'
import { studio, copyModel, models } from './Scene'
import { needs } from './airframe'
import { built } from './course'
import { baked, releaseMeshes } from './cables'
import { pins, type Point } from './circuit'
import {
  asPoint,
  method,
  pinName,
  holes,
  route,
  shaft,
  stock,
  sidePin,
  pinPositions,
  type Rig,
  type Screw,
} from './fabrication'
import { surfaces, type Issue } from './clearance'
const V = T.Vector3
const body = built(53).filter((k) => !baked(k) && !holes.some((h) => h.id === k))
export const positions = pinPositions(Object.fromEntries(body.map((id) => [id, models[id].at])))
export function oriented(yaw = 0) {
  if (!yaw) return positions
  const at = models.fc.at
  return Object.fromEntries(
    Object.entries(positions).map(([id, v]) => [
      id,
      pins[id].part === 'fc'
        ? v
            .clone()
            .sub(at)
            .applyAxisAngle(new V(0, 1, 0), (-yaw * Math.PI) / 180)
            .add(at)
        : v,
    ]),
  )
}
export type Host = {
  parts: string[]
  yaw: number
  target?: string
  mount?: () => void
  drive?: (v: number) => void
  turning?: boolean
  spin?: number
  spinSpeed?: number
  ccw?: boolean
  shake?: number
  tilt?: number
  pose?: [number, number, number]
  solid?: boolean
}
export function installedSkins(host?: Host) {
  if (!host) return modelSkins()
  const selected = modelSkins().filter((s) => host.parts.includes(s.id))
  if (!host.yaw || !host.parts.includes('fc')) return selected
  const fc = copyModel('fc')
  fc.rotation.y = (-host.yaw * Math.PI) / 180
  return [...selected.filter((s) => s.id !== 'fc'), ...surfaces({ fc })]
}
let skins: ReturnType<typeof surfaces> | undefined
export function modelSkins() {
  return (skins ??= surfaces(
    Object.fromEntries(
      body.filter((id) => !['battery', 'strap0', 'strap1'].includes(id)).map((id) => [id, copyModel(id)]),
    ),
  ))
}
export type Aim = { at: T.Vector3; span: number; side?: 'top' | 'bottom' | 'front' | 'back' }
export type Mode = 'wire' | 'route' | 'ends' | 'bolt' | 'meter' | 'audit'
type Props = {
  host?: Host
  rig: Rig
  mode: Mode
  index: number
  end: number
  from: string
  board: string
  black: string
  red: string
  aim: Aim
  bolt: Screw
  issues: Issue[]
  heating: boolean
  cooling: boolean
  heat: number
  canHeat: boolean
  begin: () => void
  release: () => void
  handle: number
  choose: (pin: string) => void
  pickLine: (i: number) => void
  pickHole: (h: string) => void
  movePoint: (index: number, value: Point, insert: boolean) => void
  inspect: (i: number) => void
  onEnd: (i: number) => void
}
function rod(
  g: T.Group,
  a: T.Vector3,
  b: T.Vector3,
  r: number,
  color: string,
  kind?: number,
  metal = 0.16,
  alpha = 1,
) {
  const d = b.clone().sub(a)
  if (d.length() < 0.00001) return
  const mesh = new T.Mesh(
    new T.CylinderGeometry(r, r, d.length(), 14),
    new T.MeshStandardMaterial({
      color,
      metalness: metal,
      roughness: 0.42,
      transparent: alpha < 1,
      opacity: alpha,
    }),
  )
  mesh.position.lerpVectors(a, b, 0.5)
  mesh.quaternion.setFromUnitVectors(new V(0, 1, 0), d.normalize())
  mesh.userData.line = kind
  mesh.castShadow = true
  g.add(mesh)
}
function bead(g: T.Group, p: T.Vector3, r: number, color: string, line?: number, metal = 0.3) {
  const m = new T.Mesh(
    new T.SphereGeometry(r, 12, 8),
    new T.MeshStandardMaterial({ color, metalness: metal, roughness: 0.32 }),
  )
  m.position.copy(p)
  m.userData.line = line
  g.add(m)
  return m
}
export function paint(
  group: T.Group,
  p: Pick<
    Props,
    'rig' | 'host' | 'mode' | 'index' | 'end' | 'heating' | 'cooling' | 'bolt' | 'black' | 'red'
  >,
) {
  releaseMeshes(group)
  const positions = oriented(p.host?.yaw)
  p.rig.lines.forEach((c, i) => {
    const { path, short } = route(c, positions)
    const r = stock[c.stock].diameter / 2,
      chosen = i === p.index
    const col = short ? '#ec293d' : !c.cut ? '#4386dc' : c.color
    const alpha = chosen ? 1 : p.mode === 'route' || p.mode === 'ends' ? 0.48 : 0.96
    const shade = (c.wear ?? 0) >= 60 ? '#b14421' : col
    if (path.length === 2) rod(group, path[0], path[1], r, shade, i, 0.12, c.cut ? alpha : 0.67)
    else {
      const curve = new T.CatmullRomCurve3(path)
      const opacity = c.cut ? alpha : 0.67
      const mesh = new T.Mesh(
        new T.TubeGeometry(curve, Math.max(18, path.length * 2), r, 8, false),
        new T.MeshStandardMaterial({ color: shade, roughness: 0.57, transparent: opacity < 1, opacity }),
      )
      mesh.userData.line = i
      mesh.castShadow = true
      group.add(mesh)
      if (p.host?.shake) {
        const attr = mesh.geometry.getAttribute('position')
        const base = attr.array.slice()
        const fixed = [
          path[0],
          ...(c.ties || []).filter((t) => t.tension >= 35).map((t) => new V(...c.via[t.i])),
          path.at(-1)!,
        ]
        const weights = Array.from({ length: attr.count }, (_, j) => {
          const pt = new V().fromBufferAttribute(attr, j)
          return T.MathUtils.clamp((Math.min(...fixed.map((a) => a.distanceTo(pt))) - r) / 24, 0, 1)
        })
        mesh.userData.vibrate = (time: number) => {
          for (let j = 0; j < attr.count; j++)
            attr.setY(j, base[j * 3 + 1] + weights[j] * Math.sin(time * 0.063 + i) * p.host!.shake!)
          attr.needsUpdate = true
        }
      }
    }
    for (const tie of c.ties || []) {
      if (!c.via[tie.i]) continue
      const at = new V(...c.via[tie.i])
      const k = 12 * (tie.i + 1)
      const dir = path[k + 1]
        .clone()
        .sub(path[k - 1])
        .normalize()
      const color = tie.tension > 80 ? '#e34b27' : tie.tension < 35 ? '#ffb523' : '#11857e'
      rod(
        group,
        at.clone().addScaledVector(dir, -1.2),
        at.clone().addScaledVector(dir, 1.2),
        r + 0.64,
        color,
        i,
      )
      if (tie.foot) {
        const foot = new V(...tie.foot)
        rod(group, foot, at, 1.05, color, i)
        rod(group, foot, foot.clone().lerp(at, 0.26), 1.9, '#162b3d', i)
      }
      bead(group, at.clone().add(new V(0, r + 0.5, 0)), 0.87, color, i)
    }
    if ((c.wear ?? 0) >= 35)
      bead(
        group,
        path[Math.floor(path.length / 2)],
        r + 0.45,
        (c.wear ?? 0) >= 100 ? '#201726' : '#ef9b43',
        i,
      )
    c.ends.forEach((e, j) => {
      const id = sidePin(c, j),
        at = positions[id]
      const near = j ? path.at(-2)! : path[1],
        copper = at.clone().addScaledVector(near.clone().sub(at).normalize(), e.strip)
      if (e.strip) rod(group, at, copper, r + 0.045, '#e68b46', i, 0.64)
      if (e.joint !== '待加工')
        bead(
          group,
          at,
          r + 0.48,
          e.joint === '过热' ? '#582a18' : e.joint === '虚焊' ? '#817566' : '#c0ccd7',
          i,
          0.68,
        )
      if (e.neighbor && e.joint === '连锡')
        rod(group, at, positions[e.neighbor], 0.83, '#bbc5d0', i, 0.77)
    })
    if (chosen && p.mode === 'ends') {
      const at = positions[sidePin(c, p.end)]
      const dir = new V(-0.86, 0.89, 0.18).normalize()
      const n = (k: number) => at.clone().addScaledVector(dir, k + (p.heating ? 0 : 6))
      if (!p.cooling && method(sidePin(c, p.end)) === '焊接') {
        rod(group, n(0), n(4), 0.42, p.heating ? '#ff7f20' : '#acb8c2')
        rod(group, n(4), n(16), 1.05, '#738393')
        rod(group, n(16), n(34), 2.3, '#1e3847')
        rod(group, n(16), n(19), 2.55, '#ff7d30')
      }
      if (p.heating) rod(group, at, at.clone().add(new V(5, 7, 13)), 0.33, '#dfe7f4', undefined, 0.7)
      if (p.heating || p.cooling) bead(group, at, r + 0.67, p.heating ? '#ffad43' : '#cfd5dd')
    }
  })
  const bolts =
    p.mode === 'bolt' ? [...p.rig.screws.filter((s) => s.hole !== p.bolt.hole), p.bolt] : p.rig.screws
  for (const s of bolts) {
    const { head, base, tip, h, faults } = shaft(s)
    const preview = s === p.bolt
    const col =
      faults.length || s.damaged
        ? '#f23e21'
        : (s.torque ?? 100) < 80
          ? '#e89820'
          : preview
            ? '#fe841f'
            : '#859baa'
    rod(group, base, tip, s.diameter * 0.5, col, undefined, 0.56)
    rod(group, head, base, s.diameter * 0.93, col, undefined, 0.56)
    rod(group, head.clone().addScaledVector(h.dir, -0.08), head, s.diameter * 0.45, '#162334')
    if (s.washer)
      rod(group, base, base.clone().addScaledVector(h.dir, s.washer), s.diameter * 1.12, '#c3cdd9')
    if (preview) {
      if (p.host?.turning) {
        const point = (d: number) => head.clone().addScaledVector(h.dir, -d)
        rod(group, point(0), point(9), 0.75, '#9cabba', undefined, 0.7)
        rod(group, point(9), point(13), 1.4, '#264054')
        rod(group, point(13), point(23), 2.7, '#ea6b26')
        for (const d of [13, 15, 17, 19, 21]) rod(group, point(d), point(d + 0.7), 2.78, '#243545')
      }
      const ghost = new T.Mesh(
        new T.CylinderGeometry(0.48, 0.48, tip.distanceTo(head), 8),
        new T.MeshBasicMaterial({
          color: faults.length ? '#ff2614' : '#ffbc43',
          depthTest: false,
          transparent: true,
          opacity: 0.89,
        }),
      )
      ghost.position.lerpVectors(tip, head, 0.5)
      ghost.quaternion.setFromUnitVectors(new V(0, 1, 0), h.dir)
      ghost.renderOrder = 40
      group.add(ghost)
      const wall = h.at.clone().addScaledVector(h.dir, h.stack + h.max)
      const zone = new T.Mesh(
        new T.CylinderGeometry(2.5, 2.5, 0.26, 24),
        new T.MeshBasicMaterial({ color: '#e53435', depthTest: false, transparent: true, opacity: 0.54 }),
      )
      zone.position.copy(wall)
      zone.quaternion.copy(ghost.quaternion)
      zone.renderOrder = 39
      group.add(zone)
    }
  }
  if (p.mode === 'meter')
    for (const [i, id] of [p.black, p.red].entries()) {
      if (!id) continue
      const at = positions[id],
        d = new V(i ? 0.71 : -0.71, 0.88, 0.84).normalize()
      const t = (l: number) => at.clone().addScaledVector(d, l)
      rod(group, t(0), t(6), 0.48, '#c1cbd2')
      rod(group, t(6), t(24), 1.6, i ? '#ec3829' : '#232b32')
      rod(group, t(10), t(12), 2.12, i ? '#ac201e' : '#0f151c')
    }
}
export function RigView(p: Props) {
  const positions = oriented(p.host?.yaw)
  const target = p.host?.target
  const landing = target ? models[target].at.clone().add(models[target].anchor) : null
  const [lid, setLid] = useState(!!p.host?.solid),
    [hover, show] = useState(''),
    [clean, hide] = useState(false)
  const root = useRef<HTMLDivElement>(null),
    latest = useRef(p)
  latest.current = p
  const api = useRef<{
    dragPart?: (x?: number, y?: number) => boolean
    refresh?: () => void
    aim?: (a: Aim) => void
    zoom?: (s: number) => void
    update?: (x: number, y: number) => void
    point?: (e: PE, v: T.Vector3) => T.Vector3
  }>({})
  const drag = useRef<{ id: string; x: number; y: number } | null>(null)
  const bend = useRef<{
    i: number
    v: T.Vector3
    insert: boolean
    x: number
    y: number
    point: T.Vector3
  } | null>(null)
  const [solo, isolate] = useState(false)
  const [turning, drive] = useState(false)
  const driver = useRef({ start: 0, hole: '' })
  const [temp, preview] = useState<T.Vector3 | null>(null)
  const c = p.rig.lines[p.index]
  const planned = c && route(c, positions)
  const mode = p.mode
  const refocus = (span: number, at = new V(0, 8, 0), side?: Aim['side']) =>
    api.current.aim?.({ at, span, side })
  const pinMode = mode === 'wire' || mode === 'meter'
  const pinUnder = (e: PE) =>
    document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-rigpin]')?.dataset
      .rigpin || ''
  useEffect(() => {
    const { renderer: r, environment } = studio()
    if (!r) return
    const el = root.current!,
      canvas = r.domElement
    el.prepend(canvas)
    const scene = new T.Scene()
    scene.environment = environment
    scene.environmentIntensity = 0.47
    const key = new T.DirectionalLight(0xfff5e7, 2.2),
      rim = new T.DirectionalLight(0xe1eeff, 1.95)
    key.position.set(112, 296, 198)
    rim.position.set(-130, 166, -187)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.normalBias = 0.25
    Object.assign(key.shadow.camera, {
      left: -150,
      right: 150,
      top: 150,
      bottom: -150,
      near: 2,
      far: 720,
    })
    const floor = new T.Mesh(new T.PlaneGeometry(620, 620), new T.ShadowMaterial({ opacity: 0.115 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -31
    floor.receiveShadow = true
    const loom = new T.Group(),
      rubber = new T.Group()
    const bench = new T.Group()
    bench.add(loom)
    scene.add(bench, rubber, key, rim, new T.HemisphereLight(0xf4f9ff, 0xadbaca, 1), floor)
    const shown: Record<string, T.Group> = {}
    const cover = new T.Group()
    bench.add(cover)
    for (const id of body) {
      const m = copyModel(id)
      shown[id] = m
      if (['battery', 'strap0', 'strap1', 'deck', 'cool'].includes(id)) cover.add(m)
      else bench.add(m)
    }
    let ghostId = ''
    const ghostMat = new T.MeshStandardMaterial({
      color: '#08a597',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
    const previewMat = new T.MeshStandardMaterial({ color: '#ff7929', transparent: true, opacity: 0.82 })
    const ghost = new T.Group(),
      floating = new T.Group()
    scene.add(ghost, floating)
    const adapter = new T.Mesh(
      new T.BoxGeometry(14, 5, 6),
      new T.MeshStandardMaterial({ color: '#fc7830' }),
    )
    adapter.position.set(56, 28, -76)
    bench.add(adapter)
    const camera = new T.OrthographicCamera(-130, 130, 130, -130, 0.1, 1900)
    const orbit = new OrbitControls(camera, canvas)
    orbit.minZoom = 0.48
    orbit.maxZoom = 34
    orbit.zoomToCursor = true
    let w = 1,
      h = 1,
      frame = 0,
      dirty = true
    const mark = () => {
      dirty = true
    }
    orbit.addEventListener('change', mark)
    const aim = ({ at, span, side }: Aim) => {
      const offset =
        side === 'top'
          ? new V(0, 510, 0.01)
          : side === 'bottom'
            ? new V(0, -510, 0.01)
            : side === 'back'
              ? new V(56, 106, -480)
              : side === 'front'
                ? new V(163, 158, 480)
                : new V(207, 430, 275)
      orbit.target.copy(at)
      camera.position.copy(at).add(offset)
      camera.zoom = 260 / span
      camera.lookAt(at)
      camera.updateProjectionMatrix()
      orbit.update()
      mark()
    }
    const resize = () => {
      w = el.clientWidth
      h = el.clientHeight
      if (!w || !h) return
      const width = 260 * Math.max(1, w / h)
      camera.left = -width * 0.5
      camera.right = width * 0.5
      camera.top = (width * h) / (2 * w)
      camera.bottom = -camera.top
      camera.updateProjectionMatrix()
      r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
      r.setSize(w, h)
      mark()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    const ndc = (x: number, y: number) => {
      const b = el.getBoundingClientRect()
      return new V(((x - b.left) * 2) / w - 1, 1 - ((y - b.top) * 2) / h, 0)
    }
    function refresh() {
      const state = latest.current
      const id = state.host?.target || ''
      if (ghostId !== id) {
        ghostId = id
        ghost.clear()
        floating.clear()
        floating.visible = false
        if (id)
          for (const [g, mat] of [
            [ghost, ghostMat],
            [floating, previewMat],
          ] as const) {
            const part = copyModel(id)
            part.children.forEach((m) => {
              ;(m as T.Mesh).material = mat
              m.castShadow = false
            })
            g.add(part)
          }
      }
      const angle = (-(state.host?.yaw || 0) * Math.PI) / 180
      shown.fc.rotation.y = angle
      if (id === 'fc') for (const g of [ghost, floating]) g.children[0].rotation.y = angle
      cover.visible = el.classList.contains('withCover')
      adapter.visible = !cover.visible
      const d = bend.current
      if (d && state.mode === 'route') {
        const lines = state.rig.lines.slice(),
          line = lines[state.index]
        const via = line.via.slice()
        via.splice(d.i, d.insert ? 0 : 1, asPoint(d.point))
        const ties = line.ties?.map((t) => (d.insert && t.i >= d.i ? { ...t, i: t.i + 1 } : t))
        lines[state.index] = { ...line, via, ties }
        paint(loom, { ...state, rig: { ...state.rig, lines } })
      } else
        paint(
          loom,
          state.host?.drive && driver.current.start
            ? { ...state, host: { ...state.host, turning: true } }
            : state,
        )
      releaseMeshes(rubber)
      mark()
    }
    api.current = {
      refresh,
      dragPart: (x, y) => {
        mark()
        floating.visible = !!ghostId && x !== undefined && y !== undefined
        if (!floating.visible) return false
        const m = models[ghostId]
        const at = m.at.clone().add(m.anchor)
        const o = at.clone().project(camera),
          q = ndc(x!, y!)
        const snap = Math.hypot(((o.x - q.x) * w) / 2, ((o.y - q.y) * h) / 2) < 36
        floating.position.copy(snap ? new V() : q.setZ(o.z).unproject(camera).sub(at))
        previewMat.color.set(snap ? '#13bba0' : '#ff7929')
        return snap
      },
      aim,
      zoom: (s) => {
        camera.zoom = T.MathUtils.clamp(camera.zoom * s, 0.48, 34)
        camera.updateProjectionMatrix()
        mark()
      },
      update: (x, y) => {
        const id = latest.current.from
        if (!id) return
        const a = oriented(latest.current.host?.yaw)[id],
          end = ndc(x, y).setZ(a.clone().project(camera).z).unproject(camera)
        releaseMeshes(rubber)
        rod(rubber, a, end, 0.64, '#ff772e')
        mark()
      },
      point: (e, v) => {
        const start = bend.current!
        if (e.shiftKey)
          return v
            .clone()
            .setY(v.y + ((start.y - e.clientY) * (camera.top - camera.bottom)) / camera.zoom / h)
        const q = ndc(e.clientX, e.clientY)
        const ray = new T.Raycaster()
        ray.setFromCamera(new T.Vector2(q.x, q.y), camera)
        const result = v.clone()
        if (Math.abs(ray.ray.direction.y) > 0.1)
          ray.ray.intersectPlane(new T.Plane(new V(0, 1, 0), -v.y), result)
        else result.copy(q.setZ(v.clone().project(camera).z).unproject(camera))
        return result
      },
    }
    let sx = 0,
      sy = 0
    const down = (e: PointerEvent) => {
      sx = e.clientX
      sy = e.clientY
    }
    const up = (e: PointerEvent) => {
      if (e.button || Math.hypot(e.clientX - sx, e.clientY - sy) > 4) return
      const q = ndc(e.clientX, e.clientY),
        ray = new T.Raycaster()
      ray.setFromCamera(new T.Vector2(q.x, q.y), camera)
      const hit = ray
        .intersectObjects(loom.children)
        .find((i) => i.object.visible && i.object.userData.line !== undefined)
      if (hit && !latest.current.host?.solid && !['ends', 'bolt', 'meter'].includes(latest.current.mode))
        latest.current.pickLine(hit.object.userData.line)
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointerup', up)
    let spinTime = performance.now(),
      phase = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const host = latest.current.host
      const spinning = host?.spin ?? -1
      const time = performance.now()
      if (spinning >= 0)
        phase += Math.min(80, time - spinTime) * (host?.spinSpeed ?? 0.016) * (host?.ccw ? 1 : -1)
      spinTime = time
      if (spinning >= 0 || host?.shake) dirty = true
      if (!dirty || !w || !h) return
      for (let i = 0; i < 4; i++) shown['motor' + i].rotation.y = i === spinning ? phase : 0
      if (host?.shake) for (const child of loom.children) child.userData.vibrate?.(time)
      dirty = false
      const state = latest.current,
        near = camera.zoom > 3,
        line = state.rig.lines[state.index]
      const only = line && state.mode === 'route' && el.classList.contains('solo')
      for (const child of loom.children) child.visible = !only || child.userData.line === state.index
      bench.rotation.z =
        ((host?.tilt || 0) * Math.PI) / 180 + (host?.shake || 0) * 0.0014 * Math.sin(time * 0.064)
      bench.rotation.x = host?.pose?.[0] || 0
      bench.rotation.y = host?.pose?.[1] || 0
      if (host?.pose) bench.rotation.z = host.pose[2]
      floor.visible = !host?.tilt && !host?.pose
      const isEnd = near && state.mode === 'ends' && !!line
      const isBolt = near && state.mode === 'bolt'
      // Only isolate the working part at close range. Keep original geometry for collision tests.
      for (const [id, obj] of Object.entries(shown)) {
        if (host && !host.parts.includes(id)) {
          obj.visible = false
          continue
        }
        if (only) {
          obj.visible =
            id === pins[line.a].part ||
            id === pins[line.b].part ||
            !!line.ties?.some((t) => t.support === id)
          continue
        }
        obj.visible = isEnd
          ? id === pins[sidePin(line, state.end)].part
          : isBolt
            ? state.bolt.hole.startsWith('m')
              ? ['base', 'motor' + state.bolt.hole[1]].includes(id)
              : state.bolt.hole.startsWith('cam')
                ? ['cam', 'bracket'].includes(id)
                : /^(deck|post|base)/.test(id)
            : true
      }
      cover.visible = el.classList.contains('withCover') || (isBolt && state.bolt.hole.startsWith('lock'))
      if (only && line.ties?.some((t) => t.support === 'deck')) cover.visible = true
      adapter.visible =
        !only &&
        (!host || (host.parts.includes('battery') && !host.solid)) &&
        !cover.visible &&
        (!isEnd || pins[sidePin(line, state.end)].part === 'battery')
      camera.near =
        near && !isEnd && !isBolt
          ? Math.max(0.1, camera.position.distanceTo(orbit.target) - 160 / camera.zoom)
          : 0.1
      camera.updateProjectionMatrix()
      r.render(scene, camera)
      el.querySelectorAll<HTMLElement>('[data-xyz]').forEach((node) => {
        const [x, y, z] = node.dataset.xyz!.split(',').map(Number)
        const q = new V(x, y, z).project(camera)
        if (node.dataset.hole)
          node.style.display =
            isBolt && node.dataset.hole.slice(0, -1) !== state.bolt.hole.slice(0, -1) ? 'none' : ''
        if (node.dataset.rigpin) {
          const pitch = T.MathUtils.clamp(((camera.zoom * Math.min(w, h)) / 260) * 0.85, 9, 18)
          node.style.width = node.style.height = pitch + 'px'
        }
        node.style.left = ((q.x + 1) * w) / 2 + 'px'
        node.style.top = ((1 - q.y) * h) / 2 + 'px'
      })
    }
    resize()
    refresh()
    aim(latest.current.aim)
    tick()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      ghostMat.dispose()
      previewMat.dispose()
      orbit.dispose()
      key.shadow.dispose()
      for (const m of [floor, adapter]) {
        m.material.dispose()
        m.geometry.dispose()
      }
      releaseMeshes(loom)
      releaseMeshes(rubber)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointerup', up)
      canvas.remove()
    }
  }, [])
  useEffect(() => {
    api.current.aim?.(p.aim)
  }, [p.aim])
  useEffect(() => {
    api.current.refresh?.()
  }, [
    p.rig,
    turning,
    p.host?.target,
    p.host?.yaw,
    p.host?.parts,
    p.host?.shake,
    p.host?.spin,
    p.host?.tilt,
    p.host?.pose?.[0],
    p.host?.pose?.[1],
    p.host?.pose?.[2],
    solo,
    p.mode,
    p.index,
    p.end,
    p.from,
    p.board,
    p.black,
    p.red,
    p.bolt,
    p.issues,
    p.heating,
    p.cooling,
    p.canHeat,
    lid,
    clean,
    temp,
  ])
  function setBend(e: PE, i: number, v: T.Vector3, insert: boolean) {
    e.preventDefault()
    e.stopPropagation()
    if (!insert && c.ties?.some((t) => t.i === i)) {
      p.movePoint(i, asPoint(v), false)
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    bend.current = { i, v, insert, x: e.clientX, y: e.clientY, point: v }
  }
  function handle(v: T.Vector3, i: number, insert: boolean) {
    const dragging = bend.current?.i === i && bend.current.insert === insert
    return (
      <button
        key={(insert ? 'add' : 'via') + i}
        data-xyz={(dragging && temp ? temp : v).toArray().join(',')}
        data-bend={insert ? 'add' + i : 'via' + i}
        className={
          'rigDot knot ' + (insert ? 'add' : '') + (p.handle === i && !insert ? ' selected' : '')
        }
        title={insert ? '拖动增加走线点' : '拖动平移 · Shift 拖动调高度'}
        onPointerDown={(e) => setBend(e, i, v, insert)}
        onPointerMove={(e) => {
          const d = bend.current
          if (!d || d.i !== i || d.insert !== insert) return
          d.point = api.current.point!(e, d.v).clampScalar(-150, 150).round()
          preview(d.point)
        }}
        onPointerUp={() => {
          const d = bend.current
          if (!d) return
          bend.current = null
          preview(null)
          p.movePoint(d.i, asPoint(d.point), d.insert)
        }}
        onPointerCancel={() => {
          bend.current = null
          preview(null)
        }}
      >
        {insert ? '+' : i + 1}
      </button>
    )
  }
  return (
    <div
      className={'rigStage ' + (lid ? 'withCover' : '') + (solo ? ' solo' : '')}
      ref={root}
      onPointerMove={(e) => {
        if (p.from) api.current.update?.(e.clientX, e.clientY)
        if (drag.current) show(pinUnder(e))
      }}
    >
      <div className="rigCamera">
        <button title="整机复位" onClick={() => refocus(279)}>
          <RotateCcw />
        </button>
        <button title="放大" onClick={() => api.current.zoom?.(1.4)}>
          <Plus />
        </button>
        <button title="缩小" onClick={() => api.current.zoom?.(0.72)}>
          <Minus />
        </button>
        <button title="俯视" onClick={() => refocus(236, new V(0, 8, 0), 'top')}>
          <ArrowDown />
        </button>
        <button title="仰视" onClick={() => refocus(236, new V(0, 8, 0), 'bottom')}>
          <ArrowUp />
        </button>
        <button title="回到选中位置" onClick={() => api.current.aim?.(p.aim)}>
          <Focus />
        </button>
        <button title="上板、电池和散热器仅切换显示" onClick={() => setLid(!lid)}>
          <Layers />
          {lid ? '透视' : '合盖'}
        </button>
        <button onClick={() => hide(!clean)}>{clean ? '显示标记' : '隐藏标记'}</button>
      </div>
      {p.host && c && mode === 'route' && (
        <button className="airSolo" onClick={() => isolate(!solo)}>
          {solo ? '恢复整机' : '单看此线'}
        </button>
      )}
      {target && landing && (
        <>
          <button
            className="landHere"
            aria-label="安装到定位点"
            data-xyz={landing.toArray().join(',')}
            onClick={p.host?.mount}
          >
            ＋
          </button>
          <button
            className="dragPart"
            aria-label="拖动待装件"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              api.current.dragPart?.(e.clientX, e.clientY)
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                api.current.dragPart?.(e.clientX, e.clientY)
            }}
            onPointerUp={(e) => {
              if (api.current.dragPart?.(e.clientX, e.clientY)) p.host?.mount?.()
              api.current.dragPart?.()
            }}
            onPointerCancel={() => api.current.dragPart?.()}
          >
            ⠿ 拖至绿色定位点
          </button>
        </>
      )}
      {mode === 'bolt' && p.host?.drive && (
        <button
          className={'driveTool ' + (turning ? 'holding' : '')}
          aria-label="手动拧紧"
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            driver.current = { start: performance.now(), hole: p.bolt.hole }
            drive(true)
          }}
          onPointerCancel={() => {
            driver.current.start = 0
            drive(false)
          }}
          onPointerUp={() => {
            const { start, hole } = driver.current
            driver.current.start = 0
            drive(false)
            if (start && hole === p.bolt.hole)
              p.host?.drive?.(Math.min(150, Math.round((performance.now() - start) / 16)))
          }}
        >
          {turning ? '进入绿色区时松开' : '按住施拧 · 松开锁定'}
          <div className="torqueBar">
            <i />
          </div>
        </button>
      )}
      {(p.host?.spin ?? -1) >= 0 && (
        <span className="rotorTag" data-xyz={models['motor' + p.host!.spin].at.toArray().join(',')}>
          M{p.host!.spin! + 1} {p.host?.ccw ? '↺ CCW' : '↻ CW'}
        </span>
      )}
      {!clean &&
        pinMode &&
        Object.entries(positions)
          .filter(([id]) => !p.host || p.host.parts.includes(pins[id].part))
          .map(([id, v]) => {
            const active = p.from === id || p.black === id || p.red === id
            const dim = p.board && pins[id].part !== p.board && !active
            return (
              <button
                key={id}
                data-xyz={v.toArray().join(',')}
                data-rigpin={id}
                aria-label={'模型 ' + pinName(id)}
                title={pinName(id)}
                style={{ '--pad': pins[id].color } as React.CSSProperties}
                className={
                  'rigDot pad ' +
                  (dim ? 'dim ' : '') +
                  (active ? 'active ' : '') +
                  (id === hover ? 'over' : '')
                }
                onPointerEnter={() => show(id)}
                onPointerLeave={() => show('')}
                onPointerDown={(e) => {
                  if (e.button) return
                  e.preventDefault()
                  if (mode === 'wire' && !p.from) {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    drag.current = { id, x: e.clientX, y: e.clientY }
                  }
                  p.choose(id)
                }}
                onPointerUp={(e) => {
                  const d = drag.current
                  drag.current = null
                  if (!d) return
                  const dest = pinUnder(e)
                  if (dest && dest !== d.id && latest.current.from === d.id) latest.current.choose(dest)
                  else if (
                    Math.hypot(d.x - e.clientX, d.y - e.clientY) > 8 &&
                    latest.current.from === d.id
                  )
                    latest.current.choose(d.id)
                  show('')
                }}
                onPointerCancel={() => {
                  drag.current = null
                  if (p.from) p.choose(p.from)
                }}
                onClick={(e) => {
                  if (!e.detail) p.choose(id)
                }}
              />
            )
          })}
      {!clean &&
        mode === 'bolt' &&
        holes
          .filter((h) => !p.host || needs(h.id).every((k) => p.host!.parts.includes(k)))
          .map((h) => (
            <button
              key={h.id}
              data-hole={h.id}
              data-xyz={h.at.toArray().join(',')}
              aria-label={h.name}
              title={h.name}
              className={
                'rigDot hole ' +
                (p.bolt.hole === h.id ? 'active ' : '') +
                (p.rig.screws.some((s) => s.hole === h.id) ? 'filled' : '')
              }
              onClick={() => p.pickHole(h.id)}
            >
              {h.id.startsWith('m')
                ? +h.id.slice(-1) + 1
                : h.id.startsWith('low')
                  ? '底'
                  : h.id.startsWith('lock')
                    ? '上'
                    : '相'}
            </button>
          ))}
      {!clean && mode === 'route' && planned && (
        <>
          {planned.handles.map((v, i) => handle(v, i, true))}
          {planned.anchors.slice(1, -1).map((v, i) => handle(v, i, false))}
        </>
      )}
      {!clean &&
        c &&
        (mode === 'ends' || mode === 'route') &&
        [c.a, c.b].map((id, i) => (
          <button
            key={i}
            className={'rigDot end ' + (p.end === i ? 'active' : '')}
            data-xyz={positions[id].toArray().join(',')}
            onClick={() => p.onEnd(i)}
          >
            {i ? 'B' : 'A'}
          </button>
        ))}
      {mode === 'ends' && c && p.canHeat && (
        <button
          className="rigHot"
          data-xyz={positions[sidePin(c, p.end)].toArray().join(',')}
          aria-label="焊盘加热"
          onPointerDown={(e) => {
            if (e.button === 0) {
              e.currentTarget.setPointerCapture(e.pointerId)
              p.begin()
            }
          }}
          onPointerUp={p.release}
          onPointerCancel={p.release}
          onKeyDown={(e) => {
            if (e.key === ' ' && !e.repeat) p.begin()
          }}
          onKeyUp={(e) => {
            if (e.key === ' ') p.release()
          }}
        >
          {p.cooling ? '冷却中' : p.heating ? '移开 ' + p.heat + '%' : '按住施焊'}
          <span>
            <i style={{ left: p.heat + '%' }} />
          </span>
        </button>
      )}
      {!clean &&
        mode === 'audit' &&
        p.issues.map((issue, i) => (
          <button
            key={i}
            data-xyz={issue.at.toArray().join(',')}
            className="rigDot conflict"
            title={issue.what}
            onClick={() => p.inspect(i)}
          >
            {i + 1}
          </button>
        ))}
      {p.mode === 'ends' && p.heating && <div className="rigTooltip">橙色为过热区　·　松开移走烙铁</div>}
      {hover && pinMode && (
        <div className="rigTooltip">
          {pinName(hover)}　{hover}
        </div>
      )}
      {temp && (
        <div className="rigTooltip">
          X {temp.x}　Y {temp.y}　Z {temp.z} mm
        </div>
      )}
      <div className="rigCompass">
        {mode === 'ends' || mode === 'bolt' ? '近景自动移除遮挡' : '＋Z 机头'}
        　·　拖动旋转　滚轮缩放　右键平移
      </div>
      {!studio().renderer && <div className="fallback">请启用 WebGL 2 查看整机。</div>}
    </div>
  )
}
