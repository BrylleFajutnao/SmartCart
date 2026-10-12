import { describe, expect, test } from 'vitest'
import { formatCardNumber, formatExpiry, luhnValid, validateCard } from './cardFormat'

describe('card input formatting', () => {
  test('groups card digits in fours and drops everything else', () => {
    expect(formatCardNumber('4242424242424242')).toBe('4242 4242 4242 4242')
    expect(formatCardNumber('4242-4242 42')).toBe('4242 4242 42')
    expect(formatCardNumber('4242 ')).toBe('4242')
  })

  test('formats expiry as MM / YY', () => {
    expect(formatExpiry('1')).toBe('1')
    expect(formatExpiry('12')).toBe('12')
    expect(formatExpiry('1230')).toBe('12 / 30')
    expect(formatExpiry('12 / 309')).toBe('12 / 30')
  })
})

describe('card checks', () => {
  test('Luhn check accepts the Stripe test cards and rejects typos', () => {
    expect(luhnValid('4242 4242 4242 4242')).toBe(true)
    expect(luhnValid('4000 0000 0000 0002')).toBe(true)
    expect(luhnValid('4242 4242 4242 4241')).toBe(false)
    expect(luhnValid('4242')).toBe(false)
  })

  const now = new Date(2026, 9, 12)
  const card = { name: 'Alex Cruz', number: '4242 4242 4242 4242', expiry: '12 / 30', cvc: '123' }

  test('a complete card passes', () => {
    expect(validateCard(card, now)).toEqual({})
  })

  test('expiry: month range, expired cards, and the current month still works', () => {
    expect(validateCard({ ...card, expiry: '13 / 30' }, now).expiry).toBe('Check the month.')
    expect(validateCard({ ...card, expiry: '09 / 26' }, now).expiry).toBe('This card has expired.')
    expect(validateCard({ ...card, expiry: '10 / 26' }, now).expiry).toBeUndefined()
    expect(validateCard({ ...card, expiry: '1230' }, now).expiry).toBe('Use MM / YY.')
  })

  test('name and CVC are required', () => {
    expect(validateCard({ ...card, name: '', cvc: '12' }, now)).toEqual({
      name: 'Enter the name on the card.',
      cvc: 'Enter the 3 or 4 digits on the back.',
    })
  })
})
