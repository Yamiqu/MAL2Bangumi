import { useMemo, useRef, useState, useEffect } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  SlidersHorizontal,
  Pencil,
  ChevronDown,
} from 'lucide-react'
import type { Match, Options, Plan, Decision, Subject, Collection } from '../types'
import { useText } from '../locales'
import { Button } from './ui/button'
import { Dialog } from './ui/dialog'
import { Link } from './Shell'
import { message, type Bangumi } from '../api/bangumi'
import { manual, matchOne, type Index } from '../core/matcher'
import { approveBatch, bulkCandidates, needsEpisodes } from '../core/diff'
import { download } from '../utils/download'
import { remember } from '../utils/storage'

function title(subject: Subject) {
  return subject.name_cn || subject.name
}
export function mappingKey(malId: number) {
  return 'manual:' + malId
}
function MapDialog({
  match,
  api,
  index,
  apply,
  close,
}: {
  match: Match
  api: Bangumi
  index: Index
  apply: (m: Match, saved: boolean) => void
  close: () => void
}) {
  const { t, label } = useText()
  const [query, setQuery] = useState(match.anime.title)
  const [items, setItems] = useState(match.candidates)
  const [save, setSave] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function run(action: (s: AbortSignal) => Promise<void>) {
    const controller = new AbortController()
    request.current = controller
    setError('')
    setBusy(true)
    try {
      await action(controller.signal)
    } catch (e) {
      if (!controller.signal.aborted) setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  const key = mappingKey(match.anime.id)
  return (
    <Dialog title={t('手动匹配', 'Match manually')} close={close}>
      <h3>{match.anime.title}</h3>
      <p className="muted mb-4">
        MAL #{match.anime.id} · {match.anime.format} · {match.anime.total || '?'} {t('集', 'episodes')}
      </p>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          if (busy || !query.trim()) return
          void run(async (s) => {
            const value = query.trim()
            const id = value.match(/^(?:#|https:\/\/(?:bgm\.tv|bangumi\.tv)\/subject\/)?(\d+)\/?$/)?.[1]
            setItems(id ? [await api.subject(Number(id), s)] : await api.search(value, s))
          })
        }}
      >
        <input
          className="grow min-w-0"
          aria-label={t('搜索名称或条目 ID', 'Search by title or subject ID')}
          placeholder={t('标题、ID 或链接', 'Title, ID or link')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button disabled={busy}>
          <Search />
          {t('搜索', 'Search')}
        </Button>
      </form>
      {busy && <p role="status">{t('正在查询…', 'Loading…')}</p>}
      {error && (
        <p className="warning" role="alert">
          {label(error)}
        </p>
      )}
      <div className="candidates">
        {!items.length && (
          <p className="muted">
            {t('暂无候选，请尝试其他标题或 ID', 'No candidates. Try another title or an ID.')}
          </p>
        )}
        {items.map((s) => (
          <div className="row justify-between" key={s.id}>
            <div>
              <Link href={'https://bgm.tv/subject/' + s.id}>{title(s)}</Link>
              <div className="muted text-xs">
                {s.name_cn && s.name} #{s.id} · {s.date || '—'} · {s.platform} ·{' '}
                {s.eps || s.total_episodes || '?'} {t('集', 'eps')}
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                run(async (signal) => {
                  const next = await manual(api, match.anime, s, signal)
                  apply(next, remember(key, save ? String(s.id) : undefined))
                })
              }
            >
              {t('选用', 'Select')}
            </Button>
          </div>
        ))}
      </div>
      <div className="row flex-wrap justify-between">
        <label>
          <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
          {t('在此浏览器记住映射', 'Remember ID pair in browser')}
        </label>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() =>
            run(async (s) => {
              const next = await matchOne(api, match.anime, index, undefined, s)
              apply(next, remember(key))
            })
          }
        >
          {t('清除并重新匹配', 'Clear and rematch')}
        </Button>
      </div>
    </Dialog>
  )
}

function Details({
  plan,
  decision,
  decide,
  options,
}: {
  plan: Plan
  decision: Decision
  decide: (d: Decision) => void
  options: Options
}) {
  const { t, label } = useText()
  const {
    match: { anime: a, episodes = [], subject, error },
    before,
    patch,
    episodeIds,
    conflicts,
    issues,
  } = plan
  const normal = episodes
    .filter((e) => e.episode.type === 0)
    .sort((a, b) => a.episode.sort - b.episode.sort)
  const chosen = new Set(decision.episodes ?? episodeIds)
  const [episodesOpen, setEpisodesOpen] = useState(() => needsEpisodes(issues))
  const fields = [
    [label('status'), label(a.type), before && label(before.type), patch.type && label(patch.type)],
    [label('rating'), a.rate, before?.rate, patch.rate],
    [label('tags'), a.tags.join(', '), before?.tags.join(', '), patch.tags?.join(', ')],
    [label('comments'), a.comment, before?.comment, patch.comment],
  ]
  const canAccept =
    subject &&
    conflicts.length > 0 &&
    (plan.ready || decision.keep || plan.category === 'Conflict') &&
    !issues.includes('collision') &&
    !decision.skip
  return (
    <div className="details">
      <div className="row flex-wrap justify-between">
        <span>
          <Link href={'https://myanimelist.net/anime/' + a.id}>MAL #{a.id}</Link> · {a.format} ·{' '}
          {a.watched}/{a.total || '?'} {t('集', 'eps')}
        </span>
        {subject && (
          <span>
            <Link href={'https://bgm.tv/subject/' + subject.id}>
              {subject.name} #{subject.id}
            </Link>{' '}
            · {subject.date} · {subject.platform} · {subject.eps || subject.total_episodes || '?'}{' '}
            {t('集', 'eps')}
          </span>
        )}
      </div>
      {error && (
        <p role="alert" className="warning">
          {label(error)}
        </p>
      )}
      {issues.map((issue) => (
        <p key={issue} className="warning">
          {label(issue)}
        </p>
      ))}
      <div className="compare">
        <b>{t('字段', 'Field')}</b>
        <b>MAL</b>
        <b>Bangumi</b>
        <b>{t('拟写入', 'To write')}</b>
        {fields.map(([name, source, old, target]) => (
          <div className="contents" key={name}>
            <span>{name}</span>
            <span>{source || '—'}</span>
            <span>{old || '—'}</span>
            <strong className="blue">{target || '—'}</strong>
          </div>
        ))}
        <span>{label('progress')}</span>
        <span>{a.watched}</span>
        <span>{before?.ep_status ?? '—'}</span>
        <strong className="blue">{episodeIds.length ? '+' + episodeIds.length : '—'}</strong>
      </div>
      {subject &&
        a.watched > 0 &&
        normal.length > 0 &&
        options.progress &&
        !decision.skip &&
        !issues.includes('collision') &&
        !(before && options.strategy === 'skip') && (
          <details open={episodesOpen} onToggle={(e) => setEpisodesOpen(e.currentTarget.open)}>
            <summary>
              {t('核对正片章节', 'Review regular episodes')} ({normal.length}) <ChevronDown size={14} />
            </summary>
            <p className="muted">
              {t(
                '只新增勾选的正片，已看和 SP 保留原样。',
                'Only checked regular episodes will be added. Watched episodes and specials stay intact.',
              )}
            </p>
            <div className="episodes">
              {normal.map(({ episode: e, type }) => (
                <label key={e.id}>
                  <input
                    type="checkbox"
                    disabled={type === 2 || issues.includes('progressMismatch')}
                    checked={type === 2 || chosen.has(e.id)}
                    onChange={(ev) =>
                      decide({
                        ...decision,
                        episodes: ev.target.checked
                          ? [...chosen, e.id]
                          : [...chosen].filter((n) => n !== e.id),
                      })
                    }
                  />
                  #{e.sort} {e.name_cn || e.name} · ID {e.id}{' '}
                  {type === 2 ? t('已看', 'Watched') : type === 3 ? t('抛弃', 'Dropped') : ''}
                </label>
              ))}
            </div>
            <div className="row flex-wrap">
              <Button
                size="sm"
                variant="outline"
                disabled={issues.includes('progressMismatch')}
                onClick={() =>
                  decide({
                    ...decision,
                    episodes: normal
                      .filter((e) => e.type !== 2 && e.type !== 3)
                      .map((e) => e.episode.id),
                  })
                }
              >
                {t('全选未看正片（不含已抛弃）', 'Select all except watched or dropped')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => decide({ ...decision, episodes: [] })}>
                {t('跳过进度', 'Omit episodes')}
              </Button>
            </div>
          </details>
        )}
      <div className="row flex-wrap mt-3">
        {canAccept && conflicts.some((c) => c !== 'verifyMatch') && (
          <label>
            <input
              type="checkbox"
              checked={!!decision.keep}
              onChange={(e) => decide({ ...decision, keep: e.target.checked, accept: false })}
            />
            {t('冲突字段保留 Bangumi 值', 'Keep Bangumi values for conflicting fields')}
          </label>
        )}
        {canAccept && (!decision.keep || conflicts.includes('verifyMatch')) && (
          <Button size="sm" onClick={() => decide({ ...decision, accept: !decision.accept })}>
            {decision.accept
              ? t('撤销确认', 'Undo approval')
              : t('确认以上改动', 'Approve changes') + ' · ' + conflicts.map(label).join(' / ')}
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => decide({ skip: !decision.skip })}>
          {decision.skip ? t('恢复条目', 'Restore') : t('跳过此条', 'Skip this entry')}
        </Button>
      </div>
    </div>
  )
}

const categories = ['New', 'Update', 'Unchanged', 'Conflict', 'Unmatched', 'Skipped']
const kinds = ['Exact', 'Probable', 'Ambiguous', 'Unmatched', 'Manual']
const pageSize = 25
interface Props {
  rows: Plan[]
  api: Bangumi
  index: Index
  options: Options
  change: (opts: Options) => void
  existing: Collection[]
  choices: Record<number, Decision>
  setChoices: (d: Record<number, Decision>) => void
  replace: (m: Match, saved: boolean) => void
  exclude: Set<number>
  setExclude: (next: Set<number>) => void
  count: number
  confirm: () => void
}
export function Review({
  rows,
  api,
  index,
  options,
  change,
  existing,
  choices,
  setChoices,
  replace,
  exclude,
  setExclude,
  count,
  confirm,
}: Props) {
  const { t, label } = useText()
  const [category, setCategory] = useState('')
  const [kind, setKind] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('')
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<Match>()
  const [expand, setExpand] = useState<{ id: number; position: number }>()
  const [keep, setKeep] = useState(true)
  const [batch, setBatch] = useState<{ before: typeof choices; after: typeof choices; count: number }>()
  function resetPage() {
    setExpand(undefined)
    setKeep(true)
    setPage(0)
  }
  const filtered = useMemo(() => {
    const key = query.trim().toLowerCase()
    const result = rows.filter(
      ({ category: c, match: m }) =>
        (!category || category === c) &&
        (!kind || kind === m.kind) &&
        (!key ||
          [m.anime.title, m.anime.id, m.subject?.name, m.subject?.name_cn, m.subject?.id]
            .join(' ')
            .toLowerCase()
            .includes(key)),
    )
    if (sort)
      result.sort((a, b) =>
        sort === 'title'
          ? a.match.anime.title.localeCompare(b.match.anime.title)
          : sort === 'score'
            ? b.match.anime.rate - a.match.anime.rate
            : a.category.localeCompare(b.category),
      )
    return result
  }, [rows, category, kind, query, sort])
  // Keep the active editor mounted at its position even when its plan changes category.
  // Bulk actions always use the actual filter results, excluding any pinned exception.
  const displayed = useMemo(() => {
    if (!expand) return filtered
    const active = rows.find((r) => r.match.anime.id === expand.id)
    if (!active) return filtered
    const next = filtered.filter((r) => r !== active)
    next.splice(expand.position, 0, active)
    return next
  }, [expand, filtered, rows])
  const pages = Math.max(1, Math.ceil(displayed.length / pageSize)),
    current = Math.min(page, pages - 1)
  const candidates = bulkCandidates(filtered, exclude)
  const probable = candidates.filter(
    (p) => p.conflicts.includes('verifyMatch') && !choices[p.match.anime.id]?.accept,
  ).length
  const omit = candidates.filter((p) => needsEpisodes(p.issues)).length
  const fields = candidates.some((p) => p.conflicts.some((c) => c !== 'verifyMatch'))
  function approve() {
    const after = approveBatch(candidates, choices, keep)
    setBatch({ before: choices, after, count: candidates.length })
    setChoices(after)
    setKeep(true)
  }
  function planLabel(p: Plan) {
    if (p.category !== 'Conflict') return label(p.category) + (p.issues.length ? ' !' : '')
    if (p.issues.includes('collision')) return t('重复目标', 'Duplicate')
    if (!p.match.subject) return t('选择条目', 'Pick match')
    if (needsEpisodes(p.issues)) return t('核对进度', 'Check episodes')
    if (p.conflicts.includes('verifyMatch')) return t('核对匹配', 'Check match')
    if (p.conflicts.length === 1 && p.conflicts[0] === 'rating') return t('评分冲突', 'Rating conflict')
    return t('字段冲突', 'Field conflict')
  }
  const ready = filtered.filter((p) => p.ready)
  const all = !!ready.length && ready.every((p) => !exclude.has(p.match.anime.id))
  function select(ids: number[], checked: boolean) {
    const next = new Set(exclude)
    for (const id of ids)
      if (checked) next.delete(id)
      else next.add(id)
    setExclude(next)
  }
  return (
    <>
      <div className="row justify-between flex-wrap mb-5">
        <h1>{t('核对同步计划', 'Review changes')}</h1>
        <Button size="sm" variant="outline" onClick={() => download('bangumi-snapshot.json', existing)}>
          <Download />
          {t('导出原收藏快照', 'Export original snapshot')}
        </Button>
      </div>
      <div className="card compact">
        <div className="row flex-wrap gap-4">
          <label>
            <SlidersHorizontal size={16} />
            {t('同步策略', 'Strategy')}
            <select
              value={options.strategy}
              onChange={(e) => change({ ...options, strategy: e.target.value as Options['strategy'] })}
            >
              <option value="merge">{t('安全合并', 'Merge safely')}</option>
              <option value="skip">{t('跳过已有', 'Skip existing')}</option>
              <option value="overwrite">{t('覆盖所选字段', 'Overwrite selected fields')}</option>
            </select>
          </label>
          {(['status', 'rating', 'progress', 'tags', 'comments'] as const).map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={options[k]}
                onChange={(e) => change({ ...options, [k]: e.target.checked })}
              />
              {label(k)}
            </label>
          ))}
        </div>
        <p className="muted text-xs mt-3">
          {options.strategy === 'overwrite'
            ? t(
                '回退状态、替换已有标签及短评需逐条确认。',
                'Status regressions and replacing existing tags or comments require individual approval.',
              )
            : t(
                '保留已有短评、额外进度、已完成状态和隐私设置。',
                'Keeps existing comments, additional progress, completed status and privacy.',
              )}{' '}
          {!options.status ? t('未选择状态时不新增收藏。', 'New entries require Status.') : ''}{' '}
          {t(
            '匹配可靠且无冲突的改动已自动勾选。点击条目查看详情。',
            'Reliable matches with no conflicts are preselected. Open a row for details.',
          )}
        </p>
      </div>
      <p className="muted text-xs mt-2">
        {t(
          '不迁移观看日期、重看记录、优先级和存储信息。标签与短评可选。',
          'Dates, rewatches, priority and storage are excluded. Tags and comments are optional.',
        )}
      </p>
      <div className="review-filters row flex-wrap my-4 gap-1">
        {['', ...categories].map((c) => (
          <Button
            key={c}
            size="sm"
            variant={category === c ? 'default' : 'ghost'}
            onClick={() => {
              setCategory(c)
              resetPage()
            }}
          >
            {c ? label(c) : t('全部', 'All')}{' '}
            {c ? rows.filter((r) => r.category === c).length : rows.length}
          </Button>
        ))}
      </div>
      <section className="card table-card">
        <div className="tools row flex-wrap">
          <label className="grow">
            <Search size={17} />
            <input
              type="search"
              aria-label={t('搜索标题或 ID', 'Search titles or IDs')}
              className="grow min-w-0"
              placeholder={t('搜索标题或 ID', 'Search titles or IDs')}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                resetPage()
              }}
            />
          </label>
          <select
            aria-label={t('匹配筛选', 'Match filter')}
            value={kind}
            onChange={(e) => {
              setKind(e.target.value)
              resetPage()
            }}
          >
            <option value="">{t('全部匹配类型', 'All matches')}</option>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {label(k)} ({rows.filter((p) => p.match.kind === k).length})
              </option>
            ))}
          </select>
          <select
            aria-label={t('排序', 'Sort')}
            value={sort}
            onChange={(e) => {
              setSort(e.target.value)
              resetPage()
            }}
          >
            <option value="">{t('原始顺序', 'File order')}</option>
            <option value="title">{t('按标题', 'Title')}</option>
            <option value="score">{t('评分从高到低', 'Highest score')}</option>
            <option value="category">{t('按改动', 'Change')}</option>
          </select>
        </div>
        {candidates.length > 0 ? (
          <div className="tools batch row flex-wrap">
            <Button size="sm" onClick={approve}>
              {t('一键确认已匹配', 'Approve matched')} ({candidates.length})
            </Button>
            {fields && (
              <select
                aria-label={t('评分和状态冲突', 'Rating and status conflicts')}
                value={keep ? 'keep' : 'replace'}
                onChange={(e) => setKeep(e.target.value === 'keep')}
              >
                <option value="keep">
                  {t('冲突时保留 Bangumi 评分和状态', 'Keep conflicting Bangumi ratings and status')}
                </option>
                <option value="replace">
                  {t('冲突时采用 MAL 评分和状态', 'Use MAL ratings and status for conflicts')}
                </option>
              </select>
            )}
            <p className="muted text-xs">
              {t('作用于筛选结果的所有页，暂不写入。', 'Applies across filtered pages. No writes yet.')}
              {probable > 0 &&
                t(` 含 ${probable} 条可能匹配。`, ` Includes ${probable} probable matches.`)}
              {omit > 0 &&
                t(
                  ` 跳过 ${omit} 条无法对齐的观看进度。`,
                  ` Skips uncertain progress on ${omit} entries.`,
                )}
            </p>
          </div>
        ) : batch?.after === choices ? (
          <div className="tools batch row flex-wrap" role="status">
            {t(
              `已一键确认 ${batch.count} 条，尚未写入。`,
              `Approved ${batch.count} entries. No writes yet.`,
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setChoices(batch.before)
                setBatch(undefined)
              }}
            >
              {t('撤销批量确认', 'Undo batch approval')}
            </Button>
          </div>
        ) : null}
        <div className="gridrow head">
          <input
            type="checkbox"
            aria-label={t('全选筛选结果', 'Select all filtered')}
            checked={all}
            disabled={!ready.length}
            onChange={(e) =>
              select(
                ready.map((r) => r.match.anime.id),
                e.target.checked,
              )
            }
          />
          <span>MyAnimeList</span>
          <span>Bangumi</span>
          <span>{t('匹配', 'Match')}</span>
          <span>{t('计划', 'Plan')}</span>
        </div>
        {!displayed.length && (
          <p className="p-6 text-center muted">{t('没有符合条件的条目', 'No matching entries')}</p>
        )}
        {displayed.slice(current * pageSize, (current + 1) * pageSize).map((p, i) => {
          const { anime: a, subject: s, kind: k } = p.match
          const expanded = expand?.id === a.id
          return (
            <div className="review-item" key={a.id}>
              <div className="gridrow">
                <input
                  type="checkbox"
                  aria-label={a.title}
                  disabled={!p.ready}
                  checked={p.ready && !exclude.has(a.id)}
                  onChange={(e) => select([a.id], e.target.checked)}
                />
                <button
                  className="contents group"
                  aria-expanded={expanded}
                  onClick={() =>
                    setExpand(expanded ? undefined : { id: a.id, position: current * pageSize + i })
                  }
                >
                  <span className="cell">
                    <strong className="group-hover:underline">{a.title}</strong>
                    <small>
                      {label(a.type)} · {a.rate || '—'} ★ · {a.watched}/{a.total || '?'} {t('集', 'eps')}
                    </small>
                  </span>
                  <span className="cell">
                    <strong>{s ? title(s) : '—'}</strong>
                    <small>
                      {p.before
                        ? [
                            label(p.before.type),
                            (p.before.rate || '—') + ' ★',
                            p.before.ep_status + ' ' + t('集', 'eps'),
                          ].join(' · ')
                        : t('无已有收藏', 'No collection')}
                    </small>
                  </span>
                  <span className="kind">{label(k)}</span>
                  <span className={'pill ' + p.category}>
                    {planLabel(p)}
                    <ChevronDown size={13} />
                  </span>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('修改匹配', 'Remap') + ' ' + a.title}
                  onClick={() => setEditing(p.match)}
                >
                  <Pencil />
                </Button>
              </div>
              {expanded && (
                <Details
                  key={s?.id}
                  plan={p}
                  decision={choices[a.id] ?? {}}
                  decide={(d) => setChoices({ ...choices, [a.id]: d })}
                  options={options}
                />
              )}
            </div>
          )
        })}
        <div className="row tools justify-between">
          <span>
            {filtered.length} {t('条记录', 'entries')}
            {displayed.length > filtered.length && t(' · 另有 1 条编辑中', ' · 1 additional entry open')}
          </span>
          <span className="row">
            <Button
              size="icon"
              variant="ghost"
              aria-label={t('上一页', 'Previous')}
              disabled={!current}
              onClick={() => {
                setExpand(undefined)
                setPage(current - 1)
              }}
            >
              <ChevronLeft />
            </Button>
            {current + 1} / {pages}
            <Button
              size="icon"
              variant="ghost"
              aria-label={t('下一页', 'Next')}
              disabled={current + 1 === pages}
              onClick={() => {
                setExpand(undefined)
                setPage(current + 1)
              }}
            >
              <ChevronRight />
            </Button>
          </span>
        </div>
      </section>
      <div className="card compact row justify-between mt-4 sync-bar">
        <span>
          {t('已选择', 'Selected')} <strong>{count}</strong> / {rows.length}
        </span>
        <Button disabled={!count} onClick={confirm}>
          {t('确认同步', 'Review sync')}
          <ArrowRight />
        </Button>
      </div>
      {editing && (
        <MapDialog
          match={editing}
          api={api}
          index={index}
          close={() => setEditing(undefined)}
          apply={(m, saved) => {
            replace(m, saved)
            setExpand({
              id: m.anime.id,
              position: displayed.findIndex((p) => p.match.anime.id === m.anime.id),
            })
            setEditing(undefined)
          }}
        />
      )}
    </>
  )
}
