// Run against the release artifact in an isolated, offline test context.
import { chromium, expect } from '@playwright/test'
import { currentArea, targets } from '../src/circuit.ts'
import { course, total } from '../src/course.ts'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdirSync } from 'node:fs'
const browser = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true })
page.setDefaultTimeout(9000)
const errors = []
page.on('pageerror', (err) => {
  console.error(err)
  errors.push(err.message)
})
mkdirSync('test-results', { recursive: true })
const shot = async (name) => {
  await page.mouse.move(2, 2)
  await page.waitForTimeout(255)
  await page.screenshot({ path: 'test-results/' + name + '.png' })
}
const loc = (s) => page.locator(s)
const click = (name, where = page) => where.getByRole('button', { name, exact: true }).click()
const match = (regex, where = page) => where.getByRole('button', { name: regex }).click()
const next = () => loc('.trainRight .primary').click()
const alert = async () => {
  await expect(loc('.warning')).toBeVisible()
  await loc('.warning').click()
}
const wait = async (selector) => expect(loc(selector)).toBeVisible()
const pin = (id) => loc('[data-labelpin="' + id + '"]')
const samples = {
  zero: /已无残压/,
  line: /同一路径/,
  short: /停工/,
  open: /未见/,
  rail: /与示例/,
  bec: /正向约/,
  pack: /记录实测值/,
}
try {
  await page.goto(pathToFileURL(resolve('../OmniNxt Stereo.html')).href)
  await wait('.scene canvas')
  await wait('.tag.sel')
  await shot('gallery')
  await click('飞行控制器', loc('.left'))
  await click('单件')
  await shot('single')
  await click('爆炸图')
  await expect(loc('.slider')).toBeVisible()
  await page.waitForTimeout(1800)
  await shot('explode')
  await click('学习手册')
  await click('物料核对')
  await page.getByLabel('飞行控制器实测').fill('test-board')
  await click('部件图鉴')
  await click('开始装配')
  for (const [i, s] of course.entries()) {
    console.log(i + 1, s.title)
    await expect(loc('.instruction h2')).toHaveText(s.title)
    await expect(loc('.trainRight .primary')).toBeDisabled()
    if (s.kind === 'check') {
      if (i === 0) {
        await click(s.checks[0][2])
        await alert()
      }
      const select = (name, val) => page.getByLabel(name, { exact: true }).selectOption(val)
      if (s.lab === 'firmware') {
        await click('模拟备份参数')
        await click('连接 USB')
        await alert()
        await click('断开动力电池')
        await click('连接 USB')
        await select('板型目标', 'hkust_nxt-dual')
        await click('模拟更新与重启')
      }
      if (s.lab === 'orientation') {
        await select('Airframe', 'Quadrotor X')
        await click('保存机架并重启')
        await select('板方向', '无旋转')
        await click('核对机头方向')
      }
      if (s.lab === 'power') {
        await page.getByLabel('实测电压').fill('22.84')
        await click('应用电压校准')
        await click('电压误差符合本题范围')
      }
      if (s.lab === 'bind') {
        await click('开遥控器')
        await click('接收机供电')
        await shot('receiver')
        await loc('.receiver button').click({ delay: 1170 })
        await loc('.receiver button').dblclick({ delay: 67 })
        await wait('.bound')
      }
      if (s.lab === 'loss') {
        for (const name of ['安全档', '模式 B', '模式 C', '模拟遥控断链', '恢复模拟信号'])
          await click(name)
        await select('故障处理', '报告失联状态')
        await click('保存并重测')
        await click('模拟遥控断链')
        await click('恢复信号，核对安全档')
      }
      if (s.lab === 'output') {
        await select('输出协议', 'DShot300')
        await select('PWM3 · 左前', 'Motor 3')
        await select('PWM4 · 右后', 'Motor 4')
        await shot('output')
        await click('保存输出映射')
        for (const box of await loc('.flag input').all()) await box.check()
        await click('检查点测条件')
      }
      if (s.lab === 'serial') {
        await select('PX4 端口', 'TELEM2')
        await select('UART4 波特率', '115200')
        await select('适配器波特率', '115200')
        await click('模拟重启并连线')
        await click('请求 IMU 数据流')
        await click('核验消息')
      }
      for (const [, answer] of s.checks) await click(answer)
    } else if (s.kind === 'place') {
      if (i === 5) {
        await shot('bolt')
        await click(s.choices[1])
        await click('安装位 1')
        await alert()
      }
      if (i === 2) {
        await loc('.tray').getByText(s.choices[0], { exact: true }).dragTo(loc('.socket'))
        await expect(loc('.trainRight .primary')).toBeEnabled()
        await click('撤销')
      }
      await click(s.choices[0], loc('.tray'))
      for (let j = 0; j < s.unit; j++) {
        await click('安装位 1')
        if (i === 5 && j === 0) {
          await page.reload()
          await click('继续学习')
          await expect(loc('.instruction .eyebrow span')).toHaveText('1 / 4')
          await click(s.choices[0])
        }
      }
    } else if (s.kind === 'wire') {
      const g = currentArea(i)
      if (i === 29) {
        await pin('E0').click()
        await pin('F1').click()
        await click('限流供电')
        await expect(loc('.elAdvice')).toHaveAttribute('role', 'alert')
        await click('拆线')
        await pin('E0').click()
        await click('接线')
      }
      for (const e of g.expected) {
        if (i === 15) await pin(e.a).dragTo(pin(e.b))
        else {
          await pin(e.a).click()
          await pin(e.b).click()
        }
      }
      if (i === 29) {
        await shot('wires')
        await click('查看飞控针脚')
        await click('翻到背面')
        await click('TEL2')
        await page.keyboard.press('Escape')
        await click('机身透视')
        await wait('.scope canvas')
        await shot('installed')
        await click('局部特写')
      }
    } else if (s.kind === 'meter') {
      const [mode, a, b] = targets[s.case]
      if (s.case === 'rail') {
        await click('10A')
        await expect(loc('.elAdvice')).toContainText('短路')
      }
      await click('VΩ')
      if (s.case === 'open') {
        await click('拆线')
        await pin('B+').click()
        await loc('.miniPop button').filter({ hasText: 'BAT+ ↔ BAT−' }).click()
      }
      await click(mode)
      if (['rail', 'bec'].includes(s.case)) await click('限流供电')
      await pin(a).click()
      await pin(b).click()
      if (s.case === 'short') await shot('short')
      await click('记录读数')
      await match(samples[s.case], loc('.quizPop'))
    } else if (s.kind === 'imu') {
      for (const pose of ['水平正放', '倒置', '机头向下', '机头向上', '左侧朝下', '右侧朝下']) {
        await click(pose)
        await click('静置采样')
      }
    } else if (s.kind === 'radio') {
      await click('开启模拟链路')
      await shot('radio')
      for (const [n, [x, y]] of [
        [0.5, 0.02],
        [0.5, 0.98],
        [0.02, 0.98],
        [0.98, 0.98],
        [0.5, 0.02],
        [0.5, 0.98],
        [0.02, 0.5],
        [0.98, 0.5],
      ].entries()) {
        const box = await loc('.gimbal')
          .nth(n < 4 ? 0 : 1)
          .boundingBox()
        await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
        await page.mouse.down()
        await page.mouse.move(box.x + x * box.width, box.y + y * box.height, { steps: 4 })
        await page.mouse.up()
        await expect(loc('.instruction .eyebrow span')).toHaveText(n + 1 + ' / 8')
      }
    } else if (s.kind === 'motors') {
      for (const [n, dir] of [
        [1, 'CCW'],
        [2, 'CCW'],
        [3, 'CCW'],
        [3, 'CW'],
        [4, 'CW'],
      ]) {
        await click('模拟点测 M' + n)
        await loc('.rotor.run').click()
        await click('观察到 ' + dir)
        if (n === 3 && dir === 'CCW') {
          await alert()
          await match(/模拟断电，修正/)
        }
      }
    } else if (s.kind === 'vision') {
      for (const opt of [/USB 3 数据线接/, /检查右路/, /核对外部/]) await match(opt, loc('.card'))
    }
    await expect(loc('.trainRight .primary')).toBeEnabled()
    await next()
  }
  await wait('.graduate')
  await expect(loc('.progress')).toContainText('100%')
  await click('学习手册')
  await click('物料核对')
  await expect(page.getByLabel('飞行控制器实测')).toHaveValue('test-board')
  const download = page.waitForEvent('download')
  await click('学习档案')
  await click('导出 JSON')
  const file = await (await download).path()
  await page.keyboard.press('Escape')
  await page.getByLabel('飞行控制器实测').fill('changed')
  await click('学习档案')
  page.once('dialog', (dialog) => dialog.accept())
  await loc('input[type=file]').setInputFiles(file)
  await wait('.toast')
  await click('学习手册')
  await click('物料核对')
  await expect(page.getByLabel('飞行控制器实测')).toHaveValue('test-board')
  await click('新手术语')
  await page.getByLabel('查术语').fill('IMU')
  await expect(page.locator('.definition').first()).toContainText('惯性测量单元')
  await expect(errors).toEqual([])
  console.log('PASS', course.length, 'steps', total, 'actions')
} catch (e) {
  await shot('failure')
  throw e
} finally {
  await browser.close()
}
