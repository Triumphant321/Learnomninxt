import { useEffect, useMemo, useState, useRef } from 'react'
import { Vector3 as V } from 'three'
import {
  Check,
  ArrowRight,
  Undo2,
  Scan,
  Drill,
  Box,
  ChevronRight,
  TriangleAlert,
  RotateCcw,
} from 'lucide-react'
import { models } from './Scene'
import { RigView, installedSkins, oriented, type Aim, type Host } from './RigView'
import { inspect, type Issue } from './clearance'
import { holes, initialScrew, route, seats, shaft, type Rig, type Screw } from './fabrication'
import {
  blockers,
  lessonOf,
  missing,
  partName,
  placed,
  sequence,
  structure,
  tighten,
  torqueState,
  type Plane,
} from './airframe'
import { allWires, same } from './circuit'
import './aircraft.css'

export type Station = {
  plane: Plane
  save: (p: Plane, msg: string) => void
  to: (n: number, id?: string) => void
  open: boolean
  close: () => void
}
const home: Aim = { at: new V(0, 8, 0), span: 280 }
const ignore = () => {}
export function AirView({
  host,
  rig,
  aim = home,
  bolt,
  issues = [],
  pick = ignore,
}: {
  host: Host
  rig: Rig
  aim?: Aim
  bolt?: Screw
  issues?: Issue[]
  pick?: (id: string) => void
}) {
  return (
    <RigView
      host={host}
      rig={rig}
      mode={bolt ? 'bolt' : 'audit'}
      aim={aim}
      index={-1}
      handle={-1}
      end={0}
      from=""
      board=""
      black=""
      red=""
      bolt={bolt || initialScrew('m0s0')}
      issues={issues}
      heating={false}
      cooling={false}
      heat={0}
      canHeat={false}
      begin={ignore}
      release={ignore}
      choose={ignore}
      pickLine={ignore}
      pickHole={pick}
      movePoint={ignore}
      inspect={ignore}
      onEnd={ignore}
    />
  )
}
export function AirStatus({ plane }: { plane: Plane }) {
  const pos = useMemo(() => oriented(plane.yaw), [plane.yaw])
  const count = allWires.filter((w) =>
    plane.rig.lines.some(
      (c) =>
        same(c, w) &&
        c.cut &&
        !route(c, pos).short &&
        (c.wear || 0) < 100 &&
        c.ends.every((e) => e.joint === '合格'),
    ),
  ).length
  return (
    <div className="airStatus">
      <span>
        部件{' '}
        <b>
          {plane.parts.length} / {structure.length}
        </b>
      </span>
      <span>
        螺钉{' '}
        <b>
          {plane.rig.screws.length} / {holes.length}
        </b>
      </span>
      <span title="两端合格、长度足够且与参考端子一致">
        线表{' '}
        <b>
          {count} / {allWires.length}
        </b>
      </span>
    </div>
  )
}
const firstMissing = (p: Plane) => sequence.find((k) => !placed(p, k)) || 'base'
const screwof = (p: Plane, id: string) => p.rig.screws.find((s) => s.hole === id)
export function Assembly({
  plane,
  save,
  to,
  open,
  close,
  jump,
  reset,
  copy,
  hasOld,
}: Station & { jump?: string; reset: () => void; copy: () => void; hasOld: boolean }) {
  const { parts, rig } = plane
  const [id, set] = useState(jump && sequence.includes(jump) ? jump : firstMissing(plane))
  const [aim, view] = useState(home)
  const [yaw, turn] = useState(plane.yaw)
  const [length, size] = useState(6)
  const [torque, adjust] = useState(100)
  const [prior, undo] = useState<Plane[]>([])
  const [notice, say] = useState('')
  const [tab, panel] = useState(0)
  const right = useRef<HTMLDivElement>(null)
  const already = placed(plane, id)
  const hole = seats[id],
    lesson = lessonOf(id)
  const absent = missing(plane, id),
    deps = already ? blockers(plane, id) : []
  const fitted = screwof(plane, id)
  const bolt = hole && !absent.length ? { ...(fitted || initialScrew(id)), length, torque } : undefined
  const guide = firstMissing(plane)
  const selected = useRef<HTMLButtonElement>(null)
  const change = (k: string) => {
    set(k)
    say('')
    close()
    view(home)
  }
  useEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest' })
    right.current?.scrollTo(0, 0)
    const h = seats[id]
    if (h) {
      size(fitted?.length ?? initialScrew(id).length)
      adjust(fitted?.torque ?? 100)
      view({
        at: h.at,
        span: id.startsWith('m') ? 72 : 96,
        side: id.startsWith('low') ? 'bottom' : id.startsWith('cam') ? 'back' : 'front',
      })
    } else view(home)
    turn(plane.yaw)
  }, [id, tab])
  const collisions = useMemo(() => {
    if (!bolt) return []
    return inspect(
      { ...rig, screws: [...rig.screws.filter((s) => s.hole !== id), bolt] },
      oriented(plane.yaw),
      installedSkins(plane),
      parts,
    ).filter((a) => a.hole === id)
  }, [rig, id, length, parts, plane.yaw])
  function apply(next: Plane, msg: string, advance = true) {
    undo([...prior.slice(-69), plane])
    save({ ...next, checks: [] }, msg)
    if (advance) change(firstMissing(next))
    say(msg)
  }
  function mount(applied = torque) {
    if (absent.length || (already && !hole)) return
    if (bolt) {
      adjust(applied)
      const installed = tighten(bolt, applied)
      apply(
        { ...plane, rig: { ...rig, screws: [...rig.screws.filter((s) => s.hole !== id), installed] } },
        partName(id) +
          ' · M' +
          bolt.diameter +
          '×' +
          bolt.length +
          ' · 扭矩 ' +
          applied +
          ' · ' +
          torqueState(installed),
        !already,
      )
    } else
      apply(
        { ...plane, parts: [...parts, id], yaw: id === 'fc' ? yaw : plane.yaw },
        '装入 ' + partName(id) + (id === 'fc' ? ' · 朝向 ' + yaw + '°' : ''),
      )
  }
  const target = !already && !hole && !absent.length ? id : undefined
  const used = parts.length + rig.screws.length
  return (
    <main className="wholeRig v4">
      <aside className={'left ' + (open ? 'open' : '')}>
        <div className="leftTitle">
          <strong>装配清单</strong>
          <small>
            {used} / {sequence.length}
          </small>
        </div>
        <div className="rigTabs">
          {['全部', '待安装', '已装入'].map((s, i) => (
            <button key={s} className={tab === i ? 'chosen' : ''} onClick={() => panel(i)}>
              {s}
            </button>
          ))}
        </div>
        <div className="scroll airList">
          {sequence.map((k, i) => {
            const done = placed(plane, k)
            if ((tab === 1 && done) || (tab === 2 && !done)) return null
            const warn = done && seats[k] && torqueState(screwof(plane, k)) !== '稳定'
            return (
              <button
                key={k}
                data-item={k}
                ref={k === id ? selected : null}
                className={k === id ? 'chosen' : ''}
                onClick={() => change(k)}
              >
                {done ? (
                  warn ? (
                    <TriangleAlert color="#d95222" />
                  ) : (
                    <Check color="#168376" />
                  )
                ) : seats[k] ? (
                  <Drill />
                ) : (
                  <Box />
                )}
                <span>{partName(k)}</span>
                <small>{String(i + 1).padStart(2, '0')}</small>
              </button>
            )
          })}
        </div>
        <button className="resume" onClick={() => change(guide)}>
          定位下一件 <ChevronRight size={15} />
        </button>
      </aside>
      <div className="desk">
        <div className="rigTools">
          <AirStatus plane={plane} />
        </div>
        <AirView
          host={{
            parts,
            yaw: id === 'fc' && !already ? yaw : plane.yaw,
            solid: true,
            target,
            mount: () => mount(),
            drive: bolt ? mount : undefined,
          }}
          aim={aim}
          rig={rig}
          bolt={bolt}
          pick={change}
        />
        <div className="rigGuide">
          {notice ||
            (target
              ? '把下方待装件拖到绿色十字，或直接点定位点。拖空白旋转，滚轮缩放。'
              : hole
                ? '点孔位选螺钉。橙线为杆长，红片为净空边界。'
                : '在清单选择装配位置，或检查已装件。')}
        </div>
        <div className="rigFoot">
          <button
            disabled={!prior.length}
            onClick={() => {
              const p = prior.at(-1)!
              undo(prior.slice(0, -1))
              save({ ...p, checks: [] }, '撤销上次装配')
              change(firstMissing(p))
            }}
          >
            <Undo2 />
            撤销
          </button>
          <span>断供 · 无桨</span>
          <b>{used === sequence.length ? '机械件已齐' : '第 ' + (sequence.indexOf(id) + 1) + ' 位'}</b>
          <button onClick={() => to(5)}>
            去接线 <ArrowRight />
          </button>
        </div>
      </div>
      <aside className="right">
        <div className="detailScroll rigPanelHolder" ref={right}>
          <div className="rigPanel">
            <div className="rigBadge">
              {lesson.group}　/　{already ? '已装入' : absent.length ? '缺少支撑' : '待安装'}
            </div>
            <h2>{partName(id)}</h2>
            {absent.length > 0 ? (
              <>
                <p>这些支撑位置尚未就绪，请先安装。</p>
                {absent.map((k) => (
                  <button key={k} className="wide" onClick={() => change(k)}>
                    {partName(k)} <ArrowRight />
                  </button>
                ))}
              </>
            ) : bolt ? (
              <>
                <div className="rigCard">
                  M{bolt.diameter} × {bolt.length}　·　旋入 {shaft(bolt).depth.toFixed(1)} mm
                  <br />
                  有效区间 {hole.min}–{hole.max} mm　·　余隙 {shaft(bolt).gap.toFixed(1)} mm
                </div>
                <div className="rigRow lengths">
                  {[4, 5, 6, 8, 10].map((n) => (
                    <button key={n} className={n === length ? 'chosen' : ''} onClick={() => size(n)}>
                      {n} mm
                    </button>
                  ))}
                </div>
                <h3>扭矩扳手　{torque} / 150</h3>
                <div className="torqueBar">
                  <i style={{ left: torque / 1.5 + '%' }} />
                </div>
                <input
                  aria-label="装配扭矩"
                  type="range"
                  min="0"
                  max="150"
                  value={torque}
                  onChange={(e) => adjust(+e.target.value)}
                />
                <div className="rigRow">
                  {[60, 100, 135].map((n) => (
                    <button key={n} className={n === torque ? 'chosen' : ''} onClick={() => adjust(n)}>
                      {n === 60 ? '轻拧' : n === 100 ? '目标' : '过拧'} {n}
                    </button>
                  ))}
                </div>
                <p>教学区间 80–120，不能换算为实机扭矩。过松易振松，过拧损伤螺纹，需拆下换件。</p>
                {collisions.map((q, i) => (
                  <div className="bad" key={i}>
                    {q.what}
                  </div>
                ))}
                <button data-seat className="primary" onClick={() => mount()}>
                  <Drill />
                  {already ? '重新施拧' : '装入并施拧'} · {torqueState(bolt)}
                </button>
                <button className="wide" onClick={() => to(5, id)}>
                  调整直径、垫片与偏心
                </button>
              </>
            ) : (
              <>
                <div className="airPart">
                  <span>{lesson.choices?.[0]}</span>
                  <small>{lesson.tool}</small>
                </div>
                <p>{lesson.detail}</p>
                {id === 'fc' && (
                  <>
                    <h3>飞控箭头 · 相对机头</h3>
                    <div className="rigRow">
                      {[0, 90, 180, 270].map((n) => (
                        <button
                          key={n}
                          disabled={already}
                          className={yaw === n ? 'chosen' : ''}
                          onClick={() => turn(n)}
                        >
                          {n}°
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {target && (
                  <button className="primary" data-seat onClick={() => mount()}>
                    安装当前件 <ArrowRight />
                  </button>
                )}
                <button
                  className="wide"
                  onClick={() =>
                    view({ at: models[id].at, span: ['base', 'guard'].includes(id) ? 267 : 105 })
                  }
                >
                  <Scan />
                  查看安装区域
                </button>
              </>
            )}
            {already && id !== 'base' && (
              <>
                <button
                  className="wide"
                  disabled={!!deps.length}
                  onClick={() => {
                    apply(
                      {
                        ...plane,
                        parts: parts.filter((k) => k !== id),
                        rig: { ...rig, screws: rig.screws.filter((s) => s.hole !== id) },
                        yaw: id === 'fc' ? 0 : plane.yaw,
                      },
                      '拆下 ' + partName(id),
                      false,
                    )
                    if (hole) {
                      adjust(100)
                      size(initialScrew(id).length)
                    }
                  }}
                >
                  拆下当前件
                </button>
                {!!deps.length && <p>先拆除 {deps.join('、')}。</p>}
              </>
            )}
            {guide !== 'base' && guide !== id && (
              <button className="wide" onClick={() => change(guide)}>
                下一件 · {partName(guide)}
              </button>
            )}
            {hole && <p>{lesson.detail}</p>}
            <div className="airAdvice">
              <b>装配提示</b>
              <p>{lesson.reason}</p>
              <p>可随时切到整机工坊。先接下层线束再合盖。你装过的零件、螺钉和线会留在本机。</p>
            </div>
            <details>
              <summary>管理本机</summary>
              {hasOld && (
                <button className="wide" onClick={copy}>
                  从第三版工坊复制
                </button>
              )}
              <button className="wide" onClick={reset}>
                <RotateCcw />
                重置当前飞机
              </button>
            </details>
          </div>
        </div>
      </aside>
    </main>
  )
}
