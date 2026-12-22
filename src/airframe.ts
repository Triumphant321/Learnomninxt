import type { Controller } from './avionics.ts'
import { course, debugStart } from './course.ts'
import { allWires, network, pins, same } from './circuit.ts'
import {
  electrical,
  validRig,
  blankRig,
  holes,
  seats,
  initialScrew,
  prefab,
  route,
  shaft,
  type Rig,
  type Screw,
  type Space,
  type Cable,
} from './fabrication.ts'
import type { Issue } from './clearance.ts'

export const sequence = course
  .slice(0, debugStart)
  .filter((s) => s.kind === 'place')
  .flatMap((s) => s.ids)
export const structure = sequence.filter((id) => !seats[id])
export const lessonOf = (id: string) => course.find((s) => s.ids.includes(id))!
export function partName(id: string) {
  if (seats[id]) return seats[id].name
  const lesson = lessonOf(id)
  return lesson.title + (lesson.ids.length > 1 ? ' · ' + (lesson.ids.indexOf(id) + 1) : '')
}
export type Plane = {
  controller?: Controller
  parts: string[]
  rig: Rig
  yaw: number
  cycles: number
  checks: string[]
  journal: string[]
}
export const freshPlane = (): Plane => ({
  parts: ['base'],
  rig: blankRig,
  yaw: 0,
  cycles: 0,
  checks: [],
  journal: [],
})
export const reference = (pos: Space, copy?: Rig): Plane => ({
  ...freshPlane(),
  parts: structure.slice(),
  rig: copy
    ? { ...copy, screws: copy.screws.map((s) => ({ ...s, torque: s.torque ?? 20 })) }
    : {
        lines: prefab(allWires, pos),
        screws: holes.map((h) => ({ ...initialScrew(h.id), torque: 100 })),
        notes: [],
      },
})
export const placed = (p: Plane, id: string) =>
  p.parts.includes(id) || p.rig.screws.some((s) => s.hole === id)
