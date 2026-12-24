import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, RefreshCw } from 'lucide-react'
import { message, type Bangumi } from '../api/bangumi'
import { regularEpisodes } from '../core/diff'
import { useText } from '../locales'
import type { EpisodeState, Match, Plan } from '../types'
import { Button } from './ui/button'
import { Dialog } from './ui/dialog'

interface Props {
  plan: Plan
  api: Bangumi
  refresh: (match: Match, episodes: EpisodeState[]) => void
  close: () => void
  save: (ids: number[], advance: boolean) => void
  hasNext: boolean
}

export function EpisodeDialog({ plan, api, refresh, close, save, hasNext }: Props) {
  const { t, label } = useText()
  const { match, issues } = plan
  const { anime, subject, episodeError } = match
  const normal = useMemo(() => regularEpisodes(match), [match])
  const [draft, setDraft] = useState<number[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showNames, setShowNames] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  if (!subject) return null
  const selected = draft ?? plan.episodeIds
  const chosen = new Set(selected)
  const canPick = normal.length > 0 && !issues.includes('progressMismatch')
  const watched = normal.filter((e) => e.type === 2).length
  const subjectId = subject.id

  async function retry() {
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const episodes = await api.episodes(subjectId, controller.signal)
      controller.signal.throwIfAborted()
      refresh(match, episodes)
    } catch (e) {
      if (!controller.signal.aborted) setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  function selectFirst(count: number) {
    setDraft(
      normal
        .slice(0, count)
        .filter((e) => e.type !== 2 && e.type !== 3)
        .map((e) => e.episode.id),
    )
  }
  return (
    <Dialog title={t('选择正片章节', 'Choose episodes')} close={close}>
      <h3>{subject.name_cn || subject.name}</h3>
      <p className="muted text-[13px]">
        MAL · {anime.title} · {anime.watched}/{anime.total || '?'} {t('集', 'eps')}
      </p>
      {issues
        .filter((i) =>
          ['sizeMismatch', 'numbering', 'droppedEpisode', 'noEpisodes', 'progressMismatch'].includes(i),
        )
        .map((i) => (
          <p className="warning" key={i}>
            {label(i)}
          </p>
        ))}
      {episodeError && (
        <div className="episode-error">
          <p role="alert">
            {label('episodeLoad')} · {label(error || episodeError)}
          </p>
          <Button variant="outline" disabled={busy} onClick={retry}>
            <RefreshCw />
            {busy ? t('正在读取…', 'Loading…') : t('重试读取章节', 'Retry episodes')}
          </Button>
        </div>
      )}
      {canPick && (
        <>
          <div className="row flex-wrap mt-4">
            {anime.watched < normal.length && (
              <Button size="sm" variant="outline" onClick={() => selectFirst(anime.watched)}>
                {t(`前 ${anime.watched} 集`, `First ${anime.watched}`)}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => selectFirst(normal.length)}>
              {t('全选未看', 'All unwatched')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft([])}>
              {t('清空', 'Clear')}
            </Button>
            <label className="ml-auto text-[13px]">
              <input
                type="checkbox"
                checked={showNames}
                onChange={(e) => setShowNames(e.target.checked)}
              />
              {t('显示集名', 'Titles')}
            </label>
          </div>
          <p className="muted mt-2 text-xs">
            {t('快捷选择会略过已看和已抛弃的章节。', 'Shortcuts skip watched and dropped episodes.')}
          </p>
          <div className={'episode-grid' + (showNames ? ' with-names' : '')}>
            {normal.map(({ episode: e, type }) => {
              const checked = type === 2 || chosen.has(e.id)
              const state = type === 2 ? t('已看', 'Watched') : type === 3 ? t('已抛弃', 'Dropped') : ''
              const name = e.name_cn || e.name
              const description = [`#${e.sort}`, name, state, `ID ${e.id}`].filter(Boolean).join(' · ')
              return (
                <button
                  key={e.id}
                  disabled={type === 2}
                  aria-pressed={checked}
                  aria-label={description}
                  title={description}
                  onClick={() =>
                    setDraft(checked ? selected.filter((id) => id !== e.id) : [...selected, e.id])
                  }
                >
                  {showNames ? (
                    description
                  ) : (
                    <>
                      {e.sort}
                      {type === 2 && ' ✓'}
                      {type === 3 && <small>{state}</small>}
                    </>
                  )}
                </button>
              )
            })}
          </div>
          <p role="status" className="text-[13px]">
            {t(`已看 ${watched} / ${normal.length}`, `Watched ${watched} / ${normal.length}`)}
            <strong className="blue ml-3">
              {t(`本次新增 ${selected.length} 集`, `${selected.length} to add`)}
            </strong>
          </p>
        </>
      )}
      <div className="actions">
        <Button disabled={busy} variant="ghost" onClick={() => save([], false)}>
          {t('跳过进度', 'Omit progress')}
        </Button>
        {canPick && (
          <Button
            disabled={!selected.length}
            variant={hasNext ? 'outline' : 'default'}
            onClick={() => save(selected, false)}
          >
            {t('应用选集', 'Apply')}
          </Button>
        )}
        {hasNext && (
          <Button disabled={busy} onClick={() => save(selected, true)}>
            {selected.length ? t('应用并下一条', 'Apply & next') : t('跳过进度并下一条', 'Omit & next')}
            <ArrowRight />
          </Button>
        )}
      </div>
    </Dialog>
  )
}
