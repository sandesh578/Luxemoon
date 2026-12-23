/**
 * Nepal-specific phone normalization and formatting utilities.
 */

const NEPAL_MOBILE_REGEX = /^(98|97|96)\d{8}$/;

/**
 * Strip non-digit characters and normalize leading +977 / 977 / 0 prefixes
 * into a canonical 10-digit Nepal mobile number where applicable.
 */
export function normalizeNepalPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('9770') && digits.length === 14) {
    return digits.slice(4);
  }
  if (digits.startsWith('977') && digits.length === 13) {
    return digits.slice(3);
  }
  if (digits.startsWith('0') && digits.length === 11) {
    return digits.slice(1);
  }
  return digits;
}

/**
 * Check whether the normalized phone is a valid 10-digit Nepal mobile number
 * (98xxxxxxxx, 97xxxxxxxx, or 96xxxxxxxx).
 */
export function isValidNepalMobile(raw: string): boolean {
  return NEPAL_MOBILE_REGEX.test(normalizeNepalPhone(raw));
}

/**
 * Convert a Nepal phone number into an international WhatsApp digit string
 * (e.g. `97798XXXXXXXX`) suitable for `https://wa.me/<digits>`.
 */
export function toWhatsAppPhone(raw: string | null | undefined, fallback = '9779800000000'): string {
  if (!raw) return fallback;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return fallback;
  if (digits.startsWith('977') && digits.length >= 13) {
    return digits;
  }
  const normalized = normalizeNepalPhone(digits);
  if (normalized.length === 10) {
    return `977${normalized}`;
  }
  return digits;
}
