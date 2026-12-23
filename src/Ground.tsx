import { useMemo, useRef, useState, useEffect } from 'react'
import {
  ArrowLeft,
  Settings2,
  PlaneTakeoff,
  Route,
  ChartNoAxesCombined,
  LayoutDashboard,
  Cpu,
  Component,
  SlidersHorizontal,
  BatteryCharging,
  Compass,
  RadioTower,
  Navigation,
  Fan,
  ShieldCheck,
  Check,
  ChevronRight,
  Usb,
  Radio,
  TriangleAlert,
} from 'lucide-react'
import { type Station, AirView } from './Aircraft'
import { factory, hardware, center, checklist, completeCal, pending, type Links } from './avionics'
import { oriented } from './RigView'
import { type Flight } from './dynamics'
import {
  Firmware,
  Frame,
  Params,
  Battery,
  Sensors,
  Remote,
  Modes,
  Actuators,
  Next,
  Box5,
  Quad,
  LinkHint,
  type GroundProps,
} from './Setup'
import { Fly, Plan } from './Fly'
import { Review } from './Review'
import './ground.css'
import { Sitl } from './Sitl'
import { Network } from 'lucide-react'

const setup = [
  ['概览', LayoutDashboard, Overview],
  ['固件', Cpu, Firmware],
  ['机架', Component, Frame],
  ['参数', SlidersHorizontal, Params],
  ['电源', BatteryCharging, Battery],
  ['传感器', Compass, Sensors],
  ['遥控器', RadioTower, Remote],
  ['飞行模式', Navigation, Modes],
  ['执行器', Fan, Actuators],
  ['飞行检查', ShieldCheck, Report],
] as const
const views = [
  ['设置', Settings2],
  ['计划', Route],
  ['飞行', PlaneTakeoff],
  ['分析', ChartNoAxesCombined],
  ['SITL', Network],
] as const
function stages(g: GroundProps) {
  const { c, h, l } = g
  return [
    false,
    !!c.firmware,
    c.active.SYS_AUTOSTART === 4001,
    !!c.firmware && !pending(c).length,
    c.active.BAT1_N_CELLS === 6,
    completeCal(c),
    c.rcTest && c.bound && c.sbus,
    !!c.firmware && !!c.mode,
    c.tested === 15,
    !checklist(c, h, l).some((t) => !t.warn),
  ]
}
function Overview({ g }: { g: GroundProps }) {
  const { p, c, h, l, go, wire } = g
  const done = stages(g)
  const next = setup.find((_, i) => i > 0 && !done[i])?.[0] || '飞行'
  return (
    <>
      <div className="qcols">
        <div className="qhero">
          <div className="qmodel">
            <AirView rig={p.rig} host={{ parts: p.parts, yaw: p.yaw, solid: true }} />
          </div>
          <div>
            <div>
              <b>OmniNxt Stereo</b>
              <p>
                {p.parts.length} 个部件　/　{p.rig.screws.length} 颗螺钉　/　{p.rig.lines.length} 根线
              </p>
            </div>
            <button onClick={() => go('装配工位')}>查看装配</button>
          </div>
        </div>
        <Box5 title="首次设置 · 操作向导">
          <p>这是离线模拟地面站。按左侧顺序准备设备，完成无桨测试后，再进入飞行检查装模拟桨。</p>
          <div className="qstat">
            <span>飞控</span>
            <b>{p.parts.includes('fc') ? 'NxtPX4v2' : '未安装'}</b>
          </div>
          <div className="qstat">
            <span>固件</span>
            <b>{c.firmware ? 'PX4 ' + c.firmware : '等待刷写'}</b>
          </div>
          <div className="qstat">
            <span>视觉估计</span>
            <b>{l.battery ? (h.visual ? '已就绪' : '不可用') : '未供电'}</b>
          </div>
          <div className="qstat">
            <span>装配清单</span>
            <b>{h.blocked.length ? '缺 ' + h.blocked.length + ' 件' : '齐全'}</b>
          </div>
          <div className="qstat">
            <span>飞行日志</span>
            <b>{c.logs.length} / 5</b>
          </div>
          <div className="qrow">
            {!p.parts.includes('fc') ? (
              <Next go={go} page="装配工位" label="先装飞控或切换独立样机" />
            ) : c.firmware && !g.connected ? (
              <button className="qpri" onClick={() => wire({ usb: true })}>
                重新连接 USB
              </button>
            ) : (
              <Next go={go} page={next} label={'继续 · ' + next} />
            )}
          </div>
        </Box5>
      </div>
      <div className="qtiles">
        {setup.slice(1).map(([s, Icon], i) => (
          <button key={s} onClick={() => go(s)}>
            <Icon />
            <b>{s}</b>
            {done[i + 1] ? <Check /> : <ChevronRight />}
          </button>
        ))}
      </div>
    </>
  )
}
function Report({ g }: { g: GroundProps }) {
  const { l, c, p, h, go, tell, wire } = g
  const issues = checklist(c, h, l),
    blocking = issues.filter((q) => !q.warn)
  const [choice, choose] = useState(1)
  const safe = !l.battery && !l.usb
  function fit(i: number, value: number) {
    if (!safe) return tell('切断电池并拔下 USB 后才能装拆模拟桨。')
    if (c.tested !== 15 && value !== 0) return tell('先在执行器页完成四路无桨点测。')
    const props = l.props.slice()
    props[i] = value
    wire({ props })
    tell('M' + (i + 1) + ' · ' + (value === 1 ? 'CCW 已固定' : value === -1 ? 'CW 已固定' : '已卸下'))
  }
  return (
    <div className="qcols">
      <Box5 title="试飞区 · 模拟装桨">
        <p>
          先完成无桨测试。在这里切断主电和
          USB，选择桨型，依次点四个机位。装好后打开遥控器、接入模拟电池。返回设置自动卸桨。
        </p>
        <div className="qrow">
          <button disabled={safe} onClick={() => wire({ battery: false, usb: false })}>
            断开全部电源
          </button>
          <button disabled={!safe} onClick={() => wire({ props: [0, 0, 0, 0] })}>
            卸下全部桨
          </button>
        </div>
        <Quad props={l.props} select={(i) => fit(i, choice)} />
        <div className="qrow">
          {['↺ CCW', '↻ CW', '卸下'].map((n, i) => (
            <button
              key={n}
              className={choice === [1, -1, 0][i] ? 'on' : ''}
              onClick={() => choose([1, -1, 0][i])}
            >
              {n}
            </button>
          ))}
        </div>
        <p>机顶视角。M1、M2 选 CCW，M3、M4 选 CW。桨型需自己核对，电气自检不能识别装反的桨。</p>
        <div className="qrow">
          <button onClick={() => wire({ tx: true, remote: center() })}>打开遥控并收油</button>
          <button onClick={() => wire({ battery: !l.battery })}>
            {l.battery ? '切断电池' : '接入试飞电池'}
          </button>
        </div>
        <p>
          本机电池{p.parts.includes('battery') ? '已安装' : '未安装'}　·　{c.mode}　·　
          {l.tx ? '发射机开' : '发射机关'}
        </p>
      </Box5>
      <Box5 title="Arming Check Report · 解锁检查">
        <h2 className={blocking.length ? 'qWarning' : 'ok'}>
          {blocking.length ? '尚有 ' + blocking.length + ' 项阻止解锁' : '可以模拟解锁'}
        </h2>
        {!blocking.length && <Next go={go} page="飞行" label="进入试飞场" />}
        {issues.map((q, i) => (
          <details key={i + q.label}>
            <summary>
              {q.warn ? '△ 提示' : '● 检查'}　{q.label}
            </summary>
            <p>{q.why}</p>
            {q.page !== '飞行检查' && <button onClick={() => go(q.page)}>查看{q.page}</button>}
          </details>
        ))}
        {['固件与机型', '传感器', '接收机', '逐路输出', '桨位'].map((t, i) => (
          <div className="qstat" key={t}>
            {t}
            <b>
              {[
                c.firmware && c.active.SYS_AUTOSTART === 4001,
                completeCal(c),
                l.tx && l.battery && h.load.rc && c.bound && c.sbus,
                c.tested === 15,
                l.props.every(Boolean),
              ][i]
                ? '通过'
                : '待检查'}
            </b>
          </div>
        ))}
      </Box5>
    </div>
  )
}
export function Ground({
  plane: p,
  save,
  to,
  demo,
  toggle,
  stored,
}: Station & { demo: boolean; toggle: () => void; stored: boolean }) {
  const c = useMemo(() => p.controller || factory(), [p.controller])
  const h = useMemo(() => hardware(p, oriented(p.yaw)), [p.parts, p.rig, p.yaw])
  const [screen, page] = useState(location.hash.startsWith('#sitl=') ? 'SITL' : '概览'),
    [running, run] = useState(false),
    [notice, say] = useState(''),
    [armed, arm] = useState(false)
  const [l, connect] = useState<Links>({
    usb: false,
    battery: false,
    tx: false,
    props: [0, 0, 0, 0],
    remote: center(),
  })
  const holder = useRef<HTMLDivElement>(null)
  const connected = !!c.firmware && (l.usb || (l.battery && h.idle.fc))
  const entry = setup.find((s) => s[0] === screen)
  const Panel = entry?.[2] || Overview
  useEffect(() => {
    holder.current?.scrollTo(0, 0)
  }, [screen])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => say(''), 4800)
    return () => clearTimeout(id)
  }, [notice])
  function wire(patch: Partial<Links>) {
    if (armed) return
    if (patch.usb && !p.parts.includes('fc')) return say('未安装飞控。')
    if (patch.usb && l.props.some(Boolean)) return say('先断电卸桨，再连接 USB。')
    if (patch.battery) {
      if (!p.parts.includes('battery') || !p.parts.includes('jack'))
        return say('缺少电池或机侧 XT60，先到装配工位安装。')
      if (h.idle.net.trip) return say(h.idle.net.trip)
    }
    connect((prev) => ({ ...prev, ...patch }))
    say('')
  }
  function go(n: string) {
    if (running) return say('先停止 PX4 并保存日志。')
    if (armed) return say('请先降落或结束仿真。')
    if (n === '装配工位' || n === '整机工坊')
      return to(n === '装配工位' ? 1 : 5, n === '整机工坊' ? 'meter' : '')
    if (n === '台架') return to(2)
    if (n === '设置') n = '概览'
    if (setup.some((s) => s[0] === n) && n !== '飞行检查' && l.props.some(Boolean)) {
      connect({ ...l, battery: false, props: [0, 0, 0, 0] })
      say('已自动断开电池并卸桨，返回无桨设置。')
    } else say('')
    page(n)
  }
  const g: GroundProps = {
    p,
    c,
    h,
    l,
    wire,
    go,
    tell: say,
    connected,
    set: (patch, msg) => {
      const next = { ...c, ...patch }
      save({ ...p, controller: next }, msg)
      say(msg)
    },
  }
  function finish(f: Flight) {
    const next = f.airframe()
    save(
      { ...next, controller: { ...c, logs: [f.log, ...c.logs].slice(0, 5) } },
      '模拟飞行 ' + f.s.t.toFixed(1) + ' 秒 · ' + f.log.result,
    )
    if (!serviceOk(next)) connect({ ...l, battery: false, remote: center() })
    else connect({ ...l, remote: center() })
    say(f.log.result + ' · 已保存到分析页')
  }
  const serviceOk = (a: typeof p) => hardware(a, oriented(a.yaw)).load.fc
  const ready = !checklist(c, h, l).some((q) => !q.warn)
  const done = stages(g)
  return (
    <div className="gcs">
      <div className="qtop">
        <button
          className="qbrand"
          disabled={armed}
          onClick={() => go('台架')}
          aria-label="返回无桨台架"
          title="返回无桨台架"
        >
          <ArrowLeft />
          <div>
            StereoLab <small>{screen === 'SITL' ? 'PX4 · SITL' : 'QGC 5 · SIM'}</small>
          </div>
        </button>
        <div className="qviews">
          {views.map(([n, Icon]) => (
            <button
              key={n}
              disabled={armed}
              className={(n === '设置' ? !!entry : n === screen) ? 'active' : ''}
              onClick={() => go(n)}
            >
              <Icon />
              {n}
            </button>
          ))}
        </div>
        {screen === 'SITL' ? (
          <span className="sixBadge">PX4 1.18　/　QGC 5.1.5</span>
        ) : (
          <>
            <button
              className={'qready ' + (ready ? 'yes' : '')}
              disabled={armed}
              onClick={() => go('飞行检查')}
            >
              <ShieldCheck />
              {armed ? '已解锁' : ready ? '准备就绪' : '未就绪'}
            </button>
            <div className="qdevices">
              {armed ? (
                <span>遥测已接入飞行仪表</span>
              ) : (
                <>
                  <button
                    aria-label="USB 开关"
                    title="模拟 USB"
                    className={l.usb ? 'on' : ''}
                    disabled={armed}
                    onClick={() => wire({ usb: !l.usb })}
                  >
                    <Usb />
                    USB {l.usb ? '开' : '关'}
                  </button>
                  <button
                    aria-label="电池开关"
                    title="模拟电池"
                    className={l.battery ? 'on' : ''}
                    disabled={armed}
                    onClick={() => wire({ battery: !l.battery })}
                  >
                    <BatteryCharging />
                    {l.battery ? h.idle.bus : '电池关'}
                  </button>
                  <button
                    aria-label="遥控开关"
                    title="模拟发射机"
                    className={l.tx ? 'on' : ''}
                    disabled={armed}
                    onClick={() => wire({ tx: !l.tx })}
                  >
                    <Radio />
                    RC {l.tx ? '开' : '关'}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
      <div className="qsub">
        <b>{demo ? '独立样机' : '我的飞机'}</b>
        <span>
          {screen === 'SITL'
            ? '本地仿真专用'
            : connected
              ? '● PX4 1.16 SIM · ' + (l.usb ? 'USB' : '虚拟遥测')
              : l.usb
                ? '● Bootloader'
                : '○ 未连接'}
        </span>
        <button disabled={armed || running} onClick={toggle}>
          {demo ? '返回我的飞机' : '体验独立样机'}
        </button>
        <button disabled={armed} onClick={() => go('装配工位')}>
          装配工位
        </button>
        <button disabled={armed} onClick={() => go('整机工坊')}>
          整机工坊
        </button>
        <span>{stored ? '本地自动保存' : '保存失败，请导出'}　·　不连接实机</span>
      </div>
      {screen === 'SITL' ? (
        <Sitl g={g} demo={demo} running={running} run={run} toggle={toggle} />
      ) : entry ? (
        <div className="qsetup">
          <div className="qside">
            <h3>飞行器设置</h3>
            {setup.map(([name, Icon], i) => (
              <button className={screen === name ? 'selected' : ''} key={name} onClick={() => go(name)}>
                <Icon />
                {name}
                {i > 0 && <i className={done[i] ? 'yes' : ''} />}
              </button>
            ))}
          </div>
          <div className="qview" ref={holder}>
            <div className="qtitle">
              <h2>{screen}</h2>
              <span>VEHICLE SETUP　/　{String(setup.indexOf(entry) + 1).padStart(2, '0')}</span>
            </div>
            {!connected && !['概览', '固件', '飞行检查'].includes(screen) ? (
              <LinkHint g={g} />
            ) : (
              <Panel g={g} />
            )}
          </div>
        </div>
      ) : screen === '飞行' ? (
        <Fly g={g} armed={armed} update={arm} finish={finish} />
      ) : screen === '计划' ? (
        <Plan g={g} />
      ) : (
        <Review g={g} />
      )}
      {notice && (
        <div className="qtoast" role="status">
          <TriangleAlert />
          {notice}
        </div>
      )}
    </div>
  )
}
