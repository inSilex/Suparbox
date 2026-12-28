import { describe, it, expect } from 'vitest'
import { encodeContactEmail, decodeContactEmail } from '../contactEmail'

describe('contactEmail obfuscation', () => {
  it('round-trips addresses through encode/decode', () => {
    for (const email of ['hello@suparbox.app', 'a@b.co', 'first.last+tag@sub.domain.org']) {
      expect(decodeContactEmail(encodeContactEmail(email))).toBe(email)
    }
  })

  it('stores the local part as char codes and the domain as fragments', () => {
    const encoded = encodeContactEmail('hello@suparbox.app')
    expect(encoded.local).toEqual('hello'.split('').map((c) => c.charCodeAt(0)))
    expect(encoded.domain).toEqual(['supa', 'rbox', '.app'])
  })

  it('never contains the plaintext address (or domain) contiguously', () => {
    const email = 'hello@suparbox.app'
    const json = JSON.stringify(encodeContactEmail(email))
    expect(json).not.toContain(email)
    expect(json).not.toContain('suparbox.app')
    expect(json).not.toContain('hello')
  })

  it('rejects malformed addresses at build time', () => {
    expect(() => encodeContactEmail('no-at-sign')).toThrow(/not an email address/)
    expect(() => encodeContactEmail('@nodomain.com')).toThrow(/not an email address/)
    expect(() => encodeContactEmail('nohost@')).toThrow(/not an email address/)
  })
})