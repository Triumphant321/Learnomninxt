import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Box,
  BookOpen,
  Search,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  ArrowLeft,
  Check,
  Settings2,
  BookMarked,
  CircleHelp,
  X,
  ExternalLink,
  TriangleAlert,
  Lightbulb,
  RotateCcw,
  Undo2,
  ShieldCheck,
  Monitor,
  Layers,
  Compass,
  Download,
  Upload,
  Bookmark,
  Menu,
  Wrench,
  FileText,
  Info,
  GraduationCap,
  SlidersHorizontal,
  Cable,
  Workflow,
} from 'lucide-react'
import { groups, parts, byId, sources } from './parts'
import { course, debugStart, total, completed, mix, chapters } from './course'
import { Scene, Thumb, initScene, models } from './Scene'
import { Task } from './Task'
import { Pinout } from './Pinout'
import { Guide } from './Guide'
import {
  type Lead,
  validHarness,
  scaffold,
  bridge,
  currentArea,
  progress,
  clean,
  same,
  groupFor,
} from './circuit'
import './style.css'
import './lab.css'
import './electric.css'
import { Electrical, emptyShop, validShop, type WorkshopSave } from './Electrical'
import { RigLab } from './RigLab'
import { Assembly } from './Aircraft'
import { Bench } from './Bench'
import { Ground } from './Ground'
import { validController, newCal } from './avionics'
import { validLog } from './dynamics'
import { PlaneTakeoff } from 'lucide-react'
import { freshPlane, reference, validPlane, type Plane } from './airframe'
import { positions } from './RigView'
import { blankRig, validRig, type Rig } from './fabrication'
const pages = ['部件图鉴', '装配工位', '调试实验室', '学习手册', '电路工坊', '整机工坊', '飞控地面站']
const icons = [Box, Wrench, SlidersHorizontal, BookOpen, Cable, Workflow, PlaneTakeoff]
const fmt = (n: number) => String(n).padStart(2, '0')
const key = 'omninxt-class-1'
type RecordData = {
  version: 1
  index: number
  done: number[]
  learned: string[]
  log: string[]
  notes: Record<string, string>
  guide: boolean
  wires?: Lead[]
  shop?: WorkshopSave
  rig?: Rig
  plane?: Plane
  demo?: Plane
  sample?: boolean
}
const fresh: RecordData = { version: 1, index: 0, done: [], learned: [], log: [], notes: {}, guide: true }
function validate(v: RecordData): RecordData {
  if (
    v.version !== 1 ||
    !Number.isInteger(v.index) ||
    v.index < 0 ||
    v.index > course.length ||
    !Array.isArray(v.done) ||
    !v.done.every(
      (n, i) =>
        Number.isInteger(n) &&
        n >= 0 &&
        n < (course[v.index]?.unit || 0) &&
        v.done.indexOf(n) === i &&
        (course[v.index]?.kind === 'wire' || n === i),
    ) ||
    !Array.isArray(v.learned) ||
    v.learned.some((s) => !parts.find((p) => p.id === s)) ||
    !Array.isArray(v.log) ||
    v.log.some((s) => typeof s !== 'string') ||
    !v.notes ||
    typeof v.notes !== 'object' ||
    Object.values(v.notes).some((s) => typeof s !== 'string')
  )
    throw Error()
  if (
    (v.plane !== undefined && !validPlane(v.plane)) ||
    (v.demo !== undefined && !validPlane(v.demo)) ||
    (v.sample !== undefined && typeof v.sample !== 'boolean')
  )
    throw Error()
  for (const plane of [v.plane, v.demo]) {
    const c = plane?.controller
    if (
      c !== undefined &&
      (!validController(c) || !Array.isArray(c.logs) || c.logs.length > 5 || !c.logs.every(validLog))
    )
      throw Error()
  }
  if (v.rig !== undefined && !validRig(v.rig)) throw Error()
  if (v.shop !== undefined && !validShop(v.shop)) throw Error()
  const w = v.wires === undefined ? scaffold(v.index, v.done) : v.wires
  if (!validHarness(w)) throw Error()
  const fixture = course[v.index]?.case
  const hasBridge = w.some((e) => same(e, bridge))
  const training = fixture === 'short' || fixture === 'open'
  if (
    !clean(training ? w.filter((e) => !same(e, bridge)) : w, v.index - 1) ||
    w.some((e) => groupFor(e)!.index > v.index)
  )
    throw Error()
  if ((fixture === 'short' && !hasBridge) || (fixture === 'open' && hasBridge && v.done.length))
    throw Error()
  const done = course[v.index]?.kind === 'wire' ? progress(currentArea(v.index), w) : v.done
  return { ...fresh, ...v, done, wires: w, guide: !!v.guide }
}
function restore() {
  try {
    return validate(JSON.parse(localStorage.getItem(key) || 'null'))
  } catch {
    return fresh
  }
}
function Link({ id }: { id: string }) {
  const [name, url] = sources[id]
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {name}
      <ExternalLink size={13} />
    </a>
  )
}
const logo = (
  <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <rect width="36" height="36" rx="10" fill="#fe601f" />
    <g stroke="white" strokeWidth="2.1">
      <path d="M11 11 25 25 M25 11 11 25" />
      {[10.6, 25.4].map((i) =>
        [10.6, 25.4].map((j) => <circle key={i + '-' + j} cx={i} cy={j} r="4.15" />),
      )}
    </g>
    <rect x="14" y="14" width="8" height="8" rx="2" fill="white" />
  </svg>
)
function App() {
  const [joined, join] = useState(true),
    [jump, locate] = useState(''),
    [serial, bump] = useState(0)
  const [returnToTask, setReturnToTask] = useState(false)
  const [save, setSave] = useState<RecordData>(restore),
    [page, setPage] = useState(location.hash.startsWith('#sitl=') ? 6 : 0),
    [part, setPart] = useState('cam'),
    [tab, setTab] = useState(0),
    [query, setQuery] = useState(''),
    [fold, setFold] = useState<string[]>([]),
    [modal, setModal] = useState(''),
    [practice, setPractice] = useState<number | null>(null),
    [temp, setTemp] = useState<number[]>([]),
    [trial, setTrial] = useState<Lead[]>([]),
    [incorrect, setIncorrect] = useState(false),
    [notice, setNotice] = useState(''),
    [sidebar, setSidebar] = useState(false),
    [manual, setManual] = useState(0),
    [stored, setStored] = useState(true),
    [reset, setReset] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const index = practice ?? save.index,
    lesson = course[index],
    done = practice === null ? save.done : temp,
    finished = lesson && done.length === lesson.unit
  const wires = practice === null ? (save.wires ?? []) : trial
  const shop = save.shop || emptyShop
  const editShop = (patch: Partial<WorkshopSave>) =>
    setSave((s) => ({ ...s, shop: { ...(s.shop || emptyShop), ...patch } }))
  const p = byId[part],
    test = save.learned.includes(part),
    count = completed(save.index) + save.done.length
  const percent = Math.floor((100 * count) / total)
  const update = (data: Partial<RecordData>) => setSave((s) => ({ ...s, ...data }))
  const log = (msg: string) =>
    setSave((s) => ({ ...s, log: [new Date().toLocaleString() + '  ' + msg, ...s.log].slice(0, 500) }))
  const record = (d: number[]) => (practice === null ? update({ done: d }) : setTemp(d))
  const complete = (n = done.length) => {
    if (!done.includes(n) && n < lesson.unit) {
      record([...done, n])
      if (done.length + 1 === lesson.unit)
        log((practice === null ? '通过 ' : '单练 ') + fmt(index + 1) + ' ' + lesson.title)
    }
  }
  const changeWires = (w: Lead[]) => {
    const d = lesson.kind === 'wire' ? progress(currentArea(index), w) : []
    if (practice === null) update({ wires: w, done: d })
    else {
      setTrial(w)
      setTemp(d)
    }
    if (d.length === lesson.unit && !finished) log('接线完成 · ' + lesson.title)
  }
  const go = (i: number) => {
    join(false)
    setReturnToTask(false)
    if (i === save.index) {
      setPractice(null)
    } else {
      setPractice(i)
      setTemp([])
      setTrial(scaffold(i))
    }
    setPage(i < debugStart ? 1 : 2)
    setSidebar(false)
    setModal('')
    setReset((n) => n + 1)
  }
  const next = () => {
    if (practice === null) {
      update({
        index: index + 1,
        done: [],
        wires: course[index + 1]?.case === 'short' ? [...wires, bridge] : wires,
      })
      setPage(index + 1 < debugStart ? 1 : 2)
    } else if (index + 1 < course.length) go(index + 1)
    else go(save.index)
  }
  const nav = (n: number, k = '') => {
    setReturnToTask(false)
    setSidebar(false)
    setModal('')
    locate(k)
    join(true)
    setPage(n)
  }
  const connected = joined && [1, 2, 5].includes(page)
  const plane = save.sample ? (save.demo ?? reference(positions)) : (save.plane ?? freshPlane())
  const aircraftKey = (save.sample ? 'demo' : 'plane') + page + '-' + serial
  const changePlane = (next: Plane, msg: string) => {
    const entry = new Date().toLocaleTimeString() + '　' + msg
    const value = { ...next, journal: [entry, ...next.journal].slice(0, 120) }
    if (page !== 6 && next.controller && (plane.parts !== next.parts || plane.rig !== next.rig)) {
      value.controller = { ...next.controller, tested: 0 }
      if (!next.parts.includes('fc')) value.controller.cal = newCal()
      if (!next.parts.includes('rx')) {
        value.controller.bound = false
        value.controller.rcTest = false
      }
    }
    update(save.sample ? { demo: value } : { plane: value })
    log((save.sample ? '样机' : '本机') + ' · ' + msg)
  }
  const replacePlane = (old = false) => {
    if (
      !confirm(
        old
          ? '用第三版的线材、螺钉和完整机身替换当前飞机？原工坊记录保留，螺钉需复紧。'
          : save.sample
            ? '恢复独立样机的出厂状态？'
            : '清空本机装配和检测记录，从空底板开始？',
      )
    )
      return
    changePlane(
      old ? reference(positions, save.rig) : save.sample ? reference(positions) : freshPlane(),
      old ? '复制第三版工坊' : '重置飞机',
    )
    locate('')
    bump((v) => v + 1)
  }
  const station = { plane, save: changePlane, to: nav, open: sidebar, close: () => setSidebar(false) }
  const select = (id: string) => {
    setPart(id)
    setTab(0)
    setIncorrect(false)
    setSidebar(false)
    setPage(0)
    setFold((f) => f.filter((t) => !groups.find((g) => g.title === t)?.parts.find((x) => x.id === id)))
  }
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(save))
      setStored(true)
    } catch {
      setStored(false)
    }
  }, [save])
  useEffect(() => {
    document.querySelector('.detailScroll')?.scrollTo(0, 0)
    if (!query) document.querySelector('.partRow.selected')?.scrollIntoView({ block: 'nearest' })
  }, [part, tab, page])
  useEffect(() => {
    document.querySelector('.lessonRow.current')?.scrollIntoView({ block: 'nearest' })
    document.querySelector('.instruction')?.scrollTo(0, 0)
  }, [index, page])
  useEffect(() => {
    if (notice) {
      let t = setTimeout(() => setNotice(''), 3300)
      return () => clearTimeout(t)
    }
  }, [notice])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModal('')
        setSidebar(false)
      }
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  const exportSave = () => {
    const a = document.createElement('a')
    a.download = 'StereoLab-' + Date.now() + '.json'
    a.href = URL.createObjectURL(new Blob([JSON.stringify(save, null, 2)], { type: 'application/json' }))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const filters = groups
    .map((g) => ({
      ...g,
      parts: g.parts.filter((i) =>
        (i.name + i.model + i.why + i.ports).toLowerCase().includes(query.trim().toLowerCase()),
      ),
    }))
    .filter((g) => g.parts.length)
  const startLabel = save.index === course.length ? '查看结业记录' : count ? '继续学习' : '开始装配'
  const menu = (
    <aside className={'left ' + (sidebar ? 'open' : '')}>
      {page === 0 ? (
        <>
          <div className="leftTitle">
            <strong>部件目录</strong>
            <small>{parts.length} 项</small>
          </div>
          <div className="search">
            <Search size={16} />
            <input
              placeholder="搜索部件 / 型号"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {!!query && (
              <button onClick={() => setQuery('')}>
                <X size={14} />
              </button>
            )}
          </div>
          <div className="scroll">
            {filters.map((g) => (
              <section key={g.title}>
                <button
                  className="group"
                  onClick={() =>
                    setFold((f) =>
                      f.includes(g.title) ? f.filter((t) => t !== g.title) : [...f, g.title],
                    )
                  }
                >
                  {g.title} {fold.includes(g.title) && !query ? <ChevronRight /> : <ChevronDown />}
                </button>
                {(!fold.includes(g.title) || query) &&
                  g.parts.map((x) => (
                    <button
                      className={'partRow ' + (x.id === part ? 'selected' : '')}
                      key={x.id}
                      onClick={() => select(x.id)}
                    >
                      <Thumb id={x.id} />
                      <span>{x.name}</span>
                      {save.learned.includes(x.id) ? (
                        <Check color="var(--green)" size={15} />
                      ) : x.id === part ? (
                        <ChevronRight size={15} />
                      ) : null}
                    </button>
                  ))}
              </section>
            ))}
            {!filters.length && <p className="muted">没有匹配的部件</p>}
          </div>
        </>
      ) : (
        <>
          <div className="leftTitle">
            <strong>{page === 1 ? '装配流程' : '调试流程'}</strong>
            <small>{page === 1 ? debugStart : course.length - debugStart} 步</small>
          </div>
          <div className="scroll syllabus">
            {chapters.map((ch, j) => {
              const list = course
                .map((s, i) => ({ ...s, i }))
                .filter((s) => s.group === ch && (page === 1 ? s.i < debugStart : s.i >= debugStart))
              return (
                list.length > 0 && (
                  <section key={ch}>
                    <button
                      className="group"
                      onClick={() =>
                        setFold((f) => (f.includes(ch) ? f.filter((t) => t !== ch) : [...f, ch]))
                      }
                    >
                      {fmt(j + 1)}　{ch}
                      {fold.includes(ch) ? <ChevronRight /> : <ChevronDown />}
                    </button>
                    {!fold.includes(ch) &&
                      list.map((s) => (
                        <button
                          key={s.i}
                          className={'lessonRow ' + (s.i === index ? 'current' : '')}
                          onClick={() => go(s.i)}
                        >
                          <i>
                            {s.i < save.index || (s.i === save.index && save.done.length === s.unit) ? (
                              <Check size={14} color="var(--green)" />
                            ) : (
                              fmt(s.i + 1)
                            )}
                          </i>
                          {s.title}
                        </button>
                      ))}
                  </section>
                )
              )
            })}
          </div>
          <button className="resume" onClick={() => go(save.index)}>
            <Bookmark size={16} />
            回到学习进度 <ArrowRight size={15} />
          </button>
        </>
      )}
    </aside>
  )
  if (page === 6)
    return (
      <Ground
        key={aircraftKey}
        {...station}
        demo={!!save.sample}
        stored={stored}
        toggle={() =>
          update({
            sample: !save.sample,
            ...(!save.sample && !save.demo ? { demo: reference(positions) } : {}),
          })
        }
      />
    )
  return (
    <div className={'app ' + (connected ? 'connected' : '')}>
      <header>
        <div className="brand">
          {logo}
          <div>
            OmniNxt<small>STEREO LAB</small>
          </div>
        </div>
        <nav>
          {pages.map((name, i) => {
            const Icon = icons[i]
            return (
              <button key={i} className={page === i ? 'active' : ''} onClick={() => nav(i)}>
                <Icon size={17} />
                {name}
              </button>
            )
          })}
        </nav>
        <div className="profile">
          <button className="progress" onClick={() => setModal('档案')} title="学习档案">
            <i style={{ background: 'conic-gradient(var(--accent) ' + percent + '%,#e5e8eb 0)' }} />{' '}
            <span>课程进度</span> {percent}%
          </button>
          <button className="help icon" title="使用说明" onClick={() => setModal('帮助')}>
            <CircleHelp size={19} />
          </button>
        </div>
      </header>
      {connected && (
        <div className="airStrip">
          <strong>
            <i />
            {save.sample ? '独立样机' : '我的飞机'}
          </strong>
          <span>
            STEREO　/　{plane.parts.length} 件　{plane.rig.screws.length} 颗螺钉　{plane.rig.lines.length}{' '}
            根线　·　{plane.cycles} 周期
          </span>
          <button
            onClick={() => {
              update({
                sample: !save.sample,
                ...(!save.sample && !save.demo ? { demo: reference(positions) } : {}),
              })
              locate('')
              setSidebar(false)
            }}
          >
            {save.sample ? '返回我的飞机' : '体验独立样机'}
          </button>
          {save.sample && <button onClick={() => replacePlane()}>重置样机</button>}
          <button
            onClick={() => {
              if (page === 5) {
                join(false)
                setSidebar(false)
              } else
                go(
                  page === 1
                    ? save.index < debugStart
                      ? save.index
                      : 0
                    : save.index >= debugStart
                      ? save.index
                      : debugStart,
                )
            }}
          >
            {page === 5 ? '第三版练习' : '分步课程'}
          </button>
        </div>
      )}
      {page !== 3 && (
        <button className="showMenu" onClick={() => setSidebar(!sidebar)}>
          <Menu size={18} />
          {connected && page === 1
            ? '清单'
            : connected && page === 2
              ? '检测'
              : page === 0
                ? '目录'
                : page === 4
                  ? '分区'
                  : page === 5
                    ? '端子'
                    : '流程'}
        </button>
      )}
      {sidebar && <div className="shade" onClick={() => setSidebar(false)} />}
      {page === 0 ? (
        <main>
          {menu}
          <Scene part={part} onPick={select} />
          <aside className="right">
            <div className="detailScroll">
              <div className="partHero">
                <div className="partNum">PART　{fmt(parts.indexOf(p) + 1)}</div>
                <Thumb id={part} />
                <span>× {p.qty}</span>
              </div>
              <h2>{p.name}</h2>
              <div className="model">{p.model}</div>
              <div className="seg">
                {['功能原理', '接口安装', '小测验'].map((name, i) => (
                  <button key={i} className={tab === i ? 'active' : ''} onClick={() => setTab(i)}>
                    {name}
                    {i === 2 && test && ' ✓'}
                  </button>
                ))}
              </div>
              {tab < 2 ? (
                <>
                  <h3>
                    {tab === 0 ? <Compass /> : <Settings2 />}
                    {tab === 0 ? '它做什么' : '接口与信号'}
                  </h3>
                  <p>{tab === 0 ? p.why : p.ports}</p>
                  <h3>
                    {tab === 0 ? <Layers /> : <Wrench />}
                    {tab === 0 ? '工作原理' : '安装要点'}
                  </h3>
                  <p>{tab === 0 ? p.inside : p.fit}</p>
                  <div className="tip">
                    <strong>
                      <Lightbulb />
                      新手提示
                    </strong>
                    {p.risk}
                  </div>
                </>
              ) : (
                <>
                  <h3>
                    <GraduationCap />
                    想一想
                  </h3>
                  <p>{p.quiz}</p>
                  {mix([p.correct, p.wrong], parts.indexOf(p) * 1077 + 1).map((a) => (
                    <button
                      className={
                        'answer ' +
                        (test && a === p.correct ? 'correct' : incorrect && a === p.wrong ? 'error' : '')
                      }
                      key={a}
                      onClick={() => {
                        if (a === p.correct) {
                          if (!test) update({ learned: [...save.learned, part] })
                          setIncorrect(false)
                        } else setIncorrect(true)
                      }}
                    >
                      {a}
                    </button>
                  ))}
                  {(test || incorrect) && (
                    <div className={'tip ' + (incorrect ? 'bad' : '')}>
                      <strong>{incorrect ? '再想一想' : '回答正确'}</strong>
                      {p.risk}
                    </div>
                  )}
                </>
              )}
              <div className="citation">
                <b>{p.level}</b>
                <Link id={p.src} />
              </div>
            </div>
            <div className="foot">
              {returnToTask ? (
                <button
                  className="primary"
                  onClick={() => {
                    setPage(index < debugStart ? 1 : 2)
                    setReturnToTask(false)
                  }}
                >
                  <ArrowLeft />
                  返回第 {index + 1} 步
                </button>
              ) : (
                <div className="airEntry">
                  <button className="primary" onClick={() => nav(1)}>
                    {save.sample
                      ? '继续独立样机'
                      : plane.parts.length === 1
                        ? '从空底板装机'
                        : '继续我的飞机'}{' '}
                    <ArrowRight />
                  </button>
                  <button onClick={() => go(save.index)} aria-label={startLabel}>
                    分步课程 · {startLabel}
                  </button>
                </div>
              )}
            </div>
          </aside>
        </main>
      ) : connected && page === 1 ? (
        <Assembly
          key={aircraftKey}
          {...station}
          jump={jump}
          reset={() => replacePlane()}
          copy={() => replacePlane(true)}
          hasOld={!!save.rig && !save.sample}
        />
      ) : connected && page === 2 ? (
        <Bench key={aircraftKey} {...station} />
      ) : connected && page === 5 ? (
        <RigLab
          key={aircraftKey}
          plane={plane}
          jump={jump}
          to={nav}
          rig={plane.rig}
          previous={[]}
          save={(rig) => {
            const changed = rig.screws !== plane.rig.screws || rig.lines !== plane.rig.lines
            const value = {
              ...plane,
              rig,
              checks: changed ? [] : plane.checks,
              controller:
                changed && plane.controller
                  ? { ...plane.controller, tested: 0, rcTest: false }
                  : plane.controller,
            }
            update(save.sample ? { demo: value } : { plane: value })
          }}
          log={(s) => log((save.sample ? '样机' : '本机') + ' · ' + s)}
          open={sidebar}
          close={station.close}
        />
      ) : page === 5 ? (
        <RigLab
          rig={save.rig ?? blankRig}
          save={(rig) => update({ rig })}
          log={log}
          open={sidebar}
          close={() => setSidebar(false)}
          previous={shop.w}
        />
      ) : page === 4 ? (
        <Electrical
          wires={shop.w}
          save={(w) => editShop({ w })}
          log={log}
          shop={shop}
          update={editShop}
          mainWires={save.wires}
          open={sidebar}
          close={() => setSidebar(false)}
        />
      ) : page === 3 ? (
        <Manual tab={manual} setTab={setManual} select={select} go={go} save={save} update={update} />
      ) : lesson ? (
        <main className="training">
          {menu}
          <div className="desk">
            <div className="taskTop">
              <span>
                <b>
                  {fmt(index + 1)} / {course.length}
                </b>
                　{lesson.group}
              </span>
              <span className="safe">
                <ShieldCheck />
                {index >= course.findIndex((c) => c.group === '断电收尾') ? '断电静态' : '无桨模拟'}
              </span>
            </div>
            <Task
              key={index + '-' + reset}
              index={index}
              done={done}
              wires={wires}
              saveWires={changeWires}
              complete={complete}
              log={log}
              guide={save.guide}
              finished={finished}
            />
          </div>
          <aside className="right trainRight">
            <div className="detailScroll instruction">
              <div className="eyebrow">
                {practice !== null ? '独立练习 · 不覆盖主线' : '循序学习'}{' '}
                <span>
                  {done.length} / {lesson.unit}
                </span>
              </div>
              <div className="bar">
                <i style={{ width: (100 * done.length) / lesson.unit + '%' }} />
              </div>
              <h2>{lesson.title}</h2>
              <div className="equip">
                <Wrench />
                {lesson.tool}
              </div>
              <h3>
                <BookMarked />
                本步教程
              </h3>
              <p>{lesson.detail}</p>
              {lesson.kind === 'place' && (
                <div className="tip">
                  <strong>
                    <MouseIcon />
                    操作
                  </strong>
                  从托盘拖零件到三维机身，靠近编号 1 看到吸附提示再松开。也能先选件，再点安装位。
                </div>
              )}
              {lesson.kind === 'wire' && (
                <div className="tip">
                  <strong>
                    <Info />
                    三维接线
                  </strong>
                  从模型上的圆点拖到另一端，也可以点两侧端子。线接错会保留，断供后用通断档追线，选「改接」移动线头或「拆线」移除整根。标注按功能分组，实际针序查厂图。
                </div>
              )}
              <div className="citation">
                <Link id={lesson.src} />
              </div>
              <button className="toggle" onClick={() => update({ guide: !save.guide })}>
                操作提示 <i className={save.guide ? 'on' : ''} />
              </button>
              {finished && (
                <div className="success">
                  <Check size={17} />
                  本步已通过，检查后继续。
                </div>
              )}
              {!finished && save.guide && lesson.kind === 'place' && (
                <p className="hint">{lesson.reason}</p>
              )}
              {['top', 'bottom'].includes(lesson.src) && (
                <button className="textLink viewPins" onClick={() => setModal('针脚')}>
                  查看飞控针脚 <Layers size={15} />
                </button>
              )}
              {lesson.ids.length > 0 && models[lesson.ids[0]] && (
                <button
                  className="textLink"
                  onClick={() => {
                    select(models[lesson.ids[0]].part)
                    setTab(1)
                    setReturnToTask(true)
                  }}
                >
                  查看部件讲解 <ArrowRight size={14} />
                </button>
              )}
            </div>
            <div className="foot">
              <div className="undo">
                <button disabled={index === 0} onClick={() => go(index - 1)}>
                  <ArrowLeft />
                  上一步
                </button>
                {lesson.kind !== 'wire' && (
                  <button
                    disabled={!done.length}
                    onClick={() => {
                      record(done.slice(0, -1))
                      setReset((n) => n + 1)
                    }}
                  >
                    <Undo2 />
                    撤销
                  </button>
                )}
                <button
                  onClick={() => {
                    if (lesson.kind === 'wire' || lesson.kind === 'meter') changeWires(scaffold(index))
                    else record([])
                    setReset((n) => n + 1)
                  }}
                >
                  <RotateCcw />
                  重练
                </button>
              </div>
              <button className="primary" disabled={!finished} onClick={next}>
                {practice !== null && index === course.length - 1
                  ? '返回主线'
                  : index === course.length - 1
                    ? '完成学习'
                    : index === debugStart - 1
                      ? '进入调试'
                      : '下一步'}
                <ArrowRight />
              </button>
            </div>
          </aside>
        </main>
      ) : (
        <div className="graduate">
          <GraduationCap size={60} />
          <h1>完成台架模拟训练</h1>
          <p>
            {course.length} 步 · {total} 项操作已记录。实机仍需独立检查，不代表适航。
          </p>
          <button className="primary" onClick={exportSave}>
            导出学习记录
            <Download />
          </button>
          <button className="compact" onClick={() => go(0)}>
            从第一关回顾
          </button>
        </div>
      )}
      <footer>
        <span>
          <i className="live" />
          {stored ? '本地自动保存' : '保存失败，请导出备份'}
        </span>
        <span className="footnote">教学模型 · 非加工图　 /　仅模拟，不连接实机</span>
        <button onClick={() => setModal('档案')}>
          <FileText size={14} />
          学习档案 <ChevronRight size={13} />
        </button>
      </footer>
      {modal && (
        <div className="overlay" onClick={() => setModal('')}>
          <div className="dialog" role="dialog" onClick={(e) => e.stopPropagation()}>
            <div className="row">
              <h2>{modal === '帮助' ? '从哪里开始' : modal === '针脚' ? '接口定位' : '学习档案'}</h2>
              <button className="icon" onClick={() => setModal('')}>
                <X size={19} />
              </button>
            </div>
            {modal === '针脚' ? (
              <Pinout
                initial={lesson.src === 'bottom' ? 'tel2' : lesson.title.includes('RC') ? 'rc' : 'esc'}
              />
            ) : modal === '帮助' ? (
              <>
                <p>
                  第四版默认共用一架飞机。在装配工位逐件安装，整机工坊走线并测量，调试实验室模拟上电、耐久和复测。每次换站都会断供。右上方可体验独立样机，返回后继续自己的装机进度。
                </p>
                <p>分步课程和第三版练习保留原档，点顶部工位即可返回共用飞机。</p>
                <p>
                  第五版新增「飞控地面站」。完成装配后从概览进入固件页面，一步步查看设备设置与解锁检查。可在独立样机上演练，选择飞行视图滑动解锁，结束后从分析页回看。仅为仿真，请勿照搬参数。
                </p>
                <p>第一次接触无人机？先读学习手册中的新手术语，了解供电、控制和数据各自的路径。</p>
                <p>1　打开部件图鉴。点模型、标注或目录，切换爆炸图和单件，读完做一道自测。</p>
                <p>
                  2　进入装配工位。选择合适的件，逐个点安装位。从一个三维端子拖到另一个。连错时先断供、测量，再拆线重接。关闭操作提示可挑战自己。
                </p>
                <p>
                  3　从第 1 步连续完成会记录主线。点流程中的任一关可单练，右上角的学习进度可返回主线。
                </p>
                <p>
                  4　调试实验室包含模拟六面校准、遥控摇杆和电机故障。手册可以查资料、记录实际型号和尺寸。
                </p>
                <p>
                  5　电路工坊独立保存。可选故障任务，先测量并记录，修复后再复测。用黑笔接参考点，红笔接测点，切换分区能保留测点。
                </p>
                <p>
                  6　整机工坊支持跨板自由布线。选线材和两端，拖动 ＋ 调走线，裁线后分别加工
                  A、B。选「螺钉」试装，最后点「查干涉」。工坊内的尺寸和加热条只供练习。
                </p>
                <div className="tip">
                  <strong>
                    <TriangleAlert />
                    先识别板型
                  </strong>
                  本课程使用 NxtPX4v2。工作区实验室实机的 Kakute H7 V1.3
                  不能照抄。练习孔位与示例线束仅用于理解。
                </div>
                <button className="primary" onClick={() => go(save.index)}>
                  {startLabel}
                  <ArrowRight />
                </button>
              </>
            ) : (
              <>
                <p>
                  当前{save.sample ? '样机' : '飞机'}已装 {plane.parts.length} 件、
                  {plane.rig.screws.length} 颗螺钉、{plane.rig.lines.length} 根线，累计 {plane.cycles}{' '}
                  周期。
                  <br />
                  课程主线 {count} / {total} 项　·　图鉴自测 {save.learned.length} / {parts.length}
                </p>
                <button className="primary" onClick={() => go(save.index)}>
                  {startLabel}　{course[save.index]?.title}
                  <ArrowRight />
                </button>
                <p>
                  数据保存在当前浏览器与打开地址中。切换电脑、文件位置或浏览器前建议导出。导入会替换当前档案。
                </p>
                <div className="row">
                  <button className="compact" onClick={exportSave}>
                    <Download />
                    导出 JSON
                  </button>
                  <button className="compact" onClick={() => input.current?.click()}>
                    <Upload />
                    导入档案
                  </button>
                </div>
                <input
                  ref={input}
                  type="file"
                  hidden
                  accept=".json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (!file) return
                    try {
                      const data = validate(JSON.parse(await file.text()))
                      if (confirm('用导入的档案替换当前学习进度和笔记？')) {
                        setSave(data)
                        setPractice(null)
                        setReturnToTask(false)
                        setPage(0)
                        setModal('')
                        setNotice('学习档案已恢复')
                      }
                    } catch {
                      setNotice('文件格式或版本不符合要求，未改动原进度')
                    }
                  }}
                />
                <h3>最近操作与错误</h3>
                {save.log.length === 0 ? (
                  <p>完成步骤后，会在这里记录时间和结果。</p>
                ) : (
                  save.log.map((l, i) => (
                    <div key={i} className="log">
                      {l}
                    </div>
                  ))
                )}
              </>
            )}
          </div>
        </div>
      )}
      {notice && <div className="toast">{notice}</div>}
    </div>
  )
}
function MouseIcon() {
  return <Monitor size={16} />
}
function Manual({
  tab,
  setTab,
  select,
  go,
  save,
  update,
}: {
  tab: number
  setTab: (n: number) => void
  select: (s: string) => void
  go: (n: number) => void
  save: RecordData
  update: (d: Partial<RecordData>) => void
}) {
  const [size, resize] = useState([5, 3, 0])
  const depth = size[0] - size[1] - size[2]
  return (
    <div className="manual">
      <article>
        <div className="eyebrow">OMNINXT　/　STEREO</div>
        <h1>学习手册</h1>
        <div className="seg">
          {['课程地图', '物料核对', '紧固件', '针脚速查', '资料来源', '新手术语'].map((t, i) => (
            <button className={tab === i ? 'active' : ''} key={i} onClick={() => setTab(i)}>
              {t}
            </button>
          ))}
        </div>
        {tab === 0 && (
          <>
            <h3>从工作台到调试台</h3>
            <p>
              <button className="textLink" onClick={() => setTab(5)}>
                第一次装机？先读新手术语 <ArrowRight size={14} />
              </button>
            </p>
            <p>从第 1 步按顺序做可以积累主线进度。也可以在下面选择专项练习，任何时候都能回到原进度。</p>
            {chapters.map((c, i) => (
              <details key={i}>
                <summary>
                  {fmt(i + 1)}　{c}　<small>{course.filter((s) => s.group === c).length} 步</small>
                </summary>
                {course.map(
                  (s, n) =>
                    s.group === c && (
                      <div className="lessonArticle" key={n}>
                        <button className="compact" onClick={() => go(n)}>
                          练习 <ArrowRight />
                        </button>
                        <h3>
                          {fmt(n + 1)}　{s.title}
                        </h3>
                        <p>{s.detail}</p>
                        {s.pairs?.map(([a, b]) => (
                          <div className="mapping" key={a}>
                            <code>{a}</code>
                            <ArrowRight size={14} />
                            <code>{b}</code>
                          </div>
                        ))}
                        {s.reason && <p>{s.reason}</p>}
                        <Link id={s.src} />
                      </div>
                    ),
                )}
              </details>
            ))}
            <h3>工具箱</h3>
            <p>
              绝缘垫、护目镜、零件盘、批头与合适扭矩工具、卡尺、热缩管、剥线钳、排烟设备、焊台与练习板、万用表、限流电源、带保护的测试转接头、假负载、USB
              数据线与可读写日志的电脑。
            </p>
          </>
        )}
        {tab === 1 && (
          <>
            <h3>实物与练习分开记录</h3>
            <p>
              论文确定
              D435，仓库给出平台选项。电调、接收机、供电分支等采用示例。这里记录的是你的实物，填写型号、孔距、线序和证据，随档案保存。表格仅用于核对。
            </p>
            <table>
              <thead>
                <tr>
                  <th>部件</th>
                  <th>参考选型</th>
                  <th>数量</th>
                  <th>依据</th>
                  <th>实物记录</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <button onClick={() => select(p.id)}>
                        <Thumb id={p.id} />
                        {p.name}
                      </button>
                    </td>
                    <td>{p.model}</td>
                    <td>{p.qty}</td>
                    <td>{p.level}</td>
                    <td>
                      <input
                        aria-label={p.name + '实测'}
                        value={save.notes[p.id] || ''}
                        placeholder="待核实"
                        onChange={(e) => update({ notes: { ...save.notes, [p.id]: e.target.value } })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {tab === 2 && (
          <>
            <h3>螺钉旋入量计算</h3>
            <p>
              以非沉头螺钉为例。量头下的杆长，减去所有夹层厚度。旋入量需同时满足最小咬合和最大深度。以下只比对
              D435 后孔上限。
            </p>
            <div className="calc">
              {['杆长 mm', '夹层 mm', '垫片 mm'].map((l, i) => (
                <label key={i}>
                  {l}
                  <input
                    type="number"
                    min="0"
                    step=".1"
                    value={size[i]}
                    onChange={(e) => resize(size.map((v, j) => (i === j ? Number(e.target.value) : v)))}
                  />
                </label>
              ))}
              <strong>{depth.toFixed(2)} mm</strong>
            </div>
            <div className="tip">
              {size.some((x) => x < 0) || depth <= 0
                ? '尺寸有误或无法咬合。'
                : depth > 3
                  ? '超过 D435 后孔 3 mm 限制，不能使用。'
                  : '未超过 D435 后孔上限，还需核对最小咬合、夹层公差和厂家要求。'}
            </div>
            <table>
              <tbody>
                {[
                  ['位置', '练习数量', '规格及依据'],
                  ['电机底座', '4 × 4', 'SPEEDX2 示例 M2×6。随件也有 M2×8，须测量选择'],
                  ['上下板', '5 柱 + 10 钉', 'CAD 柱名 M3×35。两端 M3×6 仅为练习'],
                  ['堆栈', '4 套', '20×20 孔距，柱、绝缘垫、软套、螺母按堆高配'],
                  ['D435 后孔', '2 颗', 'M3，45 mm 孔距，最大旋入 3 mm。M3×5 为演算'],
                  ['桨毂', '4 组', '孔距、轴型、厚度与锁固件一并核对'],
                  ['护圈、主机、转接座', '待核', '模型合并显示。需实际 CAD 和所购套件清单'],
                ].map((r) => (
                  <tr key={r[0]}>
                    {r.map((c) => (
                      <td key={c}>{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <Link id="cam" />
          </>
        )}
        {tab === 3 && (
          <>
            <h3>NxtPX4v2 专用</h3>
            <p>
              正面按厂图 USB 在左、箭头朝上。背面按另一张厂图 USB
              在右。不要从线色或插头背面套用顺序。两端分别画图，断电后逐芯测通断、排除相邻短路。
            </p>
            <Pinout />
            {[
              ['正面顶端 · 左至右', 'GND VBAT PWM4 PWM3 PWM2 PWM1 RX7 Curr'],
              ['正面右上 RC · 上至下', 'RX5 TX5 5V GND'],
              ['背面下方 TELEM2 · 左至右', 'GND 5V TX RX'],
              ['背面上方 GPS2 / O3 · 左至右', 'SBUS GND RX3 TX3 GND 12V'],
            ].map(([name, pins]) => (
              <div key={name}>
                <h3>{name}</h3>
                <div className="pins">
                  {pins.split(' ').map((pin, i) => (
                    <b key={i} className={/V/.test(pin) ? 'red' : ''}>
                      {pin}
                    </b>
                  ))}
                </div>
              </div>
            ))}
            <div className="tip">
              背面有 12V 接口，不能接 5V 外设。AM32 示例的 NC 不用，飞控 RX7 悬空。背面 TELEM2
              只连地和两根数据线。其他板型须重新制表。
            </div>
            <p>
              <Link id="top" />　<Link id="bottom" />　<Link id="esc" />
            </p>
          </>
        )}
        {tab === 5 && <Guide />}
        {tab === 4 && (
          <>
            <h3>研究范围与证据</h3>
            <p>
              图 10 中间为 Stereo。四鱼眼虚拟双目、RGB-D L515 与 Stereo 不共用视觉配置。Fusion 公开码
              hkustUAV，装配树是 Multi-fisheye，含 2006 电机占位，与 README
              两档电机不同。本模型按论文外观和部件功能重建，未验证加工尺寸。
            </p>
            <p>
              本地实验室交接记录 B04 可见 Holybro Kakute H7 V1.3，B01 的 RadioLink
              子型号待核。不可把参考平台直接当成手中实物。
            </p>
            <div className="links">
              {Object.keys(sources).map((k) => (
                <Link key={k} id={k} />
              ))}
            </div>
          </>
        )}
      </article>
    </div>
  )
}
initScene()
createRoot(document.getElementById('root')!).render(<App />)
