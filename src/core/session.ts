import type { Session } from '../api/source'
import type { List } from '../components/Import'
import type { Choices, Collection, Options, Plan, Match } from '../types'
import { defaults, malId } from './diff'
import { retryable, skipped, type Result } from './sync'

export interface Edits {
  choices: Choices
  exclude: Set<number>
}
export type Phase = 'prepare' | 'matching' | 'review' | 'preview' | 'writing' | 'result'
interface State extends Edits {
  phase: Phase
  list?: List
  session?: Session
  existing: Map<number, Collection>
  options: Options
  completed: Set<number>
  results: Map<number, Result>
  queue: Plan[]
  retry: boolean
  revoke?: boolean
}
export const initial: State = {
  phase: 'prepare',
  existing: new Map(),
  options: defaults,
  choices: {},
  exclude: new Set(),
  completed: new Set(),
  results: new Map(),
  queue: [],
  retry: false,
}
type Action =
  | { type: 'reset'; list?: List; revoke?: boolean }
  | { type: 'matching'; list: List }
  | { type: 'matched'; session: Session }
  | { type: 'review' }
  | { type: 'edit'; edits: Partial<Edits>; options?: Options; match?: Match }
  | { type: 'preview'; queue: Plan[]; retry?: boolean }
  | { type: 'write' }
  | { type: 'finish'; batch: Result[] }
  | { type: 'refresh'; matches: Match[]; existing: Map<number, Collection> }
export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'reset':
      return { ...initial, list: action.list, revoke: action.revoke }
    case 'matching':
      return { ...initial, list: action.list, phase: 'matching' }
    case 'matched':
      return {
        ...state,
        phase: 'review',
        session: action.session,
        existing: new Map(action.session.original.map((c) => [c.subject_id, c])),
      }
    case 'edit': {
      if (state.phase !== 'review') return state
      const { session } = state
      const match = action.match
      return {
        ...state,
        ...action.edits,
        options: action.options ?? state.options,
        session:
          match && session
            ? {
                ...session,
                matches: session.matches.map((m) => (m.anime.id === match.anime.id ? match : m)),
              }
            : session,
      }
    }
    case 'review':
      return { ...state, phase: 'review', retry: false, queue: [] }
    case 'preview':
      return action.queue.length
        ? { ...state, phase: 'preview', queue: action.queue, retry: !!action.retry }
        : state
    case 'write':
      return state.phase === 'preview' ? { ...state, phase: 'writing' } : state
    case 'finish': {
      const results = new Map(state.results),
        completed = new Set(state.completed)
      for (const r of action.batch) {
        const previous = results.get(r.malId)
        if (previous?.status === 'partial' && previous.subjectId === r.subjectId) {
          results.set(r.malId, {
            ...r,
            fields: [...new Set([...previous.fields, ...r.fields])],
            episodes: [...new Set([...previous.episodes, ...r.episodes])],
            status: retryable(r) ? 'partial' : 'success',
          })
        } else results.set(r.malId, r)
        if (!retryable(r)) completed.add(r.malId)
      }
      return {
        ...state,
        phase: 'result',
        results,
        completed,
        queue: state.queue.filter((p) => !completed.has(malId(p))),
      }
    }
    case 'refresh': {
      const changed = new Map(action.matches.map((m) => [m.anime.id, m]))
      const choices = { ...state.choices },
        results = new Map(state.results)
      for (const id of changed.keys()) {
        choices[id] = { stale: true }
        const r = results.get(id)
        if (r && !r.fields.length && !r.episodes.length) results.delete(id)
      }
      const session = state.session!
      return {
        ...state,
        phase: 'review',
        queue: [],
        retry: false,
        existing: action.existing,
        choices,
        results,
        session: { ...session, matches: session.matches.map((m) => changed.get(m.anime.id) ?? m) },
      }
    }
  }
}
export function report(rows: Plan[], results: Map<number, Result>) {
  return rows.map((p) => results.get(malId(p)) ?? skipped(p))
}
