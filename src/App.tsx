import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import { Bangumi, message } from './api/bangumi'
import { Header, Footer, Steps, Link, tokenUrl } from './components/Shell'
import { Transfer } from './components/Transfer'
import { Button } from './components/ui/button'
import { Dialog } from './components/ui/dialog'
import { Import, Stats, type List } from './components/Import'
import { Review, mappingKey } from './components/Review'
import { defaults, plans } from './core/diff'
import { batch, sync, retryable, type Result } from './core/sync'
import { loadIndex, matchOne, type Index } from './core/matcher'
import { Language, useText, type Lang } from './locales'
import { importFile } from './utils/import'
import { csv, download } from './utils/download'
import { read, remember } from './utils/storage'
import type { Collection, Decision, Match, Profile } from './types'

export default function App() {
  const [lang, setLang] = useState<Lang>(() => (read('lang') === 'en' ? 'en' : 'zh'))
  const [dark, setDark] = useState(() =>
    read('theme') ? read('theme') === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches,
  )
  const [session, reset] = useState(0)
  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    document.documentElement.classList.toggle('dark', dark)
  }, [lang, dark])
  return (
    <Language.Provider value={lang}>
      <Header
        dark={dark}
        toggleTheme={() => {
          setDark(!dark)
          remember('theme', dark ? 'light' : 'dark')
        }}
        toggleLang={() => {
          const next = lang === 'zh' ? 'en' : 'zh'
          setLang(next)
          remember('lang', next)
        }}
      />
      <Workflow key={session} reset={() => reset(session + 1)} />
      <Footer />
    </Language.Provider>
  )
}
type Session = { api: Bangumi; me: Profile; collections: Collection[]; index: Index }
function Workflow({ reset }: { reset: () => void }) {
  const { t, label } = useText()
  const [step, go] = useState(0)
  const [list, setList] = useState<List>()
  const [session, setSession] = useState<Session>()
  const [concurrency, setConcurrency] = useState(2)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [matches, setMatches] = useState<Match[]>([])
  const [choices, setChoices] = useState<Record<number, Decision>>({})
  const [options, change] = useState(defaults)
  const [exclude, setExclude] = useState(new Set<number>())
  const [modal, setModal] = useState<'sync' | 'restart' | 'retry'>()
  const [progress, setProgress] = useState({ n: 0, total: 0, title: '' })
  const [results, setResults] = useState<Result[]>([])
  const [cancelled, setCancelled] = useState(false)
  const request = useRef<AbortController | null>(null)
  const token = useRef<HTMLInputElement>(null)
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    main.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [step])
  useEffect(() => () => request.current?.abort(), [])
  const existing = useMemo(
    () => new Map(session?.collections.map((row) => [row.subject_id, row])),
    [session],
  )
  const rows = useMemo(
    () => plans(matches, existing, options, choices),
    [matches, existing, options, choices],
  )
  const selected = rows.filter((p) => p.ready && !exclude.has(p.match.anime.id))
  const unfinished = results.filter(retryable)
  const failures = unfinished.filter((r) => r.status !== 'pending')
  const retry = modal === 'retry'
  const unfinishedIds = new Set(unfinished.map((r) => r.malId))
  const pending = retry ? selected.filter((p) => unfinishedIds.has(p.match.anime.id)) : selected
  const omitted = pending.filter((p) =>
    p.issues.some((i) => i === 'omittedProgress' || i === 'noEpisodes' || i === 'progressMismatch'),
  ).length
  const totals = { status: 0, rating: 0, tags: 0, comments: 0, progress: 0 }
  for (const plan of pending) {
    if (plan.patch.type) totals.status++
    if (plan.patch.rate) totals.rating++
    if (plan.patch.tags) totals.tags++
    if (plan.patch.comment) totals.comments++
    totals.progress += plan.episodeIds.length
  }

  async function run(task: (signal: AbortSignal) => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    setProgress({ n: 0, total: 0, title: '' })
    const controller = new AbortController()
    request.current = controller
    try {
      await task(controller.signal)
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(message(e))
        controller.abort()
      }
    } finally {
      setBusy(false)
      request.current = null
    }
  }
  function connect() {
    if (!list || !token.current?.value.trim()) return
    const api = new Bangumi(token.current.value, concurrency)
    token.current.value = ''
    void run(async (signal) => {
      const me = await api.me(signal)
      const collections = await api.collections(me.username, signal, (n, total) =>
        setProgress({ n, total, title: me.username }),
      )
      const index = await loadIndex(signal)
      setSession({ api, me, collections, index })
      go(2)
    })
  }
  function match() {
    if (!list || !session) return
    const { api, index } = session
    api.concurrency = concurrency
    void run(async (signal) => {
      const next = await batch(
        list.anime,
        concurrency,
        signal,
        (a) => matchOne(api, a, index, Number(read(mappingKey(a.id))) || undefined, signal),
        (n, a) => setProgress({ n, total: list.anime.length, title: a.title }),
      )
      signal.throwIfAborted()
      setMatches(next)
      go(3)
    })
  }
  function start() {
    if (!session || !pending.length) return
    const { api, me } = session
    api.concurrency = concurrency
    setModal(undefined)
    go(4)
    void run(async (signal) => {
      try {
        const report = await sync(
          api,
          me.username,
          rows,
          new Set(pending.map((p) => p.match.anime.id)),
          concurrency,
          signal,
          (n, title) => setProgress({ n, title, total: pending.length }),
          retry ? results : undefined,
        )
        setResults(report)
        setCancelled(signal.aborted)
        go(5)
      } catch (e) {
        go(retry ? 5 : 3)
        throw e
      }
    })
  }
  const limits = (
    <label className="mt-4">
      {t('并发请求数', 'Concurrent requests')}
      <select
        value={concurrency}
        disabled={busy}
        onChange={(e) => setConcurrency(Number(e.target.value))}
      >
        {[1, 2, 3, 4].map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
    </label>
  )
  const progressBox = (
    <div className="mt-6">
      <Transfer phase={step === 1 ? 'connect' : step === 2 ? 'match' : 'sync'} {...progress} />
      <div className="actions">
        <Button variant="outline" onClick={() => request.current?.abort()}>
          {t('取消后续请求', 'Cancel remaining requests')}
        </Button>
      </div>
    </div>
  )
  return (
    <main ref={main} tabIndex={-1} className={step === 3 ? 'wide' : ''}>
      <Steps step={step} />
      {error && (
        <p role="alert" className="error row">
          <TriangleAlert size={17} />
          {label(error)}
        </p>
      )}
      {step === 0 && (
        <Import
          list={list}
          busy={busy}
          upload={(file) => run(async () => setList({ ...(await importFile(file)), name: file.name }))}
          next={() => {
            setError('')
            go(1)
          }}
        />
      )}
      {step === 1 && list && (
        <section className="card">
          <h1>{t('连接 Bangumi', 'Connect Bangumi')}</h1>
          <p className="muted mb-6">
            {t(
              '验证令牌后，将读取你的 Bangumi 动画收藏，包括私密条目。',
              'Verify your token to read your anime collection, including private entries.',
            )}
          </p>
          {busy ? (
            progressBox
          ) : (
            <>
              <Stats list={list} />
              <form
                className="mt-7"
                onSubmit={(e) => {
                  e.preventDefault()
                  connect()
                }}
              >
                <div className="row justify-between flex-wrap mb-2">
                  <label htmlFor="token">
                    <KeyRound size={16} />
                    Personal Access Token
                  </label>
                  <Link href={tokenUrl}>{t('获取令牌', 'Get a token')}</Link>
                </div>
                <input
                  ref={token}
                  id="token"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  required
                  className="w-full"
                  disabled={busy}
                  placeholder={t('粘贴 Bangumi 访问令牌', 'Paste a Bangumi access token')}
                />
                <p className="muted text-[13px] mt-3">
                  {t(
                    '令牌仅在内存中保存，只发送给 api.bgm.tv。刷新页面或重新开始即可清除。',
                    'Kept in memory and sent only to api.bgm.tv. Reload or start over to clear it.',
                  )}
                </p>
                <div className="actions">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setError('')
                      go(0)
                    }}
                  >
                    <ArrowLeft />
                    {t('返回', 'Back')}
                  </Button>
                  <Button>
                    {t('验证并读取收藏', 'Verify and load collection')}
                    <ArrowRight />
                  </Button>
                </div>
              </form>
            </>
          )}
        </section>
      )}
      {step === 2 && session && list && (
        <section className="card">
          <h1>{t('匹配动画条目', 'Match anime')}</h1>
          <p className="row mt-4">
            <CheckCircle2 size={18} className="green" />@{session.me.username} ·{' '}
            {session.collections.length} {t('部已有收藏', 'existing entries')}
          </p>
          <p className="muted my-5">
            {t(
              '先用本地映射，再向 Bangumi 查询作品、必要的标题和章节。大型列表可能需要几分钟。此步骤不会修改收藏。',
              'Local mappings are checked first. Bangumi receives subject, episode and fallback title queries. Large lists can take several minutes. This step is read-only.',
            )}
          </p>
          {!busy ? (
            <>
              {limits}
              <div className="actions">
                <Button
                  variant="outline"
                  onClick={() => {
                    setError('')
                    setSession(undefined)
                    go(1)
                  }}
                >
                  <ArrowLeft />
                  {t('更换账号', 'Change account')}
                </Button>
                <Button onClick={match}>
                  {t('开始匹配', 'Start matching')} ({list.anime.length})<ArrowRight />
                </Button>
              </div>
            </>
          ) : (
            progressBox
          )}
        </section>
      )}
      {step === 3 && session && (
        <Review
          rows={rows}
          api={session.api}
          index={session.index}
          options={options}
          existing={session.collections}
          change={(next) => {
            change(next)
            setChoices(
              Object.fromEntries(
                Object.entries(choices).map(([id, d]) => [id, { ...d, accept: false, keep: false }]),
              ),
            )
          }}
          choices={choices}
          setChoices={setChoices}
          refreshEpisodes={(match, episodes) => {
            setMatches((items) =>
              items.map((item) =>
                item === match ? { ...item, episodes, episodeError: undefined } : item,
              ),
            )
          }}
          replace={(m, saved) => {
            setMatches(matches.map((row) => (row.anime.id === m.anime.id ? m : row)))
            setChoices({ ...choices, [m.anime.id]: {} })
            setError(saved ? '' : 'storage')
          }}
          exclude={exclude}
          setExclude={setExclude}
          count={selected.length}
          confirm={() => setModal('sync')}
        />
      )}
      {step === 4 && (
        <section className="card">
          <h1>{t('正在同步', 'Syncing collection')}</h1>
          <p className="muted">
            {t(
              '取消会停止后续请求，保留已完成的更改。可在本页继续未完成项。',
              'Cancelling stops future requests. Completed changes stay in place. Resume here before leaving.',
            )}
          </p>
          {progressBox}
        </section>
      )}
      {step === 5 && (
        <section className="card">
          <h1>{cancelled ? t('同步已取消', 'Sync cancelled') : t('同步结果', 'Sync results')}</h1>
          <p className="muted mb-6">
            @{session?.me.username} ·{' '}
            {t('报告包含所有导入的有效条目', 'Reports include all valid imported entries')}
          </p>
          <div className="stats result-stats">
            {['success', 'partial', 'failed', 'pending', 'skipped'].map((k) => (
              <div key={k}>
                <strong>{results.filter((r) => r.status === k).length}</strong>
                {label(k)}
              </div>
            ))}
          </div>
          {!!unfinished.length && (
            <p className="muted mt-4">
              {t(
                '继续时将重新核对未完成的条目，只补写缺失的改动。刷新或断开后将清除本次任务。',
                'Resume rechecks unfinished entries and sends only missing changes. Reloading or disconnecting clears this task.',
              )}
            </p>
          )}
          {!!failures.length && (
            <div className="max-h-60 overflow-auto my-4">
              {failures.map((r) => (
                <p className="warning" key={r.malId}>
                  {r.title} · {label(r.status)} · {label(r.error ?? 'network')}
                </p>
              ))}
            </div>
          )}
          <div className="actions">
            <Button variant="outline" onClick={() => download('mal2bangumi.json', results)}>
              <Download />
              JSON
            </Button>
            <Button variant="outline" onClick={() => download('mal2bangumi.csv', csv(results))}>
              <Download />
              CSV
            </Button>
            {!!unfinished.length && (
              <Button onClick={() => setModal('retry')}>
                <RefreshCw />
                {t('继续未完成项', 'Resume unfinished')} ({unfinished.length})
              </Button>
            )}
          </div>
        </section>
      )}
      {session && step !== 4 && !busy && (
        <div className="row justify-center mt-4">
          <Button variant="ghost" size="sm" onClick={() => setModal('restart')}>
            <RefreshCw />
            {t('断开并重新开始', 'Disconnect and restart')}
          </Button>
        </div>
      )}
      {modal && (
        <Dialog
          title={
            modal === 'restart'
              ? t('重新开始？', 'Start over?')
              : retry
                ? t('继续未完成的写入？', 'Resume unfinished writes?')
                : t('确认同步到 Bangumi？', 'Sync to Bangumi?')
          }
          close={() => setModal(undefined)}
        >
          {modal === 'restart' ? (
            <p>
              {t(
                '将清除本次导入和内存中的令牌。已写入的收藏不受影响。',
                'Clear this import and token from memory. Completed writes will remain.',
              )}
            </p>
          ) : (
            <>
              <p>
                @{session?.me.username} · <strong>{pending.length}</strong> {t('条记录', 'entries')} ·{' '}
                {pending.filter((r) => r.category === 'New').length} {label('New')} ·{' '}
                {pending.filter((r) => r.category === 'Update').length} {label('Update')}
              </p>
              <p className="muted mt-4">
                {t(
                  '仅写入已选改动。新收藏按 Bangumi 默认可见性创建，可能公开并出现在时间线上。已完成的写入无法在这里撤销。',
                  'Only selected changes will be sent. New entries use Bangumi’s default visibility and may appear publicly on the timeline. Completed writes cannot be undone here.',
                )}
              </p>
              {omitted > 0 && (
                <p className="warning mt-2">
                  {t(
                    `${omitted} 条仅同步其他字段，观看进度保持原样。`,
                    `Progress stays unchanged on ${omitted} entries. Only other fields will sync.`,
                  )}
                </p>
              )}
              {retry && (
                <p className="muted mt-4">
                  {t(
                    '以下为原计划上限，已完成的改动会自动略过。',
                    'Original plan totals below. Completed changes will be skipped.',
                  )}
                </p>
              )}
              <p className="row flex-wrap mt-4">
                <ShieldCheck size={17} />
                {Object.entries(totals)
                  .filter(([, v]) => v)
                  .map(([k, v]) => label(k) + ' × ' + v)
                  .join(' · ')}
              </p>
              {limits}
            </>
          )}
          <div className="actions">
            <Button variant="outline" onClick={() => setModal(undefined)}>
              {t('取消', 'Cancel')}
            </Button>
            <Button onClick={modal === 'restart' ? reset : start}>
              {modal === 'restart' ? t('断开连接', 'Disconnect') : t('确认写入', 'Confirm write')}
            </Button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
