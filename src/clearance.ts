import { Box3, Vector3 as V, Triangle, Ray, Line3, type Group, type Mesh } from 'three'
import { pins } from './circuit.ts'
import { shaft, stock, route, boardNames, type Rig, type Space, type Cable } from './fabrication.ts'
import { corners } from './model.ts'

type Facet = { face: Triangle; bounds: Box3 }
type Tree = { box: Box3; items?: Facet[]; left?: Tree; right?: Tree }
type Skin = { id: string; name: string; tree: Tree }
export type Issue = {
  what: string
  at: V
  wire?: number
  other?: number
  hole?: string
  danger?: boolean
}
const names: Record<string, string> = {
  base: '底板 / 机臂',
  guard: '护圈',
  cool: '风扇外壳',
  ssd: 'SSD',
  deck: '上板',
  bracket: '相机支架',
  ...boardNames,
}
function tree(items: Facet[]): Tree {
  const box = new Box3()
  for (const f of items) box.union(f.bounds)
  if (items.length < 20) return { box, items }
  const size = box.getSize(new V()),
    axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z'
  items.sort((a, b) => a.bounds.min[axis] - b.bounds.min[axis])
  const mid = items.length >> 1
  return { box, left: tree(items.slice(0, mid)), right: tree(items.slice(mid)) }
}
// Read the same batched model triangles used for rendering, including plate slots.
export function surfaces(parts: Record<string, Group>) {
  const result: Skin[] = []
  for (const [id, node] of Object.entries(parts)) {
    const items: Facet[] = []
    node.updateMatrixWorld(true)
    for (const m of node.children as Mesh[]) {
      const attr = m.geometry.getAttribute('position'),
        index = m.geometry.index
      const vertex = (i: number) =>
        new V().fromBufferAttribute(attr, index ? index.getX(i) : i).applyMatrix4(m.matrixWorld)
      for (let i = 0; i < (index?.count ?? attr.count); i += 3) {
        const a = vertex(i),
          b = vertex(i + 1),
          c = vertex(i + 2)
        items.push({ face: new Triangle(a, b, c), bounds: new Box3().setFromPoints([a, b, c]) })
      }
    }
    if (items.length)
      result.push({
        id,
        name: names[id] || (/post/.test(id) ? '支柱' : /stud|nut|grom/.test(id) ? '飞控堆栈紧固件' : id),
        tree: tree(items),
      })
  }
  return result
}
export type Skins = ReturnType<typeof surfaces>
// Snap the teaching tie mount to the closest installed structural triangle.
export function support(skins: Skins, point: V, radius: number) {
  let best = Infinity,
    id = '',
    name = ''
  const seat = new V(),
    normal = new V(),
    q = new V()
  function visit(tree: Tree, skin: Skin) {
    if (tree.box.distanceToPoint(point) >= best) return
    if (tree.left) visit(tree.left, skin)
    if (tree.right) visit(tree.right, skin)
    for (const f of tree.items || []) {
      f.face.closestPointToPoint(point, q)
      const distance = q.distanceTo(point)
      if (distance < best) {
        best = distance
        seat.copy(q)
        f.face.getNormal(normal)
        id = skin.id
        name = skin.name
      }
    }
  }
  for (const skin of skins)
    if (/^(base|guard|deck|post[0-4]|bracket)$/.test(skin.id)) visit(skin.tree, skin)
  if (!id) return null
  if (best > 0.001) normal.copy(point).sub(seat).normalize()
  if (normal.lengthSq() < 0.1) normal.set(0, 1, 0)
  const center = seat.clone().addScaledVector(normal, radius + 1.1)
  return { id, name, foot: seat.toArray(), via: center.toArray(), delta: point.distanceTo(center) }
}
export function nearest(a: V, b: V, c: V, d: V) {
  const dir = b.clone().sub(a),
    length = dir.length()
  const p = new V(),
    q = new V()
  if (length < 1e-7) p.copy(a)
  else {
    new Ray(a, dir.normalize()).distanceSqToSegment(c, d, p, q)
    if (p.distanceToSquared(a) > length * length) p.copy(b)
  }
  if (c.distanceToSquared(d) < 1e-12) q.copy(c)
  else new Line3(c, d).closestPointToPoint(p, true, q)
  return { distance: p.distanceTo(q), point: p }
}
export function contact(surface: Tree, a: V, b: V, r: number): V | undefined {
  const box = new Box3().setFromPoints([a, b]).expandByScalar(r)
  if (!box.intersectsBox(surface.box)) return
  const ray = new Ray(a, b.clone().sub(a).normalize()),
    hit = new V(),
    length = a.distanceToSquared(b)
  function check(t: Tree): V | undefined {
    if (!box.intersectsBox(t.box)) return
    if (!t.items) return check(t.left!) || check(t.right!)
    for (const { face: f, bounds } of t.items) {
      if (!box.intersectsBox(bounds)) continue
      if (ray.intersectTriangle(f.a, f.b, f.c, false, hit) && a.distanceToSquared(hit) <= length)
        return hit.clone()
      for (const p of [a, b]) if (f.closestPointToPoint(p, hit).distanceToSquared(p) <= r * r) return p
      for (const [x, y] of [
        [f.a, f.b],
        [f.b, f.c],
        [f.c, f.a],
      ]) {
        const q = nearest(a, b, x, y)
        if (q.distance < r) return q.point
      }
    }
  }
  return check(surface)
}
export function disk(
  a: V,
  b: V,
  r: number,
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
) {
  const low = y - height - r,
    high = y + height + r
  if (Math.max(a.y, b.y) < low || Math.min(a.y, b.y) > high) return
  let start = 0,
    end = 1
  if (Math.abs(b.y - a.y) > 1e-6) {
    const t = (low - a.y) / (b.y - a.y),
      u = (high - a.y) / (b.y - a.y)
    start = Math.max(start, Math.min(t, u))
    end = Math.min(end, Math.max(t, u))
  }
  const dx = b.x - a.x,
    dz = b.z - a.z
  const k = Math.max(start, Math.min(end, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  const p = a.clone().lerp(b, k)
  if (Math.hypot(p.x - x, p.z - z) <= radius + r) return p
}
function spans(c: Cable, pos: Space) {
  const { path } = route(c, pos)
  const list = path
    .slice(1)
    .map((b, i) => ({ a: path[i], b, d: b.distanceTo(path[i]), before: 0, after: 0 }))
    .filter((s) => s.d > 0.0001)
  let l = 0
  for (const s of list) {
    s.before = l
    l += s.d
  }
  for (const s of list) s.after = l - s.before - s.d
  return list
}
export function inspect(rig: Rig, pos: Space, skins: Skins = [], parts?: string[]) {
  const issues: Issue[] = []
  const lines = rig.lines.map((c) => ({ c, r: stock[c.stock].diameter / 2, segments: spans(c, pos) }))
  const bolts = rig.screws.map((s) => ({ ...shaft(s), s }))
  for (const [i, { h, head, base, tip, s, faults }] of bolts.entries()) {
    for (const what of faults) issues.push({ hole: h.id, what, at: tip, danger: true })
    for (const other of bolts.slice(i + 1)) {
      const q = nearest(head, tip, other.head, other.tip)
      if (q.distance < (s.diameter + other.s.diameter) * 0.5)
        issues.push(
          { hole: h.id, what: '与 ' + other.h.name + ' 的螺杆相撞', at: q.point, danger: true },
          { hole: other.h.id, what: '与 ' + h.name + ' 的螺杆相撞', at: q.point, danger: true },
        )
    }
    for (const skin of skins) {
      const own = h.id.startsWith('m')
        ? ['base', 'motor' + h.id[1]]
        : h.id.startsWith('cam')
          ? ['bracket', 'cam']
          : [h.id.startsWith('lock') ? 'deck' : 'base', 'post' + h.id.slice(-1)]
      if (own.includes(skin.id)) continue
      const p =
        contact(skin.tree, base, tip, s.diameter / 2) || contact(skin.tree, head, base, s.diameter * 0.9)
      if (p) issues.push({ hole: h.id, at: p, what: '螺钉碰到' + skin.name, danger: true })
    }
    for (const [j, [x, z]] of corners.entries()) {
      const p = disk(head, tip, s.diameter / 2, x, -21, z, 45, 3)
      if (p) issues.push({ hole: h.id, at: p, what: '侵入 M' + (j + 1) + ' 桨盘预留区', danger: true })
    }
  }
  for (const [wire, { c, r, segments }] of lines.entries()) {
    const found = new Set<string>()
    const add = (key: string, what: string, at: V, more: Partial<Issue> = {}) => {
      if (!found.has(key)) issues.push({ what, at, wire, ...more })
      found.add(key)
    }
    for (const { a, b, d, before, after } of segments) {
      for (const skin of skins) {
        if (found.has(skin.id)) continue
        // Permit the last few millimetres of a termination to meet its own board.
        const trim = skin.id === pins[c.a].part ? Math.max(0, 3 + r - before) : 0
        const tail = skin.id === pins[c.b].part ? Math.max(0, 3 + r - after) : 0
        if (trim + tail >= d) continue
        const p = contact(
          skin.tree,
          trim ? a.clone().lerp(b, trim / d) : a,
          tail ? b.clone().lerp(a, tail / d) : b,
          r,
        )
        if (p) add(skin.id, '触碰' + skin.name, p, { danger: true })
      }
      const fan = disk(a, b, r, 0, 31, 48, 21, 3)
      if (fan && (!parts || parts.includes('cool'))) add('rotor', '进入散热叶轮', fan, { danger: true })
      for (const [j, [x, z]] of corners.entries()) {
        if (parts && !parts.includes('motor' + j)) continue
        const p = disk(a, b, r, x, -21, z, 45, 3) || disk(a, b, r, x, -13, z, 11.7, 3.4)
        if (p) add('motor-disk' + j, '进入 M' + (j + 1) + ' 旋转预留区', p, { danger: true })
      }
      for (const { h, head, base, tip, s } of bolts) {
        const rod = nearest(a, b, base, tip),
          cap = nearest(a, b, head, base)
        if (rod.distance < r + s.diameter / 2 || cap.distance < r + s.diameter * 0.93)
          add(h.id, '被 ' + h.name + ' 的螺钉挤压', rod.distance < cap.distance ? rod.point : cap.point, {
            hole: h.id,
            danger: true,
          })
      }
      for (let j = 0; j < wire; j++) {
        const other = lines[j],
          key = 'cross' + j
        if (found.has(key)) continue
        for (const e of other.segments) {
          const q = nearest(a, b, e.a, e.b)
          if (q.distance >= r + other.r) continue
          if (
            [c.a, c.b].some((k) => (other.c.a === k || other.c.b === k) && pos[k].distanceTo(q.point) < 4)
          )
            continue
          add(key, '与线 ' + (j + 1) + ' 交叠，检查磨损', q.point, { other: j })
          break
        }
      }
    }
  }
  return issues
}
