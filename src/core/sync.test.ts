import { expect, it, vi } from 'vitest'
import type { Anime, Collection, EpisodeState, Match, Subject } from '../types'
import { ApiError, type Bangumi } from '../api/bangumi'
import { approveBatch, bulkCandidates, diff, defaults, plans, revise } from './diff'
import { matchOne, indexPairs } from './matcher'
import { retryable, sync, reconcile } from './sync'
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
it('auto-selects a unique corroborated title but requires review for weak or ambiguous results', async () => {
  const api = mock({ search: async () => [subject], episodes: async () => [ep(1), ep(2)] })
  const found = await matchOne(api, anime, indexPairs([]), undefined, signal)
  expect(found.kind).toBe('Exact')
  expect(diff(found, undefined, defaults).ready).toBe(true)
  const weak = await matchOne(api, { ...anime, format: '' }, indexPairs([]), undefined, signal)
  expect(weak.kind).toBe('Probable')
  expect(diff(weak, undefined, defaults).ready).toBe(false)
  expect(diff(weak, undefined, defaults, { verified: true }).ready).toBe(true)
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
  expect(diff(m, existing, defaults, { fields: { rate: 'bgm' } }).patch).toEqual({})
  expect(diff(m, existing, defaults, { verified: true, fields: { rate: 'mal' } }).patch).toEqual({
    rate: 8,
  })
  expect(diff(m, { ...existing, rate: 8 }, defaults).category).toBe('Unchanged')
})
it('sorts regular episodes, preserves existing watched IDs and never auto-fills gaps or SP', () => {
  expect(diff(match, undefined, defaults).episodeIds).toEqual([10, 20])
  const m = { ...match, episodes: [ep(1, 2), ep(2, 0, 1), ep(3)] }
  expect(diff(m, undefined, defaults, { verified: true, fields: { rate: 'mal' } }).ready).toBe(false)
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
  expect((await run([1], AbortSignal.abort()))[0].status).toBe('pending')
  expect(api.save).not.toHaveBeenCalled()
  expect(csv([{ ...(await run([]))[0], title: '=evil("foo")' }])).toContain(`"'=evil(""foo"")"`)
})

it('resumes only selected, unfinished entries across repeated cancellations', async () => {
  const queue = [1, 2, 3, 4].map((id) =>
    diff(
      {
        ...match,
        subject: { ...subject, id: id * 10 },
        anime: { ...anime, id, watched: 0 },
      },
      undefined,
      defaults,
    ),
  )
  const save = vi.fn()
  const collection = vi.fn().mockResolvedValue(undefined)
  const api = mock({ collection, save })
  const run = (previous?: Awaited<ReturnType<typeof sync>>) => {
    const controller = new AbortController()
    return sync(
      api,
      'me',
      queue,
      new Set([1, 2, 3, 4]),
      1,
      controller.signal,
      (done) => {
        if (done === 1) controller.abort()
      },
      previous,
    )
  }
  const first = await sync(api, 'me', queue, new Set([1, 2, 3]), 1, AbortSignal.abort(), vi.fn())
  const second = await run(first)
  expect(second.map((r) => r.status)).toEqual(['success', 'pending', 'pending', 'skipped'])
  expect(second.filter(retryable).map((r) => r.malId)).toEqual([2, 3])
  expect(csv(second)).toContain('"pending"')
  const third = await run(second)
  expect(third.map((r) => r.status)).toEqual(['success', 'success', 'pending', 'skipped'])
  collection.mockResolvedValueOnce({ ...existing, subject_id: 30 })
  const last = await run(third)
  expect(last[2]).toMatchObject({ status: 'failed', error: 'stale' })
  expect(collection.mock.calls.map(([, id]) => id)).toEqual([10, 20, 30])
  expect(save.mock.calls.map(([id]) => id)).toEqual([10, 20])
})

