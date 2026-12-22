import { course } from './course.ts'

export type Point = [number, number, number]
export type Terminal = { id: string; label: string; part: string; xyz: Point; color: string }
export type Lead = { a: string; b: string; ohm?: number }
export type Area = {
  id: string
  title: string
  index: number
  ends: [string, string]
  left: string[]
  right: string[]
  expected: Lead[]
}
export const pins: Record<string, Terminal> = {}
const red = '#e04131',
  black = '#303a48',
  yellow = '#df9511',
  blue = '#1485bf',
  green = '#169076',
  purple = '#9060bd'
function pin(id: string, label: string, part: string, xyz: Point, color = blue) {
  pins[id] = { id, label, part, xyz, color }
  return id
}
const groupDefs: Omit<Area, 'index' | 'ends' | 'expected'>[] = []
function area(id: string, title: string, left: string[], right: string[]) {
  groupDefs.push({ id, title, left, right })
}
for (let i = 0; i < 4; i++) {
  const m = 'M' + (i + 1),
    x = [-1, 1, 1, -1][i],
    z = [1, -1, 1, -1][i]
  area(
    'phase' + i,
    m + ' · 三相线',
    ['A', 'B', 'C'].map((l, j) =>
      pin(m + l, '相线 ' + l, 'motor' + i, [-x * 9.6, 5, (j - 1) * 3.1], [blue, yellow, green][j]),
    ),
    ['A', 'B', 'C'].map((l, j) =>
      pin('E' + m + l, m + ' · ' + l, 'esc', [18 * x, 1.5, z * (7 + 4 * j)], [blue, yellow, green][j]),
    ),
  )
}
area(
  'main',
  '主电源与电容',
  [
    pin('X-', 'XT60 −', 'jack', [53, 29, -53], black),
    pin('X+', 'XT60 +', 'jack', [59, 29, -53], red),
    pin('C-', '电容 −', 'cap', [-11, 0, 5], black),
    pin('C+', '电容 +', 'cap', [11, 0, 5], red),
  ],
  [
    pin('B-', 'BAT−', 'esc', [-7.55, 1.6, -17], black),
    pin('B+', 'BAT+', 'esc', [7.55, 1.6, -17], red),
    pin('BC-', 'BAT− · 电容', 'esc', [-4.5, 1.6, -17], black),
    pin('BC+', 'BAT+ · 电容', 'esc', [4.5, 1.6, -17], red),
  ],
)
const colors = [black, red, yellow, green, blue, purple, '#bd6271']
area(
  'stack',
  '电调与飞控',
  ['GND', 'VBAT', 'M1', 'M2', 'M3', 'M4', 'Curr'].map((l, i) =>
    pin('E' + i, l, 'esc', [(3.5 - [0, 1, 5, 4, 3, 2, 7][i]) * 1.1, 3.5, 19.35], colors[i]),
  ),
  ['GND', 'VBAT', 'PWM1', 'PWM2', 'PWM3', 'PWM4', 'Curr'].map((l, i) =>
    pin('F' + i, l, 'fc', [(3.5 - [0, 1, 5, 4, 3, 2, 7][i]) * 1.1, 3.5, 13.35], colors[i]),
  ),
)
area(
  'rc',
  '接收机与 RC',
  [
    pin('RG', 'GND −', 'rx', [-1.1, 3.4, 9.4], black),
    pin('RV', 'VCC +', 'rx', [0, 3.4, 9.4], red),
    pin('RS', 'S.BUS', 'rx', [1.1, 3.4, 9.4], yellow),
  ],
  [
    pin('FG', 'GND', 'fc', [-16.4, 3.4, 7.35], black),
    pin('FV', '5V', 'fc', [-16.4, 3.4, 8.45], red),
    pin('FR', 'RX5', 'fc', [-16.4, 3.4, 10.65], yellow),
  ],
)
area(
  'input',
  '稳压模块输入',
  [pin('BG', '支路 −', 'esc', [-6, 1.6, -15.2], black), pin('BP', '支路 +', 'esc', [6, 1.6, -15.2], red)],
  [pin('IG', 'IN−', 'bec', [-3, 2, -11], black), pin('IP', 'IN+', 'bec', [3, 2, -11], red)],
)
area(
  'output',
  '载板电源',
  [pin('OG', 'OUT−', 'bec', [-3, 2, 11], black), pin('OP', 'OUT+', 'bec', [3, 2, 11], red)],
  [
    pin('JG', 'GND', 'computer', [-26, 3.95, -3], black),
    pin('JP', 'VIN', 'computer', [-26, 3.95, 0], red),
  ],
)
area(
  'uart',
  'TELEM2 串口',
  [
    pin('TG', 'GND', 'fc', [-1.65, -3, -13], black),
    pin('TT', 'TX4', 'fc', [0.55, -3, -13], blue),
    pin('TR', 'RX4', 'fc', [1.65, -3, -13], green),
  ],
  [
    pin('UG', 'GND', 'computer', [12, 3, -27], black),
    pin('UR', 'RX', 'computer', [15, 3, -27], blue),
    pin('UT', 'TX', 'computer', [18, 3, -27], green),
  ],
)
area(
  'usb',
  'D435 数据线',
  [pin('DC', 'USB-C', 'cam', [45, 0, 0])],
  [pin('HOST', 'USB 3 Host', 'computer', [30.7, 4, 10])],
)
export const areas: Area[] = course
  .flatMap((s, i) => (s.kind === 'wire' ? [{ index: i, ends: s.ends! }] : []))
  .map((s, i) => {
    const g = groupDefs[i]
    if (course[s.index].unit !== g.left.length) throw new Error('课程线束定义不一致')
    return { ...s, ...g, expected: g.left.map((a, j) => ({ a, b: g.right[j] })) }
  })
