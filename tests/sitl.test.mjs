import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { pins } from '../src/circuit.ts'
import { reference, freshPlane } from '../src/airframe.ts'
import { factory, hardware } from '../src/avionics.ts'
import { buildSpec } from '../src/bridge.ts'

const space = Object.fromEntries(Object.keys(pins).map((k, i) => [k, new Vector3(i, 0, 0)]))
const spec = (plane, controller = factory(), props = [1, 1, -1, -1]) =>
  buildSpec(plane, controller, hardware(plane, space), props, false)

test('SITL blocks missing parts and weak power, without replacing the original build', () => {
  assert.ok(spec(freshPlane()).blocks.length)
  const p = reference(space)
  const before = JSON.stringify(p)
  const ready = spec(p)
  assert.equal(ready.blocks.length, 0)
  assert.deepEqual(ready.spec.gain, [1, 1, 1, 1])
  assert.deepEqual(ready.spec.mapping, [0, 1, 2, 3])
  assert.equal(JSON.stringify(p), before)
  p.rig.lines.find((w) => w.a === 'X+').ends[0].joint = '虚焊'
  assert.ok(spec(p).blocks.some((s) => s.includes('掉电')))
})
test('SITL projects incorrect phases, motor signal swaps, receiver and visual leads', () => {
  const p = reference(space)
  const wire = (a) => p.rig.lines.find((w) => w.a === a)
  const swap = (x, y) => {
    const a = wire(x),
      b = wire(y)
    ;[a.b, b.b] = [b.b, a.b]
    a.cut = b.cut = 140
  }
  swap('M1B', 'M1C')
  swap('E2', 'E3')
  const s = spec(p).spec
  assert.deepEqual(s.mapping, [1, 0, 2, 3])
  assert.equal(s.direction[0], -1)
  assert.ok(s.gain[0] < 0)
  p.rig.lines = p.rig.lines.filter((w) => !['DC', 'RS', 'M3A'].includes(w.a))
  const d = spec(p).spec
  assert.equal(d.mapping[2], -1)
  assert.equal(d.gain[2], 0)
  assert.equal(d.receiver, false)
  assert.equal(d.vision, false)
})
test('SITL retains orientation and calibration errors and only sends applied parameters', () => {
  const c = factory(),
    p = reference(space)
  c.firmware = '1.16 SIM'
  c.active.SYS_AUTOSTART = c.next.SYS_AUTOSTART = 4001
  c.active.MC_ROLL_P = c.next.MC_ROLL_P = 3.5
  c.cal.level = 6
  p.yaw = 90
  const projected = spec(p, c, [-1, 1, -1, -1])
  assert.equal(projected.spec.yaw, 90)
  assert.equal(projected.spec.level, 6)
  assert.equal(projected.spec.params.MC_ROLL_P, 3.5)
  assert.ok(!('SYS_AUTOSTART' in projected.spec.params))
  assert.ok(projected.spec.gain[0] < 0)
  c.next.SENS_BOARD_ROT = 2
  assert.ok(spec(p, c).blocks.length)
})
