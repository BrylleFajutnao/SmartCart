const formatters = new Map()

/** The API sends money as integer minor units: formatMoney(99900, 'PHP') -> "₱999.00". */
export function formatMoney(cents, currency = 'PHP') {
  let formatter = formatters.get(currency)
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-PH', { style: 'currency', currency })
    formatters.set(currency, formatter)
  }
  return formatter.format((Number(cents) || 0) / 100)
}