it('reconciles an interrupted episode write while resuming a pending entry', async () => {
  const controller = new AbortController()
  const second = { ...match, subject: { ...subject, id: 11 }, anime: { ...anime, id: 2, watched: 0 } }
  const queue = plans([match, second], new Map(), defaults, {})
  const save = vi.fn()
  const watch = vi.fn(async () => {
    controller.abort()
    throw Error('timeout')
  })
  const api = mock({
    collection: async () => undefined,
    episodes: async () => match.episodes!,
    save,
    watch,
  })
  const selected = new Set([1, 2])
  const first = await sync(api, 'me', queue, selected, 1, controller.signal, vi.fn())
  expect(first.map((r) => r.status)).toEqual(['partial', 'pending'])
  api.collection = async (_, id) => (id === 10 ? { ...existing, rate: anime.rate } : undefined)
  api.episodes = async () => [ep(1, 2), ep(2, 2)]
  const resumed = await sync(api, 'me', queue, selected, 1, signal, vi.fn(), first)
  expect(resumed.map((r) => r.status)).toEqual(['success', 'success'])
  expect(save.mock.calls.map(([id]) => id)).toEqual([10, 11])
  expect(watch).toHaveBeenCalledOnce()
})

it.each([undefined, 10])(
  'retains the subject on an episode-only error (manual ID %s)',
  async (custom) => {
    const api = mock({
      subject: async () => subject,
      episodes: async () => {
        throw new ApiError(503)
      },
    })
    const found = await matchOne(api, anime, indexPairs([[1, 10]]), custom, signal)
    expect(found).toMatchObject({ subject, kind: custom ? 'Manual' : 'Exact', episodeError: 'server' })
    const blocked = diff(found, undefined, defaults)
    expect(blocked).toMatchObject({ category: 'Conflict', ready: false, issues: ['episodeLoad'] })
    const omitted = diff(found, undefined, defaults, { episodes: [] })
    expect(omitted).toMatchObject({ ready: true, issues: ['omittedProgress'], episodeIds: [] })
    expect(omitted.patch).toEqual({ type: 2, rate: 8 })
    const bulk = approveBatch([blocked], {}, { keep: false, verify: false, progress: true })
    expect(diff(found, undefined, defaults, bulk[anime.id])).toEqual(omitted)
    const refreshed = { ...found, episodeError: undefined, episodes: [ep(1, 2), ep(2)] }
    expect(diff(refreshed, undefined, defaults).episodeIds).toEqual([20])
    expect(diff(refreshed, undefined, defaults, bulk[anime.id]).episodeIds).toEqual([])
    expect(diff(found, undefined, { ...defaults, progress: false }).ready).toBe(true)
    expect(diff(found, existing, defaults, { episodes: [] }).ready).toBe(false)
    const save = vi.fn()
    await sync(
      mock({ collection: async () => undefined, save }),
      'me',
      [omitted],
      new Set([1]),
      1,
      signal,
      vi.fn(),
    )
    expect(save).toHaveBeenCalledWith(10, omitted.patch, true, signal)
  },
)

it.each([401, 429])('still stops matching for episode API status %i', async (status) => {
  const api = mock({
    subject: async () => subject,
    episodes: async () => {
      throw new ApiError(status)
    },
  })
  await expect(matchOne(api, anime, indexPairs([[1, 10]]), undefined, signal)).rejects.toMatchObject({
    status,
  })
})

