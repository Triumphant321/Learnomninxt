import { Vector3 as V } from 'three'
import { pins, network, same, type Lead, type Point } from './circuit.ts'
import { corners, postPos } from './model.ts'

export const stock = [
  { name: '信号线', diameter: 1.1, rate: 0.22, color: '#eab134' },
  { name: '设备电源线', diameter: 1.9, rate: 0.057, color: '#ed512b' },
  { name: '动力线', diameter: 3.4, rate: 0.018, color: '#be3026' },
  { name: '成品 USB', diameter: 3.8, rate: 0.06, color: '#243b52' },
]
export const boardNames: Record<string, string> = {
  esc: '电调',
  fc: '飞控',
  jack: '机侧 XT60',
  cap: '电容',
  bec: '稳压板',
  computer: '载板',
  rx: '接收机',
  cam: 'D435',
  battery: '电池转接',
  motor0: 'M1',
  motor1: 'M2',
  motor2: 'M3',
  motor3: 'M4',
}
export const portLabel = (id: string) => {
  const prefix = /^F[0-6]|^FNC/.test(id)
    ? '8P '
    : ['FG', 'FV', 'FT', 'FR'].includes(id)
      ? 'RC '
      : ['TG', 'TV', 'TR', 'TT'].includes(id)
        ? 'T2 '
        : id === 'UG'
          ? '串口 '
          : ''
  return prefix + pins[id].label
}
export const pinName = (id: string) => (id ? boardNames[pins[id].part] + ' · ' + portLabel(id) : '未放置')
export const method = (p: string) =>
  ['HOST', 'USB2', 'DC'].includes(p)
    ? '插接'
    : /^(E[0-6]|F[0-6]|ENC|FNC|FG|FV|FR|FT|V12|R[SVG]|T[GVTR]|U[GRT]|P[+-])$/.test(p)
      ? '压接'
      : '焊接'
export type Joint = '待加工' | '合格' | '虚焊' | '连锡' | '过热' | '松脱'
export type End = { strip: number; joint: Joint; neighbor?: string }
export type Cable = {
  a: string
  b: string
  via: Point[]
  ties?: { i: number; tension: number; support?: string; foot?: Point }[]
  wear?: number
  stock: number
  color: string
  cut: number
  ends: [End, End]
}
export type Screw = {
  hole: string
  diameter: number
  length: number
  washer: number
  offset: number
  torque?: number
  damaged?: boolean
}
export type Rig = { lines: Cable[]; screws: Screw[]; notes: string[] }
export const blankRig: Rig = { lines: [], screws: [], notes: [] }
export const blankEnd = (): End => ({ strip: 0, joint: '待加工' })
export function makeCable(a: string, b: string, stockId = 0, color = stock[stockId].color): Cable {
  return { a, b, via: [], stock: stockId, color, cut: 0, ends: [blankEnd(), blankEnd()] }
}
export const sidePin = (c: Cable, i: number) => (i === 0 ? c.a : c.b)
export const labelLine = (c: Lead) => pinName(c.a) + ' ↔ ' + pinName(c.b)
export type Space = Record<string, V>
export function pinPositions(at: Record<string, V>): Space {
  return Object.fromEntries(Object.values(pins).map((p) => [p.id, new V(...p.xyz).add(at[p.part])]))
}
export const asPoint = (v: V): Point => v.toArray()
export function neighbor(p: string, pos: Space) {
  return Object.keys(pos)
    .filter((k) => k !== p && pins[k].part === pins[p].part && pos[k].distanceTo(pos[p]) <= 6.2)
    .sort((a, b) => pos[a].distanceTo(pos[p]) - pos[b].distanceTo(pos[p]))[0]
}
export const stripTarget = (c: Cable, i: number) =>
  method(sidePin(c, i)) === '插接' ? 0 : method(sidePin(c, i)) === '压接' ? 2 : [2, 3, 4, 0][c.stock]
