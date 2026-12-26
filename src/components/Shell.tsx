import { useEffect, useState, type ReactNode } from 'react'
import {
  BookOpen,
  Check,
  ChevronDown,
  ExternalLink,
  FileDown,
  Settings2,
  Moon,
  ShieldCheck,
  Sun,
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
function Help() {
  const { t } = useText()
  return (
    <div className="help">
      <details open>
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
  username,
  limit,
  setLimit,
  locked,
}: {
  dark: boolean
  toggleTheme: () => void
  toggleLang: () => void
  username?: string
  limit: number
  setLimit: (n: number) => void
  locked: boolean
}) {
  const { t, lang } = useText()
  const [modal, open] = useState<'help' | 'settings'>()
  const [motion, setMotion] = useState(() => read('motion') !== 'off')
  useEffect(() => {
    document.documentElement.classList.toggle('motion-off', !motion)
  }, [motion])
  const guide = t('使用帮助', 'Guide'),
    settings = t('设置', 'Settings')
  return (
    <header>
      <nav className="row wrap">
        <div className="brand row">
          <img alt="" src="./icon.svg" width="38" />
          <span>
            MAL<span>2</span>Bangumi
          </span>
        </div>
        {username && <span className="account">@{username}</span>}
        <div className="row ml-auto gap-1">
          <Button variant="ghost" aria-label={guide} onClick={() => open('help')}>
            <BookOpen />
            <span className="hidden sm:inline">{guide}</span>
          </Button>
          <Button variant="ghost" aria-label={settings} onClick={() => open('settings')}>
            <Settings2 />
            <span className="hidden sm:inline">{settings}</span>
          </Button>
          <Button asChild variant="ghost">
            <a href={repo} target="_blank" rel="noreferrer" aria-label="GitHub">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 .7a11.6 11.6 0 0 0-3.67 22.6c.58.1.8-.25.8-.56v-2.16c-3.25.7-3.94-1.36-3.94-1.36-.53-1.35-1.3-1.7-1.3-1.7-1.06-.73.08-.71.08-.71 1.17.08 1.79 1.2 1.79 1.2 1.04 1.78 2.73 1.27 3.4.97.1-.75.41-1.26.74-1.55-2.6-.3-5.33-1.3-5.33-5.79 0-1.28.46-2.33 1.2-3.15-.12-.3-.51-1.49.12-3.1 0 0 .98-.32 3.2 1.2a11.15 11.15 0 0 1 5.84 0c2.22-1.52 3.2-1.2 3.2-1.2.64 1.61.24 2.8.12 3.1.75.82 1.2 1.87 1.2 3.15 0 4.5-2.74 5.5-5.35 5.78.42.36.8 1.08.8 2.18v3.14c0 .31.21.67.8.56A11.6 11.6 0 0 0 12 .7Z" />
              </svg>
              <span className="hidden sm:inline">GitHub</span>
            </a>
          </Button>
        </div>

        {modal === 'help' && (
          <Dialog title={guide} close={() => open(undefined)}>
            <Help />
            <p className="my-4">
              {t(
                '先在待核对里改配、选择字段和分集，再到准备写入勾选作品。预览时可下载快照。写入后可以继续处理剩余作品，刷新会清除会话。',
                'Resolve matches, fields and episodes in Review. Select titles under Ready and download a snapshot in Preview. Continue with remaining titles after each batch. Reloading clears the session.',
              )}
            </p>
            <Link href={repo + '#readme'}>{t('完整指南', 'Full guide')}</Link>
          </Dialog>
        )}
        {modal === 'settings' && (
          <Dialog title={settings} close={() => open(undefined)}>
            <div className="stack">
              <label>
                {t('外观', 'Theme')}
                <Button variant="outline" onClick={toggleTheme}>
                  {dark ? <Moon /> : <Sun />}
                  {dark ? t('星夜站台', 'Midnight') : t('清晨站台', 'Dawn')}
                </Button>
              </label>
              <label>
                {t('语言', 'Language')}
                <select value={lang} onChange={toggleLang}>
                  <option value="zh">简体中文</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label>
                {t('开启动效（遵循系统减少动效偏好）', 'Animations (respects reduced motion)')}
                <input
                  type="checkbox"
                  checked={motion}
                  onChange={() => {
                    remember('motion', motion ? 'off' : undefined)
                    setMotion(!motion)
                  }}
                />
              </label>
              <details>
                <summary>{t('高级设置', 'Advanced')}</summary>
                <label>
                  {t('并发请求数', 'Concurrent requests')}
                  <select
                    disabled={locked}
                    value={limit}
                    onChange={(e) => setLimit(Number(e.target.value))}
                  >
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              </details>
            </div>
          </Dialog>
        )}
      </nav>
    </header>
  )
}
export function Steps({ step }: { step: number }) {
  const { t } = useText()
  return (
    <ol className="steps">
      {[t('准备', 'Prepare'), t('核对', 'Review'), t('确认写入', 'Confirm'), t('结果', 'Results')].map(
        (name, i) => (
          <li
            key={name}
            className={i === step ? 'active' : i < step ? 'done' : ''}
            aria-current={i === step ? 'step' : undefined}
          >
            <span>{i < step ? <Check size={16} /> : '0' + (i + 1)}</span>
            <b>{name}</b>
          </li>
        ),
      )}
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
