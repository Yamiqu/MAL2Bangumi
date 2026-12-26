import { test, expect, type Page } from '@playwright/test'

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  )
}
test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort(),
  )
  await page.goto('/')
})

for (const width of [360, 390, 768, 1280, 1440, 1920]) {
  test('demo across batches at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const external: string[] = []
    page.on('request', (request) => {
      if (new URL(request.url()).hostname !== '127.0.0.1') external.push(request.url())
    })
    await page.evaluate(() => {
      for (const key of ['getItem', 'setItem', 'removeItem'] as const) {
        const original = Storage.prototype[key]
        Object.defineProperty(Storage.prototype, key, {
          value: function (k: string, v: string) {
            if (k.startsWith('mal2bgm:manual:')) document.body.dataset.manual = 'accessed'
            return original.call(this, k, v)
          },
        })
      }
    })
    await fits(page)
    if (width === 390 || width === 1440)
      await expect(page).toHaveScreenshot('home-' + width + '.png', { fullPage: true })
    await button(page, /试用示例/).click()
    await expect(button(page, /准备写入 265/)).toBeVisible()
    await expect(button(page, /待核对 15/)).toBeVisible()
    await expect(button(page, /无需改动 20/)).toBeVisible()
    await fits(page)
    if (width === 1440) await expect(page).toHaveScreenshot('review.png', { fullPage: true })
    await button(page, '预览写入内容').click()
    await fits(page)
    if (width === 390) await expect(page).toHaveScreenshot('preview-mobile.png', { fullPage: true })
    await button(page, '模拟写入 265 部').click()
    await expect(button(page, /继续核对剩余作品 · 15/)).toBeVisible()
    if (width === 1440) await expect(page).toHaveScreenshot('result.png', { fullPage: true })
    await button(page, /继续核对剩余作品/).click()
    await expect(button(page, /准备写入 0/)).toBeVisible()
    await button(page, /星轨列车/)
      .first()
      .click()
    await fits(page)
    await button(page, '保存并下一部').click()
    await button(page, '仅本次使用').first().click()
    await button(page, '保存并下一部').click()
    await button(page, '全选未看').click()
    await button(page, '应用选集').click()
    if (width <= 900) await button(page, '列表').click()
    await expect(button(page, /准备写入 3/)).toBeVisible()
    await button(page, '预览写入内容').click()
    await button(page, '模拟写入 3 部').click()
    await expect(page.getByRole('heading', { name: /268/ })).toBeVisible()
    await fits(page)
    expect(external).toEqual([])
    expect(await page.locator('body').getAttribute('data-manual')).toBeNull()
  })
}
test('light English settings, selection scope and undo', async ({ page }) => {
  await button(page, '设置').click()
  await button(page, '外观').click()
  await page.getByLabel('语言').selectOption('en')
  await page.keyboard.press('Escape')
  await expect(page).toHaveScreenshot('dawn.png', { fullPage: true })
  await button(page, /Try a demo/).click()
  await button(page, /Ready 265/).click()
  await button(page, 'Select page 25').click()
  await page.getByLabel('Action').selectOption('0')
  await button(page, 'Apply · 25').click()
  await expect(page.locator('.dock')).toContainText('Selected 240')
  await button(page, 'Undo bulk action').click()
  await expect(page.locator('.dock')).toContainText('Selected 265')
  await page.getByRole('searchbox').fill('10016')
  await expect(page.locator('.dock')).toContainText('Outside filter 265')
})

