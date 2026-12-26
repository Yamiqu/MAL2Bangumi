import type { Collection, Decision, Issue, Match, Options, Patch, Plan, Choices, Field } from '../types'

export const defaults: Options = {
  strategy: 'merge',
  status: true,
  rating: true,
  progress: true,
  tags: false,
  comments: false,
}
export function sameTags(a: string[], b: string[]) {
  return a.length === b.length && a.every((t) => b.includes(t))
}

export function needsEpisodes(issues: Issue[]) {
  return issues.some(
    (i) => i === 'sizeMismatch' || i === 'numbering' || i === 'droppedEpisode' || i === 'episodeLoad',
  )
}

export function regularEpisodes(match: Match) {
  return (match.episodes ?? [])
    .filter((e) => e.episode.type === 0)
    .sort((a, b) => a.episode.sort - b.episode.sort)
}

function progress(
  match: Match,
  before: Collection | undefined,
  choice: number[] | undefined,
  issues: Issue[],
) {
  const { episodes = [], anime } = match
  if (match.episodeError) {
    issues.push(choice?.length === 0 ? 'omittedProgress' : 'episodeLoad')
    return []
  }
  const normal = regularEpisodes(match)
  const marked = episodes.filter((e) => e.type !== 0).length
  // A batch causes Bangumi to recalculate the counter, including non-normal episodes.
  if ((before?.ep_status ?? 0) > marked) {
    issues.push('progressMismatch')
    return []
  }
  if (choice !== undefined) {
    if (!choice.length) issues.push('omittedProgress')
    const selected = new Set(choice)
    return normal.filter((e) => selected.has(e.episode.id) && e.type !== 2).map((e) => e.episode.id)
  }
  if (!normal.length) {
    issues.push('noEpisodes')
    return []
  }
  if (normal.slice(anime.watched).some((e) => e.type === 2)) issues.push('protectedProgress')
  if (normal.every((e) => e.type === 2)) return []
  if (anime.total && normal.length !== anime.total) issues.push('sizeMismatch')
  const first = normal.slice(0, anime.watched)
  // A complete season can continue the previous season's numbering, e.g. 13–24.
  const start = normal[0].episode.sort
  if (
    first.length < anime.watched ||
    !Number.isInteger(start) ||
    start < 1 ||
    (start !== 1 && anime.total !== normal.length) ||
    normal.some(({ episode }, i) => episode.sort !== start + i)
  )
    issues.push('numbering')
  if (first.some((e) => e.type === 3)) issues.push('droppedEpisode')
  if (needsEpisodes(issues)) return []
  return first.filter((e) => e.type !== 2).map((e) => e.episode.id)
}

