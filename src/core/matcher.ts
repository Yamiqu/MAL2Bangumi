import { ApiError, message, type Bangumi } from '../api/bangumi'
import type { Anime, Subject, Match } from '../types'

export type Pair = [number, number, string?, number?]
export function indexPairs(rows: Pair[]) {
  const byMal = new Map<number, Pair[]>()
  const owners = new Map<number, Set<number>>()
  for (const row of rows) {
    const [mal, bgm] = row
    if (!Number.isSafeInteger(mal) || !Number.isSafeInteger(bgm) || mal <= 0 || bgm <= 0)
      throw Error('mapping')
    if (!byMal.has(mal)) byMal.set(mal, [])
    byMal.get(mal)!.push(row)
    if (!owners.has(bgm)) owners.set(bgm, new Set())
    owners.get(bgm)!.add(mal)
  }
  return { byMal, owners }
}
export type Index = ReturnType<typeof indexPairs>
export async function loadIndex(signal: AbortSignal) {
  const response = await fetch(import.meta.env.BASE_URL + 'data/mapping.json', {
    signal,
    mode: 'same-origin',
    credentials: 'omit',
  })
  if (!response.ok) throw Error('mapping')
  return indexPairs(await response.json())
}

function normalize(name: string) {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}]/gu, '')
}
function inconsistent(a: Anime, s: Subject, year?: number) {
  const format = (f: string) =>
    f
      .toUpperCase()
      .replace(/^ONA$/, 'WEB')
      .replace(/^OAD$/, 'OVA')
      .replace(/^剧场版$/, 'MOVIE')
      .replace(/^TV SPECIAL$/, 'SPECIAL')
  const size = s.total_episodes || s.eps
  return !!(
    (a.total && size && a.total !== size) ||
    (year && s.date && Number(s.date.slice(0, 4)) !== year) ||
    (a.format && s.platform && format(a.format) !== format(s.platform))
  )
}

export async function manual(
  api: Bangumi,
  anime: Anime,
  subject: Subject,
  signal: AbortSignal,
): Promise<Match> {
  const episodes = anime.watched ? await api.episodes(subject.id, signal) : undefined
  return {
    anime,
    subject,
    candidates: [subject],
    kind: 'Manual',
    episodes,
    inconsistent: inconsistent(anime, subject),
  }
}

export async function matchOne(
  api: Bangumi,
  anime: Anime,
  index: Index,
  custom: number | undefined,
  signal: AbortSignal,
): Promise<Match> {
  const pairs = index.byMal.get(anime.id) ?? []
  const candidates: Subject[] = []
  const base = { anime, candidates }
  try {
    if (custom) return await manual(api, anime, await api.subject(custom, signal), signal)
    for (const id of new Set(pairs.map((p) => p[1]))) {
      try {
        candidates.push(await api.subject(id, signal))
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error
      }
    }
    let subject: Subject | undefined
    let kind: Match['kind'] = 'Ambiguous'
    const year = pairs[0]?.[3]
    if (candidates.length) {
      if (pairs.length === 1 && index.owners.get(candidates[0].id)?.size === 1) {
        subject = candidates[0]
        kind = inconsistent(anime, subject, year) ? 'Probable' : 'Exact'
      }
    } else {
      const titles = [
        ...new Set([...pairs.map((p) => p[2]), anime.title].filter((t): t is string => !!t)),
      ]
      for (const title of titles) {
        for (const s of await api.search(title, signal))
          if (!candidates.some((c) => c.id === s.id)) candidates.push(s)
      }
      if (!candidates.length) return { ...base, kind: 'Unmatched' }
      const names = titles.map(normalize)
      const plausible = candidates.filter(
        (s) =>
          [s.name, s.name_cn].some((n) => n && names.includes(normalize(n))) &&
          !inconsistent(anime, s, year),
      )
      if (plausible.length === 1 && pairs.length <= 1) {
        subject = plausible[0]
        kind = 'Probable'
      }
    }
    const episodes = subject && anime.watched ? await api.episodes(subject.id, signal) : undefined
    return {
      ...base,
      kind,
      subject,
      episodes,
      inconsistent: !!subject && inconsistent(anime, subject, year),
    }
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof ApiError && [401, 429].includes(error.status)) throw error
    return { ...base, kind: 'Unmatched', error: message(error) }
  }
}
