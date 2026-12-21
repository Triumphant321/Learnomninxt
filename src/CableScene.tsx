import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { useEffect, useRef, useState, type PointerEvent as PE } from 'react'
import { RotateCcw, Plus, Minus, Focus, Boxes, Move3D } from 'lucide-react'
import { pins, bothEnds, touches, inGroup, type Lead, type Area } from './circuit'
import { copyModel, studio } from './Scene'
import { pinPoint, harness, baked, releaseMeshes, strand } from './cables'
import { built } from './course'

export type Tool = 'wire' | 'cut' | 'black' | 'red'
type Props = {
  area: Area
  index?: number
  wires: Lead[]
  tool: Tool
  from: string
  black: string
  red: string
  choose: (p: string) => void
  cut: (e: Lead) => void
  highlight?: Lead
}
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const half = Math.PI / 2
// Each separated workpiece is rotated as a rigid body. Pins, probes and leads
// share the local transforms, including the underside of the FC.
function arrange(g: Area, parts: Record<string, T.Group>) {
  const place = (name: string, x: number, z: number, yaw = 0, flip = false, y = 0) => {
    const m = parts[name]
    m.rotation.set(0, yaw, flip ? Math.PI : 0, 'YXZ')
    m.position.set(x, y, z)
  }
  switch (g.id) {
    case 'pack':
      place('battery', -15, 9, -0.6)
      return 121
    case 'stack':
      place('esc', -29, 0, half)
      place('fc', 29, 0, -half)
      return 108
    case 'main':
      place('jack', -86, 46, 0, false, -29)
      place('cap', -31, 13, half)
      place('esc', 22, 0, half)
      return 104
    case 'rc':
      place('rx', -24, 0, half)
      place('fc', 23, -5)
      return 90
    case 'input':
      place('esc', -24, 0, -half)
      place('bec', 25, 0, half)
      return 99
    case 'output':
      place('bec', -34, 0, half)
      place('computer', 19, 0)
      return 115
    case 'uart':
      place('fc', -37, 0, -half, true)
      place('computer', 20, 8, half)
      return 125
    case 'usb':
      place('cam', -49, 0, -0.27)
      place('computer', 52, 0, Math.PI)
      return 205
    default: {
      const n = +g.id.slice(-1)
      place('motor' + n, -31, 0, [0, 3.14159, 3.14159, 0][n])
      place('esc', 23, 0, [0, 3.14159, 3.14159, 0][n])
      return 102
    }
  }
}
function probe(group: T.Group, start: T.Vector3, isRed: boolean) {
  const dir = vec(isRed ? 0.34 : -0.34, 0.88, 0.55).normalize()
  const along = (d: number) => start.clone().addScaledVector(dir, d)
  const handle = isRed ? '#db382b' : '#202632'
  const tip = (r: number, r2: number, h: number, d: number, col: string) => {
    const mesh = new T.Mesh(
      new T.CylinderGeometry(r, r2, h, 16),
      new T.MeshStandardMaterial({ color: col, roughness: 0.37 }),
    )
    mesh.position.copy(along(d))
    mesh.quaternion.setFromUnitVectors(vec(0, 1, 0), dir)
    group.add(mesh)
  }
  tip(0.5, 0.09, 6, 3, '#c4c9d0')
  tip(1.6, 0.72, 6, 9, handle)
  tip(2.2, 2.2, 1.2, 12, handle)
  tip(1.55, 1.55, 13, 19, handle)
  group.add(strand(along(25), along(39).add(vec(isRed ? 21 : -21, -3, 40)), handle, 0.69))
}

