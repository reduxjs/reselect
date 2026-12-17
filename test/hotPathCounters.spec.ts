import type { UnknownMemoizer } from 'reselect'
import {
  createSelector,
  lruMemoize,
  setGlobalDevModeChecks,
  weakMapMemoize
} from 'reselect'

/**
 * Work counters for the `createSelector` hot path.
 *
 * Timings vary between machines and runs. The amount of work a call does -
 * how many input selectors it runs, how many cache nodes it looks at, how many
 * results it recomputes, how many entries the caches keep - follows from the
 * code alone, so these tests pin it down exactly. They are the deterministic
 * half of `bench/` and are meant to show whether an optimization removed work
 * or only moved it.
 *
 * Everything is observed from the outside:
 * - `Map` and `WeakMap` are replaced with counting subclasses while a test
 *   runs, the same way `weakMapMemoize.allocations.spec.ts` does it.
 *   `weakMapMemoize` constructs both through the global bindings.
 * - The memoizers passed to `createSelector` are wrapped so that every count
 *   is attributed to the arguments cache (`argsMemoize`), the input
 *   selectors, or the results cache (`memoize`).
 * - `lruMemoize` gets a counting `equalityCheck`, so its visits are the
 *   number of argument comparisons it makes.
 */

type Phase = 'outside' | 'args' | 'inputs' | 'memoize'
type CountedPhase = Exclude<Phase, 'outside'>

interface PhaseCounts {
  /** `Map.get` / `WeakMap.get` calls, i.e. cache nodes looked up. */
  visits: number
  /** `Map.set` / `WeakMap.set` calls, i.e. cache nodes created. */
  nodes: number
  /** `Map` and `WeakMap` instances constructed. */
  maps: number
  /** Calls to the `lruMemoize` equality check. */
  comparisons: number
  /** Input selector calls. Only counted in the `inputs` phase. */
  calls: number
}

const emptyPhase = (): PhaseCounts => ({
  visits: 0,
  nodes: 0,
  maps: 0,
  comparisons: 0,
  calls: 0
})

type Counts = Record<CountedPhase, PhaseCounts>

let phase: Phase = 'outside'
let counts: Counts = {
  args: emptyPhase(),
  inputs: emptyPhase(),
  memoize: emptyPhase()
}

const resetCounts = () => {
  counts = { args: emptyPhase(), inputs: emptyPhase(), memoize: emptyPhase() }
}

const current = () => (phase === 'outside' ? undefined : counts[phase])

const OriginalMap = globalThis.Map
const OriginalWeakMap = globalThis.WeakMap

class CountingMap<K, V> extends OriginalMap<K, V> {
  constructor(entries?: readonly (readonly [K, V])[] | null) {
    super(entries)
    const c = current()
    if (c) c.maps++
  }
  get(key: K) {
    const c = current()
    if (c) c.visits++
    return super.get(key)
  }
  set(key: K, value: V) {
    const c = current()
    if (c) c.nodes++
    return super.set(key, value)
  }
}

class CountingWeakMap<K extends WeakKey, V> extends OriginalWeakMap<K, V> {
  constructor(entries?: readonly (readonly [K, V])[] | null) {
    super(entries)
    const c = current()
    if (c) c.maps++
  }
  get(key: K) {
    const c = current()
    if (c) c.visits++
    return super.get(key)
  }
  set(key: K, value: V) {
    const c = current()
    if (c) c.nodes++
    return super.set(key, value)
  }
}

const runInPhase = <T>(next: Phase, run: () => T): T => {
  const previous = phase
  phase = next
  try {
    return run()
  } finally {
    phase = previous
  }
}

/**
 * Wraps a memoizer so the work done inside the functions it returns is
 * counted under `tag`. The fields the memoizer attaches (`clearCache`,
 * `resultsCount`, ...) are copied onto the wrapper, so `createSelector` sees
 * the same API.
 */
const tagged = <M extends UnknownMemoizer>(tag: CountedPhase, memoizer: M) =>
  ((func: (...args: unknown[]) => unknown, ...options: unknown[]) => {
    const memoized = (
      memoizer as unknown as (
        func: (...args: unknown[]) => unknown,
        ...options: unknown[]
      ) => (...args: unknown[]) => unknown
    )(func, ...options)
    const wrapper = (...args: unknown[]) =>
      runInPhase(tag, () => memoized(...args))
    return Object.assign(wrapper, memoized)
  }) as unknown as M

