import { test } from 'node:test'
import assert from 'node:assert/strict'
import { course, total, built, completed, debugStart, mix } from '../src/course.ts'
import { parts, sources } from '../src/parts.ts'
test('每个关卡可判定、可追溯', () => {
  const ids = built(course.length)
  assert.equal(ids.length, new Set(ids).size)
  for (const [i, s] of course.entries()) {
    assert.ok(sources[s.src], s.title)
    assert.ok(s.unit > 0)
    assert.equal(completed(i + 1) - completed(i), s.unit)
    if (s.kind === 'wire') {
      const right = s.pairs.map((p) => p[1]).concat(s.extra)
      assert.equal(right.length, new Set(right).size)
      assert.equal(s.pairs.length, new Set(s.pairs.map((p) => p[0])).size)
      assert.equal(mix(right, i).length, right.length)
    }
    if (s.kind === 'check')
      for (const [, ok, no, why] of s.checks) {
        assert.notEqual(ok, no)
        assert.ok(why)
      }
    if (s.kind === 'place') {
      assert.ok(s.choices.length > 1)
      assert.equal(s.unit, s.ids.length)
    }
  }
  assert.equal(completed(course.length), total)
  assert.equal(new Set(parts.map((p) => p.id)).size, parts.length)
  for (const p of parts) assert.ok(sources[p.src])
})
test('四桨仅在无桨调试及断电收尾后装入', () => {
  const prop = course.findIndex((s) => s.ids.includes('prop0'))
  assert.equal(course[prop - 1].title, '保存记录并断供')
  assert.ok(prop > debugStart)
  assert.ok(!built(prop).some((id) => id.startsWith('prop')))
  assert.equal(built(prop).filter((id) => id.startsWith('phase')).length, 12)
  assert.equal(built(prop).filter((id) => /^m\ds\d$/.test(id)).length, 16)
  assert.equal(built(course.length).filter((id) => id.startsWith('prop')).length, 4)
  assert.ok(course.slice(prop).every((s) => ['place', 'check'].includes(s.kind)))
})
