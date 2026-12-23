import { useState, useEffect, useRef } from 'react'
import { Download, Upload, ArrowRight, Check } from 'lucide-react'
import { api, type BuildSpec } from './bridge'
import { Box5 } from './Setup'

type Lesson = { title: string; group: number; t: number; ask: string; evidence: string; fix: string }
type Report = {
  name: string
  duration: number
  anchors: Record<string, number>
  corrupt: boolean
  version: string
  dropouts: number
  topics: Record<string, number>
  sources: Record<string, string>
  times: number[]
  series: Record<string, (number | null)[]>
  params: Record<string, number>
  charts: [string, string[]][]
  steps: Lesson[]
  events: { t: number; text: string }[]
  spec?: BuildSpec
}
const colors = ['#5adcf5', '#ffb867', '#7deab4', '#fc829f', '#caa3ff']
const names: Record<string, string> = {
  height: '估计',
  speed: '估计',
  speedSP: '目标',
  speedTrue: '真值',
  target: '目标',
  truth: '真值',
  roll: '横滚',
  rollSP: '指令',
  rollTrue: '真值',
  pitch: '俯仰',
  pitchSP: '指令',
  pitchTrue: '真值',
  ready: '自检',
  armed: '解锁状态',
  failsafe: '保护',
  vibe: '加速度',
  gyro: '角速度',
  accZ: '比力 Z',
  rc: '有效',
  signal: '失联',
  stick: '横滚杆',
  throttle: '油门杆',
  volts: '电压',
  amps: '电流',
  rawRC: 'CH1',
  rawT: 'CH3',
}
const locate = (r: Report, t: number) =>
  Math.min(
    r.times.length - 1,
    Math.max(0, Math.round((t / Math.max(0.001, r.duration)) * (r.times.length - 1))),
  )
