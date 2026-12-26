import { expect, it, vi } from 'vitest'
import { demo } from '../api/demo'
import { prepare, type Cache } from '../api/source'
import { plans, defaults, pending, malId } from './diff'
import { initial, reducer, report } from './session'
import { sync } from './sync'

it('resumes interrupted matching from the in-memory cache and locks a completed batch', async () => {
  const { list, source } = demo()
  const cache: Cache = { source, matches: new Map() }
  const controller = new AbortController()
  const first = vi.spyOn(source.api, 'subject')
  const save = vi.spyOn(source.api, 'save')
  const watch = vi.spyOn(source.api, 'watch')
  await expect(
    prepare(cache, list.anime, 1, controller.signal, (p) => {
      if (p.phase === 'match' && p.n === 11) controller.abort()
    }),
  ).rejects.toThrow()
  expect(cache.matches.size).toBe(11)
  first.mockClear()
  const signal = new AbortController().signal
  const session = await prepare(cache, list.anime, 2, signal, () => {})
  expect(first.mock.calls.some(([id]) => id === 1001)).toBe(false)
  const state = reducer(initial, { type: 'matched', session })
  const rows = plans(session.matches, state.existing, defaults, {})
  const queue = rows.filter((p) => p.ready)
  expect(queue).toHaveLength(265)
  expect(rows.filter(pending)).toHaveLength(15)
  expect(save).not.toHaveBeenCalled()
  expect(watch).not.toHaveBeenCalled()
  const preview = reducer(state, { type: 'preview', queue })
  const writing = reducer(preview, { type: 'write' })
  expect(reducer(writing, { type: 'edit', edits: { choices: { 16: { skip: true } } } })).toBe(writing)
  const batch = await sync(
    source.api,
    session.me.username,
    queue,
    new Set(queue.map(malId)),
    2,
    signal,
    () => {},
  )
  const result = reducer(writing, { type: 'finish', batch })
  const review = reducer(result, { type: 'review' })
  const next = plans(
    session.matches,
    state.existing,
    defaults,
    { 1: { fields: { rate: 'bgm' } } },
    review.completed,
  )
  expect(next.filter((p) => p.ready).map(malId)).toEqual([1])
  expect(report(next, review.results).filter((r) => r.status === 'success')).toHaveLength(265)
  expect(reducer(review, { type: 'reset' }).session).toBeUndefined()
  expect(reducer(review, { type: 'reset' })).toMatchObject({
    completed: new Set(),
    choices: {},
    results: new Map(),
  })
})