it('falls back to a local Japanese alias on an English miss, sharing the dictionary', async () => {
  const load = vi.fn(async (): Promise<[number, string, number][]> => [[1, '例の作品', 2020]])
  const index = indexPairs([], load)
  const search = vi.fn(async (title: string) =>
    title === '例の作品'
      ? [{ ...subject, name: title }]
      : [{ ...subject, id: 11, name: 'Something else' }],
  )
  const api = mock({ search, episodes: async () => [] })
  const result = await matchOne(api, anime, index, undefined, signal)
  expect(result.kind).toBe('Exact')
  expect(result.subject?.id).toBe(10)
  expect(search.mock.calls).toEqual([
    ['Example', signal],
    ['例の作品', signal],
  ])
  expect(result.candidates).toHaveLength(2)
  await matchOne(api, anime, index, undefined, signal)
  expect(load).toHaveBeenCalledOnce()
})
it('keeps direct pairs despite extra chapters, and does not use aliases to guess a known split', async () => {
  const load = vi.fn(async (): Promise<[number, string, number][]> => [])
  const api = mock({
    subject: async () => ({ ...subject, total_episodes: 3 }),
    episodes: async () => match.episodes!,
    search: async () => [subject],
  })
  const result = await matchOne(api, anime, indexPairs([[1, 10]], load), undefined, signal)
  expect(load).not.toHaveBeenCalled()
  expect(result.kind).toBe('Exact')
  expect(result.inconsistent).toBe(false)
  expect(diff(result, undefined, defaults).episodeIds).toEqual([10, 20])
  const shared = await matchOne(
    api,
    anime,
    indexPairs([
      [2, 10],
      [3, 10],
    ]),
    undefined,
    signal,
  )
  expect(shared.kind).toBe('Ambiguous')
})
it('accepts a complete consecutively numbered season and excludes absent or irregular progress', () => {
  const m = { ...match, episodes: [ep(14), ep(13)] }
  expect(diff(m, undefined, defaults).episodeIds).toEqual([130, 140])
  expect(diff({ ...m, anime: { ...anime, total: 0 } }, undefined, defaults).ready).toBe(false)
  expect(diff({ ...m, episodes: [ep(1.5), ep(2.5)] }, undefined, defaults).ready).toBe(false)
  const empty = diff({ ...m, episodes: [ep(1, 0, 1)] }, undefined, defaults)
  expect(empty.ready).toBe(true)
  expect(empty.episodeIds).toEqual([])
  expect(empty.issues).toContain('noEpisodes')
  const unchanged = diff(
    { ...m, kind: 'Probable', episodes: [ep(1, 2), ep(3, 2)] },
    { ...existing, rate: 8 },
    defaults,
  )
  expect(unchanged.category).toBe('Unchanged')
})
it('approves across pages without changing exclusions, manual episodes or ambiguous targets', () => {
  const list = Array.from({ length: 110 }, (_, i) => ({
    ...match,
    kind: 'Probable' as const,
    anime: { ...anime, id: i + 1 },
    subject: { ...subject, id: i + 1 },
  }))
  const choices = { 1: { episodes: [20] }, 2: { skip: true } }
  const rows = plans(list, new Map(), defaults, choices)
  const unsafe = [
    diff({ ...match, kind: 'Ambiguous', subject: undefined }, undefined, defaults),
    diff({ ...match, kind: 'Unmatched', subject: undefined }, undefined, defaults),
    diff(match, undefined, defaults, {}, true),
    diff(match, existing, { ...defaults, comments: true, strategy: 'overwrite' }),
    diff({ ...match, anime: { ...anime, type: 1 } }, existing, { ...defaults, strategy: 'overwrite' }),
  ]
  const filtered = bulkCandidates([...rows.filter((p) => p.match.anime.id !== 3), ...unsafe])
  expect(filtered).toHaveLength(108)
  const next = approveBatch(filtered, choices, { keep: true, progress: true, verify: true })
  expect(next[1].episodes).toEqual([20])
  expect(next[2]).toEqual({ skip: true })
  expect(next[3]).toBeUndefined()
  expect(plans(list, new Map(), defaults, next).filter((p) => p.ready)).toHaveLength(108)
  expect(choices[1]).toEqual({ episodes: [20] })
})
it('keeps conflicting values by default and omits only uncertain progress in bulk', () => {
  const m = { ...match, episodes: [ep(1), ep(3)] }
  const before = { ...existing, ep_status: 0, type: 1 as const }
  const rows = bulkCandidates([diff(m, before, defaults)])
  const keep = approveBatch(rows, {}, { keep: true, progress: true, verify: false })
  const after = diff(m, before, defaults, keep[1])
  expect(after.patch).toEqual({ type: 2 })
  expect(after.episodeIds).toEqual([])
  expect(after.issues).toContain('omittedProgress')
  expect(after.ready).toBe(true)
  const progressOnly = approveBatch(rows, {}, { keep: false, progress: true, verify: false })
  expect(diff(m, before, defaults, progressOnly[1]).ready).toBe(false)
  expect(diff(m, before, defaults, { ...progressOnly[1], fields: { rate: 'mal' } }).patch).toEqual({
    type: 2,
    rate: 8,
  })
})
it('keeps sequel punctuation distinct and checks the alias when English evidence is weak', async () => {
  const show = { ...anime, title: 'Series!' }
  const weak = { ...subject, name: 'Series!', platform: undefined }
  const search = vi.fn(async (term: string) =>
    term === 'Series!' ? [weak] : [{ ...subject, id: 11, name: '作品' }],
  )
  const api = mock({ search, episodes: async () => [] })
  const found = await matchOne(
    api,
    show,
    indexPairs([], async () => [[1, '作品', 2020]]),
    undefined,
    signal,
  )
  expect(search).toHaveBeenCalledTimes(2)
  expect(found.kind).toBe('Ambiguous')
  api.search = async () => [{ ...subject, name: 'Series!!' }]
  expect((await matchOne(api, show, indexPairs([]), undefined, signal)).subject).toBeUndefined()
})

