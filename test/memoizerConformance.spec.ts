import type { EqualityFn } from 'reselect'
import { lruMemoize, setGlobalDevModeChecks, weakMapMemoize } from 'reselect'

/**
 * Conformance suite for memoizers.
 *
 * Every memoizer in `MEMOIZERS` runs the same behavior tests (hits, misses,
 * arity, errors, `resultEqualityCheck`, `clearCache`, `resetResultsCount`,
 * `maxSize` bounds) and the same work-count tests. To add a memoizer, add one
 * entry to `MEMOIZERS`: how to create it, what it keeps by default, the exact
 * work it does per call, and the known gaps it fails, each with a reason.
 *
 * A known gap runs as `test.fails`, so the suite fails as soon as a memoizer
 * closes the gap and the entry has to be updated.
 *
 * Work is counted from the outside: `Map` and `WeakMap` are replaced with
 * counting subclasses while the suite runs, and memoizers that take an
 * `equalityCheck` get a counting one. Nothing here depends on other test
 * files, so the suite can be copied between branches as is.
 */

type AnyFn = (...args: unknown[]) => unknown

interface Memoized {
  (...args: unknown[]): unknown
  clearCache: () => void
  resultsCount: () => number
  resetResultsCount: () => void
}

interface ConformanceOptions {
  maxSize?: number
  resultEqualityCheck?: EqualityFn
}

interface Work {
  /** `Map.get` / `WeakMap.get` calls. */
  visits: number
  /** `Map.set` / `WeakMap.set` calls. */
  nodes: number
  /** `Map` and `WeakMap` instances constructed. */
  maps: number
  /** Calls to the counting `equalityCheck`. */
  comparisons: number
}

/**
 * Calls are made with `arity` arguments: one object, then primitives
 * `1, 2, ...`. `missFirst` replaces the object, `missLast` changes the last
 * argument (the object again when `arity` is 1). Each case starts from a
 * memoizer that has seen exactly the previous call.
 */
interface ExpectedWork {
  hit: (arity: number) => Work
  missFirst: (arity: number) => Work
  missLast: (arity: number) => Work
}

type Gap =
  | 'perKeyResultEquality'
  | 'maxSizeBound'
  | 'maxSizeObjectOnly'
  | 'maxSizeRecent'

interface MemoizerEntry {
  name: string
  create: (func: AnyFn, options: ConformanceOptions) => Memoized
  /** How many distinct tuples stay cached with no `maxSize` option. */
  defaultCapacity: number
  /**
   * How many of the most recent distinct tuples are guaranteed to hit with
   * `maxSize` set.
   */
  guaranteedRecent: (maxSize: number) => number
  /** Whether object arguments can be garbage collected while cached. */
  holdsObjectsWeakly: boolean
  work: ExpectedWork
  knownGaps: Partial<Record<Gap, string>>
}

const counts: Work = { visits: 0, nodes: 0, maps: 0, comparisons: 0 }
let counting = false

const resetCounts = () => {
  counts.visits = 0
  counts.nodes = 0
  counts.maps = 0
  counts.comparisons = 0
}

const work = (partial: Partial<Work>): Work => ({
  visits: 0,
  nodes: 0,
  maps: 0,
  comparisons: 0,
  ...partial
})

const countingEquality = (a: unknown, b: unknown) => {
  if (counting) counts.comparisons++
  return a === b
}

const OriginalMap = globalThis.Map
const OriginalWeakMap = globalThis.WeakMap

class CountingMap<K, V> extends OriginalMap<K, V> {
  constructor(entries?: readonly (readonly [K, V])[] | null) {
    super(entries)
    if (counting) counts.maps++
  }
  get(key: K) {
    if (counting) counts.visits++
    return super.get(key)
  }
  set(key: K, value: V) {
    if (counting) counts.nodes++
    return super.set(key, value)
  }
}

class CountingWeakMap<K extends WeakKey, V> extends OriginalWeakMap<K, V> {
  constructor(entries?: readonly (readonly [K, V])[] | null) {
    super(entries)
    if (counting) counts.maps++
  }
  get(key: K) {
    if (counting) counts.visits++
    return super.get(key)
  }
  set(key: K, value: V) {
    if (counting) counts.nodes++
    return super.set(key, value)
  }
}

