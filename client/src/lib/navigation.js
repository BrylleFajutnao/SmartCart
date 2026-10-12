/** Only follow same-site paths after login ("/checkout"), never "//evil.com" or full URLs. */
export function safeNext(value, fallback = '/') {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : fallback
}