export const pack: Area = {
  id: 'pack',
  title: '独立电池',
  index: 57,
  left: [pin('P-', '电池 −', 'battery', [53, -31, -33], black)],
  right: [pin('P+', '电池 +', 'battery', [59, -31, -33], red)],
  expected: [],
  ends: ['6S 电池', '保护转接板'],
}
for (const g of areas) {
  if (g.id === 'stack') {
    g.left.splice(6, 0, pin('ENC', 'NC', 'esc', [-2.75, 3.5, 19.35], black))
    g.right.splice(6, 0, pin('FNC', 'RX7', 'fc', [-2.75, 3.5, 13.35]))
  }
  if (g.id === 'rc') {
    g.right.splice(2, 0, pin('FT', 'TX5', 'fc', [-16.4, 3.4, 9.55], green))
    g.right.push(pin('V12', '12V · O3', 'fc', [2.75, -3, 11], red))
  }
  if (g.id === 'uart') g.left.splice(1, 0, pin('TV', '5V', 'fc', [-0.55, -3, -13], red))
  if (g.id === 'usb') g.right.push(pin('USB2', 'USB 2', 'computer', [-30.7, 4, 10], black))
}
export const byArea = Object.fromEntries([...areas, pack].map((g) => [g.id, g])) as Record<string, Area>
export const allWires = areas.flatMap((g) => g.expected)
export const bothEnds = (g: Area) => [...g.left, ...g.right]
export const touches = (e: Lead, p: string) => e.a === p || e.b === p
export const same = (e: Lead, f: Lead) => touches(e, f.a) && touches(e, f.b)
export const groupFor = (e: Lead) =>
  areas.find((g) => bothEnds(g).includes(e.a) && bothEnds(g).includes(e.b))
export const inGroup = (g: Area, e: Lead) => bothEnds(g).includes(e.a) && bothEnds(g).includes(e.b)
export const validHarness = (v: unknown): v is Lead[] =>
  Array.isArray(v) &&
  v.length < 160 &&
  v.every(
    (e, i) =>
      e &&
      typeof e.a === 'string' &&
      typeof e.b === 'string' &&
      e.a !== e.b &&
      groupFor(e) &&
      (e.ohm === undefined || e.ohm === 8) &&
      !v.slice(0, i).some((f) => same(e, f)),
  )
export const currentArea = (index: number) =>
  areas.find((g) => g.index === index) ||
  byArea[
    ({ rail: 'rc', bec: 'output', pack: 'pack' } as Record<string, string>)[course[index]?.case || ''] ||
      'main'
  ]
export const bridge: Lead = { a: 'B+', b: 'B-' }
export function scaffold(index: number, done: number[] = []) {
  const fixture = areas.flatMap((g) =>
    g.index < index ? g.expected : g.index === index ? done.map((n) => g.expected[n]) : [],
  )
  if (course[index]?.case === 'short' || (course[index]?.case === 'open' && !done.length))
    fixture.push(bridge)
  return fixture
}
export const correctPins = (g: Area, w: Lead[]) =>
  g.expected.flatMap((p, j) => (w.some((e) => same(e, p) && !e.ohm) ? [j] : []))
