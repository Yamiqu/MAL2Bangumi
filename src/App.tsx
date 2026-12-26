import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { Bangumi, message } from './api/bangumi'
import { live, prepare, type Cache, type Source } from './api/source'
import { demo } from './api/demo'
import { Header, Footer, Steps } from './components/Shell'
import { Transfer, type Progress } from './components/Transfer'
import { Button } from './components/ui/button'
import { Dialog } from './components/ui/dialog'
import { Import, type List } from './components/Import'
import { Review } from './components/Review'
import { Preview, Results } from './components/Report'
import { malId, plans } from './core/diff'
import { batch, sync, reconcile, type Result } from './core/sync'
import { initial, reducer, report, type Phase } from './core/session'
import { Language, useText, type Lang } from './locales'
import { importFile } from './utils/import'
import { read, remember } from './utils/storage'

const steps: Record<Phase, number> = {
  prepare: 0,
  matching: 0,
  review: 1,
  preview: 2,
  writing: 2,
  result: 3,
}
export default function App() {
  const [lang, setLang] = useState<Lang>(() => (read('lang') === 'en' ? 'en' : 'zh'))
  const [dark, setDark] = useState(() => read('theme') !== 'light')
  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    document.documentElement.classList.toggle('dark', dark)
  }, [lang, dark])
  return (
    <Language.Provider value={lang}>
      <Workflow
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
      <Footer />
    </Language.Provider>
  )
}
function Workflow(appearance: { dark: boolean; toggleTheme: () => void; toggleLang: () => void }) {
  const { t, label } = useText()
  const [state, dispatch] = useReducer(reducer, initial)
  const { phase, list, session, existing, options, choices, exclude, completed, queue, results, retry } =
    state
  const [limit, setLimit] = useState(2)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, open] = useState<'disconnect' | 'switch'>()
  const [progress, update] = useState<Progress>({ phase: 'connect' })
  const [limited, setLimited] = useState(false)
  const cache = useRef<Cache | null>(null)
  const request = useRef<AbortController | null>(null)
  const main = useRef<HTMLElement>(null)
  const demoMode = !!cache.current?.source.demo
  const username = session?.me.username ?? cache.current?.me?.username
  useEffect(() => {
    main.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [phase])
  useEffect(
    () => () => {
      request.current?.abort()
    },
    [],
  )
  useEffect(() => {
    if (!session && !busy && phase !== 'matching') return
    function leave(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', leave)
    const timer = setInterval(() => {
      const api = cache.current?.source.api
      setLimited(api instanceof Bangumi && api.limitedUntil > Date.now())
    }, 500)
    return () => {
      clearInterval(timer)
      window.removeEventListener('beforeunload', leave)
    }
  }, [busy, phase, session])
  const rows = useMemo(
    () => plans(session?.matches ?? [], existing, options, choices, completed),
    [session, existing, options, choices, completed],
  )
  const selected = rows.filter((p) => p.ready && !exclude.has(malId(p)))
  async function run(task: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setError('')
    setBusy(true)
    try {
      await task(controller.signal)
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(message(e))
        controller.abort()
      }
    } finally {
      request.current = null
      setBusy(false)
    }
  }
  function reset(keep = false) {
    cache.current = null
    setError('')
    open(undefined)
    setLimited(false)
    dispatch({
      type: 'reset',
      list: keep ? list : undefined,
      revoke: !keep && !demoMode && phase !== 'prepare',
    })
  }
  function connect(files: List, source?: Source) {
    if (source) cache.current = { source, matches: new Map() }
    const current = cache.current!
    dispatch({ type: 'matching', list: files })
    void run(async (signal) => {
      if (current.source.api instanceof Bangumi) current.source.api.concurrency = limit
      const session = await prepare(current, files.anime, limit, signal, update)
      dispatch({ type: 'matched', session })
    })
  }
  function write() {
    if (!session || phase !== 'preview' || !queue.length) return
    void run(async (signal) => {
      dispatch({ type: 'write' })
      const { api } = session.source
      if (api instanceof Bangumi) api.concurrency = limit
      let success = 0,
        errors = 0
      const previous = retry ? queue.map((p) => results.get(malId(p))!) : undefined
      const output = await sync(
        api,
        session.me.username,
        queue,
        new Set(queue.map(malId)),
        limit,
        signal,
        (n, title) => update({ phase: 'sync', n, total: queue.length, title, success, errors }),
        previous,
        (r) => {
          if (r.status === 'failed' || r.status === 'partial') errors++
          else if (r.status === 'success') success++
        },
      )
      dispatch({ type: 'finish', batch: output })
    })
  }
  function resume() {
    if (!session) return
    void run(async (signal) => {
      const checked = await batch(
        queue,
        limit,
        signal,
        async (p) => {
          try {
            return {
              plan: await reconcile(session.source.api, session.me.username, p, signal),
              stale: false,
            }
          } catch (e) {
            if (message(e) !== 'stale') throw e
            return { plan: p, stale: true }
          }
        },
        (n, p) => update({ phase: 'refresh', n, total: queue.length, title: p.match.anime.title }),
      )
      signal.throwIfAborted()
      const receipts = checked.flatMap<Result>(({ plan, stale }, i) => {
        const prior = results.get(malId(plan))!
        if (stale)
          return [
            { ...prior, error: 'stale', status: prior.status === 'partial' ? 'partial' : 'failed' },
          ]
        // A lost response may hide a committed change. Include it in the cumulative receipt.
        const original = queue[i]
        const missing = new Set(plan.episodeIds)
        const episodes = original.episodeIds.filter((id) => !missing.has(id))
        const fields = Object.keys(original.patch).filter((key) => !(key in plan.patch))
        if (!fields.length && !episodes.length) return []
        const pending = missing.size || Object.keys(plan.patch).length
        return [
          { ...prior, fields, episodes, status: pending ? 'partial' : 'success', error: undefined },
        ]
      })
      dispatch({ type: 'finish', batch: receipts })
      if (!checked.some((item) => item.stale)) {
        const pending = checked
          .map((item) => item.plan)
          .filter((p) => p.episodeIds.length || Object.keys(p.patch).length)
        if (pending.length) dispatch({ type: 'preview', queue: pending, retry: true })
      }
    })
  }
  function refresh() {
    if (!session) return
    void run(async (signal) => {
      const next = new Map(existing)
      const { api } = session.source
      const stale = queue.filter((p) => results.get(malId(p))?.error === 'stale')
      const matches = await batch(
        stale,
        limit,
        signal,
        async (p) => {
          const id = p.match.subject!.id
          const now = await api.collection(session.me.username, id, signal)
          if (now) next.set(id, now)
          else next.delete(id)
          const episodes = p.match.anime.watched ? await api.episodes(id, signal) : undefined
          return { ...p.match, episodes, episodeError: undefined }
        },
        (n, p) => update({ phase: 'refresh', n, total: stale.length, title: p.match.anime.title }),
      )
      signal.throwIfAborted()
      dispatch({ type: 'refresh', matches, existing: next })
    })
  }
  const writing = phase === 'writing'
  const reading = phase === 'matching' || (phase === 'result' && busy)
  const canLeave = !busy && !writing && phase !== 'prepare'
  return (
    <>
      <Header {...appearance} username={username} limit={limit} setLimit={setLimit} locked={busy} />
      <main tabIndex={-1} ref={main} className={phase === 'review' ? 'wide' : ''}>
        {demoMode && (
          <div className="demo row spread">
            <strong>{t('示例模式', 'Demo mode')}</strong>
            <Button disabled={busy} variant="ghost" onClick={() => reset()}>
              {t('退出示例，开始迁移', 'Exit demo & start')}
            </Button>
          </div>
        )}
        <Steps step={steps[phase]} />
        {error && (
          <p className="error" role="alert">
            {label(error)}
          </p>
        )}
        {limited && (
          <p role="status" className="warning">
            {t('请求受限，正在等待 Bangumi 恢复…', 'Rate limited. Waiting for Bangumi…')}
          </p>
        )}
        {phase === 'prepare' && (
          <Import
            list={list}
            revoke={!!state.revoke}
            busy={busy}
            upload={(file) =>
              run(async () => {
                dispatch({ type: 'reset', list: { ...(await importFile(file)), name: file.name } })
              })
            }
            connect={(token) => connect(list!, live(token, limit))}
            trial={() => {
              const sample = demo()
              connect(sample.list, sample.source)
            }}
          />
        )}
        {(reading || writing) && (
          <section className="panel stack">
            <h1>
              {writing
                ? t('正在写入收藏', 'Writing changes')
                : busy
                  ? t('正在整理动画收藏', 'Preparing your collection')
                  : t('匹配已暂停', 'Matching paused')}
            </h1>
            {username && (
              <p className="green">
                ✓ @{username}{' '}
                {cache.current?.original &&
                  ' · ' + cache.current.original.length + t(' 部已有收藏', ' existing titles')}
              </p>
            )}
            <p className="muted">
              {writing
                ? t(
                    '已完成的改动会保留，正在发送的请求可能已生效。',
                    'Completed changes stay in place. In-flight requests may already have taken effect.',
                  )
                : t('此阶段只读取数据，不会修改收藏。', 'This step only reads data.')}
            </p>
            {busy ? (
              <>
                <Transfer {...progress} />
                <Button variant="outline" onClick={() => request.current?.abort()}>
                  {writing
                    ? t('停止后续写入', 'Stop future writes')
                    : phase === 'result'
                      ? t('停止复查', 'Stop rechecking')
                      : t('停止匹配', 'Stop matching')}
                </Button>
              </>
            ) : (
              <Button onClick={() => connect(list!)}>
                <RefreshCw />
                {t('继续匹配', 'Resume matching')}
              </Button>
            )}
          </section>
        )}
        {phase === 'review' && session && (
          <Review
            rows={rows}
            session={session}
            options={options}
            choices={choices}
            exclude={exclude}
            completed={completed}
            existing={existing}
            count={selected.length}
            edit={(edits, options, match) => dispatch({ type: 'edit', edits, options, match })}
            preview={() => dispatch({ type: 'preview', queue: selected })}
          />
        )}
        {phase === 'preview' && session && (
          <Preview
            session={session}
            rows={rows}
            queue={queue}
            retry={retry}
            back={() => dispatch(retry ? { type: 'finish', batch: [] } : { type: 'review' })}
            write={write}
          />
        )}
        {phase === 'result' && session && !busy && (
          <Results
            session={session}
            rows={rows}
            receipts={report(rows, results)}
            queue={queue}
            review={() => dispatch({ type: 'review' })}
            resume={resume}
            refresh={refresh}
            finish={() => reset()}
          />
        )}
        {phase === 'review' && results.size > 0 && (
          <div className="actions justify-center my-4">
            <Button variant="ghost" onClick={() => dispatch({ type: 'finish', batch: [] })}>
              {t('返回累计结果', 'Back to session results')}
            </Button>
          </div>
        )}
        {canLeave && !demoMode && (
          <div className="actions justify-center my-4">
            <Button variant="ghost" onClick={() => open('switch')}>
              <ArrowLeft />
              {t('更换账号', 'Switch account')}
            </Button>
            {phase !== 'result' && (
              <Button variant="ghost" onClick={() => open('disconnect')}>
                {t('断开连接', 'Disconnect')}
              </Button>
            )}
          </div>
        )}
        {modal && (
          <Dialog
            title={
              modal === 'switch' ? t('更换账号？', 'Switch account?') : t('断开连接？', 'Disconnect?')
            }
            close={() => open(undefined)}
          >
            <p>
              {t(
                '将清除令牌、核对决定与报告，已写入的改动会保留。',
                'Clear token, decisions and reports. Completed writes remain.',
              )}
            </p>
            <Button className="mt-4" onClick={() => reset(modal === 'switch')}>
              {t('确认', 'Confirm')}
            </Button>
          </Dialog>
        )}
      </main>
    </>
  )
}