export function finishEnd(
  c: Cable,
  i: number,
  pos: Space,
  heat: number,
  tin: number,
  moved = false,
): End {
  const p = sidePin(c, i),
    tech = method(p),
    strip = c.ends[i].strip
  const next = neighbor(p, pos),
    goal = stripTarget(c, i)
  let joint: Joint = '合格'
  if (tech === '插接') joint = c.stock === 3 ? '合格' : '松脱'
  else if (tech === '压接') joint = strip === goal && c.stock === 0 ? '合格' : '松脱'
  else if (heat > 90) joint = '过热'
  else if (next && (tin >= 78 || strip > goal + 2) && heat >= 42) joint = '连锡'
  else if (heat < 42 || tin < 28 || tin > 76 || strip < goal || strip > goal + 1 || moved) joint = '虚焊'
  return { strip, joint, ...(joint === '连锡' ? { neighbor: next } : {}) }
}
export const pathLength = (pts: V[]) => pts.slice(1).reduce((l, p, i) => l + p.distanceTo(pts[i]), 0)
export function route(c: Cable, pos: Space) {
  const anchors = [pos[c.a], ...c.via.map((v) => new V(...v)), pos[c.b]]
  // Hermite tangents keep a common direction either side of a guide. A smooth
  // arch with zero endpoint slopes carries the spare length without kinking at ties.
  const spans = anchors.slice(1).map((b, i) => {
    const a = anchors[i],
      axis = b.clone().sub(a).normalize()
    const up = Math.abs(axis.y) > 0.87 ? new V(1, 0, 0) : new V(0, 1, 0)
    return { a, b, axis, up: up.addScaledVector(axis, -axis.dot(up)).normalize(), d: a.distanceTo(b) }
  })
  function tangent(i: number) {
    if (!i) return spans[0].axis.clone()
    if (i === spans.length) return spans[i - 1].axis.clone()
    const v = spans[i - 1].axis.clone().add(spans[i].axis)
    return v.lengthSq() < 1e-6 ? v : v.normalize().multiplyScalar(0.75)
  }
  const draw = (rise: number) => {
    const path = [anchors[0]],
      handles: V[] = []
    spans.forEach(({ a, b, d, up }, i) => {
      const u = tangent(i),
        v = tangent(i + 1)
      const n = !c.via.length && !rise ? 1 : 12
      for (let k = 1; k <= n; k++) {
        const t = k / n,
          f = t * (1 - t)
        const pt = a
          .clone()
          .lerp(b, t * t * (3 - 2 * t))
          .addScaledVector(u, d * f * (1 - t))
          .addScaledVector(v, -d * f * t)
          .addScaledVector(up, 16 * f * f * rise * d)
        if (k === n / 2) handles.push(pt)
        path.push(pt)
      }
      if (n === 1) handles.push(a.clone().lerp(b, 0.5))
    })
    return { path, handles }
  }
  let curve = draw(0)
  const need = pathLength(curve.path)
  if (c.cut > need + 0.001 && need > 0.001) {
    let lo = 0,
      hi = c.cut / need + 1
    for (let j = 0; j < 19; j++) {
      const mid = (lo + hi) / 2
      curve = draw(mid)
      if (pathLength(curve.path) < c.cut) lo = mid
      else hi = mid
    }
  }
  const { path, handles } = curve
  let radius = Infinity,
    at = anchors[0]
  for (let i = 1; i < path.length - 1; i++) {
    const u = path[i].clone().sub(path[i - 1]),
      v = path[i + 1].clone().sub(path[i])
    if (u.lengthSq() < 1e-8 || v.lengthSq() < 1e-8) continue
    const angle = u.angleTo(v)
    if (angle < 0.001) continue
    const r = (u.length() + v.length()) / (4 * Math.tan(angle / 2))
    if (r < radius) {
      radius = r
      at = path[i]
    }
  }
  const limit = stock[c.stock].diameter * 3
  const fixed = new Set((c.ties || []).filter((t) => t.tension >= 35).map((t) => t.i))
  let span = 0,
    free = 0
  for (let i = 1; i < path.length; i++) {
    span += path[i].distanceTo(path[i - 1])
    if (i === path.length - 1 || (i % 12 === 0 && fixed.has(i / 12 - 1))) {
      free = Math.max(free, span)
      span = 0
    }
  }
  return {
    anchors,
    path,
    handles,
    need,
    radius,
    limit,
    at,
    free,
    short: c.cut > 0 && c.cut + 0.001 < need,
    slack: c.cut - need,
  }
}
export function electrical(lines: Cable[], pos: Space, tug = false) {
  const leads: Lead[] = []
  for (const c of lines) {
    const { short } = route(c, pos)
    for (let i = 0; i < 2; i++) {
      const e = c.ends[i]
      if (e.joint === '连锡' && e.neighbor) leads.push({ a: sidePin(c, i), b: e.neighbor, ohm: 0.008 })
    }
    if (!c.cut || short || c.ends.some((e) => ['待加工', '松脱', '过热'].includes(e.joint))) continue
    const cold = c.ends.filter((e) => e.joint === '虚焊').length
    const wear = c.wear ?? 0
    if (wear >= 100 || (tug && (cold || wear >= 60))) continue
    leads.push({
      a: c.a,
      b: c.b,
      ohm:
        0.012 + (stock[c.stock].rate * c.cut) / 1000 + 8 * cold + (wear >= 60 ? (wear - 59) * 0.15 : 0),
    })
  }
  return leads
}
export function supplyModel(lines: Cable[], pos: Space, power: boolean, tug: boolean, source: 'X' | 'P') {
  const leads = electrical(lines, pos, tug)
  return network(leads, power, false, source)
}
export function prefab(w: Lead[], pos: Space): Cable[] {
  return w.map((e) => {
    const s =
      ['DC', 'HOST', 'USB2'].includes(e.a) || ['DC', 'HOST', 'USB2'].includes(e.b)
        ? 3
        : method(e.a) === '压接' || method(e.b) === '压接'
          ? 0
          : e.a.startsWith('X')
            ? 2
            : 1
    const c = makeCable(e.a, e.b, s, pins[e.a].color)
    c.cut = Math.ceil(route(c, pos).need + 2)
    for (let i = 0; i < 2; i++)
      c.ends[i] = { strip: stripTarget(c, i), joint: e.ohm && i === 0 ? '虚焊' : '合格' }
    return c
  })
}

