import { describe, it, expect } from 'vitest'
import { gzipSync } from 'node:zlib'
import { parseXml, readFile } from './parser'

const row = (
  status = 'Watching',
  extra = '',
  id = 1,
) => `<anime><series_animedb_id>${id}</series_animedb_id>
<series_title><![CDATA[カウボーイ & <x> 😊]]></series_title><my_status>${status}</my_status>
<series_episodes>26</series_episodes><my_watched_episodes>3</my_watched_episodes>${extra}</anime>`
const wrap = (text: string) =>
  '<myanimelist><myinfo><user_export_type>1</user_export_type></myinfo>' + text + '</myanimelist>'
describe('MAL export', () => {
  it.each(
    ['Plan to Watch', 'Completed', 'Watching', 'On-Hold', 'Dropped'].map((s, i) => [s, i + 1] as const),
  )('maps %s', (s, type) => {
    const result = parseXml(
      wrap(
        row(
          s,
          '<my_score>0</my_score><my_comments>Tom &amp; Jerry &#33;</my_comments><my_tags><![CDATA[one, two, one]]></my_tags>',
        ),
      ),
    )
    expect(result.anime[0]).toMatchObject({
      type,
      title: 'カウボーイ & <x> 😊',
      comment: 'Tom & Jerry !',
      tags: ['one', 'two'],
      rate: 0,
      watched: 3,
    })
  })
  it('rejects duplicates, malformed rows, impossible progress and invalid ratings', () => {
    const { anime, rejected } = parseXml(
      wrap(
        row('Completed', '<my_score>12</my_score>').replace('>3<', '>30<') +
          row() +
          row('Unknown', '', 2) +
          row('Watching', '', 0),
      ),
    )
    expect(anime[0]).toMatchObject({ watched: 0, rate: 0, issues: ['invalidRate', 'invalidProgress'] })
    expect(rejected.map((r) => r.reason)).toEqual(['duplicate', 'invalidRow', 'invalidRow'])
  })
  it.each([
    '<bad>',
    '<!DOCTYPE a><a/>',
    '<myanimelist><manga/></myanimelist>',
    wrap(''),
    wrap('<a>'.repeat(14) + row() + '</a>'.repeat(14)),
  ])('rejects unsafe or malformed input', (xml) => expect(() => parseXml(xml)).toThrow())
  it('handles XML.GZ and rejects invalid uploads', async () => {
    const xml = wrap(row())
    const zip = (text: string) => new File([new Uint8Array(gzipSync(text))], 'list.XML.GZ')
    expect(await readFile(zip(xml))).toEqual(parseXml(xml))
    await expect(readFile(new File([xml], 'wrong.txt'))).rejects.toThrow('extension')
    await expect(readFile(new File(['garbage'], 'bad.xml.gz'))).rejects.toThrow('badGzip')
    await expect(readFile(zip('a'.repeat(21 * 1024 * 1024)))).rejects.toThrow('tooBig')
  })
})

it('imports 15,000 records and enforces the row limit', () => {
  const rows = Array.from({ length: 15000 }, (_, i) => row('Completed', '', i + 1)).join('')
  expect(parseXml(wrap(rows)).anime).toHaveLength(15000)
  expect(() => parseXml(wrap(rows + row()))).toThrow('tooBig')
}, 20000)
