import pLimit from 'p-limit'
import type { Collection, EpisodeState, Patch, Profile, Subject } from '../types'

const base = 'https://api.bgm.tv/v0'
export class ApiError extends Error {
  constructor(readonly status: number) {
    super(
      status >= 500 ? 'server' : [400, 401, 403, 404, 429].includes(status) ? String(status) : 'network',
    )
  }
}
export function message(error: unknown) {
  return error instanceof Error ? error.message : 'network'
}

function wait(ms: number, signal: AbortSignal) {
  signal.throwIfAborted()
  if (ms <= 0) return
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, ms)
    function cancel() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}
function check(value: unknown): asserts value {
  if (!value) throw Error('schema')
}
function id(value: number) {
  check(Number.isSafeInteger(value) && value > 0)
  return value
}
// Drop summaries, art and infoboxes before retaining thousands of lookup results.
function compact({ id, type, name, name_cn, date, platform, eps, total_episodes }: Subject): Subject {
  return { id, type, name, name_cn, date, platform, eps, total_episodes }
}
function validate(item: Collection) {
  id(item.subject_id)
  check(
    [1, 2, 3, 4, 5].includes(item.type) &&
      Number.isInteger(item.rate) &&
      item.rate >= 0 &&
      item.rate <= 10 &&
      Number.isInteger(item.ep_status) &&
      item.ep_status >= 0 &&
      Array.isArray(item.tags) &&
      item.tags.every((t) => typeof t === 'string') &&
      (item.comment == null || typeof item.comment === 'string') &&
      typeof item.private === 'boolean',
  )
  return item
}
interface Page<T> {
  data: T[] | null
  total: number
  offset: number
  limit: number
}

export type Service = Pick<
  Bangumi,
  'me' | 'collection' | 'collections' | 'subject' | 'search' | 'episodes' | 'save' | 'watch'
>

export class Bangumi {
  get limitedUntil() {
    return this.#backoff
  }
  #token: string
  #limit
  #next = 0
  #backoff = 0
  constructor(
    token: string,
    concurrency = 2,
    private readonly spacing = 270,
  ) {
    this.#token = token.trim()
    this.#limit = pLimit(Math.min(4, Math.max(1, concurrency)))
  }
  set concurrency(value: number) {
    this.#limit.concurrency = Math.min(4, Math.max(1, value))
  }

