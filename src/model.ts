import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
type P = [number, number, number]
export type Item = {
  id: string
  part: string
  node: T.Group
  at: T.Vector3
  offset: T.Vector3
  anchor: T.Vector3
}
const PI = Math.PI
export const corners = [
  [-54, 53],
  [54, -53],
  [54, 53],
  [-54, -53],
] as const
export const axes = ['右前', '左后', '左前', '右后']
export const postPos = [
  [-41, 46],
  [41, 46],
  [-41, -46],
  [41, -46],
  [0, -80],
]
export function aircraft() {
  const items: Item[] = []
  let g: T.Group
  const v = (p: P) => new T.Vector3(...p)
  function start(id: string, part: string, at: P, offset: P, anchor: P = [0, 0, 0]) {
    g = new T.Group()
    g.name = id
    g.position.set(...at)
    items.push({ id, part, node: g, at: v(at), offset: v(offset), anchor: v(anchor) })
  }
  function material(color: string, metalness = 0.25, roughness = 0.52) {
    return new T.MeshStandardMaterial({ color, metalness, roughness, side: T.DoubleSide })
  }
  const rubber = material('#191e24', 0.09, 0.86),
    deep = material('#070b10', 0.25),
    black = material('#2c333a', 0.55),
    edge = material('#565d65', 0.62),
    silver = material('#bdc7d2', 0.74, 0.28),
    light = material('#e6e9ec', 0.49, 0.35),
    white = material('#f1f2f0', 0.08),
    orange = material('#ff5b13', 0.31, 0.32),
    copper = material('#dd6b24', 0.69, 0.26),
    gold = material('#e5ac46', 0.7),
    green = material('#0b6354'),
    blue = material('#107cb7'),
    red = material('#d72a18'),
    glass = material('#12203a', 0.57, 0.13),
    fan = material('#414955', 0.42, 0.37),
    cf = material('#ffffff', 0.38, 0.5)
  function tex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    const el = document.createElement('canvas')
    el.width = w
    el.height = h
    draw(el.getContext('2d')!)
    const map = new T.CanvasTexture(el)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 8
    return map
  }
  cf.map = tex(128, 128, (c) => {
    c.fillStyle = '#1c2026'
    c.fillRect(0, 0, 128, 128)
    for (let a = 0; a < 16; a++)
      for (let b = 0; b < 16; b++) {
        c.fillStyle = (a + b) % 2 ? '#353b42' : '#272d32'
        c.fillRect(a * 8, b * 8, 8, 8)
        c.fillStyle = '#ffffff12'
        c.fillRect(a * 8, b * 8, 8, 1)
      }
  })
  cf.map.wrapS = cf.map.wrapT = T.RepeatWrapping
  cf.map.repeat.set(0.048, 0.048)
  type Mat = T.Material
  function mesh(geo: T.BufferGeometry, m: Mat, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    const o = new T.Mesh(geo, m)
    o.position.set(x, y, z)
    o.rotation.set(rx, ry, rz)
    g.add(o)
    return o
  }
  function box(m: Mat, x: number, y: number, z: number, w: number, h: number, d: number, r = 0, rot = 0) {
    return mesh(
      r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d),
      m,
      x,
      y,
      z,
      0,
      rot,
    )
  }
  function cyl(m: Mat, x: number, y: number, z: number, r: number, h: number, n = 24, rx = 0) {
    return mesh(new T.CylinderGeometry(r, r, h, n), m, x, y, z, rx)
  }
  function ring(
    m: Mat,
    x: number,
    y: number,
    z: number,
    outer: number,
    inner: number,
    h: number,
    n = 60,
  ) {
    const s = new T.Shape()
    s.absarc(0, 0, outer, 0, 2 * PI, false)
    const hole = new T.Path()
    hole.absarc(0, 0, inner, 0, 2 * PI, true)
    s.holes.push(hole)
    return mesh(
      new T.ExtrudeGeometry(s, { depth: h, curveSegments: n, bevelEnabled: false }),
      m,
      x,
      y - h / 2,
      z,
      -PI / 2,
    )
  }
  function wire(m: Mat, r: number, ...pts: P[]) {
    mesh(
      new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(v)), Math.max(8, pts.length * 5), r, 7, false),
      m,
      0,
      0,
      0,
    )
  }
  function bolt(x: number, y: number, z: number, r = 1.65, stem = 3) {
    cyl(edge, x, y - stem / 2, z, r * 0.52, stem)
    cyl(silver, x, y + 0.01, z, r, 1.25, 18)
    cyl(deep, x, y + 0.66, z, r * 0.55, 0.1, 6)
  }
  function beam(m: Mat, x: number, z: number, x2: number, z2: number, y: number, w: number, h: number) {
    box(
      m,
      (x + x2) / 2,
      y,
      (z + z2) / 2,
      w,
      h,
      Math.hypot(x - x2, z - z2) + 1,
      0,
      Math.atan2(x2 - x, z2 - z),
    )
  }
  function paint(
    text: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    front = false,
    ink = '#f5f6f7',
    bg = '#20242a',
  ) {
    const mat = material('white', 0.04)
    mat.map = tex(512, 128, (c) => {
      c.fillStyle = bg
      c.fillRect(0, 0, 512, 128)
      c.fillStyle = ink
      c.font = 'italic 900 91px Arial'
      c.textBaseline = 'middle'
      c.textAlign = 'center'
      c.fillText(text, 256, 69, 492)
    })
    mesh(new T.PlaneGeometry(w, h), mat, x, y, z, front ? 0 : -PI / 2)
  }
  function plate(y: number, w: number, l: number, slots: number[][], h = 2.4) {
    const s = new T.Shape(),
      a = w / 2,
      b = l / 2
    s.moveTo(a - 7, b)
    s.lineTo(a, b - 7)
    s.lineTo(a, 7 - b)
    s.lineTo(a - 7, -b)
    s.lineTo(7 - a, -b)
    s.lineTo(-a, 7 - b)
    s.lineTo(-a, b - 7)
    s.lineTo(7 - a, b)
    s.closePath()
    for (const [x, z, dx, dz] of slots) {
      const p = new T.Path()
      p.moveTo(x - dx / 2, -z - dz / 2)
      p.lineTo(x - dx / 2, -z + dz / 2)
      p.lineTo(x + dx / 2, -z + dz / 2)
      p.lineTo(x + dx / 2, -z - dz / 2)
      p.closePath()
      s.holes.push(p)
    }
    mesh(
      new T.ExtrudeGeometry(s, {
        depth: h,
        bevelEnabled: true,
        bevelThickness: 0.2,
        bevelSize: 0.3,
        bevelSegments: 1,
      }),
      cf,
      0,
      y - h / 2,
      0,
      -PI / 2,
    )
  }
  const both = [-1, 1]
  start('base', 'base', [0, 0, 0], [0, -6, 0], [37, 1, 51])
  plate(
    0,
    61,
    167,
    [-1, 1].flatMap((i) => [
      [21 * i, -51, 6, 48],
      [21 * i, 52, 6, 44],
      [23 * i, 0, 4, 12],
    ]),
    3.1,
  )
  for (const [x, z] of corners) {
    beam(cf, Math.sign(x) * 22, Math.sign(z) * 16, x, z, 0, 12, 3.3)
    beam(cf, Math.sign(x) * 22, Math.sign(z) * 71, x, z, 0, 9, 3.3)
    cyl(black, x, 0, z, 13.1, 3.4, 36)
    ring(silver, x, 1.8, z, 4, 3, 0.25, 16)
    for (const i of both) for (const k of both) cyl(deep, x + i * 6, 1.8, z + k * 6, 1.18, 0.18)
  }
  start('guard', 'guard', [0, -22, 0], [0, -32, 0], [-96, 0, 23])
  for (const [x, z] of corners) {
    ring(black, x, 0, z, 51.5, 49.9, 10)
    for (const h of [-5, 4.7]) ring(edge, x, h, z, 52.2, 49.4, 1.1)
    ring(deep, x, 5.46, z, 51.6, 50.3, 0.6)
    for (let a = 0; a < 4; a++) {
      const t = (a * PI) / 2 + PI / 4
      mesh(new T.TorusGeometry(51, 1.02, 8, 20, 0.32), orange, x, 5.7, z, PI / 2, 0, t - 0.16)
    }
    for (let a of [-0.67, 0.67]) {
      const u = Math.sign(x),
        k = Math.sign(z),
        x1 = x - u * 49 * Math.cos(a),
        z1 = z + 49 * Math.sin(a)
      beam(black, x1, z1, x - u * 52, z - k * 24, 2, 5, 7)
    }
  }
  for (const i of both) {
    box(black, i * 54, 0, 0, 19, 11, 10, 2)
    box(orange, i * 54, 5.5, 0, 13, 0.8, 6)
    box(black, 0, 0, i * 53, 11, 11, 21, 2)
    for (const k of both) {
      box(black, 17 * i, 10, 46 * k, 7, 20, 7, 2)
      beam(black, 17 * i, 46 * k, 0, 53 * k, 2, 7, 6)
    }
  }
  for (let i = 0; i < 4; i++) {
    const [x, z] = corners[i]
    start('motor' + i, 'motor', [x, -10, z], [x * 0.34, -2, z * 0.35])
    cyl(deep, 0, 6, 0, 10.5, 3)
    cyl(edge, 0, 3, 0, 9.6, 4)
    for (let j = 0; j < 12; j++)
      cyl(copper, 8.4 * Math.sin((j * PI) / 6), 2, 8.4 * Math.cos((j * PI) / 6), 1.62, 5, 9)
    cyl(black, 0, -3.1, 0, 11.5, 7)
    cyl(orange, 0, -0.1, 0, 11.6, 1.45)
    cyl(edge, 0, -7.1, 0, 10.75, 1.5)
    cyl(silver, 0, -9, 0, 3, 5)
    for (let j = 0; j < 14; j++) {
      let a = (j * PI) / 7
      box(rubber, Math.sin(a) * 11.5, -3.5, 11.5 * Math.cos(a), 1.5, 3, 0.26, 0, a)
    }
    for (let k = 0; k < 4; k++) {
      const a = [-1, 1, 1, -1][k],
        b = [-1, 1, -1, 1][k]
      start('m' + i + 's' + k, 'fastener', [x + 6 * a, 2.1, z + 6 * b], [x * 0.34, 14, z * 0.35])
      bolt(0, 0, 0, 1.85, 6)
    }
    start('prop' + i, 'prop', [x, -21, z], [x * 0.27, -36, z * 0.3])
    const s = i < 2 ? 1 : -1
    for (let j = 0; j < 3; j++) {
      let a = (j * PI * 2) / 3 + i * 0.87
      const blade = new T.Shape()
      blade.moveTo(-3, 2)
      blade.bezierCurveTo(-7, 13, -10, 32, -4, 43)
      blade.quadraticCurveTo(-2, 46, 2, 43)
      blade.bezierCurveTo(11, 32, 9, 26, 3, 2)
      blade.closePath()
      const geo = new T.ExtrudeGeometry(blade, {
        depth: 1.25,
        bevelEnabled: true,
        bevelSegments: 1,
        bevelSize: 0.4,
        bevelThickness: 0.3,
        curveSegments: 9,
      })
      const pos = geo.attributes.position
      for (let k = 0; k < pos.count; k++)
        pos.setZ(k, pos.getZ(k) + s * pos.getX(k) * (0.53 - 0.009 * pos.getY(k)))
      geo.computeVertexNormals()
      const o = mesh(geo, fan, 0, -0.7, 0, -PI / 2)
      o.rotateZ(a)
      const stripe = box(orange, -Math.sin(a) * 39.5, 0.75, -Math.cos(a) * 39.5, 9.4, 0.6, 2.3, 0, a)
      stripe.rotateZ(s * 0.16)
    }
    cyl(black, 0, 0, 0, 6, 4)
    cyl(edge, 0, -2.4, 0, 4, 1)
    start('hub' + i, 'fastener', [x, -24, z], [x * 0.27, -50, z * 0.3])
    for (const k of both) {
      cyl(silver, k * 2.5, 0, 0, 1.35, 1.2, 12)
      cyl(deep, k * 2.5, -0.65, 0, 0.72, 0.15, 6)
    }
    for (let n = -1; n <= 1; n++) {
      start('phase' + (i * 3 + n + 1), 'loom', [0, 0, 0], [x * 0.15, 4, z * 0.18], [x * 0.7, 3, z * 0.78])
      wire(
        n === 0 ? edge : rubber,
        1.07,
        [x, -5, z],
        [x * 0.8, -2, z + n * 3],
        [x * 0.7, 4, z * 0.68 + n * 3],
        [x * 0.5, 5, z * 0.36 + n * 3],
        [Math.sign(x) * 18, 9, Math.sign(z) * 12 + n * 4 - 10],
      )
    }
  }
  for (let i = 0; i < 4; i++) {
    const x = both[i % 2] * 10,
      z = both[Math.floor(i / 2)] * 10 - 10
    start('stud' + i, 'stud', [x, 2, z], [0, 0, 0])
    cyl(edge, 0, 12, 0, 1.35, 26)
    cyl(white, 0, 2.6, 0, 2.55, 5)
    start('grom' + i, 'stud', [x, 14, z], [0, 22, 0])
    cyl(orange, 0, 0, 0, 2.9, 6, 20)
    ring(rubber, 0, 2.8, 0, 3, 1.6, 0.7, 12)
    start('nut' + i, 'fastener', [x, 22, z], [0, 47, 0])
    cyl(silver, 0, 0, 0, 2.5, 3, 6)
    cyl(rubber, 0, 1.6, 0, 1.35, 0.4, 12)
  }
  function pcb(w: number, d: number, m: Mat) {
    box(m, 0, 0, 0, w, 1.7, d, 0.8)
    for (let a of both)
      for (let b of both) {
        ring(gold, 10 * a, 1, 10 * b, 2.36, 1.6, 0.24, 12)
        for (let i = 0; i < 7; i++) {
          box(edge, (i - 3) * 1.6, 1.25, 7.6 * a + b * 0.8, 0.98, 0.8, 0.44)
          box(gold, (i - 3) * 1.6 + 0.5, 1.26, 7.6 * a + b * 0.8, 0.35, 0.8, 0.45)
        }
      }
  }
  function socket(x: number, z: number, n: number, a = 0) {
    const w = n * 1.15 + 2
    box(white, x, 2.6, z, w, 3.5, 4, 0.32, a)
    box(deep, x + Math.sin(a) * 1.92, 2.7, z + Math.cos(a) * 1.92, w - 1, 2.3, 0.25, 0, a)
    for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * 1.1
      box(gold, x + u * Math.cos(a), 2.6, z - u * Math.sin(a), 0.44, 0.5, 5.1, 0, a)
    }
  }
  start('esc', 'esc', [0, 8, -10], [82, 33, -20])
  pcb(41, 39, green)
  for (let i of both)
    for (let k of both)
      for (let j = 0; j < 3; j++) {
        const z = k * (7 + j * 4)
        box(gold, i * 18, 1, z, 5, 0.36, 3.4, 0.18)
        box(black, i * 6, 1.8, z, 4, 1.7, 3, 0.25)
        box(black, i * 5, -1.8, z, 4, 1.7, 3, 0.25)
      }
  for (const side of both) {
    for (let j = 0; j < 6; j++) {
      const z = side * (3.25 + j * 2.45)
      box(black, side * 12.9, 1.25, z, 3.45, 0.88, 1.84, 0.12)
      box(silver, side * 14.5, 1.36, z, 1.12, 0.47, 1.37)
    }
  }
  box(deep, 0, 1.43, 0, 8.4, 1.1, 8.4, 0.3, 0.785)
  paint('AM32', 0, 2.04, 0, 6.9, 2.2)
  socket(0, 17, 8)
  for (let i of both) box(gold, i * 6, 1, -17, 6, 0.6, 4)
  start('cap', 'cap', [0, 9, -39], [56, 13, -36])
  cyl(rubber, 0, 0, 0, 6.7, 21, 32, 0).rotateZ(PI / 2)
  for (const i of both) {
    cyl(silver, i * 10.5, 0, 0, 6.2, 1, 24).rotateZ(PI / 2)
    wire(silver, 0.69, [i * 10, 0, 0], [i * 11, 0, 5])
  }
  cyl(white, -7.9, 0, 0, 6.77, 3.3, 32).rotateZ(PI / 2)
  start('capLegs', 'loom', [0, 9, -39], [56, 13, -36])
  for (const i of both) wire(silver, 0.69, [i * 11, 0, 5], [i * 6, 0.5, 12])
  start('fc', 'fc', [0, 19, -10], [-77, 53, -22])
  pcb(32, 27, black)
  box(deep, 0, 1.83, 0, 9, 1.9, 9, 0.25)
  paint('NXT', 0, 2.82, 0, 7, 2.6)
  socket(0, 11, 8)
  box(white, 0, -2.6, -11, 6.6, 3.5, 4, 0.32)
  box(deep, 0, -2.7, -12.95, 5.7, 2.3, 0.25)
  for (let i = 0; i < 4; i++) box(gold, (i - 1.5) * 1.1, -2.65, -11, 0.44, 0.5, 5.1)
  box(white, 1, -2.5, 10, 6, 3, 4, 0.32)
  box(gold, 2.75, -3, 11, 0.7, 0.6, 3)
  socket(-14, 9, 4, -PI / 2)
  socket(-14, 0, 4, -PI / 2)
  socket(-14, -9, 6, -PI / 2)
  box(silver, 14, 2.6, 0, 6, 3.5, 8, 0.5)
  box(rubber, 17.03, 2.6, 0, 0.2, 1.9, 6)
  box(silver, 0, 1.7, -11, 11, 1.6, 6)
  box(rubber, 0, 2, -14, 8, 1, 3)
  for (let i of both) {
    box(black, i * 7, 2, 4, 3, 2, 4, 0.4)
    box(gold, i * 7, 1.4, -5, 1, 1, 2)
  }
  start('bridge', 'loom', [0, 0, 0], [0, 17, 0], [0, 15, 10])
  for (let i = 0; i < 7; i++)
    wire(
      [rubber, red, white, blue, green, gold, orange][i],
      0.52,
      [i - 3, 10, 9],
      [i - 3, 14, 14],
      [i - 3, 21, 10],
      [i - 3, 21, 3],
    )
  start('rx', 'rx', [0, 9, -62], [-49, 46, -54])
  pcb(29, 17, green)
  box(black, -4, 2, 0, 9, 2, 9, 0.5)
  box(silver, 6, 2, 0, 5, 2, 8)
  socket(0, 7, 3)
  for (const i of both) {
    wire(rubber, 0.91, [10 * i, 0, -7], [28 * i, 8, -24], [49 * i, 38, -41])
    wire(black, 1.03, [49 * i, 38, -41], [54 * i, 44, -45], [65 * i, 59, -53])
  }
  start('rcwire', 'loom', [0, 0, 0], [0, 39, -10], [-23, 14, -30])
  for (let i = 0; i < 3; i++)
    wire(
      [gold, red, rubber][i],
      0.7,
      [i * 2, 11, -53],
      [-24 - i * 1.5, 13, -40],
      [-23 - i, 18, -9],
      [-16, 21, -1 + i],
    )
  start('jackTails', 'loom', [0, 0, 0], [0, 12, -60], [56, 29, -62])
  for (const i of both) {
    wire(
      i === 1 ? red : rubber,
      2.45,
      [6 * i, 9, -27],
      [23, 15 + 3 * i, -36],
      [47 + i * 3, 22, -38],
      [56 + i * 3, 29, -58],
    )
  }
  start('jack', 'jack', [0, 0, 0], [0, 12, -60], [56, 29, -62])
  for (const i of both) cyl(gold, 56 + 3 * i, 29, -70, 2.4, 6, 24, PI / 2)
  box(orange, 56, 29, -62, 15, 10, 13, 1)
  box(black, 56, 29, -56, 15, 10, 5, 1)
  start('bec', 'bec', [-32, 10, 20], [-65, 47, 0])
  box(blue, 0, 0, 0, 14, 2, 26, 0.6)
  box(black, 0, 4, 0, 11, 7, 11, 1)
  for (let i of both) for (const k of both) box(gold, k * 3, 1.6, 11 * i, 4, 1, 2)
  start('power', 'loom', [0, 0, 0], [-22, 16, 0], [-35, 12, 12])
  for (const i of both) {
    wire(i > 0 ? red : rubber, 1.12, [i * 6, 9, -27], [-30 + i * 2, 10, -19], [-32 + i * 2, 11, 9])
    wire(i > 0 ? red : rubber, 1, [-32 + i * 2, 11, 31], [-35 + i * 2, 13, 51], [-28, 12, 53 + i * 2])
  }
  start('computer', 'computer', [0, 11, 48], [-32, 44, 27])
  pcb(56, 59, green)
  box(black, 15, 2, -27, 10, 2.4, 4, 0.3)
  for (const x of [12, 15, 18]) box(gold, x, 3, -27, 1.2, 1.4, 2)
  box(deep, -26, 2, -1.5, 4, 2.8, 6.2, 0.25)
  for (const z of [-3, 0]) box(gold, -26, 3, z, 2.4, 1.7, 1.7)
  for (let j = 0; j < 4; j++)
    for (const side of both) box(gold, side * 14, 6.08, -11 + j * 2.2, 1, 0.35, 0.56)
  for (const i of both) for (const j of both) box(black, i * 17, 6.53, j * 15, 8, 1.2, 6, 0.25)
  box(black, 0, 3, 0, 47, 4, 47, 1)
  box(green, 0, 5.5, 0, 48, 1, 45)
  for (let i of both) {
    box(silver, 25 * i, 5, 10, 11, 9, 15, 0.8)
    box(deep, 30.6 * i, 5, 10, 0.42, 6, 13)
    box(blue, 31 * i, 4, 10, 0.5, 2, 12)
    box(silver, 21 * i, 5, -13, 15, 9, 13, 0.8)
    for (let j of both) {
      cyl(silver, 24 * i, -4, 25 * j, 2.6, 8, 6)
      bolt(24 * i, 1, 25 * j)
    }
  }
  for (let i = 0; i < 5; i++) box(deep, (i - 2) * 9, 6.5, 0, 8, 1, 18)
  start('ssd', 'ssd', [25, 6, 46], [72, 46, 22])
  box(green, 0, 0, 0, 22, 1, 30, 0.4)
  box(deep, 0, -1.5, 0, 17, 2, 18, 0.4)
  bolt(0, 1, 12)
  start('cool', 'cool', [0, 25, 48], [15, 82, 44], [0, 8, 0])
  box(black, 0, -4, 0, 52, 3.5, 52, 1.3)
  for (let i = -12; i <= 12; i++) box(edge, i * 2, -0.25, 0, 1, 5, 51)
  box(rubber, 0, 3, 0, 52, 2, 52, 1.2)
  ring(black, 0, 6, 0, 25, 21, 6)
  cyl(deep, 0, 4, 0, 21, 1, 48)
  cyl(black, 0, 6, 0, 9, 5, 36)
  for (let i = 0; i < 13; i++) {
    let a = (i * 2 * PI) / 13
    box(fan, 14 * Math.sin(a), 6.1, 14 * Math.cos(a), 4.5, 4.1, 11.7, 1, a + 0.42)
  }
  for (let i of both)
    for (let j of both) {
      box(black, i * 21, 6, j * 21, 10, 6, 10, 2)
      bolt(i * 22, 9, j * 22)
    }
  paint('ORIN', 0, 8.6, 0, 14, 4)
  start('uart', 'loom', [0, 0, 0], [3, 50, 9], [27, 14, 18])
  for (let i = 0; i < 3; i++)
    wire(
      [rubber, blue, orange][i],
      0.64,
      [i * 2, 17, -23],
      [22 + i * 2, 14, -13],
      [24 + i * 2, 17, 15],
      [16 + i * 2, 14, 21],
    )
  for (const [j, [x, z]] of postPos.entries()) {
    start('post' + j, 'post', [x, 19, z], [0, 40, 0])
    cyl(edge, 0, 0, 0, 2.85, 35, 12)
    for (const i of both) cyl(silver, 0, 15 * i, 0, 3.05, 3, 12)
    start('lock' + j, 'fastener', [x, 40, z], [0, 91, 0])
    bolt(0, 0, 0, 2.6, 6)
    start('low' + j, 'fastener', [x, -2, z], [0, -19, 0])
    cyl(silver, 0, 0, 0, 2.45, 1.5)
    cyl(deep, 0, -0.8, 0, 1.3, 0.12, 6)
  }
  start('deck', 'deck', [0, 38, 0], [0, 74, 0], [29, 1, 22])
  plate(0, 69, 171, [
    [0, 48, 57, 57],
    ...both.flatMap((i) => [
      [26 * i, -40, 4, 18],
      [26 * i, -64, 4, 14],
      [26 * i, -14, 4, 14],
      [22 * i, 7, 9, 16],
    ]),
    ...[0, 1, 2, 3].map((j) => [0, -5 + 5 * j, 29, 2.5]),
  ])
  for (let i of both) {
    for (let j of both) {
      beam(black, i * 29, j * 21, i * 41, j * 46, 0, 6, 2.6)
      beam(black, i * 41, j * 46, i * 29, j * 70, 0, 6, 2.6)
      cyl(black, i * 41, 0, j * 46, 4.5, 3)
    }
  }
  start('bracket', 'bracket', [0, 24, 84], [0, 55, 64])
  box(black, 0, 0, 0, 67, 20, 3, 1)
  for (let i of both) {
    box(black, i * 29, 7, -4, 6, 13, 10, 1)
    box(orange, i * 30, 15, -3, 6, 3, 10, 1)
    bolt(i * 30, 16, -4)
  }
  start('cam', 'cam', [0, 24, 98], [-30, 54, 89], [0, 0, 13])
  box(light, 0, 0, 0, 90, 25, 25, 8)
  box(white, 0, 0, 5, 89.8, 24.8, 15, 7.35)
  box(deep, 0, 0, 10.6, 79, 18.8, 4.2, 2.1)
  for (let i of both) cyl(deep, i * 38.5, 0, 10.6, 9.35, 4.18, 38, PI / 2)
  for (const x of [-25, -10, 6, 25]) {
    const r = x === 6 ? 3.65 : 6
    cyl(edge, x, 0, 12.91, r, 0.5, 36, PI / 2)
    cyl(rubber, x, 0, 13.25, r * 0.86, 0.4, 36, PI / 2)
    cyl(glass, x, 0, 13.5, r * 0.64, 0.5, 32, PI / 2)
    cyl(deep, x, 0, 13.81, r * 0.4, 0.25, 32, PI / 2)
    cyl(blue, x - 0.8, 1, 14, r * 0.14, 0.1, 16, PI / 2)
    cyl(white, x + 0.8, 1.4, 14, r * 0.08, 0.1, 12, PI / 2)
  }
  cyl(green, 16, 2, 13, 0.82, 0.7, 12, PI / 2)
  for (let i = -5; i <= 5; i++) box(edge, i * 2, 12.45, -1, 0.67, 0.22, 5, 0.1)
  for (let i of both) box(edge, i * 44.85, 0, 0, 0.45, 5, 8, 0.22)
  for (let j = 0; j < 2; j++) {
    start('camS' + j, 'fastener', [both[j] * 22.5, 24, 82], [0, 64, 77])
    cyl(silver, 0, 0, 0, 2.6, 2, 24, PI / 2)
    cyl(deep, 0, 0, -1.1, 1.5, 0.2, 6, PI / 2)
  }
  start('usb', 'usb', [0, 0, 0], [0, 61, 54], [50, 24, 76])
  wire(rubber, 1.97, [44, 24, 98], [53, 24, 98], [53, 18, 76], [45, 16, 59], [32, 16, 58])
  box(black, 47, 24, 98, 7, 6, 11, 1)
  box(black, 35, 16, 58, 11, 7, 14, 1)
  start('battery', 'battery', [0, 58, -43], [0, 110, -42], [0, 19, 0])
  box(black, 0, 0, 0, 49, 36, 74, 5.5)
  for (let i = -2; i < 3; i++) box(edge, 0, i * 5, 0, 49.3, 0.6, 67, 0.25)
  box(rubber, 0, 0, 0, 49.8, 36.5, 55, 3)
  paint('6S', 0, 18.33, -2, 31, 12, false, '#fb681c', '#191c21')
  paint('LiPo   //   22.2 V', 0, 18.4, 6, 32, 3.8)
  for (let i = 0; i < 4; i++) box(orange, 16 - i * 4, 18.32, -29, 2, 0.24, 6, 0, -0.4)
  for (let i of both)
    wire(
      i > 0 ? red : rubber,
      2.35,
      [20, 9 + 5 * i, -31],
      [28, 12 + 4 * i, -44],
      [46, 3 + 3 * i, -43],
      [56 + i * 3, -6, -36],
      [56 + i * 3, -21, -33],
    )
  box(orange, 56, -24, -33, 15, 13, 10, 1.1)
  box(black, 56, -17, -33, 15, 4, 10, 0.6)
  for (const i of both) cyl(gold, 56 + 3 * i, -30.5, -33, 1.75, 1.6)
  for (let i of both) {
    start(i === 1 ? 'strap1' : 'strap0', 'strap', [0, 58, -43 + 21 * i], [0, 121, -42 + 11 * i])
    box(rubber, 0, 18.9, 0, 53, 2.5, 13, 1)
    for (let k of both) {
      box(rubber, k * 25.8, 0, 0, 2.5, 38, 13, 0.8)
      box(orange, k * 26, 5, 0, 2.8, 2, 12)
      box(edge, k * 26, 11, 0, 3, 6, 14, 1)
    }
    paint('OMNI   /   NXT', 0, 20.2, 0, 34, 5)
  }
  // Batch static children by material. Keep each selectable object separate.
  for (const item of items) {
    const group = item.node
    const map = new Map<T.Material, T.BufferGeometry[]>()
    for (const c of group.children as T.Mesh<T.BufferGeometry, T.Material>[]) {
      c.updateMatrix()
      const geo = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry
      geo.applyMatrix4(c.matrix)
      if (!map.has(c.material)) map.set(c.material, [])
      map.get(c.material)!.push(geo)
    }
    group.clear()
    for (const [m, geos] of map) {
      const batch = new T.Mesh(geos.length === 1 ? geos[0] : mergeGeometries(geos), m)
      batch.userData.item = item.id
      batch.castShadow = true
      batch.receiveShadow = true
      group.add(batch)
    }
    if (item.id === 'base')
      group.traverse((o) => {
        if (o instanceof T.Mesh) o.receiveShadow = true
      })
  }
  return items
}
