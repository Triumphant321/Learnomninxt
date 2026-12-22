import { chromium, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdirSync, readFileSync } from 'node:fs'
import { allWires, areas, byArea, faultCases } from '../src/circuit.ts'
mkdirSync('test-results', { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', (e) => {
  console.error(e)
  errors.push(e.message)
})
page.on('dialog', (d) => d.accept())
page.setDefaultTimeout(4800)
const loc = (s) => page.locator(s)
const click = (name) => page.getByRole('button', { name, exact: true }).click()
const pin = (id) => loc('[data-labelpin="' + id + '"]')
const pad = (id) => loc('[data-pad="' + id + '"]')
const area = (id) => loc('.areaRow').nth(areas.indexOf(byArea[id])).click()
const shot = async (name) => {
  await page.mouse.move(2, 2)
  await page.waitForTimeout(260)
  await page.screenshot({ path: 'test-results/' + name + '.png' })
}
const read = (expected) => expect(loc('.meterLCD output')).toHaveAttribute('data-value', expected)
const probe = async (a, b) => {
  await click('黑表笔')
  await pin(a).click()
  await pin(b).click()
}
const wire = async (a, b) => {
  await click('接线')
  await pin(a).dragTo(pin(b))
}
const cut = async (a) => {
  await click('拆线')
  await pin(a).click()
}
const choose = (i) => page.getByLabel('选择排故任务').selectOption(String(i))
const save = async () => {
  const event = page.waitForEvent('download')
  await click('学习档案')
  await click('导出 JSON')
  const data = JSON.parse(readFileSync(await (await event).path(), 'utf8'))
  await page.keyboard.press('Escape')
  return data
}
const load = async (data) => {
  await click('学习档案')
  await loc('input[type=file]').setInputFiles({
    name: 'class.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await expect(loc('.toast')).toContainText('已恢复')
}
try {
  const file = resolve('release/OmniNxt Stereo.html')
  expect(readFileSync(file).equals(readFileSync('../OmniNxt Stereo.html'))).toBeTruthy()
  await page.goto(pathToFileURL(file).href)
  await click('电路工坊')
  await expect(loc('.scope canvas')).toBeVisible()
  await pad('X-').dragTo(pad('B-'))
  await wire('X+', 'B-')
  await expect(loc('.leadRow')).toHaveCount(2)
  await page.reload()
  await click('电路工坊')
  await expect(loc('.leadRow')).toHaveCount(2)
  await click('限流供电')
  await expect(loc('.elAdvice')).toContainText('保护')
  await click('通断')
  await loc('[data-probe=black]').dragTo(pad('X-'))
  await loc('[data-probe=red]').dragTo(pad('X+'))
  await read('0.24 Ω')
  await cut('X+')
  await read('OL')
  await click('撤销接线')
  await read('0.24 Ω')
  await click('改接')
  await pin('B-').click()
  await loc('.miniPop button').filter({ hasText: 'XT60 + ↔ BAT−' }).click()
  await pin('B+').click()
  await read('OL')
  await expect(loc('.leadRow')).toHaveCount(2)
  await pad('B+').dragTo(pad('C+'))
  await expect(loc('.leadRow').last()).toContainText('电容 +')
  await click('撤销接线')
  await expect(loc('.leadRow').last()).toContainText('BAT+')
  await click('V⎓')
  await click('限流供电')
  await read('22.84 V')
  await click('Ω')
  await expect(loc('.elAdvice')).toContainText('带电禁止')
  await click('接线')
  await expect(loc('.elAdvice')).toContainText('锁定')
  await click('改接')
  await expect(loc('.elAdvice')).toContainText('锁定')
  await probe('B+', 'B-')
  await read('-22.84 V')
  await page.reload()
  await click('电路工坊')
  await expect(loc('.taskTop')).toContainText('断供')
  await click('载入标准线束')
  await click('限流供电')
  await expect(loc('.shopStatus .lit')).toHaveCount(5)
  await probe('B-', 'B+')
  await area('rc')
  await click('红表笔')
  await pin('FV').click()
  await read(/5\.0\d V/)
  await click('断开供电')
  await area('output')
  await click('Ω')
  await probe('OP', 'JP')
  await read('0.18 Ω')
  await click('模拟接触不良 OUT+ ↔ VIN')
  await read('8.12 Ω')
  await click('恢复接触 OUT+ ↔ VIN')
  await read('0.18 Ω')
  await click('收表笔')
  await click('接线')
  await area('stack')
  await shot('shop')
  await click('放大针脚')
  await shot('detail')
  await cut('E4')
  await click('接线')
  await pad('E4').dragTo(pad('F4'))
  await expect(loc('.leadRow')).toHaveCount(7)
  await click('复位视角')
  await click('机身透视')
  await shot('airframe')
  await click('局部特写')
  for (const [i, job] of faultCases.entries()) {
    console.log('Test', job.title)
    await choose(i)
    if (i === 0) {
      await click('限流供电')
      await expect(loc('.shopStatus .lit')).toHaveCount(4)
      await expect(loc('.shopStatus span').nth(3)).not.toHaveClass('lit')
      await click('断开供电')
    }
    if (i === 2) {
      await click('限流供电')
      await expect(loc('.shopStatus .lit')).toHaveCount(4)
      await expect(loc('.shopStatus span').nth(4)).not.toHaveClass('lit')
      await probe('JG', 'JP')
      await read(/8\.99 V|9.00 V/)
      await click('记录读数')
      await shot('drop')
      await click('断开供电')
    }
    await click(i === 2 ? 'Ω' : '通断')
    await probe(...job.pair)
    await read(['OL', '0.18 Ω', '8.12 Ω', 'OL', 'OL'][i])
    await click('记录读数')
    await expect(loc('.stages li.active')).toHaveCount(2)
    if (i === 0) await wire('RG', 'FG')
    if (i === 1) {
      await cut('B+')
      await loc('.miniPop button').filter({ hasText: 'BAT+ ↔ BAT−' }).click()
    }
    if (i === 2) {
      await cut('OP')
      await wire('OP', 'JP')
    }
    if (i === 3) {
      await click('改接')
      await pin('UT').dragTo(pin('UR'))
      await pin('UR').click()
      await loc('.miniPop button').filter({ hasText: 'RX4 ↔ RX' }).click()
      await pin('UT').click()
    }
    if (i === 4) await wire('IP', 'BP')
    await read(i === 1 ? 'OL' : '0.18 Ω')
    await click('记录读数')
    await expect(loc('.stages li.active')).toHaveCount(3)
    await click('V⎓')
    await click('限流供电')
    await expect(loc('.shopStatus .lit')).toHaveCount(5)
    await click('断开供电')
  }
  console.log('PASS five fault diagnoses')
  const data = await save()
  expect(data.shop.w).toHaveLength(allWires.length)
  expect(data.index).toBe(0)
  await click('清空工坊')
  await load(data)
  await click('电路工坊')
  await expect(loc('.stages li.active')).toHaveCount(3)
  const old = {
    version: 1,
    index: 29,
    done: [4, 1],
    notes: { fc: 'v1 test' },
    guide: true,
    learned: [],
    log: [],
  }
  await load(old)
  await click('继续学习')
  await expect(loc('.instruction .eyebrow span')).toHaveText('2 / 7')
  await wire('E0', 'F1')
  await page.reload()
  await click('继续学习')
  await expect(pin('F1')).toContainText('2')
  await expect(loc('.trainRight .primary')).toBeDisabled()
  expect((await save()).notes.fc).toBe('v1 test')
  console.log('PASS V1 migration, V2 archive and retained wrong wiring')
  await click('电路工坊')
  await click('复制主线接线到工坊')
  await area('stack')
  await expect(pin('F1')).toContainText('2')
  await expect(loc('.leadRow')).toHaveCount(3)
  await click('载入标准线束')
  await area('stack')
  for (const [width, height] of [
    [1280, 720],
    [1024, 768],
    [390, 844],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    await shot('shop-' + width)
    await expect(loc('body')).toHaveJSProperty('scrollWidth', width)
    const b = await loc('.electric').boundingBox(),
      t = await loc('.meterDock').boundingBox()
    expect(t.y + t.height).toBeLessThanOrEqual(b.y + b.height + 1)
    for (const id of ['E0', 'E6', 'F0', 'F6']) await pin(id).click({ trial: true })
  }
  expect(errors).toEqual([])
  console.log('PASS workshop sizes and end terminals')
} catch (e) {
  await shot('workshop-failure')
  throw e
} finally {
  await browser.close()
}
