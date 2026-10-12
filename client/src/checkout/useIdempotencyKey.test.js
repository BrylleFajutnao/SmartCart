import { act, renderHook } from '@testing-library/react'
import { expect, test } from 'vitest'
import { useIdempotencyKey } from './useIdempotencyKey'

test('one key per cart contents, renewed on demand', () => {
  const { result, rerender } = renderHook(({ signature }) => useIdempotencyKey(signature), {
    initialProps: { signature: '1x2' },
  })
  const first = result.current[0]
  expect(first).toMatch(/^[0-9a-f-]{36}$/)

  rerender({ signature: '1x2' })
  expect(result.current[0]).toBe(first)

  rerender({ signature: '1x3' })
  const second = result.current[0]
  expect(second).not.toBe(first)

  act(() => result.current[1]())
  expect(result.current[0]).not.toBe(second)
})
