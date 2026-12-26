import { ApiError, message, type Service } from '../api/bangumi'
import type { Collection, Patch, Plan } from '../types'
import { sameTags } from './diff'

export interface Result {
  malId: number
  subjectId?: number
  title: string
  category: Plan['category']
  match: Plan['match']['kind']
  status: 'success' | 'partial' | 'failed' | 'pending' | 'skipped'
  fields: string[]
  episodes: number[]
  error?: string
  issues: string[]
}
export function skipped(plan: Plan): Result {
  return {
    malId: plan.match.anime.id,
    title: plan.match.anime.title,
    subjectId: plan.match.subject?.id,
    match: plan.match.kind,
    category: plan.category,
    status: 'skipped',
    error: plan.match.error,
    fields: [],
    episodes: [],
    issues: [...plan.issues, ...plan.conflicts],
  }
}

// Only replay the approved delta. A concurrent edit must be reviewed again.
function remaining(patch: Patch, old: Collection | undefined, now: Collection | undefined): Patch {
  if (!now) {
    if (old) throw Error('stale')
    return patch
  }
  const pending = { ...patch }
  for (const key of Object.keys(patch) as (keyof Patch)[]) {
    const equal = (other: Patch | undefined) =>
      key === 'tags' ? sameTags(now.tags, other?.tags ?? []) : (now[key] ?? '') === (other?.[key] ?? '')
    if (equal(patch)) delete pending[key]
    else if (!old || !equal(old)) throw Error('stale')
  }
  return pending
}

// Also used before confirming retries so their preview only counts missing changes.
export async function reconcile(
  api: Service,
  user: string,
  plan: Plan,
  signal: AbortSignal,
): Promise<Plan> {
  const subject = plan.match.subject!.id
  const now = await api.collection(user, subject, signal)
  const patch = remaining(plan.patch, plan.before, now)
  let ids = plan.episodeIds
  if (ids.length) {
    const current = await api.episodes(subject, signal)
    const lookup = new Map(current.map((e) => [e.episode.id, e]))
    const old = new Map(plan.match.episodes?.map((e) => [e.episode.id, e]))
    if ((now?.ep_status ?? 0) > current.filter((e) => e.type !== 0).length) throw Error('stale')
    ids = ids.filter((id) => {
      const e = lookup.get(id)
      if (!e || e.episode.type !== 0 || e.episode.sort !== old.get(id)?.episode.sort)
        throw Error('stale')
      if (e.type === 2) return false
      if (e.type !== old.get(id)?.type) throw Error('stale')
      return true
    })
  }

  return { ...plan, before: now, category: now ? 'Update' : 'New', patch, episodeIds: ids }
}

async function execute(api: Service, user: string, plan: Plan, signal: AbortSignal, previous?: Result) {
  const result = skipped(plan)
  const subject = plan.match.subject?.id
  if (!plan.ready || !subject) return result
  if (previous?.status === 'partial') {
    result.fields = [...previous.fields]
    result.episodes = [...previous.episodes]
  }
  try {
    const { before: now, patch, episodeIds: ids } = await reconcile(api, user, plan, signal)
    if (Object.keys(patch).length) {
      signal.throwIfAborted()
      await api.save(subject, patch, !now, signal)
      result.fields = [...new Set([...result.fields, ...Object.keys(patch)])]
    }
    for (let i = 0; i < ids.length; i += 100) {
      signal.throwIfAborted()
      const batch = ids.slice(i, i + 100)
      await api.watch(subject, batch, signal)
      result.episodes.push(...batch)
    }
    if (result.fields.length || result.episodes.length || previous) result.status = 'success'
  } catch (error) {
    result.error = signal.aborted ? 'interrupted' : message(error)
    result.status = result.fields.length || result.episodes.length ? 'partial' : 'failed'
  }
  return result
}
export function retryable(result: Result) {
  return result.status === 'failed' || result.status === 'partial' || result.status === 'pending'
}

export async function batch<T, R>(
  items: T[],
  concurrency: number,
  signal: AbortSignal,
  work: (item: T) => Promise<R>,
  onProgress: (done: number, item: T) => void,
) {
  let next = 0,
    done = 0,
    stop = false
  const output: R[] = []
  async function run() {
    while (!signal.aborted && !stop && next < items.length) {
      const i = next++
      onProgress(done, items[i])
      try {
        output[i] = await work(items[i])
      } catch (error) {
        stop = true
        throw error
      }
      onProgress(++done, items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(items.length, concurrency) }, run))
  return output
}

export async function sync(
  api: Service,
  user: string,
  plans: Plan[],
  selected: Set<number>,
  concurrency: number,
  signal: AbortSignal,
  onProgress: (n: number, title: string) => void,
  previous?: Result[],
  onResult?: (r: Result) => void,
) {
  const old = new Map(previous?.map((r) => [r.malId, r]))
  const results = plans.map((p) => old.get(p.match.anime.id) ?? skipped(p))
  const queue = plans
    .map((p, i) => ({ p, i }))
    .filter(
      ({ p, i }) => p.ready && selected.has(p.match.anime.id) && (!previous || retryable(results[i])),
    )
  const seen = new Set<number>()
  for (const { p, i } of queue) {
    const id = p.match.subject!.id
    if (seen.has(id)) throw Error('collision')
    seen.add(id)
    // Cancellation leaves queued work resumable. Preserve earlier failures and partial receipts.
    if (!previous) results[i].status = 'pending'
  }
  let halt: number | undefined
  await batch(
    queue,
    concurrency,
    signal,
    async ({ p, i }) => {
      if (halt) {
        results[i] = {
          ...results[i],
          status: results[i].status === 'partial' ? 'partial' : 'failed',
          error: new ApiError(halt).message,
        }
        onResult?.(results[i])
        return
      }
      results[i] = await execute(api, user, p, signal, old.get(p.match.anime.id))
      onResult?.(results[i])
      if (['401', '429'].includes(results[i].error ?? '')) halt = Number(results[i].error)
    },
    (n, { p }) => onProgress(n, p.match.anime.title),
  )
  return results
}
