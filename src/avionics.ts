import { placed, sequence, service, torqueState, type Plane } from './airframe.ts'
import { type Space } from './fabrication.ts'
import type { FlightLog } from './dynamics.ts'

export const axesRC = ['横滚', '俯仰', '油门', '偏航']
export const rcNames = ['RC_MAP_ROLL', 'RC_MAP_PITCH', 'RC_MAP_THROTTLE', 'RC_MAP_YAW']
export const outputs = [1, 2, 3, 4].map((n) => 'PWM_MAIN_FUNC' + n)
export const arms = ['右前', '左后', '左前', '右后']
export const modes = ['定高', '自稳', '定点'] as const
export type Mode5 = (typeof modes)[number]
export type Values = Record<string, number>
export type Def = {
  key: string
  group: string
  label: string
  initial: number
  min: number
  max: number
  step: number
  unit: string
  restart: boolean
  options?: Record<number, string>
  description: string
}
const defs: Def[] = []
function add(
  group: string,
  key: string,
  label: string,
  initial: number,
  min: number,
  max: number,
  step: number,
  unit: string,
  description: string,
  restart = false,
  options?: Record<number, string>,
) {
  defs.push({ group, key, label, initial, min, max, step, unit, description, restart, options })
}
add(
  '机架',
  'SYS_AUTOSTART',
  '启动机型',
  0,
  0,
  4001,
  1,
  '',
  '机型决定混控几何。本练习装载四旋翼 X 布局。',
  true,
  { 0: '未选择', 4001: 'Generic Quadcopter · X' },
)
add(
  '传感器',
  'SENS_BOARD_ROT',
  '飞控安装方向',
  0,
  0,
  6,
  2,
  '',
  '相对机体的飞控偏航旋转。更改后重启并重新校准。',
  true,
  { 0: '朝前 · 0°', 2: '朝右 · 90°', 4: '朝后 · 180°', 6: '朝左 · 270°' },
)
add(
  '电池',
  'BAT1_N_CELLS',
  '串联电芯数',
  0,
  0,
  12,
  1,
  'S',
  '本机模型使用 6S。串数错误会造成单节电压估算异常。',
)
add(
  '电池',
  'BAT1_CAPACITY',
  '标称容量',
  1800,
  500,
  6000,
  50,
  'mAh',
  '用于估算剩余电量。练习电池按 1800 mAh 模拟。',
)
add('电池', 'BAT_LOW_THR', '低电量提示阈值', 0.2, 0.1, 0.5, 0.01, '', '剩余比例低于该值时给出提示。')
add('安全', 'COM_RC_LOSS_T', '遥控丢失超时', 0.5, 0.1, 3, 0.1, 's', '输入中断超过此时长后进入失联保护。')
add(
  '安全',
  'NAV_RCL_ACT',
  '失联动作',
  3,
  1,
  3,
  1,
  '',
  '悬停和返航需要本机视觉定位，定位失效时模拟降落。',
  false,
  { 1: '保持', 2: '返回起点', 3: '降落' },
)
add(
  '姿态',
  'MC_ROLL_P',
  '横滚比例增益',
  6.5,
  0,
  12,
  0.1,
  '',
  '角度误差转换到目标角速率。过低响应慢，过高会放大延迟和振动。',
)
add(
  '姿态',
  'MC_PITCH_P',
  '俯仰比例增益',
  6.5,
  0,
  12,
  0.1,
  '',
  '对比日志里的俯仰指令和实际角度，留意跟随与超调。',
)
add('姿态', 'MC_YAW_P', '偏航比例增益', 2.8, 0, 5, 0.1, '', '影响航向误差恢复速度。')
add(
  '控制',
  'MPC_THR_HOVER',
  '悬停推力',
  0.5,
  0.1,
  0.8,
  0.01,
  '',
  '自稳模式中杆推力，也用于定高起始补偿。过大会爬升。',
)
add('控制', 'MPC_TILTMAX_AIR', '空中倾角限制', 35, 20, 60, 1, '°', '限制定点和航点追踪时的目标倾角。')
add('控制', 'MPC_Z_VEL_MAX_UP', '上升速度上限', 2, 0.5, 5, 0.1, 'm/s', '约束自动起飞与定高上升速度。')
add(
  '控制',
  'MPC_LAND_SPEED',
  '降落速度',
  0.6,
  0.3,
  2,
  0.1,
  'm/s',
  '设定自动降落的下降速率，留意接地垂速。',
)
add('控制', 'MPC_XY_CRUISE', '巡航速度', 1.8, 0.5, 4, 0.1, 'm/s', '计划航线的水平速度上限。')
rcNames.forEach((k, i) =>
  add(
    '遥控',
    k,
    axesRC[i] + '通道',
    i + 1,
    1,
    4,
    1,
    '',
    '指定飞控从哪个接收机通道读取此轴，检查轴向和重复映射。',
  ),
)
outputs.forEach((k, i) =>
  add(
    '执行器',
    k,
    'MAIN ' + (i + 1) + ' 功能',
    101 + i,
    101,
    104,
    1,
    '',
    '为实际输出针脚分配电机功能，按接线和点动结果核对。',
    false,
    { 101: 'Motor 1', 102: 'Motor 2', 103: 'Motor 3', 104: 'Motor 4' },
  ),
)
export const parameters = defs
export const defaults = (): Values => Object.fromEntries(defs.map((d) => [d.key, d.initial]))
export const validateValue = (d: Def, n: number) =>
  Number.isFinite(n) &&
  n >= d.min &&
  n <= d.max &&
  (!d.options || Object.hasOwn(d.options, n)) &&
  Math.abs((n - d.min) / d.step - Math.round((n - d.min) / d.step)) < 0.00001
