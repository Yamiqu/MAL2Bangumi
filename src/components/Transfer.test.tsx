import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Transfer } from './Transfer'
import { Language } from '../locales'

it('keeps file parsing indeterminate until a total is known', () => {
  const html = renderToStaticMarkup(<Transfer phase="import" />)
  expect(html).toContain('role="progressbar"')
  expect(html).toContain('正在本地解析文件')
  expect(html).not.toContain('aria-valuenow')
  expect(html).not.toContain('class="readout"')
})

it.each([
  [0, 30, 0],
  [2, 3, 66],
  [999, 1000, 99],
  [30, 30, 100],
])('displays real progress at %i of %i without rounding up', (n, total, percent) => {
  const html = renderToStaticMarkup(
    <Language.Provider value="en">
      <Transfer phase="match" n={n} total={total} title="<example>" />
    </Language.Provider>,
  )
  expect(html).toContain('aria-label="Matching anime"')
  expect(html).toContain(`aria-valuenow="${n}"`)
  expect(html).toContain(`aria-valuemax="${total}"`)
  expect(html).toContain(`class="readout">${percent}<`)
  expect(html).toContain('&lt;example&gt;')
})