/** Counts only the work done inside `memoized`, not in the test. */
const countCall = (memoized: Memoized, args: unknown[]) => {
  counting = true
  try {
    return memoized(...args)
  } finally {
    counting = false
  }
}

export const MEMOIZERS: MemoizerEntry[] = [
  {
    name: 'weakMapMemoize',
    create: (func, options) =>
      weakMapMemoize(func, options) as unknown as Memoized,
    defaultCapacity: Infinity,
    guaranteedRecent: maxSize => maxSize,
    holdsObjectsWeakly: true,
    work: {
      hit: arity => work({ visits: arity }),
      // A new first argument builds a new branch: one node per argument and
      // one `Map` per primitive level below it.
      missFirst: arity =>
        work({ visits: arity, nodes: arity, maps: arity - 1 }),
      missLast: arity => work({ visits: arity, nodes: 1 })
    },
    knownGaps: {
      perKeyResultEquality:
        'compares only against the same key under the previous first argument, not against every cached result',
      maxSizeBound:
        'generations flip after maxSize tuples, so up to 2 * maxSize results are kept',
      maxSizeObjectOnly:
        'object-only tuples count toward maxSize, but as with primitive tuples up to 2 * maxSize results are kept'
    }
  },
  {
    name: 'lruMemoize',
    create: (func, options) =>
      lruMemoize(func, {
        ...options,
        equalityCheck: countingEquality
      }) as unknown as Memoized,
    defaultCapacity: 1,
    guaranteedRecent: maxSize => maxSize,
    holdsObjectsWeakly: false,
    work: {
      hit: arity => work({ comparisons: arity }),
      // A cache of size 1: the first argument fails the comparison at once.
      missFirst: () => work({ comparisons: 1 }),
      missLast: arity => work({ comparisons: arity })
    },
    knownGaps: {}
  }
]

const argsFor = (arity: number, object: object = {}): unknown[] => [
  object,
  ...Array.from({ length: arity - 1 }, (_, i) => i + 1)
]

const gc = globalThis.gc as
  | ((options: { type: 'major'; execution: 'async' }) => void | Promise<void>)
  | undefined

const collect = async () => {
  if (!gc) throw new Error('requires --expose-gc')
  for (let i = 0; i < 4; i++) {
    await gc({ type: 'major', execution: 'async' })
  }
}

const countLive = async (refs: WeakRef<object>[]) => {
  await collect()
  return refs.filter(ref => ref.deref() !== undefined).length
}

beforeAll(() => {
  setGlobalDevModeChecks({ cacheSizeCheck: 'never' })
  globalThis.Map = CountingMap as unknown as MapConstructor
  globalThis.WeakMap = CountingWeakMap as unknown as WeakMapConstructor
})

afterAll(() => {
  globalThis.Map = OriginalMap
  globalThis.WeakMap = OriginalWeakMap
  setGlobalDevModeChecks({ cacheSizeCheck: 'once' })
})

beforeEach(resetCounts)

