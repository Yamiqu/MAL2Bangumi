export type Status = 1 | 2 | 3 | 4 | 5
export interface Anime {
  id: number
  title: string
  format: string
  total: number
  watched: number
  type: Status
  rate: number
  tags: string[]
  comment: string
  issues: Issue[]
}
export type Issue =
  | 'invalidRate'
  | 'invalidProgress'
  | 'rewatch'
  | 'invalidTags'
  | 'invalidComment'
  | 'protectedComment'
  | 'protectedStatus'
  | 'protectedProgress'
  | 'progressMismatch'
  | 'noEpisodes'
  | 'episodeLoad'
  | 'omittedProgress'
  | 'numbering'
  | 'sizeMismatch'
  | 'droppedEpisode'
  | 'collision'
  | 'metadata'
  | 'duplicate'
  | 'invalidRow'
  | 'invalidTotal'
export interface Subject {
  id: number
  type: number
  name: string
  name_cn: string
  date?: string
  platform?: string
  eps: number
  total_episodes?: number
}
export interface Profile {
  id: number
  username: string
  nickname: string
}
export interface Collection {
  subject_id: number
  type: Status
  rate: number
  comment?: string | null
  tags: string[]
  ep_status: number
  private: boolean
  subject?: Subject
}
export interface EpisodeState {
  episode: { id: number; type: number; sort: number; name: string; name_cn: string }
  type: 0 | 1 | 2 | 3
}
export type Patch = Partial<Pick<Collection, 'type' | 'rate' | 'tags' | 'comment'>>
export type MatchKind = 'Exact' | 'Probable' | 'Ambiguous' | 'Unmatched' | 'Manual'
export interface Match {
  anime: Anime
  kind: MatchKind
  subject?: Subject
  candidates: Subject[]
  episodes?: EpisodeState[]
  episodeError?: string
  error?: string
  inconsistent?: boolean
  year?: number
  paired?: number[]
}
export interface Options {
  strategy: 'skip' | 'merge' | 'overwrite'
  status: boolean
  rating: boolean
  progress: boolean
  tags: boolean
  comments: boolean
}
export type Category = 'New' | 'Update' | 'Unchanged' | 'Conflict' | 'Unmatched' | 'Skipped'
export type Field = keyof Patch
export type Choices = Record<number, Decision>
export interface Decision {
  verified?: boolean
  fields?: Partial<Record<Field, 'mal' | 'bgm'>>
  stale?: boolean
  skip?: boolean
  episodes?: number[]
}
export interface Plan {
  match: Match
  before?: Collection
  category: Category
  patch: Patch
  episodeIds: number[]
  issues: Issue[]
  proposed: Patch
  reason?: string
  conflicts: string[]
  ready: boolean
}
