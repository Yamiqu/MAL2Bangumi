import { useEffect, useState, useRef } from 'react'
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, SlidersHorizontal, Undo2 } from 'lucide-react'
import type { Session } from '../api/source'
import type { Choices, Collection, Decision, Match, Options, Plan } from '../types'
import type { Edits } from '../core/session'
import {
  approveBatch,
  bulkCandidates,
  fieldNames,
  malId,
  needsEpisodes,
  pending,
  plans,
  revise,
  type Bulk,
} from '../core/diff'
import { useText } from '../locales'
import { Button } from './ui/button'
import { Dialog } from './ui/dialog'
import { Detail } from './Detail'

type Props = Edits & {
  rows: Plan[]
  session: Session
  options: Options
  completed: Set<number>
  existing: Map<number, Collection>
  count: number
  edit: (edits: Partial<Edits>, options?: Options, match?: Match) => void
  preview: () => void
}
const pageSize = 25
function causes(p: Plan) {
  const reasons = []
  if (p.issues.includes('collision')) reasons.push('collision')
  if (!p.match.subject || p.conflicts.includes('verifyMatch')) reasons.push('verifyMatch')
  if (p.conflicts.some((c) => c !== 'verifyMatch')) reasons.push('fields')
  if (needsEpisodes(p.issues)) reasons.push('progress')
  if (p.match.error || p.match.episodeError) reasons.push('failed')
  return reasons
}
function OptionsDialog({
  data,
  close,
  apply,
}: {
  data: Props
  close: () => void
  apply: (o: Options, c: Choices) => void
}) {
  const { t, label } = useText()
  const [config, set] = useState(data.options)
  const choices = revise(data.choices, data.options, config)
  const rows = plans(data.session.matches, data.existing, config, choices, data.completed)
  const summary = (p: Plan) =>
    JSON.stringify([p.category, p.patch, p.episodeIds, p.conflicts, p.issues, p.reason])
  const affected = rows.filter((p, i) => summary(data.rows[i]) !== summary(p)).length
  return (
    <Dialog title={t('调整迁移设置', 'Migration settings')} close={close}>
      <label>
        {t('策略', 'Strategy')}
        <select
          value={config.strategy}
          onChange={(e) => set({ ...config, strategy: e.target.value as Options['strategy'] })}
        >
          {['merge', 'skip', 'overwrite'].map((s) => (
            <option key={s} value={s}>
              {label(s)}
            </option>
          ))}
        </select>
      </label>
      {(['status', 'rating', 'progress', 'tags', 'comments'] as const).map((k) => (
        <label key={k}>
          {label(k)}
          <input
            type="checkbox"
            checked={config[k]}
            onChange={() => set({ ...config, [k]: !config[k] })}
          />
        </label>
      ))}
      <p className="warning my-4">
        {t('影响作品', 'Affected titles')} {affected} · {t('待核对', 'To review')}{' '}
        {rows.filter(pending).length}
      </p>
      <Button onClick={() => apply(config, choices)}>{t('应用设置', 'Apply settings')}</Button>
    </Dialog>
  )
}

