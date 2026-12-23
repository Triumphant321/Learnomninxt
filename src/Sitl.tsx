import { useState, useEffect, useRef } from 'react'
import { Activity, CircleStop, PlaneTakeoff, Monitor, Network, BookOpen, ShieldCheck } from 'lucide-react'
import { baseline } from './dynamics'
import { Box5, Sticks, Quad, type GroundProps } from './Setup'
import { Hangar } from './Hangar'
import { Horizon } from './Fly'
import { api, buildSpec, key, type BuildSpec } from './bridge'
import { ULogs } from './ULogs'
import './sitl.css'

type State = {
  state: string
  error?: string
  active: boolean
  t: number
  controls: number
  px4: boolean
  qgc: boolean
  qgcPackets: number
  requests: number
  paramCount: number
  armed: boolean
  prearm: boolean
  radio: boolean
  log: string
  logs: string[]
  height?: number
  peak: number
  mode: number
  auto: number
  messages: string[]
  x: number
  y: number
  z: number
  speed: number
  vz: number
  roll: number
  pitch: number
  yaw: number
  motors: number[]
  outputs: number[]
  acc: number[]
  estimate?: number[]
  spec: BuildSpec
}
const fmt = (v?: number) => (v == null ? '—' : v.toFixed(2))
const home = [0, 0, -1, 0]
export function Sitl({
  g,
  demo,
  running,
  run,
  toggle,
}: {
  g: GroundProps
  demo: boolean
  running: boolean
  run: (active: boolean) => void
  toggle: () => void
}) {
  const [state, set] = useState<State>(),
    [fault, report] = useState(''),
    [studio, open] = useState(false),
    [cam, view] = useState(0)
  const [stick, move] = useState(home),
    [props, fit] = useState(g.l.props.map((x, i) => x || (i < 2 ? 1 : -1)))
  const [busy, wait] = useState(false)
  const live = !!state?.active
  const { p, c, h, tell } = g
  const { blocks, issues, spec } = buildSpec(p, c, h, props, demo)
  const latest = useRef(stick)
  latest.current = stick
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!key) return
    let out = false,
      id = 0
    async function poll() {
      let delay = 900
      try {
        const d = await api<State>('state')
        if (out) return
        set(d)
        run(d.active)
        report('')
        delay = d.active ? 80 : 650
      } catch (e) {
        if (!out) {
          report((e as Error).message + ' · 检查启动窗口或重新启动 Start-SITL.cmd。')
          run(false)
        }
      }
      if (!out) id = window.setTimeout(poll, delay)
    }
    poll()
    return () => {
      out = true
      clearTimeout(id)
    }
  }, [])
  useEffect(() => {
    move(state?.armed ? [0, 0, 0, 0] : home)
  }, [state?.armed])
  useEffect(() => {
    if (!live) return
    const id = setInterval(() => {
      api('sticks', { values: latest.current }).catch(() => {})
    }, 105)
    const reset = () => move(state?.armed ? [0, 0, 0, 0] : home)
    window.addEventListener('blur', reset)
    return () => {
      clearInterval(id)
      window.removeEventListener('blur', reset)
    }
  }, [live, state?.armed])
  useEffect(() => {
    panel.current?.scrollTo(0, 0)
  }, [studio])
  async function send(action: string, data?: unknown) {
    wait(true)
    try {
      await api(action, data)
      if (action === 'start') run(true)
      if (action === 'qgc') tell('已请求启动桌面 QGroundControl。等待 UDP 心跳。')
    } catch (e) {
      tell((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const active = state?.active && state.spec ? state.spec : spec
  const current = {
    ...baseline(),
    ...state,
    m1: state?.motors?.[0] ?? 0,
    m2: state?.motors?.[1] ?? 0,
    m3: state?.motors?.[2] ?? 0,
    m4: state?.motors?.[3] ?? 0,
  }
  const mode =
    state?.mode === 4
      ? ({ 2: '自动起飞', 3: '保持', 4: '任务', 5: '返航', 6: '降落' } as Record<number, string>)[
          state.auto
        ] || '自动'
      : state?.mode === 3
        ? '定点'
        : state?.mode
          ? '模式 ' + state.mode
          : '等待'
  const online = !!state && !fault
  return (
    <div className="qview six" ref={panel}>
      <div className="sixHead">
        <div>
          <small>STEREOLAB　 /　 06　·　SOFTWARE IN THE LOOP</small>
          <h2>{studio ? 'ULog 排故教室' : 'PX4 真飞控联调'}</h2>
        </div>
        <div className="qrow">
          <button className={!studio ? 'on' : ''} onClick={() => open(false)}>
            <Network />
            本地联调
          </button>
          <button className={studio ? 'on' : ''} disabled={live} onClick={() => open(true)}>
            <BookOpen />
            ULog 诊断
          </button>
        </div>
      </div>
      {(!key || fault) && (
        <div className="sixNote">
          <b>{fault || '需要启动本地联调服务'}</b>
          <p>
            双击项目根目录的
            Start-SITL.cmd，保留控制台窗口，使用它打开的页面。首次初始化需要联网。若浏览器提示，请允许访问本机网络。离线课程和第五版模拟飞行可独立使用。
          </p>
        </div>
      )}
      {studio ? (
        <ULogs logs={state?.logs || []} online={online} initial={state?.log} tell={tell} />
      ) : (
        <>
          <div className="sixSteps">
            {['本地服务', 'PX4 心跳', '执行器闭环', 'QGC 桌面', '解锁自检'].map((s, i) => (
              <div
                key={s}
                className={
                  [
                    online,
                    live && state?.px4,
                    live && state?.controls,
                    live && state?.qgc,
                    live && state?.prearm,
                  ][i]
                    ? 'linked'
                    : ''
                }
              >
                <i />
                {s}
                <b>
                  {
                    [
                      online ? '127.0.0.1' : '待配对',
                      live && state?.px4 ? '1.18.0' : '等待',
                      live && state?.controls ? state.controls + ' 帧' : 'TCP 4560',
                      live && state?.qgc ? state.qgcPackets + ' 包' : 'UDP 14550',
                      live && state?.prearm ? '通过' : '待确认',
                    ][i]
                  }
                </b>
              </div>
            ))}
          </div>
          <div className="sixGrid">
            <div>
              <div className="sixScene">
                <Hangar
                  p={p}
                  propellers={active.props}
                  data={current}
                  view={cam}
                  running={!!state?.armed && live}
                />
                <div className="qcam">
                  {['跟随', '俯视', '机载', '远景'].map((s, i) => (
                    <button key={s} className={cam === i ? 'on' : ''} onClick={() => view(i)}>
                      {s}
                    </button>
                  ))}
                </div>
                <div className="qhud">
                  <Horizon s={current} />
                </div>
                <div className="sixFlag">
                  {live
                    ? state?.armed
                      ? '已解锁 · ' + mode
                      : state?.state
                    : '训练场 01　·　' + (demo ? '独立样机' : '我的飞机')}
                  {'　'}
                  {fmt(state?.t)} s
                </div>
              </div>
              <div className="sixRead">
                {['模型真值高度', 'PX4 估高', '横滚角', '估计横滚', 'IMU 比力 Z'].map((name, i) => (
                  <span key={i}>
                    {name}
                    <b>
                      {fmt(
                        [state?.z, state?.height, state?.roll, state?.estimate?.[0], state?.acc?.[2]][i],
                      )}
                      {[' m', ' m', '°', '°', ' m/s²'][i]}
                    </b>
                  </span>
                ))}
              </div>
              <Box5 title="飞控消息 · STATUSTEXT">
                <div className="sixEvents">
                  {state?.messages?.length ? (
                    state.messages
                      .slice(-8)
                      .reverse()
                      .map((e, i) => <code key={i}>{e}</code>)
                  ) : (
                    <p>启动后等待 PX4 的自检信息。短暂的 no heading reference 可能随估计器初始化消失。</p>
                  )}
                </div>
                {state?.paramCount && (
                  <p>
                    飞控报告 {state.paramCount} 个参数　·　QGC 参数请求 {state.requests} 次
                  </p>
                )}
              </Box5>
            </div>
            <div>
              {state?.error && <p className="qWarning">{state.error}</p>}
              {state?.log && !live && (
                <Box5 title="刚刚保存的机载日志">
                  <p>
                    {state.log}　·　高度峰值 {fmt(state.peak)} m
                  </p>
                  <button className="qpri" onClick={() => open(true)}>
                    从本次 ULog 排查
                  </button>
                </Box5>
              )}
              <Box5 title={live ? '当前航次 · 执行器与遥控' : '启动清单 · 同一架飞机'}>
                {!live ? (
                  <>
                    <div className="sixCounts">
                      {p.parts.length} 个部件　/　{p.rig.screws.length} 颗螺钉　/　{p.rig.lines.length}{' '}
                      根线
                    </div>
                    {blocks.length > 0 ? (
                      <>
                        <p className="qWarning">{blocks.join('。')}</p>
                        <div className="qrow">
                          <button onClick={() => g.go('装配工位')}>继续装配</button>
                          {!demo && <button onClick={toggle}>先用样机练习</button>}
                        </div>
                      </>
                    ) : (
                      <>
                        <p>
                          {c.firmware
                            ? '将使用设置页中已生效的参数、方向和通道校准。'
                            : '当前没有教学固件记录。首次联调采用默认通道、SBUS、6S 和教学增益，可先在设置页校准。'}
                        </p>
                        <details>
                          <summary>模拟桨型 · 点击机位切换 CW / CCW</summary>
                          <Quad
                            props={props}
                            select={(i) => fit(props.map((x, j) => (i === j ? -x : x)))}
                          />
                        </details>
                        {issues.length > 0 && <p className="qWarning">{issues.join('。')}</p>}
                      </>
                    )}
                    <p>① 断开实物飞控和数传，仅在本机演练。先启动 PX4，再打开桌面 QGC，等待自检。</p>
                  </>
                ) : null}
                <div className="qrow">
                  {!live && (
                    <button
                      className="qpri"
                      disabled={busy || running || !online || !!blocks.length}
                      onClick={() => send('start', spec)}
                    >
                      <Activity />
                      启动 PX4 SITL
                    </button>
                  )}
                  <button disabled={!online || busy} onClick={() => send('qgc')}>
                    <Monitor />
                    打开 QGroundControl
                  </button>
                </div>
                {live && state && (
                  <>
                    <p>
                      ② 在桌面 QGC
                      核对机型和参数。也可用下方按钮向当前仿真请求起飞和降落。等下降并自动上锁后再保存。切换窗口不暂停。
                    </p>
                    <div className="qrow">
                      <button
                        className="qpri"
                        disabled={!state.prearm || state.armed || busy}
                        onClick={() => send('takeoff')}
                      >
                        <PlaneTakeoff />
                        请求起飞 2 m
                      </button>
                      <button disabled={!state.armed || busy} onClick={() => send('position')}>
                        切定点
                      </button>
                      <button disabled={!state.armed || busy} onClick={() => send('land')}>
                        请求降落
                      </button>
                    </div>
                    <div className="sixBars">
                      {state.outputs?.map((x, i) => (
                        <span key={i}>
                          OUT {i + 1}
                          <b>{Math.round(x * 100)}%</b>
                        </span>
                      ))}
                    </div>
                    <Sticks flight v={stick} change={move} />
                    <p>
                      定点模式下推杆。左杆升降与偏航，右杆平移。松手回中。
                      {active.receiver ? '' : '当前接收机无输出。'}
                    </p>
                    <div className="qrow">
                      <button
                        disabled={!active.receiver}
                        onClick={() => send('radio', { on: !state.radio })}
                      >
                        {state.radio ? '切断模拟遥控' : '恢复模拟遥控'}
                      </button>
                      <button
                        className="qstop"
                        disabled={busy}
                        onClick={() => {
                          if (!state.armed || confirm('当前仍在飞行，确定终止本次软件仿真并保存日志？'))
                            send('stop')
                        }}
                      >
                        <CircleStop />
                        停止并保存 ULog
                      </button>
                    </div>
                  </>
                )}
              </Box5>
              <Box5 title="模型输入 · 接线与传感器">
                {active.mapping.map((m, i) => (
                  <div className="qstat" key={i}>
                    MAIN {i + 1}
                    <b>
                      {m < 0
                        ? '无有效动力'
                        : 'M' +
                          (m + 1) +
                          '　' +
                          (active.direction[m] === (m < 2 ? 1 : -1) ? 'CCW' : 'CW') +
                          '　系数 ' +
                          fmt(active.gain[m])}
                    </b>
                  </div>
                ))}
                <p>
                  飞控安装 {active.yaw}°　·　水平偏差 {active.level}°　·　振动指数 {active.vibe}　·　视觉{' '}
                  {active.vision ? '有' : '无'}
                </p>
                <details>
                  <summary>
                    <ShieldCheck size={14} /> 查看送入仿真的参数
                  </summary>
                  <p>
                    每次启动新建临时 PX4 实例。机型固定为 10016，QGC
                    中另改的值只对本次有效，日志保留变化。
                  </p>
                  {Object.entries(active.params).map(([k, v]) => (
                    <div className="qstat" key={k}>
                      <code>{k}</code>
                      {v}
                    </div>
                  ))}
                </details>
              </Box5>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
