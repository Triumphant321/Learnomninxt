import { chromium, expect } from '@playwright/test'
import { allWires } from '../src/circuit.ts'
import { sequence, validPlane } from '../src/airframe.ts'
import { method } from '../src/fabrication.ts'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
mkdirSync('test-results', { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const p = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
const errors = []
p.on('pageerror', (e) => {
  errors.push(e.message)
  console.error(e)
})
p.on('dialog', (d) => d.accept())
p.setDefaultTimeout(6500)
const l = (s) => p.locator(s)
const b = (name) => p.getByRole('button', { name, exact: true })
const click = (name) => b(name).click()
const shot = async (name) => {
  await p.mouse.move(3, 3)
  await p.waitForTimeout(300)
  await p.screenshot({ path: 'test-results/' + (full ? 'built-' : '') + name + '.png' })
}
const port = (id) => l('[data-port="' + id + '"]').click()
const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('omninxt-class-1')))
const state = async () => {
  const save = await data()
  return save.sample ? save.demo : save.plane
}
const status = (t) => expect(l('.rigGuide')).toContainText(t)
const item = (id) => l('[data-item="' + id + '"]').click()
const seat = () => l('[data-seat]').click()
const power = async () => {
  await l('.noProp input').check()
  await click('模拟上电')
}
const lab = async () => {
  await click('调试实验室')
  await power()
}
const range = async (name, n) => {
  const box = p.getByLabel(name, { exact: true })
  await box.press('Home')
  for (let i = 0; i < n; i++) await box.press('ArrowRight')
}
const full = process.argv.includes('--full')
async function wire(a, z, i) {
  await click('备料并定位起点')
  await port(a)
  await port(z)
  if (i === 0) {
    await click('加走线点')
    await click('收紧扎带 · 55')
    const tie = (await state()).rig.lines[0].ties[0]
    expect(tie.foot.length).toBe(3)
    expect((await state()).parts.includes(tie.support)).toBeTruthy()
    await click('删除走线点')
    await status('剪开')
    await click('单看此线')
    await click('放大固定点')
    await click('隐藏标记')
    await shot('air-tie')
    await click('显示标记')
    await click('恢复整机')
  }
  await click('路径 + 2 mm')
  await click('裁线')
  await click('加工两端')
  for (const k of [a, z]) {
    if (k === z) await click('B · 待加工')
    if (method(k) === '插接') await click('插入接头')
    else {
      await p.getByRole('button', { name: /^剥线 \d mm$/ }).click()
      if (method(k) === '压接') await click('压紧端子')
      else {
        await l('.ironButton').click({ delay: 1510 })
        await expect(l('.ironButton')).toContainText('按住加热')
      }
    }
    await expect(b((k === z ? 'B' : 'A') + ' · 合格')).toBeVisible()
  }
  await click('下一根线')
}
try {
  await p.goto(pathToFileURL(resolve('release/OmniNxt Stereo.html')).href)
  await click('从空底板装机')
  await expect(l('.airStatus')).toContainText('1 / 38')
  await shot('air-start')
  await b('拖动待装件').dragTo(b('安装到定位点'))
  await expect(l('.airStatus')).toContainText('2 / 38')
  await click('整机工坊')
  await expect(l('[data-port]')).toHaveCount(0)
  await click('装配工位')
  for (const [i, id] of sequence.entries()) {
    if (i < 2) continue
    await expect(l('[data-item].chosen')).toHaveAttribute('data-item', id)
    if (id === 'm0s0') await click('轻拧 60')
    if (id === 'm0s2') {
      await b('手动拧紧').click({ delay: 1560 })
      const s = (await state()).rig.screws.find((s) => s.hole === id)
      expect(s.torque).toBeGreaterThanOrEqual(80)
      expect(s.torque).toBeLessThanOrEqual(120)
      continue
    }
    if (id === 'm0s1') await shot('air-bolt')
    if (id === 'fc') await shot('air-assembly')
    await seat()
  }
  const built = await state()
  expect(validPlane(built)).toBeTruthy()
  expect(built.parts.length).toBe(38)
  expect(built.rig.screws.length).toBe(28)
  expect(built.rig.screws[0].torque).toBe(60)
  console.log('PASS airframe from bare plate, hand drag + every seat')
  await click('去接线')
  await expect(l('[data-port]')).toHaveCount(76)
  for (const [i, w] of allWires.entries()) {
    if (!full && i) break
    console.log(i + 1, w.a, w.b)
    await wire(w.a, w.b, i)
  }
  await click('测量')
  await click('通断')
  await port('M1A')
  await port('EM1A')
  await expect(l('.rigLCD output')).toContainText(')))')
  await click('记录测量')
  if (full) writeFileSync('test-results/handmade.json', JSON.stringify(await data()))
  await p.reload()
  await lab()
  if (!full) {
    await status('飞控无心跳')
    await click('体验独立样机')
    await power()
  }
  await status('飞控启动')
  await click('输出与旋向')
  await click('点动 M1　右前 · CCW')
  if (!full) await status('位置与旋向一致')
  else await status('固定异常')
  await click('装配工位')
  await item('m0s0')
  await click('轻拧 60')
  await seat()
  await lab()
  await click('输出与旋向')
  await click('点动 M1　右前 · CCW')
  await status('固定异常')
  await shot('air-fault')
  await click('装配返修')
  await item('m0s0')
  await click('目标 100')
  await seat()
  await lab()
  await click('振动耐久')
  await click('运行一批')
  await status('激振 100 周期')
  await shot('air-wear')
  await expect(b('运行一批')).toBeEnabled()
  expect((await state()).cycles).toBe(100)
  await click('立即断供')
  await click('供电与自检')
  await power()
  await click('姿态与减振')
  await range('机体右倾', 50)
  await click('记录姿态检查')
  await status('姿态响应与机体一致')
  await click('遥控与失联')
  await click('模拟对频')
  await p.getByLabel('横滚摇杆').press('End')
  await click('记录通道')
  await status('已收到')
  await click('关闭模拟发射机')
  await status('失联保护')
  await click('视觉与串口')
  await click('记录链路检测')
  await status('图像稳定')
  await click('输出与旋向')
  for (const [i, n] of ['右前 · CCW', '左后 · CCW', '左前 · CW', '右后 · CW'].entries()) {
    await click('点动 M' + (i + 1) + '　' + n)
    await status('位置与旋向一致')
    if (i === 0) await shot('air-live')
  }
  await expect(l('.checkGrid .pass')).toHaveCount(10)
  const running = await state()
  expect(running.rig.screws[0].torque).toBeLessThan(100)
  expect(running.rig.lines.some((c) => c.wear > 0)).toBeTruthy()
  expect(validPlane(running)).toBeTruthy()
  await click('整机工坊')
  await click('线材 34')
  await l('.rigLine').first().click()
  await click('移除这根线')
  expect((await state()).checks.length).toBe(0)
  await lab()
  await click('输出与旋向')
  await click('点动 M1　右前 · CCW')
  await status('缺相')
  const exported = p.waitForEvent('download')
  await click('学习档案')
  await click('导出 JSON')
  const file = await (await exported).path()
  await p.keyboard.press('Escape')
  if (!full) {
    await click('返回我的飞机')
    expect((await state()).rig.lines[0].ties[0].tension).toBe(55)
    expect((await state()).rig.lines.length).toBe(1)
  }
  await click('学习档案')
  await l('input[type=file]').setInputFiles(file)
  await expect(l('.toast')).toContainText('已恢复')
  expect((await state()).rig.lines.length).toBe(33)
  await click('调试实验室')
  await expect(l('.scope')).toContainText('电源断开')
  await click('振动耐久')
  await click('1500 周期')
  await click('2 ×')
  await click('运行一批')
  await expect(b('运行一批')).toBeEnabled()
  const worn = await state()
  expect(worn.rig.lines.some((c) => c.wear === 100)).toBeTruthy()
  await l('.wearRow').first().click()
  await expect(l('.rigPanel')).toContainText('换新料')
  await click('换新料')
  const replacement = (await state()).rig.lines.find((c) => !c.cut)
  expect(replacement.wear).toBe(0)
  expect(replacement.ends.every((e) => e.joint === '待加工')).toBeTruthy()
  for (const [width, height] of [
    [1280, 720],
    [1024, 768],
    [390, 844],
    [1920, 1080],
  ]) {
    await p.setViewportSize({ width, height })
    for (const n of ['装配工位', '整机工坊', '调试实验室']) {
      await click(n)
      await expect(l('body')).toHaveJSProperty('scrollWidth', width)
    }
  }
  expect(errors).toEqual([])
  console.log(
    'PASS shared airframe wiring, live diagnostics, repair, fatigue, ten bench checks, export and layouts',
  )
} catch (e) {
  console.log((await l('body').innerText()).slice(-700))
  await shot('air-error')
  throw e
} finally {
  await browser.close()
}
