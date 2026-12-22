import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { pins } from '../src/circuit.ts'
import { reference, freshPlane } from '../src/airframe.ts'
import {
  factory,
  program,
  hardware,
  reboot,
  reflash,
  pending,
  validController,
  checklist,
  center,
  outcome,
  four,
  mapped,
} from '../src/avionics.ts'
import { Flight, validLog } from '../src/dynamics.ts'
const pos = Object.fromEntries(Object.keys(pins).map((k, i) => [k, new Vector3(i, 0, 0)]))
const props = [1, 1, -1, -1],
  link = { usb: false, battery: true, tx: true, props, remote: center() }
function ready() {
  const c = factory()
  c.firmware = '1.16 SIM'
  Object.assign(c.active, { BAT1_N_CELLS: 6, SYS_AUTOSTART: 4001 })
  c.next = { ...c.active }
  c.bound = c.sbus = c.rcTest = c.cal.gyro = true
  c.cal.level = 0
  c.cal.faces = 63
  c.cal.mag = 7
  c.tested = 15
  c.channels = four.map(() => ({ low: 1000, mid: 1500, high: 2000, reverse: false }))
  return c
}
const start = (c = ready(), p = reference(pos), pr = props) => new Flight(p, pos, hardware(p, pos), c, pr)
const run = (f, t, axes = [0, 0, 0, 0], tx = true, wind = 0) => {
  for (let j = 0; j < t * 50 && !f.done; j++) f.tick({ axes, tx, wind })
}
test('flash, staged parameters, orientation recalibration and arming report', () => {
  const c = ready(),
    p = reference(pos),
    h = hardware(p, pos)
  assert.ok(validController(c))
  assert.deepEqual(checklist(c, h, link), [])
  assert.ok(checklist(c, hardware(freshPlane(), pos), link).length >= 3)
  const edited = program(c, { ...c.next, MC_ROLL_P: 4, SENS_BOARD_ROT: 2 })
  assert.equal(edited.active.MC_ROLL_P, 4)
  assert.equal(edited.active.SENS_BOARD_ROT, 0)
  assert.equal(pending(edited).length, 1)
  const boot = reboot(edited)
  assert.equal(boot.active.SENS_BOARD_ROT, 2)
  assert.equal(boot.cal.faces, 0)
  assert.equal(reflash(c).active.SYS_AUTOSTART, 0)
  assert.equal(validController({ ...c, active: { ...c.active, MC_ROLL_P: 88 } }), false)
  assert.ok(checklist(c, h, { ...link, usb: true }).length)
})
test('swapped PWM is diagnosed, output reassignment can compensate, cold joints survive idle only', () => {
  const p = reference(pos),
    c = ready(),
    a = p.rig.lines.find((l) => l.a === 'E2'),
    b = p.rig.lines.find((l) => l.a === 'E3')
  ;[a.b, b.b] = [b.b, a.b]
  a.cut = b.cut = 150
  const h = hardware(p, pos)
  assert.equal(outcome(h, c, 0).match, false)
  const fixed = program(c, { ...c.next, PWM_MAIN_FUNC1: 102, PWM_MAIN_FUNC2: 101 })
  assert.equal(fixed.tested, 0)
  assert.equal(outcome(h, fixed, 0).match, true)
  p.rig.lines.find((l) => l.a === 'X+').ends[0].joint = '虚焊'
  const weak = hardware(p, pos)
  assert.ok(
    weak.idle.fc && !weak.load.fc && checklist(c, weak, link).some((q) => q.label === '负载供电异常'),
  )
})
test('flight, guided route, disarm, replay schema and wear', () => {
  const f = start()
  f.command('起飞')
  run(f, 4)
  assert.ok(Math.abs(f.s.z - 1.5) < 0.25)
  f.c.plan = [{ x: 2, y: 2, z: 1.5 }]
  f.command('航线')
  run(f, 25)
  assert.ok(f.done && f.log.result.includes('着陆'))
  assert.ok(f.log.events.some((e) => e.msg.includes('到达航点')))
  assert.ok(validLog(JSON.parse(JSON.stringify(f.log))))
  assert.ok(!validLog({ ...f.log, samples: [{ t: 123 }] }))
  assert.ok(f.airframe().cycles > 0)
})
test('wrong prop, attitude, trim, gain and radio mapping alter actual response', () => {
  const wrong = start(ready(), reference(pos), [-1, 1, -1, -1])
  wrong.command('起飞')
  run(wrong, 2)
  assert.match(wrong.log.result, /失稳/)
  const c = ready(),
    p = reference(pos)
  p.yaw = 180
  const bad = start(c, p)
  bad.command('起飞')
  run(bad, 4)
  assert.ok(bad.done)
  c.active.SENS_BOARD_ROT = 4
  const stable = start(c, p)
  stable.command('起飞')
  run(stable, 4)
  assert.ok(!stable.done)
  c.cal.level = 7
  const tilt = start(c, p)
  tilt.command('起飞')
  run(tilt, 3)
  assert.ok(Math.abs(tilt.s.roll) > 3 || Math.abs(tilt.s.x) > 0.15)
  const weak = ready()
  weak.active.MC_ROLL_P = 1
  const slow = start(weak),
    fast = start()
  for (const f of [slow, fast]) {
    f.command('起飞')
    run(f, 3)
    f.command('手动')
    run(f, 0.35, [0.5, 0, 0, 0])
  }
  assert.ok(slow.s.roll < fast.s.roll)
  weak.channels[0].reverse = true
  assert.equal(mapped(weak, [1, 0, 0, 0])[0], -1)
})
test('automatic ground disarm logs one terminal sample and survives reload', () => {
  const f = start()
  run(f, 16, [0, 0, -1, 0])
  assert.equal(f.log.result, '地面超时上锁')
  assert.ok(validLog(JSON.parse(JSON.stringify(f.log))))
  assert.equal(f.log.samples.filter((s) => s.t === 15).length, 1)
})
test('a pinched SBUS cable wears through the stress threshold in flight and fails safe', () => {
  const p = reference(pos)
  const wire = p.rig.lines.findIndex((l) => l.a === 'RS')
  p.rig.lines[wire].wear = 59.9
  const c = ready()
  c.plan = [{ x: 2, y: -2, z: 1.2 }]
  const h = hardware(p, pos)
  assert.ok(h.load.rc)
  const f = new Flight(p, pos, h, c, props, [{ wire, what: '夹线', hole: 'm0s0', at: new Vector3() }])
  f.command('起飞')
  run(f, 1.8)
  assert.ok(f.badLink)
  assert.equal(f.action, '降落')
  f.command('手动')
  assert.equal(f.action, '降落')
  run(f, 6)
  assert.ok(f.done && f.log.events.some((e) => e.msg.includes('受振信号异常')))
  assert.ok(f.log.events.some((e) => e.msg.includes('RC LOSS')))
  assert.ok(f.airframe().rig.lines[wire].wear >= 60)
  p.rig.lines.splice(wire, 1)
  c.plan.length = 0
  assert.equal(f.log.aircraft.rig.lines[wire].wear, 59.9)
  assert.equal(f.log.plan.length, 1)
  assert.ok(validLog(JSON.parse(JSON.stringify(f.log))))
  assert.ok(!validLog({ ...f.log, aircraft: { ...p, controller: c } }))
})
test('RC loss on the ground cannot launch even if hold is selected', () => {
  const c = ready()
  c.active.NAV_RCL_ACT = 1
  const f = start(c)
  run(f, 1, [0, 0, -1, 0], false)
  assert.ok(f.done && !f.airborne)
  assert.equal(f.log.result, '地面失联 · 已上锁')
  assert.ok(validLog(f.log))
})
test('loss timeout, backup landing and observable voltage and motor samples', () => {
  const f = start()
  f.command('起飞')
  run(f, 4)
  run(f, 0.25, undefined, false)
  assert.notEqual(f.action, '降落')
  run(f, 7, undefined, false)
  assert.ok(f.done && f.log.events.some((e) => e.msg.includes('RC LOSS')))
  assert.ok(f.log.samples.some((s) => s.volts < 22.84 && s.m1 > 0))
})