export type Hole = {
  id: string
  name: string
  at: V
  dir: V
  size: number
  stack: number
  min: number
  max: number
  limit: string
}
export const holes: Hole[] = []
function hole(
  id: string,
  name: string,
  at: Point,
  dir: Point,
  size: number,
  stack: number,
  min: number,
  max: number,
  limit: string,
) {
  holes.push({ id, name, at: new V(...at), dir: new V(...dir), size, stack, min, max, limit })
}
corners.forEach(([x, z], i) => {
  for (let j = 0; j < 4; j++)
    hole(
      'm' + i + 's' + j,
      'M' + (i + 1) + ' · 孔 ' + (j + 1),
      [x + [-6, 6, 6, -6][j], 2.1, z + [-6, 6, -6, 6][j]],
      [0, -1, 0],
      2,
      3.5,
      2,
      3,
      '绕组保护区',
    )
})
postPos.forEach(([x, z], i) => {
  hole('lock' + i, '上板柱 ' + (i + 1), [x, 40, z], [0, -1, 0], 3, 3, 3, 4, '支柱盲孔底')
  hole('low' + i, '底板柱 ' + (i + 1), [x, -2, z], [0, 1, 0], 3, 3, 3, 4, '支柱盲孔底')
})
for (let j = 0; j < 2; j++)
  hole(
    'camS' + j,
    '相机后孔 ' + (j + 1),
    [j ? 22.5 : -22.5, 24, 82.5],
    [0, 0, 1],
    3,
    3,
    1.5,
    3,
    '相机壳体内侧',
  )