export function needs(id: string): string[] {
  if (/^m\ds/.test(id)) return ['motor' + id[1]]
  if (/^low/.test(id)) return ['post' + id.at(-1)]
  if (/^lock/.test(id)) return ['post' + id.at(-1), 'deck']
  if (/^camS/.test(id)) return ['cam']
  if (/^grom/.test(id)) return ['esc']
  if (/^nut/.test(id)) return ['fc']
  if (/^strap/.test(id)) return ['battery']
  return (
    (
      {
        esc: ['stud0', 'stud1', 'stud2', 'stud3'],
        fc: ['esc'],
        cam: ['bracket'],
        cool: ['computer'],
        battery: ['deck'],
        deck: ['post0', 'post1', 'post2', 'post3', 'post4'],
      } as Record<string, string[]>
    )[id] || []
  )
}
export const missing = (p: Plane, id: string) => needs(id).filter((k) => !placed(p, k))
export function blockers(p: Plane, id: string) {
  const items = sequence.filter((k) => placed(p, k) && needs(k).includes(id)).map(partName)
  if (p.rig.lines.some((l) => [l.a, l.b].some((k) => pins[k].part === id))) items.push('相连导线')
  if (p.rig.lines.some((c) => c.ties?.some((t) => t.support === id))) items.push('附着扎带')
  return items
}
export const activePin = (parts: string[], id: string) => parts.includes(pins[id].part)
export function validPlane(p: Plane) {
  return (
    !!p &&
    Array.isArray(p.parts) &&
    p.parts.includes('base') &&
    p.parts.every((k, i) => structure.includes(k) && p.parts.indexOf(k) === i && !missing(p, k).length) &&
    [0, 90, 180, 270].includes(p.yaw) &&
    Number.isSafeInteger(p.cycles) &&
    p.cycles >= 0 &&
    [p.journal, p.checks].every(
      (t) =>
        Array.isArray(t) && t.length <= 120 && t.every((k) => typeof k === 'string' && k.length <= 500),
    ) &&
    validRigForPlane(p)
  )
}
function validRigForPlane(p: Plane) {
  return (
    validRig(p.rig) &&
    p.rig.screws.every(
      (s) => !missing(p, s.hole).length && s.torque !== undefined && (s.torque <= 120 || s.damaged),
    ) &&
    p.rig.lines.every((c) => !c.ties?.some((t) => t.support && !p.parts.includes(t.support))) &&
    p.rig.lines.every((c) => activePin(p.parts, c.a) && activePin(p.parts, c.b))
  )
}
export function torqueState(s?: Screw) {
  if (!s) return '空孔'
  if (s.damaged || (s.torque ?? 0) > 120) return '螺纹损伤'
  if (shaft(s).faults.length) return '配合异常'
  if ((s.torque ?? 0) < 80) return '预紧不足'
  return '稳定'
}
export const tighten = (s: Screw, torque: number): Screw => ({
  ...s,
  torque,
  damaged: !!s.damaged || torque > 120,
})
export function fatigue(c: Cable, pos: Space, i: number, contacts: Issue[]) {
  const r = route(c, pos)
  const hits = contacts.filter((x) => x.wire === i || x.other === i)
  const pinch = hits.some((x) => x.hole),
    rubbing = hits.some((x) => x.danger)
  const crush = c.ties?.some((t) => t.tension > 80)
  const flex = Math.max(0, r.free / 40 - 1)
  const kink = Math.max(0, 1 - r.radius / r.limit)
  const flutter = Math.min(3, Math.max(0, r.slack) / Math.max(5, r.need * 0.12))
  const rate =
    (pinch ? 12 : rubbing ? 2.6 : hits.length ? 1 : 0) +
    (crush ? 9 : 0) +
    flex * 2.4 +
    kink * 4 +
    flutter * 1.3
  return { rate, pinch, crush, rubbing, flex, kink, flutter }
}
const screwAt = (p: Plane, id: string) => p.rig.screws.find((s) => s.hole === id)
const motorHoles = (n: number) => [0, 1, 2, 3].map((i) => 'm' + n + 's' + i)
export function shakeIndex(p: Plane) {
  const absent = (prefix: string) => structure.filter((k) => k.startsWith(prefix) && !placed(p, k)).length
  const loose = holes.filter((h) => !missing(p, h.id).length && torqueState(screwAt(p, h.id)) !== '稳定')
  const uneven = p.rig.screws.reduce(
    (sum, s) => sum + Math.max(0, Math.abs(100 - (s.torque ?? 0)) - 10),
    0,
  )
  return Math.round(
    8 +
      absent('grom') * 19 +
      absent('nut') * 14 +
      loose.length * 6 +
      uneven * 0.035 +
      (!placed(p, 'guard') ? 3 : 0),
  )
}
// Deterministic, accelerated shaker. One batch is measured in teaching cycles.
export function vibrate(
  p: Plane,
  pos: Space,
  contacts: Issue[],
  cycles: number,
  strength: number,
): Plane {
  const intensity = (cycles / 100) * strength * (1 + Math.min(2, shakeIndex(p) / 80))
  const screws = p.rig.screws.map((s) => {
    const k = torqueState(s) === '稳定' ? 0.45 : 3.5
    return { ...s, torque: Math.max(0, Math.round(((s.torque ?? 0) - intensity * k) * 100) / 100) }
  })
  const lines = p.rig.lines.map((c, i) =>
    !c.cut
      ? c
      : {
          ...c,
          wear: Math.min(
            100,
            Math.round(((c.wear || 0) + fatigue(c, pos, i, contacts).rate * intensity) * 100) / 100,
          ),
        },
  )
  return { ...p, cycles: p.cycles + cycles, rig: { ...p.rig, lines, screws }, checks: [] }
}
export function service(
  p: Plane,
  pos: Space,
  power: boolean,
  stress = false,
  pulse = false,
  source: 'X' | 'P' = 'X',
) {
  const leads = electrical(p.rig.lines, pos, stress)
  const net = network(leads, power && activePin(p.parts, source + '+'), false, source, {
    parts: p.parts,
    pulse,
  })
  const ok = (a: string, b: string) =>
    leads.some((l) => same(l, { a, b }) && (l.ohm ?? 0) < 1) &&
    [a, b].every((pin) => leads.filter((l) => l.a === pin || l.b === pin).length === 1)
  const v = (neg: string, plus: string) => net.measure(neg, plus, 'V⎓').value ?? 0
  const fc = net.fc && placed(p, 'fc'),
    esc = placed(p, 'esc') && v('B-', 'B+') > 17
  const rx = v('RG', 'RV') > 4.5 && ok('RG', 'FG') && ok('RV', 'FV')
  const computer = net.bec && v('JG', 'JP') > 10.5 && placed(p, 'ssd') && placed(p, 'computer')
  const rc = rx && fc && ok('RS', 'FR')
  const telemetry = computer && fc && ok('TT', 'UR') && ok('TR', 'UT') && ok('TG', 'UG')
  const camera = computer && ok('DC', 'HOST') && placed(p, 'cam')
  const vision = camera && ['camS0', 'camS1'].every((k) => torqueState(screwAt(p, k)) === '稳定')
  const vibration = shakeIndex(p)
  function pulseMotor(channel: number) {
    const fault = (reason: string) => ({ reason, arm: -1, ccw: false, pass: false })
    if (!fc || !esc) return fault('主电或飞控掉线')
    const outputs = [0, 1, 2, 3].filter((i) => ok('F' + (channel + 2), 'E' + (i + 2)))
    if (outputs.length !== 1) return fault('没有唯一有效的控制信号')
    const map = ['A', 'B', 'C'].map((ph) => {
      const pin = 'EM' + (outputs[0] + 1) + ph
      const other = leads.find((l) => l.a === pin || l.b === pin)
      const k = other?.a === pin ? other.b : other?.a
      return k && /^M[1-4][ABC]$/.test(k) && ok(pin, k) ? k : ''
    })
    if (!map[0] || new Set(map.map((x) => x[1])).size !== 1 || new Set(map).size !== 3)
      return fault('缺相或三相未落在同一台电机')
    const arm = +map[0][1] - 1,
      screws = motorHoles(arm).map((k) => screwAt(p, k))
    if (screws.some((s) => s && shaft(s).gap < -0.001))
      return fault('M' + (arm + 1) + ' 绕组净空不足，禁止点动')
    if (screws.some((s) => !s || torqueState(s) !== '稳定'))
      return fault('M' + (arm + 1) + ' 固定异常，台架锁止')
    const normal = 'ABCAB'.includes(map.map((x) => x[2]).join(''))
    const ccw = arm < 2 === normal
    return {
      arm,
      ccw,
      pass: arm === channel && normal,
      reason: arm !== channel ? '输出映射异常' : !normal ? '相序反向' : '位置与旋向一致',
    }
  }
  const bus = net.measure('B-', 'B+', 'V⎓').display
  return { net, fc, esc, rx, computer, rc, telemetry, camera, vision, vibration, pulseMotor, bus, ok }
}