export function CableScene(props: Props) {
  const { area: g, tool, from, black, red, wires, choose } = props
  const [machine, setMachine] = useState(false)
  const [hover, setHover] = useState('')
  const api = useRef<{
    draw?: () => void
    zoom?: (n: number) => void
    move?: (x: number, y: number) => void
  }>({})
  const root = useRef<HTMLDivElement>(null),
    latest = useRef(props)
  latest.current = props
  const ids = bothEnds(g)
  const drag = useRef<{ id: string; x: number; y: number } | null>(null)
  const at = (e: PE) =>
    document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-pin]')?.dataset.pin
  const start = (e: PE, id: string) => {
    if (e.button !== 0) return
    e.preventDefault()
    if (tool !== 'wire' || from) {
      choose(id)
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id, x: e.clientX, y: e.clientY }
    choose(id)
  }
  const end = (e: PE) => {
    const d = drag.current
    if (!d) return
    drag.current = null
    const dest = at(e)
    if (dest && dest !== d.id && latest.current.from === d.id) latest.current.choose(dest)
    else if (Math.hypot(d.x - e.clientX, d.y - e.clientY) > 7 && latest.current.from === d.id)
      latest.current.choose(d.id)
    setHover('')
  }
  useEffect(() => {
    const { renderer: r, environment } = studio()
    if (!r) return
    const el = root.current!,
      canvas = r.domElement
    el.prepend(canvas)
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-60, 60, 60, -60, 0.1, 1500)
    scene.environment = environment
    scene.environmentIntensity = 0.65
    const sun = new T.DirectionalLight(0xfff4e6, 2.8),
      rim = new T.DirectionalLight(0xd4e5ff, 1.95)
    sun.position.set(125, 260, 132)
    rim.position.set(-160, 130, -140)
    scene.add(sun, rim, new T.HemisphereLight(0xf5faff, 0xabbaca, 1.3))
    const parts: Record<string, T.Group> = {}
    const pinParts = new Set(ids.map((id) => pins[id].part))
    const body = machine ? built(props.index ?? 51).filter((s) => !baked(s)) : []
    for (const id of new Set([...body, ...pinParts])) {
      const m = copyModel(id)
      parts[id] = m
      if (machine && !pinParts.has(id)) {
        if (['guard', 'deck', 'battery', 'strap0', 'strap1', 'cool'].includes(id)) continue
      }
      scene.add(m)
    }
    const width = machine ? 268 : arrange(g, parts)
    const pos = (id: string) => pinPoint(id, parts)
    const loom = new T.Group(),
      tips = new T.Group(),
      pads = new T.Group(),
      pending = new T.Group()
    for (const id of ids) {
      const dot = new T.Mesh(
        new T.SphereGeometry(0.54, 12, 8),
        new T.MeshStandardMaterial({ color: 0xffc149, metalness: 0.39 }),
      )
      dot.position.copy(pos(id))
      pads.add(dot)
    }
    scene.add(loom, tips, pads, pending)
    const orbit = new OrbitControls(camera, canvas)
    orbit.minZoom = 0.46
    orbit.maxZoom = 12
    orbit.zoomToCursor = true
    const center = machine ? vec(0, 5, 0) : vec(0, 3, 0)
    let w = 0,
      h = 0,
      frame = 0,
      dirty = true
    const mark = () => {
      dirty = true
    }
    const reset = () => {
      orbit.target.copy(center)
      camera.position.copy(center).add(machine ? vec(134, 371, 202) : vec(0, 410, 187))
      camera.zoom = 1
      camera.lookAt(center)
      camera.updateProjectionMatrix()
      orbit.update()
      mark()
    }
    orbit.addEventListener('change', mark)
    const size = () => {
      w = el.clientWidth
      h = el.clientHeight
      if (!w || !h) return
      const span = Math.max(
        (width * w) / Math.max(0.47 * w, w - 207),
        (width * (machine ? 0.94 : g.id === 'pack' ? 0.98 : 0.61) * w) / h,
      )
      camera.left = -span / 2
      camera.right = span / 2
      camera.top = (span * h) / (2 * w)
      camera.bottom = -camera.top
      r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
      r.setSize(w, h)
      reset()
    }
    const resize = new ResizeObserver(size)
    resize.observe(el)
    const refresh = () => {
      const p = latest.current
      harness(loom, parts, machine ? p.wires : p.wires.filter((e) => inGroup(g, e)), machine, p.highlight)
      releaseMeshes(tips)
      if (ids.includes(p.black)) probe(tips, pos(p.black), false)
      if (ids.includes(p.red)) probe(tips, pos(p.red), true)
      releaseMeshes(pending)
      mark()
    }
    let cursor: T.Vector3 | undefined
    const move = (x: number, y: number) => {
      if (!latest.current.from) return
      const rect = el.getBoundingClientRect()
      cursor = vec(((x - rect.left) / w) * 2 - 1, 1 - ((y - rect.top) / h) * 2)
      mark()
    }
    api.current = {
      draw: refresh,
      move,
      zoom: (n) => {
        if (!n) return reset()
        camera.zoom = T.MathUtils.clamp(camera.zoom * n, 0.46, 12)
        camera.updateProjectionMatrix()
        orbit.update()
        mark()
      },
    }
    const ray = new T.Raycaster()
    let px = 0,
      py = 0
    const down = (e: PointerEvent) => {
      px = e.clientX
      py = e.clientY
    }
    const up = (e: PointerEvent) => {
      if (e.button || Math.hypot(e.clientX - px, e.clientY - py) > 4) return
      const p = latest.current
      if (p.tool !== 'cut') {
        if (p.from) p.choose(p.from)
        return
      }
      const b = el.getBoundingClientRect()
      ray.setFromCamera(
        new T.Vector2(((e.clientX - b.left) * 2) / w - 1, 1 - ((e.clientY - b.top) * 2) / h),
        camera,
      )
      const wire = ray.intersectObjects(loom.children)[0]?.object.userData.lead
      if (wire && inGroup(g, wire)) p.cut(wire)
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointerup', up)
    const draw = () => {
      frame = requestAnimationFrame(draw)
      if (!dirty || !w || !h) return
      dirty = false
      const p = latest.current
      if (cursor && p.from && ids.includes(p.from)) {
        const a = pos(p.from)
        const b = cursor.clone().setZ(a.clone().project(camera).z).unproject(camera)
        releaseMeshes(pending)
        if (a.distanceTo(b) > 0.3) pending.add(strand(a, b, pins[p.from].color, 0.53))
      } else cursor = undefined
      r.render(scene, camera)
      const rect = el.getBoundingClientRect()
      for (const id of ids) {
        const pt = pos(id).project(camera)
        const x = ((1 + pt.x) * w) / 2,
          y = ((1 - pt.y) * h) / 2
        const button = el.querySelector<HTMLElement>('[data-pad="' + id + '"]')!
        const label = el
          .querySelector<HTMLElement>('[data-labelpin="' + id + '"]')!
          .getBoundingClientRect()
        const line = el.querySelector('[data-path="' + id + '"]')!
        const left = g.left.includes(id)
        const x0 = (left ? label.right : label.left) - rect.left,
          y0 = label.top - rect.top + label.height / 2
        button.style.left = x + 'px'
        button.style.top = y + 'px'
        line.setAttribute('d', 'M' + x0 + ',' + y0 + ' H' + (x0 + (left ? 9 : -9)) + ' L' + x + ',' + y)
      }
    }
    size()
    refresh()
    draw()
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      orbit.dispose()
      for (const m of [pads, tips, loom, pending]) releaseMeshes(m)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointerup', up)
      canvas.remove()
    }
  }, [g.id, machine])
  useEffect(() => api.current.draw?.(), [wires, black, red, props.highlight, from])
  const selected = (id: string) =>
    !id
      ? ''
      : id === from
        ? ' origin'
        : id === hover
          ? ' hover'
          : id === red
            ? ' pos'
            : id === black
              ? ' neg'
              : ''
  const terminal = (id: string, pad: boolean) => {
    const linked = wires.filter((e) => touches(e, id)).length
    return (
      <button
        key={id}
        data-pin={id}
        data-pad={pad ? id : undefined}
        data-labelpin={pad ? undefined : id}
        title={pins[id].label + ' · ' + linked + ' 根线'}
        aria-label={(pad ? '焊盘 ' : '端子 ') + pins[id].label}
        className={(pad ? 'pinPad' : 'pinLabel') + selected(id) + (linked ? ' connected' : '')}
        style={{ '--pin': pins[id].color } as React.CSSProperties}
        onPointerDown={(e) => start(e, id)}
        onPointerUp={end}
        onPointerCancel={() => {
          drag.current = null
          if (from) choose(from)
        }}
        onPointerEnter={() => setHover(id)}
        onPointerLeave={() => setHover('')}
        onClick={(e) => {
          if (!e.detail) choose(id)
        }}
      >
        {!pad && (
          <>
            <i />
            {pins[id].label}
            {linked > 0 && <small>{linked}</small>}
          </>
        )}
      </button>
    )
  }
  return (
    <>
      <div className="scopeTitle">
        <b>{g.ends[0]}</b>
        <div>
          {g.id !== 'pack' && (
            <button onClick={() => setMachine((m) => !m)}>
              {machine ? <Focus /> : <Boxes />}
              {machine ? '局部特写' : '机身透视'}
            </button>
          )}
          <button title="缩小" onClick={() => api.current.zoom?.(0.8)}>
            <Minus />
          </button>
          <button title="放大" onClick={() => api.current.zoom?.(1.25)}>
            <Plus />
          </button>
          <button title="复位视角" onClick={() => api.current.zoom?.(0)}>
            <RotateCcw />
          </button>
        </div>
        <b>{g.ends[1]}</b>
      </div>
      <div
        className={'scope tool-' + tool}
        ref={root}
        onPointerMove={(e) => {
          api.current.move?.(e.clientX, e.clientY)
          if (drag.current) setHover(at(e) || '')
        }}
      >
        <svg>
          {ids.map((id) => (
            <path key={id} data-path={id} className={selected(id)} />
          ))}
        </svg>
        {ids.map((id) => terminal(id, true))}
        {[g.left, g.right].map((list, i) => (
          <div key={i} className={'bank bank' + i}>
            {list.map((id) => terminal(id, false))}
          </div>
        ))}
        <span className="orbitHelp">
          <Move3D size={13} />
          拖动旋转 · 滚轮缩放 · 右键平移
        </span>
        {!studio().renderer && (
          <div className="fallback">需在 Chrome 或 Edge 中启用 WebGL 2。可用两侧端子继续操作。</div>
        )}
      </div>
    </>
  )
}
