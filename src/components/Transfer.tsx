import { useEffect, useState } from 'react'
import { TrainFront } from 'lucide-react'
import { useText } from '../locales'
export type Progress = {
  phase: 'import' | 'connect' | 'collections' | 'mapping' | 'match' | 'sync' | 'refresh'
  n?: number
  total?: number
  title?: string
  success?: number
  errors?: number
}
export function Transfer({ phase, n = 0, total = 0, title, success, errors }: Progress) {
  const { t } = useText()
  const [elapsed, tick] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const timer = setInterval(() => tick(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  const name = {
    import: t('正在本地解析文件', 'Parsing locally'),
    connect: t('正在验证账号', 'Verifying account'),
    collections: t('读取已有收藏', 'Loading collection'),
    mapping: t('加载本地映射', 'Loading mappings'),
    match: t('正在匹配动画', 'Matching anime'),
    sync: t('正在写入收藏', 'Writing changes'),
    refresh: t('重新读取变动作品', 'Refreshing titles'),
  }[phase]
  const percent = Math.floor((n * 100) / total)
  return (
    <div className="stack">
      <div className="row spread" role="status">
        <b>{name}</b>
        {total > 0 && (
          <span>
            {n} / {total} · <strong className="readout">{percent}</strong>%
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={total || undefined}
        aria-valuenow={total ? n : undefined}
      >
        <div style={{ width: total ? percent + '%' : undefined }}>
          <TrainFront size={20} />
        </div>
      </div>
      <div className="row spread">
        <span>{title}</span>
        <small>
          {[Math.floor(elapsed / 60), elapsed % 60].map((x) => String(x).padStart(2, '0')).join(':')}
        </small>
      </div>
      {success !== undefined && (
        <p>
          {t('成功', 'Successful')} {success} · {t('异常', 'Errors')} {errors}
        </p>
      )}
    </div>
  )
}
