const EMAIL_REGEX = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/
const E164_REGEX = /^\+[1-9]\d{7,14}$/

export function validateEmailAddress(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (trimmed.length > 254 || !EMAIL_REGEX.test(trimmed)) {
    return null
  }
  return trimmed
}

/**
 * Validates and normalizes an international phone number to strict E.164 format (+[country][number]).
 * Rejects numbers without a '+' country code or outside 8-15 digits.
 */
export function normalizeE164Phone(raw: string | null | undefined): string | null {
  if (!raw) return null
  const compact = raw.trim().replace(/[\s()-]+/g, '')
  if (!E164_REGEX.test(compact)) {
    return null
  }
  return compact
}

/**
 * Builds an explicit WhatsApp Web fallback URL for human review when Cloud API is unavailable.
 */
export function buildWhatsAppWebUrl(e164Phone: string, message: string): string {
  const digits = e164Phone.replace(/^\+/, '')
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
}
