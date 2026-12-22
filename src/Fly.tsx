import { useEffect, useRef, useState } from 'react'
import { CircleStop, Play, Pause, ArrowUp, ArrowDown, Radio, LockOpen } from 'lucide-react'
import { center, checklist, type Point5 } from './avionics'
import { baseline, clamp, Flight, timestep, type Sample, type Action } from './dynamics'
import { Box5, Next, Sticks, type GroundProps } from './Setup'
import { oriented, installedSkins } from './RigView'
import { inspect } from './clearance'
import { Hangar } from './Hangar'
const fix = (x: number) => x.toFixed(2)
const xy = (x: number, y: number) => 50 + x * 5 + ',' + (50 - y * 5)
export function Track({
  s,
  plan,
  trail = [],
  pick,
}: {
  s: Sample
  plan: Point5[]
  trail?: Sample[]
  pick?: (x: number, y: number) => void
}) {
  const points = plan.map((p) => xy(p.x, p.y))
  return (
    <svg
      className="qtrack"
      aria-label="本地航线图"
      viewBox="0 0 100 100"
      onClick={(e) => {
        if (!pick) return
        const r = e.currentTarget.getBoundingClientRect()
        pick(
          Math.round(clamp(((e.clientX - r.left) / r.width) * 20 - 10, -8, 8) * 10) / 10,
          Math.round(clamp(10 - ((e.clientY - r.top) / r.height) * 20, -8, 8) * 10) / 10,
        )
      }}
    >
      <rect width={100} height={100} fill="#193541" />
      {Array.from({ length: 21 }, (_, i) => (
        <path
          key={i}
          stroke={i % 5 ? '#335360' : '#4e7481'}
          strokeWidth={0.19}
          d={'M' + i * 5 + ' 0v100M0 ' + i * 5 + 'h100'}
        />
      ))}
      <rect
        x={10}
        y={10}
        width={80}
        height={80}
        stroke="#c89750"
        strokeWidth={0.42}
        strokeDasharray="2,1"
        fill="none"
      />
      <circle cx={50} cy={50} r={3.6} stroke="white" strokeWidth={0.3} fill="#253054" />
      <text x={50} y={51.3} fontSize={4} fill="#fff" textAnchor="middle">
        H
      </text>
      <text x={50} y={6} fontSize={3.6} fill="#fff" textAnchor="middle">
        ▲ N
      </text>
      <text x={3} y={97} fontSize={3} fill="#add0df">
        1 m / 格
      </text>
      {!!points.length && (
        <polyline
          points={['50,50', ...points, '50,50'].join(' ')}
          stroke="#efd368"
          strokeWidth=".45"
          fill="none"
        />
      )}
      {plan.map((p, i) => (
        <g key={i} transform={'translate(' + xy(p.x, p.y) + ')'}>
          <circle r="2.5" fill="#ffc75a" />
          <text y={1} textAnchor="middle" fontSize={3}>
            {i + 1}
          </text>
        </g>
      ))}
      <polyline
        points={trail.map((v) => xy(v.x, v.y)).join(' ')}
        stroke="#7eefd9"
        strokeWidth=".62"
        fill="none"
      />
      {!pick && (
        <g transform={'translate(' + xy(s.x, s.y) + ') rotate(' + s.yaw + ')'}>
          <path d="M0 -4 L2.6 2 L0 1 L-2.6 2Z" fill="#fe6834" stroke="#fff" strokeWidth=".5" />
        </g>
      )}
    </svg>
  )
}
export function Plan({ g }: { g: GroundProps }) {
  const [points, change] = useState(g.c.plan),
    [z, setZ] = useState(1.5)
  return (
    <div className="qview qplan">
      <Box5 title="训练空域 · 俯视图">
        <Track
          s={baseline()}
          plan={points}
          pick={(x, y) => {
            if (points.length >= 10) return g.tell('训练航线最多十个点。')
            change([...points, { x, y, z }])
          }}
        />
      </Box5>
      <div>
        <Box5 title="计划 · 本地坐标">
          <p>
            点图添加航点。方格间距 1 米，右为东，上为北。起飞点为
            H，末点之后自动返航降落。定点和航线使用模拟视觉估计。
          </p>
          <label>
            新航点高度　{z.toFixed(1)} m
            <input
              type="range"
              aria-label="新航点高度"
              min={0.6}
              max={4}
              step={0.1}
              value={z}
              onChange={(e) => setZ(+e.target.value)}
            />
          </label>
          <div className="qrow">
            <button onClick={() => change(points.slice(0, -1))}>撤销航点</button>
            <button onClick={() => change([])}>清空航线</button>
          </div>
          {points.map((p, i) => (
            <div className="qrow" key={i}>
              <b>WP{i + 1}</b>
              <span>
                E {p.x}　N {p.y}　H {p.z} m
              </span>
              <button onClick={() => change(points.filter((_, j) => j !== i))}>移除</button>
            </div>
          ))}
          <button
            className="qpri"
            onClick={() => g.set({ plan: points }, '已上传 ' + points.length + ' 个航点至模拟飞控')}
          >
            上传到模拟飞控
          </button>
          <p>已保存 {g.c.plan.length} 个点。未上传的修改在离开页面时丢弃。</p>
          <Next go={g.go} page="飞行检查" />
        </Box5>
      </div>
    </div>
  )
}
export function Horizon({ s }: { s: Sample }) {
  return (
    <div className="qhorizon">
      <svg viewBox="-50 -50 100 100">
        <g transform={'rotate(' + -s.roll + ') translate(0 ' + -s.pitch * 1.4 + ')'}>
          <rect x="-140" y="-150" width="280" height="150" fill="#4188ba" />
          <rect x="-140" y="0" width="280" height="150" fill="#966d45" />
          {[-30, -20, -10, 0, 10, 20, 30].map((i) => (
            <g key={i}>
              <path
                d={'M' + (i ? -14 : -100) + ' ' + i * 1.4 + 'h' + (i ? 28 : 200)}
                stroke="#fff"
                strokeWidth="1"
              />
              {!!i && (
                <text x="16" y={i * 1.4 + 2} fill="#fff" fontSize="6">
                  {i}
                </text>
              )}
            </g>
          ))}
        </g>
        <path d="M-41 0h21l8 7M41 0h-21l-8 7M-4 0h8" stroke="#ffe562" strokeWidth="3.1" fill="none" />
        <path d="M0 -38L-4 -45H4Z" fill="#ffe562" />
      </svg>
    </div>
  )
}
export function Instruments({ s }: { s: Sample }) {
  return (
    <div className="qmeters">
      {[
        ['高度', fix(s.z), 'm'],
        ['垂速', fix(s.vz), 'm/s'],
        ['地速', fix(s.speed), 'm/s'],
        ['航向', String(Math.round((s.yaw + 360) % 360) % 360), '°'],
        ['电池', fix(s.volts), 'V'],
        ['电流', s.amps.toFixed(1), 'A'],
      ].map(([name, n, u]) => (
        <span key={name}>
          <small>{name}</small>
          <b>{n}</b> {u}
        </span>
      ))}
    </div>
  )
}

