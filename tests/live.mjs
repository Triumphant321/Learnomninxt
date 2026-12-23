import { Vector3 } from 'three'
import { reference } from '../src/airframe.ts'
import { pins } from '../src/circuit.ts'
import { hardware, factory } from '../src/avionics.ts'
import { buildSpec } from '../src/bridge.ts'
import { chromium, expect } from '@playwright/test'
import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'

const keyfile = '.runtime/testkey.local'
const old = existsSync(keyfile) ? readFileSync(keyfile, 'utf8') : ''
const server = spawn(resolve('.venv/Scripts/python.exe'), ['-u', 'sitl/server.py', '--test'], {
  stdio: 'inherit',
  windowsHide: true,
})
const stop = new Promise((done) => server.on('exit', done))
let token = '',
  p,
  browser
const call = async (action, data = {}) => {
  const r = await fetch('http://127.0.0.1:18790/' + action, {
    method: 'POST',
    headers: { 'X-StereoLab': token },
    body: JSON.stringify(data),
  })
  return await r.json()
}
const until = async (fn, timeout = 32000) => {
  const start = Date.now()
  let d
  do {
    d = await call('state')
    if (d.error) throw Error(d.error)
    if (fn(d)) return d
    await wait(220)
  } while (Date.now() - start < timeout)
  throw Error('timeout ' + JSON.stringify(d).slice(0, 1200))
}
const l = (s) => p.locator(s),
  btn = (name) => p.getByRole('button', { name, exact: true }),
  click = (name) => btn(name).click()