export function groupOK(g: Area, w: Lead[]) {
  return (
    correctPins(g, w).length === g.expected.length &&
    w.filter((e) => inGroup(g, e)).length === g.expected.length
  )
}
export const clean = (w: Lead[], index = Infinity) =>
  areas.filter((g) => g.index <= index).every((g) => groupOK(g, w))
export const leadName = (e: Lead) => pins[e.a].label + ' ↔ ' + pins[e.b].label
export const leadColor = (e: Lead) => {
  const g = groupFor(e)
  return pins[g?.left.includes(e.b) ? e.b : e.a].color
}
export const faultCases = [
  {
    title: '接收机不亮',
    area: 'rc',
    symptom: '上游 5V 供电正常，接收机却没有指示。请沿着电源路径测量。',
    hint: '测 RC 的 5V 对 GND，再量接收机的正负端。断供后，分别查供电与回路线阻。',
    pair: ['FG', 'RG'],
  },
  {
    title: '限流器动作',
    area: 'main',
    symptom: '模拟电源接入后触发保护。先保持断电，检查机侧母线。',
    hint: '确认残压已归零，再查 BAT+ 和 BAT− 的通断。查看是否存在不需要的并联路径。',
    pair: ['B-', 'B+'],
  },
  {
    title: '带载掉压',
    area: 'output',
    symptom: '稳压模块空载正常，接入载板后输入电压过低。',
    hint: '比较模块输出与载板入口。断电后逐根测阻，留意有导通但阻值异常的线。',
    pair: ['OP', 'JP'],
  },
  {
    title: '串口无心跳',
    area: 'uart',
    symptom: '设备供电正常，但没有串口消息。核对收发方向。',
    hint: '断电，比较飞控发送到对端接收、飞控接收到对端发送的通断。',
    pair: ['TT', 'UR'],
  },
  {
    title: '稳压模块无输出',
    area: 'input',
    symptom: '载板断电。检查支路是否把主母线电压送到了稳压输入。',
    hint: '从支路向模块测输入电压，再断电检查两根输入线。',
    pair: ['IP', 'BP'],
  },
]
export function faultWires(n: number) {
  const w = allWires.map((e) => ({ ...e }))
  switch (n) {
    case 0:
      return w.filter((e) => e.a !== 'RG')
    case 1:
      return [...w, bridge]
    case 2:
      return w.map((e) => (e.a === 'OP' ? { ...e, ohm: 8 } : e))
    case 3:
      return w.map((e) => (e.a === 'TT' ? { a: 'TT', b: 'UT' } : e.a === 'TR' ? { a: 'TR', b: 'UR' } : e))
    case 4:
      return w.filter((e) => e.b !== 'IP')
    default:
      return w
  }
}

