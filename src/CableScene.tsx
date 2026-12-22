import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { useEffect, useRef, useState, type PointerEvent as PE } from 'react'
import { RotateCcw, Plus, Minus, Focus, Boxes, Move3D, ScanSearch } from 'lucide-react'
import { leadColor, pins, bothEnds, touches, inGroup, type Lead, type Area } from './circuit'
import { copyModel, studio } from './Scene'
import { pinPoint, harness, baked, releaseMeshes, strand } from './cables'
import { built } from './course'

export type Tool = 'wire' | 'cut' | 'move' | 'black' | 'red'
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
  moving?: Lead
  indicators: { esc: boolean; fc: boolean; bec: boolean; rx: boolean; computer: boolean }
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
  const dir = vec(isRed ? 0.84 : -0.84, 0.79, 0.82).normalize()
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
  tip(0.5, 0.13, 6, 3, '#8f959d')
  tip(1.6, 0.72, 6, 9, handle)
  tip(2.2, 2.2, 1.2, 12, handle)
  tip(1.55, 1.55, 13, 19, handle)
  for (let j = 0; j < 4; j++) tip(1.68, 1.68, 0.56, 14 + 1.25 * j, handle)
  tip(1.05, 1.4, 3, 26, handle)
  group.add(strand(along(27), along(40).add(vec(isRed ? 17 : -17, 0, 160)), handle, 0.69))
}

export function CableScene(props: Props) {
  const { area: g, tool, from, black, red, wires, choose } = props
  const [machine, setMachine] = useState(false)
  const [hover, setHover] = useState('')
  const api = useRef<{
    draw?: () => void
    zoom?: (n: number) => void
    focus?: () => void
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
    if ((tool !== 'wire' && tool !== 'move') || from) {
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
    scene.environmentIntensity = 0.49
    const sun = new T.DirectionalLight(0xfff4e6, 2.25),
      rim = new T.DirectionalLight(0xd4e5ff, 1.65)
    sun.position.set(125, 260, 132)
    rim.position.set(-160, 130, -140)
    scene.add(sun, rim, new T.HemisphereLight(0xf5faff, 0xabbaca, 0.86))
    sun.castShadow = true
    const reach = machine ? 151 : 98
    Object.assign(sun.shadow.camera, {
      left: -reach,
      right: reach,
      top: reach,
      bottom: -reach,
      near: 3,
      far: 680,
    })
    sun.shadow.normalBias = 0.14
    sun.shadow.mapSize.set(1024, 1024)
    const mat = new T.ShadowMaterial({ opacity: 0.115 })
    const floor = new T.Mesh(new T.PlaneGeometry(540, 500), mat)
    floor.rotation.x = -half
    floor.position.y = machine ? -28 : g.id === 'pack' ? -32 : g.id === 'usb' ? -15 : -7
    floor.receiveShadow = true
    scene.add(floor)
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
    const width = machine ? 246 : arrange(g, parts)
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
    // Arrange leader labels in projected pin order once. Keep them steady while orbiting.
    if (!machine)
      for (const id of ids) {
        const p = pos(id)
        const button = el.querySelector<HTMLElement>('[data-labelpin="' + id + '"]')
        if (button) button.style.order = String(Math.round(100 * (p.z + 0.17 * p.x)))
      }
    const leds: Record<string, T.Mesh<T.SphereGeometry, T.MeshBasicMaterial>> = {}
    const ledPositions: Record<string, [number, number, number]> = {
      esc: [-8, 1.95, 3],
      fc: [9, 1.67, 0],
      bec: [5, 1.9, -7],
      rx: [-12, 1.74, 0],
      computer: [19, 6.75, 5],
    }
    for (const [name, xyz] of Object.entries(ledPositions)) {
      const board = parts[name]
      if (!board) continue
      const led = new T.Mesh(
        new T.SphereGeometry(0.82, 10, 7),
        new T.MeshBasicMaterial({ color: 0x47565e }),
      )
      led.position
        .set(...xyz)
        .applyQuaternion(board.quaternion)
        .add(board.position)
      leds[name] = led
      pads.add(led)
    }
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
      camera.position.copy(center).add(machine ? vec(134, 371, 202) : vec(-38, 383, 225))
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
      for (const [key, led] of Object.entries(leds)) {
        led.material.color.setHex(p.indicators[key as keyof Props['indicators']] ? 0x51ff87 : 0x48585d)
      }
      harness(
        loom,
        parts,
        p.wires.filter((e) => e !== p.moving && (machine || inGroup(g, e))),
        machine,
        p.highlight,
      )
      if (p.moving && p.from && !cursor) cursor = pos(p.from).project(camera)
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
      focus: () => {
        const points = ids.map(pos)
        const target = new T.Box3().setFromPoints(points).getCenter(vec())
        orbit.target.copy(target)
        camera.position.copy(target).add(machine ? vec(170, 311, 227) : vec(0, 427, 100))
        camera.lookAt(target)
        camera.zoom = 1
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        const projected = points.map((p) => p.project(camera))
        const largest = Math.max(
          0.085,
          ...projected.flatMap((p) => [
            (Math.abs(p.x) * w) / Math.max(0.48 * w, w - 246),
            Math.abs(p.y) * 1.36,
          ]),
        )
        camera.zoom = T.MathUtils.clamp(0.83 / largest, 1.1, 10)
        camera.updateProjectionMatrix()
        orbit.update()
        mark()
      },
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
        const anchor = p.moving ? (p.moving.a === p.from ? p.moving.b : p.moving.a) : p.from
        const a = pos(anchor)
        const b = cursor.clone().setZ(a.clone().project(camera).z).unproject(camera)
        releaseMeshes(pending)
        if (a.distanceTo(b) > 0.3)
          pending.add(strand(a, b, p.moving ? leadColor(p.moving) : pins[p.from].color, 0.53))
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
        const nearest = Math.min(
          ...ids
            .filter((k) => k !== id)
            .map((k) => {
              const t = pos(k).project(camera)
              return Math.hypot((pt.x - t.x) * w * 0.5, (pt.y - t.y) * h * 0.5)
            }),
        )
        const diameter = Math.min(18, Math.max(6, nearest * 0.91))
        button.style.width = button.style.height = diameter + 'px'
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
      sun.shadow.dispose()
      floor.geometry.dispose()
      mat.dispose()
      for (const m of [pads, tips, loom, pending]) releaseMeshes(m)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointerup', up)
      canvas.remove()
    }
  }, [g.id, machine])
  useEffect(
    () => api.current.draw?.(),
    [wires, black, red, props.highlight, props.moving, from, ...Object.values(props.indicators)],
  )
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
          <button
            className="focusPins"
            title="放大针脚"
            aria-label="放大针脚"
            onClick={() => api.current.focus?.()}
          >
            <ScanSearch />
            <span>针脚</span>
          </button>
          <button title="缩小" onClick={() => api.current.zoom?.(0.8)}>
            <Minus />
          </button>
          <button title="放大" onClick={() => api.current.zoom?.(1.25)}>
            <Plus />
          </button>
          <button
            className="homePins"
            title="复位视角"
            aria-label="复位视角"
            onClick={() => api.current.zoom?.(0)}
          >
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
