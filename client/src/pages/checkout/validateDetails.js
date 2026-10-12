const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Delivery details check. Returns { field: message } for every problem (empty object = valid). */
export function validateDetails({ fullName, phone, email, address }) {
  const errors = {}
  if (fullName.trim().length < 2) errors.fullName = 'Enter your full name.'
  const digits = phone.replace(/\D/g, '')
  if (!phone.trim()) errors.phone = 'Enter a phone number for the courier.'
  else if (!/^[+\d\s()-]+$/.test(phone.trim()) || digits.length < 7 || digits.length > 15) {
    errors.phone = 'Enter a valid phone number, e.g. 0917 123 4567.'
  }
  if (!EMAIL_RE.test(email.trim())) errors.email = 'Enter a valid email address.'
  if (address.trim().length < 8) errors.address = 'Enter your street, town and province.'
  return errors
}
