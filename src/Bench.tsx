import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  Check,
  ChevronRight,
  Power,
  ArrowRight,
  Radio,
  Waypoints,
  ScanLine,
  FileClock,
  Fan,
} from 'lucide-react'
import { AirView, type Station } from './Aircraft'
import { installedSkins, oriented } from './RigView'
import {
  type Plane,
  partName,
  placed,
  sequence,
  service,
  vibrate,
  fatigue,
  torqueState,
} from './airframe'
import { inspect } from './clearance'
import { allWires, same } from './circuit'
import { pinName, route } from './fabrication'

const panels = [
  '供电与自检',
  '姿态与减振',
  '遥控与失联',
  '输出与旋向',
  '视觉与串口',
  '振动耐久',
  '检测记录',
]
const icons = [Power, Activity, Radio, Fan, ScanLine, Waypoints, FileClock]
const tests = ['供电', '姿态', '遥控', '失联', 'M1', 'M2', 'M3', 'M4', '数据', '振动']
const expected = ['右前 · CCW', '左后 · CCW', '左前 · CW', '右后 · CW']
const noHint = '先观察症状，再展开排查建议。换站自动断供，修改装配后需重新检测。'
const stamp = (n: number) => 'W' + String(n + 1).padStart(2, '0')
const tr = (n: number) => n.toFixed(1)
function Trace({ n, active }: { n: number; active: boolean }) {
  const points = Array.from({ length: 140 }, (_, i) =>
    [
      i * 2,
      31 +
        Math.min(28, n * 0.55) *
          (Math.sin(i * 1.76) * 0.51 + Math.sin(i * 0.82) * 0.31 + Math.cos(i * 0.27) * 0.18) *
          (active ? 1 : 0),
    ].join(','),
  ).join(' ')
  return (
    <svg viewBox="0 0 278 62" className="trace" aria-label="教学振动波形">
      {[10, 20, 30, 40, 50].map((y) => (
        <path key={y} d={'M0 ' + y + 'H278'} stroke="#2d4657" strokeWidth=".6" />
      ))}
      <polyline points={points} stroke={n >= 28 ? '#ffa661' : '#57dbbd'} fill="none" strokeWidth="1.5" />
    </svg>
  )
}
export function Bench({ plane, save, to, open, close }: Station) {
  const { parts, rig } = plane
  const [tab, page] = useState(0),
    [power, on] = useState(false),
    [hint, tell] = useState(''),
    [show, reveal] = useState(false)
  const [bound, bind] = useState(false),
    [tx, radio] = useState(true),
    [protocol, receive] = useState('SBUS')
  const [stick, roll] = useState(0),
    [angle, pitch] = useState(0),
    [baud, rate] = useState(921600)
  const [strength, level] = useState(1),
    [cycles, batch] = useState(100)
  const [spin, motor] = useState(-1),
    [ccw, direction] = useState(false),
    [shaking, shake] = useState(false)
  const [verified, clear] = useState(false)
  const timer = useRef(0),
    right = useRef<HTMLDivElement>(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    right.current?.scrollTo(0, 0)
  }, [tab])
  const pos = useMemo(() => oriented(plane.yaw), [plane.yaw])
  const contacts = useMemo(() => inspect(rig, pos, installedSkins(plane), parts), [rig, pos, parts])
  const d = useMemo(
    () => service(plane, pos, power, shaking || spin >= 0, spin >= 0),
    [plane, pos, power, shaking, spin],
  )
  const busy = shaking || spin >= 0
  const amp = d.vibration * (shaking ? strength : spin >= 0 ? 1.2 : 1)
  const rc = bound && tx && protocol === 'SBUS' && d.rc
  const missing = sequence.filter((id) => !placed(plane, id))
  const offSpec = rig.screws.filter((s) => torqueState(s) !== '稳定')
  const mismatch = allWires.filter((w) => !d.ok(w.a, w.b))
  const stress = rig.lines
    .map((c, i) => ({ c, i, ...fatigue(c, pos, i, contacts) }))
    .sort((a, b) => (b.c.wear || 0) - (a.c.wear || 0) || b.rate - a.rate)
  const bad = rig.lines
    .map((c, i) => ({ c, i }))
    .filter(
      ({ c }) =>
        !c.cut ||
        route(c, pos).short ||
        (c.wear || 0) >= 60 ||
        c.ends.some((e) => e.joint !== '合格') ||
        !allWires.some((w) => same(w, c)),
    )
  function record(msg: string, checks: string[] = [], remove: string[] = [], p: Plane = plane) {
    const results = [...new Set([...p.checks.filter((k) => !remove.includes(k)), ...checks])]
    tell(msg)
    save({ ...p, checks: results }, msg)
  }
  function switchPower() {
    if (power) {
      clearTimeout(timer.current)
      shake(false)
      motor(-1)
      on(false)
      bind(false)
      radio(true)
      pitch(0)
      roll(0)
      return record('断开模拟源，台架已放电。')
    }
    if (!placed(plane, 'jack')) return record('机侧 XT60 未安装，无法接入模拟源。')
    if (!verified) return tell('请先核对无桨、断电和测量准备。')
    if (d.net.trip) return record('保护断开 · ' + d.net.trip, [], tests)
    on(true)
    const start = service(plane, pos, true)
    const good = start.esc && start.fc && start.net.bec && start.ok('C+', 'BC+') && start.ok('C-', 'BC-')
    record(
      '已接入 XT60 · ' +
        start.bus +
        ' · ' +
        (start.fc ? '飞控启动' : '飞控无心跳') +
        ' · ' +
        (start.net.bec ? '稳压正常' : '稳压无输出') +
        (!good ? '，请核查主电、滤波与分支' : ''),
      good ? ['供电'] : [],
      ['供电'],
    )
  }
  function testMotor(i: number) {
    if (!power || busy) return
    const probe = service(plane, pos, true, true, true)
    const result = probe.pulseMotor(i)
    const net = ' · 负载 ' + probe.bus
    const k = 'M' + (i + 1)
    const response =
      k +
      ' 指令 → ' +
      (result.arm < 0 ? '无响应' : 'M' + (result.arm + 1) + (result.ccw ? ' ↺ CCW' : ' ↻ CW')) +
      ' · ' +
      result.reason +
      net
    if (result.arm >= 0) {
      direction(result.ccw)
      motor(result.arm)
      timer.current = window.setTimeout(() => motor(-1), 1850)
    }
    record(response, result.pass ? [k] : [], [k])
  }
  function run() {
    const next = vibrate(plane, pos, contacts, cycles, strength)
    const during = service(next, pos, power, true)
    const loose = next.rig.screws.filter((s) => torqueState(s) !== '稳定').length
    const most = Math.max(0, ...next.rig.lines.map((l) => l.wear || 0))
    const good =
      power &&
      during.fc &&
      during.rc &&
      during.vision &&
      during.telemetry &&
      during.vibration * strength < 28 &&
      !loose &&
      most < 60
    shake(true)
    timer.current = window.setTimeout(() => shake(false), 2450)
    const detail = power
      ? [
          during.fc ? '飞控在线' : '飞控中断',
          during.rc ? 'RC 通' : 'RC 断续',
          during.telemetry ? '串口通' : '串口中断',
          during.camera ? '相机在线' : '相机离线',
        ].join(' / ')
      : '断供机械试验'
    record(
      '激振 ' +
        cycles +
        ' 周期 × ' +
        strength +
        ' · ' +
        detail +
        ' · 异常紧固 ' +
        loose +
        ' 颗 · 最大磨损 ' +
        tr(most) +
        '%',
      good ? ['振动'] : [],
      [],
      next,
    )
  }
  const goto = (i: number) => {
    page(i)
    close()
    tell('')
    reveal(false)
  }
  const reading = (a: string, b: string) =>
    parts.includes('jack') ? d.net.measure(a, b, 'V⎓').display : '—'
  const status = [
    ['飞控', d.fc],
    ['电调', d.esc],
    ['接收机', d.rx],
    ['载板', d.computer],
    ['相机', d.camera],
    ['串口', d.telemetry],
  ] as const
  const output = (s: string, v: string) => (
    <div className="airRead">
      <span>{s}</span>
      <b>{v}</b>
    </div>
  )
  const logs = plane.journal.map((s, i) => (
    <div key={i} className="airLog">
      {s}
    </div>
  ))
  const diagnostic = (
    <>
      <h3>从线束或装配回查</h3>
      <p>点击条目会自动断电并定位。接线按参考端点核对，多个并接路径请再用表验证。</p>
      {missing.map((id) => (
        <button className="wide" key={id} onClick={() => to(1, id)}>
          缺件 · {partName(id)}
          <ChevronRight />
        </button>
      ))}
      {offSpec.map((s) => (
        <button className="wide" key={s.hole} onClick={() => to(1, s.hole)}>
          {partName(s.hole)} · {torqueState(s)}
        </button>
      ))}
      {bad.map(({ c, i }) => (
        <button className="wide" key={i} onClick={() => to(5, 'W' + i)}>
          {stamp(i)}　{c.a} ↔ {c.b}　
          {(c.wear || 0) >= 60
            ? '磨损'
            : !c.cut
              ? '未裁线'
              : route(c, pos).short
                ? '线短'
                : c.ends.map((e) => e.joint).join(' / ')}
        </button>
      ))}
      {mismatch.map((w) => (
        <button className="wide" key={w.a} onClick={() => to(5, 'meter')}>
          核查 {pinName(w.a)} → {pinName(w.b)}
        </button>
      ))}
      {!!plane.yaw && (
        <button className="wide" onClick={() => to(1, 'fc')}>
          飞控箭头偏转 {plane.yaw}°
        </button>
      )}
      <button className="wide" onClick={() => to(5, 'audit')}>
        核查 {contacts.length} 处几何接触
      </button>
    </>
  )
  const qualified =
    tests.every((s) => plane.checks.includes(s)) &&
    !offSpec.length &&
    !missing.length &&
    !bad.length &&
    !mismatch.length &&
    !plane.yaw
  return (
    <main className="wholeRig v4">
      <aside className={'left ' + (open ? 'open' : '')}>
        <div className="leftTitle">
          <strong>无桨台架</strong>
          <small>V4</small>
        </div>
        <div className="scroll airList">
          {panels.map((n, i) => {
            const Icon = icons[i]
            return (
              <button key={n} className={tab === i ? 'chosen' : ''} onClick={() => goto(i)}>
                <Icon />
                <span>{n}</span>
                <ChevronRight />
              </button>
            )
          })}
          <div className="checkTitle">
            本机复测　{plane.checks.length} / {tests.length}
          </div>
          <div className="checkGrid">
            {tests.map((k) => (
              <span key={k} className={plane.checks.includes(k) ? 'pass' : ''}>
                {plane.checks.includes(k) && <Check />}
                {k}
              </span>
            ))}
          </div>
          <p className="checkCopy">
            改动部件或线材后重测。耐久试验会改变磨损与预紧状态，建议先做耐久再逐项检测。
          </p>
          {qualified && <p className="rigGood">台架功能复测已齐。仍须逐处复核干涉。</p>}
        </div>
        <button className="resume" onClick={() => to(5, 'meter')}>
          返回万用表 <ArrowRight size={16} />
        </button>
      </aside>
      <div className="desk">
        <div className="rigTools telemetry">
          {status.map(([n, live]) => (
            <span key={n} className={live ? 'up' : ''}>
              {n}
            </span>
          ))}
        </div>
        <AirView
          host={{
            parts,
            yaw: plane.yaw,
            solid: true,
            tilt: tab === 1 && !busy ? angle : 0,
            spin,
            ccw,
            shake: busy ? Math.min(3, 0.6 + amp / 22) : 0,
          }}
          rig={rig}
        />
        <div className={'rigGuide ' + (hint ? 'report' : '')} role="status">
          {hint || noHint}
        </div>
        <div className="rigFoot">
          <button onClick={() => to(1)}>装配返修</button>
          <button onClick={() => to(5, 'meter')}>万用表</button>
          <b>{power ? d.bus : '断供 · 无桨'}</b>
          <button
            className={power ? 'kill' : ''}
            disabled={!power && busy}
            onClick={() => (power ? switchPower() : goto(0))}
          >
            <Power />
            {power ? '立即断供' : '上电准备'}
          </button>
        </div>
      </div>
      <aside className="right">
        <div ref={right} className="detailScroll">
          <div className="rigPanel bench">
            <select aria-label="台架项目" value={tab} onChange={(e) => goto(+e.target.value)}>
              {panels.map((n, i) => (
                <option key={n} value={i}>
                  {'0' + (i + 1) + '　' + n}
                </option>
              ))}
            </select>
            <div className="scope">
              <div>
                <span>{power ? '● XT60 限流模拟' : '○ 电源断开'}</span>
                <b>{power ? d.bus : '— V'}</b>
              </div>
              <Trace n={amp} active={d.fc} />
              <div>
                <span>IMU 振动指数</span>
                <b>{d.fc ? tr(amp) : '—'}</b>
              </div>
            </div>
            {tab === 0 ? (
              <>
                <h2>供电与自检</h2>
                <p>
                  先断供，用万用表测 B− 和 B+ 的直流电压，再查两极间是否短路，最后核对机侧正负线的通断。
                </p>
                <button className="wide" onClick={() => to(5, 'meter')}>
                  断供并打开万用表
                </button>
                <label className="noProp">
                  <input
                    type="checkbox"
                    disabled={power}
                    checked={verified}
                    onChange={(e) => clear(e.target.checked)}
                  />
                  已核对无桨、断电及测量准备
                </label>
                <button className="primary" disabled={!power && busy} onClick={switchPower}>
                  <Power />
                  {power ? '断开台架电源' : '模拟上电'}
                </button>
                {output('主电 B− / B+', placed(plane, 'esc') ? reading('B-', 'B+') : '缺件')}
                {output('飞控 FG / FV', placed(plane, 'fc') ? reading('FG', 'FV') : '缺件')}
                {output('稳压 OG / OP', placed(plane, 'bec') ? reading('OG', 'OP') : '缺件')}
                {power && (
                  <button className="wide" onClick={() => goto(5)}>
                    开始耐久检查 <ArrowRight />
                  </button>
                )}
              </>
            ) : tab === 1 ? (
              <>
                <h2>检查姿态响应</h2>
                <p>机头朝前，用滑块模拟向右倾斜 20°。比较滚转与俯仰。方向不符时，检查飞控的安装箭头。</p>
                <input
                  aria-label="机体右倾"
                  type="range"
                  min={-30}
                  max={30}
                  value={angle}
                  onChange={(e) => pitch(+e.target.value)}
                />
                {output('机体右倾', angle + '°')}
                {output(
                  '滚转 / 俯仰',
                  d.fc
                    ? Math.round(angle * Math.cos((plane.yaw * Math.PI) / 180)) +
                        '° / ' +
                        Math.round(angle * Math.sin((plane.yaw * Math.PI) / 180)) +
                        '°'
                    : '飞控离线',
                )}
                <button
                  disabled={!power || busy}
                  className="primary"
                  onClick={() => {
                    const ok = d.fc && angle === 20 && plane.yaw === 0 && amp < 28
                    record(
                      !d.fc
                        ? '飞控离线'
                        : angle !== 20
                          ? '先向右倾斜 20°'
                          : plane.yaw
                            ? '姿态轴或方向不一致'
                            : amp >= 28
                              ? '振动过大，检查软套、螺母和电机座'
                              : '姿态响应与机体一致',
                      ok ? ['姿态'] : [],
                      ['姿态'],
                    )
                  }}
                >
                  记录姿态检查
                </button>
              </>
            ) : tab === 2 ? (
              <>
                <h2>遥控链路</h2>
                <p>选择本练习接收协议，对频，推动横滚至 50% 以上再记录。关闭模拟发射机检查失联。</p>
                <div className="rigRow">
                  {['SBUS', 'PPM'].map((n) => (
                    <button className={protocol === n ? 'chosen' : ''} key={n} onClick={() => receive(n)}>
                      {n}
                    </button>
                  ))}
                </div>
                <button
                  className="wide"
                  disabled={!power || !tx}
                  onClick={() => {
                    bind(d.rx)
                    tell(d.rx ? '已对频，观察飞控通道。' : '接收机未响应。')
                  }}
                >
                  模拟对频
                </button>
                <input
                  aria-label="横滚摇杆"
                  type="range"
                  min={-100}
                  max={100}
                  value={stick}
                  onChange={(e) => roll(+e.target.value)}
                />
                {output('发射机', tx ? stick + '%' : '已关闭')}
                {output('飞控 CH1', rc ? 1500 + 5 * stick + ' µs' : '无输入')}
                <button
                  className="primary"
                  disabled={!power || !tx || busy}
                  onClick={() => {
                    const ok = rc && stick >= 50
                    record(
                      ok
                        ? '已收到横滚通道变化'
                        : rc
                          ? '继续向右推杆'
                          : '没有有效输入，检查协议、信号和地线',
                      ok ? ['遥控'] : [],
                      ['遥控', '失联'],
                    )
                  }}
                >
                  记录通道
                </button>
                <button
                  className="wide"
                  disabled={!power || busy}
                  onClick={() => {
                    if (tx) {
                      const ok = rc && plane.checks.includes('遥控')
                      record(
                        ok ? '遥控输入消失，模拟失联保护触发' : '尚无有效通道基线，无法判断失联',
                        ok ? ['失联'] : [],
                        ['失联'],
                      )
                    }
                    radio(!tx)
                  }}
                >
                  {tx ? '关闭模拟发射机' : '打开发射机'}
                </button>
              </>
            ) : tab === 3 ? (
              <>
                <h2>逐路点动</h2>
                <p>
                  采用本课程的机顶视角。观察真实响应的机位、方向和负载母线电压。保护触发时先断供返修。
                </p>
                {expected.map((name, i) => (
                  <button
                    key={name}
                    className="wide"
                    disabled={!power || busy}
                    onClick={() => testMotor(i)}
                  >
                    {plane.checks.includes('M' + (i + 1)) && <Check />}点动 M{i + 1}　{name}
                  </button>
                ))}
                <p>CCW 逆时针，CW 顺时针。预期位置与实际响应分开显示。</p>
              </>
            ) : tab === 4 ? (
              <>
                <h2>载板链路</h2>
                {output('机载电脑', d.computer ? '已启动' : '未就绪')}
                {output('USB 3', d.camera ? (d.vision ? '图像稳定' : '画面抖动') : '未枚举')}
                <p>教学串口对端为 921600。先核对速率，再查 TX、RX 和参考地。</p>
                <div className="rigRow">
                  {[57600, 115200, 921600].map((n) => (
                    <button key={n} className={baud === n ? 'chosen' : ''} onClick={() => rate(n)}>
                      {n}
                    </button>
                  ))}
                </div>
                {output('TELEM2', d.telemetry && baud === 921600 ? '收到心跳' : '无心跳')}
                <button
                  className="primary"
                  disabled={!power || busy}
                  onClick={() => {
                    const ok = d.telemetry && baud === 921600 && d.vision && placed(plane, 'cool')
                    record(
                      ok ? '图像稳定，串口心跳正常' : '检查载板供电、存储、散热、固定及两条链路',
                      ok ? ['数据'] : [],
                      ['数据'],
                    )
                  }}
                >
                  记录链路检测
                </button>
              </>
            ) : tab === 5 ? (
              <>
                <h2>振动耐久</h2>
                <p>
                  外置激振台可断电运行。带电时同时观察受力掉线。每批永久累计磨损和松动，并清除之前的复测标记。
                </p>
                {output('累计周期', plane.cycles + ' 次')}
                <h3>激振强度</h3>
                <div className="rigRow">
                  {[0.5, 1, 2].map((k) => (
                    <button
                      key={k}
                      className={strength === k ? 'chosen' : ''}
                      disabled={busy}
                      onClick={() => level(k)}
                    >
                      {k} ×
                    </button>
                  ))}
                </div>
                <div className="rigRow">
                  {[100, 500, 1500].map((k) => (
                    <button
                      key={k}
                      className={cycles === k ? 'chosen' : ''}
                      disabled={busy}
                      onClick={() => batch(k)}
                    >
                      {k} 周期
                    </button>
                  ))}
                </div>
                <button className="primary" disabled={busy || parts.length < 2} onClick={run}>
                  {shaking ? '激振中…' : '运行一批'}
                </button>
                <p>
                  振动指数低于 28 为练习目标。磨损达到 60% 会受力断续，100% 断路。读数和周期仅供教学。
                </p>
                <h3>磨损与固定 · 点选返修</h3>
                {stress.map(({ c, i, rate, pinch, crush, kink, flex, rubbing }) => (
                  <button key={i} className="wearRow wide" onClick={() => to(5, 'W' + i)}>
                    <span>
                      {stamp(i)}　{tr(c.wear || 0)}%　
                      {pinch
                        ? '夹线'
                        : crush
                          ? '勒压'
                          : kink
                            ? '急弯'
                            : flex
                              ? '悬空'
                              : rubbing
                                ? '摩擦'
                                : '导线'}
                      　风险 {tr(rate)}
                    </span>
                    <i>
                      <b style={{ width: (c.wear || 0) + '%' }} />
                    </i>
                  </button>
                ))}
              </>
            ) : (
              <>
                <h2>检测记录</h2>
                <p>
                  {qualified
                    ? '台架项目已齐。几何接触需另外复核。'
                    : '已记录 ' + plane.checks.length + ' / 10 项。'}
                  记录仅供教学，不能判断适航。
                </p>
                {logs}
              </>
            )}
            {!power && tab > 0 && tab < 5 && (
              <button className="wide" onClick={() => goto(0)}>
                返回供电准备
              </button>
            )}
            {tab !== 6 && (
              <>
                <button className="wide" onClick={() => reveal(!show)}>
                  {show ? '收起排查建议' : '展开排查建议'}
                </button>
                {show && diagnostic}
                <h3>最近记录</h3>
                {logs.slice(0, 3)}
              </>
            )}
          </div>
        </div>
      </aside>
    </main>
  )
}
