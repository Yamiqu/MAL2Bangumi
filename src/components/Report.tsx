import { useState } from 'react'
import { ArrowLeft, Download, ShieldCheck, TrainFront } from 'lucide-react'
import { useText } from '../locales'
import { csv, download } from '../utils/download'
import { fieldNames, fields, malId, pending } from '../core/diff'
import type { Result } from '../core/sync'
import type { Session } from '../api/source'
import type { Plan } from '../types'
import { Link } from './Shell'
import { Button } from './ui/button'
import { Dialog } from './ui/dialog'

interface Props {
  session: Session
  rows: Plan[]
  queue: Plan[]
}
export function Preview({
  session,
  rows,
  queue,
  retry,
  back,
  write,
}: Props & { retry: boolean; back: () => void; write: () => void }) {
  const { t, label } = useText()
  const [detail, view] = useState<{ name: string; items: Plan[] }>()
  const selected = new Set(queue.map(malId))
  const outside = rows.filter((p) => !selected.has(malId(p)))
  function stat(name: string, items: Plan[], total = items.length) {
    return (
      <button key={name} disabled={!items.length} onClick={() => view({ name, items })}>
        <strong>{total}</strong>
        {name}
      </button>
    )
  }
  return (
    <section className="panel stack">
      <h1>
        {session.source.demo
          ? t('确认模拟写入', 'Confirm simulation')
          : t('确认写入 Bangumi', 'Confirm Bangumi writes')}
      </h1>
      <div className="row spread">
        <span className="row green">
          <ShieldCheck /> @{session.me.username} · {t('已验证', 'Verified')}
        </span>
        <b>
          {t('本批次', 'This batch')} · {queue.length}
        </b>
      </div>
      {retry && (
        <p className="warning">
          {t(
            '已复查未完成的作品，仅列出仍需写入的改动。',
            'Only missing changes are listed after rechecking the collection.',
          )}
        </p>
      )}
      <div className="figures preview">
        {stat(t('本次写入', 'Selected'), queue)}
        {(['New', 'Update'] as const).map((k) =>
          stat(
            label(k),
            queue.filter((p) => p.category === k),
          ),
        )}
        {fields.map((k) =>
          stat(
            label(fieldNames[k]),
            queue.filter((p) => p.patch[k] !== undefined),
          ),
        )}
        {stat(
          t('补标集数', 'Episodes to add'),
          queue.filter((p) => p.episodeIds.length),
          queue.reduce((n, p) => n + p.episodeIds.length, 0),
        )}
        {stat(
          t('略过进度', 'Progress omitted'),
          queue.filter((p) =>
            p.issues.some((i) =>
              ['omittedProgress', 'noEpisodes', 'progressMismatch', 'invalidProgress'].includes(i),
            ),
          ),
        )}
      </div>
      <h3>{t('本次不会写入', 'Outside this batch')}</h3>
      <div className="figures">
        {stat(t('待核对', 'To review'), outside.filter(pending))}
        {stat(
          t('未选择', 'Unselected'),
          outside.filter((p) => p.ready),
        )}
        {stat(
          t('无需改动', 'No changes'),
          outside.filter((p) => !p.ready && !pending(p) && p.reason !== 'done'),
        )}
        {stat(
          label('done'),
          outside.filter((p) => p.reason === 'done'),
        )}
      </div>
      <Button variant="outline" onClick={() => download('bangumi-before.json', session.original)}>
        <Download />
        {t('下载写入前收藏快照', 'Download original snapshot')}
      </Button>
      <small>
        {t(
          '建议先保存初次连接时的快照。含私密数据，无法完整恢复逐集状态。',
          'Save the original snapshot before writing. It contains private data and cannot restore individual episodes.',
        )}
      </small>
      <p className="warning">
        {session.source.demo
          ? t('只修改示例数据。', 'Only demo data will change.')
          : t(
              '新收藏可能公开并出现在 Bangumi 时间线上。已完成的写入无法在这里撤销。',
              'New entries may be public and appear on the timeline. Writes cannot be undone here.',
            )}
      </p>
      <div className="actions">
        <Button variant="outline" onClick={back}>
          <ArrowLeft />
          {retry ? t('返回结果', 'Back to results') : t('返回核对', 'Back to review')}
        </Button>
        <Button disabled={!queue.length} onClick={write}>
          {session.source.demo ? t('模拟写入', 'Simulate') : t('确认写入', 'Confirm write')}{' '}
          {queue.length} {t('部', 'titles')}
        </Button>
      </div>
      {detail && (
        <Dialog title={detail.name} close={() => view(undefined)}>
          {detail.items.map((p) => (
            <div className="tile" key={malId(p)}>
              <b>{p.match.anime.title}</b> · MAL #{malId(p)} → {p.match.subject?.id ?? '—'}
              {selected.has(malId(p)) ? (
                <p>
                  {fields
                    .filter((k) => p.patch[k] !== undefined)
                    .map(
                      (k) =>
                        label(fieldNames[k]) +
                        ' · ' +
                        (k === 'type' ? label(p.patch.type!) : String(p.patch[k])),
                    )
                    .join(' / ')}{' '}
                  · {label('progress')} +{p.episodeIds.length}
                </p>
              ) : (
                <p>{p.ready ? t('未选择', 'Unselected') : label(p.reason ?? p.category)}</p>
              )}
              {[...p.issues, ...p.conflicts].map((i) => (
                <small key={i}>{label(i)} </small>
              ))}
            </div>
          ))}
        </Dialog>
      )}
    </section>
  )
}
export function Results({
  session,
  rows,
  receipts,
  queue,
  review,
  resume,
  refresh,
  finish,
}: Props & {
  receipts: Result[]
  review: () => void
  resume: () => void
  refresh: () => void
  finish: () => void
}) {
  const { t, label } = useText()
  const [expanded, setExpanded] = useState(false)
  const success = receipts.filter((r) => r.status === 'success').length
  const retryIds = new Set(queue.map(malId))
  const failures = receipts.filter((r) => retryIds.has(r.malId) && r.error)
  const changed = failures.filter((r) => r.error === 'stale').length
  const remaining = rows.filter((p) => p.ready || pending(p)).length
  const done = !queue.length && !remaining
  return (
    <section className="panel stack">
      <div className={'arrival' + (done ? ' arrived' : '')}>
        <TrainFront />
      </div>
      <h1>
        {session.source.demo ? t('模拟迁移成功', 'Simulated successfully') : t('已成功迁移', 'Migrated')}{' '}
        {success} {t('部动画', 'titles')}
      </h1>
      <div className="row spread">
        <b>@{session.me.username}</b>
        {!session.source.demo && (
          <Link
            href={'https://bgm.tv/anime/list/' + encodeURIComponent(session.me.username) + '/collect'}
          >
            {t('查看 Bangumi 收藏', 'View Bangumi collection')}
          </Link>
        )}
      </div>
      <div className="figures">
        {['success', 'partial', 'failed', 'pending', 'skipped'].map((k) => (
          <div key={k}>
            <strong>{receipts.filter((r) => r.status === k).length}</strong>
            {label(k)}
          </div>
        ))}
      </div>
      {failures.slice(0, 10).map((r) => (
        <p key={r.malId} className="warning">
          {r.title} · {label(r.error!)}
        </p>
      ))}
      {queue.length ? (
        <Button onClick={changed ? refresh : resume}>
          {changed
            ? t('重新读取并核对受影响作品', 'Refresh and review affected titles')
            : t('继续未完成的写入', 'Resume unfinished writes')}{' '}
          · {changed || queue.length}
        </Button>
      ) : remaining ? (
        <Button onClick={review}>
          {t('继续核对剩余作品', 'Continue reviewing')} · {remaining}
        </Button>
      ) : null}
      <details onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary>{t('查看累计详情', 'View session details')}</summary>
        <div className="max-h-72 overflow-auto">
          {expanded &&
            receipts.map((r) => (
              <p key={r.malId}>
                {r.title} · {label(r.status)} {r.error && label(r.error)} ·{' '}
                {r.fields.map((k) => label(fieldNames[k as keyof typeof fieldNames])).join(' / ')} ·{' '}
                {label('progress')} +{r.episodes.length}
              </p>
            ))}
        </div>
      </details>
      <div className="row flex-wrap">
        <Download size={18} />
        {t('下载迁移报告', 'Download report')}
        <Button variant="outline" onClick={() => download('mal2bangumi.json', receipts)}>
          JSON
        </Button>
        <Button variant="outline" onClick={() => download('mal2bangumi.csv', csv(receipts))}>
          CSV
        </Button>
      </div>
      <small>
        {t(
          '任务和报告仅保留在当前页面，刷新或断开后清除。',
          'Tasks and reports are cleared on reload or disconnect.',
        )}
      </small>
      <Button variant={done ? 'default' : 'ghost'} onClick={finish}>
        {t('完成并断开', 'Finish & disconnect')}
      </Button>
    </section>
  )
}