export const seats = Object.fromEntries(holes.map((h) => [h.id, h])) as Record<string, Hole>
export const initialScrew = (hole: string): Screw => ({
  hole,
  diameter: seats[hole].size,
  length: hole.startsWith('cam') ? 5 : 6,
  washer: 0,
  offset: 0,
})
export function shaft(s: Screw) {
  const h = seats[s.hole],
    origin = h.at.clone().add(new V(s.offset, 0, 0))
  const base = origin.clone().addScaledVector(h.dir, -s.washer)
  const tip = base.clone().addScaledVector(h.dir, s.length)
  const head = base.clone().addScaledVector(h.dir, -s.diameter * 0.68)
  const depth = tip.clone().sub(h.at).dot(h.dir) - h.stack
  const gap = h.max - depth
  const faults: string[] = []
  if (s.diameter !== h.size) faults.push('孔径不匹配 · 该孔为 M' + h.size)
  if (Math.abs(s.offset) + s.diameter / 2 > h.size / 2 + 0.2) faults.push('偏心碰孔壁')
  if (depth < h.min - 0.0001) faults.push(depth <= 0 ? '未进入螺纹' : '有效旋入不足')
  if (gap < -0.0001) faults.push('侵入' + h.limit + ' ' + (-gap).toFixed(1) + ' mm')
  return { h, base, tip, head, depth, gap, faults }
}
const num = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max
const isPin = (s: string) => typeof s === 'string' && Object.hasOwn(pins, s)
export function validRig(r: Rig) {
  return (
    !!r &&
    Array.isArray(r.notes) &&
    r.notes.length <= 40 &&
    r.notes.every((n) => typeof n === 'string' && n.length < 500) &&
    Array.isArray(r.screws) &&
    r.screws.length <= holes.length &&
    r.screws.every(
      (s, i) =>
        s &&
        Object.hasOwn(seats, s.hole) &&
        [2, 3].includes(s.diameter) &&
        num(s.length, 2, 40) &&
        num(s.washer, 0, 3) &&
        num(s.offset, -5, 5) &&
        (s.torque === undefined || num(s.torque, 0, 150)) &&
        (s.damaged === undefined || typeof s.damaged === 'boolean') &&
        r.screws.findIndex((q) => q.hole === s.hole) === i,
    ) &&
    Array.isArray(r.lines) &&
    r.lines.length <= 100 &&
    r.lines.every(
      (c, i) =>
        c &&
        isPin(c.a) &&
        isPin(c.b) &&
        c.a !== c.b &&
        r.lines.findIndex((x) => same(c, x)) === i &&
        Number.isInteger(c.stock) &&
        num(c.stock, 0, stock.length - 1) &&
        num(c.cut, 0, 1200) &&
        typeof c.color === 'string' &&
        /^#[a-f0-9]{6}$/i.test(c.color) &&
        Array.isArray(c.via) &&
        c.via.length <= 18 &&
        (c.wear === undefined || num(c.wear, 0, 100)) &&
        (c.ties === undefined ||
          (Array.isArray(c.ties) &&
            c.ties.length <= c.via.length &&
            c.ties.every(
              (t, j) =>
                t &&
                Number.isInteger(t.i) &&
                num(t.i, 0, c.via.length - 1) &&
                num(t.tension, 0, 100) &&
                ((t.support === undefined && t.foot === undefined) ||
                  (typeof t.support === 'string' &&
                    /^(base|guard|deck|post[0-4]|bracket)$/.test(t.support) &&
                    Array.isArray(t.foot) &&
                    t.foot.length === 3 &&
                    t.foot.every((x) => num(x, -160, 160)))) &&
                c.ties!.findIndex((x) => x.i === t.i) === j,
            ))) &&
        c.via.every((p) => Array.isArray(p) && p.length === 3 && p.every((x) => num(x, -160, 160))) &&
        Array.isArray(c.ends) &&
        c.ends.length === 2 &&
        c.ends.every(
          (e, j) =>
            e &&
            num(e.strip, 0, 10) &&
            ['待加工', '合格', '虚焊', '连锡', '过热', '松脱'].includes(e.joint) &&
            (e.joint !== '连锡' ||
              (isPin(e.neighbor!) &&
                pins[e.neighbor!].part === pins[sidePin(c, j)].part &&
                e.neighbor !== sidePin(c, j))),
        ),
    )
  )
}
