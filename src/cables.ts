import * as T from 'three'
import { groupFor, leadColor, pins, type Lead } from './circuit'

export const baked = (id: string) =>
  /^(phase\d+|bridge|rcwire|power|uart|usb|capLegs|jackTails)$/.test(id)
export function pinPoint(id: string, parts: Record<string, T.Group>) {
  const p = pins[id]
  return new T.Vector3(...p.xyz).applyQuaternion(parts[p.part].quaternion).add(parts[p.part].position)
}
export function releaseMeshes(g: T.Group) {
  for (const m of g.children as T.Mesh<T.BufferGeometry, T.Material>[]) {
    m.geometry.dispose()
    m.material.dispose()
  }
  g.clear()
}
export function strand(
  a: T.Vector3,
  b: T.Vector3,
  color: string,
  r: number,
  offset = 0,
  machine = false,
  lead?: Lead,
) {
  const delta = b.clone().sub(a)
  const d = delta.length()
  const mid = a.clone().lerp(b, 0.5)
  const arch = Math.min(16, 2 + d * 0.19)
  const flank = new T.Vector3(-delta.z, 0, delta.x).normalize().multiplyScalar(offset)
  const lift = new T.Vector3(0, arch, 0)
  let pts = [
    a,
    a.clone().lerp(b, 0.19).addScaledVector(lift, 0.68).addScaledVector(flank, 0.4),
    mid.add(lift).add(flank),
    b.clone().lerp(a, 0.19).addScaledVector(lift, 0.68).addScaledVector(flank, 0.4),
    b,
  ]
  if (machine && lead) {
    const area = groupFor(lead)!
    const rev = area.left.includes(lead.b),
      l = rev ? b : a,
      h = rev ? a : b
    const p = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
    const i = area.left.indexOf(rev ? lead.b : lead.a)
    if (i >= 0 && area.right.includes(rev ? lead.a : lead.b)) {
      if (area.id === 'stack') pts = [l, p(l.x, 13, 14), p(l.x, 18, 14), p(h.x, 22, 9), h]
      if (area.id === 'main' && i < 2) pts = [l, p(l.x, 26, -40), p(23, 13 + i * 3, -36), h]
      if (area.id === 'rc') pts = [l, p(-22 - i * 1.2, 14, -41), p(-23 - i, 20, -5), h]
      if (area.id === 'input') pts = [l, p(-24, 10, -31 + i * 3), p(h.x, 11, -14), h]
      if (area.id === 'output') pts = [l, p(-35 - i * 2, 14, 37), p(-33 - i * 2, 14, 48), h]
      if (area.id === 'uart') pts = [l, p(21 + i * 1.4, 16, -28), p(23 + i * 1.4, 14, 10), h]
      if (area.id === 'usb') pts = [l, p(54, 24, 98), p(53, 18, 76), p(45, 16, 59), h]
      if (area.id.startsWith('phase'))
        pts = [l, p(l.x * 0.86, 1, l.z * 0.8), p(l.x * 0.6, 8, l.z * 0.4 + i * 2), h]
    }
  }
  const path = new T.CatmullRomCurve3(pts)
  const mesh = new T.Mesh(
    new T.TubeGeometry(path, 40, r, 10, false),
    new T.MeshStandardMaterial({ color, roughness: 0.49, metalness: 0.12 }),
  )
  mesh.userData.lead = lead
  mesh.castShadow = true
  return mesh
}
export function harness(
  group: T.Group,
  parts: Record<string, T.Group>,
  wires: Lead[],
  machine: boolean,
  highlight?: Lead,
) {
  releaseMeshes(group)
  for (const e of wires) {
    if (!parts[pins[e.a].part] || !parts[pins[e.b].part]) continue
    const area = groupFor(e)!
    const i = Math.max(area.left.indexOf(e.a), area.left.indexOf(e.b))
    const offset = (i - (area.left.length - 1) * 0.5) * 2.2
    const r =
      area.id === 'main'
        ? i < 2 && i !== -1
          ? 1.42
          : 0.73
        : area.id === 'usb'
          ? 1.8
          : area.id.startsWith('phase')
            ? 0.86
            : area.id === 'stack'
              ? 0.39
              : 0.5
    const m = strand(pinPoint(e.a, parts), pinPoint(e.b, parts), leadColor(e), r, offset, machine, e)
    if (highlight === e) {
      m.material.emissive.setHex(0xff7812)
      m.material.emissiveIntensity = 0.8
    }
    group.add(m)
  }
}
