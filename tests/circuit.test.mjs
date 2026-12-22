import test from 'node:test'
import assert from 'node:assert/strict'
import {
  allWires,
  network,
  areas,
  pins,
  validHarness,
  scaffold,
  byArea,
  bridge,
  progress,
  clean,
  faultWires,
  targets,
  measured,
  currentArea,
  bothEnds,
} from '../src/circuit.ts'
import { course } from '../src/course.ts'
test('34 individual leads, 11 harnesses and V1 migration', () => {
  assert.equal(allWires.length, 34)
  assert.equal(areas.length, 11)
  assert.ok(validHarness(allWires) && clean(allWires))
  for (const g of areas) {
    assert.ok(bothEnds(g).every((p) => pins[p]))
    const w = scaffold(g.index, [0])
    assert.deepEqual(progress(g, w), [0])
    assert.ok(clean(w, g.index - 1))
  }
  assert.ok(!validHarness([...allWires, { a: 'B+', b: 'X+' }]))
  assert.ok(!validHarness([{ a: 'P+', b: 'FG' }]))
  assert.ok(!validHarness([{ a: 'F1', b: 'F1' }]))
  assert.ok(!validHarness([{ a: 'constructor', b: 'E1' }]))
  assert.equal(progress(byArea.main, [...allWires, bridge]).length, 3)
})
test('seven meter tasks require the right instrument, probe pair and actual value', () => {
  course.forEach((s, i) => {
    if (s.kind !== 'meter') return
    const [mode, a, b] = targets[s.case]
    const g = currentArea(i)
    assert.ok([a, b].every((id) => bothEnds(g).includes(id)))
    const w = scaffold(i, s.case === 'open' ? [0] : [])
    const { measure } = network(w, ['rail', 'bec'].includes(s.case), s.case === 'pack')
    assert.ok(measured(s.case, mode, a, b, measure(a, b, mode)), s.case)
    assert.ok(!measured(s.case, mode, a, a, measure(a, a, mode)))
  })
  assert.equal(network(scaffold(25), false).measure('B-', 'B+', '通断').beep, true)
})
test('arbitrary polarity, floating nodes, loads, return paths and protection', () => {
  const full = network(allWires, true)
  assert.ok(full.on && full.fc && full.bec)
  assert.equal(full.measure('FV', 'FG', 'V⎓').display, '-5.01 V')
  assert.equal(full.measure('FV', 'FG', '通断').display, 'LOCK')
  assert.equal(full.measure('FR', 'FG', 'V⎓').display, '浮空')
  assert.equal(network([], true).measure('X-', 'X+', 'V⎓').value, 22.84)
  for (const [a, b] of [
    ['B+', 'B-'],
    ['EM1A', 'EM1B'],
    ['EM1A', 'M1B'],
    ['RV', 'FG'],
    ['F1', 'E0'],
    ['TV', 'UR'],
    ['V12', 'RV'],
    ['JG', 'OP'],
    ['RS', 'FV'],
    ['X+', 'BC-'],
  ]) {
    const s = network([...allWires, { a, b }], true)
    assert.ok(s.trip && !s.on, a + b)
  }
  assert.equal(
    network(
      [
        { a: 'X+', b: 'B-' },
        { a: 'X-', b: 'B+' },
      ],
      true,
    ).on,
    false,
  )
  assert.equal(network([], false, true).measure('P-', 'P+', 'Ω').display, 'LOCK')
})
test('continuity is computed on all copper including the motor windings', () => {
  const { measure } = network(allWires, false)
  assert.equal(measure('EM1A', 'EM1B', 'Ω').display, '0.52 Ω')
  assert.equal(measure('EM1A', 'EM2A', '通断').display, 'OL')
  assert.equal(measure('X+', 'B+', 'Ω').display, '0.18 Ω')
  assert.equal(measure('X+', 'X-', '通断').display, 'OL')
  assert.ok(network([...allWires, bridge], false).measure('X+', 'X-', '通断').beep)
})
test('five seeded faults give distinct physical results', () => {
  for (let i = 0; i < 5; i++) assert.ok(!clean(faultWires(i)) && validHarness(faultWires(i)))
  const power = (n) => network(faultWires(n), true)
  assert.equal(power(0).measure('RG', 'RV', 'V⎓').display, '0.00 V')
  assert.ok(power(1).trip)
  assert.ok(power(2).measure('JG', 'JP', 'V⎓').value < 9.1)
  assert.equal(network(faultWires(2), false).measure('OP', 'JP', 'Ω').display, '8.12 Ω')
  assert.equal(network(faultWires(3), false).measure('TT', 'UR', '通断').display, 'OL')
  assert.equal(power(4).bec, false)
})
