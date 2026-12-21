import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import {
  COOKIE_PREFIX,
  extractNeonAuthCookies,
  fetchSession,
  hasSessionCookie,
  sessionCookies,
  toBrowserCookies,
} from '@/lib/auth/session'

const NEON_AUTH_BASE_URL = process.env.NEON_AUTH_BASE_URL!
const VERIFIER_PARAM = 'neon_auth_session_verifier'
const CHALLENGE_COOKIE = `${COOKIE_PREFIX}.session_challange`
const PROXY_HEADERS = ['user-agent', 'authorization', 'referer', 'content-type']

/**
 * Exchange the OAuth verifier for a session without using a redirect.
 *
 * The built-in exchangeOAuthToken in @neondatabase/auth sets session cookies
 * on a 3xx redirect response. Safari iOS does not reliably persist cookies
 * from redirect responses, so the session is lost and the user gets bounced
 * back to sign-in.
 *
 * Instead we exchange the verifier, inject the resulting session cookie into
 * the forwarded request headers (so server components see the session), and
 * set the cookie on the outgoing response (so the browser persists it). The
 * client-side Neon Auth adapter already cleans the verifier param from the
 * URL via history.replaceState.
 */
async function exchangeVerifier(request: NextRequest): Promise<NextResponse | null> {
  const challenge = request.cookies.get(CHALLENGE_COOKIE)
  const verifier = request.nextUrl.searchParams.get(VERIFIER_PARAM)
  if (!verifier || !challenge) return null

  // Build the upstream get-session URL with the verifier
  const upstreamURL = new URL(`${NEON_AUTH_BASE_URL}/get-session`)
  upstreamURL.searchParams.set(VERIFIER_PARAM, verifier)

  // Extract neon-auth cookies from the request
  const cookieHeader = request.headers.get('cookie') ?? ''
  const neonCookies = extractNeonAuthCookies(cookieHeader)

  const reqHeaders = new Headers()
  for (const h of PROXY_HEADERS) {
    const v = request.headers.get(h)
    if (v) reqHeaders.set(h, v)
  }
  // Don't fall back to this app's own origin when the client sent none — see
  // the matching comment in the api/auth proxy route for why.
  reqHeaders.set('Origin', request.headers.get('origin') || 'null')
  reqHeaders.set('Cookie', neonCookies)
  reqHeaders.set('X-Neon-Auth-Next-Middleware', 'true')

  const upstream = await fetch(upstreamURL.toString(), {
    method: 'GET',
    headers: reqHeaders,
  })

  if (!upstream.ok) return null

  // Parse new cookie name=value pairs from the upstream Set-Cookie headers
  // and merge them into the forwarded request's Cookie header so that
  // server components (neonAuth / fetchSession) see the fresh session.
  const upstreamSetCookies = upstream.headers.getSetCookie()
  const newCookiePairs = upstreamSetCookies.map((sc) => sc.split(';')[0].trim())
  const mergedCookie = cookieHeader
    ? `${cookieHeader}; ${newCookiePairs.join('; ')}`
    : newCookiePairs.join('; ')

  const forwardedHeaders = new Headers(request.headers)
  forwardedHeaders.set('cookie', mergedCookie)
  forwardedHeaders.set('X-Neon-Auth-Next-Middleware', 'true')

  // Pass through (no redirect) with the session cookie on both the request
  // and the response so the page renders authenticated and the browser
  // persists the cookie for subsequent navigations.
  const response = NextResponse.next({
    request: { headers: forwardedHeaders },
  })

  return withCookies(response, toBrowserCookies(upstreamSetCookies))
}

function withCookies(response: NextResponse, cookies: string[]): NextResponse {
  for (const cookie of cookies) response.headers.append('set-cookie', cookie)
  return response
}

/**
 * Checks the session, renewing it when due, and passes the cookies on to the
 * browser. This is the only place page requests renew the session, since
 * server components can't set cookies.
 */
async function checkSession(request: NextRequest, isProtected: boolean): Promise<NextResponse> {
  const cookieHeader = request.headers.get('cookie')
  const signIn = () => NextResponse.redirect(new URL('/auth/sign-in', request.url))

  if (!hasSessionCookie(cookieHeader)) return isProtected ? signIn() : NextResponse.next()

  let result: Awaited<ReturnType<typeof fetchSession>>
  try {
    result = await fetchSession(cookieHeader, { refresh: true })
  } catch (error) {
    // Unknown is not signed out. Pages check the session themselves, so if
    // Neon Auth is still failing they show the retrying error page.
    console.error('proxy: failed to check session', error)
    return NextResponse.next()
  }

  const response = result.session || !isProtected ? NextResponse.next() : signIn()
  return withCookies(response, sessionCookies(cookieHeader, result))
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isProtected = pathname.startsWith('/groups') || pathname === '/profile'
  const hasVerifier = request.nextUrl.searchParams.has(VERIFIER_PARAM)

  // Handle OAuth verifier exchange ourselves (fixes Safari iOS cookie issue)
  if (hasVerifier) {
    const result = await exchangeVerifier(request)
    if (result) return result
  }

  // Static files such as icons and the manifest don't need a session
  if (!isProtected && /\.\w+$/.test(pathname)) return NextResponse.next()

  return checkSession(request, isProtected)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico|api/).*)'],
}
