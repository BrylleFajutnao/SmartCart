import { expect, test } from 'vitest'
import { validateDetails } from './validateDetails'

const valid = {
  fullName: 'Alex Cruz',
  phone: '0917 123 4567',
  email: 'alex.cruz@email.com',
  address: '123 Rizal St, Makati City',
}

test('accepts complete details', () => {
  expect(validateDetails(valid)).toEqual({})
  expect(validateDetails({ ...valid, phone: '+63 (917) 123-4567' })).toEqual({})
})

test('reports every missing field', () => {
  expect(Object.keys(validateDetails({ fullName: ' ', phone: '', email: '', address: '' }))).toEqual([
    'fullName',
    'phone',
    'email',
    'address',
  ])
})

test('rejects phone numbers that are too short, too long or have letters', () => {
  for (const phone of ['12345', '0917 123 4567 8901 23', '0917-CALL-ME']) {
    expect(validateDetails({ ...valid, phone }).phone).toMatch(/valid phone/)
  }
})

test('rejects malformed emails and short addresses', () => {
  expect(validateDetails({ ...valid, email: 'alex@' }).email).toBeDefined()
  expect(validateDetails({ ...valid, address: 'Makati' }).address).toBeDefined()
})