it('keeps independent field decisions through unrelated options and reversible exclusions', () => {
  const m: Match = { ...match, kind: 'Probable' }
  const before: Collection = { ...existing, type: 3, ep_status: 0 }
  const choices = {
    1: { verified: true, fields: { rate: 'bgm' as const, type: 'mal' as const }, episodes: [20] },
  }
  const options = { ...defaults, tags: true }
  const revised = revise(choices, defaults, options)
  expect(revised[1]).toEqual(choices[1])
  expect(diff(m, before, options, revised[1])).toMatchObject({
    ready: true,
    episodeIds: [20],
    patch: { type: 2, tags: ['kept', 'new'] },
  })
  expect(diff(m, before, options, revised[1]).patch).not.toHaveProperty('rate')
  const disabled = revise(revised, options, { ...options, rating: false })
  expect(disabled[1].verified).toBe(true)
  expect(disabled[1].fields).toEqual({ type: 'mal' })
  expect(diff(m, before, options, disabled[1]).ready).toBe(false)
  expect(diff(m, before, options, { ...choices[1], skip: true }).ready).toBe(false)
})
it('requires explicit per-field choices for destructive changes and preserves privacy', () => {
  const m: Match = { ...match, anime: { ...anime, type: 1, rate: 0, watched: 0 } }
  const opts = { ...defaults, strategy: 'overwrite' as const, tags: true, comments: true }
  const plan = diff(m, existing, opts)
  expect(plan.conflicts).toEqual(['regression', 'tags', 'comments'])
  expect(bulkCandidates([plan])).toEqual([])
  expect(diff(m, existing, opts, { fields: { type: 'mal', tags: 'bgm' } }).ready).toBe(false)
  expect(
    diff(m, existing, opts, { fields: { type: 'mal', tags: 'bgm', comment: 'mal' } }).patch,
  ).toEqual({ type: 1, comment: anime.comment })
})
it('rechecks partial writes without saving and counts only missing progress for retry', async () => {
  const save = vi.fn(),
    watch = vi.fn()
  const p = diff(match, undefined, defaults)
  const api = mock({
    save,
    watch,
    collection: async () => ({ ...existing, rate: 8, ep_status: 1 }),
    episodes: async () => [ep(1, 2), ep(2)],
  })
  expect(await reconcile(api, 'user', p, signal)).toMatchObject({
    category: 'Update',
    patch: {},
    episodeIds: [20],
  })
  expect(save).not.toHaveBeenCalled()
  expect(watch).not.toHaveBeenCalled()
})
