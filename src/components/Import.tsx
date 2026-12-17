import { useRef, useState } from 'react'
import { ArrowRight, FileCode2, FolderOpen, LockKeyhole, RefreshCw, LoaderCircle } from 'lucide-react'
import type { Imported } from '../core/parser'
import { useText } from '../locales'
import { Button } from './ui/button'
import { Help } from './Shell'

export type List = Imported & { name: string }
function FileArt() {
  return (
    <svg width="108" height="90" viewBox="0 0 108 90" fill="none" aria-hidden="true">
      <path
        d="M13 52h8m-4-4v8M86 15h8m-4-4v8"
        stroke="#87a7ef"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="23" cy="24" r="2.4" fill="#f28bb4" />
      <circle cx="96" cy="56" r="2.4" fill="#abc3fb" />
      <g transform="rotate(12 58 45)">
        <rect
          x="35"
          y="15"
          width="45"
          height="56"
          rx="7"
          fill="#ffdeeb"
          stroke="#ee94b3"
          strokeWidth="1.8"
        />
      </g>
      <g transform="rotate(-8 50 43)">
        <path
          d="M34 10h22l15 15v40q0 7-7 7H34q-7 0-7-7V17q0-7 7-7Z"
          fill="#fff"
          stroke="#5480db"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <path
          d="M56 10v10q0 5 5 5h10"
          stroke="#5480db"
          strokeWidth="2.3"
          fill="#dbe8ff"
          strokeLinejoin="round"
        />
        <path
          d="m42 34-6 6 6 6m14-12 6 6-6 6m-5-15-4 18"
          stroke="#4675da"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.6"
        />
        <path d="M36 56h23m-23 6h15" stroke="#b3caf3" strokeWidth="2.7" strokeLinecap="round" />
      </g>
      <circle cx="72" cy="65" r="16.5" fill="#376ad8" stroke="white" strokeWidth="2.5" />
      <path
        d="M72 73V57m-6 6 6-6 6 6"
        stroke="white"
        strokeWidth="2.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
export function Stats({ list }: { list: List }) {
  const { label, t } = useText()
  return (
    <>
      <div className="row mb-4">
        <FileCode2 className="blue shrink-0" />
        <strong className="truncate">{list.name}</strong>
        <span className="ml-auto shrink-0">
          {list.anime.length} {t('部动画', 'anime')}
        </span>
      </div>
      <div className="stats">
        {[1, 2, 3, 4, 5].map((k) => (
          <div key={k}>
            <strong>{list.anime.filter((a) => a.type === k).length}</strong>
            {label(k)}
          </div>
        ))}
      </div>
      {!!list.rejected.length && (
        <details className="warning">
          <summary>
            {t('已略过无效或重复记录', 'Invalid or duplicate rows skipped')} ({list.rejected.length})
          </summary>
          <div className="max-h-32 overflow-y-auto">
            {list.rejected.map((r) => (
              <p key={r.row}>
                #{r.row} · {label(r.reason)}
              </p>
            ))}
          </div>
        </details>
      )}
      {!!list.anime.some((a) => a.issues.length > 0) && (
        <p className="warning">
          {list.anime.filter((a) => a.issues.length > 0).length}{' '}
          {t(
            '条记录含未知集数、无效字段或重看信息，核对时可查看。',
            'entries with unknown totals, invalid fields or rewatches. See Review for details.',
          )}
        </p>
      )}
    </>
  )
}
export function Import({
  list,
  busy,
  upload,
  next,
}: {
  list?: List
  busy: boolean
  upload: (f: File) => void
  next: () => void
}) {
  const { t } = useText()
  const file = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  return (
    <>
      <section className="card">
        <div className="row justify-between">
          <div>
            <h1>{t('导入动画列表', 'Import anime list')}</h1>
            <p className="muted">
              {t(
                '将 MyAnimeList 的动画收藏迁移到 Bangumi。',
                'Transfer your MyAnimeList anime collection to Bangumi.',
              )}
            </p>
          </div>
          <div className="badges row" aria-hidden="true">
            <b>MAL</b>
            <ArrowRight size={17} />
            <span>
              <svg
                width="30"
                height="28"
                viewBox="0 0 32 30"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
              >
                <path d="m10 3 5 5m7-5-5 5" />
                <rect x="3" y="8" width="26" height="18" rx="5" />
                <path d="M10 15v3m12-3v3m-8 1q2 3 4 0M10 27v1m12-1v1" />
              </svg>
            </span>
          </div>
        </div>
        <input
          hidden
          ref={file}
          type="file"
          accept=".xml,.gz,application/gzip,text/xml,application/xml"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) upload(f)
            e.target.value = ''
          }}
        />
        {list && !busy ? (
          <div className="mt-7">
            <Stats list={list} />
            <div className="actions">
              <Button variant="outline" onClick={() => file.current?.click()}>
                <RefreshCw />
                {t('更换文件', 'Change file')}
              </Button>
              <Button onClick={next}>
                {t('连接 Bangumi', 'Connect Bangumi')}
                <ArrowRight />
              </Button>
            </div>
          </div>
        ) : (
          <div
            className={'drop ' + (drag ? 'drag' : '')}
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDrag(false)
              const f = e.dataTransfer.files[0]
              if (f && !busy) upload(f)
            }}
          >
            {busy ? (
              <div role="status">
                <LoaderCircle className="animate-spin mx-auto mb-3" />
                {t('正在本地解析…', 'Reading locally…')}
              </div>
            ) : (
              <>
                <FileArt />
                <h2>
                  {drag
                    ? t('松开以导入', 'Drop to import')
                    : t('拖放 MAL 导出文件到这里', 'Drop your MAL export here')}
                </h2>
                <p className="muted">
                  {t('支持', 'Supports')} <code>.xml</code> {t('或', 'or')} <code>.xml.gz</code>{' '}
                  <span>·</span> {t('最大 20 MB（解压后）', '20 MB max uncompressed')}
                </p>
                <Button size="lg" onClick={() => file.current?.click()}>
                  <FolderOpen />
                  {t('选择文件', 'Choose file')}
                </Button>
              </>
            )}
          </div>
        )}
        <div className="private row">
          <LockKeyhole size={15} />
          {t('文件仅在本地解析，不会上传到服务器', 'Your file is parsed locally and never uploaded')}
        </div>
      </section>
      <Help />
    </>
  )
}
