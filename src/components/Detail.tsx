import { useState, useRef, useEffect } from 'react'
import { ArrowRight, Search } from 'lucide-react'
import { useText } from '../locales'
import type { Session } from '../api/source'
import { message } from '../api/bangumi'
import { manual, matchOne } from '../core/matcher'
import { diff, fields, fieldNames, needsEpisodes } from '../core/diff'
import type { Decision, Match, Subject, Options, Plan, Field } from '../types'
import { Episodes } from './Episodes'
import { Link } from './Shell'
import { Button } from './ui/button'

function Mapping({
  match,
  session,
  replace,
}: {
  match: Match
  session: Session
  replace: (m: Match) => void
}) {
  const { t, label } = useText()
  const { source, index } = session
  const { api } = source
  const { anime } = match
  const [q, query] = useState(anime.title)
  const [items, show] = useState(match.candidates)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [saved, setSaved] = useState(() => source.mapping(anime.id))
  const req = useRef<AbortController | null>(null)
  useEffect(() => () => req.current?.abort(), [])
  async function run(fn: (signal: AbortSignal) => Promise<void>) {
    if (req.current) return
    const controller = new AbortController()
    req.current = controller
    wait(true)
    fail('')
    try {
      await fn(controller.signal)
    } catch (e) {
      if (!controller.signal.aborted) fail(message(e))
    } finally {
      wait(false)
      req.current = null
    }
  }
  function pick(s: Subject, save: boolean) {
    void run(async (signal) => {
      const m = await manual(api, anime, s, signal)
      signal.throwIfAborted()
      if (save) {
        if (!source.store(anime.id, s.id)) {
          fail('storage')
          return
        }
        setSaved(s.id)
      }
      replace({ ...m, candidates: match.candidates, year: match.year, paired: match.paired })
    })
  }
  return (
    <details open={!match.subject}>
      <summary>{t('搜索或更换匹配', 'Search or remap')}</summary>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          void run(async (signal) => {
            const term = q.trim()
            const id = term.match(
              /^(?:https?:\/\/(?:bgm\.tv|bangumi\.tv|chii\.in)\/subject\/)?(\d+)\/?(?:[?#].*)?$/i,
            )?.[1]
            show(id ? [await api.subject(Number(id), signal)] : await api.search(term, signal))
          })
        }}
      >
        <input
          className="grow"
          value={q}
          required
          placeholder={t('标题、ID 或 Bangumi 链接', 'Title, ID or Bangumi URL')}
          onChange={(e) => query(e.target.value)}
          aria-label={t('标题、ID 或 Bangumi 链接', 'Title, ID or Bangumi URL')}
        />
        <Button disabled={busy} variant="outline">
          <Search />
          {t('搜索', 'Search')}
        </Button>
      </form>
      <div className="actions mt-2">
        {saved && (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              if (source.store(anime.id)) setSaved(undefined)
              else fail('storage')
            }}
          >
            {t('删除保存的对应关系', 'Forget saved pair')} #{saved}
          </Button>
        )}
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() =>
            run(async (signal) => {
              const m = await matchOne(api, anime, index, source.mapping(anime.id), signal)
              signal.throwIfAborted()
              replace(m)
              show(m.candidates)
            })
          }
        >
          {t('重试匹配', 'Retry match')}
        </Button>
      </div>
      {busy && <p role="status">{t('读取中…', 'Loading…')}</p>}
      {error && (
        <p role="alert" className="error">
          {label(error)}
        </p>
      )}
      {!busy && !items.length && (
        <p className="muted">
          {t('没有候选，请尝试原名、ID 或 Bangumi 链接。', 'Try another title, ID or Bangumi URL.')}
        </p>
      )}
      {items.map((s) => (
        <div className="tile" key={s.id}>
          <b>{s.name_cn || s.name}</b> {s.name_cn && s.name !== s.name_cn && s.name} ·{' '}
          {source.demo ? '#' + s.id : <Link href={'https://bgm.tv/subject/' + s.id}>#{s.id}</Link>}
          <p>
            {s.date?.slice(0, 4) || '?'} · {s.platform || '?'} · {s.eps || s.total_episodes || '?'}{' '}
            {t('集', 'eps')}
          </p>
          <Evidence match={match} subject={s} />
          <div className="actions">
            <Button variant="outline" disabled={busy} onClick={() => pick(s, false)}>
              {t('仅本次使用', 'Use once')}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => pick(s, true)}>
              {t('记住该对应关系', 'Remember pair')}
            </Button>
          </div>
        </div>
      ))}
    </details>
  )
}
function Evidence({ match, subject: s }: { match: Match; subject: Subject }) {
  const { t } = useText()
  const { anime: a, year, paired } = match
  const eps = s.eps || s.total_episodes
  return (
    <small>
      {[
        paired?.includes(s.id) && t('ID 对应', 'ID pair'),
        [s.name, s.name_cn].includes(a.title)
          ? t('标题吻合', 'Title matches')
          : t('标题不同', 'Different title'),
        year &&
          s.date &&
          (year === Number(s.date.slice(0, 4))
            ? t('年份吻合', 'Year matches')
            : t('年份不同', 'Year differs')),
        a.total &&
          eps &&
          (a.total === eps
            ? t('集数吻合', 'Episode count matches')
            : t('集数不同', 'Episode count differs')),
        a.format &&
          s.platform &&
          (a.format.toUpperCase() === s.platform.toUpperCase()
            ? t('类型吻合', 'Format matches')
            : t('类型不同', 'Format differs')),
      ]
        .filter(Boolean)
        .join(' · ')}
    </small>
  )
}
interface Props {
  count: number
  setDirty: (v: boolean) => void
  plan: Plan
  session: Session
  options: Options
  decision: Decision
  related: Plan[]
  decide: (d: Decision, next?: boolean, match?: Match) => void
  next: () => void
}
export function Detail({
  setDirty,
  count,
  plan,
  session,
  options,
  decision,
  related,
  decide,
  next,
}: Props) {
  const { t, label } = useText()
  const { match, before } = plan
  const { subject, anime } = match
  const [draft, change] = useState<NonNullable<Decision['fields']>>({})
  const [expanded, expand] = useState(false)
  const [verified, verify] = useState(false)
  const [episodeDirty, setEpisodeDirty] = useState(false)
  const dirty = verified || episodeDirty || !!Object.keys(draft).length
  useEffect(() => {
    setDirty(dirty)
    return () => setDirty(false)
  }, [dirty, setDirty])
  const raw = diff(match, before, options, { episodes: decision.episodes })
  const conflicts = raw.conflicts
  const risky = (key: Field) =>
    (key === 'type' && conflicts.includes('regression')) ||
    ((key === 'comment' || key === 'tags') && conflicts.includes(fieldNames[key]))
  const uncertain = (key: Field) => risky(key) || conflicts.includes(fieldNames[key])
  const canEdit =
    !!subject &&
    !decision.skip &&
    !plan.issues.includes('collision') &&
    !(options.strategy === 'skip' && before) &&
    !!(before || options.status)
  function value(key: Field, v: unknown) {
    if (key === 'type' && typeof v === 'number') return label(v)
    return (Array.isArray(v) ? v.join('、') : String(v || '')) || '—'
  }
  const applied = { ...decision.fields, ...draft }
  function save() {
    for (const key of fields) if (uncertain(key) && !applied[key]) applied[key] = 'bgm'
    decide({ ...decision, fields: applied, verified: decision.verified || verified, stale: false }, true)
  }
  function replace(m: Match) {
    const same = subject && m.subject?.id === subject.id
    decide(same ? { ...decision, verified: m.kind === 'Manual' } : { skip: decision.skip }, false, m)
  }
  const check = match.kind === 'Probable' && !decision.verified
  return (
    <>
      {session.source.demo && (
        <small className="mobile warning">
          {t('示例模式', 'Demo mode')} · @{session.me.username}
        </small>
      )}
      <h2>{anime.title}</h2>
      <div className="compare">
        <div>
          <b className="mal">MyAnimeList · #{anime.id}</b>
          <p>{anime.title}</p>
          <small>
            {anime.format} · {anime.total || '?'} {t('集', 'eps')} {match.year}
          </small>
        </div>
        <div>
          <b className="bgm">Bangumi {subject && '· #' + subject.id}</b>
          <p>{subject?.name_cn || subject?.name || label(match.kind)}</p>
          {subject && (
            <small>
              {subject.date?.slice(0, 4)} · {subject.platform} ·{' '}
              {subject.eps || subject.total_episodes || '?'} {t('集', 'eps')}
            </small>
          )}
        </div>
      </div>
      {subject && (
        <p>
          {label(match.kind)} · <Evidence match={match} subject={subject} />
        </p>
      )}
      {match.error && <p className="warning">{label(match.error)}</p>}
      {plan.issues.map((i) => (
        <p key={i} className="warning">
          {label(i)}
        </p>
      ))}
      {plan.reason && <p>{label(plan.reason)}</p>}
      {plan.issues.includes('collision') &&
        related.map((p) => (
          <p key={p.match.anime.id}>
            MAL #{p.match.anime.id} · {p.match.anime.title}
          </p>
        ))}
      {plan.reason !== 'done' && (
        <>
          <Mapping session={session} match={match} replace={replace} />
          {canEdit && (
            <>
              {check && (
                <label className="warning">
                  {label('verifyMatch')}
                  <input type="checkbox" checked={verified} onChange={(e) => verify(e.target.checked)} />
                </label>
              )}
              {decision.stale && <p className="warning">{label('stale')}</p>}
              {fields.map((key) => {
                const name = fieldNames[key],
                  proposed = raw.proposed[key]
                if (proposed === undefined && !expanded) return null
                const selected = applied[key] ?? (uncertain(key) ? 'bgm' : 'mal')
                const merge = key === 'tags' && options.strategy === 'merge'
                return (
                  <div className="tile" key={key}>
                    <b>{label(name)}</b>
                    {uncertain(key) && (
                      <span className="warning">
                        {' '}
                        ·{' '}
                        {risky(key)
                          ? t('将替换或回退现有数据', 'Replaces or rolls back data')
                          : t('值不同', 'Different values')}
                      </span>
                    )}
                    <div className="compare">
                      <p>
                        <small>MAL</small> {value(key, anime[key])}
                      </p>
                      <p>
                        <small>Bangumi</small> {value(key, before?.[key])}
                      </p>
                    </div>
                    {proposed !== undefined ? (
                      <>
                        <div className="actions">
                          {(['mal', 'bgm'] as const).map((v) => (
                            <label key={v}>
                              <input
                                type="radio"
                                name={key}
                                checked={selected === v}
                                disabled={!before && key === 'type' && v === 'bgm'}
                                onChange={() => change({ ...draft, [key]: v })}
                              />
                              {v === 'mal'
                                ? merge
                                  ? t('合并标签', 'Merge tags')
                                  : t('采用 MAL', 'Use MAL')
                                : before
                                  ? t('保留 Bangumi', 'Keep Bangumi')
                                  : t('不写入', 'Omit')}
                            </label>
                          ))}
                        </div>
                        <small>→ {value(key, selected === 'mal' ? proposed : before?.[key])}</small>
                      </>
                    ) : (
                      <small>{t('保持不变', 'No change')}</small>
                    )}
                  </div>
                )
              })}
              <Button variant="ghost" onClick={() => expand(!expanded)}>
                {expanded ? t('收起相同字段', 'Hide unchanged') : t('展开其他字段', 'Show other fields')}
              </Button>
              {options.progress && !!anime.watched && (
                <details
                  key={String(decision.episodes) + match.episodeError}
                  open={needsEpisodes(plan.issues)}
                >
                  <summary>
                    {label('progress')} · {before?.ep_status ?? 0} → {t('补标', 'Add')}{' '}
                    {plan.episodeIds.length} {t('集', 'eps')}
                  </summary>
                  <Episodes
                    dirty={setEpisodeDirty}
                    plan={plan}
                    api={session.source.api}
                    refresh={(m, episodes) =>
                      decide({ ...decision, episodes: undefined }, false, {
                        ...m,
                        episodes,
                        episodeError: undefined,
                      })
                    }
                    save={(episodes) => decide({ ...decision, episodes })}
                  />
                </details>
              )}
            </>
          )}
          <div className="actions decision">
            {dirty && (
              <span className="warning text-[13px]">
                {episodeDirty
                  ? t('请先应用选集或明确略过进度', 'Apply episodes or explicitly omit progress')
                  : t('字段选择尚未保存', 'Unsaved choices')}
              </span>
            )}
            <small className="mobile">
              {session.source.demo ? t('示例模式 · ', 'Demo mode · ') : ''}
              {t('已选', 'Selected')} {count}
            </small>
            <Button variant="ghost" onClick={() => decide({ ...decision, skip: !decision.skip }, true)}>
              {decision.skip ? t('恢复迁移', 'Restore') : t('不迁移这部', 'Exclude title')}
            </Button>
            <Button variant="outline" onClick={next}>
              {t('暂时跳过', 'Later')}
            </Button>
            {canEdit && (
              <Button
                disabled={episodeDirty || (check && !verified) || needsEpisodes(plan.issues)}
                onClick={save}
              >
                {t('保存并下一部', 'Save & next')}
                <ArrowRight />
              </Button>
            )}
          </div>
        </>
      )}
    </>
  )
}
