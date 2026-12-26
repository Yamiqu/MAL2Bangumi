import { ApiError, message, type Service } from '../api/bangumi'
import type { Anime, Subject, Match } from '../types'

export type Pair = [number, number, string?, number?]
type TitleRow = [number, string, number]
export function indexPairs(rows: Pair[], loadTitles?: (signal: AbortSignal) => Promise<TitleRow[]>) {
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
  // One shared, lazy same-origin request, even with concurrent title searches.
  let hints: Promise<Map<number, TitleRow>> | undefined
  async function lookup(id: number, signal: AbortSignal) {
    if (!loadTitles) return
    hints ??= loadTitles(signal)
      .then((rows) => new Map(rows.map((row) => [row[0], row])))
      .catch(() => {
        // Retry on a new match session after cancellation.
        if (signal.aborted) hints = undefined
        // A missing optional dictionary must not break normal searches.
        return new Map<number, TitleRow>()
      })
    const titles = await hints
    signal.throwIfAborted()
    return titles.get(id)
  }
  return { byMal, owners, lookup }
}
export type Index = ReturnType<typeof indexPairs>
async function data(path: string, signal: AbortSignal) {
  const response = await fetch(import.meta.env.BASE_URL + 'data/' + path, {
    signal,
    mode: 'same-origin',
    credentials: 'omit',
  })
  if (!response.ok) throw Error('mapping')
  return response.json()
}
export async function loadIndex(signal: AbortSignal) {
  return indexPairs(await data('mapping.json', signal), async (s) => (await data('titles.json', s)).rows)
}

function normalize(name: string) {
  return (
    name
      .normalize('NFKC')
      .toLowerCase()
      // Punctuation can distinguish sequels (e.g. K-On! and K-On!!).
      .replace(/\s/gu, '')
  )
}
function format(value: string) {
  return value
    .trim()
    .toUpperCase()
    .replace(/^ONA$/, 'WEB')
    .replace(/^OAD$/, 'OVA')
    .replace(/^剧场版$/, 'MOVIE')
    .replace(/^(TV SPECIAL|SP)$/, 'SPECIAL')
}
function differentWork(a: Anime, s: Subject, year?: number) {
  return !!(
    (year && s.date && Number(s.date.slice(0, 4)) !== year) ||
    (a.format && s.platform && format(a.format) !== format(s.platform))
  )
}
// eps is the work's declared count. total_episodes counts database chapters, including extras.
function inconsistent(a: Anime, s: Subject, year?: number) {
  const count = s.eps || s.total_episodes
  return differentWork(a, s, year) || !!(a.total && count && a.total !== count)
}

// Subject identity is still useful when only the episode service is unavailable.
async function withEpisodes(api: Service, match: Match, signal: AbortSignal): Promise<Match> {
  if (!match.subject || !match.anime.watched) return match
  try {
    const episodes = await api.episodes(match.subject.id, signal)
    return { ...match, episodes }
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof ApiError && [401, 429].includes(error.status)) throw error
    return { ...match, episodeError: message(error) }
  }
}

export async function manual(
  api: Service,
  anime: Anime,
  subject: Subject,
  signal: AbortSignal,
): Promise<Match> {
  return withEpisodes(
    api,
    {
      anime,
      subject,
      candidates: [subject],
      kind: 'Manual',
      inconsistent: inconsistent(anime, subject),
    },
    signal,
  )
}

export async function matchOne(
  api: Service,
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
    let year = pairs[0]?.[3]
    if (candidates.length) {
      if (pairs.length === 1 && index.owners.get(candidates[0].id)?.size === 1) {
        subject = candidates[0]
        // A count mismatch alone concerns progress, not the identity of a unique public ID pair.
        kind = differentWork(anime, subject, year) ? 'Probable' : 'Exact'
      }
    } else {
      const hint = await index.lookup(anime.id, signal)
      year ||= hint?.[2]
      const titles = [...pairs.map((p) => p[2]), anime.title, hint?.[1]]
      const queried = new Set<string>()
      const names = new Set(
        titles
          .filter((t): t is string => !!t)
          .map(normalize)
          .filter(Boolean),
      )
      for (const title of titles) {
        if (!title || queried.has(normalize(title))) continue
        queried.add(normalize(title))
        for (const s of await api.search(title, signal))
          if (!candidates.some((c) => c.id === s.id)) candidates.push(s)
        const plausible = candidates.filter(
          (s) =>
            [s.name, s.name_cn].some((n) => n && names.has(normalize(n))) &&
            !inconsistent(anime, s, year),
        )
        // Never use a title to bypass a split or another MAL ID's mapping.
        if (pairs.length > 1 || plausible.length !== 1 || index.owners.has(plausible[0].id)) {
          kind = 'Ambiguous'
          subject = undefined
          continue
        }
        subject = plausible[0]
        const count = subject.eps || subject.total_episodes
        const corroborated =
          anime.format &&
          subject.platform &&
          ((anime.total && anime.total === count) || (year && subject.date))
        kind = corroborated ? 'Exact' : 'Probable'
        if (kind === 'Exact') break
      }
      if (!candidates.length) return { ...base, kind: 'Unmatched' }
    }
    return await withEpisodes(
      api,
      {
        ...base,
        kind,
        subject,
        year,
        paired: pairs.map((p) => p[1]),
        inconsistent: !!subject && inconsistent(anime, subject, year),
      },
      signal,
    )
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof ApiError && [401, 429].includes(error.status)) throw error
    return { ...base, kind: 'Unmatched', error: message(error) }
  }
}
