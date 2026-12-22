import { useState, useMemo, useEffect, useRef } from 'react'
import { Vector3 as V } from 'three'
import {
  Cable,
  Route,
  Flame,
  Drill,
  Activity,
  ScanLine,
  Undo2,
  Redo2,
  Scissors,
  Trash2,
  Power,
  Crosshair,
  ChevronRight,
  ArrowRight,
  Plus,
  RotateCcw,
  Check,
} from 'lucide-react'
import { type Lead, type Point, pins, allWires, same, type Range } from './circuit'
import { RigView, oriented, installedSkins, type Aim, type Mode } from './RigView'
import { inspect, support, type Issue } from './clearance'
import {
  holes,
  seats,
  initialScrew,
  stock,
  boardNames,
  portLabel,
  makeCable,
  blankEnd,
  finishEnd,
  shaft,
  supplyModel,
  sidePin,
  stripTarget,
  pinName,
  route,
  labelLine,
  prefab,
  method,
  validRig,
  type Cable as Line,
  type Rig,
  type Screw,
  type End,
} from './fabrication'
import { activePin, missing, service, tighten, torqueState, type Plane } from './airframe'
import './rig.css'

const modes = [
  ['wire', '选端', Cable],
  ['route', '走线裁线', Route],
  ['ends', '端头加工', Flame],
  ['bolt', '螺钉', Drill],
  ['meter', '测量', Activity],
  ['audit', '查干涉', ScanLine],
] as const
const home: Aim = { at: new V(0, 8, 0), span: 279 }
const swatches = ['#ec4c31', '#273543', '#eab134', '#2788db', '#26a179', '#bef0fa', '#ae63ca']
const fmt = (v: number) => v.toFixed(1)
const number = (p: Point) => p.map(Math.round).join(' / ')
const code = (i: number) => 'W' + String(i + 1).padStart(2, '0')
const names: Record<Mode, string> = {
  wire: '从模型圆点拉到任意端子，也可在左栏点两端。缩放后选密集针脚。',
  route: '拖动橙色 ＋ 增加走线点。拖动编号平移，按 Shift 拖动调高。先走线，再按实际长度裁线。',
  ends: '分别处理 A、B 两端。焊点需加热、送锡、冷却，插座端按示例压接或插接。',
  bolt: '点机身孔位试装。橙线表示杆长，红色圆片表示保护边界。试装后检查与实线束的间隙。',
  meter: '选黑笔参考点，再选红笔测点。受力测试能暴露虚焊。供电时禁止改线、测阻和通断。',
  audit: '点模型编号或右侧结果定位。检测包含已隐藏的上板和散热器，电池本体不计入检测。',
}
type Props = {
  rig: Rig
  save: (next: Rig) => void
  log: (s: string) => void
  open: boolean
  close: () => void
  previous: Lead[]
  plane?: Plane
  jump?: string
  to?: (page: number, k?: string) => void
}
export function RigLab({ rig, save, log, open, close, previous, plane, jump, to }: Props) {
  const positions = useMemo(() => oriented(plane?.yaw), [plane?.yaw])
  const allowed = holes.filter((h) => !plane || !missing(plane, h.id).length)
  const fit = (id: string) =>
    rig.screws.find((s) => s.hole === id) || { ...initialScrew(id), ...(plane ? { torque: 100 } : {}) }
  const pinCount = Object.keys(pins).filter((id) => !plane || activePin(plane.parts, id)).length
  const todo = allWires.filter(
    (w) =>
      plane &&
      activePin(plane.parts, w.a) &&
      activePin(plane.parts, w.b) &&
      !rig.lines.some((c) => same(w, c)),
  )
  const [tension, setTension] = useState(55)
  const [mode, setMode] = useState<Mode>('wire'),
    [aim, view] = useState(home),
    [board, focus] = useState(''),
    [q, search] = useState('')
  const [changing, switchTip] = useState<number | null>(null)
  const [from, start] = useState(''),
    [index, select] = useState(rig.lines.length ? rig.lines.length - 1 : -1),
    [handle, setHandle] = useState(-1),
    [end, switchEnd] = useState(0),
    [tab, setTab] = useState(0)
  const [kind, material] = useState(1),
    [color, dye] = useState(stock[1].color),
    [length, size] = useState(0),
    [strip, expose] = useState(3)
  const [bolt, trial] = useState<Screw>(() => fit(allowed[0]?.id || holes[0].id))
  const [message, tell] = useState(''),
    [past, history] = useState<Rig[]>([]),
    [future, redo] = useState<Rig[]>([])
  const [black, com] = useState(''),
    [red, positive] = useState(''),
    [probe, pen] = useState(0),
    [range, dial] = useState<Range>('V⎓'),
    [power, on] = useState(false),
    [source, feed] = useState<'X' | 'P'>('X'),
    [tug, pull] = useState(false)
  const [tin, addTin] = useState(52),
    [heat, energy] = useState(0),
    [heating, iron] = useState(false),
    [cooling, cool] = useState(false)
  const timer = useRef<number>(0),
    coast = useRef<number>(0),
    held = useRef(0),
    shaken = useRef(false)
  const [detail, locate] = useState(-1)
  const busy = cooling || heating
  const c = rig.lines[index]
  const geometry = useMemo(() => (c ? route(c, positions) : null), [c])
  const need = geometry?.need ?? 0
  const id = c ? sidePin(c, end) : '',
    tech = id ? method(id) : '',
    required = c ? stripTarget(c, end) : 0
  const joint = c?.ends[end]
  const net = useMemo(
    () =>
      plane
        ? service(plane, positions, power, tug, false, source).net
        : supplyModel(rig.lines, positions, power, tug, source),
    [rig.lines, power, tug, source, plane, positions],
  )
  const reading = net.measure(black, red, range)
  const issues = useMemo<Issue[]>(() => {
    if (mode !== 'audit' && mode !== 'bolt') return []
    const test =
      mode === 'bolt'
        ? { ...rig, screws: [...rig.screws.filter((s) => s.hole !== bolt.hole), bolt] }
        : rig
    const result = inspect(test, positions, installedSkins(plane), plane?.parts)
    if (mode === 'bolt') return result.filter((i) => i.hole === bolt.hole)
    if (plane)
      for (const s of rig.screws) {
        const state = torqueState(s)
        if (state !== '稳定' && state !== '配合异常')
          result.push({ hole: s.hole, at: seats[s.hole].at, what: state })
      }
    for (const [i, line] of rig.lines.entries()) {
      const { short, need, slack } = route(line, positions)
      const note = (what: string, p = line.a) => result.push({ wire: i, what, at: positions[p] })
      if (plane) {
        const bend = route(line, positions)
        if (bend.radius < bend.limit)
          result.push({ wire: i, at: bend.at, what: '急弯 · 半径 ' + fmt(bend.radius) + ' mm' })
        if (bend.free > 50) note('悬空段过长，检查扎带')
        if (line.ties?.some((t) => t.tension > 80 || t.tension < 35)) note('扎带松紧异常')
        if (line.wear)
          note(
            '磨损 ' +
              fmt(line.wear) +
              '%' +
              (line.wear >= 100 ? ' · 断路' : line.wear >= 60 ? ' · 受力断续' : ''),
          )
      }
      if (!line.cut) note('线材未裁')
      else if (short) note('裁长不足 ' + fmt(-slack) + ' mm，断路')
      else if (slack > need * 0.22 + 2) note('余量过大，检查松弛环')
      for (const j of [0, 1])
        if (line.ends[j].joint !== '合格')
          note((j ? 'B' : 'A') + ' 端 · ' + line.ends[j].joint, sidePin(line, j))
      if (!allWires.some((w) => same(w, line))) note('与课程线表不同，请核对用途')
    }
    return result
  }, [mode, rig, bolt, plane, positions])
  const section = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!plane || !jump) return
    if (jump === 'meter' || jump === 'audit') go(jump)
    else if (allowed.some((h) => h.id === jump)) {
      go('bolt')
      pickHole(jump)
    } else if (/^W\d+$/.test(jump)) pickLine(+jump.slice(1))
  }, [])
  function clearIron() {
    window.clearInterval(timer.current)
    window.clearTimeout(coast.current)
    held.current = 0
    iron(false)
    cool(false)
    energy(0)
    shaken.current = false
  }
  useEffect(
    () => () => {
      window.clearInterval(timer.current)
      window.clearTimeout(coast.current)
    },
    [],
  )
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        start('')
        tell('')
        switchTip(null)
      }
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  useEffect(() => {
    section.current?.scrollTo(0, 0)
  }, [mode, index])
  useEffect(() => {
    if (c) {
      size(c.cut || Math.min(1200, Math.ceil(need + 2)))
      expose(c.ends[end].strip || stripTarget(c, end))
    }
  }, [c, need, end])
  function edit(next: Rig, s: string) {
    if (power) return tell('供电锁定，先断供。')
    if (!validRig(next)) return tell('检查是否已重复接线，或超过 100 根线、18 个走线点的练习容量。')
    history([...past.slice(-39), rig])
    redo([])
    save(next)
    tell(s)
    log('整机 · ' + s)
  }
  function undo(forward = false) {
    if (busy || power) return
    const list = forward ? future : past,
      next = list.at(-1)
    if (!next) return
    if (forward) {
      redo(future.slice(0, -1))
      history([...past, rig])
    } else {
      history(past.slice(0, -1))
      redo([...future, rig])
    }
    save(next)
    clearIron()
    start('')
    switchTip(null)
    setHandle(-1)
    locate(-1)
    select(Math.min(Math.max(0, index), next.lines.length - 1))
    trial(
      next.screws.find((s) => s.hole === bolt.hole) || {
        ...initialScrew(bolt.hole),
        ...(plane ? { torque: 100 } : {}),
      },
    )
    tell(forward ? '已恢复上次操作。' : '已撤销上次操作。')
  }
  function go(m: Mode) {
    if (busy) return tell('请先完成当前焊点冷却。')
    if (m === 'bolt' && !allowed.length)
      return tell('还没有可用安装孔，请先在装配工位安装电机、板间柱或相机。')
    if (power && m !== 'meter') return tell('模拟电源已接入，请先断供。')
    clearIron()
    start('')
    switchTip(null)
    tell('')
    setMode(m)
    setTab(m === 'wire' || m === 'meter' ? 0 : 1)
    locate(-1)
    pull(false)
    if (m === 'audit' || m === 'wire' || m === 'meter') {
      view({ ...home })
      focus('')
    }
    if (m === 'ends' && c) aimPin(sidePin(c, end))
    if (m === 'route' && c) frameLine(c)
    if (m === 'bolt') aimHole(bolt.hole)
  }
  function aimPin(p: string) {
    const part = pins[p].part
    focus(part)
    view({
      at: positions[p],
      span: part === 'esc' || part === 'fc' ? 30 : 40,
      side: part === 'fc' && pins[p].xyz[1] < 0 ? 'bottom' : undefined,
    })
  }
  function frameLine(line: Line) {
    const path = route(line, positions).path
    const mid = path.reduce((v, x) => v.add(x), new V()).divideScalar(path.length)
    view({ at: mid, span: Math.max(43, ...path.map((x) => 2.7 * x.distanceTo(mid))) })
  }
  function pickLine(i: number) {
    if (busy || power) return
    const line = rig.lines[i]
    if (!line) return
    clearIron()
    switchTip(null)
    select(i)
    switchEnd(0)
    setHandle(-1)
    start('')
    tell('')
    setMode('route')
    setTab(1)
    close()
    frameLine(line)
  }
  function choose(p: string, fromList = false) {
    if (busy) return
    close()
    if (mode === 'meter') {
      if (probe === 0) {
        com(p)
        pen(1)
      } else {
        positive(p)
        pen(0)
      }
      tell('')
      return
    }
    if ((mode !== 'wire' && !fromList) || power) return
    if (!from) {
      start(p)
      tell('')
      return
    }
    start('')
    if (p === from) {
      switchTip(null)
      return
    }
    if (changing !== null && c) {
      if (p === sidePin(c, changing)) {
        switchTip(null)
        pickLine(index)
        return
      }
      const ends: [End, End] = [...c.ends]
      ends[changing] = { ...blankEnd(), strip: ends[changing].strip }
      const changed = { ...c, ...(changing === 0 ? { a: p } : { b: p }), ends }
      switchTip(null)
      pickLine(index)
      if (rig.lines.some((x, j) => j !== index && same(changed, x)))
        return tell('两点已有连线，原端接保留。')
      frameLine(changed)
      switchEnd(changing)
      update(changed, '移动线头至 ' + pinName(p) + '，重新核对长度并端接。')
      return
    }
    const line = makeCable(from, p, kind, color)
    if (rig.lines.some((e) => same(e, line))) return tell('两点之间已有线材，请选中原线调整。')
    if (rig.lines.length >= 100) return tell('练习上限为 100 根线。')
    edit(
      { ...rig, lines: [...rig.lines, line] },
      '已规划 ' + labelLine(line) + '。拖动 ＋ 布线，再裁线。',
    )
    select(rig.lines.length)
    setHandle(-1)
    switchEnd(0)
    setTab(1)
    setMode('route')
    frameLine(line)
  }
  function update(line: Line, s: string) {
    edit({ ...rig, lines: rig.lines.map((l, i) => (i === index ? line : l)) }, code(index) + ' · ' + s)
  }
  function changeEnd(value: End, s: string) {
    const ends: [End, End] = [...c.ends]
    ends[end] = value
    update({ ...c, ends }, (end ? 'B' : 'A') + ' 端 · ' + s)
  }
  function point(i: number, v: Point, insert = false) {
    if (!c || mode !== 'route' || busy) return
    const via = c.via.slice()
    if (insert && via.length >= 18) return tell('每根线至多 18 个走线点。')
    if (!insert && c.ties?.some((t) => t.i === i)) {
      setHandle(i)
      return tell('这个走线点已有扎带，请先剪开扎带。')
    }
    via.splice(i, insert ? 0 : 1, v)
    const ties = c.ties?.map((t) => (insert && t.i >= i ? { ...t, i: t.i + 1 } : t))
    setHandle(i)
    update({ ...c, via, ties }, '走线点 ' + (i + 1) + ' 移至 ' + number(v) + ' mm')
  }
  function unload() {
    edit({ ...rig, lines: rig.lines.filter((_, i) => i !== index) }, '移除 ' + labelLine(c))
    select(-1)
    go('wire')
  }
  function load(w: Lead[], pinch = false) {
    if (busy || power) return
    if (
      (rig.lines.length || rig.screws.length) &&
      !confirm('替换整机工坊的所有线材和螺钉？可用撤销恢复。')
    )
      return
    const lines = prefab(w, positions)
    select(w.length - 1)
    setHandle(-1)
    const screws: Screw[] = []
    go(pinch ? 'audit' : 'wire')
    if (pinch) {
      const line = lines[0]
      line.via = [
        [-60, 3, 47],
        [-49, 11, 38],
      ]
      line.cut = Math.ceil(route(line, positions).need + 1)
      screws.push(initialScrew('m0s0'))
    }
    edit(
      { ...rig, lines, screws },
      pinch
        ? '排查夹线 · 找到压住导线的螺钉，调高或移开走线点，复查碰撞。'
        : w.length
          ? '已载入预加工线束，按直线初排，请自行整理干涉。'
          : '已清空整机工坊',
    )
    view(pinch ? { at: seats.m0s0.at, span: 70 } : { ...home })
    focus('')
  }
  function endpoint(i: number) {
    if (busy || !c) return
    switchEnd(i)
    clearIron()
    tell('')
    if (mode === 'ends') aimPin(sidePin(c, i))
  }
  function begin() {
    if (held.current || busy || !c || !joint.strip || !c.cut || geometry?.short) return
    held.current = performance.now()
    iron(true)
    tell('保持工件稳定，观察热量条，松开移走烙铁。')
    timer.current = window.setInterval(
      () => energy(Math.min(100, Math.floor((performance.now() - held.current) / 27))),
      35,
    )
  }
  function release() {
    if (!held.current) return
    const h = Math.min(100, Math.round((performance.now() - held.current) / 27))
    held.current = 0
    window.clearInterval(timer.current)
    iron(false)
    energy(h)
    cool(true)
    shaken.current = false
    tell('焊料凝固中 · 请保持工件静止。')
    coast.current = window.setTimeout(() => {
      const e = finishEnd(c, end, positions, h, tin, shaken.current)
      changeEnd(
        e,
        '热量 ' +
          h +
          ' / 锡量 ' +
          tin +
          ' · ' +
          e.joint +
          (e.neighbor ? ' → ' + pinName(e.neighbor) : ''),
      )
      cool(false)
    }, 1000)
  }
  function aimHole(k: string) {
    const h = seats[k]
    view({
      at: h.at,
      span: 39,
      side: k.startsWith('low') ? 'bottom' : k.startsWith('cam') ? 'back' : 'front',
    })
  }
  function pickHole(k: string) {
    trial(fit(k))
    aimHole(k)
    tell('')
  }
  function inspectAt(i: number) {
    const issue = issues[i]
    if (!issue) return
    locate(i)
    view({ at: issue.at, span: 40 })
    tell(issue.what + ' · 坐标 ' + number(asPoint3(issue.at)) + ' mm')
    if (issue.wire !== undefined) select(issue.wire)
  }
  const info = shaft(bolt),
    currentVia = c?.via[handle],
    anchor =
      plane && currentVia && mode === 'route'
        ? support(installedSkins(plane), new V(...currentVia), stock[c.stock].diameter / 2)
        : null,
    finished = rig.lines.filter(
      (l) => l.cut && !route(l, positions).short && l.ends.every((e) => e.joint === '合格'),
    ).length
  const tip =
    message ||
    (mode === 'wire' && from ? '已选 ' + pinName(from) + '，请点任意另一端 · Esc 取消' : names[mode])
  const toolEnable = !!c && !!c.cut && !geometry?.short
  const manualSave = () => {
    if (!black || !red) return tell('请放置两支表笔。')
    const entry =
      range +
      '  ' +
      pinName(black) +
      ' → ' +
      pinName(red) +
      '　' +
      reading.display +
      (tug ? ' · 受力' : '')
    save({ ...rig, notes: [entry, ...rig.notes].slice(0, 40) })
    log('整机测量 · ' + entry)
    tell('读数已记录。')
  }
  const numberBox = (
    title: string,
    n: number,
    min: number,
    max: number,
    change: (v: number) => void,
    step = 1,
  ) => (
    <label className="rigNumber">
      {title}
      <input
        type="number"
        aria-label={title}
        key={title}
        value={n}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          if (e.target.value !== '') change(Math.min(max, Math.max(min, +e.target.value)))
        }}
      />
    </label>
  )
  const controls = (
    <div className="rigPanel">
      {mode === 'wire' ? (
        <>
          <h2>{changing === null ? '选择线材' : '改接已有线头'}</h2>
          <p>任选两个端子。模拟器允许错接，接线完成后自行测量。成品 USB 按整根处理。</p>
          {changing === null ? (
            <>
              <div className="rigStocks">
                {stock.map((s, i) => (
                  <button
                    key={s.name}
                    className={kind === i ? 'chosen' : ''}
                    onClick={() => {
                      material(i)
                      dye(s.color)
                    }}
                  >
                    <i style={{ height: s.diameter * 3, background: s.color }} />
                    {s.name}
                    <small>Ø {s.diameter} mm</small>
                  </button>
                ))}
              </div>
              <div className="rigColors">
                {swatches.map((x) => (
                  <button title={x} key={x} style={{ background: x }} onClick={() => dye(x)}>
                    {color === x && <Check />}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p>点目标端子。保留线材长度、走线点和另一端，只清除移动端的端接状态。</p>
          )}
          <h3>{changing === null ? '当前线头' : code(index) + ' 固定端'}</h3>
          <div className="rigPair">
            <strong>A</strong>
            {from ? pinName(from) : '在模型或目录中选起点'}
          </div>
          <div className="rigPair">
            <strong>B</strong>等待终点
          </div>
          {from && (
            <button
              onClick={() => {
                start('')
                switchTip(null)
              }}
            >
              取消选点
            </button>
          )}
          {plane ? (
            <div className="airAdvice">
              <h3>本机线表 · 还可接 {todo.length} 根</h3>
              {!pinCount && <p>目前只有机械件，先安装带接口的部件。</p>}
              {todo.length > 0 && (
                <>
                  <p>
                    下一根可练习 {labelLine(todo[0])}
                    。点下方按钮准备线材，再自己选两端。加工后记得检测通断。
                  </p>
                  <button
                    className="wide"
                    onClick={() => {
                      const guide = prefab([todo[0]], positions)[0]
                      material(guide.stock)
                      dye(guide.color)
                      aimPin(guide.a)
                      tell('先选 ' + pinName(guide.a) + '，再选 ' + pinName(guide.b))
                    }}
                  >
                    备料并定位起点
                  </button>
                  <details>
                    <summary>展开可接线表</summary>
                    {todo.map((w) => (
                      <p key={w.a}>{labelLine(w)}</p>
                    ))}
                  </details>
                </>
              )}
              <button className="wide" onClick={() => to?.(1)}>
                继续装配
              </button>
              <button className="wide" onClick={() => to?.(2)}>
                去台架联调
              </button>
            </div>
          ) : (
            <>
              <h3>示例与重置</h3>
              <button className="wide" onClick={() => load([allWires[0]], true)}>
                练习 · 排查螺钉夹线
              </button>
              <button className="wide" onClick={() => load(allWires)}>
                载入 34 根参考线
              </button>
              <button className="wide" disabled={!previous.length} onClick={() => load(previous)}>
                复制电路工坊线束
              </button>
              <button
                className="wide"
                disabled={!rig.lines.length && !rig.screws.length}
                onClick={() => load([])}
              >
                <RotateCcw />
                清空整机练习
              </button>
            </>
          )}
        </>
      ) : mode === 'bolt' ? (
        <>
          <h2>螺钉试装</h2>
          <select aria-label="安装孔位" value={bolt.hole} onChange={(e) => pickHole(e.target.value)}>
            {allowed.map((h) => (
              <option value={h.id} key={h.id}>
                {h.name}
                {rig.screws.some((s) => s.hole === h.id) ? '　已装' : ''}
              </option>
            ))}
          </select>
          <div className="rigRow">
            {[2, 3].map((n) => (
              <button
                className={bolt.diameter === n ? 'chosen' : ''}
                key={n}
                onClick={() => trial({ ...bolt, diameter: n })}
              >
                M{n}
              </button>
            ))}
          </div>
          {numberBox('杆长 mm', bolt.length, 2, 40, (v) => trial({ ...bolt, length: v }), 0.5)}
          <input
            type="range"
            aria-label="调整杆长"
            min={2}
            max={40}
            step={0.5}
            value={bolt.length}
            onChange={(e) => trial({ ...bolt, length: +e.target.value })}
          />
          {numberBox('垫片 mm', bolt.washer, 0, 3, (v) => trial({ ...bolt, washer: v }), 0.5)}
          {numberBox('孔心偏移 X mm', bolt.offset, -5, 5, (v) => trial({ ...bolt, offset: v }), 0.1)}
          <div className="rigCard">
            夹层 {info.h.stack} mm　·　目标 {info.h.min}–{info.h.max} mm
            <div className="sectionBar">
              <i
                style={{
                  width:
                    (100 * (info.h.stack + bolt.washer)) /
                      Math.max(bolt.length + 1, info.h.stack + bolt.washer + info.h.max + 1) +
                    '%',
                }}
              />
              <b
                style={{
                  left:
                    (100 * (info.h.stack + bolt.washer + info.h.max)) /
                      Math.max(bolt.length + 1, info.h.stack + bolt.washer + info.h.max + 1) +
                    '%',
                }}
              />
              <span
                style={{
                  width:
                    (100 * bolt.length) /
                      Math.max(bolt.length + 1, info.h.stack + bolt.washer + info.h.max + 1) +
                    '%',
                }}
              />
            </div>
            旋入 {fmt(info.depth)} mm　·　余隙 {fmt(info.gap)} mm
          </div>
          {plane && (
            <>
              <h3>扭矩工具 · 相对刻度</h3>
              <div className="torqueBar">
                <i style={{ left: (bolt.torque ?? 100) / 1.5 + '%' }} />
              </div>
              <input
                type="range"
                aria-label="施加扭矩"
                min="0"
                max="150"
                value={bolt.torque ?? 100}
                onChange={(e) => trial({ ...bolt, torque: +e.target.value })}
              />
              <div className="rigRow">
                {[60, 100, 135].map((t) => (
                  <button
                    key={t}
                    className={bolt.torque === t ? 'chosen' : ''}
                    onClick={() => trial({ ...bolt, torque: t })}
                  >
                    {t === 60 ? '轻拧' : t === 100 ? '目标' : '过拧'} {t}
                  </button>
                ))}
              </div>
              <div className="rigCard">
                预览 {bolt.torque} / 150 · {torqueState(bolt)}
                <br />
                已装 {rig.screws.find((s) => s.hole === bolt.hole)?.torque ?? '—'}　教学区间 80–120
              </div>
              <p>松动会增大振动。超过上限并施拧会损伤螺纹，需拆下换件。刻度不对应实机扭矩。</p>
            </>
          )}
          {issues.length ? (
            issues.map((a, i) => (
              <button key={i} className="bad wide" onClick={() => inspectAt(i)}>
                {a.what}
              </button>
            ))
          ) : (
            <div className="rigGood">当前孔位未检出干涉</div>
          )}
          <button
            className="primary"
            data-install-bolt
            onClick={() => {
              const fitting = plane ? tighten(bolt, bolt.torque ?? 100) : bolt
              trial(fitting)
              edit(
                { ...rig, screws: [...rig.screws.filter((s) => s.hole !== bolt.hole), fitting] },
                info.h.name +
                  ' M' +
                  bolt.diameter +
                  '×' +
                  bolt.length +
                  ' · ' +
                  (issues[0]?.what || '已装入') +
                  (plane ? ' · 扭矩 ' + fitting.torque + ' · ' + torqueState(fitting) : ''),
              )
            }}
          >
            {plane ? '装入并施拧' : issues.length ? '保留故障试装' : '装入螺钉'}
          </button>
          <button
            className="wide"
            disabled={!rig.screws.some((s) => s.hole === bolt.hole)}
            onClick={() => {
              edit(
                { ...rig, screws: rig.screws.filter((s) => s.hole !== bolt.hole) },
                '已拆 ' + info.h.name,
              )
              trial({ ...initialScrew(bolt.hole), ...(plane ? { torque: 100 } : {}) })
            }}
          >
            拆下已装螺钉
          </button>
          {plane && (
            <button className="wide" onClick={() => to?.(1)}>
              继续装配
            </button>
          )}
          <p>红片是教学保护边界。显示为试装预览，只有点击装入后才会保存。未确认实物尺寸。</p>
        </>
      ) : mode === 'meter' ? (
        <>
          <h2>测量与拉力检查</h2>
          <div className="rigLCD">
            <small>
              {power ? '模拟带电' : '断供 · 已放电'}　{tug ? '受力中' : ''}
            </small>
            <output>
              {reading.display}
              {reading.beep ? ' )))' : ''}
            </output>
          </div>
          <div className="rigRow">
            {(['V⎓', '通断', 'Ω'] as Range[]).map((r) => (
              <button
                key={r}
                className={range === r ? 'chosen' : ''}
                onClick={() => {
                  if (power && r !== 'V⎓') return tell('带电禁止测阻和通断。')
                  dial(r)
                  tell('')
                }}
              >
                {r}
              </button>
            ))}
          </div>
          {['黑', '红'].map((s, i) => (
            <button key={s} className={'wide ' + (probe === i ? 'chosen' : '')} onClick={() => pen(i)}>
              {s}笔　{pinName(i ? red : black)}
            </button>
          ))}
          <p>{reading.explain}</p>
          <button className="wide" disabled={power} onClick={() => pull(!tug)}>
            {tug ? '松开线束' : '轻拉线束'}
          </button>
          <button className="wide" onClick={manualSave}>
            记录测量
          </button>
          <h3>模拟源接入点</h3>
          <select
            aria-label="模拟供电位置"
            disabled={power}
            value={source}
            onChange={(e) => feed(e.target.value as 'X' | 'P')}
          >
            <option disabled={!!plane && !plane.parts.includes('jack')} value="X">
              机侧 XT60
            </option>
            <option disabled={!!plane && !plane.parts.includes('battery')} value="P">
              电池保护转接端
            </option>
          </select>
          <button
            className="primary"
            onClick={() => {
              if (power) {
                on(false)
                tell('已断供并自动放电。')
                return
              }
              if (range !== 'V⎓' || tug) return tell('先松开线束并选择 V⎓ 档。')
              if (plane && !activePin(plane.parts, source + '+')) return tell('请先安装对应供电接口。')
              if (net.trip) return tell(net.trip)
              on(true)
              tell('模拟电源已接入。离开整机工坊自动断供。')
            }}
          >
            <Power />
            {power ? '断开模拟源' : '接入限流模拟源'}
          </button>
          {rig.notes.map((s, i) => (
            <p className="rigNote" key={i}>
              {s}
            </p>
          ))}
        </>
      ) : mode === 'audit' ? (
        <>
          <h2>干涉与工艺检查</h2>
          <p>检查线材与模型表面、旋转区和紧固件。触碰提示需要复核，未装的孔位不参与螺钉碰撞。</p>
          <div className="rigCard">
            已加工 {finished} / {rig.lines.length} 根　·　螺钉 {rig.screws.length} / {holes.length}
            <br />
            课程线表匹配 {allWires.filter((e) => rig.lines.some((l) => same(l, e))).length} / 34
          </div>
          <h3>{issues.length} 处待检查</h3>
          {detail >= 0 && issues[detail] && (
            <div className="rigRow">
              {issues[detail].wire !== undefined && (
                <button onClick={() => pickLine(issues[detail].wire!)}>调整导线</button>
              )}
              {issues[detail].hole && (
                <button
                  onClick={() => {
                    go('bolt')
                    pickHole(issues[detail].hole!)
                  }}
                >
                  调整螺钉
                </button>
              )}
            </div>
          )}
          {issues.map((a, i) => (
            <button
              key={i}
              className={'rigIssue ' + (detail === i ? 'chosen' : '')}
              onClick={() => inspectAt(i)}
            >
              <b>{i + 1}</b>
              {a.wire !== undefined ? code(a.wire) : a.hole ? seats[a.hole].name : ''}　{a.what}
            </button>
          ))}
          {!issues.length && <p>当前已装项目未检出干涉。未装项目需另行核对。</p>}
        </>
      ) : !c || !geometry ? (
        <>
          <h2>还没有选中导线</h2>
          <p>从左侧选择已规划的线，或先在整机上选两个端子。</p>
          <button className="primary" onClick={() => go('wire')}>
            开始选端
          </button>
        </>
      ) : (
        <>
          <div className="rigBadge">
            {code(index)}　{stock[c.stock].name} · Ø {stock[c.stock].diameter} mm
          </div>
          <h2>{mode === 'route' ? '走线与裁线' : '端头加工'}</h2>
          <p>{labelLine(c)}</p>
          {mode === 'route' ? (
            <>
              <div className="rigCard">
                路径 <b>{fmt(need)} mm</b>　·　{c.cut ? '裁长 ' + c.cut + ' mm' : '尚未裁线'}
                {!!c.cut && (
                  <div className={geometry.short ? 'bad' : ''}>
                    {geometry.short ? '线材短缺' : '余量'} {fmt(Math.abs(geometry.slack))} mm{' '}
                    {geometry.short ? ' · 断路' : ''}
                  </div>
                )}
              </div>
              <div className="rigRow">
                {[0, 1].map((i) => (
                  <button
                    key={i}
                    onClick={() => {
                      go('wire')
                      switchTip(i)
                      start(sidePin(c, 1 - i))
                      tell('请为 ' + code(index) + ' 的 ' + (i ? 'B' : 'A') + ' 端选新位置。')
                    }}
                  >
                    改接 {i ? 'B' : 'A'} 端
                  </button>
                ))}
              </div>
              <div className="rigRow">
                <button
                  onClick={() =>
                    point(c.via.length, asPoint3(geometry.handles.at(-1)!.clone().round()), true)
                  }
                >
                  <Plus />
                  加走线点
                </button>
                <button onClick={() => frameLine(c)}>
                  <Crosshair />
                  定位
                </button>
              </div>
              {!!c.via.length && (
                <>
                  <div className="rigRow knots">
                    {c.via.map((_, i) => (
                      <button
                        className={handle === i ? 'chosen' : ''}
                        key={i}
                        onClick={() => setHandle(i)}
                      >
                        {i + 1}
                      </button>
                    ))}
                  </div>
                  {currentVia && (
                    <>
                      {plane && (
                        <>
                          <h3>固定点 {handle + 1} · 扎带</h3>
                          <button
                            className="wide"
                            onClick={() => view({ at: new V(...currentVia), span: 29 })}
                          >
                            放大固定点
                          </button>
                          {c.ties?.some((t) => t.i === handle) ? (
                            <button
                              className="wide"
                              onClick={() =>
                                update({ ...c, ties: c.ties?.filter((t) => t.i !== handle) }, '剪开扎带')
                              }
                            >
                              剪开扎带 · 原松紧 {c.ties.find((t) => t.i === handle)?.tension}
                            </button>
                          ) : (
                            <>
                              <input
                                type="range"
                                aria-label="扎带松紧"
                                min={0}
                                max={100}
                                value={tension}
                                onChange={(e) => setTension(+e.target.value)}
                              />
                              {anchor && (
                                <div className="rigCard">
                                  最近支撑 · {anchor.name}
                                  <br />
                                  扎紧时走线点将移动 {fmt(anchor.delta)} mm，重新核对裁长。
                                </div>
                              )}
                              <button
                                className="wide"
                                disabled={!anchor}
                                onClick={() => {
                                  if (!anchor) return
                                  const via = c.via.slice()
                                  via[handle] = anchor.via
                                  const line = {
                                    ...c,
                                    via,
                                    ties: [
                                      ...(c.ties || []),
                                      { i: handle, tension, support: anchor.id, foot: anchor.foot },
                                    ],
                                  }
                                  const g = route(line, positions)
                                  update(
                                    line,
                                    '固定到' +
                                      anchor.name +
                                      ' · 扎带 ' +
                                      tension +
                                      (g.short ? ' · 线短，已断路' : ' · 路径 ' + fmt(g.need) + ' mm'),
                                  )
                                }}
                              >
                                收紧扎带 · {tension}
                              </button>
                            </>
                          )}
                          <p>练习刻度 35–80。过松不能缩短悬空段，过紧会加快磨损。剪开后可移动。</p>
                        </>
                      )}
                      {['X 左右', 'Y 高度', 'Z 前后'].map((s, i) => (
                        <div key={s}>
                          {numberBox(s, +currentVia[i].toFixed(2), -150, 150, (n) => {
                            const v: Point = [...currentVia]
                            v[i] = n
                            point(handle, v)
                          })}
                        </div>
                      ))}
                      <button
                        className="wide"
                        onClick={() => {
                          if (c.ties?.some((t) => t.i === handle)) return tell('请先剪开扎带。')
                          update(
                            {
                              ...c,
                              via: c.via.filter((_, i) => i !== handle),
                              ties: c.ties?.map((t) => (t.i > handle ? { ...t, i: t.i - 1 } : t)),
                            },
                            '移除走线点',
                          )
                          setHandle(-1)
                        }}
                      >
                        删除走线点
                      </button>
                    </>
                  )}
                </>
              )}
              {plane && (
                <div className="rigCard">
                  <b>走线检查</b>　{c.ties?.length || 0} 条扎带
                  <br />
                  <span className={geometry.radius < geometry.limit ? 'bad' : ''}>
                    最小弯曲半径{' '}
                    {Number.isFinite(geometry.radius) ? fmt(geometry.radius) + ' mm' : '直线'} · 参考 ≥{' '}
                    {fmt(geometry.limit)}
                  </span>
                  <br />
                  最长悬空 {fmt(geometry.free)} mm　·　磨损 {fmt(c.wear || 0)}%<br />
                  {geometry.free > 50 ? '可加走线点并用扎带分段固定。' : ''}
                  {(c.wear || 0) >= 60 ? '损伤无法靠改线恢复，请换新料。' : ''}
                </div>
              )}
              <div className="clipScale">裁线尺 · 路径 {fmt(need)} mm</div>
              <input
                type="range"
                aria-label="裁线尺"
                min={1}
                max={Math.max(1, c.cut || Math.ceil(need * 1.5 + 10), length)}
                step={1}
                value={length}
                onChange={(e) => size(+e.target.value)}
              />
              {numberBox('下料长度 mm', length, 1, 1200, size)}
              <div className="rigRow">
                <button onClick={() => size(Math.ceil(need + 2))}>路径 + 2 mm</button>
                <button
                  onClick={() => {
                    if (!length || length > 1200) return tell('单根下料上限为 1200 mm，请缩短路线。')
                    if (length <= c.ends[0].strip) return tell('修剪位置已经进入 A 端剥线区，请换新料。')
                    if (c.cut && length >= c.cut) return tell('裁过的线无法接长。请先换新料。')
                    update(
                      { ...c, cut: length, ends: [c.ends[0], blankEnd()] },
                      (c.cut ? '从 B 端修剪至 ' : '裁线 ') + length + ' mm',
                    )
                  }}
                >
                  <Scissors />
                  {c.cut ? '修剪 B 端' : '裁线'}
                </button>
              </div>
              {!!c.cut && (
                <button
                  className="wide"
                  onClick={() =>
                    update(
                      { ...c, cut: 0, wear: 0, ties: [], ends: [blankEnd(), blankEnd()] },
                      '换新料，保留走线路径',
                    )
                  }
                >
                  换新料
                </button>
              )}
              <button className="primary" disabled={!toolEnable} onClick={() => go('ends')}>
                加工两端 <ArrowRight />
              </button>
              <button className="wide" onClick={unload}>
                <Trash2 />
                移除这根线
              </button>
            </>
          ) : (
            <>
              <div className="rigRow">
                {c.ends.map((e, i) => (
                  <button
                    key={i}
                    disabled={busy}
                    className={i === end ? 'chosen' : ''}
                    onClick={() => endpoint(i)}
                  >
                    {i ? 'B' : 'A'} · {e.joint}
                  </button>
                ))}
              </div>
              <h3>
                {pinName(id)} · {tech}
              </h3>
              {!toolEnable ? (
                <button className="wide" onClick={() => go('route')}>
                  先完成合适的裁线
                </button>
              ) : (
                <>
                  {tech !== '插接' && (
                    <>
                      <div className="stripView">
                        <i
                          style={{ background: c.color, width: 90 - (joint.strip || strip) * 5 + '%' }}
                        />
                        <span />
                      </div>
                      <div className="rigCard">
                        已剥 {joint.strip} mm　·　练习目标 {required} mm
                      </div>
                      <input
                        type="range"
                        aria-label="剥线长度"
                        min={1}
                        max={9}
                        step={1}
                        value={strip}
                        disabled={busy}
                        onChange={(e) => expose(+e.target.value)}
                      />
                      <button
                        className="wide"
                        disabled={busy || !strip}
                        onClick={() => {
                          if (strip <= joint.strip)
                            return tell('不能复原已剥绝缘层。请增加剥长或剪掉旧端重做。')
                          if (strip + c.ends[1 - end].strip >= c.cut)
                            return tell('两端剥长不能超过裁长。')
                          if (joint.joint !== '待加工') return tell('请先移除旧端接。')
                          changeEnd({ ...blankEnd(), strip }, '已剥 ' + strip + ' mm')
                        }}
                      >
                        <Scissors />
                        剥线 {strip} mm
                      </button>
                    </>
                  )}
                  {tech === '焊接' ? (
                    <>
                      <label className="rigTune">送锡量 {tin} / 100</label>
                      <input
                        aria-label="送锡量"
                        type="range"
                        min={0}
                        max={100}
                        value={tin}
                        disabled={busy}
                        onChange={(e) => addTin(+e.target.value)}
                      />
                      <div className="heatGauge">
                        <i style={{ width: heat + '%' }} />
                      </div>
                      <button
                        className="primary ironButton"
                        disabled={!joint.strip || cooling}
                        onPointerDown={(e) => {
                          if (e.button === 0) {
                            e.currentTarget.setPointerCapture(e.pointerId)
                            begin()
                          }
                        }}
                        onPointerUp={release}
                        onPointerCancel={release}
                        onKeyDown={(e) => {
                          if (e.key === ' ' && !e.repeat) begin()
                        }}
                        onKeyUp={(e) => {
                          if (e.key === ' ') release()
                        }}
                      >
                        <Flame />
                        {cooling ? '冷却中' : heating ? '松开移走烙铁' : '按住加热'}　{heat}%
                      </button>
                      {cooling && (
                        <button
                          className="wide"
                          onClick={() => {
                            shaken.current = true
                            tell('工件发生位移，等待凝固后检查。')
                          }}
                        >
                          移动工件
                        </button>
                      )}
                      <p>
                        练习用热量条。按住模型上的「施焊」或加热键，在绿色区松开，送锡量约一半，等待凝固。可尝试不足加热、过量送锡或冷却时挪动工件，再用表排查。
                      </p>
                    </>
                  ) : (
                    <>
                      <button
                        className="primary"
                        disabled={tech === '压接' && !joint.strip}
                        onClick={() => {
                          const e = finishEnd(c, end, positions, 0, 0)
                          changeEnd(e, tech + ' · ' + e.joint)
                        }}
                      >
                        {tech === '压接' ? '压紧端子' : '插入接头'}
                      </button>
                      <p>
                        {tech === '压接'
                          ? '本练习的小端子配信号线与 2 mm 剥长。'
                          : '成品 USB 接头无需剥线。'}
                      </p>
                    </>
                  )}
                  {joint.joint !== '待加工' && (
                    <button
                      className="wide"
                      disabled={busy}
                      onClick={() => {
                        changeEnd({ ...blankEnd(), strip: joint.strip }, '清除端接')
                        energy(0)
                      }}
                    >
                      {tech === '焊接' ? '吸锡清理' : '移除端接'}
                    </button>
                  )}
                  {!!joint.strip && (
                    <button
                      className="wide"
                      disabled={busy}
                      onClick={() => {
                        const ends: [End, End] = [...c.ends]
                        ends[end] = blankEnd()
                        update({ ...c, cut: c.cut - joint.strip, ends }, '剪掉已剥端头')
                      }}
                    >
                      剪掉已剥端头
                    </button>
                  )}
                </>
              )}
              <div className="rigRow">
                <button disabled={busy} onClick={() => go('meter')}>
                  用表测量
                </button>
                <button disabled={busy} onClick={() => go('wire')}>
                  下一根线
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
  return (
    <main className="wholeRig">
      <aside className={'left ' + (open ? 'open' : '')}>
        <div className="leftTitle">
          <strong>整机工坊</strong>
          <small>{plane ? 'V4' : 'V3'}</small>
        </div>
        <div className="rigTabs">
          {['端子 ' + pinCount, '线材 ' + rig.lines.length].map((s, i) => (
            <button key={i} className={tab === i ? 'chosen' : ''} onClick={() => setTab(i)}>
              {s}
            </button>
          ))}
        </div>
        {!tab && (
          <div className="search">
            <input
              aria-label="查找整机端子"
              value={q}
              onChange={(e) => search(e.target.value)}
              placeholder="型号 / 端子 / 编号"
            />
          </div>
        )}
        <div className="scroll rigList">
          {tab === 0 ? (
            Object.entries(boardNames).map(([part, name]) => {
              const list = Object.values(pins).filter(
                (p) =>
                  (!plane || plane.parts.includes(part)) &&
                  p.part === part &&
                  (portLabel(p.id) + name + p.id).toLowerCase().includes(q.toLowerCase()),
              )
              if (!list.length) return null
              return (
                <section key={part}>
                  <button
                    className={'rigBoard ' + (board === part ? 'chosen' : '')}
                    onClick={() => {
                      focus(part)
                      view({
                        at: positions[list[0].id].clone().lerp(positions[list.at(-1)!.id], 0.5),
                        span: part === 'esc' ? 73 : 51,
                      })
                      close()
                    }}
                  >
                    {name}
                    <Crosshair size={14} />
                  </button>
                  <div>
                    {list.map((p) => (
                      <button
                        key={p.id}
                        data-port={p.id}
                        data-rigpin={p.id}
                        title={pinName(p.id)}
                        className={p.id === from || p.id === black || p.id === red ? 'chosen' : ''}
                        onClick={() => {
                          if (mode !== 'wire' && mode !== 'meter') go('wire')
                          choose(p.id, true)
                        }}
                      >
                        <i style={{ background: p.color }} />
                        {portLabel(p.id)}
                      </button>
                    ))}
                  </div>
                </section>
              )
            })
          ) : (
            <>
              {!rig.lines.length && <p>选定两个端子后，线材将显示在这里。</p>}
              {rig.lines.map((l, i) => (
                <button
                  key={i}
                  className={'rigLine ' + (i === index ? 'chosen' : '')}
                  onClick={() => pickLine(i)}
                >
                  <b style={{ borderColor: l.color }}>{code(i)}</b>
                  <span>
                    {pinName(l.a)}
                    <br />
                    {pinName(l.b)}
                  </span>
                  <ChevronRight size={14} />
                </button>
              ))}
            </>
          )}
        </div>
        <small className="rigStatus">
          已加工 {finished} 根　·　已试装 {rig.screws.length} 颗
        </small>
      </aside>
      <div className="desk">
        <div className="rigTools">
          {modes.map(([k, n, Icon]) => (
            <button key={k} className={mode === k ? 'chosen' : ''} disabled={busy} onClick={() => go(k)}>
              <Icon />
              {n}
            </button>
          ))}
        </div>
        <RigView
          host={plane ? { parts: plane.parts, yaw: plane.yaw } : undefined}
          {...{
            rig,
            mode,
            index,
            end,
            from,
            board,
            black,
            red,
            aim,
            bolt,
            issues,
            heating,
            cooling,
            handle,
            choose,
            pickLine,
            pickHole,
            heat,
            begin,
            release,
          }}
          canHeat={toolEnable && tech === '焊接' && !!joint?.strip}
          movePoint={point}
          inspect={inspectAt}
          onEnd={endpoint}
        />
        <div className="rigGuide" role="status">
          {tip}
        </div>
        <div className="rigFoot">
          <button
            aria-label="撤销整机操作"
            title="撤销"
            disabled={busy || power || !past.length}
            onClick={() => undo()}
          >
            <Undo2 />
          </button>
          <button
            aria-label="恢复整机操作"
            title="恢复"
            disabled={busy || power || !future.length}
            onClick={() => undo(true)}
          >
            <Redo2 />
          </button>
          <span>{power ? '模拟带电' : busy ? '工件加工中' : '断供 · 无桨'}</span>
          <b>
            {mode === 'bolt'
              ? info.h.name
              : mode === 'audit'
                ? issues.length + ' 处待查'
                : mode === 'meter'
                  ? reading.display
                  : c
                    ? code(index) + '　' + fmt(need) + ' mm'
                    : '自由选端'}
          </b>
        </div>
      </div>
      <aside className="right">
        <div className="detailScroll" ref={section}>
          {controls}
        </div>
      </aside>
    </main>
  )
}
function asPoint3(v: V): Point {
  return v.toArray()
}
