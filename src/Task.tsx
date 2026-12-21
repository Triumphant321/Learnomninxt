import { useState, useRef, useEffect, type PointerEvent as PE } from 'react'
import {
  CircleCheck,
  TriangleAlert,
  MoveRight,
  MousePointerClick,
  ChevronRight,
  Check,
  Unplug,
  Radio,
  ShieldCheck,
  RotateCcw,
  Power,
  RotateCw,
  Cable,
  Activity,
} from 'lucide-react'
import { course, built, mix, type Step } from './course'
import { models, Scene, Thumb } from './Scene'
import { axes } from './model'
import { Panel } from './Panels'
type TaskProps = {
  index: number
  done: number[]
  complete: (n?: number) => void
  log: (s: string) => void
  guide: boolean
  finished: boolean
}
type Props = TaskProps & { s: Step; fail: (s: string) => void; clear: () => void }
export function Task(t: TaskProps) {
  const s = course[t.index]
  const [err, error] = useState('')
  const fail = (msg: string) => {
    error(msg)
    t.log('第 ' + (t.index + 1) + ' 步 · ' + msg)
  }
  const a = {
    ...t,
    s,
    fail,
    clear: () => error(''),
    complete: (n?: number) => {
      error('')
      t.complete(n)
    },
  }
  const Component = {
    place: Place,
    wire: Wiring,
    check: Quiz,
    meter: Meter,
    radio: Transmitter,
    motors: Motors,
    imu: IMU,
    vision: Vision,
  }[s.kind]
  return (
    <div className={'station ' + s.kind}>
      <Component {...a} />
      {err && !t.finished && (
        <button className="warning" role="alert" onClick={() => error('')}>
          <TriangleAlert />
          {err}
          <span>×</span>
        </button>
      )}
      {t.finished && s.kind !== 'place' && s.kind !== 'wire' && s.kind !== 'check' && (
        <div className="pass">
          <CircleCheck />
          练习通过
        </div>
      )}
    </div>
  )
}
function Place({ s, index, done, complete, fail, clear, guide, finished }: Props) {
  const [choice, set] = useState('')
  const targets = s.ids.slice(done.length)
  const pick = (c: string) => {
    set(c)
    clear()
  }
  const place = (id: string, from?: string) => {
    if (finished) return
    const c = from || choice
    if (!c) return fail('先在下方托盘选择零件，或直接把零件拖到安装位。')
    if (c !== s.choices![0]) return fail('选件不匹配。' + s.reason)
    if (id !== targets[0])
      return fail(
        targets.includes(id)
          ? '先装当前编号 1，再按交叉顺序继续。'
          : '这个位置已有零件。请对准橙色虚线圈。',
      )
    complete()
  }
  const part = models[s.ids[0]].part
  return (
    <>
      <Scene
        installed={[...built(index), ...s.ids.slice(0, done.length)]}
        targets={targets}
        onPlace={place}
      />
      <div className="tray">
        <div className="row">
          <strong>{finished ? '已就位' : choice ? '点选机身上的安装位' : '选择或拖动零件'}</strong>
          <small>{finished ? '全部完成' : '剩余 ' + targets.length + ' 件'} </small>
        </div>
        <div>
          {mix(s.choices!, index * 1138 + 172).map((c) => (
            <button
              key={c}
              draggable={!finished}
              disabled={finished}
              className={choice === c ? 'picked' : ''}
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', c)
                pick(c)
              }}
              onClick={() => pick(c)}
            >
              <Thumb
                id={
                  /螺|M[23]|垫/.test(c) && part !== 'post'
                    ? 'fastener'
                    : c === s.choices![0] || /桨$/.test(c)
                      ? part
                      : /接收/.test(c)
                        ? 'rx'
                        : /上板/.test(c)
                          ? 'deck'
                          : /支柱/.test(c)
                            ? 'post'
                            : /线/.test(c)
                              ? 'loom'
                              : /飞控/.test(c)
                                ? 'fc'
                                : 'stud'
                }
              />
              {c}
            </button>
          ))}
        </div>
        {!finished && (
          <button aria-label="精确安装" className="exact" onClick={() => place(targets[0])}>
            <MousePointerClick size={14} />
            {guide ? '小件难点中？' : '辅助操作'} 精确安装第 {done.length + 1} 件
          </button>
        )}
      </div>
    </>
  )
}
function Quiz({ s, index, done, complete, fail, finished, guide, clear }: Props) {
  if (done.length < (s.practiceUnits || 0))
    return <Panel {...{ s, done, guide, complete, fail, clear }} />
  const c = s.checks!,
    n = Math.min(c.length - 1, done.length - (s.practiceUnits || 0)),
    [q, ok, no, why] = c[n]
  return (
    <div className="work">
      <div className="card quizCard">
        <div className="eyebrow">
          <ShieldCheck /> {s.tool}
        </div>
        {finished ? (
          <>
            <h2>检查完成</h2>
            {c.map(([q, answer, , why]) => (
              <div key={q} className="review">
                <strong>
                  <Check />
                  {answer}
                </strong>
                <p>{why}</p>
              </div>
            ))}
          </>
        ) : (
          <>
            {s.lab === 'bind' && (
              <div className="bound">
                <i />
                R12DSM　·　蓝紫灯　·　SBUS 已连接
              </div>
            )}
            <div className="miniSteps">
              {c.map((_, i) => (
                <i className={i <= n ? 'lit' : ''} key={i} />
              ))}
            </div>
            <small>
              核对 {n + 1} / {c.length}
            </small>
            <h2>{q}</h2>
            {mix([ok, no], index * 2317 + n * 1641).map((a) => (
              <button key={a} className="answer" onClick={() => (a === ok ? complete() : fail(why))}>
                {a}
                <ChevronRight />
              </button>
            ))}
            {n > 0 && <p className="hint">上一项　{c[n - 1][3]}</p>}
          </>
        )}
      </div>
    </div>
  )
}
function Wiring({ s, index, done, complete, clear, fail, guide, finished }: Props) {
  const left = s.pairs!,
    right = mix([...left.map((p) => p[1]), ...s.extra!], index * 134)
  const [show, setShow] = useState(false)
  const [pin, setPin] = useState(-1),
    [pointer, move] = useState<[number, number] | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const start = (i: number) => {
    clear()
    setPin(i)
  }
  const end = (v: string, i = pin) => {
    move(null)
    if (i < 0) return fail('先选左边的起点。')
    const [a, b] = left[i]
    if (b !== v) {
      if (/BAT|GND|5V|12V|−|\+|VIN/.test(v + a))
        fail('电源或极性错误，禁止上电。' + a + ' 应接 ' + b + '，请核对电压域与正负极。')
      else if (a.startsWith('相线'))
        fail('练习按同组同字母记录。' + a + ' → ' + b + '。三相换序会影响旋向，不能跨电机组。')
      else fail(a + ' 与 ' + v + ' 功能不符。请查信号方向和通道，目标为 ' + b + '。')
      return
    }
    complete(i)
    setPin(-1)
  }
  const y = (i: number, n: number) => ((i + 0.5) * 100) / n
  const color = (name: string) =>
    /GND|负|−/.test(name)
      ? '#343b46'
      : /5V|BAT|\+|正/.test(name)
        ? '#ea503b'
        : /Curr/.test(name)
          ? '#af75cf'
          : '#2686bc'
  function drag(e: PE<HTMLButtonElement>, i: number) {
    e.currentTarget.setPointerCapture(e.pointerId)
    start(i)
    const box = ref.current!.getBoundingClientRect()
    e.currentTarget.onpointermove = (ev: PointerEvent) => {
      if (ev.buttons)
        move([((ev.clientX - box.left) * 100) / box.width, ((ev.clientY - box.top) * 100) / box.height])
    }
  }
  function release(e: PE<HTMLButtonElement>, i: number) {
    e.currentTarget.onpointermove = null
    move(null)
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-end]')
    if (el) end(el.dataset.end!, i)
  }
  const wireIds = s.ids.length === left.length ? done.map((i) => s.ids[i]) : finished ? s.ids : []
  const onMachine = [...built(index), ...wireIds]
  const nextWire =
    s.ids.length === left.length
      ? pin >= 0
        ? [s.ids[pin]]
        : s.ids.filter((_, i) => !done.includes(i))
      : finished
        ? []
        : s.ids
  if (show)
    return (
      <>
        <Scene installed={onMachine} targets={nextWire} />
        <div className="tray">
          <div className="row">
            <strong>{!nextWire.length ? '机身位置参考' : '橙色为待接线束'}</strong>
            <button className="compact" onClick={() => setShow(false)}>
              返回接线板
            </button>
          </div>
          <p className="hint">拖动旋转检查走线与干涉。此图仅展示路径，实际针序以两端厂图为准。</p>
        </div>
      </>
    )
  return (
    <div className="work">
      <div className="card board">
        <div className="row">
          <strong>
            <Cable />
            {s.ends![0]}
          </strong>
          <strong>{s.ends![1]}</strong>
        </div>
        <div
          className="wiregrid"
          ref={ref}
          style={{ height: Math.max(154, Math.min(420, right.length * 51)) }}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            {[...done, ...(pin !== -1 && pointer ? [pin] : [])].map((i) => {
              const y1 = y(i, left.length),
                [x2, y2] =
                  i === pin && pointer ? pointer : [68, y(right.indexOf(left[i][1]), right.length)]
              return (
                <path
                  key={i}
                  d={'M32 ' + y1 + ' C51 ' + y1 + ' 49 ' + y2 + ' ' + x2 + ' ' + y2}
                  stroke={color(left[i][0])}
                  strokeWidth="3.2"
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                />
              )
            })}
          </svg>
          <div>
            {left.map(([a], i) => (
              <button
                key={i}
                disabled={done.includes(i)}
                className={pin === i ? 'pin selected' : 'pin'}
                onPointerDown={(e) => drag(e, i)}
                onPointerUp={(e) => release(e, i)}
                onPointerCancel={() => move(null)}
                onClick={(e) => {
                  if (e.detail === 0) start(i)
                }}
              >
                {a}
                <i />
              </button>
            ))}
          </div>
          <div>
            {right.map((b) => (
              <button
                key={b}
                className={'pin ' + (guide && pin !== -1 && left[pin][1] === b ? 'target' : '')}
                data-end={b}
                onClick={() => end(b)}
                disabled={done.some((i) => left[i][1] === b)}
              >
                <i />
                {b}
              </button>
            ))}
          </div>
        </div>
        <div className="lineInfo">
          {finished ? (
            <>
              <CircleCheck />
              线序核对通过
            </>
          ) : pin === -1 ? (
            <>
              <Unplug />
              选择左侧端子开始连线
            </>
          ) : (
            <>
              {left[pin][0]}
              <MoveRight />
              {guide ? left[pin][1] : '选择右侧端子'}
            </>
          )}
        </div>
        <button
          className="compact wireView"
          onClick={() => {
            clear()
            setShow(true)
          }}
        >
          查看机身位置 <ChevronRight size={14} />
        </button>
      </div>
    </div>
  )
}
export const scenarios: Record<string, [string, string, string, string, string, string, string, string]> =
  {
    zero: [
      'V⎓',
      'BAT−',
      'BAT+',
      '0.00 V',
      '已无残压，再切通断档',
      '立即接电池',
      '电压归零只说明当前无残压，还要排查短路。',
      '机侧 · 已断供',
    ],
    line: [
      '通断',
      'XT60 +',
      'BAT+',
      '0.18 Ω · 响',
      '同一路径导通，继续查负线和极间',
      '正负极短路',
      '同一根线两端应低阻，极间测试是另一个项目。',
      '机侧 · 已验无电',
    ],
    short: [
      '通断',
      'BAT−',
      'BAT+',
      '0.12 Ω · 持续响',
      '停工，隔离并排查焊桥',
      '当作电容短暂充电',
      '持续低阻按疑似短路处理，绝对不能接电。',
      '故障样本 · 已验无电',
    ],
    open: [
      '通断',
      'BAT−',
      'BAT+',
      '短响 → OL',
      '未见持续低阻，继续核对极性',
      '直接上桨',
      'OL 不能证明极性正确，也不能证明带载安全。',
      '返修样本 · 已验无电',
    ],
    rail: [
      'V⎓',
      'GND',
      'RC 5V',
      '5.01 V',
      '与示例 5V 相符，断电复核后接入',
      '改接 12V',
      '核对外设允许范围。12V 可能烧毁 5V 外设。',
      '限流中 · RC 转接板',
    ],
    bec: [
      'V⎓',
      'OUT−',
      'OUT+',
      '12.02 V',
      '正向约 12 V，仍要带载复测',
      '接收机可用这个电压',
      '本例是载板电源，不能当成接收机供电。',
      '限流中 · 稳压输出',
    ],
    pack: [
      'V⎓',
      '电池 −',
      '电池 +',
      '22.84 V',
      '记录实测值，另查各节',
      '每节一定都健康',
      '总压不能说明单节一致性。',
      '带电样本 · 保护转接板',
    ],
  }