/** An `lruMemoize` equality check that counts its calls. */
const countingEquality = (a: unknown, b: unknown) => {
  const c = current()
  if (c) c.comparisons++
  return a === b
}

interface State {
  items: { id: number }[]
  unrelated: number
}

const makeState = (items: State['items'] = [{ id: 0 }]): State => ({
  items,
  unrelated: 0
})

type Input = (state: State, ...extra: number[]) => unknown

const counted =
  (input: Input): Input =>
  (state, ...extra) =>
    runInPhase('inputs', () => {
      counts.inputs.calls++
      return input(state, ...extra)
    })

/**
 * Input selectors for a selector called with `arity` arguments: one that reads
 * the items from the state, plus one per extra primitive argument.
 */
const inputsFor = (arity: number): Input[] => [
  counted(state => state.items),
  ...Array.from({ length: arity - 1 }, (_, i) =>
    counted((_state, ...extra) => extra[i])
  )
]

type Memoizers = 'weakMap' | 'lru'

const makeSelector = (
  memoizers: Memoizers,
  arity: number,
  maxSize?: number
) => {
  const inputs = inputsFor(arity)
  const combiner = (...values: unknown[]) => ({ values })
  if (memoizers === 'weakMap') {
    const options = maxSize === undefined ? {} : { maxSize }
    return createSelector(inputs, combiner, {
      memoize: tagged('memoize', weakMapMemoize),
      argsMemoize: tagged('args', weakMapMemoize),
      memoizeOptions: options,
      argsMemoizeOptions: options
    })
  }
  const options = { equalityCheck: countingEquality, maxSize: maxSize ?? 1 }
  return createSelector(inputs, combiner, {
    memoize: tagged('memoize', lruMemoize),
    argsMemoize: tagged('args', lruMemoize),
    memoizeOptions: options,
    argsMemoizeOptions: options
  })
}

const extraArgs = (arity: number) =>
  Array.from({ length: arity - 1 }, (_, i) => i + 1)

/** Least-squares slope of log(y) against log(x). */
const logLogSlope = (xs: number[], ys: number[]) => {
  const lx = xs.map(Math.log)
  const ly = ys.map(Math.log)
  const mx = lx.reduce((a, b) => a + b, 0) / lx.length
  const my = ly.reduce((a, b) => a + b, 0) / ly.length
  let num = 0
  let den = 0
  for (let i = 0; i < lx.length; i++) {
    num += (lx[i] - mx) * (ly[i] - my)
    den += (lx[i] - mx) ** 2
  }
  return num / den
}

const LADDER = [1, 3, 10, 30]

beforeAll(() => {
  setGlobalDevModeChecks({
    inputStabilityCheck: 'never',
    identityFunctionCheck: 'never',
    cacheSizeCheck: 'never'
  })
  globalThis.Map = CountingMap as unknown as MapConstructor
  globalThis.WeakMap = CountingWeakMap as unknown as WeakMapConstructor
})

afterAll(() => {
  globalThis.Map = OriginalMap
  globalThis.WeakMap = OriginalWeakMap
  setGlobalDevModeChecks({
    inputStabilityCheck: 'once',
    identityFunctionCheck: 'once',
    cacheSizeCheck: 'once'
  })
})

beforeEach(resetCounts)

