import { memo, useEffect, useState } from 'react'
import { Fingerprint, FileCode2, Palette, Timer } from 'lucide-react'
import { useText } from '../locales'

type Phase = 'import' | 'connect' | 'match' | 'sync'

function Elapsed() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const start = performance.now()
    const timer = setInterval(() => setSeconds(Math.floor((performance.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  const two = (n: number) => String(n).padStart(2, '0')
  return (
    <span className="row mono elapsed">
      <Timer size={14} />
      {two(Math.floor(seconds / 60))}:{two(seconds % 60)}
    </span>
  )
}

// Mirror the circuit on either side of the dial. The illuminated dashes run in opposite directions.
const Circuit = memo(function Circuit() {
  const tracks = [
    'M-2 25H74L117 68H173L192 87H282',
    'M-2 62H66L91 87H282',
    'M-2 87H282',
    'M-2 116H90L108 98H157L168 87H282',
    'M-2 149H55L94 110H188L211 87H282',
  ]
  return (
    <>
      <div className="horizon" />
      {['in', 'out'].map((side) => (
        <svg
          aria-hidden="true"
          key={side}
          className={'circuit ' + side}
          viewBox="0 0 280 174"
          preserveAspectRatio="none"
          fill="none"
          stroke="currentColor"
        >
          <g opacity=".34">
            {tracks.map((d) => (
              <path key={d} d={d} />
            ))}
            <path d="M0 16H88L123 51H146M0 129H56L76 109M113 144H156L177 123H203" />
            <circle cx="150" cy="51" r="3" />
            <circle cx="207" cy="123" r="3" />
          </g>
          <g className="packets">
            {tracks.map((d, i) => (
              <path key={d} d={d} pathLength="100" style={{ animationDelay: -i * 0.83 + 's' }} />
            ))}
          </g>
          <g fill="currentColor" className="nodes">
            <circle cx="74" cy="25" r="2" />
            <circle cx="91" cy="87" r="3" />
            <circle cx="55" cy="149" r="2" />
            <circle cx="173" cy="68" r="2" />
            <circle cx="113" cy="144" r="1.5" />
            <circle cx="157" cy="98" r="1.5" />
          </g>
        </svg>
      ))}
    </>
  )
})

export function Transfer({
  phase,
  n = 0,
  total = 0,
  title,
}: {
  phase: Phase
  n?: number
  total?: number
  title?: string
}) {
  const { t } = useText()
  const [palette, setPalette] = useState(0)
  const changeColor = t('切换光效配色', 'Cycle colors')
  const labels = {
    import: t('本地解析', 'Local import'),
    connect: t('读取收藏', 'Loading collection'),
    match: t('匹配条目', 'Matching anime'),
    sync: t('同步收藏', 'Syncing collection'),
  }
  const label = labels[phase]
  const waiting =
    phase === 'import'
      ? t('正在本地解析文件…', 'Parsing file locally…')
      : t('正在连接 Bangumi…', 'Connecting to Bangumi…')
  const percent = total ? (100 * n) / total : undefined
  const ratio = percent === undefined ? undefined : percent + '%'
  return (
    <div className="transfer" data-palette={palette}>
      <span className="sr-only" role="status">
        {label} {percent !== undefined ? Math.floor(percent / 10) * 10 + '%' : ''}
      </span>
      <div className="row justify-between">
        <span className="row phase">
          <span className="spectrum" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          {label}
        </span>
        <Elapsed />
      </div>
      <div className="orbit">
        <Circuit />
        <button
          type="button"
          className="dial"
          aria-label={changeColor}
          title={changeColor}
          onClick={() => setPalette((p) => (p + 1) % 4)}
        >
          <svg aria-hidden="true" viewBox="0 0 160 160" fill="none" stroke="currentColor">
            <defs>
              <linearGradient id="meter-gradient" x1="0" y1="1" x2="1" y2="0">
                <stop stopColor="var(--signal-right)" />
                <stop offset=".46" stopColor="var(--signal-mid)" />
                <stop offset="1" stopColor="var(--signal-left)" />
              </linearGradient>
            </defs>
            <circle
              cx="80"
              cy="80"
              r="76"
              pathLength="100"
              strokeDasharray="0.25 1"
              strokeWidth="3"
              opacity=".65"
              className="ticks"
            />
            <g className="satellite">
              <circle
                cx="80"
                cy="80"
                r="70"
                strokeWidth="2"
                pathLength="100"
                strokeDasharray="15 3 1 5 5 21"
              />
              <circle cx="150" cy="80" r="3" fill="white" />
              <circle cx="10" cy="80" r="3" fill="white" />
            </g>
            <circle cx="80" cy="80" r="64" stroke="#98b4ff" opacity=".35" />
            <circle cx="80" cy="80" r="57" fill="#0c153b" stroke="#26345c" strokeWidth="5" />
            <circle
              cx="80"
              cy="80"
              r="57"
              stroke="url(#meter-gradient)"
              strokeWidth="5"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={100 - (percent ?? 28)}
              className={'charge' + (total ? '' : ' scanning')}
            />
          </svg>
          {percent !== undefined ? (
            <span className="readout">
              {Math.floor(percent)}
              <small>%</small>
            </span>
          ) : phase === 'import' ? (
            <FileCode2 className="scan-icon" />
          ) : (
            <Fingerprint className="scan-icon" />
          )}
          <span className="palette-hint">
            <Palette size={12} />
            {t('换色', 'Color')}
          </span>
          <span className="shockwave" key={palette} />
        </button>
      </div>
      <div className="row justify-between transfer-data">
        <bdi className="truncate" title={title}>
          {title || waiting}
        </bdi>
        {!!total && (
          <span className="mono shrink-0">
            <b>{n}</b> / {total}
          </span>
        )}
      </div>
      <div
        className="rail"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total || undefined}
        aria-valuenow={total ? n : undefined}
        aria-valuetext={total ? n + ' / ' + total : waiting}
      >
        <div className={total ? 'fill' : 'fill scanning'} style={{ width: ratio }} />
      </div>
    </div>
  )
}
