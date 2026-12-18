// Keep this derivative database separate from the CC BY ID pairs.
import { readFile, writeFile, rename } from 'node:fs/promises'

const output = new URL('../public/data/titles.json', import.meta.url)
const source = 'https://github.com/manami-project/anime-offline-database'
async function load() {
  if (process.argv[2]) return JSON.parse(await readFile(process.argv[2], 'utf8'))
  const response = await fetch(
    source + '/releases/latest/download/anime-offline-database-minified.json',
    {
      signal: AbortSignal.timeout(120_000),
    },
  )
  if (!response.ok) throw Error('Title download failed: ' + response.status)
  return response.json()
}

const db = await load()
if (
  db.repository !== source ||
  !db.license.name.includes('(ODbL) v1.0 + Database Contents License (DbCL) v1.0')
)
  throw Error('Check upstream title attribution and license')

// Synonyms are not language-tagged. Prefer kana, then Han. Use these only as search hints.
const titles = new Map()
for (const item of db.data) {
  const ids = item.sources.flatMap((s) => {
    const match = s.match(/^https:\/\/myanimelist\.net\/anime\/([1-9]\d{0,8})$/)
    return match ? [Number(match[1])] : []
  })
  if (ids.length !== 1) continue
  const names = [item.title, ...item.synonyms].filter((s) => s.length <= 200 && s.trim())
  const name =
    names.find((s) => /[\p{sc=Hiragana}\p{sc=Katakana}]/u.test(s)) ??
    names.find((s) => /\p{sc=Han}/u.test(s))
  if (!name) continue
  const id = ids[0]
  // Exclude repeated IDs instead of arbitrarily choosing between records.
  titles.set(id, titles.has(id) ? null : [id, name.trim(), item.animeSeason.year ?? 0])
}
const rows = [...titles.values()].filter(Boolean).sort((a, b) => a[0] - b[0])
const previous = await readFile(output, 'utf8').catch((e) => {
  if (e.code === 'ENOENT') return '{"rows":[]}'
  throw e
})
const old = JSON.parse(previous).rows
if (
  rows.length < 25000 ||
  old.filter(([id]) => titles.get(id)).length < old.length * 0.95 ||
  titles.get(1)?.[1] !== 'カウボーイビバップ' ||
  !rows.every(([, , year]) => Number.isInteger(year))
)
  throw Error('Check title data coverage')
const notice = {
  source,
  license: db.license,
  lastUpdate: db.lastUpdate,
  changes: 'Selected one search alias and release year per MAL anime ID. ODbL 1.0 + DbCL 1.0.',
}
const temp = new URL('./titles.json.tmp', output)
await writeFile(
  temp,
  JSON.stringify(notice).slice(0, -1) +
    ',"rows":[\n' +
    rows.map((r) => JSON.stringify(r)).join(',\n') +
    '\n]}\n',
)
await rename(temp, output)
console.log(rows.length, 'search hints')
