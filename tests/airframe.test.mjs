import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 as V } from 'three'
import { Group, BoxGeometry, Mesh } from 'three'
import { surfaces, support } from '../src/clearance.ts'
import { pins } from '../src/circuit.ts'
import { route, pathLength, electrical } from '../src/fabrication.ts'
import {
  freshPlane,
  validPlane,
  reference,
  service,
  tighten,
  torqueState,
  shakeIndex,
  vibrate,
  blockers,
  missing,
  fatigue,
} from '../src/airframe.ts'
const pos = Object.fromEntries(Object.keys(pins).map((k, i) => [k, new V(i, 0, 0)]))
pos['X+'] = new V(-40, 0, 0)
pos['B+'] = new V(40, 0, 0)
const find = (p, k) => p.rig.lines.find((c) => c.a === k)
const run = (p, ...args) => service(p, pos, true, ...args)
test('tie seats on an installed structural triangle, not a nearby electrical board', () => {
  const b = new Group(),
    e = new Group()
  b.add(new Mesh(new BoxGeometry(40, 4, 40)))
  e.add(new Mesh(new BoxGeometry(10, 10, 10)))
  const from = new V(0, 10, 0)
  const result = support(surfaces({ base: b, esc: e }), from, 1)
  assert.equal(result.id, 'base')
  assert.deepEqual(result.foot, [0, 2, 0])
  assert.ok(Math.abs(result.via[1] - 4.1) < 0.01)
  assert.equal(support(surfaces({ esc: e }), from, 1), null)
  const p = reference(pos),
    c = find(p, 'X+')
  c.via = [result.via]
  c.ties = [{ i: 0, foot: result.foot, support: 'guard', tension: 50 }]
  assert.ok(blockers(p, 'guard').includes('附着扎带'))
  p.parts = p.parts.filter((k) => k !== 'guard')
  assert.ok(!validPlane(p))
})
test('one assembly, connected parts cannot disappear and orphaned hardware is rejected', () => {
  const empty = freshPlane()
  assert.ok(validPlane(empty) && !run(empty).net.on)
  assert.deepEqual(missing(empty, 'm0s0'), ['motor0'])
  const p = reference(pos)
  assert.ok(validPlane(p))
  assert.ok(blockers(p, 'fc').includes('相连导线'))
  assert.ok(!validPlane({ ...empty, rig: p.rig }))
  for (const bad of [
    { wear: 101 },
    { ties: [{ i: 0, tension: 50 }] },
    { ties: [{ i: 0, tension: -1 }], via: [[0, 0, 0]] },
  ]) {
    const q = reference(pos)
    Object.assign(q.rig.lines[0], bad)
    assert.ok(!validPlane(q))
  }
})
test('pulse follows PWM wiring, motor phase parity, physical clearance and clamping', () => {
  const p = reference(pos),
    motor = () => run(p, false, true).pulseMotor(0)
  assert.ok(motor().pass)
  const a = find(p, 'E2'),
    b = find(p, 'E3')
  ;[a.b, b.b] = [b.b, a.b]
  a.cut = b.cut = 100
  assert.equal(motor().arm, 1)
  ;[a.b, b.b] = [b.b, a.b]
  const [c, d] = p.rig.lines
  ;[c.b, d.b] = [d.b, c.b]
  c.cut = d.cut = 100
  assert.equal(motor().ccw, false)
  const s = p.rig.screws[0]
  s.length = 9
  assert.match(motor().reason, /净空/)
  s.length = 6
  p.rig.screws[0] = tighten(tighten(s, 130), 100)
  assert.equal(torqueState(p.rig.screws[0]), '螺纹损伤')
  assert.match(motor().reason, /固定/)
  p.rig.screws[0] = tighten(s, 81)
  const worn = vibrate(p, pos, [], 400, 1)
  assert.equal(torqueState(worn.rig.screws[0]), '预紧不足')
  assert.ok(shakeIndex(worn) > shakeIndex(p))
  assert.ok(validPlane(worn))
})
test('RC, camera, serial, power protection and weak main lead produce distinct bench results', () => {
  const p = reference(pos)
  assert.ok(run(p).rc && run(p).vision && run(p).telemetry)
  find(p, 'TT').ends[0].joint = '松脱'
  find(p, 'RS').ends[1].joint = '虚焊'
  assert.ok(!run(p).rc && !run(p).telemetry && run(p).vision)
  p.parts = p.parts.filter((k) => k !== 'ssd')
  assert.ok(!run(p).camera)
  const main = find(p, 'X+')
  main.ends[0].joint = '虚焊'
  assert.ok(run(p).fc && !run(p, false, true).fc && !run(p, true).fc)
  main.b = 'B-'
  assert.ok(run(p).net.trip && !run(p).net.on)
})
test('bend length, restraints, clamp damage and progressive intermittent to open failure', () => {
  const p = reference(pos),
    c = find(p, 'X+')
  c.via = [[0, 0, 0]]
  c.cut = 85
  const free = route(c, pos).free
  assert.ok(Math.abs(pathLength(route(c, pos).path) - 85) < 0.01)
  const loose = fatigue(c, pos, 0, []).rate
  c.ties = [{ i: 0, tension: 58 }]
  assert.ok(route(c, pos).free < free * 0.6 && fatigue(c, pos, 0, []).rate < loose)
  c.ties[0].tension = 94
  assert.ok(fatigue(c, pos, 0, []).rate > loose)
  c.via = [[0, 40, 0]]
  assert.ok(route(c, pos).short)
  c.via = [[0, 0, 0]]
  const i = p.rig.lines.indexOf(c)
  const contacts = [{ wire: i, hole: 'm0s0', danger: true }]
  const q = vibrate(p, pos, contacts, 300, 1)
  assert.ok(find(q, 'X+').wear >= 60 && find(q, 'X+').wear < 100)
  assert.ok(!run(q, true).fc && run(q).fc)
  const r = vibrate(q, pos, contacts, 300, 1)
  assert.equal(electrical([find(r, 'X+')], pos).length, 0)
  assert.ok(!run(r).fc)
  assert.equal(find(p, 'X+').wear, undefined)
})
