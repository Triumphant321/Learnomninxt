import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  Check,
  ArrowRight,
  TriangleAlert,
  Search,
  Download,
  Upload,
  RotateCw,
  Usb,
  RadioTower,
  Power,
} from 'lucide-react'
import { AirView } from './Aircraft'
import type { Plane } from './airframe'
import {
  type Controller,
  type Hardware,
  type Links,
  type Def,
  parameters,
  program,
  validValues,
  validateValue,
  defaults,
  reboot,
  reflash,
  pending,
  four,
  completeCal,
  rcNames,
  axesRC,
  center,
  rawChannel,
  mapped,
  outputs,
  arms,
  spinLabel,
  outcome,
  modes,
} from './avionics'
import { clamp } from './dynamics'

export type GroundProps = {
  c: Controller
  p: Plane
  h: Hardware
  l: Links
  connected: boolean
  go: (name: string) => void
  set: (patch: Partial<Controller>, msg: string) => void
  wire: (patch: Partial<Links>) => void
  tell: (m: string) => void
}
export function download(text: string, name: string) {
  const a = document.createElement('a')
  a.download = name
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
export function Next({ go, page, label }: { go: GroundProps['go']; page: string; label?: string }) {
  return (
    <button className="qnext" onClick={() => go(page)}>
      {label || '下一步 · ' + page}
      <ArrowRight />
    </button>
  )
}
export function Box5({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="qbox">
      <h3>{title}</h3>
      {children}
    </section>
  )
}
export function LinkHint({ g }: { g: GroundProps }) {
  return (
    <div className="qblank">
      <Usb size={40} />
      <h2>等待飞控连接</h2>
      {g.c.firmware && g.p.parts.includes('fc') ? (
        <>
          <p>已安装 {g.c.firmware}。接入模拟 USB 读取当前参数与校准。</p>
          <button className="qpri" onClick={() => g.wire({ usb: true })}>
            连接模拟 USB
          </button>
        </>
      ) : (
        <>
          <p>先在装配工位安装飞控，然后用模拟 USB 连接并刷写教学固件。</p>
          <Next go={g.go} page={!g.p.parts.includes('fc') ? '装配工位' : '固件'} />
        </>
      )}
    </div>
  )
}
export function Firmware({ g }: { g: GroundProps }) {
  const { p, c, set, l, wire, tell, go } = g
  const [waiting, wait] = useState(false),
    [image, select] = useState(0),
    [progress, write] = useState(0)
  const active = progress > 0 && progress < 100
  useEffect(() => {
    if (active && (!l.usb || l.battery)) {
      write(0)
      wait(false)
      tell('模拟刷写已中断，未写入新镜像。请重新准备。')
      return
    }
    if (!active) return
    const t = setTimeout(() => {
      if (progress >= 95) {
        set(reflash(c), '刷写完成 · PX4 1.16 SIM，已自动重连')
        write(100)
        wait(false)
      } else write(progress + 5)
    }, 145)
    return () => clearTimeout(t)
  }, [progress, l.usb, l.battery])
  return (
    <div className="qcols">
      <Box5 title="PX4 固件安装">
        <p>仅执行离线演练。飞控使用 NxtPX4v2 教学目标，不会访问任何真实 USB 设备。</p>
        <div className="qsteps">
          {[
            '断开电池和 USB',
            '等待设备，直连 USB',
            '选择虚拟镜像',
            '擦除、写入与校验',
            '重启并读取参数',
          ].map((s, i) => {
            const step = progress === 100 ? 5 : active ? 3 : waiting ? (l.usb ? 2 : 1) : 0
            return (
              <div key={s} className={step === i ? 'now' : step > i ? 'done' : ''}>
                <b>{step > i ? <Check /> : i + 1}</b>
                {s}
              </div>
            )
          })}
        </div>
        {active ? (
          <>
            <div className="qbar">
              <i style={{ width: progress + '%' }} />
            </div>
            <p>
              {progress < 20
                ? '擦除中'
                : progress < 70
                  ? '正在写入'
                  : progress < 90
                    ? '校验镜像'
                    : '正在重启'}
              　{progress}%
            </p>
          </>
        ) : progress === 100 ? (
          <Next go={go} page="机架" />
        ) : !waiting ? (
          <button
            className="qpri"
            onClick={() => {
              if (!p.parts.includes('fc')) return tell('缺少飞控，请先安装 NxtPX4v2。')
              if (l.usb || l.battery) return tell('先在顶部断开电池和 USB，再进入刷写。')
              wait(true)
              tell('正在等待设备。现在接入模拟 USB。')
            }}
          >
            开始固件升级
          </button>
        ) : !l.usb ? (
          <button className="qpri" onClick={() => wire({ usb: true })}>
            <Usb />
            连接模拟 USB
          </button>
        ) : (
          <>
            <p>检测到 NxtPX4v2 · 虚拟 Bootloader</p>
            <select aria-label="固件镜像" value={image} onChange={(e) => select(+e.target.value)}>
              <option value={0}>PX4 1.16 SIM · NxtPX4v2</option>
              <option value={1}>不匹配的板型 · 练习</option>
            </select>
            <button
              className="qpri"
              onClick={() => {
                if (l.battery) return tell('刷写时必须断开电池。')
                if (image) return tell('板型不匹配，拒绝写入。')
                if (
                  c.firmware &&
                  !confirm('重新刷写将清除本机参数与校准。保留已备份参数和日志。继续吗？')
                )
                  return
                tell('')
                write(5)
              }}
            >
              确认安装
            </button>
          </>
        )}
      </Box5>
      <Box5 title="设备信息">
        <p>板卡　{p.parts.includes('fc') ? 'NxtPX4v2' : '未安装'}</p>
        <p>固件　{c.firmware || '尚未刷写'}</p>
        <p>设备链路　{l.usb ? 'USB 已连接' : 'USB 已断开'}</p>
        <p>外部主电　{l.battery ? '已接通' : '未接入'}</p>
        <p>固件重刷会重置参数、传感器校准和通道校准。需要保留参数时先备份。</p>
        <button
          disabled={!c.firmware || active}
          onClick={() => set({ backup: { ...c.next } }, '已保存本机参数副本')}
        >
          备份参数
        </button>
        {!p.parts.includes('fc') && <Next go={go} page="装配工位" />}
        {c.firmware && progress !== 100 && <Next go={go} page="机架" label="继续当前固件" />}
      </Box5>
    </div>
  )
}
export function Frame({ g }: { g: GroundProps }) {
  const { c, set, p, go } = g
  const [model, choose] = useState(4001)
  return (
    <div className="qcols">
      <Box5 title="多旋翼 · 选择机架">
        <div className="qmodel">
          <AirView host={{ parts: p.parts, yaw: p.yaw, solid: true }} rig={p.rig} />
        </div>
        <p>按实际装入的电机与机臂选择布局。练习采用 X 构型，机头朝 +Z。</p>
        <select aria-label="机架类型" value={model} onChange={(e) => choose(+e.target.value)}>
          <option value={4001}>Generic Quadcopter · X / 4001</option>
          <option value={6}>Hexacopter · 六旋翼</option>
          <option value={8}>Octocopter · 八旋翼</option>
        </select>
        <button
          className="qpri"
          onClick={() => {
            if (model !== 4001) return g.tell('当前机架只有四个动力位置，不能分配所选构型。')
            set(reboot(program(c, { ...c.next, SYS_AUTOSTART: 4001 })), '已应用 Quad X 并模拟重启')
          }}
        >
          应用并重启
        </button>
      </Box5>
      <Box5 title="安装方向与输出">
        <Quad />
        <p>机顶视角。绿色为逆时针，橙色为顺时针。实际响应由接线与输出配置决定。</p>
        <p>SYS_AUTOSTART　{c.active.SYS_AUTOSTART || '未设置'}</p>
        {c.active.SYS_AUTOSTART === 4001 && <Next go={go} page="参数" />}
      </Box5>
    </div>
  )
}
export function Quad({
  spin = -1,
  props,
  select,
}: {
  spin?: number
  props?: number[]
  select?: (i: number) => void
}) {
  return (
    <div className="qquad">
      <div className="qfront">▲ 机头</div>
      {four.map((i) => (
        <button
          key={i}
          data-rotor={i + 1}
          onClick={() => select?.(i)}
          className={'qm' + i + (spin === i ? ' turning' : '')}
        >
          <b>{i < 2 ? '↺' : '↻'}</b>
          <span>
            M{i + 1} · {arms[i]}
          </span>
          <small>
            {props ? (props[i] === 1 ? 'CCW' : props[i] === -1 ? 'CW' : '待装') : spinLabel(i)}
          </small>
        </button>
      ))}
      <div className="qcore">X</div>
    </div>
  )
}
export function ParamInput({ d, c, set }: { d: Def; c: Controller; set: GroundProps['set'] }) {
  const [val, type] = useState(String(c.next[d.key]))
  const ok = val.trim() && validateValue(d, +val)
  useEffect(() => type(String(c.next[d.key])), [d, c.next])
  return (
    <Box5 title={d.key}>
      <p>
        {d.label}　{d.description}
      </p>
      {d.options ? (
        <select aria-label={d.key} value={val} onChange={(e) => type(e.target.value)}>
          {Object.entries(d.options).map(([k, s]) => (
            <option key={k} value={k}>
              {k} · {s}
            </option>
          ))}
        </select>
      ) : (
        <input
          aria-label={d.key}
          type="number"
          step={d.step}
          value={val}
          onChange={(e) => type(e.target.value)}
        />
      )}
      <p>
        教学范围 {d.min} – {d.max} {d.unit}　步进 {d.step}
      </p>
      <p>
        当前生效 {c.active[d.key]}　初始值 {d.initial}
      </p>
      <div className="qrow">
        <button onClick={() => type(String(d.initial))}>默认值</button>
        <button
          disabled={!ok}
          className="qpri"
          onClick={() =>
            set(
              program(c, { ...c.next, [d.key]: +val }),
              d.key + ' 已保存' + (d.restart ? '，请重启' : ''),
            )
          }
        >
          保存参数
        </button>
      </div>
    </Box5>
  )
}
export function Params({ g }: { g: GroundProps }) {
  const { c, set, tell, go } = g
  const [query, q] = useState(''),
    [group, choose] = useState('全部'),
    [d, edit] = useState(parameters[1])
  const upload = useRef<HTMLInputElement>(null)
  const changed = pending(c)
  return (
    <>
      <div className="qrow">
        <button onClick={() => set({ backup: { ...c.next } }, '备份成功')}>备份</button>
        <button
          disabled={!c.backup}
          onClick={() => c.backup && set(program(c, c.backup), '已恢复参数，请检查重启标记')}
        >
          恢复备份
        </button>
        <button
          onClick={() =>
            download(
              JSON.stringify({ type: 'StereoLab-PX4-SIM', params: c.next }, null, 2),
              'StereoLab-params.json',
            )
          }
        >
          <Download />
          导出
        </button>
        <button onClick={() => upload.current?.click()}>
          <Upload />
          导入
        </button>
        <input
          ref={upload}
          hidden
          type="file"
          accept=".json"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              const doc = JSON.parse(await f.text())
              if (doc.type !== 'StereoLab-PX4-SIM' || !validValues(doc.params)) throw Error()
              if (confirm('用教学参数文件替换设置？')) set(program(c, doc.params), '已导入模拟参数')
            } catch {
              tell('参数文件不符合第五版教学格式，未改动。')
            }
          }}
        />
        <button
          onClick={() => {
            if (confirm('恢复所有教学参数默认值？')) set(program(c, defaults()), '已恢复默认参数')
          }}
        >
          恢复默认
        </button>
        <button
          className={changed.length ? 'qpri' : ''}
          onClick={() => set(reboot(c), '已重启，机型或方向变更后请重新校准')}
        >
          <RotateCw />
          重启飞控{changed.length ? ' · ' + changed.length : ''}
        </button>
      </div>
      <div className="qcols qparam">
        <Box5 title="参数编辑器">
          <div className="qsearch">
            <Search />
            <input
              aria-label="搜索参数"
              placeholder="搜索名称或说明"
              value={query}
              onChange={(e) => q(e.target.value)}
            />
          </div>
          <div className="qrow">
            {['全部', ...new Set(parameters.map((d) => d.group)), '已修改'].map((s) => (
              <button key={s} className={group === s ? 'on' : ''} onClick={() => choose(s)}>
                {s}
              </button>
            ))}
          </div>
          <div className="qparamList">
            {parameters
              .filter(
                (d) =>
                  (group === '全部' ||
                    group === d.group ||
                    (group === '已修改' && d.initial !== c.next[d.key])) &&
                  (d.key + d.label + d.description).toLowerCase().includes(query.toLowerCase()),
              )
              .map((v) => (
                <button className={v === d ? 'on' : ''} key={v.key} onClick={() => edit(v)}>
                  <span>
                    {v.key}
                    <small>{v.label}</small>
                  </span>
                  <b>
                    {c.next[v.key]} {v.unit}
                    {changed.includes(v) ? ' ⟳' : ''}
                  </b>
                </button>
              ))}
          </div>
        </Box5>
        <div>
          <ParamInput d={d} c={c} set={set} />
          <Box5 title="操作提示">
            <p>
              核对飞控安装箭头和
              SENS_BOARD_ROT。串数请在电源页设定。初次飞行保留控制增益，落地后只改一个量再对比日志。
            </p>
            <Next go={go} page="电源" />
          </Box5>
        </div>
      </div>
    </>
  )
}
export function Battery({ g }: { g: GroundProps }) {
  const { p, h, c, l, wire, go } = g
  return (
    <div className="qcols">
      <Box5 title="电池 1 · 电压与电流">
        <h2>{l.battery ? h.idle.bus : '— V'}</h2>
        <p>
          模型标称 6S · 1800 mAh。模拟电池{p.parts.includes('battery') ? '已安装' : '未安装'}
          。先断开主电，在整机工坊复核极性和通断。
        </p>
        <div className="qrow">
          <button onClick={() => go('整机工坊')}>去测量</button>
          <button onClick={() => wire({ battery: !l.battery })}>
            <Power />
            {l.battery ? '断开主电' : '接入模拟电池'}
          </button>
        </div>
        <p>飞控心跳　{h.idle.fc && l.battery ? '主电在线' : l.usb ? 'USB 供电' : '无'}</p>
        <p>稳压支路　{l.battery && h.idle.net.bec ? '正常' : '无输出'}</p>
        <p>模拟负载母线　{l.battery ? h.load.bus : '—'}</p>
        <p>
          单节估算　
          {l.battery && c.active.BAT1_N_CELLS
            ? (parseFloat(h.idle.bus) / c.active.BAT1_N_CELLS).toFixed(2) + ' V'
            : '请先设置串数'}
        </p>
        {h.idle.net.trip && <p className="qWarning">{h.idle.net.trip}</p>}
      </Box5>
      <div>
        <ParamInput d={parameters.find((d) => d.key === 'BAT1_N_CELLS')!} c={c} set={g.set} />
        <Next go={go} page="传感器" />
      </div>
    </div>
  )
}
export const faces = ['水平朝上', '倒置朝下', '左侧朝下', '右侧朝下', '机头朝下', '机尾朝下']
const pi = Math.PI
const poses: [number, number, number][] = [
  [0, 0, 0],
  [0, 0, pi],
  [0, 0, -pi / 2],
  [0, 0, pi / 2],
  [pi / 2, 0, 0],
  [-pi / 2, 0, 0],
]
export function Sensors({ g }: { g: GroundProps }) {
  const { p, c, set, tell, go } = g
  const [face, put] = useState(0),
    [tilt, slope] = useState(0),
    [busy, scan] = useState(''),
    [rotation, rotate] = useState(0)
  const start = useRef(0),
    frame = useRef(0)
  const a = c.cal
  function stop() {
    cancelAnimationFrame(frame.current)
    scan('')
    rotate(0)
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  function collect(kind: string) {
    if (busy) return
    if (pending(c).length) return tell('先重启飞控应用安装方向。')
    if (kind === '陀螺仪' && face !== 0) return tell('请先把飞机放回水平朝上。')
    if (kind === '水平' && (!a.gyro || a.faces !== 63 || face !== 0))
      return tell('先完成陀螺仪与六面采样，再水平朝上放置。')
    if (kind === '加速度计' && a.faces & (1 << face))
      return tell('这一面已经采集，请换到尚未标绿的一面。')
    if (kind === '罗盘' && ![0, 2, 4].includes(face))
      return tell('选择水平朝上、左侧朝下或机头朝下，对应三个旋转轴。')
    start.current = performance.now()
    scan(kind)
    function step() {
      const f = Math.min(1, (performance.now() - start.current) / (kind === '罗盘' ? 1650 : 850))
      rotate(f)
      if (f < 1) {
        frame.current = requestAnimationFrame(step)
        return
      }
      const cal = { ...a }
      if (kind === '陀螺仪') cal.gyro = true
      if (kind === '加速度计') cal.faces |= 1 << face
      if (kind === '水平') cal.level = tilt
      if (kind === '罗盘') cal.mag |= 1 << (face / 2)
      stop()
      set({ cal }, kind + '采样完成 · ' + faces[face] + (kind === '水平' ? '　基准 ' + tilt + '°' : ''))
    }
    frame.current = requestAnimationFrame(step)
  }
  const hostPose: [number, number, number] = [
    poses[face][0],
    busy === '罗盘' ? rotation * pi * 2 : 0,
    poses[face][2] + (tilt * pi) / 180,
  ]
  return (
    <div className="qcols">
      <Box5 title="传感器 · 放置飞机">
        <div className="qmodel">
          <AirView rig={p.rig} host={{ parts: p.parts, yaw: p.yaw, solid: true, pose: hostPose }} />
        </div>
        <div className="qfaces">
          {faces.map((s, i) => (
            <button
              key={s}
              className={face === i ? 'on' : ''}
              onClick={() => {
                if (busy) {
                  stop()
                  tell('采样中移动，当前数据已丢弃。')
                }
                put(i)
              }}
            >
              {a.faces & (1 << i) ? <Check /> : null}
              {s}
            </button>
          ))}
        </div>
        <p>
          姿态　{faces[face]}　·　重力响应 {['Z −', 'Z +', 'Y +', 'Y −', 'X +', 'X −'][face]} 1 g
        </p>
        <div className="qbar">
          <i style={{ width: 100 * rotation + '%' }} />
        </div>
        {busy && (
          <button
            onClick={() => {
              stop()
              tell('运动过大，请静置重采')
            }}
          >
            模拟晃动 · 中断采样
          </button>
        )}
      </Box5>
      <Box5 title="校准向导">
        <p>
          飞控安装箭头应与机头一致，或在参数中设置实际偏转。翻面按钮改变机身，拖动视角只移动观察位置。
        </p>
        {['陀螺仪', '加速度计', '水平', '罗盘'].map((name, i) => (
          <div className="qcal" key={name}>
            <button
              className={[a.gyro, a.faces === 63, a.level !== null, a.mag === 7][i] ? 'qpass' : ''}
              disabled={!!busy}
              onClick={() => collect(name)}
            >
              {busy === name ? '采集中…' : name + '校准'}
            </button>
            <p>
              {
                [
                  '水平放稳，等待采样。',
                  '每放好一面点一次。已采集 ' +
                    faces.filter((_, i) => a.faces & (1 << i)).length +
                    ' / 6',
                  '返回水平朝上，确认桌面没有倾斜。',
                  '选修。模拟外置罗盘，分别水平、左侧、机头朝下旋转。已完成 ' +
                    [1, 2, 4].filter((n) => a.mag & n).length +
                    ' / 3',
                ][i]
              }
            </p>
            {i === 2 && (
              <label>
                桌面倾角 {tilt}°{' '}
                <input
                  type="range"
                  aria-label="桌面倾角"
                  value={tilt}
                  min={-10}
                  max={10}
                  disabled={!!busy}
                  onChange={(e) => slope(+e.target.value)}
                />
              </label>
            )}
          </div>
        ))}
        {completeCal(c) && <Next go={go} page="遥控器" />}
      </Box5>
    </div>
  )
}

export function Sticks({
  v,
  change,
  flight = false,
}: {
  v: number[]
  change: (a: number[]) => void
  flight?: boolean
}) {
  return (
    <div className="qsticks">
      {[
        [3, 2],
        [0, 1],
      ].map(([x, y], i) => {
        function move(e: React.PointerEvent<HTMLDivElement>) {
          const rect = e.currentTarget.getBoundingClientRect()
          const a = v.slice()
          a[x] = clamp(((e.clientX - rect.left) / rect.width) * 2.36 - 1.18)
          a[y] = clamp(1.18 - ((e.clientY - rect.top) / rect.height) * 2.36)
          change(a)
        }
        function release() {
          const a = v.slice()
          a[x] = 0
          if (i || flight) a[y] = 0
          change(a)
        }
        return (
          <div key={i}>
            <div
              role="group"
              aria-label={i ? '右摇杆' : '左摇杆'}
              className="qstick"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                move(e)
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e)
              }}
              onPointerUp={release}
              onPointerCancel={release}
            >
              <i style={{ left: 50 + v[x] * 41 + '%', top: 50 - v[y] * 41 + '%' }} />
            </div>
            <small>{i ? '横滚 / 俯仰' : '偏航 / 油门'}</small>
          </div>
        )
      })}
    </div>
  )
}
export function Remote({ g }: { g: GroundProps }) {
  const { l, c, h, tell, set, wire, go } = g
  const [lo, low] = useState([1500, 1500, 1500, 1500]),
    [hi, high] = useState([1500, 1500, 1500, 1500])
  const [sampling, sample] = useState(false),
    [held, press] = useState(false),
    [cut, loss] = useState(false)
  const since = useRef(0),
    tap = useRef(0)
  const receiver = l.battery && h.idle.rx
  const signal = receiver && l.tx && c.sbus && c.bound && h.idle.rc
  const values = mapped(c, l.remote)
  const complete = four.every((i) => lo[i] <= 1150 && hi[i] >= 1850)
  const start = () => {
    if (!receiver || !l.tx) return tell('接收机需要电池供电，发射机也应打开。')
    since.current = performance.now()
    press(true)
  }
  function up() {
    if (!since.current) return
    const time = performance.now() - since.current
    since.current = 0
    press(false)
    if (time >= 1000) {
      set({ bound: true, rcTest: false }, '指示灯停止闪烁 · 已对频')
      return
    }
    if (!c.bound) return tell('请长按 ID SET 超过 1 秒再放开。')
    if (tap.current && performance.now() - tap.current < 1000) {
      tap.current = 0
      set({ sbus: !c.sbus, rcTest: false }, !c.sbus ? '已切换 SBUS 蓝紫灯' : '已切换 PPM 红灯')
    } else {
      tap.current = performance.now()
      tell('一秒内再短按一次切换协议。')
    }
  }
  function change(remote: number[]) {
    wire({ remote })
    if (sampling && signal) {
      low((prev) => prev.map((n, i) => Math.min(n, rawChannel(remote[i]))))
      high((prev) => prev.map((n, i) => Math.max(n, rawChannel(remote[i]))))
    }
  }
  function cutoff() {
    if (!signal || !c.channels.length) return tell('先完成对频和行程校准，再模拟关闭发射机。')
    wire({ tx: false })
    loss(true)
    tell('通道输入已中断，请观察通道条后恢复发射机。')
  }
  return (
    <div className="qcols">
      <Box5 title="RadioLink · 发射机与接收机">
        <div className="qrow">
          <button className={l.tx ? 'qpass' : ''} onClick={() => wire({ tx: !l.tx })}>
            <RadioTower />
            {l.tx ? '关闭遥控器' : '打开遥控器'}
          </button>
          {!l.battery && <button onClick={() => wire({ battery: true })}>接入模拟电池</button>}
        </div>
        <div className="qrx">
          <span>
            <b>R12DSM</b>　<i className={receiver && c.bound ? (c.sbus ? 'blue' : 'red') : ''} />{' '}
            {receiver ? (c.bound ? (c.sbus ? 'SBUS' : 'PPM') : '未对频') : '无电'}
          </span>
          <button
            aria-label="ID SET"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              start()
            }}
            onPointerCancel={() => {
              since.current = 0
              press(false)
            }}
            onPointerUp={up}
            onKeyDown={(e) => {
              if (e.key === ' ' && !e.repeat) start()
            }}
            onKeyUp={(e) => {
              if (e.key === ' ') up()
            }}
          >
            {held ? '松开确认' : 'ID SET'}
          </button>
        </div>
        <p>
          打开遥控器并接通模拟电池。按住 ID SET 超过 1 秒再松手。红灯为 PPM，1 秒内短按两次切到蓝紫色
          SBUS。
        </p>
        <Sticks v={l.remote} change={change} />
        <p>
          模式 2。开始后把两个摇杆分别拖到相对的两个角，覆盖每条通道的最大和最小值。然后回中，油门收低。
        </p>
        <div className="qrow">
          <button
            disabled={!signal}
            onClick={() => {
              low([1500, 1500, 1500, 1500])
              high([1500, 1500, 1500, 1500])
              sample(true)
            }}
          >
            {sampling ? '重新采集' : '开始行程校准'}
          </button>
          <button onClick={() => change(center())}>回中并收油</button>
          <button
            className="qpri"
            disabled={!signal || !sampling || !complete}
            onClick={() => {
              if (l.remote.some((n, i) => Math.abs(n - center()[i]) > 0.1))
                return tell('回中并收油后再保存。')
              set(
                {
                  channels: four.map((i) => ({
                    low: lo[i],
                    mid: i === 2 ? 1500 : rawChannel(l.remote[i]),
                    high: hi[i],
                    reverse: false,
                  })),
                  rcTest: false,
                },
                '行程已保存',
              )
              sample(false)
            }}
          >
            保存行程
          </button>
        </div>
      </Box5>
      <div>
        <Box5 title="通道监视器 · 映射">
          <p>
            {signal
              ? '已收到串行通道。核对推杆方向和微秒读数。'
              : c.bound && c.sbus && receiver && l.tx
                ? '检查 RS 至 FR 的实际连接及共地。'
                : '等待有效的遥控输入…'}
          </p>
          {four.map((i) => (
            <div className="qchannel" key={i}>
              <b>CH{i + 1}</b>
              <div className="qbar">
                <i style={{ width: signal ? 50 + l.remote[i] * 50 + '%' : '0%' }} />
              </div>
              <span>{signal ? rawChannel(l.remote[i]) + ' µs' : '无输入'}</span>
              <small>
                {sampling
                  ? lo[i] + ' – ' + hi[i]
                  : c.channels[i]
                    ? c.channels[i].low + ' – ' + c.channels[i].high
                    : '待采集'}
              </small>
            </div>
          ))}
          {axesRC.map((s, i) => {
            const k = rcNames[i],
              j = c.active[k] - 1
            return (
              <div className="qmaprow" key={s}>
                <b>{s}</b>
                <select
                  aria-label={s + '映射'}
                  value={j}
                  onChange={(e) =>
                    set(
                      program(c, { ...c.next, [k]: 1 + +e.target.value }),
                      s + '映射已修改，请重新检查失联',
                    )
                  }
                >
                  {four.map((a) => (
                    <option key={a} value={a}>
                      CH{a + 1}
                    </option>
                  ))}
                </select>
                <label>
                  <input
                    type="checkbox"
                    disabled={!c.channels[j]}
                    checked={c.channels[j]?.reverse || false}
                    onChange={() =>
                      set(
                        {
                          channels: c.channels.map((a, t) =>
                            t === j ? { ...a, reverse: !a.reverse } : a,
                          ),
                          rcTest: false,
                        },
                        '通道反向已修改',
                      )
                    }
                  />
                  反向
                </label>
                <output>{signal ? Math.round(values[i] * 100) + '%' : '—'}</output>
              </div>
            )
          })}
          <p>
            左杆上下应改变油门，左右改变偏航。右杆上下改变俯仰，左右改变横滚。更改通道后要重新试失联。
          </p>
          <div className="qrow">
            {!cut ? (
              <button disabled={!c.channels.length || !signal} onClick={cutoff}>
                模拟失联
              </button>
            ) : (
              <button
                className="qpri"
                onClick={() => {
                  if (!h.idle.rc || !receiver || !c.sbus) return tell('检查供电和协议。')
                  wire({ tx: true, remote: center() })
                  loss(false)
                  set({ rcTest: true }, '输入消失及恢复已记录')
                }}
              >
                恢复发射机
              </button>
            )}
            {c.rcTest && <Check />}
          </div>
        </Box5>
        <Next go={go} page="飞行模式" />
      </div>
    </div>
  )
}
export function Modes({ g }: { g: GroundProps }) {
  const { c, set, h } = g
  return (
    <div className="qcols">
      <Box5 title="飞行模式">
        {modes.map((m, i) => (
          <button
            className={'qchoice ' + (c.mode === m ? 'on' : '')}
            key={m}
            onClick={() => set({ mode: m }, '模式已设置为' + m)}
          >
            <b>{m}</b>
            <small>
              {
                [
                  '摇杆控制姿态，油门回中保持目标高度。新手建议从这里开始。',
                  '直接控制推力。中杆推力由 MPC_THR_HOVER 决定。',
                  '用模拟视觉里程计闭环保持位置，摇杆控制平移。',
                ][i]
              }
            </small>
          </button>
        ))}
        <p>本地位置估计　{h.visual ? '视觉链路可用' : '不可用，检查相机、载板和串口'}</p>
        <Next go={g.go} page="执行器" />
      </Box5>
      <div>
        {['COM_RC_LOSS_T', 'NAV_RCL_ACT'].map((k) => (
          <ParamInput key={k} d={parameters.find((d) => d.key === k)!} c={c} set={set} />
        ))}
      </div>
    </div>
  )
}
export function Actuators({ g }: { g: GroundProps }) {
  const { l, p, h, c, set, tell, go, wire } = g
  const [safe, confirmSafe] = useState(false),
    [spin, motor] = useState(-1),
    [speed, slide] = useState([0, 0, 0, 0]),
    [report, show] = useState(''),
    [direction, turn] = useState(false)
  const timer = useRef(0)
  const enabled = safe && l.battery && !l.props.some(Boolean) && c.active.SYS_AUTOSTART === 4001
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!enabled) {
      motor(-1)
      slide([0, 0, 0, 0])
    }
  }, [enabled])
  function run(i: number, n: number) {
    if (!enabled) return
    clearTimeout(timer.current)
    slide(four.map((k) => (k === i ? n : 0)))
    if (n === 0) {
      motor(-1)
      return
    }
    const test = outcome(h, c, i)
    motor(test.arm)
    turn(test.ccw)
    const desc =
      'MAIN ' +
      (i + 1) +
      ' → ' +
      (test.arm < 0
        ? test.reason
        : 'M' +
          (test.arm + 1) +
          ' ' +
          arms[test.arm] +
          ' ' +
          (test.ccw ? 'CCW' : 'CW') +
          ' · ' +
          (test.match ? '匹配' : '与分配不符')) +
      '　' +
      h.load.bus
    show(desc)
    const mask = test.match ? c.tested | (1 << i) : c.tested & ~(1 << i)
    if (mask !== c.tested) set({ tested: mask }, desc)
    timer.current = window.setTimeout(() => {
      motor(-1)
      slide([0, 0, 0, 0])
    }, 1350)
  }
  return (
    <div className="qcols">
      <Box5 title="执行器 · 无桨电机测试">
        <div className="qmodel">
          <AirView
            rig={p.rig}
            host={{
              parts: p.parts,
              yaw: p.yaw,
              spin,
              spinSpeed: Math.max(...speed) * 0.0012,
              ccw: direction,
              solid: true,
              shake: spin >= 0 ? Math.max(...speed) * 0.07 : 0,
            }}
          />
        </div>
        <p className="qWarning">
          <TriangleAlert /> 只在模拟无桨台架测试。滑块松开后自动回零。
        </p>
        <label>
          <input
            type="checkbox"
            aria-label="确认无桨"
            checked={safe}
            onChange={(e) => confirmSafe(e.target.checked)}
          />
          已确认拆下全部桨叶，台架固定
        </label>
        {!l.battery && <button onClick={() => wire({ battery: true })}>接入模拟电池</button>}
        <p>{report || '缓慢拖动每路滑块，或逐个点动。观察实际机位和旋向。'}</p>
        <Quad spin={spin} />
      </Box5>
      <Box5 title="MAIN · 输出分配">
        {outputs.map((k, i) => (
          <div key={k} className="qout">
            <div className="qrow">
              <b>MAIN {i + 1}</b>
              <select
                aria-label={'输出 ' + (i + 1)}
                value={c.active[k]}
                disabled={spin >= 0}
                onChange={(e) => {
                  set(program(c, { ...c.next, [k]: +e.target.value }), '输出已改，请重新点测四路')
                  show('')
                }}
              >
                {four.map((j) => (
                  <option key={j} value={101 + j}>
                    M{j + 1} · {arms[j]}
                  </option>
                ))}
              </select>
              {c.tested & (1 << i) ? <Check /> : null}
            </div>
            <div className="qrow">
              <input
                type="range"
                min={0}
                max={25}
                aria-label={'测试滑块 ' + (i + 1)}
                value={speed[i]}
                disabled={!enabled}
                onChange={(e) => run(i, +e.target.value)}
                onPointerUp={() => run(i, 0)}
                onPointerCancel={() => run(i, 0)}
              />
              <output>{speed[i]}%</output>
              <button disabled={!enabled} onClick={() => run(i, 12)}>
                点动 {i + 1}
              </button>
            </div>
          </div>
        ))}
        {c.active.SYS_AUTOSTART !== 4001 && <p>请先配置机架。</p>}
        <p>
          若机位不符，将 MAIN 输出分配到它实际驱动的电机。若旋向异常，断供回工坊查三相线。换线后重新检测。
        </p>
        <button
          onClick={() => {
            tell('已断供')
            go('整机工坊')
          }}
        >
          去工坊返修
        </button>
        <Next go={go} page="飞行检查" />
      </Box5>
    </div>
  )
}
