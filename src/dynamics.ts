import {
  four,
  mapped,
  outputs,
  validValues,
  modes,
  type Controller,
  type Hardware,
  type Mode5,
  validPlan,
  type Point5,
  type Values,
} from './avionics.ts'
import { fatigue, vibrate, service, validPlane, type Plane } from './airframe.ts'
import { pins } from './circuit.ts'
import type { Space } from './fabrication.ts'
import type { Issue } from './clearance.ts'

export type Action = '待命' | '起飞' | '手动' | '悬停' | '航线' | '返航' | '降落' | '结束'
export type Sample = {
  t: number
  x: number
  y: number
  z: number
  vz: number
  speed: number
  roll: number
  pitch: number
  yaw: number
  spR: number
  spP: number
  spZ: number
  spYaw: number
  wind: number
  volts: number
  amps: number
  charge: number
  vibe: number
  rc: number
  vision: number
  lift: number
  m1: number
  m2: number
  m3: number
  m4: number
  stickR: number
  stickP: number
  stickT: number
  stickY: number
}
export const baseline = (): Sample => ({
  t: 0,
  x: 0,
  y: 0,
  z: 0,
  vz: 0,
  speed: 0,
  roll: 0,
  pitch: 0,
  yaw: 0,
  spR: 0,
  spP: 0,
  spZ: 0,
  spYaw: 0,
  wind: 0,
  volts: 22.84,
  amps: 0,
  charge: 100,
  vibe: 0,
  rc: 1,
  vision: 1,
  lift: 0,
  m1: 0,
  m2: 0,
  m3: 0,
  m4: 0,
  stickR: 0,
  stickP: 0,
  stickT: -1,
  stickY: 0,
})
export type Event5 = { t: number; msg: string; level: number }
export type FlightLog = {
  started: string
  mode: Mode5
  result: string
  samples: Sample[]
  events: Event5[]
  params: Values
  aircraft: Omit<Plane, 'controller'>
  plan: Point5[]
  rig: {
    yaw: number
    vibe: number
    level: number
    props: number[]
    torque: number[]
    wear: number
    cycles: number
    wind: number
    mag: boolean
  }
}
export const fields = Object.keys(baseline()) as (keyof Sample)[]
export function validLog(l: FlightLog) {
  const number = (n: number) => Number.isFinite(n) && Math.abs(n) < 100000
  const series = (s: number[]) => Array.isArray(s) && s.length === 4 && s.every(number)
  return (
    !!l &&
    typeof l.started === 'string' &&
    l.started.length < 50 &&
    Number.isFinite(Date.parse(l.started)) &&
    modes.includes(l.mode) &&
    typeof l.result === 'string' &&
    l.result.length < 120 &&
    validValues(l.params) &&
    validPlane(l.aircraft) &&
    !('controller' in l.aircraft) &&
    validPlan(l.plan) &&
    !!l.rig &&
    [l.rig.yaw, l.rig.vibe, l.rig.level, l.rig.wear, l.rig.wind].every(number) &&
    Number.isSafeInteger(l.rig.cycles) &&
    typeof l.rig.mag === 'boolean' &&
    series(l.rig.props) &&
    series(l.rig.torque) &&
    Array.isArray(l.events) &&
    l.events.length <= 250 &&
    l.events.every(
      (e) =>
        e &&
        number(e.t) &&
        typeof e.msg === 'string' &&
        e.msg.length < 180 &&
        [0, 1, 2].includes(e.level),
    ) &&
    Array.isArray(l.samples) &&
    l.samples.length > 0 &&
    l.samples.length <= 760 &&
    l.samples.every(
      (s, i) =>
        s &&
        fields.every((k) => number(s[k])) &&
        s.t >= 0 &&
        s.t <= 151 &&
        (!i || s.t > l.samples[i - 1].t),
    )
  )
}
export const clamp = (x: number, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, x))
const rad = Math.PI / 180
const wrap = (a: number) => (((a % 360) + 540) % 360) - 180
const fixed = (x: number) => Math.round(x * 1000) / 1000
const armRoll = [-1, 1, 1, -1],
  armPitch = [-1, 1, -1, 1],
  armYaw = [1, 1, -1, -1]
