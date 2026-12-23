import type { Hardware, Controller } from './avionics.ts'
import { four, pending } from './avionics.ts'
import type { Plane } from './airframe.ts'

export function buildSpec(p: Plane, c: Controller, h: Hardware, props: number[], demo: boolean) {
  const issues: string[] = []
  const blocks: string[] = []
  if (h.blocked.length) blocks.push('机架还缺 ' + h.blocked.length + ' 个安装位置')
  if (h.idle.net.trip) blocks.push(h.idle.net.trip)
  if (!h.load.esc || !h.load.fc) blocks.push('带载时飞控或电调掉电。先去工坊测主电、焊点和滤波支路。')
  if (pending(c).length) blocks.push('有待重启的参数，先在设置页重启模拟飞控。')
  if (c.firmware && c.active.SYS_AUTOSTART !== 4001) blocks.push('请先在设置中选择四旋翼 X 机架。')
  const direction = [1, 1, 1, 1],
    gain = [0, 0, 0, 0]
  const mapping = h.motors.map((m) => m.arm)
  const torque = four.map((i) =>
    Math.min(
      100,
      ...p.rig.screws.filter((s) => s.hole.startsWith('m' + i + 's')).map((s) => s.torque || 0),
    ),
  )
  h.motors.forEach((m, i) => {
    if (m.arm < 0) {
      issues.push('MAIN ' + (i + 1) + ' · ' + m.reason)
      return
    }
    const n = m.arm,
      expected = n < 2 ? 1 : -1,
      spin = m.ccw ? 1 : -1
    direction[n] = expected * spin
    gain[n] = (props[n] === spin ? 1 : -0.2) * (1 - (100 - torque[n]) * 0.004)
    if (n !== c.active['PWM_MAIN_FUNC' + (i + 1)] - 101)
      issues.push('MAIN ' + (i + 1) + ' 物理机位与功能不符')
    if (spin !== expected || props[n] !== expected) issues.push('M' + (n + 1) + ' 旋向或桨型需要复核')
  })
  const receiver = h.load.rc && (!c.firmware || (c.sbus && c.bound))
  if (!receiver) issues.push('接收机没有可用 SBUS，停止发送 RC_CHANNELS')
  if (!h.visual) issues.push('双目或串口不通，停止发送视觉位姿，保留模拟 GNSS')
  if (h.loose.length) issues.push('紧固异常 ' + h.loose.length + ' 处，影响振动或点动')
  if (p.yaw !== c.active.SENS_BOARD_ROT * 45) issues.push('安装朝向与方向补偿不同')
  const params = { ...c.active }
  if (!c.firmware) params.BAT1_N_CELLS = 6
  delete params.SYS_AUTOSTART
  return {
    blocks,
    issues,
    spec: {
      mapping,
      direction,
      gain,
      props,
      torque,
      vibe: h.idle.vibration,
      receiver,
      vision: h.visual,
      yaw: p.yaw,
      level: c.cal.level ?? 0,
      channels: c.channels,
      params,
      lines: p.rig.lines.length,
      parts: p.parts.length,
      bolts: p.rig.screws.length,
      from: demo ? '独立样机' : '我的飞机',
      issues,
    },
  }
}
export type BuildSpec = ReturnType<typeof buildSpec>['spec']
export const key = locationToken()
function locationToken() {
  if (typeof location === 'undefined') return ''
  return new URLSearchParams(location.hash.slice(1)).get('sitl') || ''
}
export async function api<T = unknown>(action: string, data: unknown = {}): Promise<T> {
  const r = await fetch('http://127.0.0.1:18790/' + action, {
    method: 'POST',
    headers: { 'X-StereoLab': key },
    body: data instanceof File ? data : JSON.stringify(data),
    signal: AbortSignal.timeout(['read', 'download', 'import'].includes(action) ? 60000 : 5000),
  })
  if (!r.ok) throw Error((await r.json()).error || '连接失败')
  return action === 'download' ? ((await r.blob()) as T) : await r.json()
}
