import { useState, useEffect, type PointerEvent as PE } from 'react'
import {
  CircleCheck,
  TriangleAlert,
  MousePointerClick,
  ChevronRight,
  Check,
  Radio,
  ShieldCheck,
  RotateCcw,
  Power,
  RotateCw,
} from 'lucide-react'
import { course, built, mix, type Step } from './course'
import { models, Scene, Thumb } from './Scene'
import { seats, shaft, initialScrew } from './fabrication'
import { axes } from './model'
import { Panel } from './Panels'
import { Electrical } from './Electrical'
import type { Lead } from './circuit'
type TaskProps = {
  wires: Lead[]
  saveWires: (w: Lead[]) => void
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
  if (s.kind === 'wire' || s.kind === 'meter') return <Electrical {...t} save={t.saveWires} />
  const Component = {
    place: Place,
    check: Quiz,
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
      {t.finished && s.kind !== 'place' && s.kind !== 'check' && (
        <div className="pass">
          <CircleCheck />
          练习通过
        </div>
      )}
    </div>
  )
}
function Place({ wires, s, index, done, complete, fail, clear, guide, finished }: Props) {
  const [choice, set] = useState('')
  const targets = s.ids.slice(done.length)
  const dragId =
    choice === s.choices![0]
      ? targets[0]
      : /接收/.test(choice)
        ? 'rx'
        : /上板/.test(choice)
          ? 'deck'
          : /飞控/.test(choice)
            ? 'fc'
            : /支柱/.test(choice)
              ? 'post0'
              : 'm0s0'
  const pick = (c: string) => {
    set(c)
    clear()
  }
  const place = (id: string, from?: string) => {
    if (finished) return
    const c = from || choice
    if (!c) return fail('先在下方托盘选择零件，或直接把零件拖到安装位。')
    const spec = /^M([23])\s*×\s*(\d+)/.exec(c)
    if (spec && seats[id]) {
      const check = shaft({ ...initialScrew(id), diameter: +spec[1], length: +spec[2] })
      if (check.faults.length)
        return fail(
          check.h.name +
            ' · ' +
            check.faults.join('，') +
            '。旋入 ' +
            check.depth.toFixed(1) +
            ' mm。' +
            s.reason,
        )
    }
    if (c !== s.choices![0]) return fail('选件不匹配。' + s.reason)
    if (id !== targets[0])
      return fail(
        targets.includes(id)
          ? '先装当前编号 1，再按交叉顺序继续。'
          : '请对准橙色安装位，出现绿色吸附提示后松开。',
      )
    complete()
  }
  const part = models[s.ids[0]].part
  return (
    <>
      <Scene
        installed={[...built(index), ...s.ids.slice(0, done.length)]}
        targets={targets}
        wires={wires}
        dragId={dragId}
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
                const ghost = document.createElement('canvas')
                ghost.width = ghost.height = 1
                e.dataTransfer.setDragImage(ghost, 0, 0)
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
function IMU({ wires, index, done, complete, finished, fail, clear }: Props) {
  const [pose, set] = useState(0)
  const poses = ['水平正放', '倒置', '机头向下', '机头向上', '左侧朝下', '右侧朝下']
  const n = done.length
  return (
    <>
      <Scene installed={built(index)} pose={pose} wires={wires} />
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
