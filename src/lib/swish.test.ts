import { describe, it, expect } from 'vitest'
import { buildSwishUrl, formatSwishNumber, normalizeSwishNumber } from './swish'

describe('normalizeSwishNumber', () => {
  it.each(['0701234567', '070-123 45 67', '+46701234567', '+46 70 123 45 67', '0046701234567', '46701234567'])(
    'accepts %s',
    input => expect(normalizeSwishNumber(input)).toBe('46701234567'),
  )

  it.each(['', '08-123 456 78', '070123456', '07012345678', '+4791234567', '070abc4567'])(
    'rejects "%s"',
    input => expect(normalizeSwishNumber(input)).toBeNull(),
  )
})

describe('formatSwishNumber', () => {
  it('formats a stored number for display', () => {
    expect(formatSwishNumber('46701234567')).toBe('070-123 45 67')
  })
})

describe('buildSwishUrl', () => {
  const messageOf = (message: string) =>
    new URL(buildSwishUrl({ number: '46701234567', amount: 1, message })).searchParams.get('msg')

  it('fills in number, amount and message', () => {
    expect(buildSwishUrl({ number: '46701234567', amount: 462.5, message: 'Åre weekend' }))
      .toBe('https://app.swish.nu/1/p/sw/?sw=46701234567&amt=462.50&msg=%C3%85re%20weekend')
  })

  it('replaces characters Swish does not support', () => {
    expect(messageOf('Café & bar – 2026 🎿')).toBe('Cafe bar - 2026')
  })

  it('cuts the message at 50 characters', () => {
    expect(messageOf('x'.repeat(80))).toHaveLength(50)
  })

  it('leaves the message out when nothing is left of it', () => {
    expect(messageOf('🎿')).toBeNull()
  })
})