  async #request<T>(path: string, signal: AbortSignal, method = 'GET', body?: unknown): Promise<T> {
    const read = method === 'GET' || path.startsWith('/search/')
    return this.#limit(async () => {
      for (let attempt = 0; ; attempt++) {
        signal.throwIfAborted()
        if (this.#backoff - Date.now() > 60_000) throw new ApiError(429)
        const slot = Math.max(Date.now(), this.#next, this.#backoff)
        this.#next = slot + this.spacing
        await wait(slot - Date.now(), signal)
        while (this.#backoff > Date.now()) await wait(this.#backoff - Date.now(), signal)
        signal.throwIfAborted()
        const timeout = AbortSignal.timeout(18000)
        let delay = 750 * 2 ** attempt
        try {
          const response = await fetch(base + path, {
            method,
            mode: 'cors',
            credentials: 'omit',
            cache: 'no-store',
            redirect: 'error',
            referrerPolicy: 'no-referrer',
            headers: {
              Authorization: 'Bearer ' + this.#token,
              ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
            body: body ? JSON.stringify(body) : undefined,
            signal: AbortSignal.any([signal, timeout]),
          })
          if (response.status === 429) {
            const retry = response.headers.get('Retry-After')
            const ms = retry ? Number(retry) * 1000 || Date.parse(retry) - Date.now() : 0
            delay = Math.max(3000 * 2 ** attempt, ms || 0)
            this.#backoff = Date.now() + delay
          }
          if (!response.ok) throw new ApiError(response.status)
          if (!read) {
            check(response.status === 204 || (method === 'POST' && response.status === 202))
            return undefined as T
          }
          return (await response.json()) as T
        } catch (error) {
          signal.throwIfAborted()
          const failure =
            error instanceof ApiError
              ? error
              : timeout.aborted
                ? Error('timeout')
                : error instanceof TypeError
                  ? Error('network')
                  : Error('schema')
          // A lost write response may represent a committed transaction. Reconcile before replay.
          const limited = failure instanceof ApiError && failure.status === 429
          if (
            attempt >= 2 ||
            delay > 60_000 ||
            (!limited && (!read || !['server', 'network', 'timeout'].includes(failure.message)))
          )
            throw failure
          await wait(delay, signal)
        }
      }
    })
  }

  async #pages<T>(
    path: string,
    limit: number,
    signal: AbortSignal,
    progress?: (done: number, total: number) => void,
  ) {
    const all: T[] = []
    let total: number | undefined
    for (let offset = 0; ;) {
      const page: Page<T> = await this.#request(
        path + (path.includes('?') ? '&' : '?') + 'limit=' + limit + '&offset=' + offset,
        signal,
      )
      check(
        Number.isSafeInteger(page.total) &&
          page.total >= 0 &&
          page.offset === offset &&
          Number.isInteger(page.limit) &&
          page.limit > 0,
      )
      if (total !== undefined && page.total !== total) throw Error('stale')
      total = page.total
      if (page.data === null && total === 0) return all
      check(Array.isArray(page.data) && page.data.length <= page.limit)
      all.push(...page.data)
      offset += page.limit
      progress?.(Math.min(offset, total), total)
      if (offset >= total) {
        check(all.length === total)
        return all
      }
      check(page.data.length === page.limit)
    }
  }
  async me(signal: AbortSignal) {
    const me = await this.#request<Profile>('/me', signal)
    check(id(me.id) && typeof me.username === 'string' && me.username)
    return me
  }
  async collections(user: string, signal: AbortSignal, progress?: (n: number, total: number) => void) {
    const list = await this.#pages<Collection>(
      '/users/' + encodeURIComponent(user) + '/collections?subject_type=2',
      100,
      signal,
      progress,
    )
    check(new Set(list.map((i) => i.subject_id)).size === list.length)
    return list.map(validate)
  }
  async collection(user: string, subject: number, signal: AbortSignal) {
    try {
      const row = await this.#request<Collection>(
        '/users/' + encodeURIComponent(user) + '/collections/' + id(subject),
        signal,
      )
      check(row.subject_id === subject)
      return validate(row)
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return undefined
      throw error
    }
  }
  async subject(subject: number, signal: AbortSignal) {
    const result = await this.#request<Subject>('/subjects/' + id(subject), signal)
    check(result.id === subject && result.type === 2 && typeof result.name === 'string')
    return compact(result)
  }
  async search(keyword: string, signal: AbortSignal) {
    const page = await this.#request<Page<Subject>>('/search/subjects?limit=10', signal, 'POST', {
      keyword,
      filter: { type: [2] },
    })
    if (page.data === null && !page.total) return []
    check(Array.isArray(page.data))
    return page.data.filter((s) => s.type === 2 && id(s.id) && typeof s.name === 'string').map(compact)
  }
  async episodes(subject: number, signal: AbortSignal) {
    const list = await this.#pages<EpisodeState>(
      '/users/-/collections/' + id(subject) + '/episodes',
      1000,
      signal,
    )
    check(
      new Set(list.map((e) => id(e.episode.id))).size === list.length &&
        list.every(
          (e) =>
            [0, 1, 2, 3].includes(e.type) &&
            Number.isFinite(e.episode.sort) &&
            Number.isInteger(e.episode.type),
        ),
    )
    return list.map(({ episode: { id, type, sort, name, name_cn }, type: state }) => ({
      episode: { id, type, sort, name, name_cn },
      type: state,
    }))
  }
  save(subject: number, patch: Patch, create: boolean, signal: AbortSignal) {
    return this.#request<void>(
      '/users/-/collections/' + id(subject),
      signal,
      create ? 'POST' : 'PATCH',
      patch,
    )
  }
  watch(subject: number, episodes: number[], signal: AbortSignal) {
    return this.#request<void>('/users/-/collections/' + id(subject) + '/episodes', signal, 'PATCH', {
      episode_id: episodes.map(id),
      type: 2,
    })
  }
}
