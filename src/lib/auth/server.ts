import { headers } from 'next/headers'
import { fetchSession, hasSessionCookie, type AuthState } from './session'

/**
 * Read-only session lookup for server components and actions. Replaces the
 * library's neonAuth(), which renews the session during render, where Next
 * can't set the renewed cookie. src/proxy.ts does the renewing.
 */
export async function neonAuth(): Promise<AuthState> {
  const cookieHeader = (await headers()).get('cookie')
  if (!hasSessionCookie(cookieHeader)) return { session: null, user: null }

  const { session, user } = await fetchSession(cookieHeader, { refresh: false })
  return session ? { session, user } : { session: null, user: null }
}
