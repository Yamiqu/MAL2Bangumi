// Both input datasets license redistribution under CC BY 4.0. Retain conflicting pairs.
import { readFile, writeFile, rename } from 'node:fs/promises'

const output = new URL('../public/data/mapping.json', import.meta.url)
const sources = [
  'https://raw.githubusercontent.com/Rhilip/BangumiExtLinker/main/data/anime_map.json',
  'https://raw.githubusercontent.com/bangumi-data/bangumi-data/master/dist/data.json',
]
async function load(url, index) {
  const path = process.argv[index + 2]
  if (path) return JSON.parse(await readFile(path, 'utf8'))
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw Error('Download failed: ' + res.status)
  return res.json()
}
const [links, shows] = await Promise.all(sources.map(load))
const pairs = new Map()
function add(mal, bgm, show) {
  if (![mal, bgm].every((id) => /^[1-9]\d{0,8}$/.test(id))) throw Error('Invalid ID')
  const row = [Number(mal), Number(bgm)]
  if (show) {
    if (typeof show.title !== 'string' || !show.title.trim()) throw Error('Missing title')
    row.push(show.title, Number(show.begin?.slice(0, 4)) || 0)
  }
  pairs.set(mal + '/' + bgm, row)
}
for (const item of links) if (item.mal_id) add(item.mal_id, item.bgm_id)
if (pairs.size < 14000) throw Error('Incomplete BangumiExtLinker')
let linked = 0
for (const show of shows.items) {
  const ids = (site) => show.sites.filter((s) => s.site === site).map((s) => s.id)
  for (const m of ids('mal'))
    for (const b of ids('bangumi')) {
      add(m, b, show)
      linked++
    }
}
if (linked < 7500) throw Error('Incomplete bangumi-data')
const rows = [...pairs.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1])
const previous = await readFile(output, 'utf8').catch((e) => {
  if (e.code === 'ENOENT') return '[]'
  throw e
})
const old = JSON.parse(previous)
if (old.filter(([m, b]) => pairs.has(m + '/' + b)).length < old.length * 0.95)
  throw Error('Unexpected mapping churn')
for (const key of ['1/253', '5114/1428', '52991/400602'])
  if (!pairs.has(key)) throw Error('Missing reference pair')
const temp = new URL('./mapping.json.tmp', output)
await writeFile(temp, '[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n')
await rename(temp, output)
console.log(rows.length, 'pairs for', new Set(rows.map((x) => x[0])).size, 'MAL IDs')
