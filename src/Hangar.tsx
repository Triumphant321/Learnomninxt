import { useEffect, useRef } from 'react'
import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { copyModel, studio } from './Scene'
import { paint } from './RigView'
import { initialScrew } from './fabrication'
import { releaseMeshes } from './cables'
import type { Plane } from './airframe'
import type { Sample } from './dynamics'
import { four } from './avionics'

const rad = Math.PI / 180
function decal(size: number, draw: (c: CanvasRenderingContext2D, n: number) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  draw(canvas.getContext('2d')!, size)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
function decorate(room: T.Group) {
  const map = decal(2048, (c, n) => {
    c.fillStyle = '#697d88'
    c.fillRect(0, 0, n, n)
    c.translate(n / 2, n / 2)
    c.scale(n / 24, n / 24)
    for (let i = -12; i <= 12; i++) {
      c.lineWidth = i % 4 === 0 ? 0.027 : 0.013
      c.strokeStyle = i % 4 === 0 ? '#a6bcc4' : '#516873'
      c.beginPath()
      c.moveTo(i, -12)
      c.lineTo(i, 12)
      c.moveTo(-12, i)
      c.lineTo(12, i)
      c.stroke()
    }
    c.strokeStyle = '#edb047'
    c.lineWidth = 0.065
    c.strokeRect(-10, -10, 20, 20)
    for (const i of [-8, -4, 0, 4, 8])
      for (const j of [-8, -4, 0, 4, 8]) {
        c.strokeStyle = '#e2eaed'
        c.lineWidth = 0.028
        c.beginPath()
        c.moveTo(i - 0.26, j)
        c.lineTo(i + 0.26, j)
        c.moveTo(i, j - 0.26)
        c.lineTo(i, j + 0.26)
        c.stroke()
      }
    c.setLineDash([0.18, 0.15])
    c.lineWidth = 0.026
    c.strokeStyle = '#dfe7e8'
    c.beginPath()
    c.arc(0, 0, 3.6, 0, 2 * Math.PI)
    c.stroke()
    c.setLineDash([])
    for (const x of [-7, 7])
      for (const z of [-7, 7]) {
        c.fillStyle = '#304955'
        c.fillRect(x - 0.55, z - 0.55, 1.1, 1.1)
        for (let a = -2; a < 3; a++)
          for (let b = -2; b < 3; b++)
            if ((a * 17 + b * 5 + a * b) % 3) {
              c.fillStyle = '#eef6fa'
              c.fillRect(x + a * 0.16 - 0.08, z + b * 0.16 - 0.08, 0.16, 0.16)
            }
      }
  })
  function floor(map: T.Texture, size: number, y: number) {
    const m = new T.Mesh(
      new T.PlaneGeometry(size, size),
      new T.MeshStandardMaterial({ map, roughness: 0.9, transparent: true }),
    )
    m.rotation.x = -Math.PI / 2
    m.position.y = y
    m.receiveShadow = true
    room.add(m)
  }
  floor(map, 24, 0)
  floor(
    decal(1024, (c, n) => {
      c.translate(n / 2, n / 2)
      c.fillStyle = '#244252'
      c.strokeStyle = '#fff4db'
      c.lineWidth = 13
      c.beginPath()
      c.arc(0, 0, 400, 0, Math.PI * 2)
      c.fill()
      c.stroke()
      c.strokeStyle = '#ff823a'
      c.lineWidth = 39
      c.beginPath()
      c.arc(0, 0, 355, 0.12, Math.PI * 2 - 0.12)
      c.stroke()
      c.fillStyle = '#f9fcff'
      c.textAlign = 'center'
      c.font = 'bold 370px Arial'
      c.fillText('H', 0, 119)
      c.font = 'bold 34px Arial'
      c.fillText('STEREO    /    01', 0, 213)
      c.fillStyle = '#fff4df'
      c.beginPath()
      c.moveTo(0, -315)
      c.lineTo(-55, -210)
      c.lineTo(55, -210)
      c.closePath()
      c.fill()
      c.strokeStyle = '#ffd078'
      c.lineWidth = 7
      c.setLineDash([22, 14])
      c.strokeRect(-462, -462, 924, 924)
    }),
    1.35,
    0.002,
  )
  const byColor = new Map<string, T.BufferGeometry[]>()
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    angle = 0,
  ) {
    const geo = new T.BoxGeometry(w, h, d)
    geo.rotateZ(angle)
    geo.translate(x, y, z)
    if (!byColor.has(color)) byColor.set(color, [])
    byColor.get(color)!.push(geo)
  }
  const beam = '#344b5c',
    wall = '#91a2ae',
    orange = '#fa752e',
    light = '#e4fbff'
  for (const side of [-1, 1]) {
    box(0, 3.95, side * 12, 24, 8, 0.12, wall)
    box(side * 12, 3.95, 0, 0.12, 8, 24, wall)
    box(0, 0.88, side * 11.91, 24, 1.75, 0.12, beam)
    box(side * 11.91, 0.88, 0, 0.12, 1.75, 24, beam)
    box(0, 1.77, side * 11.82, 24, 0.09, 0.08, orange)
    box(side * 11.82, 1.77, 0, 0.08, 0.09, 24, orange)
    for (let j = -10; j <= 10; j += 4) {
      box(j, 4.8, side * 11.91, 3.55, 2.2, 0.08, light)
      box(side * 11.91, 4.8, j, 0.08, 2.2, 3.55, light)
      for (const k of [-1, 0, 1]) {
        box(j + k, 4.8, side * 11.84, 0.055, 2.2, 0.12, beam)
        box(side * 11.84, 4.8, j + k, 0.12, 2.2, 0.055, beam)
      }
      box(j, 4.8, side * 11.82, 3.55, 0.055, 0.1, beam)
      box(side * 11.82, 4.8, j, 0.1, 0.055, 3.55, beam)
    }
    for (let k = -12; k <= 12; k += 4) {
      box(k, 4, side * 11.78, 0.22, 8, 0.32, beam)
      box(side * 11.78, 4, k, 0.32, 8, 0.22, beam)
      box(k, 0.46, side * 11.76, 0.29, 0.9, 0.38, orange)
      box(side * 11.76, 0.46, k, 0.38, 0.9, 0.29, orange)
    }
  }
  box(0, 8, 0, 24, 0.15, 24, '#a8b8bf')
  for (let j = -10; j <= 10; j += 4) {
    box(0, 7.5, j, 24, 0.18, 0.21, beam)
    box(0, 6.9, j, 24, 0.09, 0.16, beam)
    for (let k = -11; k <= 11; k++) box(k, 7.2, j, 0.93, 0.06, 0.12, beam, k % 2 ? 0.7 : -0.7)
    for (let k = -8; k <= 8; k += 4) box(k, 6.83, j, 2.2, 0.08, 0.25, light)
  }
  for (const x of [-10.9, 10.9])
    for (const z of [-7, -6.1, -5.2, 4, 4.9]) {
      box(x, 0.39, z, 0.82, 0.78, 0.8, '#365870')
      box(x, 0.65, z, 0.85, 0.1, 0.83, '#eb9b42')
      for (let h = 0; h < 3; h++) box(x, 0.16 + h * 0.14, z, 0.84, 0.025, 0.81, beam)
    }
  for (const [col, items] of byColor) {
    const m = new T.Mesh(
      mergeGeometries(items),
      col === light
        ? new T.MeshBasicMaterial({ color: col })
        : new T.MeshStandardMaterial({ color: col, roughness: 0.78 }),
    )
    room.add(m)
    items.forEach((item) => item.dispose())
  }
  for (const side of [-1, 1]) {
    const sign = decal(512, (c, n) => {
      c.fillStyle = '#213b4e'
      c.fillRect(0, 0, n, n)
      c.fillStyle = '#f8fcff'
      c.textAlign = 'center'
      c.font = 'bold 215px Arial'
      c.fillText(side === -1 ? '01' : '02', 256, 292)
      c.fillStyle = '#ff8b45'
      c.font = 'bold 56px Arial'
      c.fillText('FLIGHT LAB', 256, 397)
    })
    const badge = new T.Mesh(new T.PlaneGeometry(2.7, 2.7), new T.MeshBasicMaterial({ map: sign }))
    badge.rotation.y = side === 1 ? Math.PI : 0
    badge.position.set(0, 3.4, 11.53 * side)
    room.add(badge)
  }
}
type Props = { p: Plane; data: Sample; propellers: number[]; view: number; running: boolean }
export function Hangar(props: Props) {
  const root = useRef<HTMLDivElement>(null),
    latest = useRef(props)
  latest.current = props
  useEffect(() => {
    const { renderer: r, environment } = studio()
    if (!r) return
    const el = root.current!,
      canvas = r.domElement
    el.append(canvas)
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(48, 1, 0.008, 58)
    scene.background = new T.Color('#ccdae4')
    scene.fog = new T.FogExp2('#c6d7e2', 0.032)
    scene.environment = environment
    scene.environmentIntensity = 0.43
    const key = new T.DirectionalLight(0xfff3de, 2.25)
    key.position.set(-5, 9, 4)
    const room = new T.Group()
    decorate(room)
    const craft = new T.Group(),
      body = new T.Group(),
      loom = new T.Group()
    const { p } = latest.current
    body.scale.setScalar(0.001)
    body.rotation.y = Math.PI
    craft.add(body)
    body.add(loom)
    for (const id of p.parts) {
      const part = copyModel(id)
      if (id === 'fc') part.rotation.y = -p.yaw * rad
      body.add(part)
    }
    paint(loom, {
      rig: p.rig,
      host: { yaw: p.yaw, parts: p.parts },
      mode: 'audit',
      index: -1,
      end: 0,
      black: '',
      red: '',
      bolt: initialScrew('m0s0'),
      heating: false,
      cooling: false,
    })
    const blades = four.map((i) => {
      const rotor = copyModel('prop' + i),
        hub = copyModel('hub' + i)
      rotor.rotation.y = 0
      if (latest.current.propellers[i] !== (i < 2 ? 1 : -1)) rotor.scale.x = -1
      rotor.visible = hub.visible = !!latest.current.propellers[i] && p.parts.includes('motor' + i)
      body.add(rotor, hub)
      return rotor
    })
    const shadow = decal(128, (c, n) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
      g.addColorStop(0, '#071520f0')
      g.addColorStop(0.55, '#0715207a')
      g.addColorStop(1, '#07152000')
      c.fillStyle = g
      c.fillRect(0, 0, n, n)
    })
    const foot = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false }),
    )
    foot.rotation.x = -Math.PI / 2
    scene.add(room, key, new T.HemisphereLight(0xe1f2ff, 0x94aab5, 1.25), craft, foot)
    let w = 1,
      h = 1,
      frame = 0,
      zoom = 1,
      orbit = 0.45,
      pitch = 0.28,
      dirty = true,
      last = 0
    const resize = () => {
      w = el.clientWidth
      h = el.clientHeight
      if (!w || !h) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      r.setPixelRatio(Math.min(1.6, window.devicePixelRatio || 1))
      r.setSize(w, h)
      dirty = true
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      zoom = T.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.001), 0.45, 4)
      dirty = true
    }
    const move = (e: PointerEvent) => {
      if (e.buttons !== 1) return
      orbit -= e.movementX * 0.01
      pitch = T.MathUtils.clamp(pitch + e.movementY * 0.008, -0.7, 1.5)
      dirty = true
    }
    canvas.addEventListener('wheel', wheel, { passive: false })
    canvas.addEventListener('pointermove', move)
    const target = new T.Vector3()
    let prev: Props | undefined
    function tick(time: number) {
      frame = requestAnimationFrame(tick)
      const q = latest.current
      if (!w || !h || (!dirty && !q.running && prev === q)) return
      dirty = false
      prev = q
      const s = q.data,
        dt = Math.min(0.06, (time - last) / 1000)
      last = time
      // Keep the guard above the floor when a failed launch tips the airframe.
      const up = Math.cos(s.pitch * rad) * Math.cos(s.roll * rad)
      const contact = 0.032 * up + 0.158 * Math.sqrt(Math.max(0, 1 - up * up))
      craft.position.set(s.x, Math.max(s.z + 0.032, contact), -s.y)
      craft.rotation.set(s.pitch * rad, -s.yaw * rad, -s.roll * rad, 'YXZ')
      const speed = [s.m1, s.m2, s.m3, s.m4]
      blades.forEach((rotor, i) => {
        if (q.running) rotor.rotation.y += (i < 2 ? 1 : -1) * dt * (12 + speed[i] * 48)
      })
      foot.position.set(s.x, 0.004, -s.y)
      foot.scale.setScalar(0.32 + s.z * 0.23)
      foot.material.opacity = 0.8 / (1 + s.z * 0.9)
      target.copy(craft.position)
      craft.visible = q.view !== 2
      if (q.view === 2) {
        camera.position.copy(target)
        camera.quaternion.copy(craft.quaternion)
      } else if (q.view === 1) {
        camera.position.set(0, 7.6, 0.01)
        camera.lookAt(0, 0, 0)
        camera.fov = 108
      } else {
        const dist = zoom * (q.view === 3 ? 2.8 : 0.59 + Math.min(s.z, 1) * 0.22)
        const dir = orbit - s.yaw * rad
        camera.position.set(
          target.x + dist * Math.sin(dir) * Math.cos(pitch),
          Math.max(0.085, target.y + dist * Math.sin(pitch)),
          target.z + dist * Math.cos(dir) * Math.cos(pitch),
        )
        camera.lookAt(target)
      }
      if (q.view !== 1) camera.fov = q.view === 2 ? 83 : 46
      camera.updateProjectionMatrix()
      r!.render(scene, camera)
    }
    tick(performance.now())
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      canvas.removeEventListener('wheel', wheel)
      canvas.removeEventListener('pointermove', move)
      for (const m of room.children as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[])
        m.material.map?.dispose()
      shadow.dispose()
      foot.geometry.dispose()
      foot.material.dispose()
      releaseMeshes(room)
      releaseMeshes(loom)
      canvas.remove()
    }
  }, [props.p.rig, props.p.parts, props.p.yaw, props.propellers.join('')])
  return (
    <div className="qhangar" ref={root}>
      {!studio().renderer && '请使用支持 WebGL 2 的浏览器体验三维飞行。'}
    </div>
  )
}
