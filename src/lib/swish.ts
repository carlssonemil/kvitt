export const SWISH_CURRENCY = 'SEK'

const MAX_MESSAGE_LENGTH = 50

/** Returns a Swedish mobile number as Swish wants it (46701234567), or null if it isn't one. */
export function normalizeSwishNumber(input: string): string | null {
  const digits = input
    .replace(/[\s()-]/g, '')
    .replace(/^(?:\+|00)/, '')
    .replace(/^0/, '46')
  return /^467\d{8}$/.test(digits) ? digits : null
}

/** Formats a stored number for display: 46701234567 -> 070-123 45 67 */
export function formatSwishNumber(number: string): string {
  return number.replace(/^46(\d{2})(\d{3})(\d{2})(\d{2})$/, '0$1-$2 $3 $4')
}

// Swish rejects the whole link if the message has a character it doesn't support
function sanitizeMessage(message: string): string {
  return message
    .normalize('NFC')
    .replace(/[–—]/g, '-')
    .replace(/[^a-zåäö0-9 !?(),.:;-]/gi, char => char.normalize('NFD').replace(/[^a-z]/gi, ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MESSAGE_LENGTH)
    .trim()
}

/** Link that opens the Swish app with the payment filled in. */
export function buildSwishUrl({ number, amount, message }: { number: string; amount: number; message: string }): string {
  const url = `https://app.swish.nu/1/p/sw/?sw=${number}&amt=${amount.toFixed(2)}`
  const text = sanitizeMessage(message)
  return text ? `${url}&msg=${encodeURIComponent(text)}` : url
}
