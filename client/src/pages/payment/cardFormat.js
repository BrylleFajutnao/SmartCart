/** Card form helpers for the Stripe sandbox stand-in (C2 swaps the inputs for Stripe Elements). */

export const formatCardNumber = (value) =>
  value
    .replace(/\D/g, '')
    .slice(0, 19)
    .replace(/(\d{4})(?=\d)/g, '$1 ')

export function formatExpiry(value) {
  const digits = value.replace(/\D/g, '').slice(0, 4)
  return digits.length > 2 ? `${digits.slice(0, 2)} / ${digits.slice(2)}` : digits
}

export function luhnValid(number) {
  const digits = number.replace(/\D/g, '')
  if (digits.length < 13 || digits.length > 19) return false
  let sum = 0
  for (let i = 0; i < digits.length; i += 1) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 === 0
}

/** { field: message } for every problem in the card form. */
export function validateCard({ name, number, expiry, cvc }, now = new Date()) {
  const errors = {}
  if (name.trim().length < 2) errors.name = 'Enter the name on the card.'
  if (!luhnValid(number)) errors.number = 'Enter a valid card number.'
  const match = /^(\d{2}) \/ (\d{2})$/.exec(expiry)
  if (!match) errors.expiry = 'Use MM / YY.'
  else {
    const month = Number(match[1])
    const year = 2000 + Number(match[2])
    const lastDay = new Date(year, month, 0, 23, 59, 59)
    if (month < 1 || month > 12) errors.expiry = 'Check the month.'
    else if (lastDay < now) errors.expiry = 'This card has expired.'
  }
  if (!/^\d{3,4}$/.test(cvc)) errors.cvc = 'Enter the 3 or 4 digits on the back.'
  return errors
}
