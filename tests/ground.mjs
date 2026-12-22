import { chromium, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdirSync, readFileSync } from 'node:fs'
import { validLog } from '../src/dynamics.ts'
import { validController } from '../src/avionics.ts'
mkdirSync('test-results', { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const p = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
const errors = []
p.on('pageerror', (e) => {
  errors.push(e.message)
  console.log('ERROR', e.message)
})
p.on('console', (e) => {
  if (e.type() === 'error') console.log('Console', e.text().slice(0, 120))
})
p.on('dialog', (d) => d.accept())
p.setDefaultTimeout(7400)
const l = (s) => p.locator(s)
const b = (name) => p.getByRole('button', { name, exact: true })
const click = (n) => b(n).click()
const tab = (n) => l('.qside button').filter({ hasText: n }).click()
const label = (name) => p.getByLabel(name, { exact: true })
const status = (t) => expect(l('.qtoast')).toContainText(t)
const shot = async (n) => {
  await p.mouse.move(5, 5)
  await p.waitForTimeout(320)
  await p.screenshot({ path: 'test-results/' + (handmade ? 'built-' : '') + n + '.png' })
}
const handmade = process.argv.includes('--handmade')
const aircraft = async () => {
  const s = await state()
  return s.sample ? s.demo : s.plane
}
const state = async () => p.evaluate(() => JSON.parse(localStorage.getItem('omninxt-class-1')))
const save = async (name) => {
  const ev = p.waitForEvent('download')
  await click(name)
  return (await ev).path()
}
const from = pathToFileURL(resolve('release/OmniNxt Stereo.html')).href
const fit = async (bad) => {
  await tab('飞行检查')
  if (await b('断开全部电源').isEnabled()) await click('断开全部电源')
  await click('打开遥控并收油')
  await click('↺ CCW')
  for (const i of bad ? [2] : [1, 2]) await l('[data-rotor="' + i + '"]').click()
  await click('↻ CW')
  for (const i of bad ? [1, 3, 4] : [3, 4]) await l('[data-rotor="' + i + '"]').click()
  await shot('q-arming')
  await click('接入试飞电池')
  await click('进入试飞场')
  await label('滑动解锁').press('End')
  await click('起飞 1.5 m')
}
try {
  await p.goto(from)
  await click('飞控地面站')
  await tab('固件')
  await click('开始固件升级')
  await status('缺少飞控')
  await tab('飞行检查')
  await expect(l('.qcols')).toContainText('装配不完整')
  if (handmade) {
    await click('返回无桨台架')
    await click('学习档案')
    await l('input[type=file]').setInputFiles(resolve('test-results/handmade.json'))
    await expect(l('.toast')).toContainText('已恢复')
    await click('装配工位')
    await l('[data-item=m0s0]').click()
    await click('目标 100')
    await l('[data-seat]').click()
    expect((await state()).sample).toBeFalsy()
    expect((await aircraft()).rig.lines.length).toBe(34)
    await click('飞控地面站')
  } else await click('体验独立样机')
  await shot('q-overview')
  await tab('固件')
  await click('电池开关')
  await click('开始固件升级')
  await status('断开电池')
  await click('电池开关')
  await click('开始固件升级')
  await click('连接模拟 USB')
  await label('固件镜像').selectOption('1')
  await click('确认安装')
  await status('拒绝写入')
  await label('固件镜像').selectOption('0')
  await click('确认安装')
  await shot('q-flash')
  await click('下一步 · 机架')
  await click('应用并重启')
  await click('下一步 · 参数')
  await click('备份')
  await label('搜索参数').fill('MC_ROLL_P')
  await l('.qparamList button').first().click()
  await label('MC_ROLL_P').fill('99')
  await expect(b('保存参数')).toBeDisabled()
  await label('MC_ROLL_P').fill('5')
  await click('保存参数')
  await shot('q-params')
  await click('恢复备份')
  await expect(label('MC_ROLL_P')).toHaveValue('6.5')
  await tab('电源')
  await label('BAT1_N_CELLS').fill('6')
  await click('保存参数')
  await click('下一步 · 传感器')
  await click('陀螺仪校准')
  await click('模拟晃动 · 中断采样')
  await status('静置')
  await click('陀螺仪校准')
  await status('陀螺仪采样完成')
  for (const f of ['水平朝上', '倒置朝下', '左侧朝下', '右侧朝下', '机头朝下', '机尾朝下']) {
    await click(f)
    await click('加速度计校准')
    await status('加速度计采样完成 · ' + f)
  }
  await shot('q-sensors')
  await click('水平朝上')
  await click('水平校准')
  await status('水平采样完成')
  await click('下一步 · 遥控器')
  console.log('PASS firmware, backup, parameters, battery and IMU')
  await click('打开遥控器')
  await click('接入模拟电池')
  await b('ID SET').click({ delay: 1150 })
  await status('已对频')
  await b('ID SET').dblclick({ delay: 65 })
  await status('SBUS')
  await click('开始行程校准')
  for (const stick of ['左摇杆', '右摇杆']) {
    const r = await label(stick).boundingBox()
    await p.mouse.move(r.x + r.width * 0.5, r.y + r.height * 0.5)
    await p.mouse.down()
    await p.mouse.move(r.x + r.width * 0.045, r.y + r.height * 0.045, { steps: 8 })
    await p.mouse.move(r.x + r.width * 0.954, r.y + r.height * 0.954, { steps: 9 })
    await p.mouse.up()
  }
  await click('回中并收油')
  await click('保存行程')
  await label('横滚映射').selectOption('1')
  await label('横滚映射').selectOption('0')
  await click('模拟失联')
  await click('恢复发射机')
  await shot('q-radio')
  await click('下一步 · 飞行模式')
  await click('下一步 · 执行器')
  await expect(l('.qcols .qWarning')).toHaveCSS('position', 'static')
  await label('确认无桨').check()
  await label('输出 1').selectOption('102')
  await click('点动 1')
  await expect(l('.qcols')).toContainText('与分配不符')
  await label('输出 1').selectOption('101')
  for (let i = 1; i <= 4; i++) {
    await click('点动 ' + i)
    await expect(l('.qcols')).toContainText('MAIN ' + i + ' → M' + i)
  }
  await shot('q-motors')
  await click('计划')
  await l('.qtrack').click({ position: { x: 140, y: 150 } })
  await click('上传到模拟飞控')
  await click('设置')
  console.log('PASS binding, live sticks, endpoints, failsafe and motor assignment')
  await fit(false)
  await p.waitForTimeout(2500)
  await shot('q-flight')
  const before = await l('.qmeters').innerText()
  console.log(before)
  await click('手动')
  const right = await label('右摇杆').boundingBox()
  await p.mouse.move(right.x + right.width / 2, right.y + right.height / 2)
  await p.mouse.down()
  await p.mouse.move(right.x + right.width / 2, right.y + right.height * 0.36, { steps: 4 })
  await p.waitForTimeout(330)
  await p.mouse.up()
  await p.keyboard.down('ArrowRight')
  await p.waitForTimeout(500)
  await p.keyboard.up('ArrowRight')
  await click('悬停')
  await click('降落')
  await click('查看本次日志')
  const first = (await aircraft()).controller
  expect(validController(first)).toBeTruthy()
  expect(validLog(first.logs[0])).toBeTruthy()
  expect(first.logs[0].result).toContain('着陆')
  expect(first.logs[0].samples.some((s) => s.z > 1 && s.stickR > 0)).toBeTruthy()
  expect(first.logs[0].samples.some((s) => s.stickP > 0)).toBeTruthy()
  expect(first.logs[0].aircraft.rig.lines).toHaveLength(34)
  expect(first.logs[0].plan).toHaveLength(1)
  const json = await save('日志 JSON')
  expect(JSON.parse(readFileSync(json)).type).toBe('StereoLab-Flight')
  const csv = await save('数据 CSV')
  expect(readFileSync(csv, 'utf8')).toContain('stickP')
  await click('回放')
  await p.waitForTimeout(650)
  await click('暂停')
  await l('.qplot svg').first().click()
  await shot('q-analysis')
  await click('设置')
  await fit(true)
  await click('查看本次日志')
  const next = (await aircraft()).controller
  expect(next.logs[0].result).toContain('失稳')
  await label('对照日志').selectOption('1')
  await l('.qevents button').last().click()
  await l('summary').click()
  await expect(l('.qreplay')).toContainText('桨型和旋向不匹配')
  await shot('q-compare')
  if (!handmade) {
    await click('返回我的飞机')
    await expect(l('.qhero')).toContainText('1 个部件')
  }
  await p.reload()
  await click('飞控地面站')
  if (!handmade) await click('体验独立样机')
  await click('分析')
  await expect(label('主日志').locator('option')).toHaveCount(2)
  await l('input[type=file]').setInputFiles(json)
  await expect(label('主日志').locator('option')).toHaveCount(3)
  await click('设置')
  await click('返回无桨台架')
  const archive = await saveArchive()
  await l('input[type=file]').setInputFiles(archive)
  await expect(l('.toast')).toContainText('已恢复')
  await click('飞控地面站')
  for (const [width, height] of [
    [1280, 720],
    [1024, 768],
    [390, 844],
    [1920, 1080],
  ]) {
    await p.setViewportSize({ width, height })
    for (const n of ['设置', '计划', '飞行', '分析']) {
      await click(n)
      await expect(l('body')).toHaveJSProperty('scrollWidth', width)
    }
  }
  expect(errors).toEqual([])
  console.log(
    'PASS correct and reversed prop flight, failure timeline, comparison, logs, archives, layout',
  )
} catch (e) {
  console.error((await l('body').innerText()).slice(-600))
  await shot('q-error')
  throw e
} finally {
  await browser.close()
}
async function saveArchive() {
  await click('学习档案')
  return save('导出 JSON')
}
