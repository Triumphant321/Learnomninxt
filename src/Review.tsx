import { useEffect, useRef, useState } from 'react'
import { Download, Upload, Play, Pause } from 'lucide-react'
import { fields, validLog, type Sample, type FlightLog } from './dynamics'
import { Hangar } from './Hangar'
import { Track } from './Fly'
import { Box5, download, type GroundProps } from './Setup'
type Line = [keyof Sample, string]
const chartGroups: Record<string, Line[]> = {
  '高度 · m': [
    ['spZ', '目标'],
    ['z', '高度'],
    ['vz', '垂速 m/s'],
  ],
  '横滚 · °': [
    ['spR', '目标'],
    ['roll', '实际'],
  ],
  '俯仰 · °': [
    ['spP', '目标'],
    ['pitch', '实际'],
  ],
  '航向 · °': [
    ['spYaw', '目标'],
    ['yaw', '实际'],
  ],
  位移和风速: [
    ['x', '东 m'],
    ['y', '北 m'],
    ['speed', '地速 m/s'],
    ['wind', '横风 m/s'],
  ],
  '输出 · 0–1': [
    ['m1', 'M1'],
    ['m2', 'M2'],
    ['m3', 'M3'],
    ['m4', 'M4'],
  ],
  供电与振动: [
    ['volts', '母线 V'],
    ['amps', '电流 A'],
    ['vibe', '振动指数'],
  ],
  遥控杆量与链路: [
    ['stickR', '横滚'],
    ['stickP', '俯仰'],
    ['stickT', '油门'],
    ['stickY', '偏航'],
    ['rc', 'RC'],
    ['vision', '视觉'],
  ],
}
const colors = ['#50d5f1', '#ffac5e', '#77edbc', '#ff7992', '#cdabff', '#fbef71']
const closest = (ss: Sample[], t: number) =>
  ss.reduce((best, s, i) => (Math.abs(s.t - t) < Math.abs(ss[best].t - t) ? i : best), 0)
