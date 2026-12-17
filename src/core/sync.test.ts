import { expect, it, vi } from 'vitest'
import type { Anime, Collection, EpisodeState, Match, Subject } from '../types'
import { ApiError, type Bangumi } from '../api/bangumi'
import { diff, defaults, plans } from './diff'
import { matchOne, indexPairs } from './matcher'
import { sync } from './sync'
import { csv } from '../utils/download'
const anime: Anime = {
  id: 1,
  title: 'Example',
  type: 2,
  total: 2,
  rate: 8,
  watched: 2,
  tags: ['new'],
  comment: 'Great!',
  format: 'TV',
  issues: [],
}
const subject: Subject = {
  id: 10,
  name: 'Example',
  name_cn: '',
  eps: 2,
  type: 2,
  date: '2020-01-01',
  platform: 'TV',
}
const existing: Collection = {
  subject_id: 10,
  rate: 9,
  type: 2,
  tags: ['kept'],
  comment: 'Private',
  ep_status: 2,
  private: true,
}
const ep = (sort: number, type: EpisodeState['type'] = 0, kind = 0): EpisodeState => ({
  episode: { id: sort * 10, sort, type: kind, name: '', name_cn: '' },
  type,
})
const match: Match = {
  kind: 'Exact',
  anime,
  subject,
  candidates: [subject],
  episodes: [ep(2), ep(1), ep(3, 0, 1)],
}
const signal = new AbortController().signal
const mock = (methods: Partial<Bangumi>) => methods as Bangumi
it('respects manual precedence, detects splits and flags year mismatches', async () => {
  const api = mock({ subject: async (id) => ({ ...subject, id }), episodes: async () => [] })
  const pairs = indexPairs([
    [1, 10],
    [1, 11],
    [2, 10],
  ])
  expect((await matchOne(api, anime, pairs, 12, signal)).kind).toBe('Manual')
  expect((await matchOne(api, anime, pairs, undefined, signal)).kind).toBe('Ambiguous')
  expect((await matchOne(api, { ...anime, id: 2 }, pairs, undefined, signal)).kind).toBe('Ambiguous')
  expect(
    (await matchOne(api, anime, indexPairs([[1, 10, 'Example', 2019]]), undefined, signal)).kind,
  ).toBe('Probable')
  expect((await matchOne(api, anime, indexPairs([[1, 10]]), undefined, signal)).kind).toBe('Exact')
})
it('a unique matching title requires approval, same-name results require selection', async () => {
  const api = mock({ search: async () => [subject], episodes: async () => [ep(1), ep(2)] })
  const found = await matchOne(api, anime, indexPairs([]), undefined, signal)
  expect(found.kind).toBe('Probable')
  expect(diff(found, undefined, defaults).ready).toBe(false)
  expect(diff(found, undefined, defaults, { accept: true }).ready).toBe(true)
  api.search = async () => [subject, { ...subject, id: 11 }]
  expect((await matchOne(api, anime, indexPairs([]), undefined, signal)).kind).toBe('Ambiguous')
})
it('does not overwrite completed status, private settings, existing comment or a rating with zero', () => {
  const m = {
    ...match,
    anime: { ...anime, type: 3 as const, rate: 0, watched: 1 },
    episodes: [ep(1, 2), ep(2, 2)],
  }
  const p = diff(m, existing, { ...defaults, comments: true, tags: true })
  expect(p.patch).toEqual({ tags: ['kept', 'new'] })
  expect(p.issues).toEqual(
    expect.arrayContaining(['protectedComment', 'protectedStatus', 'protectedProgress']),
  )
  expect(p.episodeIds).toEqual([])
  expect(diff(m, existing, { ...defaults, strategy: 'skip' }).category).toBe('Skipped')
  expect(diff(m, existing, { ...defaults, comments: true, strategy: 'overwrite' }).category).toBe(
    'Conflict',
  )
})
it('keeps comments opt-in, validates limits and blocks conflicts until approved', () => {
  expect(diff(match, undefined, defaults).patch).toEqual({ type: 2, rate: 8 })
  const p = diff({ ...match, anime: { ...anime, tags: ['x'], comment: 'a'.repeat(381) } }, undefined, {
    ...defaults,
    comments: true,
    tags: true,
  })
  expect(p.issues).toEqual(['invalidTags', 'invalidComment'])
  const m = { ...match, episodes: [ep(1, 2), ep(2, 2)] }
  expect(diff(m, existing, defaults).ready).toBe(false)
  expect(diff(m, existing, defaults, { keep: true }).patch).toEqual({})
  expect(diff(m, existing, defaults, { accept: true }).patch).toEqual({ rate: 8 })
  expect(diff(m, { ...existing, rate: 8 }, defaults).category).toBe('Unchanged')
})
it('sorts regular episodes, preserves existing watched IDs and never auto-fills gaps or SP', () => {
  expect(diff(match, undefined, defaults).episodeIds).toEqual([10, 20])
  const m = { ...match, episodes: [ep(1, 2), ep(2, 0, 1), ep(3)] }
  expect(diff(m, undefined, defaults, { accept: true }).ready).toBe(false)
  expect(diff(m, undefined, defaults, { episodes: [10, 20, 30] }).episodeIds).toEqual([30])
  const dropped = { ...match, episodes: [ep(1, 3), ep(2)] }
  expect(diff(dropped, undefined, defaults).ready).toBe(false)
  expect(diff(match, existing, defaults).issues).toContain('progressMismatch')
})
it('blocks multiple sources for one target until all but one are skipped', () => {
  const other = { ...match, anime: { ...anime, id: 2 } }
  expect(plans([match, other], new Map(), defaults, {}).every((p) => !p.ready)).toBe(true)
  expect(plans([match, other], new Map(), defaults, { 2: { skip: true } })[0].ready).toBe(true)
})
it('recovers partial results and skips completed writes on retry and rerun', async () => {
  const other = { ...match, subject: { ...subject, id: 11 }, anime: { ...anime, id: 2, watched: 0 } }
  const queue = plans([match, other], new Map(), defaults, {})
  const collections = new Map<number, Collection>()
  const save = vi.fn(async (id: number) => {
    collections.set(id, { ...existing, subject_id: id, ep_status: 0, rate: 8 })
  })
  const watch = vi.fn().mockRejectedValueOnce(new ApiError(503)).mockResolvedValue(undefined)
  const api = mock({
    collection: async (_, id) => collections.get(id),
    episodes: async () => match.episodes!,
    save,
    watch,
  })
  const args = [api, 'me', queue, new Set([1, 2]), 2, signal, vi.fn()] as const
  const first = await sync(...args)
  expect(first.map((r) => r.status)).toEqual(['partial', 'success'])
  const second = await sync(...args, first)
  expect(second.map((r) => r.status)).toEqual(['success', 'success'])
  expect(save).toHaveBeenCalledTimes(2)
  expect(watch).toHaveBeenCalledTimes(2)
  api.episodes = async () => [ep(1, 2), ep(2, 2)]
  expect((await sync(...args)).every((r) => r.status === 'skipped')).toBe(true)
  expect(watch).toHaveBeenCalledTimes(2)
})
it('avoids unselected, stale, aborted or conflicting writes and escapes spreadsheet formulas', async () => {
  const api = mock({ collection: async () => existing, save: vi.fn() })
  const queue = [diff(match, undefined, defaults)]
  const run = (ids: number[], s = signal) => sync(api, 'me', queue, new Set(ids), 1, s, vi.fn())
  expect((await run([1]))[0].error).toBe('stale')
  expect((await run([]))[0].status).toBe('skipped')
  expect((await run([1], AbortSignal.abort()))[0].status).toBe('skipped')
  expect(api.save).not.toHaveBeenCalled()
  expect(csv([{ ...(await run([]))[0], title: '=evil("foo")' }])).toContain(`"'=evil(""foo"")"`)
})
