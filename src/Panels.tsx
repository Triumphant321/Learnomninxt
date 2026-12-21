import { useEffect, useRef, useState } from 'react'
import {
  Cpu,
  Radio,
  Download,
  Usb,
  RefreshCcw,
  SignalZero,
  Signal,
  Power,
  Joystick,
  ArrowUp,
} from 'lucide-react'
import type { Step } from './course'
type Props = {
  done: number[]
  s: Step
  guide: boolean
  complete: (i?: number) => void
  fail: (s: string) => void
  clear: () => void
}
function Select({
  name,
  options,
  v,
  set,
}: {
  name: string
  options: string[]
  v: string
  set: (s: string) => void
}) {
  return (
    <label className="choiceLine">
      {name}
      <select aria-label={name} value={v} onChange={(e) => set(e.target.value)}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  )
}
const instructions: Record<string, string[]> = {
  firmware: [
    '记录原始状态，在模拟设置里备份现有参数。',
    '先断开主电池，再按页面提示连接 USB 数据线。',
    '对照铭牌选择固件目标。仅模拟识别与重启，不会下载固件。',
  ],
  orientation: [
    '选出机头两侧各有一台电机的布局，保存后重启。',
    '模型箭头与机头同向。选择正确的板方向，在预览里核对。',
  ],
  power: [
    '以刚才测到的电池电压作为校准参考。',
    '换第二个电压点，比较独立表和飞控显示，确认比例是否合理。',
  ],
  bind: [
    '使用 AT9S 的新模型，模拟开启发射机。',
    '动力隔离后，给 R12DSM 单独供电。',
    '按住 ID SET 超过 1 秒再松开，观察指示灯。',
    '切到 SBUS。在一秒内短按 ID SET 两次。',
  ],
  loss: [
    '拨动示例 CH5 三段开关，检查每个档位都能被单独识别。',
    '未解锁、无桨，模拟中断遥控信号。',
    '观察通道保持的故障，恢复链路，在模拟接收端改为报告失联。',
    '再断一次模拟链路，观察地面站的 RC 丢失标志。',
    '恢复信号并回到低油门、安全档。',
  ],
  output: [
    '核对协议与每个输出。机顶俯视，前方朝上，本题指定右前 1、左后 2、左前 3、右后 4。',
    '核对安全条件再允许模拟点测。',
  ],
  serial: [
    '按示例分配 MAVLink 端口，并让机载端与飞控串口速率一致。',
    '检查心跳，再请求 IMU 数据并观察消息。',
  ],
}
export function Panel({ s, done, guide, complete, fail, clear }: Props) {
  const n = done.length,
    k = s.lab!,
    step = instructions[k][n]
  const [a, A] = useState('请选择'),
    [b, B] = useState('请选择'),
    [c, C] = useState('请选择')
  const [off, toggle] = useState(false),
    [read, setRead] = useState(''),
    [seen, remember] = useState<number[]>([]),
    [sw, setSw] = useState(0)
  const [startHold, hold] = useState<number | null>(null),
    last = useRef(0)
  const [ms, time] = useState(0)
  const [mapping, assign] = useState([1, 2, 4, 3]),
    [flags, tick] = useState([false, false, false])
  useEffect(() => {
    if (startHold == null) return
    const id = setInterval(() => time(Math.round(performance.now() - startHold)), 50)
    return () => clearInterval(id)
  }, [startHold])
  const pass = () => {
    clear()
    complete()
  }
  const sel = (name: string, opts: string[], v: string, set: (s: string) => void) => (
    <Select
      name={name}
      options={['请选择', ...opts]}
      v={v}
      set={(v) => {
        set(v)
        clear()
      }}
    />
  )
  const idSet = () => {
    if (startHold === null) return
    const now = performance.now(),
      duration = now - startHold
    hold(null)
    time(0)
    if (n === 2) {
      if (duration <= 1000) return fail('按键时间太短。对频时要按住超过一秒再松开。')
      last.current = 0
      pass()
      return
    }
    if (duration >= 800) {
      last.current = 0
      return fail('这是长按。切换输出模式需要连续短按两次。')
    }
    if (last.current && now - last.current < 1000) {
      last.current = 0
      pass()
    } else {
      last.current = now
      time(-1)
    }
  }
  const isRX = ['bind', 'loss'].includes(k)
  const txSw = ['安全档', '模式 B', '模式 C']
  const motLabels = ['右前', '左后', '左前', '右后']
  const loss = (n === 2 && !off) || n === 4
  return (
    <div className="work">
      <div className="card panel">
        <div className="row">
          <strong>
            {isRX ? <Radio /> : <Cpu />}
            {isRX ? 'RadioLink · 模拟器' : 'PX4 · 模拟设置'}
          </strong>
          <small>{s.tool}</small>
        </div>
        <div className="panelStep">{step}</div>
        {k === 'firmware' && (
          <>
            <div className="readout">
              NxtPX4v2　·　模拟设备
              <br />
              参数副本　{n ? '已备份' : '未保存'}
              <br />
              动力电池　{n === 2 || off ? '已断开' : '已连接'}
              <br />
              USB 连接　{n === 2 ? '在线' : '离线'}
            </div>
            {n === 0 ? (
              <button className="primary" onClick={pass}>
                <Download />
                模拟备份参数
              </button>
            ) : n === 1 ? (
              <div className="row">
                <button
                  className="compact"
                  disabled={off}
                  onClick={() => {
                    toggle(true)
                    clear()
                  }}
                >
                  <Power />
                  断开动力电池
                </button>
                <button
                  className="compact"
                  onClick={() => (off ? pass() : fail('电池还在供电，请先断开电池。'))}
                >
                  <Usb />
                  连接 USB
                </button>
              </div>
            ) : (
              <>
                {sel('板型目标', ['Kakute H7', 'hkust_nxt-dual', 'Pixhawk 4'], a, A)}
                <button
                  className="primary"
                  onClick={() =>
                    a === 'hkust_nxt-dual' ? pass() : fail('目标与 NxtPX4v2 不匹配，禁止刷入。')
                  }
                >
                  <RefreshCcw />
                  模拟更新与重启
                </button>
              </>
            )}
          </>
        )}
        {k === 'orientation' && (
          <>
            <div className="orientation">
              <span>机头 ↑</span>
              <div className={'quad ' + (a === 'Quadrotor +' ? 'plus' : '')}>
                <i />
                <i />
                <i />
                <i />
                <ArrowUp
                  style={{
                    transform:
                      'rotate(' +
                      ((({ '偏航 90°': 90, '偏航 180°': 180 } as Record<string, number>)[b] || 0) -
                        (a === 'Quadrotor +' ? 45 : 0)) +
                      'deg)',
                  }}
                />
              </div>
            </div>
            {!n
              ? sel('Airframe', ['Hexarotor', 'Quadrotor +', 'Quadrotor X'], a, A)
              : sel('板方向', ['偏航 90°', '无旋转', '偏航 180°'], b, B)}
            <button
              className="primary"
              onClick={() =>
                !n
                  ? a === 'Quadrotor X'
                    ? pass()
                    : fail('核对电机数量和位置。十字布局有一台电机正对机头。')
                  : b === '无旋转'
                    ? pass()
                    : fail('本题的板卡箭头和机头都向上，检查预览箭头。')
              }
            >
              {n ? '核对机头方向' : '保存机架并重启'}
            </button>
          </>
        )}
        {k === 'power' && (
          <>
            <div className="readout">
              Power Module　·　6S
              <br />
              独立万用表　{!n ? '22.84' : '23.56'} V<br />
              飞控读数　{!n ? '22.10' : '23.55'} V
            </div>
            {!n ? (
              <>
                <label className="choiceLine">
                  实测电压 V
                  <input
                    aria-label="实测电压"
                    type="number"
                    step=".01"
                    placeholder="0.00"
                    value={read}
                    onChange={(e) => setRead(e.target.value)}
                  />
                </label>
                <button
                  className="primary"
                  onClick={() =>
                    Number(read) === 22.84
                      ? pass()
                      : fail('填入独立表的读数，不要用飞控原始值或电池标称值。')
                  }
                >
                  应用电压校准
                </button>
              </>
            ) : (
              <>
                <p>
                  独立样本复测。练习暂以误差不超过 0.05 V 作为判断依据。实物以仪器精度、板卡规范为准。
                </p>
                <button className="answer" onClick={() => fail('相差 0.01 V，符合本次练习的误差范围。')}>
                  需要继续强行调到完全相同
                </button>
                <button className="answer" onClick={pass}>
                  电压误差符合本题范围
                </button>
              </>
            )}
          </>
        )}
        {k === 'bind' && (
          <>
            <div className="bindBench">
              <div>
                <Joystick size={36} />
                <strong>AT9S</strong>
                <small>{n ? '在发射 · 油门低' : '已关闭'}</small>
                <button className="compact" disabled={n > 0} onClick={pass}>
                  开遥控器
                </button>
              </div>
              <div>
                <div className="receiver">
                  <i className={n < 2 ? '' : n === 2 ? 'blink' : 'solid'} />
                  R12DSM
                  <button
                    disabled={n < 2}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId)
                      clear()
                      hold(performance.now())
                    }}
                    onPointerCancel={() => hold(null)}
                    onPointerUp={idSet}
                    onKeyDown={(e) => {
                      if (e.key === ' ' && !e.repeat) hold(performance.now())
                    }}
                    onKeyUp={(e) => {
                      if (e.key === ' ') idSet()
                    }}
                  >
                    ID SET
                  </button>
                </div>
                <small>{n < 2 ? '接收机断电' : n === 2 ? '等待对频' : '红灯 · PPM'}</small>
                <button
                  className="compact"
                  disabled={n >= 2}
                  onClick={() => (n === 1 ? pass() : fail('先开启遥控器，确认低油门和安全开关。'))}
                >
                  接收机供电
                </button>
              </div>
            </div>
            <p className="hint">
              {startHold != null
                ? '按住 ' + (ms / 1000).toFixed(2) + ' s'
                : ms === -1
                  ? '已短按一次，立即再按一次。'
                  : n === 3
                    ? '红色为 PPM，蓝紫色为 SBUS。'
                    : '按下模拟接收机上的 ID SET 操作。'}
            </p>
          </>
        )}
        {k === 'loss' && (
          <>
            <div className="readout">
              {loss ? <SignalZero /> : <Signal />}　{loss ? '模拟链路中断' : '链路在线'}　·　未解锁
              <br />
              CH5　{n === 4 ? '无有效帧' : (n === 0 ? 1000 + sw * 500 : 1000) + ' μs'}　
              {n === 2 && !off ? '保持上次输出' : ''}
              <br />
              PX4　{n === 4 ? 'RC LOST · 已检测到失联' : 'RC OK · 未检测到失联'}
            </div>
            {n === 0 ? (
              <div className="switches">
                {txSw.map((name, i) => (
                  <button
                    className={'compact ' + (i === sw ? 'picked' : '')}
                    key={i}
                    onClick={() => {
                      setSw(i)
                      if (!seen.includes(i)) {
                        remember([...seen, i])
                        if (seen.length === 2) {
                          setSw(0)
                          pass()
                        }
                      }
                    }}
                  >
                    {seen.includes(i) && '✓ '}
                    {name}
                  </button>
                ))}
              </div>
            ) : n === 2 ? (
              <>
                {!off ? (
                  <button className="primary" onClick={() => toggle(true)}>
                    恢复模拟信号
                  </button>
                ) : (
                  <>
                    <p>上次输出保持会掩盖丢失。本处只模拟输出行为，实物需按接收机和固件说明核对。</p>
                    {sel('故障处理', ['保持最后值', '报告失联状态'], a, A)}
                    <button
                      className="primary"
                      onClick={() =>
                        a === '报告失联状态'
                          ? pass()
                          : fail('若接收端一直输出有效通道，飞控可能无法发现断链。')
                      }
                    >
                      保存并重测
                    </button>
                  </>
                )}
              </>
            ) : (
              <button className="primary" onClick={pass}>
                {n === 4 ? '恢复信号，核对安全档' : '模拟遥控断链'}
              </button>
            )}
          </>
        )}
        {k === 'output' && (
          <>
            {n === 0 ? (
              <>
                {sel('输出协议', ['PWM', 'DShot300', '未设置'], a, A)}
                {mapping.map((v, i) => (
                  <Select
                    key={i}
                    name={'PWM' + (i + 1) + ' · ' + motLabels[i]}
                    options={motLabels.map((_, j) => 'Motor ' + (j + 1))}
                    v={'Motor ' + v}
                    set={(value) =>
                      assign(mapping.map((x, j) => (j === i ? Number(value.slice(-1)) : x)))
                    }
                  />
                ))}
                <button
                  className="primary"
                  onClick={() =>
                    a !== 'DShot300'
                      ? fail('选择示例 AM32 推荐协议 DShot300。')
                      : mapping.some((m, i) => m !== i + 1)
                        ? fail('输出与机体位置不一致，请逐一核对 1–4 号。')
                        : pass()
                  }
                >
                  保存输出映射
                </button>
              </>
            ) : (
              <>
                {['四片桨均已拆除', '机体已固定，人员远离旋转件', '随时可以切断供电'].map((f, i) => (
                  <label key={i} className="flag">
                    <input
                      type="checkbox"
                      checked={flags[i]}
                      onChange={() => tick(flags.map((v, j) => (i === j ? !v : v)))}
                    />
                    {f}
                  </label>
                ))}
                <button
                  className="primary"
                  onClick={() =>
                    flags.every(Boolean) ? pass() : fail('还有安全项未确认。不要进入电机测试。')
                  }
                >
                  检查点测条件
                </button>
              </>
            )}
          </>
        )}
        {k === 'serial' && (
          <>
            {n === 0 ? (
              <>
                {sel('PX4 端口', ['GPS1', 'TELEM2', 'RC'], a, A)}
                {sel('UART4 波特率', ['115200', '921600'], b, B)}
                {sel('适配器波特率', ['115200', '921600'], c, C)}
                <button
                  className="primary"
                  onClick={() =>
                    a !== 'TELEM2'
                      ? fail('练习线束连在背面的 TELEM2。')
                      : b === '请选择' || b !== c
                        ? fail('两端速率须一致，实机还要评估吞吐量、负载和误码。')
                        : pass()
                  }
                >
                  模拟重启并连线
                </button>
              </>
            ) : (
              <>
                <div className="readout">
                  MAVLink Inspector
                  <br />
                  HEARTBEAT　1 Hz
                  <br />
                  HIGHRES_IMU　{off ? '100' : '0'} Hz
                  <br />
                  RX　{off ? '时间戳递增' : '等待数据'}
                </div>
                <div className="row">
                  <button
                    className="compact"
                    onClick={() => {
                      toggle(true)
                      clear()
                    }}
                  >
                    请求 IMU 数据流
                  </button>
                  <button
                    className="compact"
                    onClick={() => (off ? pass() : fail('心跳正常只说明链路有响应，IMU 仍为 0 Hz。'))}
                  >
                    核验消息
                  </button>
                </div>
              </>
            )}
          </>
        )}
        {guide && (
          <small className="panelHint">
            模拟操作 {n + 1} / {s.practiceUnits}　·　完成后继续本步核对题
          </small>
        )}
      </div>
    </div>
  )
}