test('mock import, replacement error, stale write, refresh and confirmation', async ({ page }) => {
  const methods: string[] = []
  let changed = false
  const title = 'A'.repeat(500)
  await page.route('**/data/mapping.json', (route) => route.fulfill({ json: [[1, 11]] }))
  await page.route('https://api.bgm.tv/**', (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname
    methods.push(req.method())
    const respond = (json: unknown) =>
      route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': '*' } })
    if (path === '/v0/me') return respond({ id: 1, username: 'mock' })
    if (path.endsWith('/collections')) return respond({ total: 0, offset: 0, limit: 100, data: null })
    if (path.endsWith('/subjects/11')) return respond({ id: 11, type: 2, name: title, eps: 12 })
    if (req.method() === 'GET' && path.endsWith('/collections/11')) {
      changed = true
      return respond({ subject_id: 11, type: 3, rate: 5, tags: [], private: true, ep_status: 0 })
    }
    if (req.method() === 'PATCH' && path.endsWith('/collections/11')) {
      expect(req.postDataJSON()).toEqual({ type: 2, rate: 9 })
      return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } })
    }
    return route.abort()
  })
  await page.setViewportSize({ width: 360, height: 820 })
  const file = page.locator('input[type=file]')
  const xml =
    '<myanimelist><anime><series_animedb_id>1</series_animedb_id><series_title>' +
    title +
    '</series_title><my_watched_episodes>0</my_watched_episodes><my_status>Completed</my_status><my_score>9</my_score></anime></myanimelist>'
  await file.setInputFiles({ name: 'valid.xml', mimeType: 'text/xml', buffer: Buffer.from(xml) })
  await expect(page.getByLabel('Bangumi Access Token')).toBeFocused()
  await file.setInputFiles({
    name: 'bad.xml',
    mimeType: 'text/xml',
    buffer: Buffer.from('<myanimelist><manga>1</manga></myanimelist>'),
  })
  await expect(page.getByRole('alert')).toContainText('Anime List')
  await expect(page.getByText(/valid.xml/)).toBeVisible()
  await page.getByLabel('Bangumi Access Token').fill('mock-only')
  await button(page, '读取收藏并匹配').click()
  await button(page, '预览写入内容').click()
  expect(methods).toEqual(['GET', 'GET', 'GET'])
  await button(page, '确认写入 1 部').click()
  await button(page, /重新读取并核对/).click()
  expect(changed).toBeTruthy()
  expect(methods.every((m) => m === 'GET')).toBeTruthy()
  await page.locator('.titles button').first().click()
  await fits(page)
  await page.getByRole('radio', { name: '采用 MAL' }).last().check()
  await button(page, '保存并下一部').click()
  await button(page, '预览写入内容').click()
  await button(page, '确认写入 1 部').click()
  await expect(page.getByRole('heading', { name: /成功迁移 1/ })).toBeVisible()
  expect(methods.filter((m) => m === 'PATCH')).toHaveLength(1)
})

test('rechecks a partial write and retries only the remaining episode', async ({ page }) => {
  const saved: unknown[] = []
  const watched: number[][] = []
  const headers = { 'Access-Control-Allow-Origin': '*' }
  await page.route('**/data/mapping.json', (route) => route.fulfill({ json: [[1, 11]] }))
  await page.route('https://api.bgm.tv/**', (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const respond = (json: unknown) => route.fulfill({ json, headers })
    if (path === '/v0/me') return respond({ id: 1, username: 'mock' })
    if (path.endsWith('/collections')) return respond({ offset: 0, total: 0, limit: 100, data: [] })
    if (path.endsWith('/subjects/11')) return respond({ id: 11, type: 2, name: 'Transit', eps: 2 })
    if (path.endsWith('/collections/11/episodes')) {
      if (req.method() === 'PATCH') {
        watched.push(req.postDataJSON().episode_id)
        return route.fulfill({ status: watched.length === 1 ? 503 : 204, headers })
      }
      const data = [1, 2].map((sort) => ({
        type: watched.length && sort === 1 ? 2 : 0,
        episode: { id: 100 + sort, type: 0, sort },
      }))
      return respond({ offset: 0, total: data.length, limit: 1000, data })
    }
    if (path.endsWith('/collections/11')) {
      if (req.method() !== 'GET') {
        saved.push(req.postDataJSON())
        return route.fulfill({ status: 204, headers })
      }
      if (!saved.length) return route.fulfill({ status: 404, headers })
      return respond({ subject_id: 11, type: 2, rate: 9, tags: [], private: false, ep_status: 1 })
    }
    return route.abort()
  })
  const xml =
    '<myanimelist><anime><series_animedb_id>1</series_animedb_id><series_title>Transit</series_title><series_episodes>2</series_episodes><my_watched_episodes>2</my_watched_episodes><my_status>Completed</my_status><my_score>9</my_score></anime></myanimelist>'
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'sample.xml', mimeType: 'text/xml', buffer: Buffer.from(xml) })
  await page.getByLabel('Bangumi Access Token').fill('mock-only')
  await button(page, '读取收藏并匹配').click()
  await button(page, '预览写入内容').click()
  expect(saved).toEqual([])
  expect(watched).toEqual([])
  await button(page, '确认写入 1 部').click()
  await button(page, /继续未完成的写入/).click()
  await expect(button(page, /1\s*补标集数/)).toBeVisible()
  await expect(button(page, /0\s*评分/)).toBeDisabled()
  expect(watched).toEqual([[101, 102]])
  await button(page, '确认写入 1 部').click()
  await expect(page.getByRole('heading', { name: /成功迁移 1/ })).toBeVisible()
  expect(saved).toEqual([{ type: 2, rate: 9 }])
  await page.getByText('查看累计详情').click()
  await expect(page.locator('details')).toContainText('观看进度 +2')
  expect(watched).toEqual([[101, 102], [102]])
})
