import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { demo } from '../api/demo'
import { indexPairs } from '../core/matcher'
import { defaults, plans, malId } from '../core/diff'
import { Review } from './Review'

it('paginates 15,000 titles and keeps the cross-page count after deselecting page one', async () => {
  const { source, list } = demo()
  const matches = Array.from({ length: 15000 }, (_, i) => ({
    anime: { ...list.anime[0], id: i + 1, title: 'Title ' + (i + 1), watched: 0 },
    subject: { id: i + 1, name: 'Title ' + (i + 1), name_cn: '', type: 2, eps: 12 },
    candidates: [],
    kind: 'Exact' as const,
  }))
  const session = {
    source,
    me: await source.api.me(new AbortController().signal),
    original: [],
    index: indexPairs([]),
    matches,
  }
  const existing = new Map()
  const rows = plans(matches, existing, defaults, {})
  const exclude = new Set(rows.slice(0, 25).map(malId))
  const selected = rows.filter((p) => p.ready && !exclude.has(malId(p)))
  expect(selected.at(-1)?.match.anime.id).toBe(15000)
  const html = renderToStaticMarkup(
    <Review
      rows={rows}
      session={session}
      options={defaults}
      existing={existing}
      completed={new Set()}
      choices={{}}
      exclude={exclude}
      count={selected.length}
      edit={vi.fn()}
      preview={vi.fn()}
    />,
  )
  expect(html).toContain('1 / 600')
  expect(html).toContain('已选 14975')
  expect(html).toContain('Title 25')
  expect(html).not.toContain('Title 26')
})
