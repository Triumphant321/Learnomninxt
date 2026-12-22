import { useState, useMemo, useEffect, useRef, type PointerEvent as PE } from 'react'
import {
  Cable,
  Scissors,
  Replace,
  Undo2,
  Power,
  ClipboardCheck,
  Activity,
  Trash2,
  Lightbulb,
  TriangleAlert,
  Check,
  ArrowRight,
  Eraser,
  Volume2,
  Unplug,
  X,
} from 'lucide-react'
import { CableScene, type Tool } from './CableScene'
import { course, mix } from './course'
import {
  type Lead,
  type Range,
  type Area,
  areas,
  byArea,
  currentArea,
  pins,
  network,
  groupOK,
  same,
  touches,
  inGroup,
  clean,
  leadName,
  leadColor,
  faultCases,
  faultWires,
  measured,
  targets,
  bridge,
  validHarness,
} from './circuit'

export type WorkshopSave = { w: Lead[]; area: string; job: number; stage: number; notes: string[] }
export const emptyShop: WorkshopSave = { w: [], area: 'main', job: -1, stage: 0, notes: [] }
export function validShop(s: WorkshopSave) {
  return (
    s &&
    validHarness(s.w) &&
    areas.some((a) => a.id === s.area) &&
    Number.isInteger(s.job) &&
    s.job >= -1 &&
    s.job < faultCases.length &&
    Number.isInteger(s.stage) &&
    s.stage >= 0 &&
    s.stage <= 2 &&
    Array.isArray(s.notes) &&
    s.notes.every((v) => typeof v === 'string')
  )
}
const answers: Record<string, string[]> = {
  zero: ['已无残压，再切通断档', '立即接电池', '电压归零只说明当前无残压，还要排查短路。'],
  line: ['同一路径导通，继续查负线和极间', '正负极短路', '同一根线两端应低阻，极间测试是另一个项目。'],
  short: ['停工，隔离并排查焊桥', '当作电容短暂充电', '持续低阻按疑似短路处理，绝对不能接电。'],
  open: ['未见持续低阻，继续核对极性', '直接上桨', 'OL 不能证明极性正确，也不能证明带载安全。'],
  rail: ['与示例 5V 相符，断电复核后接入', '改接 12V', '核对外设允许范围。12V 可能烧毁 5V 外设。'],
  bec: ['正向约 12 V，仍要带载复测', '接收机可用这个电压', '本例是载板电源，不能当成接收机供电。'],
  pack: ['记录实测值，另查各节', '每节一定都健康', '总压不能说明单节一致性。'],
}
const ranges: Range[] = ['V⎓', '通断', 'Ω']
const label = (p: string) => pins[p]?.label || '悬空'
const desc = (e: Lead) => leadName(e)
type Props = {
  index?: number
  wires: Lead[]
  save: (w: Lead[]) => void
  complete?: () => void
  finished?: boolean
  guide?: boolean
  log: (s: string) => void
  shop?: WorkshopSave
  update?: (patch: Partial<WorkshopSave>) => void
  open?: boolean
  close?: () => void
  mainWires?: Lead[]
}
function symptoms(g: Area, w: Lead[]) {
  if (groupOK(g, w)) return '本组线序、数量与示例一致。继续检查其他支路。'
  if (g.id === 'usb') return '未建立 USB 3 链路。核查主机口与线材。'
  if (g.id === 'uart') return '串口无心跳。检查共地和收发方向，逐芯测量。'
  if (g.id.startsWith('phase')) return '相序或焊点数量与初始记录不符。绕组也会导通，请比较端到端电阻。'
  if (g.id === 'rc') return '接收机可能无法正常工作。依次核对电源、回路和信号脚。'
  if (g.id === 'stack') return '飞控排线核对未通过。按功能逐芯测通断，检查空脚和额外跨接。'
  return '支路未通过。断供后先验残压，再查两极之间和每条导线两端的通断。'
}
export function Electrical({
  index,
  wires,
  save,
  complete,
  finished,
  log,
  guide = true,
  shop,
  update,
  open,
  close,
  mainWires,
}: Props) {
  const g = shop ? byArea[shop.area] : currentArea(index!)
  const task = index === undefined ? undefined : course[index]
  const id = task?.case || ''
  const meter = task?.kind === 'meter',
    isolated = id === 'pack',
    repair = id === 'open'
  const editable = !meter || repair
  const job = shop && faultCases[shop.job]
  const [power, supply] = useState(false),
    [mode, range] = useState<Range>('V⎓'),
    [jack, socket] = useState(!meter)
  const [tool, select] = useState<Tool>(meter ? 'black' : 'wire'),
    [from, pick] = useState(''),
    [black, setBlack] = useState(''),
    [red, setRed] = useState('')
  const [message, tell] = useState(''),
    [history, remember] = useState<Lead[][]>([]),
    [hint, reveal] = useState(false)
  const [moving, hold] = useState<Lead>()
  const [highlight, shine] = useState<Lead>(),
    [picker, menu] = useState(''),
    [quiz, show] = useState(false)
  const [err, warn] = useState('')
  const net = useMemo(() => network(wires, power, isolated), [wires, power, isolated])
  const reading = useMemo(() => net.measure(black, red, mode), [net, black, red, mode])
  const current = wires.filter((e) => inGroup(g, e))
  const live = net.on || isolated
  const voltage = (a: string, b: string) => net.measure(a, b, 'V⎓').value ?? 0
  const indicators = {
    esc: voltage('B-', 'B+') > 17,
    fc: net.fc,
    bec: net.bec,
    rx: voltage('RG', 'RV') > 4.5,
    computer: voltage('JG', 'JP') > 10.8,
  }
  const pointName = (k: string) => {
    const owner = areas.find((a) => a.left.includes(k) || a.right.includes(k))
    if (!owner) return label(k)
    const endpoint = owner.ends[owner.left.includes(k) ? 0 : 1]
    return endpoint + ' ' + label(k)
  }
  const name = mode + '　' + pointName(black) + ' → ' + pointName(red) + '　' + reading.display
  const audio = useRef<AudioContext | null>(null)
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        pick('')
        hold(undefined)
        shine(undefined)
        menu('')
        show(false)
        warn('')
        tell('')
      }
    }
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('keydown', esc)
      audio.current?.close()
    }
  }, [])
  useEffect(() => {
    if (!reading.beep || !audio.current) return
    const a = audio.current,
      o = a.createOscillator(),
      v = a.createGain()
    o.frequency.value = 1640
    v.gain.value = 0.026
    v.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.24)
    o.connect(v).connect(a.destination)
    o.start()
    o.stop(a.currentTime + 0.25)
  }, [reading.beep, red, black])
  function fail(s: string) {
    warn(s)
    tell('')
    log(g.title + ' · ' + s)
  }
  function clear() {
    pick('')
    hold(undefined)
    menu('')
    show(false)
    shine(undefined)
    warn('')
    tell('')
  }
  function switchTool(t: Tool) {
    clear()
    if (live && (t === 'wire' || t === 'cut' || t === 'move'))
      return fail('带电锁定。先断供并确认无残压，再修改接线。')
    if ((t === 'black' || t === 'red') && !jack) return fail('先将红表线插入 VΩ，黑表线固定在 COM。')
    select(t)
  }
  function change(w: Lead[], undo = false) {
    if (live || !editable) return
    if (!validHarness(w)) return fail('请检查重复接线或先整理多余导线。')
    remember(undo ? history.slice(0, -1) : [...history.slice(-39), wires])
    clear()
    save(w)
    if (shop?.stage === 2) update?.({ stage: 1 })
  }
  function remove(e: Lead) {
    if (live) return fail('带电不能拆线，请先断供。')
    if (repair && !same(e, bridge)) return fail('本步仅返修焊桥。请先追踪两极之间的异常跨接。')
    change(wires.filter((w) => w !== e))
    tell('已拆下 ' + desc(e) + '。复测原测点，观察变化。')
  }
  function probe(t: Tool, p: string) {
    clear()
    if (!jack) return fail('黑笔已在 COM，红笔请插 VΩ。')
    if (t === 'black') {
      setBlack(p)
      select('red')
    } else {
      setRed(p)
      select('black')
    }
  }
  function handleEnd(e: Lead, p: string) {
    if (tool === 'cut') return remove(e)
    clear()
    hold(e)
    pick(p)
  }
  function choose(p: string) {
    if (tool === 'black' || tool === 'red') return probe(tool, p)
    if (live) return fail('先断开模拟供电。')
    if (!editable) return
    if (tool === 'move' && moving) {
      const keep = moving.a === from ? moving.b : moving.a
      clear()
      if (p === from) return
      if (p === keep) return fail('需要不同的两个端子，已恢复原线。')
      const replacement = moving.a === from ? { ...moving, a: p } : { ...moving, b: p }
      if (wires.some((w) => w !== moving && same(w, replacement)))
        return fail('这两端已有连接，已恢复原线。')
      change(wires.map((w) => (w === moving ? replacement : w)))
      tell('已改接 ' + desc(replacement) + '。原线的接触状态保留，请复测。')
      return
    }
    if (tool === 'cut' || tool === 'move') {
      const matches = current.filter((e) => touches(e, p))
      if (!matches.length) return fail('这里没有线头，请选已接线的端子。')
      if (matches.length === 1) return handleEnd(matches[0], p)
      clear()
      menu(p)
      return
    }
    clear()
    if (repair) return
    if (!from) {
      pick(p)
      return
    }
    if (from === p) return
    const e = { a: from, b: p }
    if (wires.some((f) => same(e, f))) return fail('这两个点已相连。可用拆线工具移除。')
    change([...wires, e])
  }
  function toggle() {
    clear()
    if (power) {
      supply(false)
      tell('已断供 · 模型自动放电。切档前请确认残压。')
      return
    }
    if (mode !== 'V⎓') return fail('当前档位不能带电使用，请先切到直流电压档。')
    if (net.trip) return fail(net.trip + ' 保持断供，逐段查通断和极性。')
    supply(true)
    select('black')
  }
  function setMode(m: Range) {
    clear()
    if (live && m !== 'V⎓') return fail('带电禁止测阻和通断。先断开所有电源并确认放电。')
    if (m === '通断' && window.AudioContext) {
      audio.current ??= new AudioContext()
      void audio.current.resume().catch(() => {})
    }
    range(m)
    select('black')
  }
  function record() {
    clear()
    if (!jack || !black || !red) return fail('请接好表线，把两支表笔分别放到要比较的测点。')
    if (meter) {
      if (!measured(id, mode, black, red, reading))
        return fail('该读数还不能回答本题。检查档位、测点、方向、供电及返修状态。')
      if (repair && wires.some((e) => same(e, bridge))) return fail('请先清除异常跨接并复测。')
      show(true)
    }

    log('测量 · ' + g.title + ' · ' + name)
    tell('已记录 ' + name)
    if (!shop) return
    update?.({ notes: [name, ...shop.notes].slice(0, 16) })
    if (!job) return
    const [a, b] = job.pair
    const pairOK = same({ a, b }, { a: black, b: red }) && black !== red
    if (!pairOK || mode === 'V⎓' || (shop.job === 2 && mode !== 'Ω'))
      return tell('读数已记录。请对故障路径做断电测量，需要时可展开提示。')
    const expected = network(faultWires(shop.job), false).measure(a, b, mode)
    if (!shop.stage) {
      if (reading.display !== expected.display)
        return fail('尚未记录初始故障。可撤销修改或重新载入此题。')
      update?.({ stage: 1 })
      tell('已取得故障证据。断供修复后，在原测点复测并记录。')
    } else if (clean(wires)) {
      update?.({ stage: 2 })
      tell('修复通过，故障前后的读数已记录。')
      log('排故通过 · ' + job.title)
    } else tell('还未恢复完整接线，继续逐段排查。')
  }
  function chooseArea(a: Area) {
    clear()
    reveal(false)
    close?.()
    update?.({ area: a.id })
  }
  function load(n: number) {
    if (!shop || live) return
    if (
      (wires.length || shop.notes.length) &&
      !confirm('将替换工坊线束及本次测量记录，主线进度不受影响。继续吗？')
    )
      return
    clear()
    remember([])
    range('V⎓')
    setBlack('')
    setRed('')
    reveal(false)
    select(n >= 0 ? 'black' : 'wire')
    update?.({
      ...emptyShop,
      area: faultCases[n]?.area || g.id,
      job: Math.max(n, -1),
      w: n === -3 ? [...(mainWires || [])] : n === -2 ? [] : faultWires(n),
    })
    close?.()
  }
  const dropProbe = (e: PE, t: Tool) => {
    const pin = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-pin]')
      ?.dataset.pin
    if (pin) probe(t, pin)
  }
  const guideText = meter
    ? (() => {
        const [m, a, b] = targets[id]
        if (!jack) return '先接表线。黑笔已插 COM，请为红笔选插孔。'
        if (repair && wires.some((e) => same(e, bridge)))
          return '点击拆线，移除两极间多余的跨接，再测通断。'
        if ((id === 'rail' || id === 'bec') && !live) return '确认在直流电压档，接入限流模拟电源。'
        return m + ' 档　黑笔 ' + label(a) + ' → 红笔 ' + label(b) + '，记录读数并判断。'
      })()
    : '拖动端子连线，也可依次点两端。错线会保留，可拆线后复测。'
  const toolText =
    tool === 'move'
      ? from
        ? '正在移动 ' + label(from) + ' 端，请放到新端子。Esc 取消。'
        : '拖动已接线的端子到新位置，另一端会留在原位。共用端子请先选一根线。'
      : from
        ? '起点 ' + label(from) + ' · 拖至终点或点击另一端，Esc 取消'
        : tool === 'cut'
          ? '点三维导线或其端子拆线。多个线头共用一个端子时可选线。'
          : tool === 'black' || tool === 'red'
            ? '选择' + (tool === 'red' ? '红笔测点' : '黑笔参考点') + '。也可从仪表拖表笔到端子。'
            : guideText
  const body = (
    <div className="electric">
      <div className="elTools">
        {editable && (
          <>
            {!repair && (
              <button className={tool === 'wire' ? 'active' : ''} onClick={() => switchTool('wire')}>
                <Cable />
                接线
              </button>
            )}
            {!repair && (
              <button className={tool === 'move' ? 'active' : ''} onClick={() => switchTool('move')}>
                <Replace />
                改接
              </button>
            )}
            <button className={tool === 'cut' ? 'active' : ''} onClick={() => switchTool('cut')}>
              <Scissors />
              拆线
            </button>
            <button
              aria-label="撤销接线"
              title="撤销接线"
              disabled={!history.length || live}
              onClick={() => change(history.at(-1)!, true)}
            >
              <Undo2 />
            </button>
            {!meter && (
              <button
                onClick={() => {
                  clear()
                  tell(symptoms(g, wires))
                }}
              >
                <ClipboardCheck />
                核查
              </button>
            )}
          </>
        )}
        {meter && (
          <strong>
            <Activity /> 数字万用表
          </strong>
        )}
        <span />
        {isolated ? (
          <b className="powered">独立电池带电</b>
        ) : !meter || id === 'rail' || id === 'bec' ? (
          <button className={'supply ' + (live ? 'powered' : '')} onClick={toggle}>
            <Power />
            {live ? '断开供电' : '限流供电'}
          </button>
        ) : (
          <b>已断供 · 已放电</b>
        )}
      </div>
      <CableScene
        key={g.id}
        area={g}
        index={index}
        wires={wires}
        tool={tool}
        from={from}
        black={black}
        red={red}
        choose={choose}
        cut={remove}
        highlight={highlight}
        moving={moving}
        indicators={indicators}
      />
      {picker && (
        <div className="miniPop">
          <div className="row">
            {tool === 'move' ? '选择要移动的线头' : '选择要拆下的线'}
            <button onClick={clear}>
              <X />
            </button>
          </div>
          {current
            .filter((e) => touches(e, picker))
            .map((e, i) => (
              <button key={i} onPointerEnter={() => shine(e)} onClick={() => handleEnd(e, picker)}>
                {tool === 'move' ? <Replace /> : <Scissors />}
                {desc(e)}
              </button>
            ))}
        </div>
      )}
      <button
        className={'elAdvice ' + (err ? 'error' : message ? 'info' : '')}
        role={err ? 'alert' : undefined}
        onClick={clear}
      >
        {err ? <TriangleAlert /> : message ? <Activity /> : <Lightbulb />}
        {err || message || (meter && guide && !from ? guideText : toolText)}
        {(message || err || from) && <X />}
      </button>
      <div className="meterDock">
        <div className="dial">
          <div className="meterLCD">
            <small>
              COM　/　{jack ? 'VΩ' : '未接'}　{live ? '带电' : '断供'}
            </small>
            <output data-value={reading.display}>
              {jack ? reading.display : 'OFF'}
              {reading.beep && <Volume2 />}
            </output>
          </div>
          <div className="meterKeys">
            <div>
              {ranges.map((m) => (
                <button key={m} onClick={() => setMode(m)} className={mode === m ? 'active' : ''}>
                  {m}
                </button>
              ))}
            </div>
            <div>
              {(['black', 'red'] as Tool[]).map((t, i) => (
                <button
                  key={t}
                  data-probe={t}
                  aria-label={i ? '红表笔' : '黑表笔'}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    switchTool(t)
                  }}
                  onPointerUp={(e) => dropProbe(e, t)}
                  onClick={(e) => {
                    if (!e.detail) switchTool(t)
                  }}
                  className={tool === t ? 'selected' : ''}
                >
                  <i />
                  {i ? '红' : '黑'} · {label(i ? red : black)}
                </button>
              ))}
              <button
                aria-label="收表笔"
                title="收表笔"
                onClick={() => {
                  clear()
                  setRed('')
                  setBlack('')
                }}
              >
                <Eraser />
              </button>
            </div>
          </div>
          <div className="measureAction">
            {!jack ? (
              <>
                <button
                  onClick={() => {
                    clear()
                    socket(true)
                  }}
                >
                  VΩ
                </button>
                <button onClick={() => fail('10A 孔用于串联测流。跨接两点有短路危险，已阻止。')}>
                  10A
                </button>
              </>
            ) : (
              <button onClick={record} className="capture">
                记录读数
              </button>
            )}
          </div>
        </div>
        <div className="readInfo">{!jack ? '黑表笔固定在 COM。请为红表笔选孔。' : reading.explain}</div>
      </div>
      {quiz && (
        <div className="miniPop quizPop">
          <div className="row">
            <b>{reading.display} · 如何判断</b>
            <button onClick={clear}>
              <X />
            </button>
          </div>
          {mix(answers[id].slice(0, 2), index! * 349).map((t, i) => (
            <button
              key={i}
              onClick={() => {
                show(false)
                if (t !== answers[id][0]) return fail(answers[id][2])
                supply(false)
                complete?.()
                tell(answers[id][2])
              }}
            >
              {t}
              <ArrowRight />
            </button>
          ))}
        </div>
      )}
      {finished && meter && (
        <span className="meterPassed">
          <Check size={14} /> 已通过
        </span>
      )}
    </div>
  )
  if (!shop) return body
  return (
    <main className="shop">
      <aside className={'left ' + (open ? 'open' : '')}>
        <div className="leftTitle">
          <strong>线束分区</strong>
          <small>{wires.length} 根</small>
        </div>
        <div className="scroll">
          {areas.map((a, i) => (
            <button
              className={'areaRow ' + (a.id === g.id ? 'active' : '')}
              key={a.id}
              onClick={() => chooseArea(a)}
            >
              <small>{String(i + 1).padStart(2, '0')}</small>
              {a.title}
              <span>
                {wires.filter((e) => inGroup(a, e)).length} / {a.expected.length}
              </span>
            </button>
          ))}
        </div>
        <div className="shopReset">
          <button
            className="copyMain"
            disabled={live || !mainWires?.length}
            onClick={() => load(-3)}
            title="把主线中的接线复制一份到工坊，保留主线原状"
          >
            复制主线接线到工坊
          </button>
          <button disabled={live} onClick={() => load(-1)}>
            载入标准线束
          </button>
          <button disabled={live} onClick={() => load(-2)}>
            <Trash2 size={14} />
            清空工坊
          </button>
        </div>
      </aside>
      <div className="desk">
        <div className="taskTop">
          <b>{g.title}</b>
          <span className="safe">{live ? '限流模拟 · 禁止改线' : '断供 · 无桨台架'}</span>
        </div>
        {body}
      </div>
      <aside className="right">
        <div className="detailScroll shopDetail">
          <div className="eyebrow">
            电路工坊 <small>独立保存</small>
          </div>
          <h2>{job ? job.title : '自由接线'}</h2>
          <select
            aria-label="选择排故任务"
            disabled={live}
            value={shop.job}
            onChange={(e) => load(+e.target.value)}
          >
            <option value="-1">{job ? '返回自由练习 · 载入标准线束' : '选择排故任务…'}</option>
            {faultCases.map((f, i) => (
              <option value={i} key={f.title}>
                排故 0{i + 1}　{f.title}
              </option>
            ))}
          </select>
          {job ? (
            <>
              <p>{job.symptom}</p>
              <ol className="stages">
                {['断电测量，记录故障读数', '修复后在原测点记录复测值', '排故完成'].map((s, i) => (
                  <li key={s} className={i <= shop.stage ? 'active' : ''}>
                    {s}
                  </li>
                ))}
              </ol>
              <button className="textLink" onClick={() => reveal(!hint)}>
                <Lightbulb size={14} />
                {hint ? '收起提示' : '需要排查提示'}
              </button>
              {hint && (
                <p className="tip">
                  {job.hint} 记录 {label(job.pair[0])} 与 {label(job.pair[1])} 的
                  {shop.job === 2 ? '电阻' : '通断'}。
                </p>
              )}
              <button className="textLink" disabled={live} onClick={() => load(shop.job)}>
                重置本题
              </button>
            </>
          ) : (
            <>
              <p>
                从一个端子拖到另一端，放大针脚可直接点焊盘。切换分区会保留表笔。点连接列表中的插头可模拟接触不良。
              </p>
              <button className="textLink" onClick={() => reveal(!hint)}>
                <Lightbulb size={14} />
                {hint ? '收起参考' : '查看本组参考'}
              </button>
              {hint && (
                <div className="tip">
                  {g.expected.map((e) => (
                    <div key={e.a}>{desc(e)}</div>
                  ))}
                </div>
              )}
            </>
          )}
          <div className="shopStatus">
            {['主电', '飞控', '稳压', '接收机', '载板'].map((t, i) => (
              <span key={t} className={Object.values(indicators)[i] ? 'lit' : ''}>
                <i />
                {t}
              </span>
            ))}
          </div>
          <h3>
            本组连接　{current.length} / {g.expected.length}
          </h3>
          {!current.length && <p>本组尚未接线。</p>}
          {current.map((e, i) => (
            <div
              className="leadRow"
              key={i}
              onPointerEnter={() => shine(e)}
              onPointerLeave={() => shine(undefined)}
            >
              <i style={{ background: leadColor(e) }} />
              {desc(e)}
              {!job && (
                <button
                  aria-label={(e.ohm ? '恢复接触 ' : '模拟接触不良 ') + desc(e)}
                  title={e.ohm ? '恢复接触' : '模拟接触不良'}
                  disabled={live}
                  className={e.ohm ? 'badContact' : ''}
                  onClick={() => {
                    change(
                      wires.map((w) => (w === e ? (e.ohm ? { a: e.a, b: e.b } : { ...e, ohm: 8 }) : w)),
                    )
                    tell(e.ohm ? '已恢复接触，请复测。' : '已模拟接触不良。先测线阻，再观察带载压降。')
                  }}
                >
                  <Unplug size={15} />
                </button>
              )}
              <button
                title={'拆下 ' + desc(e)}
                aria-label={'拆下 ' + desc(e)}
                disabled={live}
                onClick={() => remove(e)}
              >
                <Scissors size={15} />
              </button>
            </div>
          ))}
          <h3>测量记录</h3>
          {!shop.notes.length && <p>放好两支表笔，点「记录读数」保存测量结果。</p>}
          {shop.notes.map((s, i) => (
            <div key={i} className="readingRow">
              {s}
            </div>
          ))}
          <p className="subtle">
            直流教学近似 · 含表笔电阻。供电、负载和保护均为模拟。端子按功能分组，不能据此压接实物。
          </p>
        </div>
      </aside>
    </main>
  )
}