export function diff(
  match: Match,
  before: Collection | undefined,
  opts: Options,
  decision: Decision = {},
  collision = false,
): Plan {
  const { anime: a, subject } = match
  const issues = [...a.issues]
  const patch: Patch = {}
  const conflicts: string[] = []
  const plan: Plan = {
    match,
    before,
    category: 'Skipped',
    patch,
    proposed: {},
    episodeIds: [],
    issues,
    conflicts,
    ready: false,
  }
  if (decision.skip) return { ...plan, reason: 'excluded' }
  if (!subject || match.kind === 'Unmatched' || match.kind === 'Ambiguous') {
    plan.category = match.kind === 'Ambiguous' ? 'Conflict' : 'Unmatched'
    return plan
  }
  if (before && opts.strategy === 'skip') return { ...plan, reason: 'skip' }
  if (collision) {
    issues.push('collision')
    plan.category = 'Conflict'
    return plan
  }
  if (match.inconsistent) issues.push('metadata')
  if (decision.stale) conflicts.push('stale')
  if (match.kind === 'Probable' && !decision.verified) conflicts.push('verifyMatch')
  const overwrite = opts.strategy === 'overwrite'
  if (!before) {
    if (!opts.status) return { ...plan, reason: 'noStatus' }
    patch.type = a.type
  } else if (opts.status && before.type !== a.type) {
    if (!overwrite && (before.type === 2 || a.type === 1)) issues.push('protectedStatus')
    else {
      patch.type = a.type
      if (before.type !== 1 && a.type !== 2 && before.type !== 2 && a.type !== 1)
        conflicts.push('status')
      if (overwrite && (before.type === 2 || a.type === 1)) conflicts.push('regression')
    }
  }
  if (opts.rating && a.rate && a.rate !== before?.rate) {
    patch.rate = a.rate
    if (before?.rate) conflicts.push('rating')
  }
  if (opts.tags && a.tags.length) {
    const old = before?.tags ?? []
    const next = overwrite ? a.tags : [...new Set([...old, ...a.tags])]
    if (next.length > 10 || next.some((t) => [...t].length < 2 || /[\s\p{C}<>"'\\]/u.test(t)))
      issues.push('invalidTags')
    else if (!sameTags(next, old)) {
      patch.tags = next
      if (old.some((t) => !next.includes(t))) conflicts.push('tags')
    }
  }
  if (opts.comments && a.comment && a.comment !== before?.comment) {
    if ([...a.comment].length > 380 || /[^\t\n\r\p{L}\p{M}\p{N}\p{P}\p{S} ]/u.test(a.comment))
      issues.push('invalidComment')
    else if (before?.comment && !overwrite) issues.push('protectedComment')
    else {
      patch.comment = a.comment
      if (before?.comment) conflicts.push('comments')
    }
  }
  plan.proposed = { ...patch }
  for (const key of Object.keys(patch) as Field[]) {
    const choice = decision.fields?.[key]
    if (!choice || (!before && key === 'type')) continue
    if (choice === 'bgm') delete patch[key]
    for (const name of [fieldNames[key], ...(key === 'type' ? ['regression'] : [])]) {
      const i = conflicts.indexOf(name)
      if (i >= 0) conflicts.splice(i, 1)
    }
  }
  if (opts.progress && a.watched) plan.episodeIds = progress(match, before, decision.episodes, issues)
  const reviewProgress = needsEpisodes(issues)
  if (!reviewProgress && !Object.keys(patch).length && !plan.episodeIds.length) {
    plan.category = issues.length ? 'Skipped' : 'Unchanged'
    plan.reason = Object.keys(plan.proposed).length ? 'kept' : (issues[0] ?? 'Unchanged')
    return plan
  }
  if (reviewProgress || conflicts.length) {
    plan.category = 'Conflict'
    return plan
  }
  plan.category = before ? 'Update' : 'New'
  plan.ready = true
  return plan
}
export const fieldNames = { type: 'status', rate: 'rating', tags: 'tags', comment: 'comments' } as const
export const fields = Object.keys(fieldNames) as Field[]
export const pending = (p: Plan) => p.category === 'Conflict' || p.category === 'Unmatched'
export const malId = (p: Plan) => p.match.anime.id
export function revise(choices: Choices, old: Options, next: Options) {
  const revised: Choices = {}
  for (const [id, d] of Object.entries(choices)) {
    const values = { ...d.fields }
    for (const key of fields) {
      const name = fieldNames[key]
      if (
        old[name] !== next[name] ||
        ((key === 'tags' || key === 'comment') &&
          (old.strategy === 'overwrite') !== (next.strategy === 'overwrite'))
      )
        delete values[key]
    }
    revised[Number(id)] = {
      ...d,
      fields: values,
      episodes: old.progress === next.progress ? d.episodes : undefined,
    }
  }
  return revised
}
export function plans(
  matches: Match[],
  existing: Map<number, Collection>,
  options: Options,
  choices: Choices,
  completed: ReadonlySet<number> = new Set(),
) {
  const counts = new Map<number, number>()
  for (const m of matches)
    if (m.subject && !choices[m.anime.id]?.skip)
      counts.set(m.subject.id, (counts.get(m.subject.id) ?? 0) + 1)
  return matches.map((m) => {
    const id = m.subject?.id ?? 0
    if (completed.has(m.anime.id))
      return { ...diff(m, existing.get(id), options, { skip: true }), reason: 'done' }
    return diff(m, existing.get(id), options, choices[m.anime.id], (counts.get(id) ?? 0) > 1)
  })
}

// Only resolve single-target plans. Regressions and destructive replacements stay per-row.
export function bulkCandidates(rows: Plan[]) {
  return rows.filter(
    (p) =>
      p.category === 'Conflict' &&
      p.match.subject &&
      p.match.candidates.length <= 1 &&
      !p.issues.includes('collision') &&
      p.conflicts.every((c) => c === 'verifyMatch' || c === 'rating' || c === 'status'),
  )
}

export interface Bulk {
  keep: boolean
  progress: boolean
  verify: boolean
}
export function approveBatch(candidates: Plan[], choices: Choices, actions: Bulk) {
  const next = { ...choices }
  for (const p of bulkCandidates(candidates)) {
    const id = malId(p)
    const d = { ...choices[id] }
    if (actions.verify && p.conflicts.includes('verifyMatch')) d.verified = true
    if (actions.keep) {
      for (const key of ['type', 'rate'] as const)
        if (p.conflicts.includes(fieldNames[key])) d.fields = { ...d.fields, [key]: 'bgm' }
    }
    if (actions.progress && needsEpisodes(p.issues)) d.episodes = []
    if (
      d.verified !== choices[id]?.verified ||
      d.fields !== choices[id]?.fields ||
      d.episodes !== choices[id]?.episodes
    )
      next[id] = d
  }
  return next
}