export function Fly({
  g,
  armed,
  update,
  finish,
}: {
  g: GroundProps
  armed: boolean
  update: (v: boolean) => void
  finish: (f: Flight) => void
}) {
  const { p, l, c, h, tell, go } = g
  const [view, look] = useState(0),
    [wind, gust] = useState(0),
    [height, altitude] = useState(1.5)
  const [paused, pause] = useState(false),
    [slide, unlock] = useState(0),
    [s, draw] = useState(baseline)
  const [action, change] = useState<Action>('待命'),
    [rc, radio] = useState(l.tx)
  const [axes, setAxes] = useState(l.remote)
  const current = useRef<Flight | null>(null),
    keys = useRef(new Set<string>()),
    inputs = useRef({ axes, wind, tx: rc })
  inputs.current = { axes, wind, tx: rc }
  const faults = checklist(c, h, l).filter((q) => !q.warn)
  const allowed = !faults.length
  const history = current.current?.log
  function arm() {
    if (!allowed || (current.current && !current.current.done)) return
    const pos = oriented(p.yaw)
    current.current = new Flight(
      p,
      pos,
      h,
      c,
      l.props,
      inspect(p.rig, pos, installedSkins(p), p.parts),
      wind,
    )
    change('待命')
    update(true)
    unlock(0)
    draw(baseline())
    setAxes(center())
    radio(true)
    pause(false)
  }
  function send(a: Action) {
    const f = current.current
    if (!f || f.done || paused) return
    if ((!inputs.current.tx || f.badLink) && a !== '降落')
      return tell('模拟遥控已中断。恢复发射机后再操作。')
    f.command(a, height)
    change(f.action)
    setAxes([0, 0, 0, 0])
  }
  function saveFlight(f: Flight) {
    draw({ ...f.s })
    update(false)
    change('结束')
    pause(false)
    setAxes(center())
    radio(true)
    finish(f)
  }
  useEffect(() => {
    if (!armed) return
    const down = (e: KeyboardEvent) => {
      if (
        !['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(
          e.code,
        )
      )
        return
      e.preventDefault()
      keys.current.add(e.code)
      if (current.current?.action !== '手动') send('手动')
    }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code)
    const blur = () => {
      keys.current.clear()
      pause(true)
    }
    const exit = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    window.addEventListener('beforeunload', exit)
    return () => {
      keys.current.clear()
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      window.removeEventListener('beforeunload', exit)
    }
  }, [armed, paused])
  useEffect(() => {
    if (!armed || paused) return
    let last = performance.now(),
      queue = 0,
      frame = 0
    const tick = (time: number) => {
      const f = current.current
      if (!f || f.done) return
      queue += Math.min(0.25, (time - last) / 1000)
      last = time
      const input = inputs.current,
        held = keys.current
      const k = (a: string, b: string) => Number(held.has(a)) - Number(held.has(b))
      const stick = [
        k('ArrowRight', 'ArrowLeft') * 0.5,
        k('ArrowUp', 'ArrowDown') * 0.5,
        k('KeyW', 'KeyS') * 0.55,
        k('KeyD', 'KeyA') * 0.6,
      ]
      while (queue >= timestep && !f.done) {
        f.tick({ ...input, axes: input.axes.map((v, i) => stick[i] || v) })
        queue -= timestep
      }
      if (f.done) {
        saveFlight(f)
        return
      }
      draw({ ...f.s })
      change(f.action)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [armed, paused])
  return (
    <div className="qfly">
      <div className="qscene">
        <Hangar p={p} data={s} view={view} propellers={l.props} running={armed && !paused} />
        <div className="qcam">
          {['跟随', '俯视', '机载', '远景'].map((n, i) => (
            <button key={i} className={view === i ? 'on' : ''} onClick={() => look(i)}>
              {n}
            </button>
          ))}
        </div>
        <div className="qhud">
          <Horizon s={s} />
          <small>
            R {s.roll.toFixed(1)}°　P {s.pitch.toFixed(1)}°
          </small>
        </div>
        <div className="qmapInset">
          <Track s={s} plan={c.plan} trail={history?.samples} />
        </div>
        <div className="qflag">{history?.events.at(-1)?.msg || '训练场 01 · 拖动环视 / 滚轮缩放'}</div>
        <Instruments s={s} />
      </div>
      <div className="qpilot">
        <div className="qrow">
          <b>{armed ? '已解锁 · ' + action : action === '结束' ? '已上锁' : '飞行准备'}</b>
          <code>{s.t.toFixed(1)} s</code>
        </div>
        <p>
          {c.mode}　·　
          {(armed ? rc && s.rc : l.tx && h.load.rc && c.sbus && c.bound && l.battery)
            ? 'RC 在线'
            : 'RC 已中断'}
          　·　余量 {s.charge.toFixed(0)}%
        </p>
        {!armed ? (
          <>
            {history && (
              <>
                <p>
                  {history.result} · 已记录 {history.samples.length} 帧
                </p>
                <Next go={go} page="分析" label="查看本次日志" />
              </>
            )}
            {!allowed ? (
              <>
                <p className="qWarning">{faults.length} 项解锁条件未满足</p>
                {faults.slice(0, 4).map((q) => (
                  <p key={q.label}>{q.label}</p>
                ))}
                <Next go={go} page="飞行检查" />
              </>
            ) : (
              <>
                <p>确认在模拟训练场，拖动滑块到最右侧解锁。15 秒内点起飞或切手动。鼠标松开时摇杆回中。</p>
                <label className="qslide">
                  <LockOpen />
                  滑动解锁
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={slide}
                    aria-label="滑动解锁"
                    onChange={(e) => {
                      unlock(+e.target.value)
                      if (+e.target.value === 100) arm()
                    }}
                    onPointerUp={() => unlock(0)}
                  />
                </label>
              </>
            )}
            <label>
              起飞目标 {height.toFixed(1)} m
              <input
                type="range"
                aria-label="起飞高度"
                value={height}
                step=".1"
                min={0.6}
                max={3}
                onChange={(e) => altitude(+e.target.value)}
              />
            </label>
            <p>
              自动起飞后切手动练习。定高模式下，左杆上下调高度，左右调航向。右杆控制前后左右。自动降落后打开日志。
            </p>
          </>
        ) : (
          <>
            <div className="qrow">
              <button
                className="qpri"
                disabled={paused || action !== '待命'}
                onClick={() => send('起飞')}
              >
                <ArrowUp />
                起飞 {height.toFixed(1)} m
              </button>
              <button disabled={paused} onClick={() => send('降落')}>
                <ArrowDown />
                降落
              </button>
            </div>
            <div className="qrow">
              {(['手动', '悬停', '返航', '航线'] as Action[]).map((a) => (
                <button
                  className={action === a ? 'on' : ''}
                  key={a}
                  disabled={paused || (a === '航线' && !c.plan.length)}
                  onClick={() => send(a)}
                >
                  {a}
                </button>
              ))}
            </div>
            <Sticks
              v={axes}
              change={(next) => {
                if (paused || !rc || !current.current) return
                if (current.current.action !== '手动') send('手动')
                setAxes(next)
              }}
              flight
            />
            <p>W / S 升降　A / D 偏航　方向键平移</p>
            <div className="qrow">
              <button onClick={() => pause(!paused)}>
                {paused ? <Play /> : <Pause />}
                {paused ? '继续' : '暂停'}
              </button>
              <button onClick={() => radio(!rc)}>
                <Radio />
                {rc ? '模拟断联' : '恢复遥控'}
              </button>
            </div>
            <button
              className="qstop"
              onClick={() => {
                const f = current.current!
                f.finish(f.airborne ? '演练中止' : '手动上锁', 1)
                saveFlight(f)
              }}
            >
              <CircleStop />
              结束仿真并保存
            </button>
          </>
        )}
        <label>
          横风　{wind.toFixed(1)} m/s
          <input
            type="range"
            min={-4}
            max={4}
            value={wind}
            step=".5"
            aria-label="横风"
            onChange={(e) => gust(+e.target.value)}
          />
        </label>
        <p>
          东 {fix(s.x)}　北 {fix(s.y)}　振动 {s.vibe.toFixed(1)}
        </p>
        {armed && (
          <div className="qlivebars">
            {[s.m1, s.m2, s.m3, s.m4].map((n, i) => (
              <div key={i}>
                M{i + 1}
                <div className="qbar">
                  <i style={{ width: n * 100 + '%' }} />
                </div>
                {Math.round(n * 100)}%
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
