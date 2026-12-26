import { it, expect, vi, afterEach } from 'vitest'
import { Bangumi } from './bangumi'
const signal = new AbortController().signal
const client = () => new Bangumi('test-only', 2, 0)
const collection = { subject_id: 1, rate: 7, ep_status: 3, type: 3, private: true, tags: [] }
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
it('reads all authenticated pages including private items, respecting page limit', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ total: 2, offset: 0, limit: 1, data: [collection] }))
    .mockResolvedValueOnce(
      Response.json({ total: 2, offset: 1, limit: 1, data: [{ ...collection, subject_id: 2 }] }),
    )
  vi.stubGlobal('fetch', fetch)
  expect(await client().collections('name', signal)).toHaveLength(2)
  expect(fetch.mock.calls[1][0]).toBe(
    'https://api.bgm.tv/v0/users/name/collections?subject_type=2&limit=100&offset=1',
  )
  expect(fetch.mock.calls[1][1]).toMatchObject({
    headers: { Authorization: 'Bearer test-only' },
    redirect: 'error',
    credentials: 'omit',
  })
})
it('does not continue with an incomplete or malformed collection', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ total: 10, data: [], limit: 100, offset: 0 })),
  )
  await expect(client().collections('me', signal)).rejects.toThrow('schema')
})
it.each([401, 403, 404])('does not retry %i', async (status) => {
  const fn = vi.fn().mockResolvedValue(new Response(null, { status }))
  vi.stubGlobal('fetch', fn)
  await expect(client().me(signal)).rejects.toThrow(String(status))
  expect(fn).toHaveBeenCalledOnce()
})
it('honors 429 Retry-After and retries transient reads with backoff', async () => {
  vi.useFakeTimers()
  const fn = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '5' } }))
    .mockResolvedValueOnce(new Response(null, { status: 502 }))
    .mockResolvedValueOnce(Response.json({ id: 1, username: 'name' }))
  vi.stubGlobal('fetch', fn)
  const result = client().me(signal)
  await vi.advanceTimersByTimeAsync(4999)
  expect(fn).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(1501)
  expect((await result).id).toBe(1)
  expect(fn).toHaveBeenCalledTimes(3)
})
it('can abort a retry without another request', async () => {
  const controller = new AbortController()
  const fn = vi.fn().mockResolvedValue(new Response(null, { status: 429 }))
  vi.stubGlobal('fetch', fn)
  const result = client().me(controller.signal)
  await new Promise((resolve) => setTimeout(resolve, 5))
  controller.abort()
  await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  expect(fn).toHaveBeenCalledOnce()
})
it('uses the official payloads, accepts 202/204 and never replays uncertain writes', async () => {
  const fn = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 202 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
  vi.stubGlobal('fetch', fn)
  const api = client()
  await api.save(1, { type: 2 }, true, signal)
  await api.watch(1, [10, 12], signal)
  await expect(api.save(1, { rate: 9 }, false, signal)).rejects.toThrow('server')
  expect(fn.mock.calls.map(([, opt]) => [opt.method, JSON.parse(opt.body)])).toEqual([
    ['POST', { type: 2 }],
    ['PATCH', { episode_id: [10, 12], type: 2 }],
    ['PATCH', { rate: 9 }],
  ])
  expect(JSON.stringify(api)).not.toContain('test-only')
})
it('allows a zero-result title search to fall through to another language', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ data: null, total: 0 })))
  expect(await client().search('No results', signal)).toEqual([])
})

it('does not automatically replay a timed out write', async () => {
  const timeout = new AbortController()
  const timer = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
  const send = vi.fn(async () => {
    timeout.abort()
    throw timeout.signal.reason
  })
  vi.stubGlobal('fetch', send)
  try {
    await expect(client().save(1, { rate: 7 }, false, signal)).rejects.toThrow('timeout')
    expect(send).toHaveBeenCalledOnce()
  } finally {
    timer.mockRestore()
  }
})
