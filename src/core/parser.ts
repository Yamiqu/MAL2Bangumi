import { XMLParser, XMLValidator } from 'fast-xml-parser'
import type { Anime, Issue, Status } from '../types'

export const statuses = new Map<string, Status>([
  ['Plan to Watch', 1],
  ['Completed', 2],
  ['Watching', 3],
  ['On-Hold', 4],
  ['Dropped', 5],
])
export interface Imported {
  anime: Anime[]
  rejected: { row: number; reason: 'duplicate' | 'invalidRow' }[]
}

const maxBytes = 20 * 1024 * 1024
const maxRows = 15000
function number(value: unknown, max: number) {
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim()) || Number(value) > max) return undefined
  return Number(value)
}
function string(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function parseRow(row: Record<string, unknown>): Anime | undefined {
  const id = number(row.series_animedb_id, 999999999)
  const title = string(row.series_title)
  const type = statuses.get(string(row.my_status))
  if (!id || !title || title.length > 1000 || !type) return
  const issues: Issue[] = []
  const total = number(row.series_episodes, 100000)
  const watched = number(row.my_watched_episodes, 100000)
  const rate = number(row.my_score, 10)
  if (!total && row.series_episodes) issues.push('invalidTotal')
  if (rate === undefined && row.my_score) issues.push('invalidRate')
  const invalid = watched === undefined || (!!total && watched > total)
  if (invalid) issues.push('invalidProgress')
  if (
    Number(row.my_rewatching) > 0 ||
    Number(row.my_times_watched) > 0 ||
    Number(row.my_rewatching_ep) > 0
  )
    issues.push('rewatch')
  if (row.my_tags && typeof row.my_tags !== 'string') issues.push('invalidTags')
  if (row.my_comments && typeof row.my_comments !== 'string') issues.push('invalidComment')
  const tags = [
    ...new Set(
      string(row.my_tags)
        .split(',')
        .map((t) => t.trim().normalize('NFKC'))
        .filter(Boolean),
    ),
  ]
  return {
    id,
    title,
    type,
    format: string(row.series_type),
    total: total ?? 0,
    watched: invalid ? 0 : watched,
    rate: rate ?? 0,
    tags,
    comment: string(row.my_comments).normalize('NFC'),
    issues,
  }
}

export function parseXml(xml: string): Imported {
  if (xml.length > maxBytes) throw Error('tooBig')
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(xml)) throw Error('unsafe')
  let count = 0,
    rows = 0
  for (const m of xml.matchAll(/<([a-zA-Z_][\w.-]*)/g)) {
    if (++count > 480000 || (m[1] === 'anime' && ++rows > maxRows)) throw Error('tooBig')
  }
  const parser = new XMLParser({
    parseTagValue: false,
    trimValues: false,
    maxNestedTags: 8,
    isArray: (_, path) => path === 'myanimelist.anime',
    htmlEntities: true,
  })
  let root
  try {
    if (XMLValidator.validate(xml) !== true) throw Error()
    root = parser.parse(xml)?.myanimelist
  } catch {
    throw Error('badXml')
  }
  if (
    root?.manga !== undefined ||
    (root?.myinfo?.user_export_type && string(root.myinfo.user_export_type) !== '1')
  )
    throw Error('manga')
  if (!Array.isArray(root?.anime) || !root.anime.length) throw Error('empty')
  const anime: Anime[] = []
  const rejected: Imported['rejected'] = []
  const seen = new Set<number>()
  for (const [i, row] of root.anime.entries()) {
    const item = row && parseRow(row)
    if (!item || seen.has(item.id))
      rejected.push({ row: i + 1, reason: item ? 'duplicate' : 'invalidRow' })
    else {
      seen.add(item.id)
      anime.push(item)
    }
  }
  if (!anime.length) throw Error('empty')
  return { anime, rejected }
}

export async function readFile(file: File): Promise<Imported> {
  if (!/\.xml(\.gz)?$/i.test(file.name)) throw Error('extension')
  if (file.size > maxBytes) throw Error('tooBig')
  const gzip = /\.gz$/i.test(file.name)
  if (gzip && typeof DecompressionStream === 'undefined') throw Error('noGzip')
  const reader = (
    gzip ? file.stream().pipeThrough(new DecompressionStream('gzip')) : file.stream()
  ).getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0,
    xml = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel()
        break
      }
      xml += decoder.decode(value, { stream: true })
    }
    if (size <= maxBytes) xml += decoder.decode()
  } catch {
    throw Error(gzip ? 'badGzip' : 'badXml')
  }
  if (size > maxBytes) throw Error('tooBig')
  return parseXml(xml)
}
