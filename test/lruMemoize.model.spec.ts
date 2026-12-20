import { lruMemoize } from 'reselect'
import type { EqualityFn } from 'reselect'

// The array-scan algorithm `lruMemoize` used before keys were compared in
// place: `findIndex` over the entries, `splice` and `unshift` on a hit,
// `unshift` and `pop` on a miss, and a single entry when `maxSize <= 1`.
function modelMemoize(
  func: (...args: unknown[]) => unknown,
  equalityCheck: EqualityFn,
  maxSize: number,
  resultEqualityCheck?: EqualityFn
) {
  const capacity = maxSize > 1 ? maxSize : 1
  let entries: { key: unknown[]; value: unknown }[] = []
  let resultsCount = 0
  const sameKey = (a: unknown[], b: unknown[]) => {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      if (!equalityCheck(a[i], b[i])) return false
    }
    return true
  }

  const memoized = (...args: unknown[]) => {
    const index = entries.findIndex(entry => sameKey(entry.key, args))
    if (index > -1) {
      const entry = entries[index]
      if (index > 0) {
        entries.splice(index, 1)
        entries.unshift(entry)
      }
      return entry.value
    }
    let value = func(...args)
    resultsCount++
    if (resultEqualityCheck) {
      const match = entries.find(entry =>
        resultEqualityCheck(entry.value, value)
      )
      if (match) {
        value = match.value
        resultsCount !== 0 && resultsCount--
      }
    }
    entries.unshift({ key: args, value })
    if (entries.length > capacity) entries.pop()
    return value
  }
  memoized.clearCache = () => {
    entries = []
    resultsCount = 0
  }
  memoized.resultsCount = () => resultsCount
  return memoized
}

function random(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

const VALUES: unknown[] = [0, -0, 1, 'a', undefined, null, {}, {}, [], NaN]

describe('lruMemoize matches the array-scan algorithm', () => {
  const maxSizes = [0, 1, 2, 2.5, 3, 5, Number.NaN]

  for (const maxSize of maxSizes) {
    for (const withResultCheck of [false, true]) {
      test(`maxSize ${maxSize}${withResultCheck ? ' with resultEqualityCheck' : ''}`, () => {
        for (let seed = 1; seed <= 20; seed++) {
          const next = random(seed)
          const pick = () => VALUES[Math.floor(next() * VALUES.length)]
          const log: Record<'actual' | 'model', unknown[]> = {
            actual: [],
            model: []
          }
          const computed = { actual: 0, model: 0 }
          const make = (side: 'actual' | 'model') => {
            const equalityCheck: EqualityFn = (a, b) => {
              log[side].push(a, b)
              return Object.is(a, b) || (a === 0 && b === 0)
            }
            const resultEqualityCheck: EqualityFn | undefined = withResultCheck
              ? (a, b) => {
                  log[side].push('result', a, b)
                  return (a as number) % 3 === (b as number) % 3
                }
              : undefined
            const func = () => ++computed[side]
            return side === 'actual'
              ? lruMemoize(func, {
                  equalityCheck,
                  maxSize,
                  resultEqualityCheck
                })
              : modelMemoize(func, equalityCheck, maxSize, resultEqualityCheck)
          }
          const actual = make('actual')
          const model = make('model')

          for (let call = 0; call < 300; call++) {
            if (next() < 0.02) {
              actual.clearCache()
              model.clearCache()
              continue
            }
            const args = Array.from({ length: Math.floor(next() * 4) }, pick)
            expect((actual as (...a: unknown[]) => unknown)(...args)).toBe(
              model(...args)
            )
            expect(actual.resultsCount()).toBe(model.resultsCount())
          }
          expect(log.actual).toEqual(log.model)
        }
      })
    }
  }

  test('a reentrant call for the same key inside the computation', () => {
    const results = { actual: [] as unknown[], model: [] as unknown[] }

    for (const side of ['actual', 'model'] as const) {
      let depth = 0
      let computed = 0
      const func = (x: unknown) => {
        computed++
        if (depth++ === 0) memoized(x)
        return computed
      }
      const memoized =
        side === 'actual'
          ? (lruMemoize(func, { maxSize: 3 }) as (x: unknown) => unknown)
          : modelMemoize(
              func as (...args: unknown[]) => unknown,
              (a, b) => a === b,
              3
            )
      for (const key of ['a', 'a', 'b', 'a', 'c', 'd', 'a']) {
        results[side].push(memoized(key))
      }
    }

    expect(results.actual).toEqual(results.model)
  })
})
