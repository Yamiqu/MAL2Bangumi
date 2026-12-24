import { useMemo, useRef, useState, useEffect } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  SlidersHorizontal,
  ListChecks,
  ChevronDown,
} from 'lucide-react'
import type { Match, Options, Plan, Decision, Subject, Collection, EpisodeState } from '../types'
import { EpisodeDialog } from './EpisodeDialog'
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
  pickEpisodes,
  close,
}: {
  match: Match
  api: Bangumi
  index: Index
  apply: (m: Match, saved: boolean) => void
  pickEpisodes: (id: number) => boolean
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
            <div className="min-w-0">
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
              {pickEpisodes(s.id) ? t('选用并选集', 'Select & pick') : t('选用', 'Select')}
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
}: {
  plan: Plan
  decision: Decision
  decide: (d: Decision) => void
}) {
  const { t, label } = useText()
  const {
    match: { anime: a, subject, error },
    before,
    patch,
    episodeIds,
    conflicts,
    issues,
  } = plan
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

const categories = ['Conflict', 'Unmatched', 'New', 'Update', 'Unchanged', 'Skipped']
const syncFields = ['status', 'rating', 'progress', 'tags', 'comments'] as const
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
  refreshEpisodes: (match: Match, episodes: EpisodeState[]) => void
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
  refreshEpisodes,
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
  const [episodeQueue, setEpisodeQueue] = useState<number[]>([])
  const [editor, setEditor] = useState<{ id: number; position: number; onlyOnConflict?: boolean }>()
  const expand =
    editor?.onlyOnConflict &&
    !rows.some((p) => p.match.anime.id === editor.id && p.category === 'Conflict')
      ? undefined
      : editor
  const [keep, setKeep] = useState(true)
  const [batch, setBatch] = useState<{ before: typeof choices; after: typeof choices; count: number }>()
  function resetPage() {
    setEditor(undefined)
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
  const pendingEpisodes = filtered
    .filter((p) => needsEpisodes(p.issues) && !exclude.has(p.match.anime.id))
    .map((p) => p.match.anime.id)
  const omit = candidates.filter((p) => needsEpisodes(p.issues)).length
  const fields = candidates.some((p) => p.conflicts.some((c) => c !== 'verifyMatch'))
  function approve() {
    const after = approveBatch(candidates, choices, keep)
    setBatch({ before: choices, after, count: candidates.length })
    setChoices(after)
    setKeep(true)
  }
  function planLabel(p: Plan) {
    if (p.issues.includes('episodeLoad')) return t('章节读取失败', 'Load failed')
    if (p.category === 'Unmatched') return t('待匹配', 'Find match')
    if (p.category !== 'Conflict') return label(p.category) + (p.issues.length ? ' !' : '')
    if (p.issues.includes('collision')) return t('重复目标', 'Duplicate')
    if (!p.match.subject) return t('选择条目', 'Pick match')
    if (needsEpisodes(p.issues)) return t('核对进度', 'Check episodes')
    if (p.conflicts.includes('verifyMatch')) return t('核对匹配', 'Check match')
    if (p.conflicts.length === 1 && p.conflicts[0] === 'rating') return t('评分冲突', 'Rating conflict')
    return t('字段冲突', 'Field conflict')
  }
  const ready = filtered.filter((p) => p.ready)
  const active = episodeQueue.length ? rows.find((p) => p.match.anime.id === episodeQueue[0]) : undefined
  function openEpisodes(id: number) {
    // Keep a stable queue even when resolving a conflict removes a row from the filter.
    setEpisodeQueue([id, ...pendingEpisodes.filter((other) => other !== id)])
  }
  function canPick(match: Match, before: boolean) {
    return (
      options.progress &&
      match.anime.watched > 0 &&
      (before ? options.strategy !== 'skip' : options.status)
    )
  }
  function pickAfterRemap(id: number) {
    if (
      !editing ||
      !canPick(
        editing,
        existing.some((c) => c.subject_id === id),
      )
    )
      return false
    return !rows.some(
      (p) => p.match !== editing && p.match.subject?.id === id && !choices[p.match.anime.id]?.skip,
    )
  }
  const all = !!ready.length && ready.every((p) => !exclude.has(p.match.anime.id))
  const hidden = count - ready.filter((p) => !exclude.has(p.match.anime.id)).length
  function select(ids: number[], checked: boolean) {
    const next = new Set(exclude)
    for (const id of ids)
      if (checked) next.delete(id)
      else next.add(id)
    setExclude(next)
  }
  return (
    <>
      <div className="review-heading row justify-between flex-wrap mb-5">
        <h1>{t('核对同步计划', 'Review changes')}</h1>
        <Button size="sm" variant="outline" onClick={() => download('bangumi-snapshot.json', existing)}>
          <Download />
          {t('导出原收藏快照', 'Export original snapshot')}
        </Button>
      </div>
      <details className="card compact review-options">
        <summary>
          <SlidersHorizontal size={16} />
          <strong>
            {options.strategy === 'merge'
              ? t('安全合并', 'Merge safely')
              : options.strategy === 'skip'
                ? t('跳过已有', 'Skip existing')
                : t('覆盖所选字段', 'Overwrite selected fields')}
          </strong>
          <span className="muted">
            {syncFields
              .filter((k) => options[k])
              .map(label)
              .join(' · ') || t('未选择字段', 'No fields selected')}
          </span>
          <span className="row blue ml-auto">
            {t('调整', 'Edit')} <ChevronDown size={15} />
          </span>
        </summary>
        <div className="row flex-wrap gap-4 mt-4">
          <label>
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
          {syncFields.map((k) => (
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
        </p>
        <p className="muted text-xs">
          {t(
            '不迁移观看日期、重看记录、优先级和存储信息。标签与短评可选。',
            'Dates, rewatches, priority and storage are excluded. Tags and comments are optional.',
          )}
        </p>
      </details>
      <div className="review-filters row flex-wrap my-4 gap-1">
        {['', ...categories].map((c) => (
          <Button
            key={c}
            size="sm"
            aria-pressed={category === c}
            variant={category === c ? 'default' : 'ghost'}
            onClick={() => {
              setCategory(c)
              resetPage()
            }}
          >
            {c ? label(c) : t('全部', 'All')}
            <span>{c ? rows.filter((r) => r.category === c).length : rows.length}</span>
          </Button>
        ))}
      </div>
      <section className="card table-card">
        <div className="tools row flex-wrap">
          <label className="grow">
            <Search size={17} />
            <input
              type="search"
              aria-label={t('筛选列表中的标题或 ID', 'Filter list by title or ID')}
              className="grow min-w-0"
              placeholder={t('筛选列表中的标题或 ID', 'Filter list by title or ID')}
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
        {(pendingEpisodes.length > 0 || candidates.length > 0) && (
          <div className="tools batch row flex-wrap">
            {pendingEpisodes.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="episode-queue"
                onClick={() => setEpisodeQueue(pendingEpisodes)}
              >
                <ListChecks />
                {t('连续选集', 'Review episodes')} ({pendingEpisodes.length})
              </Button>
            )}
            {candidates.length > 0 && (
              <>
                <Button size="sm" variant="outline" onClick={approve}>
                  {t('批量确认', 'Approve matched')} ({candidates.length})
                </Button>
                {fields && (
                  <select
                    aria-label={t('评分和状态冲突', 'Rating and status conflicts')}
                    value={keep ? 'keep' : 'replace'}
                    onChange={(e) => setKeep(e.target.value === 'keep')}
                  >
                    <option value="keep">
                      {t('冲突时保留 Bangumi 评分和状态', 'Keep Bangumi ratings & status')}
                    </option>
                    <option value="replace">
                      {t('冲突时采用 MAL 评分和状态', 'Use MAL ratings & status')}
                    </option>
                  </select>
                )}
                <p className="muted text-xs">
                  {t(
                    '作用于筛选结果的所有页，暂不写入。',
                    'Applies across filtered pages. No writes yet.',
                  )}
                  {probable > 0 &&
                    t(` 含 ${probable} 条可能匹配。`, ` Includes ${probable} probable matches.`)}
                  {omit > 0 &&
                    t(
                      ` 跳过 ${omit} 条无法对齐的观看进度。`,
                      ` Skips uncertain progress on ${omit} entries.`,
                    )}
                </p>
              </>
            )}
          </div>
        )}
        {batch?.after === choices && (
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
        )}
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
          <span>{t('计划与差异', 'Plan & changes')}</span>
          <span>{t('操作', 'Actions')}</span>
        </div>
        {!displayed.length && (
          <p className="p-6 text-center muted">{t('没有符合条件的条目', 'No matching entries')}</p>
        )}
        {displayed.slice(current * pageSize, (current + 1) * pageSize).map((p, i) => {
          const { anime: a, subject: s, kind: k } = p.match
          const expanded = expand?.id === a.id
          const episodeLabel = p.match.episodeError
            ? t('重试章节', 'Retry episodes')
            : t('选集', 'Episodes')
          const matchLabel = s ? t('改配', 'Remap') : t('搜索匹配', 'Find match')
          const showEpisodes =
            s &&
            canPick(p.match, !!p.before) &&
            !choices[a.id]?.skip &&
            !p.issues.includes('collision') &&
            (p.match.episodeError || p.match.episodes?.some((e) => e.episode.type === 0))
          const toggle = () =>
            setEditor(expanded ? undefined : { id: a.id, position: current * pageSize + i })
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
                <button className="contents group" aria-expanded={expanded} onClick={toggle}>
                  <span className="cell">
                    <strong className="group-hover:underline">{a.title}</strong>
                    <small>
                      {label(a.type)} · {a.rate || '—'} ★ · {a.watched}/{a.total || '?'} {t('集', 'eps')}
                    </small>
                  </span>
                  <span className="cell">
                    <strong>{s ? title(s) : label(k)}</strong>
                    <small>
                      {p.before
                        ? [
                            label(p.before.type),
                            (p.before.rate || '—') + ' ★',
                            p.before.ep_status + ' ' + t('集', 'eps'),
                          ].join(' · ')
                        : s
                          ? t('暂无收藏', 'No collection')
                          : t(
                              `${p.match.candidates.length} 个候选`,
                              `${p.match.candidates.length} candidates`,
                            )}
                    </small>
                  </span>
                </button>
                <div className="review-controls">
                  <button
                    className="plan-cell"
                    aria-expanded={expanded}
                    onClick={toggle}
                    aria-label={t('查看差异', 'Compare') + ' · ' + a.title + ' · ' + planLabel(p)}
                  >
                    <span className={'pill ' + p.category}>
                      {planLabel(p)}
                      <ChevronDown size={13} />
                    </span>
                    <small>{s ? label(k) : t('查看详情', 'Details')}</small>
                  </button>
                  <div className="review-actions">
                    {showEpisodes && (
                      <Button
                        variant="outline"
                        size="sm"
                        className={needsEpisodes(p.issues) ? 'needs-pick' : ''}
                        aria-label={episodeLabel + ' · ' + a.title}
                        onClick={() => openEpisodes(a.id)}
                      >
                        <ListChecks />
                        {episodeLabel}
                        {!!p.episodeIds.length && <span>+{p.episodeIds.length}</span>}
                      </Button>
                    )}
                    <Button
                      variant={s ? 'ghost' : 'outline'}
                      size="sm"
                      aria-label={matchLabel + ' · ' + a.title}
                      onClick={() => setEditing(p.match)}
                    >
                      <Search />
                      {matchLabel}
                    </Button>
                  </div>
                </div>
              </div>
              {expanded && (
                <Details
                  key={s?.id}
                  plan={p}
                  decision={choices[a.id] ?? {}}
                  decide={(d) => setChoices({ ...choices, [a.id]: d })}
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
                setEditor(undefined)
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
                setEditor(undefined)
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
          {hidden > 0 && (
            <small className="block muted">
              {t(`含筛选外 ${hidden} 条`, `${hidden} outside filter`)}
            </small>
          )}
        </span>
        <Button disabled={!count} onClick={confirm}>
          {t('确认同步', 'Review sync')}
          <ArrowRight />
        </Button>
      </div>
      {editing && (
        <MapDialog
          match={editing}
          pickEpisodes={pickAfterRemap}
          api={api}
          index={index}
          close={() => setEditing(undefined)}
          apply={(m, saved) => {
            replace(m, saved)
            // A remap can move a new conflict outside the current filter.
            if (expand?.id !== m.anime.id)
              setEditor({
                id: m.anime.id,
                position: displayed.findIndex((p) => p.match.anime.id === m.anime.id),
                onlyOnConflict: true,
              })
            setEditing(undefined)
            if (m.kind === 'Manual' && m.subject && pickAfterRemap(m.subject.id))
              openEpisodes(m.anime.id)
          }}
        />
      )}
      {active && (
        <EpisodeDialog
          key={active.match.anime.id}
          plan={active}
          api={api}
          refresh={refreshEpisodes}
          close={() => setEpisodeQueue([])}
          hasNext={episodeQueue.length > 1}
          save={(episodes, advance) => {
            const id = active.match.anime.id
            setChoices({ ...choices, [id]: { ...choices[id], episodes } })
            setEpisodeQueue(advance ? episodeQueue.slice(1) : [])
          }}
        />
      )}
    </>
  )
}
