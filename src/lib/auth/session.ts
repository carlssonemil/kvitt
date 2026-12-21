import type { neonAuth as libraryNeonAuth } from '@neondatabase/auth/next/server'

export type AuthState = Awaited<ReturnType<typeof libraryNeonAuth>>

export const COOKIE_PREFIX = '__Secure-neon-auth'
const SESSION_COOKIE = `${COOKIE_PREFIX}.session_token`
const DONT_REMEMBER_COOKIE = `${COOKIE_PREFIX}.dont_remember`

function cookiePairs(cookieHeader: string | null): string[] {
  return (cookieHeader ?? '').split(';').map((c) => c.trim())
}

export function extractNeonAuthCookies(cookieHeader: string | null): string {
  return cookiePairs(cookieHeader)
    .filter((c) => c.startsWith(COOKIE_PREFIX))
    .join('; ')
}

export function hasSessionCookie(cookieHeader: string | null): boolean {
  return cookiePairs(cookieHeader).some((c) => c.startsWith(`${SESSION_COOKIE}=`))
}

/**
 * Prepares Neon Auth's Set-Cookie headers for the browser.
 *
 * Neon marks every cookie `Partitioned`, which Safari drops, so the attribute
 * is stripped. Browsers that do support it keep partitioned cookies in a
 * separate jar, and earlier versions of this app stored some there, so a
 * deletion is sent in both forms to clear both.
 */
export function toBrowserCookies(setCookies: string[]): string[] {
  return setCookies.flatMap((cookie) => {
    const stripped = cookie.replace(/;\s*Partitioned/i, '')
    return /;\s*Max-Age=0\s*(;|$)/i.test(cookie) && stripped !== cookie
      ? [stripped, cookie]
      : [stripped]
  })
}

/**
 * Looks up the session. Resolves to a null session only when Neon Auth says
 * there is none, and throws when it couldn't answer (5xx, 429, network), so
 * that an outage is never mistaken for being signed out.
 *
 * Only pass `refresh` where the returned Set-Cookie headers can reach the
 * browser. Neon sends a renewed cookie once, so a renewal whose cookie is lost
 * leaves the browser with the old expiry.
 */
export async function fetchSession(
  cookieHeader: string | null,
  { refresh }: { refresh: boolean },
): Promise<AuthState & { setCookies: string[] }> {
  const url = new URL(`${process.env.NEON_AUTH_BASE_URL}/get-session`)
  if (!refresh) url.searchParams.set('disableRefresh', 'true')

  const response = await fetch(url, {
    headers: { Cookie: extractNeonAuthCookies(cookieHeader) },
    cache: 'no-store',
  })
  if (!response.ok && response.status !== 401) {
    throw new Error(`Neon Auth get-session failed with status ${response.status}`)
  }

  const body = response.ok ? await response.json() : null
  const state: AuthState = body?.session
    ? { session: body.session, user: body.user }
    : { session: null, user: null }
  return { ...state, setCookies: response.headers.getSetCookie() }
}

/**
 * Cookies to send to the browser after a session check. When the session is
 * valid but Neon sent no new cookie, the current one is re-sent with the
 * server's expiry, so a renewal whose response never arrived gets repaired on
 * the next request.
 */
export function sessionCookies(
  cookieHeader: string | null,
  { session, setCookies }: { session: { expiresAt: Date | string } | null; setCookies: string[] },
): string[] {
  const cookies = toBrowserCookies(setCookies)
  if (!session || setCookies.some((c) => c.startsWith(`${SESSION_COOKIE}=`))) return cookies

  const pairs = cookiePairs(cookieHeader)
  if (pairs.some((c) => c.startsWith(`${DONT_REMEMBER_COOKIE}=`))) return cookies

  // Two different tokens means we can't tell which one Neon accepted
  const tokens = new Set(pairs.filter((c) => c.startsWith(`${SESSION_COOKIE}=`)))
  const maxAge = Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000)
  if (tokens.size !== 1 || !(maxAge > 0)) return cookies

  const [token] = tokens
  return [...cookies, `${token}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=None`]
}