export function ULogs({
  logs,
  online,
  initial,
  tell,
}: {
  logs: string[]
  online: boolean
  initial?: string
  tell: (s: string) => void
}) {
  const [r, load] = useState<Report>(),
    [ref, compare] = useState<Report>(),
    [busy, wait] = useState(false)
  const [align, setAlign] = useState('start')
  const [step, learn] = useState(0),
    [group, show] = useState(7),
    [idx, pick] = useState(0),
    [answer, reveal] = useState(false)
  const [note, type] = useState(''),
    [recorded, mark] = useState(false)
  const input = useRef<HTMLInputElement>(null),
    init = useRef(false),
    seq = useRef(0)
  async function read(value: string | File, isRef = false) {
    setAlign('start')
    if (!value) {
      compare(undefined)
      return
    }
    const request = ++seq.current
    wait(true)
    try {
      const d =
        typeof value === 'string'
          ? await api<Report>('read', { name: value })
          : await api<Report>('import', value)
      if (request !== seq.current) return
      if (isRef) compare(d)
      else {
        load(d)
        compare(undefined)
        go(0, d)
      }
    } catch (e) {
      tell((e as Error).message)
    } finally {
      if (seq.current === request) wait(false)
    }
  }
  useEffect(() => {
    if (online && !init.current && (initial || logs.length)) {
      init.current = true
      read(initial || logs[0])
    }
  }, [online, initial, logs.length])
  function go(i: number, d: Report) {
    learn(i)
    show(d.steps[i].group)
    pick(locate(d, d.steps[i].t))
    reveal(false)
    try {
      const n = localStorage.getItem('six-note:' + d.name + ':' + i) || ''
      type(n)
      mark(!!n)
    } catch {
      type('')
      mark(false)
    }
  }
  async function save() {
    if (!r) return
    try {
      const data = await api<Blob>('download', { name: r.name })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(data)
      a.download = r.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    } catch (e) {
      tell((e as Error).message)
    }
  }
  const lesson = r?.steps[step]
  const keys = r?.charts[group][1] || []
  const range = [r, ref].flatMap((d) =>
    keys.flatMap((k) => (d?.series[k] || []).filter((v): v is number => v !== null)),
  )
  const low = Math.min(...range, 0),
    high = Math.max(...range, 0)
  const span = high - low || 1
  const duration = Math.max(0.001, r?.duration || 0)
  const shift = (r?.anchors[align] ?? 0) - (ref?.anchors[align] ?? 0)
  const refTime = (r?.times[idx] ?? 0) - shift
  const refIdx = ref && refTime >= 0 && refTime <= ref.duration ? locate(ref, refTime) : -1
  function path(d: Report, k: string) {
    const line = d.series[k] || []
    return line
      .map((v, i) =>
        v == null
          ? ''
          : (i && line[i - 1] != null ? 'L' : 'M') +
            (((d.times[i] + (d === ref ? shift : 0)) / duration) * 780).toFixed(1) +
            ' ' +
            (205 - ((v - low) * 188) / span).toFixed(1),
      )
      .join(' ')
  }
  return (
    <>
      <div className="sixLoad qrow">
        <select
          aria-label="机载日志"
          disabled={busy || !logs.length}
          value={r?.name || ''}
          onChange={(e) => read(e.target.value)}
        >
          <option value="" disabled>
            选择 .ulg 航次
          </option>
          {logs.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button disabled={busy || !online} onClick={() => input.current?.click()}>
          <Upload />
          导入 .ulg
        </button>
        <input
          type="file"
          hidden
          ref={input}
          accept=".ulg"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) {
              if (f.size > 128 * 1024 * 1024) return tell('单文件上限 128 MiB')
              read(f)
            }
          }}
        />
        <button disabled={!r || busy} onClick={save}>
          <Download />
          原始 ULog
        </button>
        <select
          aria-label="对照航次"
          value={ref?.name || ''}
          disabled={busy || !r}
          onChange={(e) => read(e.target.value, true)}
        >
          <option value="">不叠加对照</option>
          {logs
            .filter((n) => n !== r?.name)
            .map((n) => (
              <option key={n}>{n}</option>
            ))}
        </select>
        <small>{busy ? 'pyulog 正在读取…' : '仅在本机解析 · 导入文件保存在 .runtime/logs'}</small>
      </div>
      {r && lesson ? (
        <div className="sixReview">
          <div>
            <Box5 title="一步一步排查">
              {r.corrupt && <p className="qWarning">日志解析器检测到损坏，部分记录可能不完整。</p>}
              <div className="sixLessons">
                {r.steps.map((s, i) => (
                  <button className={step === i ? 'on' : ''} key={i} onClick={() => go(i, r)}>
                    {i + 1}　{s.title}
                  </button>
                ))}
              </div>
              <h3>{lesson.ask}</h3>
              <p>建议查看约 {lesson.t.toFixed(2)} s。先观察曲线并写下判断。</p>
              <textarea
                placeholder="我的观察和复测方法…"
                value={note}
                onChange={(e) => {
                  type(e.target.value)
                  mark(false)
                }}
              />
              <div className="qrow">
                <button
                  onClick={() => {
                    try {
                      localStorage.setItem('six-note:' + r.name + ':' + step, note)
                      mark(true)
                    } catch {
                      tell('无法保存本地笔记')
                    }
                  }}
                >
                  {recorded ? <Check /> : null}保存观察
                </button>
                <button className="qpri" onClick={() => reveal(!answer)}>
                  {answer ? '收起证据' : '核对证据'}
                </button>
              </div>
              {answer && (
                <div className="sixNote">
                  <b>{lesson.evidence}</b>
                  {ref && <p>对照航次　{ref.steps[step].evidence}</p>}
                  {step === 4 && r.spec?.issues?.length ? (
                    <p>当时的模型检查　{r.spec.issues.join('。')}</p>
                  ) : null}
                  <p>{lesson.fix}</p>
                </div>
              )}
              <button className="qnext" onClick={() => go((step + 1) % r.steps.length, r)}>
                {step === 5 ? '从头复习' : '下一项'}
                <ArrowRight />
              </button>
            </Box5>
            <Box5 title="采集概况">
              <p>
                {r.duration.toFixed(2)} 秒　·　{Object.keys(r.topics).length} 个相关话题　·　{r.dropouts}{' '}
                段丢失
              </p>
              <code>PX4　{r.version}</code>
              {r.spec && (
                <p>
                  {r.spec.from} · {r.spec.lines} 根线 · 安装 {r.spec.yaw}° · 视觉{' '}
                  {r.spec.vision ? '有' : '无'}
                </p>
              )}
              <details>
                <summary>查看话题和样本数</summary>
                {Object.entries(r.topics).map(([k, v]) => (
                  <div className="qstat" key={k}>
                    <code>{k}</code>
                    {v}
                  </div>
                ))}
              </details>
            </Box5>
          </div>
          <div>
            <Box5 title="时间轴 · uORB">
              <div className="qrow">
                {r.charts.map(([title], i) => (
                  <button className={group === i ? 'on' : ''} key={i} onClick={() => show(i)}>
                    {title.split(' ·')[0]}
                  </button>
                ))}
              </div>
              {ref && (
                <div className="qrow">
                  <label>
                    两次航次按{' '}
                    <select
                      aria-label="对齐事件"
                      value={align}
                      onChange={(e) => setAlign(e.target.value)}
                    >
                      {Object.entries({
                        start: '记录起点',
                        arm: '首次解锁',
                        land: '首次接受降落指令',
                      }).map(([k, label]) => (
                        <option
                          key={k}
                          value={k}
                          disabled={r.anchors[k] == null || ref.anchors[k] == null}
                        >
                          {label}
                        </option>
                      ))}
                    </select>{' '}
                    对齐
                  </label>
                  <small>
                    虚线对应对照航次 {refIdx < 0 ? '范围外' : ref.times[refIdx].toFixed(2) + ' s'}
                  </small>
                </div>
              )}
              <div className="sixLegend">
                {keys.map((k, i) => (
                  <span style={{ color: colors[i] }} key={k}>
                    {names[k] || k}　{r.series[k]?.[idx]?.toFixed(3) ?? '—'}
                    {ref && ' / ' + (ref.series[k]?.[refIdx]?.toFixed(3) ?? '—')}
                  </span>
                ))}
              </div>
              {range.length ? (
                <svg
                  className="sixPlot"
                  viewBox="0 0 780 220"
                  preserveAspectRatio="none"
                  onClick={(e) => {
                    const b = e.currentTarget.getBoundingClientRect()
                    pick(locate(r, (duration * (e.clientX - b.left)) / b.width))
                  }}
                >
                  {[17, 64, 111, 158, 205].map((y) => (
                    <path key={y} d={'M0 ' + y + 'H780'} stroke="#355664" />
                  ))}
                  {[ref, r].map(
                    (d, j) =>
                      d &&
                      keys.map((k, i) => (
                        <path
                          key={k + j}
                          d={path(d, k)}
                          stroke={colors[i]}
                          fill="none"
                          strokeWidth={j ? 1.8 : 1.2}
                          opacity={j ? 1 : 0.6}
                          strokeDasharray={j ? '' : '4 3'}
                        />
                      )),
                  )}
                  <path stroke="#fff" d={'M' + (r.times[idx] / duration) * 780 + ' 0V220'} />
                </svg>
              ) : (
                <p className="qWarning">本航次没有这组记录。请检查日志配置，缺失数据不能按零解读。</p>
              )}
              <div className="qstat">
                <small>
                  {r.charts[group][0]}　·　纵轴 {low.toFixed(3)} 至 {high.toFixed(3)}
                </small>
                <b>
                  {r.times[idx].toFixed(2)} s / {duration.toFixed(2)} s
                </b>
              </div>
              <input
                type="range"
                aria-label="机载日志时刻"
                min={0}
                max={r.times.length - 1}
                value={idx}
                onChange={(e) => pick(+e.target.value)}
              />
              <div className="sixSources">
                {keys.map((k, i) => (
                  <code style={{ color: colors[i] }} key={k}>
                    {r.sources[k] || '未记录 ' + (names[k] || k)}
                  </code>
                ))}
              </div>
              <p>
                {ref && '时间轴以当前航次为准。图例中斜线右侧为对照读数。灰色选项表示缺少共同事件。'}
                点击曲线或事件可定位到邻近采样点，短暂尖峰可能未显示。
              </p>
            </Box5>
            <Box5 title="飞控事件和命令应答">
              <div className="sixTimeline">
                {r.events.length ? (
                  r.events.map((e, i) => (
                    <button key={i} onClick={() => pick(locate(r, e.t))}>
                      <code>{e.t.toFixed(2)} s</code>
                      {e.text}
                    </button>
                  ))
                ) : (
                  <p>没有记录到相关事件。</p>
                )}
              </div>
            </Box5>
            <Box5 title="初始参数 · 对照差异">
              {Object.entries(r.params).map(([k, v]) => (
                <div className="qstat" key={k}>
                  <code>{k}</code>
                  <span>{Number(v.toFixed(4))}</span>
                  {ref && ref.params[k] !== v && (
                    <b className="qWarning">对照 {ref.params[k]?.toFixed(4) ?? '缺失'}</b>
                  )}
                </div>
              ))}
            </Box5>
          </div>
        </div>
      ) : (
        <Box5 title="先录制一次，或导入已有日志">
          <p>
            从本地联调页启动软件飞控，结束演练后点击「停止并保存 ULog」。也可以选择电脑里的 PX4 二进制
            .ulg。不要上传包含私人位置的日志到公开仓库。
          </p>
        </Box5>
      )}
    </>
  )
}
