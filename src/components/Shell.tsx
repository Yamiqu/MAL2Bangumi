import { useEffect, useState, type ReactNode } from 'react'
import {
  BookOpen,
  Check,
  ChevronDown,
  ExternalLink,
  FileDown,
  Languages,
  Moon,
  ShieldCheck,
  Sun,
  Zap,
  ZapOff,
} from 'lucide-react'
import { Button } from './ui/button'
import { Dialog } from './ui/dialog'
import { useText } from '../locales'
import { read, remember } from '../utils/storage'

export const repo = 'https://github.com/Yamiqu/MAL2Bangumi'
export const tokenUrl = 'https://next.bgm.tv/demo/access-token'
export function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children} <ExternalLink size={13} className="inline align-[-1px]" />
    </a>
  )
}
export function Help({ full = false }: { full?: boolean }) {
  const { t } = useText()
  return (
    <div className="help">
      <details open={full}>
        <summary>
          <FileDown />
          {t('如何从 MyAnimeList 导出列表？', 'How do I export my list from MyAnimeList?')}
          <ChevronDown />
        </summary>
        <p>
          {t('登录 MAL，打开', 'Sign in to MAL and open the')}{' '}
          <Link href="https://myanimelist.net/panel.php?go=export">{t('导出页面', 'export page')}</Link>
          {t(
            '，选择 Anime List，点击 Export，下载生成的文件。无需解压。',
            '. Choose Anime List, select Export, then download the file. No need to unzip it.',
          )}
        </p>
      </details>
      {full && (
        <details open>
          <summary>
            <BookOpen />
            {t('如何连接 Bangumi？', 'How do I connect to Bangumi?')}
            <ChevronDown />
          </summary>
          <p>
            {t('登录后访问', 'Sign in and visit')} <Link href={tokenUrl}>Bangumi Access Token</Link>
            {t(
              '，生成有收藏写入权限的短期令牌，复制到连接页。同步后可撤销。',
              '. Create a short-lived token with collection write access and paste it on the Connect screen. Revoke it when finished.',
            )}
          </p>
        </details>
      )}
      <details>
        <summary>
          <ShieldCheck />
          {t('哪些数据会发送给 Bangumi？', 'What information goes to Bangumi?')}
          <ChevronDown />
        </summary>
        <p>
          {t(
            '文件仅在本机解析。令牌只在内存中保存，仅发给 api.bgm.tv。匹配会查询作品 ID、标题和章节。确认同步后，才会发送所选的收藏字段和章节 ID。手动映射可选择保存在此浏览器。',
            'Files stay on your device. Your token stays in memory and goes only to api.bgm.tv. Matching queries titles, subject IDs and episodes. Only confirmed fields and episode IDs are sent for syncing. You can save manual ID pairs in this browser.',
          )}
        </p>
      </details>
    </div>
  )
}
export function Header({
  dark,
  toggleTheme,
  toggleLang,
}: {
  dark: boolean
  toggleTheme: () => void
  toggleLang: () => void
}) {
  const { t } = useText()
  const [help, setHelp] = useState(false)
  const [motion, setMotion] = useState(() => read('motion') !== 'off')
  useEffect(() => {
    document.documentElement.classList.toggle('motion-off', !motion)
  }, [motion])
  const motionLabel = motion ? t('关闭动效', 'Turn off animations') : t('开启动效', 'Turn on animations')
  const theme = dark ? t('切换到浅色', 'Light mode') : t('切换到深色', 'Dark mode')
  return (
    <header>
      <div className="nav row">
        <div className="brand row">
          <img alt="" src={import.meta.env.BASE_URL + 'icon.svg'} width="36" />
          MAL2Bangumi
        </div>
        <div className="row ml-auto gap-1">
          <Button
            variant="ghost"
            onClick={() => setHelp(true)}
            aria-label={t('使用指南', 'Guide')}
            className="px-2.5"
          >
            <BookOpen />
            <span className="hidden sm:inline">{t('使用指南', 'Guide')}</span>
          </Button>
          <span className="divider" />
          <Button
            variant="ghost"
            onClick={toggleLang}
            className="px-2"
            aria-label={t('Switch to English', '切换到简体中文')}
          >
            <Languages />
            {t('EN', '中文')}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="motion-switch"
            onClick={() => {
              remember('motion', motion ? 'off' : undefined)
              setMotion(!motion)
            }}
            title={motionLabel}
            aria-label={motionLabel}
          >
            {motion ? <Zap className="blue" fill="currentColor" /> : <ZapOff />}
          </Button>
          <Button variant="ghost" size="icon" onClick={toggleTheme} title={theme} aria-label={theme}>
            {dark ? <Sun /> : <Moon />}
          </Button>
          <Button asChild variant="ghost" size="icon">
            <a href={repo} target="_blank" rel="noreferrer" aria-label="GitHub">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 .7a11.6 11.6 0 0 0-3.67 22.6c.58.1.8-.25.8-.56v-2.16c-3.25.7-3.94-1.36-3.94-1.36-.53-1.35-1.3-1.7-1.3-1.7-1.06-.73.08-.71.08-.71 1.17.08 1.79 1.2 1.79 1.2 1.04 1.78 2.73 1.27 3.4.97.1-.75.41-1.26.74-1.55-2.6-.3-5.33-1.3-5.33-5.79 0-1.28.46-2.33 1.2-3.15-.12-.3-.51-1.49.12-3.1 0 0 .98-.32 3.2 1.2a11.15 11.15 0 0 1 5.84 0c2.22-1.52 3.2-1.2 3.2-1.2.64 1.61.24 2.8.12 3.1.75.82 1.2 1.87 1.2 3.15 0 4.5-2.74 5.5-5.35 5.78.42.36.8 1.08.8 2.18v3.14c0 .31.21.67.8.56A11.6 11.6 0 0 0 12 .7Z" />
              </svg>
            </a>
          </Button>
        </div>
        {help && (
          <Dialog title={t('使用指南', 'Guide')} close={() => setHelp(false)}>
            <Help full />
            <p className="mt-4">
              <Link href={repo + '#readme'}>{t('查看完整说明', 'Full documentation')}</Link>
            </p>
          </Dialog>
        )}
      </div>
    </header>
  )
}
export function Steps({ step }: { step: number }) {
  const { t } = useText()
  const labels = [
    t('导入', 'Import'),
    t('连接', 'Connect'),
    t('匹配', 'Match'),
    t('核对', 'Review'),
    t('同步', 'Sync'),
    t('结果', 'Result'),
  ]
  return (
    <ol className="steps">
      {labels.map((name, i) => (
        <li
          className={i === step ? 'active' : i < step ? 'done' : ''}
          aria-current={i === step ? 'step' : undefined}
          key={name}
        >
          <span>{i < step ? <Check size={15} /> : i + 1}</span>
          {name}
        </li>
      ))}
    </ol>
  )
}
export function Footer() {
  const { t } = useText()
  return (
    <footer>
      <span>
        MAL2Bangumi <span className="mono">v1.2.0</span>
      </span>
      <span>
        {t('映射数据', 'Mapping')} ·{' '}
        <a href="https://github.com/Rhilip/BangumiExtLinker" rel="noreferrer" target="_blank">
          BangumiExtLinker
        </a>{' '}
        +{' '}
        <a href="https://github.com/bangumi-data/bangumi-data" rel="noreferrer" target="_blank">
          bangumi-data
        </a>{' '}
        ·{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer" target="_blank">
          CC BY 4.0
        </a>
      </span>
      <span>
        {t('检索别名', 'Title hints')} ·{' '}
        <a
          href="https://github.com/manami-project/anime-offline-database"
          rel="noreferrer"
          target="_blank"
        >
          Anime Offline Database
        </a>{' '}
        ·{' '}
        <a
          href="https://github.com/manami-project/anime-offline-database/blob/master/LICENSE"
          rel="noreferrer"
          target="_blank"
        >
          ODbL 1.0 + DbCL 1.0
        </a>
      </span>
    </footer>
  )
}
