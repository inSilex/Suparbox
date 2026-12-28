/**
 * Contact-email obfuscation, per
 * https://spencermortensen.com/articles/email-obfuscation/
 *
 * The address is split in two and each half is protected by a DIFFERENT
 * technique, so a harvester has to break both to recover it:
 *
 *  1. local part  → character-code conversion ("JS Conversion"): stored as
 *                   numeric gibberish, only meaningful once `String.fromCharCode`
 *                   runs in a real browser.
 *  2. domain part → fragment concatenation ("JS Concatenation"): stored as
 *                   chunks that only form an address once joined at runtime.
 *
 * The ENCODING happens at build time (vite.config.ts reads VITE_CONTACT_EMAIL
 * and injects the result as the __CONTACT_EMAIL__ define) so the plaintext
 * never reaches the bundle or the DOM — referencing the env var directly from
 * client code would make Vite inline it verbatim. The footer decodes at
 * runtime via getContactEmail().
 */
export interface EncodedContactEmail {
  /** char codes of the local part (method 1: character-code conversion) */
  local: number[]
  /** chunks of the domain (method 2: fragment concatenation) */
  domain: string[]
}

/** Chunk size for the concatenated domain fragments. Small enough that no
 *  single chunk looks like a full domain to a regex-based harvester. */
const DOMAIN_CHUNK_SIZE = 4

export function encodeContactEmail(email: string): EncodedContactEmail {
  const separator = email.lastIndexOf('@')
  if (separator <= 0 || separator === email.length - 1) {
    throw new Error(`encodeContactEmail: not an email address: ${JSON.stringify(email)}`)
  }
  const local = email.slice(0, separator)
  const domain = email.slice(separator + 1)
  return {
    local: Array.from(local, (char) => char.charCodeAt(0)),
    domain: domain.match(new RegExp(`.{1,${DOMAIN_CHUNK_SIZE}}`, 'g')) ?? [domain],
  }
}

export function decodeContactEmail(encoded: EncodedContactEmail): string {
  const local = encoded.local.map((code) => String.fromCharCode(code)).join('')
  const domain = encoded.domain.join('')
  return `${local}@${domain}`
}

/**
 * The configured contact email, decoded at runtime — or '' when no address
 * is configured (the build injects null then, and the footer omits the link).
 */
export function getContactEmail(): string {
  const encoded = __CONTACT_EMAIL__
  return encoded ? decodeContactEmail(encoded) : ''
}