import { Bangumi, type Service } from './bangumi'
import { read, remember } from '../utils/storage'
import { loadIndex, type Index, matchOne } from '../core/matcher'
import { batch } from '../core/sync'
import type { Anime, Collection, Match, Profile } from '../types'
import type { Progress } from '../components/Transfer'

export interface Source {
  api: Service
  demo: boolean
  index: (signal: AbortSignal) => Promise<Index>
  mapping: (id: number) => number | undefined
  store: (id: number, subject?: number) => boolean
}
export function live(token: string, limit: number): Source {
  return {
    api: new Bangumi(token, limit),
    demo: false,
    index: loadIndex,
    mapping: (id) => Number(read('manual:' + id)) || undefined,
    store: (id, subject) => remember('manual:' + id, subject ? String(subject) : undefined),
  }
}
export interface Cache {
  source: Source
  me?: Profile
  original?: Collection[]
  index?: Index
  matches: Map<number, Match>
}
export async function prepare(
  cache: Cache,
  anime: Anime[],
  limit: number,
  signal: AbortSignal,
  report: (p: Progress) => void,
) {
  const { api, mapping } = cache.source
  report({ phase: 'connect' })
  cache.me ??= await api.me(signal)
  report({ phase: 'collections' })
  cache.original ??= await api.collections(cache.me.username, signal, (n, total) =>
    report({ phase: 'collections', n, total }),
  )
  report({ phase: 'mapping' })
  cache.index ??= await cache.source.index(signal)
  const index = cache.index
  const remaining = anime.filter((a) => !cache.matches.has(a.id))
  await batch(
    remaining,
    limit,
    signal,
    async (a) => {
      const match = await matchOne(api, a, index, mapping(a.id), signal)
      signal.throwIfAborted()
      cache.matches.set(a.id, match)
    },
    (_, a) => report({ phase: 'match', n: cache.matches.size, total: anime.length, title: a.title }),
  )
  signal.throwIfAborted()
  return {
    source: cache.source,
    index,
    original: cache.original,
    me: cache.me,
    matches: anime.map((a) => cache.matches.get(a.id)!),
  }
}
export type Session = Awaited<ReturnType<typeof prepare>>