export const validValues = (v: Values) =>
  !!v && Object.keys(v).length === defs.length && defs.every((d) => validateValue(d, v[d.key]))
export type Cal = { gyro: boolean; faces: number; level: number | null; mag: number }
export type Endpoint = { low: number; mid: number; high: number; reverse: boolean }
export type Point5 = { x: number; y: number; z: number }
export type Controller = {
  firmware: string
  active: Values
  next: Values
  backup?: Values
  cal: Cal
  bound: boolean
  sbus: boolean
  channels: Endpoint[]
  rcTest: boolean
  tested: number
  mode: Mode5
  plan: Point5[]
  logs: FlightLog[]
}
export const newCal = (): Cal => ({ gyro: false, faces: 0, level: null, mag: 0 })
export function factory(): Controller {
  return {
    firmware: '',
    active: defaults(),
    next: defaults(),
    cal: newCal(),
    bound: false,
    sbus: false,
    channels: [],
    rcTest: false,
    tested: 0,
    mode: '定高',
    plan: [],
    logs: [],
  }
}
export function program(c: Controller, values: Values): Controller {
  const active = { ...c.active }
  for (const d of defs) if (!d.restart) active[d.key] = values[d.key]
  return {
    ...c,
    active,
    next: { ...values },
    tested: outputs.some((k) => values[k] !== c.next[k]) ? 0 : c.tested,
    rcTest: rcNames.some((k) => values[k] !== c.next[k]) ? false : c.rcTest,
  }
}
export const pending = (c: Controller) => defs.filter((d) => c.next[d.key] !== c.active[d.key])
export function reboot(c: Controller): Controller {
  const reset = pending(c).length > 0
  return { ...c, active: { ...c.next }, cal: reset ? newCal() : c.cal, tested: reset ? 0 : c.tested }
}
export function reflash(c: Controller): Controller {
  return {
    ...factory(),
    firmware: '1.16 SIM',
    backup: c.backup,
    bound: c.bound,
    sbus: c.sbus,
    logs: c.logs,
    plan: c.plan,
  }
}
export const four = [0, 1, 2, 3]
export const completeCal = (c: Controller) => c.cal.gyro && c.cal.faces === 63 && c.cal.level !== null
export const center = () => [0, 0, -1, 0]
export const rawChannel = (axis: number) => Math.round(1500 + 500 * axis)
export function mapped(c: Controller, sticks: number[]) {
  return rcNames.map((k) => {
    const i = c.active[k] - 1,
      s = c.channels[i],
      raw = rawChannel(sticks[i])
    if (!s) return sticks[i]
    return (
      Math.max(-1, Math.min(1, (raw - s.mid) / (raw < s.mid ? s.mid - s.low : s.high - s.mid))) *
      (s.reverse ? -1 : 1)
    )
  })
}
export function hardware(p: Plane, pos: Space) {
  const idle = service(p, pos, true),
    load = service(p, pos, true, true, true)
  const motors = four.map((i) => load.pulseMotor(i))
  const blocked = sequence.filter((id) => !placed(p, id))
  const loose = p.rig.screws.filter((s) => torqueState(s) !== '稳定')
  const cells = 6
  return {
    idle,
    load,
    motors,
    blocked,
    loose,
    cells,
    visual: load.vision && load.telemetry && placed(p, 'cool'),
  }
}
export type Hardware = ReturnType<typeof hardware>
export const outcome = (h: Hardware, c: Controller, k: number) => {
  const m = h.motors[k],
    expected = c.active[outputs[k]] - 101
  return { ...m, expected, match: m.arm === expected && m.ccw === expected < 2 }
}
export type Links = { usb: boolean; battery: boolean; tx: boolean; props: number[]; remote: number[] }
export type Check5 = { label: string; why: string; page: string; warn: boolean }
export const spinLabel = (i: number) => (i < 2 ? 'CCW' : 'CW')
export function checklist(c: Controller, h: Hardware, link: Links): Check5[] {
  const problems: Check5[] = []
  const check = (bad: boolean, label: string, why: string, page: string, warn = false) => {
    if (bad) problems.push({ label, why, page, warn })
  }
  const v = c.active
  check(!c.firmware, '飞控未刷写', '断开电池和 USB，从固件页启动安装。', '固件')
  check(v.SYS_AUTOSTART !== 4001, '机架未配置', '选择 Generic Quadcopter，应用并重启。', '机架')
  check(pending(c).length > 0, '参数等待重启', '重启后按需重新校准。', '参数')
  check(
    !!h.blocked.length,
    '装配不完整',
    '缺少 ' + h.blocked.length + ' 个机械位置，回到装配清单检查。',
    '装配工位',
  )
  check(!!h.loose.length, '紧固异常', '复查孔位、旋入、损伤与扭矩。', '装配工位')
  check(!!h.idle.net.trip, '电源保护', h.idle.net.trip, '整机工坊')
  check(
    !h.load.fc || !h.load.esc || !h.idle.ok('C+', 'BC+') || !h.idle.ok('C-', 'BC-'),
    '负载供电异常',
    '检查电调、主电、滤波和飞控电源，比较受力前后通断。',
    '整机工坊',
  )
  check(!link.battery, '没有动力电源', '用顶部电池开关接入模拟主电。', '电源')
  check(link.usb, 'USB 尚未断开', '飞行前拔下模拟 USB，改用模拟遥测。', '飞行检查')
  check(v.BAT1_N_CELLS !== h.cells, '电芯串数不符', '检查 6S 电池和 BAT1_N_CELLS。', '电源')
  check(!completeCal(c), '惯性测量未校准', '完成陀螺仪、加速度计六面和水平校准。', '传感器')
  check(h.idle.vibration >= 50, '振动过大', '复查减震和紧固件。', '装配工位')
  check(
    !link.tx || !c.bound || !c.sbus || !h.load.rc,
    '未收到遥控输入',
    '确认遥控开关、对频、协议及 RC 接线。',
    '遥控器',
  )
  check(
    !c.rcTest || c.channels.length !== 4 || new Set(rcNames.map((k) => v[k])).size !== 4,
    '遥控器未就绪',
    '采集行程、分配四个通道并测试失联。',
    '遥控器',
  )
  check(mapped(c, link.remote)[2] > -0.92, '油门未到底', '收低油门，检查通道分配及反向。', '遥控器')
  check(
    c.tested !== 15 ||
      new Set(outputs.map((k) => v[k])).size !== 4 ||
      four.some((i) => !outcome(h, c, i).match),
    '输出未核验',
    '拆下全部模拟桨，检查四路点动的机位和旋向。',
    '执行器',
  )
  check(
    link.props.some((n) => !n),
    '模拟桨未固定',
    '完成无桨点动，再到试飞区逐个安装。',
    '飞行检查',
  )
  check(
    c.mode === '定点' && !h.visual,
    '无本地位置估计',
    '定点模式需要本机载板、双目与串口链路。',
    '整机工坊',
  )
  check(
    !h.visual && c.mode !== '定点',
    '视觉定位不可用',
    '本次仅允许手动模式，返航将降级为降落。',
    '整机工坊',
    true,
  )
  check(
    h.idle.vibration >= 17 && h.idle.vibration < 50,
    '振动偏高',
    '悬停时关注振动与输出差异。',
    '装配工位',
    true,
  )
  check(v.BAT1_CAPACITY !== 1800, '容量估算偏差', '电量百分比可能存在偏差。', '电源', true)
  return problems
}
const integer = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max
export const validPlan = (points: Point5[]) =>
  Array.isArray(points) &&
  points.length <= 10 &&
  points.every(
    (t) =>
      !!t &&
      [t.x, t.y, t.z].every(Number.isFinite) &&
      Math.abs(t.x) <= 8 &&
      Math.abs(t.y) <= 8 &&
      t.z >= 0.6 &&
      t.z <= 4,
  )
export function validController(c: Controller) {
  return (
    !!c &&
    ['', '1.16 SIM'].includes(c.firmware) &&
    validValues(c.active) &&
    validValues(c.next) &&
    (c.backup === undefined || validValues(c.backup)) &&
    !!c.cal &&
    integer(c.cal.faces, 0, 63) &&
    integer(c.cal.mag, 0, 7) &&
    (c.cal.level === null || (Number.isFinite(c.cal.level) && Math.abs(c.cal.level) <= 12)) &&
    [c.bound, c.sbus, c.rcTest, c.cal.gyro].every((b) => typeof b === 'boolean') &&
    integer(c.tested, 0, 15) &&
    modes.includes(c.mode) &&
    Array.isArray(c.channels) &&
    [0, 4].includes(c.channels.length) &&
    c.channels.every(
      (e) =>
        !!e &&
        integer(e.low, 1000, 1150) &&
        integer(e.mid, 1400, 1600) &&
        integer(e.high, 1850, 2000) &&
        typeof e.reverse === 'boolean',
    ) &&
    validPlan(c.plan)
  )
}