function Plot({
  log,
  group,
  index,
  pick,
  other,
}: {
  log: FlightLog
  group: string
  index: number
  pick: (i: number) => void
  other?: FlightLog
}) {
  const a = log.samples,
    s = a[index],
    lines = chartGroups[group]
  const all = [...a, ...(other?.samples || [])].flatMap((sample) => lines.map(([k]) => sample[k]))
  const min = Math.min(0, ...all),
    max = Math.max(0.1, ...all),
    span = max - min || 1
  const width = Math.max(0.2, a.at(-1)!.t, other?.samples.at(-1)?.t || 0)
  const x = (t: number) => (t * 600) / width
  return (
    <div className="qplot">
      <div className="qrow">
        <b>{group}</b>
        {lines.map(([key, n], i) => (
          <span key={key} style={{ color: colors[i] }}>
            {n} {s[key].toFixed(2)}
          </span>
        ))}
      </div>
      <svg
        viewBox="0 0 600 100"
        preserveAspectRatio="none"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          pick(closest(a, ((e.clientX - r.left) / r.width) * width))
        }}
      >
        {[10, 30, 50, 70, 90].map((y) => (
          <path key={y} d={'M0 ' + y + 'H600'} stroke="#34515c" />
        ))}
        {log.events
          .filter((e) => e.level)
          .map((e, i) => (
            <path key={i} d={'M' + x(e.t) + ' 0V100'} stroke="#bd6a52" strokeDasharray="2 3" />
          ))}
        {[other, log].map(
          (trace, j) =>
            trace &&
            lines.map(([k], i) => (
              <polyline
                key={j + k}
                points={trace.samples
                  .map((s) => x(s.t) + ',' + (90 - ((s[k] - min) / span) * 80))
                  .join(' ')}
                fill="none"
                stroke={colors[i]}
                strokeWidth={j ? 1.65 : 1.3}
                strokeDasharray={j ? '' : '4 3'}
                opacity={j ? 1 : 0.55}
              />
            )),
        )}
        <path d={'M' + x(s.t) + ' 0V100'} stroke="#fff" />
      </svg>
      <small>
        0 s　　　范围 {min.toFixed(2)} — {max.toFixed(2)}　　　{width.toFixed(2)} s
      </small>
    </div>
  )
}
function tips(l: FlightLog) {
  const out: string[] = [],
    r = l.rig,
    v = l.params
  if (r.props.some((n, i) => n !== (i < 2 ? 1 : -1)))
    out.push('桨型和旋向不匹配。对照最先饱和的输出，回到飞行检查核实安装位置。')
  if (r.yaw !== v.SENS_BOARD_ROT * 45)
    out.push('安装偏转与飞控方向补偿不一致。检查 SENS_BOARD_ROT 和重启后的校准。')
  if (Math.abs(r.level) > 1) out.push('水平基准存在偏差。把机体放平，再对照零杆量下的实际横滚。')
  if (r.vibe >= 17 || Math.min(...r.torque) < 90)
    out.push('检查减震件与低预紧力孔位。对照振动曲线和同一时刻的电机输出差。')
  if (l.events.some((e) => e.msg.includes('受振')))
    out.push('振动后出现线材故障。按事件中记录的线号，在工坊断供比较静态与受力读数。')
  if (l.events.some((e) => e.msg.includes('RC LOSS')))
    out.push('结合遥控输入下降沿核对 COM_RC_LOSS_T 和 NAV_RCL_ACT。')
  if (v.MC_ROLL_P !== 6.5 || v.MC_PITCH_P !== 6.5)
    out.push('姿态增益改过。检查指令与实测之间的延迟及峰值，单独恢复一个参数后再飞一次。')
  if (v.MPC_THR_HOVER !== 0.5) out.push('悬停推力与样机初值不同。比较中杆时的高度变化。')
  if (l.samples.some((s) => s.volts < 19.4))
    out.push('电压偏低。比较高电流时的压降，检查主电接头和磨损。')
  return out.length
    ? out
    : ['未识别到典型故障。先找首个异常事件，比较那一刻的指令、姿态、输出和电压，再回看此前两秒。']
}
export function Review({ g }: { g: GroundProps }) {
  const { c, set, tell } = g,
    [which, choose] = useState(0),
    [compare, other] = useState(-1),
    [index, seek] = useState(0),
    [playing, play] = useState(false),
    [rate, speed] = useState(1)
  const [map, switchMap] = useState(false),
    input = useRef<HTMLInputElement>(null)
  const log = c.logs[which],
    ref = c.logs[compare],
    s = log?.samples[index]
  function pick(i: number) {
    seek(i)
    play(false)
  }
  useEffect(() => {
    if (!playing || !log) return
    if (index >= log.samples.length - 1) {
      play(false)
      return
    }
    const t = setTimeout(
      () => seek((i) => Math.min(i + 1, log.samples.length - 1)),
      Math.max(15, ((log.samples[index + 1].t - s.t) * 1000) / rate),
    )
    return () => clearTimeout(t)
  }, [playing, index, rate, log])
  const list = c.logs.map((l, i) => (
    <option key={i} value={i}>
      {i + 1} · {new Date(l.started).toLocaleString()} · {l.result}
    </option>
  ))
  return (
    <div className="qview">
      <div className="qrow">
        <h2>飞行日志</h2>
        <select
          value={which}
          aria-label="主日志"
          onChange={(e) => {
            pick(0)
            choose(+e.target.value)
            other(-1)
          }}
        >
          {list}
        </select>
        <button onClick={() => input.current?.click()}>
          <Upload />
          导入模拟日志
        </button>
        <input
          type="file"
          hidden
          ref={input}
          accept=".json"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              if (f.size > 800000) throw Error()
              const doc = JSON.parse(await f.text())
              if (doc.type !== 'StereoLab-Flight' || !validLog(doc.log)) throw Error()
              pick(0)
              choose(0)
              other(-1)
              set({ logs: [doc.log, ...c.logs].slice(0, 5) }, '已导入日志')
            } catch {
              tell('仅支持 StereoLab 仿真 JSON 日志。')
            }
          }}
        />
        {log && (
          <>
            <button
              onClick={() =>
                download(
                  JSON.stringify({ type: 'StereoLab-Flight', log }),
                  'flight-' + Date.now() + '.json',
                )
              }
            >
              <Download />
              日志 JSON
            </button>
            <button
              onClick={() =>
                download(
                  [fields.join(','), ...log.samples.map((s) => fields.map((k) => s[k]).join(','))].join(
                    '\n',
                  ),
                  'flight-' + Date.now() + '.csv',
                )
              }
            >
              <Download />
              数据 CSV
            </button>
          </>
        )}
      </div>
      {!log ? (
        <div className="qblank">
          <h2>还没有飞行记录</h2>
          <p>上锁或结束仿真时保存。每架飞机保留最近五次，导出后可再导入。</p>
          <button className="qpri" onClick={() => g.go('飞行检查')}>
            去飞行检查
          </button>
        </div>
      ) : (
        <>
          <div className="qrow">
            对照日志
            <select value={compare} aria-label="对照日志" onChange={(e) => other(+e.target.value)}>
              <option value={-1}>无</option>
              {list.filter((_, i) => i !== which)}
            </select>
            <small>虚线为对照，同一解锁时刻对齐。点击任意曲线或事件同步定位。</small>
          </div>
          <div className="qreview">
            <div className="qreplay">
              <div className="qmovie">
                {map ? (
                  <Track s={s} plan={log.plan} trail={log.samples.slice(0, index + 1)} />
                ) : (
                  <Hangar
                    p={log.aircraft}
                    data={s}
                    view={0}
                    running={playing}
                    propellers={log.rig.props}
                  />
                )}
              </div>
              <div className="qrow">
                <button
                  onClick={() => {
                    if (index === log.samples.length - 1) seek(0)
                    play(!playing)
                  }}
                >
                  {playing ? <Pause /> : <Play />}
                  {playing ? '暂停' : '回放'}
                </button>
                <select aria-label="回放速率" value={rate} onChange={(e) => speed(+e.target.value)}>
                  {[0.25, 0.5, 1, 2, 4].map((r) => (
                    <option key={r} value={r}>
                      {r}×
                    </option>
                  ))}
                </select>
                <button onClick={() => switchMap(!map)}>{map ? '三维' : '轨迹'}</button>
                <b>{s.t.toFixed(2)} s</b>
              </div>
              <input
                type="range"
                aria-label="日志时间"
                min={0}
                max={log.samples.length - 1}
                value={index}
                onChange={(e) => pick(+e.target.value)}
              />
              <div className="qevents">
                {log.events.map((e, i) => (
                  <button
                    className={'severity' + e.level}
                    key={i}
                    onClick={() => pick(closest(log.samples, e.t))}
                  >
                    <code>{e.t.toFixed(2)}</code> {e.msg}
                  </button>
                ))}
              </div>
              <details>
                <summary>排查提示</summary>
                {tips(log).map((t) => (
                  <p key={t}>{t}</p>
                ))}
              </details>
            </div>
            <div>
              {Object.keys(chartGroups).map((group) => (
                <Plot key={group} log={log} group={group} index={index} pick={pick} other={ref} />
              ))}
              <Box5 title="飞行时配置">
                <p>
                  解锁时快照　{log.aircraft.parts.length} 件　/　{log.aircraft.rig.screws.length}{' '}
                  颗螺钉　/　{log.aircraft.rig.lines.length} 根线　/　{log.plan.length} 个航点
                </p>
                <p>
                  {log.mode}　·　安装 {log.rig.yaw}°　·　水平基准 {log.rig.level}°　·　最大磨损{' '}
                  {log.rig.wear.toFixed(1)}%　·　初始横风 {log.rig.wind} m/s
                </p>
                {Object.entries(log.params).map(([k, v]) => (
                  <div className="qrow" key={k}>
                    <code>{k}</code> {v}{' '}
                    {ref && ref.params[k] !== v && <b className="qWarning">对照 {ref.params[k]}</b>}
                  </div>
                ))}
              </Box5>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