const shot = async (name) => {
  await p.mouse.move(4, 4)
  await wait(240)
  await p.screenshot({ path: 'test-results/six-' + name + '.png' })
}
try {
  mkdirSync('test-results', { recursive: true })
  for (let i = 0; i < 90; i++) {
    if (server.exitCode !== null) throw Error('runner failed')
    if (existsSync(keyfile)) {
      const key = readFileSync(keyfile, 'utf8')
      if (key && key !== old) {
        token = key
        break
      }
    }
    await wait(150)
  }
  if (!token) throw Error('runner timeout')
  expect((await fetch('http://127.0.0.1:18790/state', { method: 'POST' })).status).toBe(403)
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
  p = await browser.newPage({ viewport: { width: 1536, height: 966 } })
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log('ERROR', e.message.slice(0, 200))
  })
  p.on('console', (e) => {
    if (e.type() === 'error') console.log(e.text().split('#')[0].slice(0, 120))
  })
  p.on('dialog', (d) => d.accept())
  p.setDefaultTimeout(13000)
  await p.goto(pathToFileURL(resolve('release/OmniNxt Stereo.html')).href + '#sitl=' + token)
  await expect(l('.sixSteps')).toContainText('127.0.0.1', { timeout: 9000 })
  await expect(btn('启动 PX4 SITL')).toBeDisabled()
  if (process.argv.includes('--handmade')) {
    await click('返回无桨台架')
    await click('学习档案')
    await l('input[type=file]').setInputFiles(resolve('test-results/handmade.json'))
    await expect(l('.toast')).toContainText('已恢复')
    await click('装配工位')
    await l('[data-item=m0s0]').click()
    await click('目标 100')
    await l('[data-seat]').click()
    await click('飞控地面站')
  } else await click('体验独立样机')
  await expect(l('.sixCounts')).toContainText('34 根线')
  await shot('ready')
  await click('启动 PX4 SITL')
  await click('打开 QGroundControl')
  const s = await until((d) => d.px4 && d.qgc && d.prearm && d.controls > 1700 && d.paramCount > 200)
  console.log(
    'PX4, desktop QGC, parameters, controls',
    s.spec.from,
    s.qgcPackets,
    s.requests,
    s.paramCount,
    s.controls,
  )
  await click('请求起飞 2 m')
  await until((d) => d.armed && d.z > 1.3, 24000)
  await l('.six').evaluate((el) => {
    el.scrollTop = 0
  })
  await shot('flight')
  await click('请求降落')
  await until((d) => !d.armed && d.peak > 1.3)
  await click('停止并保存 ULog')
  const first = await until((d) => !d.active && d.log)
  const report = await call('read', { name: first.log })
  console.log(
    first.log,
    first.peak,
    report.steps?.map((x) => x.evidence),
  )
  expect(report.events.some((e) => e.text.includes('Disarmed by landing'))).toBeTruthy()
  expect(report.params.MC_ROLL_P).toBeCloseTo(6.5)
  expect(report.series.rc.some((v) => v === 1)).toBeTruthy()
  expect(report.topics.vehicle_attitude).toBeGreaterThan(80)
  await click('从本次 ULog 排查')
  await expect(l('.sixPlot')).toBeVisible()
  await l('.sixLessons button').nth(2).click()
  await l('.sixPlot').click()
  await l('.sixLessons button').nth(2).click()
  await click('核对证据')
  await l('textarea').fill('先看真值高度，再比对估计值。')
  await click('保存观察')
  await shot('logs')
  const file = p.waitForEvent('download')
  await click('原始 ULog')
  const path = await (await file).path()
  expect(readFileSync(path).subarray(0, 4).toString()).toBe('ULog')
  await l('input[type=file]').setInputFiles(path)
  await expect(l('.sixLessons')).toBeVisible()
  await expect.poll(() => l('select[aria-label="机载日志"]').inputValue()).not.toBe(first.log)
  await click('本地联调')
  await l('summary').first().click()
  await l('[data-rotor="1"]').click()
  await expect(l('.six')).toContainText('桨型需要复核')
  await click('启动 PX4 SITL')
  await until((d) => d.active && d.prearm && d.controls > 1800)
  await click('请求起飞 2 m')
  const bad = await until((d) => !d.active && d.log && d.log !== first.log)
  console.log('wrong prop', bad.log, bad.messages.slice(-3))
  expect(bad.messages.some((x) => x.includes('越界'))).toBeTruthy()
  await click('从本次 ULog 排查')
  await expect(l('.sixPlot')).toBeVisible()
  await p.getByLabel('对照航次').selectOption(first.log)
  await l('.sixLessons button').nth(3).click()
  await click('核对证据')
  await expect(l('.sixPlot path[stroke-dasharray="4 3"]').first()).toBeAttached()
  const align = p.getByLabel('对齐事件')
  await align.selectOption('arm')
  await expect(align.locator('option[value=land]')).toBeDisabled()
  await shot('compare')
  for (const width of [390, 1024, 1280, 1920]) {
    await p.setViewportSize({ width, height: 840 })
    await expect(l('body')).toHaveJSProperty('scrollWidth', width)
  }
  expect(errors).toEqual([])
  // Same model projection for a missing phase, receiver and vision lead.
  const pos = Object.fromEntries(Object.keys(pins).map((k, i) => [k, new Vector3(i, 0, 0)]))
  const a = reference(pos),
    c = factory()
  c.active.MC_ROLL_P = c.next.MC_ROLL_P = 3.5
  a.rig.lines = a.rig.lines.filter((l) => !['M1A', 'RS', 'DC'].includes(l.a))
  const { spec } = buildSpec(a, c, hardware(a, pos), [1, 1, -1, -1], false)
  expect(spec.mapping[0]).toBe(-1)
  expect(spec.receiver || spec.vision).toBeFalsy()
  expect((await call('start', spec)).ok).toBeTruthy()
  await until((d) => d.active && d.px4 && d.controls > 1900)
  await call('stop')
  const broken = await until((d) => !d.active && d.log)
  const br = await call('read', { name: broken.log })
  expect(br.topics.input_rc || 0).toBe(0)
  expect(br.topics.vehicle_visual_odometry || 0).toBe(0)
  expect(br.params.MC_ROLL_P).toBeCloseTo(3.5)
  console.log('PASS removed phase, receiver and camera wires, ULog parameter', br.params.MC_ROLL_P)
  // Repeat with the identical physical aircraft and one changed PX4 descent setting.
  const slow = structuredClone(s.spec)
  slow.params.MPC_LAND_SPEED = 0.3
  expect((await call('start', slow)).ok).toBeTruthy()
  await until((d) => d.active && d.px4 && d.prearm && d.controls > 1700)
  expect((await call('takeoff')).ok).toBeTruthy()
  await until((d) => d.armed && d.z > 1.3, 24000)
  expect((await call('land')).ok).toBeTruthy()
  await until((d) => !d.armed && d.peak > 1.3)
  await call('stop')
  const slowEnd = await until((d) => !d.active && d.log)
  const slowLog = await call('read', { name: slowEnd.log })
  expect(slowLog.corrupt).toBe(false)
  expect(slowLog.params.MPC_LAND_SPEED).toBeCloseTo(0.3)
  expect(slowLog.events.some((e) => e.text.includes('Disarmed by landing'))).toBeTruthy()
  for (const field of ['speed', 'speedTrue']) {
    const descent = (d) =>
      -Math.min(...d.series[field].filter((v, i) => v != null && d.times[i] >= d.anchors.land))
    console.log('Descent', field, first.log, descent(report), slowEnd.log, descent(slowLog))
    expect(descent(slowLog)).toBeGreaterThan(0.15)
    expect(descent(slowLog)).toBeLessThan(descent(report) * 0.8)
  }
  await p.setViewportSize({ width: 1536, height: 966 })
  const flightSelect = p.getByLabel('机载日志', { exact: true })
  await flightSelect.selectOption(slowEnd.log)
  await expect(flightSelect).toHaveValue(slowEnd.log)
  await p.getByLabel('对照航次').selectOption(first.log)
  await align.selectOption('land')
  await l('.sixLessons button').nth(2).click()
  await click('核对证据')
  await click('垂直速度')
  await expect(l('.sixSources')).toContainText('vehicle_local_position_groundtruth.vz')
  await shot('descent')
  expect(errors).toEqual([])
  console.log('PASS real QGC + PX4 SITL takeoff, land, binary logs, comparison and failed rotor')
} catch (e) {
  if (p) {
    console.log((await l('body').innerText()).slice(-620))
    await shot('error')
  }
  console.error(e.message.replaceAll(token, '[key]').slice(0, 960))
  process.exitCode = 1
} finally {
  if (token) await call('shutdown-test').catch(() => {})
  if (browser) await browser.close()
  await stop
}
