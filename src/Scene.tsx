import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { useEffect, useRef, useState } from 'react'
import {
  Box,
  Boxes,
  Scan,
  Plus,
  Minus,
  RotateCcw,
  Tags,
  Maximize,
  Minimize,
  Move3D,
  Rotate3d,
  Mouse,
  MousePointer2,
  Focus,
  EyeOff,
  Undo2,
  ArrowUp,
  ArrowDown,
} from 'lucide-react'
import { baked, harness, releaseMeshes } from './cables'
import type { Lead } from './circuit'
import { aircraft, type Item } from './model'
import { byId, parts } from './parts'
const all = aircraft(),
  vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export const models = Object.fromEntries(all.map((item) => [item.id, item])) as Record<string, Item>
const thumbs: Record<string, string> = {}
const scene = new T.Scene()
const machine = new T.Group()
scene.add(machine)
const camera = new T.OrthographicCamera(-150, 150, 150, -150, 0.1, 2400)
const home = vec(0.53, 0.74, 1).normalize()
let renderer: T.WebGLRenderer | undefined
const matBackup = new Map<T.Mesh, T.Material>()
const ghost = new T.MeshBasicMaterial({
  color: 0xff803c,
  transparent: true,
  opacity: 0.23,
  depthWrite: false,
})
const key = new T.DirectionalLight(0xfff6ec, 2.25)
key.position.set(85, 250, 150)
key.castShadow = true
key.shadow.mapSize.set(1536, 1536)
Object.assign(key.shadow.camera, { left: -186, right: 186, top: 186, bottom: -186, near: 2, far: 650 })
key.shadow.normalBias = 0.45
key.shadow.bias = -0.00038
key.shadow.radius = 3
const rim = new T.DirectionalLight(0xdde9ff, 2.2)
rim.position.set(-140, 115, -140)
scene.add(new T.HemisphereLight(0xf5faff, 0xb1bfcf, 1.12), key, rim)
const plane = new T.Mesh(new T.PlaneGeometry(900, 900), new T.ShadowMaterial({ opacity: 0.116 }))
plane.position.y = -30
plane.rotation.x = -Math.PI / 2
plane.receiveShadow = true
scene.add(plane)
for (const item of all) {
  machine.add(item.node)
  item.node.children.forEach((c) => {
    const m = c as T.Mesh<T.BufferGeometry, T.Material>
    matBackup.set(m, m.material)
  })
}
const pick = (part: string) => all.find((t) => t.part === part)!
function bounds(item: Item) {
  const b = new T.Box3().setFromObject(item.node)
  return { center: b.getCenter(vec()), radius: b.getSize(vec()).length() / 2 }
}
function fit(w: number, h: number, width: number) {
  camera.left = -width / 2
  camera.right = width / 2
  camera.top = (width * h) / w / 2
  camera.bottom = -camera.top
  camera.updateProjectionMatrix()
}
export function initScene() {
  try {
    renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  } catch {
    return
  }
  const r = renderer
  const pm = new T.PMREMGenerator(r)
  const room = new RoomEnvironment()
  scene.environment = pm.fromScene(room, 0.045).texture
  scene.environmentIntensity = 0.59
  pm.dispose()
  room.dispose()
  r.setSize(384, 250)
  plane.visible = false
  for (const it of all) it.node.visible = false
  for (const part of parts) {
    const it = pick(part.id)
    it.node.visible = true
    const { center, radius } = bounds(it)
    camera.position
      .copy(center)
      .addScaledVector(part.id === 'cam' ? vec(0.41, 0.39, 1).normalize() : home, 490)
    camera.lookAt(center)
    fit(384, 250, radius * (part.id === 'cam' ? 2.37 : 3.06))
    r.render(scene, camera)
    thumbs[part.id] = r.domElement.toDataURL()
    it.node.visible = false
  }
  r.shadowMap.enabled = true
  r.shadowMap.type = T.PCFShadowMap
}
export function studio() {
  return { renderer, environment: scene.environment }
}
export function copyModel(id: string) {
  const source = models[id],
    node = source.node.clone()
  node.position.copy(source.at)
  node.rotation.set(0, 0, 0)
  node.visible = true
  node.children.forEach((c, i) => {
    const m = c as T.Mesh
    m.material = matBackup.get(source.node.children[i] as T.Mesh)!
    m.castShadow = true
  })
  return node
}
export function Thumb({ id }: { id: string }) {
  return thumbs[id] ? <img alt="" draggable={false} src={thumbs[id]} /> : <Box />
}
export type ViewProps = {
  part?: string
  onPick?: (p: string) => void
  installed?: string[]
  targets?: string[]
  onPlace?: (id: string, from?: string) => void
  spinning?: number
  pose?: number
  wires?: Lead[]
  dragId?: string
}
const presets: Record<string, T.Vector3> = {
  home,
  top: vec(0, 1, -0.0001),
  bottom: vec(0, -1, 0.0001),
  back: vec(-0.5, 0.45, -1),
  side: vec(1, 0.18, 0.1),
}
export function Scene(props: ViewProps) {
  const { part = 'cam', installed, targets = [], onPlace } = props
  const build = !!installed
  const ref = useRef<HTMLDivElement>(null),
    root = useRef<HTMLDivElement>(null),
    api = useRef<any>({})
  const [mode, setMode] = useState('whole'),
    [labels, setLabels] = useState(true),
    [spread, setSpread] = useState(80),
    [full, setFull] = useState(false),
    [hidden, hide] = useState<string[]>([])
  const state = useRef({ ...props, mode, spread, part, targets, hidden })
  state.current = { ...props, mode, spread, part, targets, hidden }
  const fullMode = () => {
    setFull((f) => !f)
  }
  useEffect(() => {
    const el = ref.current!,
      r = renderer
    if (!r) return
    const canvas = r.domElement
    el.prepend(canvas)
    const loom = new T.Group()
    machine.add(loom)
    const controls = new OrbitControls(camera, canvas)
    controls.enableDamping = true
    controls.dampingFactor = 0.17
    controls.minZoom = 0.46
    controls.maxZoom = 9
    controls.zoomSpeed = 1.12
    controls.enablePan = true
    let w = 1,
      h = 1,
      frame = 0,
      dirty = true,
      curSpread = 0,
      animating = false,
      focus = '',
      dir = 'home',
      world = 300
    let selectedPart: string | undefined
    const aim = () => {
      const { mode, part, targets } = state.current
      const t = targets.length === 1 ? models[targets[0]] : undefined
      const focused = mode === 'single' ? pick(part) : focus ? models[focus] : undefined
      let center = vec(0, 7, 0),
        width = 304,
        height = 276
      if (build) {
        width = 289
        height = 226
      }
      if (mode === 'explode') {
        center.y += state.current.spread * 0.32
        center.z += 6
        width += state.current.spread * 0.87
        height += state.current.spread * 2.4
      }
      if (focused) {
        const b = bounds(focused)
        center = b.center
        width = b.radius * 2.76
        height = b.radius * 2.48
      } else if (build && targets.length && !t?.id.startsWith('prop')) {
        const b = new T.Box3()
        for (const id of targets) b.expandByObject(models[id].node)
        const size = b.getSize(vec())
        const d = Math.max(size.x, size.y, size.z)
        if (d < 102 && targets[0] !== 'base' && targets[0] !== 'guard') {
          center = b.getCenter(vec())
          width = Math.max(d * 2.1, 80)
          height = Math.max(d * 1.62, 68)
        }
      }
      world = Math.max(width, (height * w) / h)
      camera.zoom = 1
      controls.target.copy(center)
      camera.position.copy(center).addScaledVector(presets[dir].clone().normalize(), 580)
      camera.lookAt(center)
      fit(w, h, world)
      controls.update()
      dirty = true
    }
    const resize = new ResizeObserver(() => {
      w = el.clientWidth
      h = el.clientHeight
      if (!w || !h) return
      r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
      r.setSize(w, h)
      aim()
    })
    resize.observe(el)
    const mark = () => {
      dirty = true
    }
    controls.addEventListener('change', mark)
    const setVisible = (reset: boolean) => {
      const { mode, part, installed, targets, pose } = state.current
      const wanted = new Set(installed)
      const single = pick(part)
      machine.rotation.set(0, 0, 0)
      if (pose !== undefined)
        machine.rotation.set(
          [0, Math.PI, Math.PI / 2, -Math.PI / 2, 0, 0][pose] || 0,
          0,
          [0, 0, 0, 0, -Math.PI / 2, Math.PI / 2][pose] || 0,
        )
      for (const item of all) {
        const isGhost = targets.includes(item.id)
        item.node.visible = installed
          ? wanted.has(item.id) || isGhost
          : mode === 'single'
            ? item === single
            : !state.current.hidden.includes(item.part)
        if (state.current.wires && baked(item.id)) item.node.visible = false
        item.node.position.copy(item.at).addScaledVector(item.offset, curSpread)
        item.node.rotation.set(0, 0, 0)
        for (const mesh of item.node.children as T.Mesh[]) {
          mesh.material = isGhost ? ghost : matBackup.get(mesh)!
          mesh.castShadow = !isGhost
        }
      }
      if (state.current.wires)
        harness(
          loom,
          Object.fromEntries(all.filter((t) => t.node.visible).map((t) => [t.id, t.node])),
          state.current.wires,
          true,
        )
      plane.visible = mode === 'whole' && pose === undefined
      if (reset || (mode === 'single' && selectedPart !== part)) {
        dir = 'home'
        focus = ''
        if (build && /^(low|hub|motor|prop)/.test(targets[0] || '')) dir = 'bottom'
        if (build && /^(m\ds|nut|lock|stud|grom|post)/.test(targets[0] || '')) dir = 'top'
        if (build && targets[0]?.startsWith('camS')) dir = 'back'
        aim()
      }
      selectedPart = part
      dirty = true
    }
    api.current = {
      view: (d: string) => {
        dir = d
        focus = ''
        aim()
      },
      zoom: (f: number) => {
        camera.zoom = T.MathUtils.clamp(camera.zoom * f, 0.46, 9)
        camera.updateProjectionMatrix()
        dirty = true
      },
      show: setVisible,
    }
    const ray = new T.Raycaster()
    function hit(e: PointerEvent) {
      const rect = el.getBoundingClientRect()
      ray.setFromCamera(
        new T.Vector2((2 * (e.clientX - rect.left)) / w - 1, 1 - (2 * (e.clientY - rect.top)) / h),
        camera,
      )
      return ray.intersectObjects(
        all.filter((i) => i.node.visible).map((i) => i.node),
        true,
      )[0]?.object.userData.item
    }
    // Follow the cursor on a plane through the prospective mounting point.
    let preview: T.Group | undefined,
      landing = '',
      seated: { id: string; time: number } | undefined
    const clearDrag = () => {
      if (preview) scene.remove(preview)
      preview = undefined
      landing = ''
      root.current?.querySelector('.snap')?.classList.remove('snap')
      dirty = true
    }
    const over = (e: DragEvent) => {
      const s = state.current,
        id = s.dragId
      if (!s.onPlace || !id || !s.targets.length) return
      e.preventDefault()
      if (!preview) {
        preview = copyModel(id)
        scene.add(preview)
      }
      const box = el.getBoundingClientRect(),
        x = e.clientX - box.left,
        y = e.clientY - box.top
      let best = 38
      landing = ''
      for (const k of s.targets) {
        const [tx, ty] = project(models[k])
        const d = Math.hypot(x - tx, y - ty)
        if (d < best) {
          landing = k
          best = d
        }
      }
      const target = models[landing || s.targets[0]]
      const at = target.at.clone().add(target.anchor)
      const depth = at.clone().project(camera).z
      const world = landing
        ? at
        : new T.Vector3((x / w) * 2 - 1, 1 - (y / h) * 2, depth).unproject(camera)
      preview.position
        .copy(world.sub(models[id].anchor))
        .addScaledVector(camera.position.clone().sub(controls.target).normalize(), landing ? 2 : 11)
      root.current
        ?.querySelectorAll<HTMLElement>('[data-anchor]')
        .forEach((b) => b.classList.toggle('snap', b.dataset.anchor === landing))
      dirty = true
    }
    const drop = (e: DragEvent) => {
      if (!state.current.onPlace || !preview) return
      e.preventDefault()
      state.current.onPlace(landing || '', e.dataTransfer?.getData('text/plain'))
      clearDrag()
    }
    api.current.seat = (id: string) => {
      seated = { id, time: performance.now() }
    }
    const outer = root.current!
    outer.addEventListener('dragover', over)
    outer.addEventListener('drop', drop)
    window.addEventListener('dragend', clearDrag)
    let px = 0,
      py = 0
    const down = (e: PointerEvent) => {
      px = e.clientX
      py = e.clientY
    }
    const up = (e: PointerEvent) => {
      if (e.button || Math.hypot(e.clientX - px, e.clientY - py) > 4) return
      const id = hit(e)
      if (!id) return
      if (build) state.current.onPlace?.(id)
      else state.current.onPick?.(models[id].part)
    }
    const hover = (e: PointerEvent) => {
      if (e.buttons) return
      const id = hit(e)
      canvas.style.cursor = id ? 'pointer' : 'grab'
      canvas.title = id ? byId[models[id].part].name : ''
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointermove', hover)
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFull(false)
    }
    window.addEventListener('keydown', esc)
    function project(item: Item) {
      let point = item.node.localToWorld(item.anchor.clone()).project(camera)
      return [((point.x + 1) * w) / 2, ((1 - point.y) * h) / 2]
    }
    const draw = () => {
      frame = requestAnimationFrame(draw)
      controls.update()
      const { mode, spread, spinning } = state.current
      const target = mode === 'explode' ? spread / 100 : 0
      animating = Math.abs(curSpread - target) > 0.001
      if (animating) {
        curSpread += (target - curSpread) * 0.14
        for (const it of all) it.node.position.copy(it.at).addScaledVector(it.offset, curSpread)
        dirty = true
      }
      if (spinning !== undefined && spinning >= 0) {
        models['motor' + spinning].node.rotation.y += spinning < 2 ? 0.11 : -0.11
        dirty = true
      }
      if (seated) {
        const p = Math.min(1, (performance.now() - seated.time) / 320)
        const item = models[seated.id]
        const screw = /^(m\ds|nut|lock|stud|low|hub|camS)/.test(item.id)
        const direction = /^(low|hub|motor|prop)/.test(item.id) ? -1 : 1
        item.node.position.copy(item.at)
        const lift = (1 - p) ** 2 * (screw ? 6 : 14)
        if (item.id.startsWith('camS')) {
          item.node.position.z -= lift
          item.node.rotation.z = -2 * Math.PI * (1 - p)
        } else {
          item.node.position.y += direction * lift
          if (screw) item.node.rotation.y = -Math.PI * 2 * (1 - p)
        }
        dirty = true
        if (p >= 1) seated = undefined
      }
      if (!dirty || !w || !h) return
      dirty = false
      r.render(scene, camera)
      const parent = root.current!
      parent.querySelectorAll<HTMLElement>('[data-anchor]').forEach((t) => {
        const id = t.dataset.anchor!,
          item = models[id]
        if (!item) return
        const [x, y] = project(item)
        t.style.left = x + 'px'
        t.style.top = y + 'px'
      })
      parent.querySelectorAll<HTMLElement>('[data-label]').forEach((t) => {
        const id = t.dataset.label!,
          it = models[id] || pick(id)
        const [x, y] = project(it)
        const tx = Number(t.dataset.x) * w,
          ty = Number(t.dataset.y) * h
        const toX = tx + (tx < w / 2 ? 1 : -1) * t.offsetWidth * 0.45
        t.style.left = tx + 'px'
        t.style.top = ty + 'px'
        const line = parent.querySelector<SVGPathElement>('[data-line="' + id + '"]')!
        const dot = parent.querySelector<SVGCircleElement>('[data-dot="' + id + '"]')!
        line.setAttribute(
          'd',
          'M' + toX + ',' + ty + ' L' + (x + toX) * 0.5 + ',' + ty + ' L' + x + ',' + y,
        )
        dot.setAttribute('cx', String(x))
        dot.setAttribute('cy', String(y))
      })
      const axes = parent.querySelectorAll<SVGLineElement>('.axes line')
      axes.forEach((l, i) => {
        let p = vec(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0).applyQuaternion(
          camera.quaternion.clone().invert(),
        )
        l.setAttribute('x2', String(30 + 23 * p.x))
        l.setAttribute('y2', String(30 - 23 * p.y))
        const text = l.nextElementSibling!
        text.setAttribute('x', String(30 + 31 * p.x))
        text.setAttribute('y', String(33 - 31 * p.y))
      })
    }
    setVisible(true)
    draw()
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      controls.dispose()
      window.removeEventListener('keydown', esc)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointermove', hover)
      outer.removeEventListener('dragover', over)
      outer.removeEventListener('drop', drop)
      window.removeEventListener('dragend', clearDrag)
      clearDrag()
      if (seated) models[seated.id].node.rotation.set(0, 0, 0)
      releaseMeshes(loom)
      machine.remove(loom)
      canvas.remove()
    }
  }, [])
  const targetKey = targets.join('|')
  const lastTarget = useRef(targets[0])
  useEffect(() => {
    const prev = lastTarget.current
    if (prev && installed?.includes(prev)) api.current.seat?.(prev)
    lastTarget.current = targets[0]
  }, [targetKey])
  useEffect(() => {
    api.current.show?.(true)
  }, [mode, props.pose])
  useEffect(() => {
    api.current.show?.(false)
  }, [part, labels, spread, installed, props.spinning, hidden, targetKey])
  let tags: [string, number, number][] = [
    ['battery', 0.235, 0.23],
    ['jack', 0.77, 0.25],
    ['guard', 0.135, 0.46],
    ['motor2', 0.81, 0.72],
    ['cam', 0.26, 0.77],
  ]
  if (part === 'cool' || part === 'computer') tags[2] = [part, 0.19, 0.4]
  if (!tags.some((t) => models[t[0]]?.part === part || t[0] === part)) tags[1][0] = part
  if (build || !labels || mode === 'single') tags = []
  if (mode === 'explode' && tags.length)
    tags = [
      ['battery', 0.24, 0.21],
      ['cam', 0.17, 0.64],
      ['motor2', 0.8, 0.68],
      ['esc', 0.81, 0.41],
      [['battery', 'cam', 'motor', 'esc'].includes(part) ? 'fc' : part, 0.16, 0.385],
    ]
  const tools = [
    { name: '放大', icon: Plus, fn: () => api.current.zoom?.(1.24) },
    { name: '缩小', icon: Minus, fn: () => api.current.zoom?.(0.81) },
    { name: '重置视角', icon: RotateCcw, fn: () => api.current.view?.('home') },
    { name: '俯视', icon: ArrowDown, fn: () => api.current.view?.('top') },
    { name: '仰视', icon: ArrowUp, fn: () => api.current.view?.('bottom') },
    { name: '全屏查看', icon: full ? Minimize : Maximize, fn: fullMode },
  ]
  tags = tags.filter(([id]) => !hidden.includes(models[id]?.part || id))
  return (
    <div className={'scene ' + (full ? 'fullscreen ' : '') + (build ? 'buildview' : '')} ref={root}>
      <div className="viewport" ref={ref} />
      {!renderer && (
        <div className="fallback">
          当前浏览器未启用 WebGL 2。请用开启硬件加速的 Chrome 或 Edge 打开。仍可使用右侧操作或手册。
        </div>
      )}
      {!build && (
        <div className="sceneHeading">
          <div className="tiny">
            <span className="live" /> 交互模型 <span>/</span>{' '}
            {mode === 'whole' ? '整机视图' : mode === 'explode' ? '分解视图' : '单件视图'}
          </div>
          <h1>
            {mode === 'single' ? (
              byId[part].name
            ) : (
              <>
                OmniNxt <span>Stereo</span>
              </>
            )}
          </h1>
        </div>
      )}
      <div className="tools">
        {tools.map((t) => (
          <button key={t.name} className="icon" title={t.name} aria-label={t.name} onClick={t.fn}>
            <t.icon size={17} />
          </button>
        ))}
      </div>
      {!build && mode !== 'single' && (
        <div className="dissect">
          <button
            title="隐藏当前部件，查看下层"
            disabled={hidden.includes(part) || hidden.length >= parts.length - 1}
            onClick={() => hide([...hidden, part])}
          >
            <EyeOff size={14} />
            隐藏选中
          </button>
          {hidden.length > 0 && (
            <>
              <button onClick={() => hide(hidden.slice(0, -1))}>
                <Undo2 size={14} />
                撤销
              </button>
              <button onClick={() => hide([])}>恢复全部 ({hidden.length})</button>
            </>
          )}
        </div>
      )}
      <svg className="axes" viewBox="-7 -7 74 74">
        {['#e56d49', '#32a27e', '#558cca'].map((c, i) => (
          <g key={i} stroke={c}>
            <line x1="30" y1="30" strokeWidth="2" />
            <text textAnchor="middle" fontSize="10" stroke="none" fill={c}>
              {'XYZ'[i]}
            </text>
          </g>
        ))}
        <circle cx="30" cy="30" r="3" fill="#85909c" />
      </svg>
      <svg className="leaders">
        {tags.map(([id]) => (
          <g key={id} className={models[id]?.part === part || id === part ? 'chosen' : ''}>
            <path data-line={id} />
            <circle data-dot={id} r="5" />
          </g>
        ))}
      </svg>
      {tags.map(([id, x, y]) => {
        const k = models[id]?.part || id
        return (
          <button
            key={id}
            data-label={id}
            data-x={x}
            data-y={y}
            className={'tag ' + (k === part ? 'sel' : '')}
            onClick={() => props.onPick?.(k)}
          >
            {byId[k].name}
          </button>
        )
      })}
      {onPlace &&
        targets.map((id, i) => (
          <button
            key={id}
            aria-label={'安装位 ' + (i + 1)}
            data-anchor={id}
            className={'socket ' + (i === 0 ? 'first' : '')}
            onClick={() => onPlace?.(id)}
          >
            {targets.length === 1 ? <Plus size={16} /> : i + 1}
          </button>
        ))}
      {!build && (
        <div className="viewSelect">
          {mode === 'explode' && (
            <label className="slider">
              拆解程度
              <input
                aria-label="拆解程度"
                type="range"
                min="0"
                max="100"
                value={spread}
                onChange={(e) => setSpread(+e.target.value)}
              />
              {spread}%
            </label>
          )}
          <div className="tabs">
            {[
              ['whole', '整机', Box],
              ['explode', '爆炸图', Boxes],
              ['single', '单件', Focus],
            ].map(([id, name, Icon]: any) => (
              <button key={id} className={mode === id ? 'active' : ''} onClick={() => setMode(id)}>
                <Icon size={16} />
                {name}
              </button>
            ))}
            <i />
            <button
              title="切换部件标注"
              className={labels && mode !== 'single' ? 'lit' : ''}
              disabled={mode === 'single'}
              onClick={() => setLabels(!labels)}
            >
              <Tags size={16} />
              标注
            </button>
          </div>
        </div>
      )}
      <div className="mouseHelp">
        <Rotate3d />
        拖动旋转 <Mouse />
        滚轮缩放 <Move3D />
        右键平移 <MousePointer2 />
        {build ? '点击安装位' : '点击部件'}
      </div>
      {build && (
        <button className="resetFocus compact" onClick={() => api.current.view?.('home')}>
          <Scan size={15} />
          定位
        </button>
      )}
    </div>
  )
}