describe.each([1, 2, 4])('weakMapMemoize, %i argument(s)', arity => {
  const extra = extraArgs(arity)

  test('an unchanged call visits one node per argument and does nothing else', () => {
    const selector = makeSelector('weakMap', arity)
    const state = makeState()
    const first = selector(state, ...extra)
    resetCounts()

    expect(selector(state, ...extra)).toBe(first)

    expect(counts.args).toEqual({ ...emptyPhase(), visits: arity })
    expect(counts.inputs.calls).toBe(0)
    expect(counts.memoize).toEqual(emptyPhase())
    expect(selector.recomputations()).toBe(1)
  })

  test('a new state with the same inputs runs each input once and does not recompute', () => {
    const selector = makeSelector('weakMap', arity)
    const items = [{ id: 0 }]
    const first = selector(makeState(items), ...extra)
    resetCounts()

    expect(selector(makeState(items), ...extra)).toBe(first)

    // The arguments cache misses on the new state object, so it builds a
    // fresh branch: one node per argument and one `Map` per primitive level.
    expect(counts.args).toEqual({
      ...emptyPhase(),
      visits: arity,
      nodes: arity,
      maps: arity - 1
    })
    expect(counts.inputs.calls).toBe(arity)
    // The results cache hits: one node visited per input, nothing created.
    expect(counts.memoize).toEqual({ ...emptyPhase(), visits: arity })
    expect(selector.recomputations()).toBe(1)
  })

  test('changed inputs recompute once and build one branch in each cache', () => {
    const selector = makeSelector('weakMap', arity)
    selector(makeState(), ...extra)
    resetCounts()

    selector(makeState(), ...extra)

    expect(counts.args).toEqual({
      ...emptyPhase(),
      visits: arity,
      nodes: arity,
      maps: arity - 1
    })
    expect(counts.inputs.calls).toBe(arity)
    expect(counts.memoize).toEqual({
      ...emptyPhase(),
      visits: arity,
      nodes: arity,
      maps: arity - 1
    })
    expect(selector.recomputations()).toBe(2)
  })
})

describe.each([1, 2, 4])('lruMemoize, %i argument(s)', arity => {
  const extra = extraArgs(arity)

  test('an unchanged call compares each argument once and does nothing else', () => {
    const selector = makeSelector('lru', arity)
    const state = makeState()
    const first = selector(state, ...extra)
    resetCounts()

    expect(selector(state, ...extra)).toBe(first)

    expect(counts.args).toEqual({ ...emptyPhase(), comparisons: arity })
    expect(counts.inputs.calls).toBe(0)
    expect(counts.memoize).toEqual(emptyPhase())
    expect(selector.recomputations()).toBe(1)
  })

  test('a new state with the same inputs runs each input once and does not recompute', () => {
    const selector = makeSelector('lru', arity)
    const items = [{ id: 0 }]
    const first = selector(makeState(items), ...extra)
    resetCounts()

    expect(selector(makeState(items), ...extra)).toBe(first)

    // The state is the first argument, so the arguments cache stops after one
    // comparison. The results cache compares every input value and hits.
    expect(counts.args).toEqual({ ...emptyPhase(), comparisons: 1 })
    expect(counts.inputs.calls).toBe(arity)
    expect(counts.memoize).toEqual({ ...emptyPhase(), comparisons: arity })
    expect(selector.recomputations()).toBe(1)
  })

  test('changed inputs recompute once', () => {
    const selector = makeSelector('lru', arity)
    selector(makeState(), ...extra)
    resetCounts()

    selector(makeState(), ...extra)

    expect(counts.args).toEqual({ ...emptyPhase(), comparisons: 1 })
    expect(counts.inputs.calls).toBe(arity)
    expect(counts.memoize).toEqual({ ...emptyPhase(), comparisons: 1 })
    expect(selector.recomputations()).toBe(2)
  })

  test('a hit at position p of an LRU cache costs p + 1 key comparisons for the first argument', () => {
    const size = 10
    const selector = makeSelector('lru', arity, size)
    const states = Array.from({ length: size }, () => makeState())
    for (const state of states) selector(state, ...extra)
    // The most recent call is at the front: states[size - 1] is position 0.
    resetCounts()
    selector(states[0], ...extra)

    // Every entry ahead of the hit fails on the first argument, then the hit
    // compares all of its arguments.
    expect(counts.args.comparisons).toBe(size - 1 + arity)
    expect(counts.inputs.calls).toBe(0)
  })
})

describe.each<Memoizers>(['weakMap', 'lru'])('%s ladders', memoizers => {
  const arity = 2
  const extra = extraArgs(arity)

  const work = (c: Counts) =>
    c.args.visits +
    c.args.comparisons +
    c.memoize.visits +
    c.memoize.comparisons +
    c.inputs.calls

  test('work and recomputations grow linearly with the number of changed inputs', () => {
    const recomputed: number[] = []
    const totals: number[] = []
    for (const changes of LADDER) {
      const selector = makeSelector(memoizers, arity)
      selector(makeState(), ...extra)
      resetCounts()
      for (let i = 0; i < changes; i++) selector(makeState(), ...extra)
      recomputed.push(selector.recomputations() - 1)
      totals.push(work(counts))
    }

    expect(recomputed).toEqual(LADDER)
    expect(logLogSlope(LADDER, totals)).toBeCloseTo(1, 5)
  })

  test('unchanged calls never recompute and do constant work per call', () => {
    const totals: number[] = []
    for (const calls of LADDER) {
      const selector = makeSelector(memoizers, arity)
      const state = makeState()
      selector(state, ...extra)
      resetCounts()
      for (let i = 0; i < calls; i++) selector(state, ...extra)
      expect(selector.recomputations()).toBe(1)
      expect(counts.inputs.calls).toBe(0)
      totals.push(work(counts))
    }

    expect(logLogSlope(LADDER, totals)).toBeCloseTo(1, 5)
    // One visit or comparison per argument, in the arguments cache only.
    expect(totals[0]).toBe(arity)
  })
})

