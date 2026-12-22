import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 as V, BoxGeometry, Group, Mesh } from 'three'
import {
  makeCable,
  finishEnd,
  electrical,
  route,
  shaft,
  holes,
  initialScrew,
  validRig,
  blankRig,
  pathLength,
  supplyModel,
} from '../src/fabrication.ts'
import { inspect, surfaces, nearest, contact } from '../src/clearance.ts'
import { network, allWires } from '../src/circuit.ts'
const pos = {
  'X+': new V(-20, 15, 0),
  'B+': new V(20, 15, 0),
  'B-': new V(20, 15, 4),
  'BC+': new V(19, 15, 0),
  OP: new V(30, 15, 5),
  JP: new V(-20, 15, 5),
}
function ready() {
  const c = makeCable('X+', 'B+', 1)
  c.cut = 40
  c.ends = [
    { strip: 3, joint: '合格' },
    { strip: 3, joint: '合格' },
  ]
  return c
}
test('arbitrary endpoints and separate source connectors', () => {
  const c = makeCable('OP', 'B+', 1)
  c.cut = 18
  c.ends = ready().ends
  assert.ok(validRig({ ...blankRig, lines: [c] }))
  assert.equal(electrical([c], pos).length, 1)
  assert.ok(network([...allWires, { a: 'X+', b: 'TR' }], true, false, 'X').trip)
  assert.ok(network(allWires, true, false, 'X').on)
  const power = network([...allWires, { a: 'P+', b: 'X+' }, { a: 'P-', b: 'X-' }], true, false, 'P')
  assert.ok(power.bec && power.fc)
  assert.equal(supplyModel([], pos, true, false, 'P').measure('P-', 'P+', 'V⎓').display, '22.84 V')
  assert.ok(!validRig({ ...blankRig, lines: [{ ...c, via: [[0, Infinity, 1]] }] }))
  assert.ok(!validRig({ ...blankRig, lines: [{ ...c, b: 'constructor' }] }))
  assert.ok(!validRig({ ...blankRig, lines: [c, c] }))
})
test('measured cut, routed length and slack all affect a real conductor', () => {
  const c = ready()
  const measure = () => network(electrical([c], pos), false).measure('X+', 'B+', 'Ω')
  assert.ok(measure().value < 0.2)
  c.via = [[0, 32, 0]]
  assert.ok(route(c, pos).short)
  assert.equal(measure().display, 'OL')
  c.cut = 65
  assert.ok(Math.abs(pathLength(route(c, pos).path) - 65) < 0.03)
  assert.ok(measure().value < 0.2)
})
test('solder, cold joint, tug, bridge and clean-up change the graph', () => {
  const c = ready()
  const heat = (v, t, m) => (c.ends[1] = finishEnd(c, 1, pos, v, t, m))
  const n = (tug = false) => network(electrical([c], pos, tug), false)
  heat(22, 50)
  assert.equal(c.ends[1].joint, '虚焊')
  assert.ok(n().measure('X+', 'B+', 'Ω').value > 8)
  assert.equal(n(true).measure('X+', 'B+', 'Ω').display, 'OL')
  heat(60, 50, true)
  assert.equal(c.ends[1].joint, '虚焊')
  heat(70, 90)
  assert.equal(c.ends[1].joint, '连锡')
  assert.ok(electrical([c], pos).some((e) => e.b === 'BC+'))
  heat(94, 60)
  assert.equal(c.ends[1].joint, '过热')
  heat(55, 45)
  assert.equal(c.ends[1].joint, '合格')
  assert.equal(electrical([c], pos).length, 1)
})
test('28 axes, diameter, offset, bottoming out, screw to wire and opposed screw interference', () => {
  assert.equal(holes.length, 28)
  for (const h of holes) assert.deepEqual(shaft(initialScrew(h.id)).faults, [])
  const s = initialScrew('m0s0')
  assert.equal(shaft({ ...s, length: 8 }).gap, -1.5)
  assert.ok(shaft({ ...s, offset: 0.6 }).faults.length)
  assert.ok(shaft({ ...s, diameter: 3 }).faults.length)
  assert.ok(shaft({ ...s, length: 4 }).faults.length)
  const line = ready()
  const rig = { ...blankRig, lines: [line], screws: [s] }
  const custom = { 'X+': new V(-70, 2.8, 47), 'B+': new V(-30, 2.8, 47) }
  assert.ok(inspect(rig, custom).some((i) => i.hole === 'm0s0' && i.wire === 0))
  assert.equal(inspect({ ...rig, screws: [initialScrew('m1s0')] }, custom).length, 0)
  const screws = ['lock0', 'low0'].map((h) => ({ ...initialScrew(h), length: 26 }))
  assert.ok(inspect({ ...blankRig, screws }, pos).some((i) => i.what.includes('相撞')))
})
test('mesh surface contact, swept disks, crossing cables and 3D clearance', () => {
  const g = new Group()
  g.add(new Mesh(new BoxGeometry(4, 4, 4)))
  g.position.set(0, 15, 0)
  const skin = surfaces({ base: g })
  assert.ok(contact(skin[0].tree, pos['X+'], pos['B+'], 0.5))
  const rig = { ...blankRig, lines: [ready()] }
  assert.equal(inspect(rig, pos, skin).length, 1)
  assert.equal(inspect(rig, { ...pos, 'X+': new V(-20, 22, 0), 'B+': new V(20, 22, 0) }, skin).length, 0)
  assert.ok(inspect(rig, { 'X+': new V(40, -31, 53), 'B+': new V(40, -11, 53) }).length)
  const e = makeCable('OP', 'JP')
  assert.ok(
    inspect(
      { ...rig, lines: [ready(), e] },
      { ...pos, OP: new V(0, 14, -10), JP: new V(0, 14, 10) },
    ).some((i) => i.other === 0),
  )
  assert.equal(nearest(new V(), new V(1, 0, 0), new V(2, 2, 0), new V(2, -2, 0)).distance, 1)
})
