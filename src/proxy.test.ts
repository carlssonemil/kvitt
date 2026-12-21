import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { requestHeaders } = vi.hoisted(() => {
  process.env.NEON_AUTH_BASE_URL = 'https://auth.test/neondb/auth'
  return { requestHeaders: { current: new Headers() } }
})
vi.mock('next/headers', () => ({ headers: async () => requestHeaders.current }))

import { proxy } from './proxy'
import { POST } from './app/api/auth/[...path]/route'
import { neonAuth } from './lib/auth/server'

const NAME = '__Secure-neon-auth.session_token'
const TOKEN = `${NAME}=tok.sig%3D`
const ATTRS = 'Path=/; HttpOnly; Secure; SameSite=None'
const RENEWED = `${TOKEN}; Max-Age=604800; ${ATTRS}; Partitioned`
const DELETED = `${NAME}=; Max-Age=0; ${ATTRS}; Partitioned`
const DAY = 86_400

const fetchMock = vi.fn<typeof fetch>()

function upstream(body: unknown, { status = 200, cookies = [] as string[] } = {}) {
  const headers = new Headers({ 'content-type': 'application/json' })
  for (const c of cookies) headers.append('set-cookie', c)
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status, headers }))
}

const valid = (days = 7) => ({
  session: { token: 'tok', expiresAt: new Date(Date.now() + days * DAY * 1000).toISOString() },
  user: { id: 'u', email: 'me@example.com' },
})
const visit = (path: string, cookie = TOKEN) =>
  proxy(new NextRequest(`https://kvitt.test${path}`, { headers: cookie ? { cookie } : {} }))

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') })
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  fetchMock.mockReset()
  requestHeaders.current = new Headers({ cookie: TOKEN })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('proxy session renewal', () => {
  it.each(['/', '/invite/abc', '/groups', '/profile'])(
    'passes the renewed cookie to the browser without Partitioned on %s',
    async (path) => {
      upstream(valid(), { cookies: [RENEWED] })
      const res = await visit(path)
      expect(res.headers.getSetCookie()).toEqual([`${TOKEN}; Max-Age=604800; ${ATTRS}`])
      expect(res.headers.get('location')).toBeNull()
      expect(String(fetchMock.mock.calls[0][0])).not.toContain('disableRefresh')
    },
  )

  it('repairs the browser expiry when an earlier renewal was lost', async () => {
    upstream(valid(6))
    const res = await visit('/')
    expect(res.headers.getSetCookie()).toEqual([`${TOKEN}; Max-Age=${6 * DAY}; ${ATTRS}`])
  })

  it('does not re-send a cookie when it is ambiguous or not meant to be remembered', async () => {
    upstream(valid())
    expect((await visit('/', `${NAME}=old.sig; ${TOKEN}`)).headers.getSetCookie()).toEqual([])
    upstream(valid())
    const cookie = `${TOKEN}; __Secure-neon-auth.dont_remember=true.sig`
    expect((await visit('/', cookie)).headers.getSetCookie()).toEqual([])
  })
})

describe('proxy signed-out handling', () => {
  it.each([429, 500, 503])('does not sign the user out on a %i', async (status) => {
    upstream({ message: 'unavailable' }, { status })
    const res = await visit('/groups')
    expect(res.headers.get('location')).toBeNull()
    expect(res.headers.getSetCookie()).toEqual([])
  })

  it('does not sign the user out on a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    expect((await visit('/groups')).headers.get('location')).toBeNull()
  })

  it.each([200, 401])('signs out an expired or revoked session (%i)', async (status) => {
    upstream(null, { status, cookies: [DELETED] })
    const res = await visit('/groups')
    expect(res.headers.get('location')).toBe('https://kvitt.test/auth/sign-in')
    expect(res.headers.getSetCookie()).toEqual([`${NAME}=; Max-Age=0; ${ATTRS}`, DELETED])
  })

  it('handles visitors without a session cookie without calling Neon Auth', async () => {
    expect((await visit('/', '')).headers.get('location')).toBeNull()
    expect((await visit('/groups', '')).headers.get('location')).toBe('https://kvitt.test/auth/sign-in')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('skips the session check for static files', async () => {
    await visit('/manifest.webmanifest')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

it('still exchanges the OAuth verifier in place', async () => {
  upstream(valid(), { cookies: [RENEWED] })
  const res = await visit('/groups?neon_auth_session_verifier=v', '__Secure-neon-auth.session_challange=c')
  expect(String(fetchMock.mock.calls[0][0])).toContain('neon_auth_session_verifier=v')
  expect(res.headers.get('location')).toBeNull()
  expect(res.headers.getSetCookie()).toEqual([`${TOKEN}; Max-Age=604800; ${ATTRS}`])
  expect(res.headers.get('x-middleware-request-cookie')).toContain(TOKEN)
})

it('sign-out clears both the plain and the partitioned cookie', async () => {
  upstream({ success: true }, { cookies: [DELETED] })
  const req = new Request('https://kvitt.test/api/auth/sign-out', { method: 'POST', body: '{}', headers: { cookie: TOKEN } })
  const res = await POST(req, { params: Promise.resolve({ path: ['sign-out'] }) })
  expect(res.headers.getSetCookie()).toEqual([`${NAME}=; Max-Age=0; ${ATTRS}`, DELETED])
})

describe('neonAuth in server components', () => {
  it('never triggers a renewal it could not save', async () => {
    upstream(valid())
    expect((await neonAuth()).user?.email).toBe('me@example.com')
    expect(String(fetchMock.mock.calls[0][0])).toContain('disableRefresh=true')
  })

  it('throws on an outage instead of reporting signed out', async () => {
    upstream({ message: 'unavailable' }, { status: 503 })
    await expect(neonAuth()).rejects.toThrow('503')
  })

  it('reports signed out for an expired session or no cookie', async () => {
    upstream(null)
    expect(await neonAuth()).toEqual({ session: null, user: null })
    requestHeaders.current = new Headers()
    expect(await neonAuth()).toEqual({ session: null, user: null })
  })
})
