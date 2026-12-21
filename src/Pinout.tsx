import { useState } from 'react'
import { ArrowUp, Rotate3d } from 'lucide-react'
import { sources } from './parts'
const pins: Record<string, [string, string, string[], string]> = {
  esc: [
    '正面顶端 · ESC',
    '左 → 右',
    ['GND', 'VBAT', 'PWM4', 'PWM3', 'PWM2', 'PWM1', 'RX7', 'Curr'],
    '排线包含电池原电压、控制信号和电流检测。示例电调不输出遥测，RX7 不接。',
  ],
  rc: [
    '正面右上 · RC',
    '上 → 下',
    ['RX5', 'TX5', '5V', 'GND'],
    'SBUS 接 RX5，TX5 留空。接之前确认接收机允许 5V 输入。',
  ],
  tel1: [
    '正面右中 · TELEM1',
    '上 → 下',
    ['RX2', 'TX2', '5V', 'GND'],
    '注意 Nxt-FC 仓库与量产板的 TELEM1 标注差异。此图按 MicoAir NxtPX4v2 厂图。',
  ],
  gps1: [
    '正面右下 · GPS1',
    '上 → 下',
    ['SDA', 'SCL', 'RX1', 'TX1', '5V', 'GND'],
    '含 I²C 与 UART。练习未装外置定位或罗盘，不代表实机可以忽略航向源。',
  ],
  tel2: [
    '背面底部 · TELEM2',
    '左 → 右',
    ['GND', '5V', 'TX', 'RX'],
    '飞控 UART4，TX 接适配端 RX，RX 接适配端 TX。用兼容电平和共地，不接供电脚。',
  ],
  gps2: [
    '背面顶端 · O3 / GPS2',
    '左 → 右',
    ['SBUS', 'GND', 'RX3', 'TX3', 'GND', '12V'],
    '有 12V 电源，严禁把仅允许 5V 的设备插上。',
  ],
  pwm: [
    '背面左上 · 扩展输出',
    '上 → 下',
    ['GND', 'PWM5', 'PWM6', 'PWM7', 'PWM8'],
    '仅列信号和地，不能接电机相线。',
  ],
  debug: [
    '背面左中 · Debug',
    '上 → 下',
    ['GND', '5V', 'TX8', 'RX8', 'SWCLK', 'SWDIO'],
    '含调试针脚，本课程留空。',
  ],
  aux: [
    '背面左下 · AUX',
    '上 → 下',
    ['PA4', 'PC1', 'PC0', 'MOSI', 'MISO', 'SCK'],
    '扩展信号仅供识别，按对应设计核查输入电平。',
  ],
}
const faces = [
  ['esc', 'rc', 'tel1', 'gps1'],
  ['gps2', 'pwm', 'debug', 'aux', 'tel2'],
]
const info: Record<string, string> = {
  GND: '电路参考地。验证时注意共地及可能的并联路径。',
  VBAT: '未稳压的动力电池电压，不能接到低压外设。',
  Curr: '电流传感器的模拟信号，不能承载主回路电流。',
  '5V': '5V 供电。确认输入输出方向，避免反向供电。',
  '12V': '高于 5V 接收机允许范围，不能混插。',
  SBUS: '单线串行控制信号。',
}
export function Pinout({ initial = 'esc' }: { initial?: string }) {
  const [port, choose] = useState(initial),
    [pin, focus] = useState(0)
  const side = Number(faces[1].includes(port))
  const [name, direction, names, note] = pins[port],
    current = names[pin]
  const select = (p: string) => {
    choose(p)
    focus(0)
  }
  const src = sources[side ? 'bottom' : 'top']
  const explain =
    info[current] ||
    (current.startsWith('RX')
      ? '飞控接收脚。检查对端发送脚与协议。'
      : current.startsWith('TX')
        ? '飞控发送脚。连接对端兼容的接收脚。'
        : current.startsWith('PWM')
          ? '电机等执行器的控制信号，具体功能由输出映射决定。'
          : '查看板卡资料确认功能与电平。')
  return (
    <div className="pinInspector">
      <div className="row">
        <strong>NxtPX4v2　/　{side ? '背面' : '正面'}</strong>
        <button className="compact" onClick={() => select(side ? 'esc' : 'tel2')}>
          <Rotate3d size={16} />
          翻到{side ? '正面' : '背面'}
        </button>
      </div>
      <div className="diagram">
        <div className={'pcb ' + (side ? 'reverse' : '')}>
          <div className="chip">
            {side ? 'UART4' : 'NXT'}
            <ArrowUp size={15} />
          </div>
          <div className="portUsb">USB</div>
          {faces[side].map((p) => (
            <button
              key={p}
              className={'port ' + p + (port === p ? ' active' : '')}
              onClick={() => select(p)}
            >
              {({ tel1: 'TEL1', tel2: 'TEL2', gps2: 'O3 / GPS2' } as Record<string, string>)[p] ||
                p.toUpperCase()}
            </button>
          ))}
          {!side && <div className="port tf">microSD</div>}
        </div>
        <div className="portDetail">
          <strong>{name}</strong>
          <small>按图中方向从{direction}读取，点击针脚查看</small>
          <div className={'chipPins ' + (names.length > 6 ? 'long' : '')}>
            {names.map((c, i) => (
              <button
                className={(i === pin ? 'active ' : '') + (/V/.test(c) ? 'danger' : '')}
                key={i}
                onClick={() => focus(i)}
              >
                {c}
              </button>
            ))}
          </div>
          <p>
            <b>{current}</b>　{explain}
          </p>
        </div>
      </div>
      <p>{note}</p>
      <div className="citation">
        <small>功能示意 · 板面视角，非线侧</small>
        <a href={src[1]} target="_blank" rel="noreferrer">
          对照厂图 ↗
        </a>
      </div>
    </div>
  )
}