function Meter({ s, guide, complete, fail, finished, clear }: Props) {
  const [mode, black, red, value, ok, no, why, desc] = scenarios[s.case!]
  const [jack, j] = useState(finished ? 'VΩ' : ''),
    [range, r] = useState(finished ? mode : ''),
    [b, putB] = useState(finished ? black : ''),
    [a, putA] = useState(finished ? red : '')
  const ready = range === mode && jack === 'VΩ' && a === red && b === black
  const point = (name: string) => {
    if (jack !== 'VΩ' || range !== mode)
      return fail('先确认表笔插孔与量程。黑笔固定在 COM，红笔应在 VΩ。')
    if (!b) {
      if (mode === 'V⎓' && name === red) return fail('先把黑笔放到负极或参考地，否则可能读到负电压。')
      if (![black, red].includes(name)) return fail('选到无关的测试点，请核对测量对象。')
      putB(name)
    } else if (b === name) return fail('两支笔接在同一点无法完成本次检查。')
    else if (name === (b === black ? red : black)) {
      putA(red)
      putB(black)
    } else return fail('不是这组测点。先确定要比较的两端。')
    clear()
  }
  const reset = () => {
    j('')
    r('')
    putA('')
    putB('')
    clear()
  }
  return (
    <div className="work">
      <div className="card meterBox">
        <div className="row">
          <strong>
            <Activity />
            数字万用表
          </strong>
          <button onClick={reset} className="icon" disabled={finished}>
            <RotateCcw size={16} />
          </button>
        </div>
        <div className="bench">
          <div className="dmm">
            <div className="lcd">{ready ? value : range || 'OFF'}</div>
            <div>
              {['V⎓', '通断', 'A⎓'].map((m) => (
                <button
                  className={range === m ? 'sel' : ''}
                  key={m}
                  disabled={finished}
                  onClick={() => {
                    if (m !== mode)
                      return fail(
                        m === 'A⎓'
                          ? '禁止用电流档并联跨接电源，会短路。'
                          : m === '通断'
                            ? '必须先断电、放电并验证无残压，不能带电测通断。'
                            : '这一步已验无电，需判断线路是否连通。',
                      )
                    clear()
                    r(m)
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="jacks">
              {['10A', 'COM', 'VΩ'].map((m) => (
                <button
                  disabled={finished || m === 'COM'}
                  key={m}
                  onClick={() => {
                    if (m === '10A')
                      return fail('红笔误插电流孔，可能造成短路。先断开表笔，再改用 VΩ 孔。')
                    j(m)
                    clear()
                  }}
                >
                  <i className={m === 'COM' ? 'black' : jack === m ? 'red' : ''} />
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="testpoints">
            <small>{desc}</small>
            {[black, red, '其他焊盘'].map((n) => (
              <button
                key={n}
                className={b === n ? 'black' : a === n ? 'red' : ''}
                disabled={finished || ready}
                onClick={() => point(n)}
              >
                <i />
                {n} {b === n ? '黑笔' : a === n ? '红笔' : ''}
              </button>
            ))}
          </div>
        </div>
        {!ready ? (
          <div className="lineInfo">
            {!jack ? '黑笔已在 COM，选择红笔插孔' : !range ? '选择档位' : !b ? '放置黑笔' : '放置红笔'}
            {guide ? ' · ' + (!jack ? 'VΩ' : !range ? mode : !b ? black : b === black ? red : black) : ''}
          </div>
        ) : (
          <>
            <small>模拟读数，如何判断？</small>
            {mix([ok, no], s.title.length * 971).map((v) => (
              <button
                key={v}
                disabled={finished}
                className={'answer ' + (finished && v === ok ? 'correct' : '')}
                onClick={() => (v === ok ? complete() : fail(why))}
              >
                {v}
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  )
}
function IMU({ index, done, complete, finished, fail, clear }: Props) {
  const [pose, set] = useState(0)
  const poses = ['水平正放', '倒置', '机头向下', '机头向上', '左侧朝下', '右侧朝下']
  const n = done.length
  return (
    <>
      <Scene installed={built(index)} pose={pose} />
      <div className="tray">
        <strong>{finished ? '六面采集完成' : '目标 · ' + poses[n] + '　　当前 · ' + poses[pose]}</strong>
        <div className="poses">
          {poses.map((p, i) => (
            <button
              key={i}
              className={i === pose ? 'picked' : ''}
              onClick={() => {
                set(i)
                clear()
              }}
            >
              {done.includes(i) ? '✓ ' : ''}
              {p}
            </button>
          ))}
        </div>
        <button
          className="compact"
          disabled={finished}
          onClick={() =>
            pose === n ? complete() : fail('姿态不符。按机头和机体左右判断，实机每一面要静止等待确认。')
          }
        >
          静置采样
        </button>
      </div>
    </>
  )
}
const dirs = [
  '油门最高',
  '油门最低',
  '向左偏航',
  '向右偏航',
  '向前俯仰',
  '向后俯仰',
  '向左横滚',
  '向右横滚',
]
function Transmitter({ done, complete, finished, clear, fail }: Props) {
  const n = done.length
  const [stick, put] = useState([0, 1, 0, 0])
  const [bind, setBind] = useState(n > 0)
  const goal = [1, 1, 0, 0, 3, 3, 2, 2][n]
  const step = (e: PE, i: number, end = false) => {
    if (finished) return
    if (!bind) return fail('先开启模拟链路并确认 SBUS，然后练习行程。')
    const box = e.currentTarget.getBoundingClientRect()
    const clamp = (a: number) => Math.max(-1, Math.min(1, a))
    const out = stick.slice()
    out[i * 2] = clamp(((e.clientX - box.left) / box.width) * 2 - 1)
    out[i * 2 + 1] = clamp(((e.clientY - box.top) / box.height) * 2 - 1)
    if (end) {
      if (
        out[goal] * (n % 2 ? 1 : -1) > 0.81 &&
        Math.abs(out[goal % 2 ? goal - 1 : goal + 1] - (goal === 0 ? 1 : 0)) < 0.45
      )
        complete()
      else fail('请按目标方向移动对应摇杆到边缘，其他轴保持中立，非油门练习时左杆油门在最低。')
      put([0, 1, 0, 0])
    } else put(out)
  }
  return (
    <div className="work">
      <div className="card remote">
        <div className="row">
          <strong>
            <Radio />
            Mode 2
          </strong>
          <button
            disabled={finished}
            className="compact"
            onClick={() => {
              clear()
              setBind(!bind)
            }}
          >
            {bind ? '● SBUS 已连接' : '开启模拟链路'}
          </button>
        </div>
        <h2>{finished ? '四轴行程已覆盖' : dirs[n]}</h2>
        <p>拖动{n < 4 ? '左' : '右'}摇杆到边缘后松开。训练器松开后自动归低油门。</p>
        <div className="sticks">
          {[0, 1].map((i) => (
            <div key={i}>
              <div
                className="gimbal"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  step(e, i)
                }}
                onPointerMove={(e) => {
                  if (e.buttons) step(e, i)
                }}
                onPointerUp={(e) => step(e, i, true)}
                onPointerCancel={() => put([0, 1, 0, 0])}
              >
                <i
                  style={{ left: (stick[i * 2] + 1) * 50 + '%', top: (stick[i * 2 + 1] + 1) * 50 + '%' }}
                />
              </div>
              {i ? '横滚 / 俯仰' : '偏航 / 油门'}
            </div>
          ))}
        </div>
        {['偏航', '油门', '横滚', '俯仰'].map((s, i) => (
          <div key={i} className="channel">
            {s}
            <div className="bar">
              <i style={{ width: bind ? 50 + 50 * stick[i] * (i % 2 ? -1 : 1) + '%' : 0 }} />
            </div>
            <code>{bind ? Math.round(1500 + stick[i] * (i % 2 ? -500 : 500)) : '----'}</code>
          </div>
        ))}
      </div>
    </div>
  )
}
function Motors({ done, complete, fail, clear, finished, guide }: Props) {
  const [spin, set] = useState(-1),
    [picked, pick] = useState(-1),
    [repair, fix] = useState(false),
    [fault, flag] = useState(false)
  const n = done.length,
    rev = n === 2 && !repair,
    ccw = n < 2 !== rev
  useEffect(() => {
    if (spin !== -1) {
      const t = setTimeout(() => set(-1), 2600)
      return () => clearTimeout(t)
    }
  }, [spin])
  const test = () => {
    clear()
    set(n)
    pick(-1)
  }
  const answer = (isCCW: boolean) => {
    if (picked !== n) return fail('先点测，再在俯视图中点选实际转动的位置。')
    if (ccw !== isCCW) return fail('请按机顶俯视读方向。观察亮起的箭头或再点测。')
    if (rev) {
      flag(true)
      set(-1)
      return fail('实测 CCW，但该位期望 CW。停止、断电，确认无桨后修正单路方向并复测。')
    }
    set(-1)
    pick(-1)
    complete()
  }
  return (
    <div className="work">
      <div className="card motorsCard">
        <div className="row">
          <strong>机顶俯视 · 无桨</strong>
          <small>{finished ? '4 / 4' : 'Motor ' + (n + 1) + '　期望 ' + (n < 2 ? 'CCW' : 'CW')}</small>
        </div>
        <div className="motorMap">
          <span>↑ 机头</span>
          {[0, 1, 2, 3].map((i) => (
            <button
              className={'rotor r' + i + (spin === i ? ' run' : '') + (picked === i ? ' picked' : '')}
              key={i}
              disabled={finished}
              onClick={() => {
                if (i !== n || spin === -1) return fail('请在点测过程中选中转动的电机。')
                pick(i)
                clear()
              }}
            >
              {spin === i ? ccw ? <RotateCcw /> : <RotateCw /> : done.includes(i) ? <Check /> : <Power />}
              {axes[i]}
            </button>
          ))}
        </div>
        {fault ? (
          <button
            className="primary"
            onClick={() => {
              clear()
              flag(false)
              fix(true)
              pick(-1)
            }}
          >
            模拟断电，修正该路 ESC 方向，准备复测
          </button>
        ) : (
          !finished && (
            <>
              <button className="primary" onClick={test} disabled={spin !== -1}>
                模拟点测 M{n + 1}
              </button>
              <div className="row">
                <button className="compact" onClick={() => answer(false)}>
                  观察到 CW
                </button>
                <button className="compact" onClick={() => answer(true)}>
                  观察到 CCW
                </button>
              </div>
            </>
          )
        )}
        <small>
          {guide
            ? '点测后点击转动位置，再报告实际方向。CCW 为逆时针。'
            : '点测 → 选择位置 → 选择实际方向'}
        </small>
      </div>
    </div>
  )
}
function Vision({ done, complete, fail, finished }: Props) {
  const n = done.length
  const data = [
    [
      'USB 2.1　|　D435  FOUND',
      'USB 3 数据线接主机高速口',
      '调高分辨率',
      '先恢复高速链路，检查线长、转接和端口。',
    ],
    [
      'USB 3.2　|　IR-L 30 Hz　IR-R 0 Hz',
      '检查右路流配置和传输',
      '仅用左图继续双目',
      '双目必须有同步成对的左右图。',
    ],
    [
      'IR-L/R 30 Hz　|　Depth 30 Hz　|　IMU —',
      '核对外部 IMU 及其时间戳',
      '重刷相机找内置 IMU',
      'D435 没有内置 IMU。',
    ],
  ]
  return (
    <div className="work">
      <div className="card">
        <div className="eyebrow">D435　/　模拟数据流</div>
        <div className="streams">
          {['IR 1', 'IR 2'].map((a, i) => (
            <div className={n === 0 || (i && n === 1) ? 'nostream' : ''} key={i}>
              {a}
            </div>
          ))}
        </div>
        {finished ? (
          <p>链路核对完成。继续检查实际帧率、时间戳单调性、图像配对与深度尺度。</p>
        ) : (
          <>
            <h3>{data[n][0]}</h3>
            {mix(data[n].slice(1, 3), n * 1763).map((v) => (
              <button
                key={v}
                className="answer"
                onClick={() => (v === data[n][1] ? complete() : fail(data[n][3]))}
              >
                {v}
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  )
}