describe.each(MEMOIZERS)('$name conformance', entry => {
  const gapTest = (gap: Gap, name: string, fn: () => void | Promise<void>) => {
    const reason = entry.knownGaps[gap]
    if (reason) test.fails(`${name} (known gap: ${reason})`, fn)
    else test(name, fn)
  }

  const spyMemoized = (options: ConformanceOptions = {}) => {
    const func = vi.fn((...args: unknown[]) => ({ args }))
    return { func, memoized: entry.create(func, options) }
  }

  describe('behavior', () => {
    test('returns the cached result for the same arguments', () => {
      const { func, memoized } = spyMemoized()
      const args = argsFor(3)
      const first = memoized(...args)
      expect(memoized(...args)).toBe(first)
      expect(memoized(...args)).toBe(first)
      expect(func).toHaveBeenCalledTimes(1)
      expect(memoized.resultsCount()).toBe(1)
    })

    test.each([0, 1, 2])('recomputes when argument %i changes', position => {
      const { func, memoized } = spyMemoized()
      const args = [{}, 1, 'a']
      const first = memoized(...args)
      const changed = args.slice()
      changed[position] = position === 0 ? {} : position === 1 ? 2 : 'b'
      expect(memoized(...changed)).not.toBe(first)
      expect(func).toHaveBeenCalledTimes(2)
      expect(memoized.resultsCount()).toBe(2)
    })

    test('compares objects by reference', () => {
      const { func, memoized } = spyMemoized()
      memoized({ a: 1 })
      memoized({ a: 1 })
      expect(func).toHaveBeenCalledTimes(2)
    })

    test('distinguishes primitives of different types', () => {
      const { func, memoized } = spyMemoized()
      memoized(1)
      memoized('1')
      expect(func).toHaveBeenCalledTimes(2)
    })

    test('treats a different number of arguments as a different call', () => {
      const { func, memoized } = spyMemoized()
      const object = {}
      memoized(object)
      memoized(object, undefined)
      expect(func).toHaveBeenCalledTimes(2)
    })

    test('caches a call with no arguments', () => {
      const { func, memoized } = spyMemoized()
      const first = memoized()
      expect(memoized()).toBe(first)
      expect(func).toHaveBeenCalledTimes(1)
    })

    test('passes the arguments through unchanged', () => {
      const { func, memoized } = spyMemoized()
      const args = argsFor(4)
      memoized(...args)
      expect(func).toHaveBeenCalledWith(...args)
    })

    test('does not cache a call that throws', () => {
      let shouldThrow = true
      const func = vi.fn((value: unknown) => {
        if (shouldThrow) throw new Error('boom')
        return { value }
      })
      const memoized = entry.create(func as AnyFn, {})
      const object = {}
      expect(() => memoized(object, 1)).toThrow('boom')
      expect(memoized.resultsCount()).toBe(0)
      shouldThrow = false
      const result = memoized(object, 1)
      expect(memoized(object, 1)).toBe(result)
      expect(func).toHaveBeenCalledTimes(2)
      expect(memoized.resultsCount()).toBe(1)
    })

    test('clearCache drops cached results and resets the results count', () => {
      const { func, memoized } = spyMemoized()
      const args = argsFor(2)
      const first = memoized(...args)
      memoized.clearCache()
      expect(memoized.resultsCount()).toBe(0)
      expect(memoized(...args)).not.toBe(first)
      expect(func).toHaveBeenCalledTimes(2)
      expect(memoized.resultsCount()).toBe(1)
    })

    test('resetResultsCount keeps cached results', () => {
      const { func, memoized } = spyMemoized()
      const args = argsFor(2)
      const first = memoized(...args)
      memoized.resetResultsCount()
      expect(memoized.resultsCount()).toBe(0)
      expect(memoized(...args)).toBe(first)
      expect(memoized.resultsCount()).toBe(0)
      expect(func).toHaveBeenCalledTimes(1)
    })

    test('keeps defaultCapacity distinct tuples with no maxSize', () => {
      const { func, memoized } = spyMemoized()
      const tuples = 20
      const object = {}
      for (let i = 0; i < tuples; i++) memoized(object, i)
      const kept = Math.min(tuples, entry.defaultCapacity)
      for (let i = tuples - kept; i < tuples; i++) memoized(object, i)
      expect(func).toHaveBeenCalledTimes(tuples)
    })
  })

  describe('resultEqualityCheck', () => {
    const compareResults = { resultEqualityCheck: Object.is }

    test('counts the first NaN even without a previous result', () => {
      const memoized = entry.create(() => NaN, compareResults)
      expect(memoized('a')).toBeNaN()
      expect(memoized.resultsCount()).toBe(1)
      memoized('b')
      expect(memoized.resultsCount()).toBe(1)
    })

    test('counts each NaN when the comparison returns false', () => {
      const memoized = entry.create(() => NaN, {
        resultEqualityCheck: (a, b) => a === b
      })
      memoized('a')
      memoized('b')
      expect(memoized.resultsCount()).toBe(2)
    })

    test('counts equal primitives once across different keys', () => {
      const memoized = entry.create(() => 42, compareResults)
      memoized('a')
      memoized('b')
      expect(memoized.resultsCount()).toBe(1)
    })

    test('counts the same reference once across different keys', () => {
      const result = {}
      const memoized = entry.create(() => result, compareResults)
      expect(memoized('a')).toBe(memoized('b'))
      expect(memoized.resultsCount()).toBe(1)
    })

    test('counts equal primitives once with a stable first argument', () => {
      const memoized = entry.create(() => 42, compareResults)
      memoized('state', 'a')
      memoized('state', 'b')
      expect(memoized.resultsCount()).toBe(1)
    })

    test('keeps the count at zero when the comparison resets it', () => {
      const memoized = entry.create(() => 42, {
        resultEqualityCheck: (a, b) => {
          memoized.resetResultsCount()
          return Object.is(a, b)
        }
      })
      memoized('a')
      memoized('b')
      expect(memoized.resultsCount()).toBe(0)
    })

    const byValue = (a: unknown, b: unknown) =>
      (a as { value: number }).value === (b as { value: number }).value
    const create = (maxSize?: number) => {
      const func = vi.fn((input: { value: number }) => ({ value: input.value }))
      const memoized = entry.create(func as AnyFn, {
        resultEqualityCheck: byValue,
        ...(maxSize === undefined ? {} : { maxSize })
      })
      return { func, memoized }
    }

    test('returns the previous result when a new call produces an equal one', () => {
      const { func, memoized } = create()
      const first = memoized({ value: 1 })
      expect(memoized({ value: 1 })).toBe(first)
      expect(func).toHaveBeenCalledTimes(2)
      // The equal result does not count as a new one.
      expect(memoized.resultsCount()).toBe(1)
    })

    test('returns a new result when it is not equal', () => {
      const { memoized } = create()
      const first = memoized({ value: 1 })
      expect(memoized({ value: 2 })).not.toBe(first)
      expect(memoized.resultsCount()).toBe(2)
    })

    test("matches the same key's equal result after the first argument changes", () => {
      const func = vi.fn((state: Record<string, number>, key: string) => ({
        value: state[key]
      }))
      const memoized = entry.create(func as AnyFn, {
        resultEqualityCheck: byValue,
        maxSize: 10
      })
      const state1 = { a: 1, b: 2 }
      const a = memoized(state1, 'a')
      const b = memoized(state1, 'b')
      const state2 = { a: 1, b: 2, c: 3 }
      expect(memoized(state2, 'a')).toBe(a)
      expect(memoized(state2, 'b')).toBe(b)
      expect(func).toHaveBeenCalledTimes(4)
      expect(memoized.resultsCount()).toBe(2)
    })

    gapTest(
      'perKeyResultEquality',
      'matches an equal result cached for another argument tuple',
      () => {
        const { memoized } = create(10)
        const a = memoized({ value: 1 }, 'a')
        memoized({ value: 2 }, 'b')
        expect(memoized({ value: 1 }, 'a')).toBe(a)
      }
    )
  })

  describe('maxSize', () => {
    const MAX_SIZE = 10
    const TUPLES = 35

    test('the most recent tuples still hit after many distinct tuples', () => {
      const { func, memoized } = spyMemoized({ maxSize: MAX_SIZE })
      for (let i = 0; i < TUPLES; i++) memoized(i)
      const recent = entry.guaranteedRecent(MAX_SIZE)
      expect(recent).toBeGreaterThanOrEqual(1)
      for (let i = TUPLES - recent; i < TUPLES; i++) memoized(i)
      expect(func).toHaveBeenCalledTimes(TUPLES)
    })

    gapTest(
      'maxSizeRecent',
      'the most recent tuples with several primitive arguments still hit',
      () => {
        const { func, memoized } = spyMemoized({ maxSize: MAX_SIZE })
        for (let i = 0; i < TUPLES; i++) memoized(i, i)
        const recent = entry.guaranteedRecent(MAX_SIZE)
        for (let i = TUPLES - recent; i < TUPLES; i++) memoized(i, i)
        expect(func).toHaveBeenCalledTimes(TUPLES)
      }
    )

    test('a tuple used on every call is never evicted', () => {
      const { func, memoized } = spyMemoized({ maxSize: 2 })
      const hot = memoized('hot')
      for (let i = 0; i < TUPLES; i++) {
        memoized(i)
        expect(memoized('hot')).toBe(hot)
      }
      expect(func).toHaveBeenCalledTimes(TUPLES + 1)
    })

    test('maxSize: 1 keeps the last tuple', () => {
      const { func, memoized } = spyMemoized({ maxSize: 1 })
      memoized(1)
      memoized(2)
      memoized(2)
      expect(func).toHaveBeenCalledTimes(2)
    })

    describe.skipIf(!gc)('entries kept (garbage collection)', () => {
      gapTest(
        'maxSizeBound',
        'keeps at most maxSize results for primitive tuples',
        async () => {
          const memoized = entry.create((id: unknown) => ({ id }), {
            maxSize: MAX_SIZE
          })
          const refs: WeakRef<object>[] = []
          for (let i = 0; i < TUPLES; i++) {
            refs.push(new WeakRef(memoized(i) as object))
          }
          expect(await countLive(refs)).toBeLessThanOrEqual(MAX_SIZE)
        }
      )

      gapTest(
        'maxSizeObjectOnly',
        'keeps at most maxSize results for tuples of live objects',
        async () => {
          const memoized = entry.create((key: unknown) => ({ key }), {
            maxSize: MAX_SIZE
          })
          const keys = Array.from({ length: TUPLES }, () => ({}))
          const refs = keys.map(key => new WeakRef(memoized(key) as object))
          expect(await countLive(refs)).toBeLessThanOrEqual(MAX_SIZE)
          expect(keys).toHaveLength(TUPLES)
        }
      )
    })
  })

  describe.skipIf(!gc || !entry.holdsObjectsWeakly)(
    'garbage collection',
    () => {
      test('does not keep object arguments or their results alive', async () => {
        const memoized = entry.create((key: unknown) => ({ key }), {})
        const refs: WeakRef<object>[] = []
        // Built in a helper so no local in this frame holds the keys.
        const fill = () => {
          for (let i = 0; i < 10; i++) {
            const key = {}
            refs.push(new WeakRef(key), new WeakRef(memoized(key, i) as object))
          }
        }
        fill()
        expect(await countLive(refs)).toBe(0)
      })
    }
  )

  describe.each([1, 2, 4])('work per call, %i argument(s)', arity => {
    test('a hit does the expected work and creates nothing', () => {
      const { memoized } = spyMemoized()
      const args = argsFor(arity)
      memoized(...args)
      resetCounts()
      countCall(memoized, args)
      expect(counts).toEqual(entry.work.hit(arity))
      expect(counts.nodes + counts.maps).toBe(0)
    })

    test('a new first argument does the expected work', () => {
      const { memoized } = spyMemoized()
      memoized(...argsFor(arity))
      resetCounts()
      countCall(memoized, argsFor(arity))
      expect(counts).toEqual(entry.work.missFirst(arity))
    })

    test('a new last argument does the expected work', () => {
      const { memoized } = spyMemoized()
      const args = argsFor(arity)
      memoized(...args)
      const changed = args.slice()
      changed[arity - 1] = arity === 1 ? {} : 100
      resetCounts()
      countCall(memoized, changed)
      expect(counts).toEqual(entry.work.missLast(arity))
    })
  })

  test('hit work is the same on every call and at most one step per argument', () => {
    const LADDER = [1, 3, 10, 30]
    for (const arity of [1, 2, 4]) {
      const { memoized } = spyMemoized()
      const args = argsFor(arity)
      memoized(...args)
      const totals = LADDER.map(calls => {
        resetCounts()
        for (let i = 0; i < calls; i++) countCall(memoized, args)
        return counts.visits + counts.comparisons
      })
      expect(totals).toEqual(LADDER.map(calls => calls * totals[0]))
      expect(totals[0]).toBeLessThanOrEqual(arity)
    }
  })
})
