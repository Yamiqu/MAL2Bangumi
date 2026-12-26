import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  CloudUpload,
  Eye,
  EyeOff,
  FileDown,
  GitCompareArrows,
  Play,
  ShieldCheck,
  TrainFront,
} from 'lucide-react'
import { useText } from '../locales'
import type { Imported } from '../core/parser'
import { Button } from './ui/button'
import { Link, tokenUrl } from './Shell'
import { Transfer } from './Transfer'

export type List = Imported & { name: string }
const exportUrl = 'https://myanimelist.net/panel.php?go=export'
export function Import({
  list,
  busy,
  upload,
  connect,
  trial,
  revoke,
}: {
  list?: List
  busy: boolean
  upload: (file: File) => void
  connect: (token: string) => void
  trial: () => void
  revoke: boolean
}) {
  const { t, label } = useText()
  const file = useRef<HTMLInputElement>(null)
  const token = useRef<HTMLInputElement>(null)
  const [show, reveal] = useState(false)
  const [drag, highlight] = useState(false)
  useEffect(() => {
    if (list) {
      reveal(false)
      if (token.current) token.current.value = ''
      token.current?.focus()
    }
  }, [list])
  function pick(item?: File) {
    if (item && !busy) upload(item)
  }
  const hint = t(
    'Anime List → Export → 下载文件，无需解压',
    'Anime List → Export → Download. No need to unzip.',
  )
  return (
    <>
      <input
        ref={file}
        hidden
        type="file"
        accept=".xml,.gz,.xml.gz"
        disabled={busy}
        onChange={(e) => {
          pick(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {revoke && (
        <p role="status" className="notice">
          {t(
            '已断开。请在 Bangumi 撤销短期令牌。',
            'Disconnected. Revoke your short-lived token on Bangumi.',
          )}{' '}
          <Link href={tokenUrl}>Bangumi</Link>
        </p>
      )}
      {!list ? (
        <>
          <section
            className={'hero' + (drag ? ' dragging' : '')}
            onDragOver={(e) => {
              e.preventDefault()
              highlight(true)
            }}
            onDragLeave={(e) => {
              if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
                highlight(false)
            }}
            onDrop={(e) => {
              e.preventDefault()
              highlight(false)
              pick(e.dataTransfer.files[0])
            }}
          >
            <div className="hero-copy">
              <div className="route row">
                <TrainFront size={19} /> {t('星夜迁移站', 'Midnight Transit')} <i /> MAL → BGM
              </div>
              <h1>
                {t('把你的追番记录，', 'Take your anime list')}
                <br />
                {t('带到 ', 'to ')}
                <em>Bangumi</em>
                {t('。', '.')}
              </h1>
              <p>
                {t('从 MyAnimeList 迁移动画收藏。', 'Move your collection from MyAnimeList.')}
                <br />
                {t(
                  '自动匹配作品，由你决定最终写入内容。',
                  'We match the titles. You choose what to write.',
                )}
              </p>
              {busy ? (
                <Transfer phase="import" />
              ) : (
                <>
                  <div className="row hero-buttons">
                    <Button size="lg" onClick={() => file.current?.click()}>
                      <CloudUpload />
                      {drag ? t('松开导入', 'Drop here') : t('选择 MAL 文件', 'Choose MAL file')}
                    </Button>
                    <Button asChild variant="outline" size="lg">
                      <a href={exportUrl} target="_blank" rel="noreferrer">
                        {t('去 MAL 导出', 'Export from MAL')}
                        <ArrowUpRight />
                      </a>
                    </Button>
                  </div>
                  <small className="file-note">
                    <span className="hidden sm:inline">{t('支持拖放 ', 'Drop ')}</span>.xml / .xml.gz ·
                    20 MiB · {t('仅在本机解析', 'Parsed locally')}
                  </small>
                  <button className="sample row" onClick={trial}>
                    <Play size={15} fill="currentColor" />
                    {t('没有文件？试用示例', 'No file? Try a demo')}
                    <ArrowRight size={16} />
                  </button>
                </>
              )}
            </div>
          </section>
          <div className="journey">
            {(
              [
                [FileDown, t('导出列表', 'Export list'), hint],
                [
                  GitCompareArrows,
                  t('自动匹配', 'Match titles'),
                  t(
                    '连接 Bangumi，自动比对收藏与分集',
                    'Connect Bangumi to compare titles and episodes.',
                  ),
                ],
                [
                  ShieldCheck,
                  t('核对并写入', 'Review & write'),
                  t('逐项核对差异，确认后才会写入', 'Check changes before confirming a write.'),
                ],
              ] as const
            ).map(([Icon, title, detail], i) => (
              <div key={i}>
                <span className="milestone">
                  <Icon />
                </span>
                <div>
                  <h3>{String(title)}</h3>
                  <small>{String(detail)}</small>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <section className="panel stack">
          <div className="row spread">
            <h2>
              <CheckCircle2 className="inline green" /> {t('当前文件', 'Current file')} · {list.name}
            </h2>
            <Button variant="outline" disabled={busy} onClick={() => file.current?.click()}>
              {t('更换文件', 'Replace file')}
            </Button>
          </div>
          {busy && <Transfer phase="import" />}
          <div className="figures">
            {[0, 2, 3, 1, 4, 5].map((n) => (
              <div key={n}>
                <strong>{n ? list.anime.filter((a) => a.type === n).length : list.anime.length}</strong>
                {n ? label(n) : t('动画', 'Anime')}
              </div>
            ))}
          </div>
          {!!list.rejected.length && (
            <details>
              <summary className="warning">
                {t('已略过', 'Skipped')} {list.rejected.length} · {t('查看原因', 'View reasons')}
              </summary>
              {list.rejected.map((r) => (
                <p key={r.row}>
                  #{r.row} · {label(r.reason)}
                </p>
              ))}
            </details>
          )}
          <form
            key={list.name}
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              if (token.current?.value.trim()) {
                connect(token.current.value)
                token.current.value = ''
              }
            }}
          >
            <h1>{t('连接 Bangumi', 'Connect Bangumi')}</h1>
            <p>
              <Link href={tokenUrl}>{t('获取短期访问令牌', 'Get a short-lived token')}</Link> ·{' '}
              {t(
                '选择收藏写入权限，复制令牌并粘贴到下方。',
                'Allow collection writes, then paste your token below.',
              )}
            </p>
            <div className="row">
              <input
                className="grow"
                aria-label="Bangumi Access Token"
                placeholder="Bangumi Access Token"
                required
                pattern={'.*\\S.*'}
                autoComplete="off"
                spellCheck={false}
                ref={token}
                type={show ? 'text' : 'password'}
              />
              <Button type="button" variant="outline" onClick={() => reveal(!show)}>
                {show ? <EyeOff /> : <Eye />}
                {show ? t('隐藏', 'Hide') : t('显示', 'Show')}
              </Button>
            </div>
            <p className="muted">
              {t(
                '令牌仅保存在本页内存中。将读取包括私密条目在内的动画收藏，确认写入前不会修改收藏。',
                'The token stays in page memory. We read private entries too. Changes require your confirmation.',
              )}
            </p>
            <Button className="self-end" disabled={busy}>
              {t('读取收藏并匹配', 'Load & match collection')}
              <ArrowRight />
            </Button>
          </form>
        </section>
      )}
    </>
  )
}