export const timestep = 0.02
export type FlightInput = { axes: number[]; tx: boolean; wind: number }
export class Flight {
  p: Plane
  pos: Space
  contacts: Issue[]
  c: Controller
  h: Hardware
  log: FlightLog
  action: Action = '待命'
  s = baseline()
  step = 0
  vx = 0
  vy = 0
  wx = 0
  wy = 0
  wz = 0
  goalX = 0
  goalY = 0
  goalH = 1.5
  heading = 0
  integral = 0
  used = 0
  noRC = 0
  badLink = false
  airborne = false
  waypoint = 0
  filtered = [0, 0, 0, 0]
  efficiency: number[]
  rates: number[]
  lost = new Set<number>()
  seen = new Set<string>()
  commanded = 0
  constructor(
    p: Plane,
    pos: Space,
    h: Hardware,
    c: Controller,
    props: number[],
    contacts: Issue[] = [],
    wind = 0,
  ) {
    this.p = p
    this.pos = pos
    this.h = h
    this.c = c
    this.contacts = contacts
    this.s.vision = +h.visual
    this.s.wind = wind
    this.rates = p.rig.lines.map(
      (line, i) => fatigue(line, pos, i, contacts).rate * (1 + Math.min(2, h.idle.vibration / 80)),
    )
    const torque = four.map((i) =>
      Math.min(
        100,
        ...p.rig.screws.filter((s) => s.hole.startsWith('m' + i + 's')).map((s) => s.torque ?? 0),
      ),
    )
    this.efficiency = torque.map(
      (t, i) => (props[i] === (i < 2 ? 1 : -1) ? 1 : -0.23) * (1 - (100 - t) * 0.004),
    )
    this.log = {
      started: new Date().toISOString(),
      mode: c.mode,
      result: '',
      samples: [],
      events: [],
      params: { ...c.active },
      // Keep the takeoff build, excluding other flights, readings and personal notes.
      aircraft: structuredClone({
        parts: p.parts,
        yaw: p.yaw,
        rig: { screws: p.rig.screws, lines: p.rig.lines, notes: [] },
        cycles: p.cycles,
        checks: [],
        journal: [],
      }),
      plan: structuredClone(c.plan),
      rig: {
        yaw: p.yaw,
        level: c.cal.level || 0,
        vibe: h.idle.vibration,
        props: props.slice(),
        torque,
        wear: Math.max(0, ...p.rig.lines.map((l) => l.wear || 0)),
        cycles: p.cycles,
        wind,
        mag: c.cal.mag === 7,
      },
    }
    this.event('已解锁 · ' + c.mode)
    this.sample()
  }
  event(msg: string, level = 0) {
    if (this.log.events.length < 249 || this.done) this.log.events.push({ t: this.s.t, msg, level })
  }
  once(code: string, msg: string, level = 1) {
    if (!this.seen.has(code)) {
      this.seen.add(code)
      this.event(msg, level)
    }
  }
  get done() {
    return this.action === '结束'
  }
  sample() {
    this.log.samples.push(Object.fromEntries(fields.map((k) => [k, fixed(this.s[k])])) as Sample)
  }
  command(action: Action, height = 1.5) {
    if (this.done || action === '结束' || action === '待命') return
    if (action === '手动' && !this.s.rc) return
    if ((action === '航线' || action === '返航') && !this.s.vision) {
      this.event('缺少位置估计，无法执行' + action, 1)
      return
    }
    if (action === '航线' && !this.c.plan.length) {
      this.event('没有航点', 1)
      return
    }
    this.action = action
    this.commanded = this.s.t
    this.goalX = this.s.x
    this.goalY = this.s.y
    this.goalH = Math.max(0.3, this.s.z)
    if (action === '起飞') this.goalH = height
    if (action === '航线') this.waypoint = 0
    if (action === '返航') {
      this.goalX = 0
      this.goalY = 0
      this.goalH = Math.max(this.s.z, 1.3)
    }
    this.event('模式 · ' + action)
  }
  finish(result: string, severity = 0) {
    if (this.done) return
    this.action = '结束'
    this.log.result = result
    this.event(result, severity)
    if (this.log.samples.at(-1)?.t !== fixed(this.s.t)) this.sample()
  }
  get cycles() {
    return Math.floor(this.s.t * 2)
  }
  airframe() {
    return this.cycles ? vibrate(this.p, this.pos, this.contacts, this.cycles, 1) : this.p
  }
  checkWear() {
    let changed = false
    this.p.rig.lines.forEach((l, i) => {
      if (this.lost.has(i) || !l.cut || (l.wear || 0) + (this.rates[i] * this.cycles) / 100 < 60) return
      this.lost.add(i)
      changed = true
      this.event(
        '受振信号异常 · W' +
          String(i + 1).padStart(2, '0') +
          ' ' +
          pins[l.a].label +
          ' ↔ ' +
          pins[l.b].label,
        1,
      )
    })
    if (!changed) return
    const d = service(this.airframe(), this.pos, true, true, true)
    if (!d.fc || !d.esc) {
      this.s.volts = 0
      this.finish('供电中断 · 仿真终止', 2)
      return
    }
    if (!d.rc) this.badLink = true
    if (!d.telemetry || !d.vision) {
      this.s.vision = 0
      this.once('vis', '视觉里程计中断', 2)
      if (this.c.mode === '定点' || this.action === '航线' || this.action === '返航') this.command('降落')
    }
    four.forEach((k) => {
      if (d.pulseMotor(k).arm < 0) this.efficiency[this.h.motors[k].arm] = 0
    })
  }
  tick(input: FlightInput) {
    if (this.done) return
    const s = this.s,
      v = this.c.active,
      dt = timestep
    s.t = ++this.step * dt
    if (this.step % 50 === 0) this.checkWear()
    if (this.done) return
    s.wind = input.wind
    s.rc = +(input.tx && !this.badLink)
    const axes = s.rc ? mapped(this.c, input.axes) : [0, 0, 0, 0]
    ;[s.stickR, s.stickP, s.stickT, s.stickY] = axes
    if (!s.rc) {
      if (!this.noRC) this.event('遥控输入中断', 1)
      this.noRC += dt
      if (this.noRC >= v.COM_RC_LOSS_T && this.noRC - dt < v.COM_RC_LOSS_T) {
        this.event('RC LOSS · 触发失联保护', 2)
        if (!this.airborne && s.z === 0) {
          this.finish('地面失联 · 已上锁', 1)
          return
        }
        this.command(!s.vision || v.NAV_RCL_ACT === 3 ? '降落' : v.NAV_RCL_ACT === 2 ? '返航' : '悬停')
      }
    } else if (this.noRC) {
      this.event('遥控链路恢复')
      this.noRC = 0
    }
    if (this.action === '待命' && s.stickT > -0.8 && s.rc) this.command('手动')
    if (this.action === '待命') {
      if (s.t >= 15) this.finish('地面超时上锁')
      if (!this.done && this.step % 10 === 0) this.sample()
      return
    }
    if (this.action === '航线') {
      const dest = this.c.plan[this.waypoint]
      this.goalX = dest.x
      this.goalY = dest.y
      this.goalH = dest.z
      if (Math.hypot(s.x - dest.x, s.y - dest.y, s.z - dest.z) < 0.35) {
        this.event('到达航点 ' + (this.waypoint + 1))
        if (++this.waypoint >= this.c.plan.length) this.command('返航')
      }
    }
    if (this.action === '返航' && Math.hypot(s.x, s.y) < 0.3 && s.speed < 0.5) this.command('降落')
    if (this.action === '起飞' && Math.abs(s.z - this.goalH) < 0.12 && Math.abs(s.vz) < 0.25)
      this.command('悬停')
    const manual = this.action === '手动',
      landing = this.action === '降落'
    const co = Math.cos(s.yaw * rad),
      si = Math.sin(s.yaw * rad)
    if (manual) {
      if (this.c.mode !== '自稳')
        this.goalH = clamp(this.goalH + s.stickT * v.MPC_Z_VEL_MAX_UP * dt, 0.03, 5)
      this.heading = wrap(this.heading + s.stickY * 95 * dt)
      if (this.c.mode === '定点') {
        this.goalX += (s.stickR * co + s.stickP * si) * dt * 2
        this.goalY += (s.stickP * co - s.stickR * si) * dt * 2
      }
    }
    s.spYaw = this.heading
    if (s.vision && (!manual || this.c.mode === '定点')) {
      const max = v.MPC_XY_CRUISE,
        tilt = v.MPC_TILTMAX_AIR
      const dx = clamp((this.goalX - s.x) * 1.15, -max, max) - this.vx
      const dy = clamp((this.goalY - s.y) * 1.15, -max, max) - this.vy
      s.spR = clamp(9 * (dx * co - dy * si), -tilt, tilt)
      s.spP = clamp(9 * (dx * si + dy * co), -tilt, tilt)
    } else {
      s.spR = manual ? s.stickR * 26 : 0
      s.spP = manual ? s.stickP * 26 : 0
    }
    if (landing) this.goalH = Math.max(0, this.goalH - v.MPC_LAND_SPEED * dt)
    s.spZ = this.goalH
    const desiredVz = landing ? -v.MPC_LAND_SPEED : clamp((s.spZ - s.z) * 1.6, -1.4, v.MPC_Z_VEL_MAX_UP)
    this.integral = clamp(this.integral + (desiredVz - s.vz) * dt * 0.045, -0.2, 0.2)
    const hover = v.MPC_THR_HOVER
    s.lift =
      manual && this.c.mode === '自稳'
        ? hover + s.stickT * (s.stickT < 0 ? hover : 1 - hover)
        : clamp(hover + this.integral + 0.155 * (desiredVz - s.vz), 0.06, 0.92)
    const angle = (this.p.yaw - v.SENS_BOARD_ROT * 45) * rad
    const cr = Math.cos(angle),
      sr = Math.sin(angle)
    const asym = Math.max(...this.efficiency) - Math.min(...this.efficiency)
    s.vibe =
      (this.log.rig.vibe + asym * 85 + Math.max(0, v.MC_ROLL_P - 8) * 2.3) *
      s.lift *
      2 *
      (1 + 0.12 * Math.sin(s.t * 17))
    const noise = s.vibe * 0.035 * Math.sin(32 * s.t)
    const measuredR = cr * s.roll - sr * s.pitch + noise - (this.c.cal.level || 0)
    const measuredP = sr * s.roll + cr * s.pitch + noise * 0.6
    const roll = clamp(
      ((s.spR - measuredR) * v.MC_ROLL_P -
        (cr * this.wx - sr * this.wy) * clamp(1.05 - (v.MC_ROLL_P - 6.5) * 0.19, 0.13, 1)) *
        0.002,
      -0.35,
      0.35,
    )
    const pitch = clamp(
      ((s.spP - measuredP) * v.MC_PITCH_P -
        (sr * this.wx + cr * this.wy) * clamp(1.05 - (v.MC_PITCH_P - 6.5) * 0.19, 0.13, 1)) *
        0.002,
      -0.35,
      0.35,
    )
    const yaw = clamp((wrap(this.heading - s.yaw) * v.MC_YAW_P - this.wz) * 0.002, -0.22, 0.22)
    const thrust = [0, 0, 0, 0]
    for (const k of four) {
      const mix = v[outputs[k]] - 101,
        arm = this.h.motors[k].arm
      if (arm < 0) continue
      const output = clamp(s.lift + armRoll[mix] * roll + armPitch[mix] * pitch + armYaw[mix] * yaw, 0, 1)
      this.filtered[arm] += (output - this.filtered[arm]) * 0.31
      thrust[arm] = this.filtered[arm] * this.efficiency[arm]
    }
    ;[s.m1, s.m2, s.m3, s.m4] = this.filtered
    const mean = this.filtered.reduce((a, b) => a + b, 0) / 4
    s.amps = 0.8 + mean * mean * 30
    this.used += (s.amps * dt) / 3.6
    s.charge = clamp(1 - this.used / v.BAT1_CAPACITY, 0, 1) * 100
    const loaded = this.h.load.net.measure('B-', 'B+', 'V⎓').value || 0
    s.volts = 22.84 - (4.8 * this.used) / 1800 - ((22.84 - loaded) * s.amps) / 3.8
    if (s.charge <= v.BAT_LOW_THR * 100) this.once('battery', '剩余电量低')
    if (s.volts < 19.4 && !landing) {
      this.once('sag', '负载电压过低，自动降落', 2)
      this.command('降落')
    }
    if (Math.max(...this.filtered) > 0.99) this.once('sat', '执行器输出饱和')
    if (s.vibe > 26) this.once('vib', '振动持续偏高')
    const sum = (sign: number[]) => thrust.reduce((v, n, i) => v + n * sign[i], 0)
    this.wx += (sum(armRoll) * 1350 - this.wx * 1.2) * dt
    this.wy += (sum(armPitch) * 1350 - this.wy * 1.2) * dt
    this.wz += (sum(armYaw) * 480 - this.wz * 1.5 + (this.c.cal.mag === 7 ? 0 : 1.5)) * dt
    s.roll += this.wx * dt
    s.pitch += this.wy * dt
    s.yaw = wrap(s.yaw + this.wz * dt)
    const lift = thrust.reduce((a, b) => a + b, 0) * 4.905 * clamp(s.volts / 22, 0.7, 1.04)
    const ax = lift * Math.sin(s.roll * rad),
      ay = lift * Math.sin(s.pitch * rad)
    this.vx += (ax * co + ay * si - this.vx * 0.63 + input.wind * 0.38) * dt
    this.vy += (ay * co - ax * si - this.vy * 0.63) * dt
    s.vz += (lift * Math.cos(s.roll * rad) * Math.cos(s.pitch * rad) - 9.81 - s.vz * 0.35) * dt
    s.z += s.vz * dt
    if (s.z > 0.1) this.airborne = true
    if (s.z <= 0) {
      s.z = 0
      if (this.airborne) {
        if (Math.abs(s.vz) > 1.35 || Math.hypot(s.roll, s.pitch) > 14) this.finish('硬着陆 · 检查机架', 2)
        else this.finish('已着陆并上锁')
        return
      }
      s.vz = 0
    } else {
      s.x += this.vx * dt
      s.y += this.vy * dt
    }
    s.speed = Math.hypot(this.vx, this.vy)
    if (Math.hypot(s.roll - s.spR, s.pitch - s.spP) > 13) this.once('att', '姿态跟踪偏差超过 13°')
    if (Math.max(Math.abs(s.roll), Math.abs(s.pitch)) > 58) this.finish('姿态失稳 · 仿真终止', 2)
    else if (s.z > 6 || Math.max(Math.abs(s.x), Math.abs(s.y)) > 10)
      this.finish('越出训练空域 · 仿真终止', 2)
    else if (!this.airborne && s.t - this.commanded > 6) this.finish('未离地 · 已上锁', 1)
    else if (s.t >= 150) this.finish('达到单次演练时限', 1)
    else if (s.t > 135 && !landing) this.command('降落')
    else if (this.step % 10 === 0) this.sample()
  }
}