function Scope({ rows }: { rows: Plan[] }) {
  const [open, setOpen] = useState(false)
  const { t } = useText()
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {t('查看影响范围', 'View affected titles')} · {rows.length}
      </summary>
      {open && rows.map((p) => <p key={malId(p)}>{p.match.anime.title}</p>)}
    </details>
  )
}
function BulkDialog({
  rows,
  choices,
  close,
  apply,
}: {
  rows: Plan[]
  choices: Choices
  close: () => void
  apply: (c: Choices) => void
}) {
  const { t } = useText()
  const candidates = bulkCandidates(rows)
  const [actions, set] = useState<Bulk>({ keep: true, verify: false, progress: false })
  const names = {
    keep: t('保留有冲突的 Bangumi 评分和状态', 'Keep conflicting Bangumi ratings and status'),
    progress: t('略过不确定的观看进度', 'Omit uncertain progress'),
    verify: t('确认单一可能匹配', 'Accept single probable matches'),
  }
  const counts = {
    keep: candidates.filter((p) => p.conflicts.some((c) => c === 'rating' || c === 'status')).length,
    progress: candidates.filter((p) => needsEpisodes(p.issues)).length,
    verify: candidates.filter((p) => p.conflicts.includes('verifyMatch')).length,
  }
  const next = approveBatch(candidates, choices, actions)
  const affected = candidates.filter(
    (p) => JSON.stringify(next[malId(p)]) !== JSON.stringify(choices[malId(p)] ?? {}),
  )
  return (
    <Dialog title={t('批量处理筛选结果', 'Resolve filtered titles')} close={close}>
      {(Object.keys(actions) as (keyof Bulk)[]).map((k) => (
        <label key={k}>
          {names[k]} ({counts[k]})
          <input
            type="checkbox"
            disabled={!counts[k]}
            checked={actions[k] && !!counts[k]}
            onChange={() => set({ ...actions, [k]: !actions[k] })}
          />
        </label>
      ))}
      <p className="muted my-4">
        {t(
          '覆盖所有分页，排除重复、多候选与破坏性替换。',
          'All pages. Excludes duplicate, ambiguous and destructive changes.',
        )}
      </p>
      <Scope rows={affected} />
      <Button disabled={!affected.length} onClick={() => apply(next)}>
        {t('应用到', 'Apply to')} {affected.length}
      </Button>
    </Dialog>
  )
}
export function Review(data: Props) {
  const { session, rows, options, choices, exclude, count, edit, preview } = data
  const { t, label } = useText()
  const groups = [
    rows.filter(pending),
    rows.filter((p) => p.ready),
    rows.filter((p) => !p.ready && !pending(p)),
    rows,
  ]
  const names = [
    t('待核对', 'Review'),
    t('准备写入', 'Ready'),
    t('无需改动', 'Unchanged'),
    t('全部', 'All'),
  ]
  const [view, setView] = useState(() => groups.findIndex((g) => g.length > 0))
  const [q, query] = useState('')
  const [filter, selectFilter] = useState('')
  const [page, setPage] = useState(0)
  const [id, focus] = useState<number>()
  const [detail, show] = useState(false)
  const [history, track] = useState<number[]>([])
  const [undo, saveUndo] = useState<Edits>()
  const [modal, open] = useState<'settings' | 'bulk' | 'page' | 'all'>()
  const [select, choose] = useState(true)
  const list = useRef<HTMLDivElement>(null)
  const pane = useRef<HTMLElement>(null)
  const [dirty, setDirty] = useState(false)
  const [revision, bump] = useState(0)
  const reasons: Record<string, string> = {
    verifyMatch: t('确认作品', 'Identity'),
    fields: t('评分与状态等', 'Fields'),
    progress: label('progress'),
    collision: t('重复目标', 'Duplicates'),
    failed: t('读取错误', 'Read error'),
  }
  const filters =
    view === 0
      ? Object.keys(reasons)
      : view === 3
        ? ['Exact', 'Manual', 'Probable', 'Ambiguous', 'Unmatched', 'New', 'Update', 'Skipped', 'done']
        : []
  const search = q.trim().toLowerCase()
  const filtered = groups[view].filter((p) => {
    const { anime, subject, kind } = p.match
    return (
      (!filter ||
        (view === 0 ? causes(p).includes(filter) : [kind, p.category, p.reason].includes(filter))) &&
      (!search ||
        [anime.title, anime.id, subject?.name, subject?.name_cn, subject?.id].some(
          (v) => v && String(v).toLowerCase().includes(search),
        ))
    )
  })
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const pinnedIndex = filtered.findIndex((p) => malId(p) === id)
  const current = pinnedIndex >= 0 ? Math.floor(pinnedIndex / pageSize) : Math.min(page, pages - 1)
  const visible = filtered.slice(current * pageSize, (current + 1) * pageSize)
  const active = rows.find((p) => malId(p) === id) ?? visible[0]
  const index = active ? filtered.indexOf(active) : -1
  const hidden = count - filtered.filter((p) => p.ready && !exclude.has(malId(p))).length
  const scope = modal === 'page' ? visible : filtered
  function reset() {
    focus(undefined)
    track([])
    setPage(0)
    show(false)
  }
  function go(target?: number) {
    focus(target)
    const position = filtered.findIndex((p) => malId(p) === target)
    if (position >= 0) setPage(Math.floor(position / pageSize))
    if (target === undefined) show(false)
  }
  function next() {
    if (!active) return
    const following =
      index >= 0
        ? (filtered[index + 1] ?? filtered.find((p) => p !== active))
        : (rows.slice(rows.indexOf(active) + 1).find((p) => filtered.includes(p)) ?? filtered[0])
    track([...history, malId(active)])
    if (!following) bump((n) => n + 1)
    go(following && malId(following))
  }
  function prev() {
    const prior = history.at(-1) ?? (index > 0 ? malId(filtered[index - 1]) : undefined)
    if (prior !== undefined) {
      go(prior)
      track(history.slice(0, -1))
    }
  }
  function decide(d: Decision, advance = false, match?: Match) {
    const key = malId(active)
    if (advance) next()
    else focus(key)
    if (advance || (match && active.match.subject?.id !== match.subject?.id)) bump((n) => n + 1)
    saveUndo(undefined)
    edit({ choices: { ...choices, [key]: d } }, undefined, match)
  }
  function toggle(targets: Plan[], on: boolean, bulk = false) {
    const updated = new Set(exclude)
    targets.forEach((p) => {
      if (on) updated.delete(malId(p))
      else updated.add(malId(p))
    })
    saveUndo(bulk ? { choices, exclude } : undefined)
    edit({ exclude: updated })
    open(undefined)
  }
  function back() {
    if (dirty) bump((n) => n + 1)
    show(false)
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLButtonElement>('[aria-current="true"]')
        ?.focus({ preventScroll: true }),
    )
  }
  const activeId = active && malId(active)
  useEffect(() => {
    if (detail) pane.current?.focus({ preventScroll: true })
    if (window.matchMedia('(min-width:901px)').matches) {
      const selected = list.current?.querySelector<HTMLElement>('[aria-current=true]')
      if (selected && list.current) {
        const offset = selected.getBoundingClientRect().top - list.current.getBoundingClientRect().top
        if (offset < 0 || offset + selected.offsetHeight > list.current.clientHeight)
          list.current.scrollTop += offset
      }
    }
    if (pane.current) pane.current.scrollTop = 0
  }, [activeId, detail])
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0
  }, [current, q, filter, view])
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (
        modal ||
        document.querySelector('dialog[open]') ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey
      )
        return
      if (e.key === 'Escape' && detail) back()
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        if (e.key === 'ArrowRight') next()
        else prev()
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  })
  function brief(p: Plan) {
    if (p.reason) return label(p.reason)
    if (!pending(p)) return label(p.category)
    return [
      ...p.conflicts.map(label),
      ...causes(p)
        .filter((s) => s !== 'fields' && s !== 'verifyMatch')
        .map((s) => reasons[s]),
      !p.match.subject && label(p.match.kind),
    ]
      .filter(Boolean)
      .join(' · ')
  }
  const close = () => open(undefined)
  return (
    <div className={'review stack' + (detail && active ? ' reading' : '')}>
      <div className="row spread">
        <div className="row">
          <img src="./guide.webp" alt="" className="avatar" />
          <div>
            <h1>{t('核对迁移内容', 'Review changes')}</h1>
            <p className="muted" role="status">
              {groups[1].length} {names[1]} · {groups[0].length} {names[0]}
            </p>
          </div>
        </div>
        <Button variant="outline" onClick={() => open('settings')}>
          <SlidersHorizontal />
          {t('调整迁移设置', 'Migration settings')}
        </Button>
      </div>
      {groups[2].length === rows.length && (
        <p role="status" className="notice">
          {t(
            '本次没有可写入的改动，可查看每部作品的原因或调整迁移设置。',
            'No changes to write. Inspect each title or adjust migration settings.',
          )}
        </p>
      )}
      <div className="tabs">
        {groups.map((g, i) => (
          <button
            key={i}
            aria-pressed={view === i}
            onClick={() => {
              reset()
              setView(i)
              selectFilter('')
            }}
          >
            {names[i]} <b>{g.length}</b>
          </button>
        ))}
      </div>
      <div className="row spread">
        <small>
          {label(options.strategy)} ·{' '}
          {[...Object.values(fieldNames), 'progress' as const]
            .filter((k) => options[k])
            .map(label)
            .join('、')}
        </small>
        {undo && (
          <Button
            variant="outline"
            onClick={() => {
              edit(undo)
              saveUndo(undefined)
              reset()
            }}
          >
            <Undo2 />
            {t('撤销批量操作', 'Undo bulk action')}
          </Button>
        )}
      </div>
      <div className="workspace">
        <section className="queue stack">
          <input
            type="search"
            placeholder={t('搜索作品或 ID', 'Search titles or IDs')}
            aria-label={t('搜索作品或 ID', 'Search titles or IDs')}
            value={q}
            onChange={(e) => {
              query(e.target.value)
              reset()
            }}
          />
          {!!filters.length && (
            <div className="row spread">
              <select
                aria-label={t('筛选', 'Filter')}
                value={filter}
                onChange={(e) => {
                  selectFilter(e.target.value)
                  reset()
                }}
              >
                <option value="">
                  {view === 0 ? t('全部疑问', 'All issues') : t('全部类型', 'All types')}
                </option>
                {filters.map((k) => (
                  <option key={k} value={k}>
                    {view === 0
                      ? reasons[k] + ' ' + groups[0].filter((p) => causes(p).includes(k)).length
                      : label(k)}
                  </option>
                ))}
              </select>
              {view === 0 && (
                <Button variant="outline" disabled={!filtered.length} onClick={() => open('bulk')}>
                  {t('批量处理', 'Bulk review')}
                </Button>
              )}
            </div>
          )}
          {view === 1 && (
            <div className="actions">
              {(['page', 'all'] as const).map((key) => (
                <Button
                  key={key}
                  size="sm"
                  variant="outline"
                  disabled={!filtered.length}
                  onClick={() => {
                    open(key)
                    choose(true)
                  }}
                >
                  {key === 'page'
                    ? t('选择本页', 'Select page')
                    : t('选择全部筛选结果', 'Select filtered')}{' '}
                  {key === 'page' ? visible.length : filtered.length}
                </Button>
              ))}
            </div>
          )}
          <div className="titles" ref={list}>
            {!visible.length && (
              <p className="muted">{t('当前筛选下没有作品。', 'No titles in this view.')}</p>
            )}
            {visible.map((p) => (
              <div key={malId(p)} className="row">
                {view === 1 && (
                  <label>
                    <input
                      type="checkbox"
                      aria-label={p.match.anime.title}
                      checked={!exclude.has(malId(p))}
                      onChange={(e) => toggle([p], e.target.checked)}
                    />
                  </label>
                )}
                <button
                  aria-current={active === p}
                  onClick={() => {
                    focus(malId(p))
                    track([])
                    show(true)
                  }}
                >
                  <b>{p.match.anime.title}</b>
                  <small className={pending(p) ? 'warning' : ''}>{brief(p)}</small>
                </button>
              </div>
            ))}
          </div>
          <div className="row spread">
            <Button
              variant="ghost"
              aria-label={t('上一页', 'Previous page')}
              disabled={!current}
              onClick={() => {
                reset()
                setPage(current - 1)
              }}
            >
              <ChevronLeft />
            </Button>
            {current + 1} / {pages}
            <Button
              aria-label={t('下一页', 'Next page')}
              variant="ghost"
              disabled={current >= pages - 1}
              onClick={() => {
                reset()
                setPage(current + 1)
              }}
            >
              <ChevronRight />
            </Button>
          </div>
        </section>
        <article className="stack pane" ref={pane} tabIndex={-1}>
          {active ? (
            <>
              <div className="row spread navigator">
                <Button variant="ghost" className="mobile" onClick={back}>
                  <ArrowLeft />
                  {t('列表', 'List')}
                </Button>
                <Button variant="ghost" disabled={!history.length && index <= 0} onClick={prev}>
                  ← {t('上一部', 'Previous')}
                </Button>
                <Button variant="ghost" disabled={filtered.length < 2 && index >= 0} onClick={next}>
                  {t('下一部', 'Next')} →
                </Button>
              </div>
              <Detail
                key={[activeId, active.match.subject?.id, revision].join('-')}
                setDirty={setDirty}
                count={count}
                plan={active}
                session={session}
                options={options}
                decision={choices[malId(active)] ?? {}}
                decide={decide}
                next={next}
                related={rows.filter(
                  (p) =>
                    p !== active &&
                    p.match.subject?.id === active.match.subject?.id &&
                    !choices[malId(p)]?.skip,
                )}
              />
            </>
          ) : (
            <p>{t('请切换视图或修改筛选条件。', 'Switch views or change the filter.')}</p>
          )}
        </article>
      </div>
      <div className="dock">
        <div>
          <b>
            {t('已选', 'Selected')} {count}
          </b>
          <small>
            {' '}
            · {t('筛选外已选', 'Outside filter')} {hidden}
          </small>
          {dirty && (
            <small className="block warning">
              {t('当前作品有未保存的选择', 'Unsaved choices on this title')}
            </small>
          )}
          {!count && (
            <small className="block">
              {t('请先解决疑问或选择准备写入的作品', 'Resolve issues or select ready titles first.')}
            </small>
          )}
        </div>
        <Button disabled={!count || dirty} onClick={preview}>
          {t('预览写入内容', 'Preview writes')}
          <ArrowRight />
        </Button>
      </div>
      {modal === 'settings' && (
        <OptionsDialog
          data={data}
          close={close}
          apply={(o, c) => {
            saveUndo(undefined)
            edit({ choices: c }, o)
            reset()
            bump((n) => n + 1)
            close()
          }}
        />
      )}
      {modal === 'bulk' && (
        <BulkDialog
          rows={filtered}
          choices={choices}
          close={close}
          apply={(c) => {
            saveUndo({ choices, exclude })
            edit({ choices: c })
            reset()
            bump((n) => n + 1)
            close()
          }}
        />
      )}
      {(modal === 'page' || modal === 'all') && (
        <Dialog
          title={
            modal === 'page' ? t('本页作品', 'This page') : t('全部筛选结果', 'All filtered titles')
          }
          close={close}
        >
          <label>
            {t('操作', 'Action')}
            <select value={Number(select)} onChange={() => choose(!select)}>
              <option value="1">{t('选择', 'Select')}</option>
              <option value="0">{t('取消选择', 'Deselect')}</option>
            </select>
          </label>
          <Scope rows={scope} />
          <Button onClick={() => toggle(scope, select, true)}>
            {t('应用', 'Apply')} · {scope.filter((p) => exclude.has(malId(p)) === select).length}
          </Button>
        </Dialog>
      )}
    </div>
  )
}
