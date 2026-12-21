import { chromium, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
mkdirSync('test-results', { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ offline: true })
const shot = (name) => page.screenshot({ path: 'test-results/' + name + '.png' })
const button = (name) => page.getByRole('button', { name, exact: true })
try {
  await page.goto(pathToFileURL(resolve('../OmniNxt Stereo.html')).href)
  await expect(page.locator('.scene canvas')).toBeVisible()
  for (const [width, height] of [
    [1280, 720],
    [1024, 768],
    [390, 844],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(300)
    await shot('width-' + width)
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', width)
  }
  await button('隐藏选中').click()
  await expect(button('恢复全部 (1)')).toBeVisible()
  await button('恢复全部 (1)').click()
  await button('学习手册').click()
  await button('针脚速查').click()
  await shot('pinout')
  console.log('PASS responsive viewports')
} finally {
  await browser.close()
}