const gc = globalThis.gc as
  | ((options: { type: 'major'; execution: 'async' }) => void | Promise<void>)
  | undefined

/** Counts how many of `refs` survive garbage collection. */
const countLive = async (refs: WeakRef<object>[]) => {
  if (!gc) throw new Error('requires --expose-gc')
  for (let i = 0; i < 4; i++) {
    await gc({ type: 'major', execution: 'async' })
  }
  return refs.filter(ref => ref.deref() !== undefined).length
}

/**
 * Calls `memoized` with `tuples` distinct primitive arguments and returns how
 * many of the results the cache still holds afterwards.
 */
const entriesKeptForPrimitives = async (
  memoized: (id: number) => object,
  tuples: number
) => {
  const refs: WeakRef<object>[] = []
  for (let i = 0; i < tuples; i++) refs.push(new WeakRef(memoized(i)))
  return countLive(refs)
}

describe.skipIf(!gc)('cache entries kept', () => {
  const MAX_SIZE = 10
  const TUPLES = 35

  test('lruMemoize keeps at most maxSize entries', async () => {
    const memoized = lruMemoize((id: number) => ({ id }), {
      maxSize: MAX_SIZE
    })
    expect(await entriesKeptForPrimitives(memoized, TUPLES)).toBe(MAX_SIZE)
  })

  test('weakMapMemoize with maxSize keeps between maxSize and 2 * maxSize primitive entries', async () => {
    const memoized = weakMapMemoize((id: number) => ({ id }), {
      maxSize: MAX_SIZE
    })
    const kept = await entriesKeptForPrimitives(memoized, TUPLES)
    expect(kept).toBeGreaterThanOrEqual(MAX_SIZE)
    expect(kept).toBeLessThanOrEqual(2 * MAX_SIZE)
  })

  // The generational scheme demotes the whole current tree at once, so after
  // K = 35 tuples with maxSize = 10 the previous generation (10 entries) and
  // the current one (5 entries) are both retained. See the `maxSize` JSDoc and
  // https://github.com/reduxjs/reselect/pull/831.
  test.fails('weakMapMemoize with maxSize keeps at most maxSize primitive entries', async () => {
    const memoized = weakMapMemoize((id: number) => ({ id }), {
      maxSize: MAX_SIZE
    })
    expect(
      await entriesKeptForPrimitives(memoized, TUPLES)
    ).toBeLessThanOrEqual(MAX_SIZE)
  })

  // Only primitive insertions count towards `maxSize`, so a tuple made only
  // of objects never flips generations. While the objects stay reachable,
  // every result is retained.
  test.fails('weakMapMemoize with maxSize bounds tuples made only of live objects', async () => {
    const memoized = weakMapMemoize((key: object) => ({ key }), {
      maxSize: MAX_SIZE
    })
    const keys = Array.from({ length: TUPLES }, () => ({}))
    const refs = keys.map(key => new WeakRef(memoized(key)))
    expect(await countLive(refs)).toBeLessThanOrEqual(2 * MAX_SIZE)
    expect(keys).toHaveLength(TUPLES)
  })

  test('a createSelector with weakMapMemoize and maxSize in both caches stays within 2 * maxSize', async () => {
    const selector = makeSelector('weakMap', 2, MAX_SIZE)
    const state = makeState()
    const refs: WeakRef<object>[] = []
    for (let i = 0; i < TUPLES; i++) {
      refs.push(new WeakRef(selector(state, i)))
    }
    const kept = await countLive(refs)
    expect(kept).toBeGreaterThanOrEqual(MAX_SIZE)
    expect(kept).toBeLessThanOrEqual(2 * MAX_SIZE)
  })
})