// DC teaching model. Ports sharing copper have finite trace resistance.
// A missing conductor is an open circuit, never an implicit ground.
type Branch = { a: string; b: string; r: number; emf: number }
const branch = (a: string, b: string, r = 0.005, emf = 0): Branch => ({ a, b, r, emf })
const traces: Branch[] = [
  ...['BC-', 'BG', 'E0'].map((id) => branch('B-', id)),
  ...['BC+', 'BP', 'E1'].map((id) => branch('B+', id)),
  branch('F0', 'FG'),
  branch('F0', 'TG'),
  branch('FV', 'TV'),
  branch('IG', 'OG'),
  branch('UG', 'JG'),
  ...[1, 2, 3, 4].flatMap((i) => ['A', 'B', 'C'].map((l) => branch('M' + i + l, 'coil' + i, 0.14))),
]
function neighbors(graph: Branch[], root: string) {
  const set = new Set([root])
  let count = 0
  while (set.size !== count) {
    count = set.size
    for (const { a, b } of graph)
      if (set.has(a) || set.has(b)) {
        set.add(a)
        set.add(b)
      }
  }
  return set
}
// Solve a single connected component by nodal analysis. Each branch is
// represented by a conductance in parallel with its Norton current.
function solve(graph: Branch[], ref: string, injection?: string) {
  const nodes = [...neighbors(graph, ref)].filter((x) => x !== ref)
  const ids = new Map(nodes.map((s, i) => [s, i]))
  const n = nodes.length,
    rows = nodes.map(() => new Float64Array(n + 1))
  for (const { a, b, r, emf } of graph) {
    const i = ids.get(a),
      j = ids.get(b)
    if (i !== undefined) {
      rows[i][i] += 1 / r
      rows[i][n] += emf / r
      if (j !== undefined) rows[i][j] -= 1 / r
    }
    if (j !== undefined) {
      rows[j][j] += 1 / r
      rows[j][n] -= emf / r
      if (i !== undefined) rows[j][i] -= 1 / r
    }
  }
  if (injection && ids.has(injection)) rows[ids.get(injection)!][n] += 1
  for (let i = 0; i < n; i++) {
    const d = rows[i][i]
    for (let j = i; j <= n; j++) rows[i][j] /= d
    for (let k = 0; k < n; k++)
      if (i !== k) {
        const f = rows[k][i]
        if (!f) continue
        for (let j = i; j <= n; j++) rows[k][j] -= f * rows[i][j]
      }
  }
  const result = new Map([[ref, 0]])
  nodes.forEach((k, i) => result.set(k, rows[i][n]))
  return result
}
export function progress(g: Area, w: Lead[]) {
  const correct = correctPins(g, w)
  return correct.length === g.expected.length && !groupOK(g, w) ? correct.slice(0, -1) : correct
}
export const targets: Record<string, [Range, string, string]> = {
  zero: ['V⎓', 'B-', 'B+'],
  line: ['通断', 'X+', 'B+'],
  short: ['通断', 'B-', 'B+'],
  open: ['通断', 'B-', 'B+'],
  rail: ['V⎓', 'FG', 'FV'],
  bec: ['V⎓', 'OG', 'OP'],
  pack: ['V⎓', 'P-', 'P+'],
}
export function measured(id: string, mode: Range, a: string, b: string, r: Reading) {
  const [wanted, x, y] = targets[id]
  if (mode !== wanted || (!(x === a && y === b) && !(mode === '通断' && x === b && y === a))) return false
  if (id === 'open') return r.display === 'OL'
  if (mode === '通断') return r.beep
  return (
    r.value !== null &&
    Math.abs(
      r.value - ({ zero: 0, rail: 5.01, bec: 12.02, pack: sampleVoltage } as Record<string, number>)[id],
    ) < 0.1
  )
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.0001
export type Range = 'V⎓' | 'Ω' | '通断'
export type Reading = { value: number | null; display: string; beep: boolean; explain: string }
export const sampleVoltage = 22.84
export function network(
  wires: Lead[],
  power: boolean,
  isolated = false,
  freeSource?: 'P' | 'X',
  bench?: { parts: string[]; pulse: boolean },
) {
  const plus = (freeSource ?? 'X') + '+',
    minus = (freeSource ?? 'X') + '-'
  const copper = [...traces, ...wires.map((e) => branch(e.a, e.b, e.ohm ?? 0.06))]
  const ground = neighbors(copper, minus),
    live = neighbors(copper, plus)
  const stop = (a: string, b: string) => neighbors(copper, a).has(b)
  let trip = ''
  if (stop('V12', 'FG') || live.has(minus) || stop('B+', 'B-') || stop('FV', 'FG') || stop('OP', 'OG'))
    trip = '检测到供电两极低阻，保护已断开。'
  else if (
    live.has('B-') ||
    ground.has('B+') ||
    live.has('C-') ||
    ground.has('C+') ||
    live.has('IG') ||
    ground.has('IP') ||
    live.has('F0') ||
    ground.has('F1')
  )
    trip = '主电或极性器件存在反接风险，保护已断开。'
  else if (
    [
      'F2',
      'F3',
      'F4',
      'F5',
      'F6',
      'FNC',
      'ENC',
      'E2',
      'E3',
      'E4',
      'E5',
      'E6',
      'FV',
      'V12',
      'OP',
      'OG',
    ].some((id) => live.has(id)) ||
    ['FG', 'RS', 'FR', 'FT', 'RG', 'V12'].some((id) => stop('FV', id)) ||
    ['RG', 'RV', 'RS', 'FR', 'FT'].some((id) => stop('V12', id)) ||
    stop('RV', 'FG') ||
    stop('JP', 'OG') ||
    stop('JG', 'OP') ||
    ['TT', 'TR', 'UG', 'UR', 'UT', 'TG'].some((id) => stop('TV', id))
  )
    trip = '供电接到了不兼容的端口，保护已断开。'
  // A direct copper short between phases is distinct from a path through the winding.
  const bare = copper.filter((e) => !e.b.startsWith('coil'))
  if (
    !trip &&
    [1, 2, 3, 4].some((i) => {
      const ends = ['A', 'B', 'C'].map((l) => 'EM' + i + l)
      return ends.some((id, j) => ends.slice(j + 1).some((other) => neighbors(bare, id).has(other)))
    })
  )
    trip = '同一电机的相输出被直接短接，保护已断开。'
  if (freeSource && !trip) {
    // In free wiring there is no assumption that a lead stays inside one loom.
    const permitted = new Set(['P+', 'X+', 'C+', 'B+', 'BC+', 'BP', 'IP', 'E1', 'F1'])
    if ([...live].some((k) => !permitted.has(k)) || [...ground].some((k) => permitted.has(k)))
      trip = '主电或地线与端子功能冲突，模拟源保护。'
    for (const [pin, allowed] of [
      ['FV', ['FV', 'TV', 'RV']],
      ['OP', ['OP', 'JP']],
      ['V12', ['V12']],
    ] as const) {
      if ([...neighbors(copper, pin)].some((k) => !(allowed as readonly string[]).includes(k)))
        trip = '稳压输出接到了不相容的网络，模拟源保护。'
    }
    if (stop('X+', 'X-') || stop('P+', 'P-')) trip = '检测到电源连接器两极短接，模拟源保护。'
  }
  const on = power && !trip && !isolated
  const graph = copper.slice()
  if (on) graph.push(branch(plus, minus, 0.04, sampleVoltage))
  // Switch in illustrative bench loads so a resistive joint causes a measurable sag.
  if (on && bench) {
    if (bench.parts.includes('esc')) graph.push(branch('B+', 'B-', bench.pulse ? 6 : 150))
    if (bench.parts.includes('fc')) graph.push(branch('F1', 'F0', 130))
    if (bench.parts.includes('bec')) graph.push(branch('IP', 'IG', 65))
  }
  const input = solve(graph, minus)
  const valid = (a: string, b: string) => (input.get(a) ?? 0) - (input.get(b) ?? sampleVoltage) > 17
  const fc = on && valid('F1', 'F0'),
    bec = on && valid('IP', 'IG')
  if (fc) graph.push(branch('FV', 'FG', 0.02, 5.01), branch('V12', 'FG', 0.03, 12))
  if (bec) graph.push(branch('OP', 'OG', 0.025, 12.02))
  if (on) {
    graph.push(branch('RG', 'RV', 120), branch('JG', 'JP', 24))
  }
  const volts = solve(graph, minus)
  function measure(com: string, red: string, mode: Range): Reading {
    const blank = (display: string, explain: string) => ({ display, value: null, beep: false, explain })
    if (!com || !red) return blank('— — —', '选黑笔接参考点，再选红笔接测点。')
    if (mode !== 'V⎓') {
      if (on || isolated) return blank('LOCK', '先断开所有电源，检查残压。')
      const v = solve(copper, com, red).get(red)
      if (v === undefined) return blank('OL', '两点之间没有直流通路。检查线芯、插座和焊盘。')
      const value = v + 0.12,
        beep = mode === '通断' && value < 2
      return {
        value,
        display: value.toFixed(2) + ' Ω',
        beep,
        explain:
          com === red
            ? '两支表笔在同一测点。'
            : value >= 2
              ? '高于练习蜂鸣阈值。检查接触和线阻。'
              : beep
                ? '持续导通。是否异常取决于测点是否应当相连。'
                : '含 0.12 Ω 表笔电阻。并联路径可能改变读数。',
      }
    }
    if (isolated && (!com.startsWith('P') || !red.startsWith('P')))
      return blank('浮空', '独立电池与机侧未连接。')
    if (on && com !== red && (!volts.has(com) || !volts.has(red)) && !neighbors(copper, com).has(red))
      return blank('浮空', '缺少共同参考或端子悬空，不能当作已测得 0 V。')
    const voltage = (id: string) =>
      isolated ? (id === 'P+' ? sampleVoltage : 0) : on ? (volts.get(id) ?? 0) : 0
    const delta = voltage(red) - voltage(com),
      value = near(delta, 0) ? 0 : delta
    return {
      value,
      display: value.toFixed(2) + ' V',
      beep: false,
      explain:
        value < 0
          ? '红笔电位低于黑笔。检查表笔方向与供电极性。'
          : !on && !isolated
            ? '模拟断供且已放电。仅凭零电压无法判断通断。'
            : '直流压差等于红笔电位减黑笔电位。',
    }
  }
  return { measure, on, fc, bec, trip: isolated ? '' : trip, volts }
}
