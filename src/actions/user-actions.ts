'use server'

import { neonAuth } from '@/lib/auth/server'
import { sql } from '@/lib/db'
import { ensureUser } from '@/lib/ensure-user'
import { revalidatePath } from 'next/cache'
import { ROUTES } from '@/lib/constants'
import { cookies } from 'next/headers'
import { normalizeSwishNumber } from '@/lib/swish'
import { LOCALE_COOKIE, isValidLocale, type Locale } from '@/i18n/locale'

export async function updateProfile(formData: FormData): Promise<{ error?: string }> {
  const { session, user } = await neonAuth()
  if (!session || !user) return { error: 'Not authenticated' }

  const displayName = (formData.get('display_name') as string)?.trim()
  if (!displayName) return { error: 'Display name is required' }
  if (displayName.length > 100) return { error: 'Display name is too long' }

  try {
    const dbUser = await ensureUser({
      email: user.email ?? '',
      name: user.name ?? null,
      image: user.image ?? null,
    })

    await sql`
      UPDATE users SET display_name = ${displayName} WHERE id = ${dbUser.id}
    `

    revalidatePath(ROUTES.PROFILE)
    return {}
  } catch (err) {
    console.error('updateProfile error:', err)
    return { error: 'Something went wrong. Please try again.' }
  }
}

export async function updateSwishNumber(input: string): Promise<{ error?: string }> {
  const { session, user } = await neonAuth()
  if (!session || !user) return { error: 'Not authenticated' }

  const phone = input.trim() ? normalizeSwishNumber(input) : null
  if (input.trim() && !phone) return { error: 'Invalid phone number' }

  try {
    const dbUser = await ensureUser({
      email: user.email ?? '',
      name: user.name ?? null,
      image: user.image ?? null,
    })

    await sql`UPDATE users SET phone = ${phone} WHERE id = ${dbUser.id}`

    revalidatePath(ROUTES.PROFILE)
    return {}
  } catch (err) {
    console.error('updateSwishNumber error:', err)
    return { error: 'Something went wrong. Please try again.' }
  }
}

export async function deleteAccount(): Promise<{ error?: string }> {
  const { session, user } = await neonAuth()
  if (!session || !user) return { error: 'Not authenticated' }

  try {
    const rows = await sql`
      UPDATE users
      SET display_name = 'Deleted user',
          avatar_url = NULL,
          phone = NULL,
          email = 'deleted-' || id || '@deleted.local',
          deleted_at = now()
      WHERE email = ${user.email ?? ''}
      RETURNING id
    ` as { id: string }[]

    const userId = rows[0]?.id
    if (!userId) return { error: 'Account not found' }

    // Transfer ownership of groups to the oldest remaining real (non-guest) member
    await sql`
      UPDATE groups g
      SET created_by = (
        SELECT gm.user_id FROM group_members gm
        JOIN users u ON u.id = gm.user_id
        WHERE gm.group_id = g.id AND gm.user_id != ${userId} AND u.is_guest = false
        ORDER BY gm.joined_at ASC LIMIT 1
      )
      WHERE g.created_by = ${userId}
      AND EXISTS (
        SELECT 1 FROM group_members gm
        JOIN users u ON u.id = gm.user_id
        WHERE gm.group_id = g.id AND gm.user_id != ${userId} AND u.is_guest = false
      )
    `

    // Delete groups where no real member remains (any leftover guests go with it)
    await sql`
      DELETE FROM groups g
      WHERE g.created_by = ${userId}
      AND NOT EXISTS (
        SELECT 1 FROM group_members gm
        JOIN users u ON u.id = gm.user_id
        WHERE gm.group_id = g.id AND gm.user_id != ${userId} AND u.is_guest = false
      )
    `

    // Remove from all groups
    await sql`DELETE FROM group_members WHERE user_id = ${userId}`

    return {}
  } catch (err) {
    console.error('deleteAccount error:', err)
    return { error: 'Something went wrong. Please try again.' }
  }
}

export async function updateLocale(locale: Locale): Promise<{ error?: string }> {
  if (!isValidLocale(locale)) return { error: 'Invalid locale' }

  const cookieStore = await cookies()
  cookieStore.set(LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  })

  const { session, user } = await neonAuth()
  if (session && user) {
    try {
      await sql`UPDATE users SET locale = ${locale} WHERE email = ${user.email ?? ''}`
    } catch (err) {
      console.error('updateLocale DB error:', err)
    }
  }

  revalidatePath('/', 'layout')
  return {}
}
