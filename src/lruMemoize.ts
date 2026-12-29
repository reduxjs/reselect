import type {
  AnyFunction,
  DefaultMemoizeFields,
  EqualityFn,
  Simplify
} from './types'

// Cache implementation based on Erik Rasmussen's `lru-memoize`:
// https://github.com/erikras/lru-memoize

interface Entry {
  key: unknown[]
  value: unknown
}

/**
 * Runs a simple reference equality check.
 * What {@linkcode lruMemoize lruMemoize} uses by default.
 *
 * **Note**: This function was previously known as `defaultEqualityCheck`.
 *
 * @public
 */
export const referenceEqualityCheck: EqualityFn = (a, b) => a === b

export function createCacheKeyComparator(equalityCheck: EqualityFn) {
  return function areArgumentsShallowlyEqual(
    prev: unknown[] | IArguments | null,
    next: unknown[] | IArguments | null
  ): boolean {
    if (prev === null || next === null || prev.length !== next.length) {
      return false
    }

    // Do this in a for loop (and not a `forEach` or an `every`) so we can determine equality as fast as possible.
    const { length } = prev
    for (let i = 0; i < length; i++) {
      if (!equalityCheck(prev[i], next[i])) {
        return false
      }
    }

    return true
  }
}

/**
 * Options for configuring the behavior of a function memoized with
 * LRU (Least Recently Used) caching.
 *
 * @template Result - The type of the return value of the memoized function.
 *
 * @public
 */
export interface LruMemoizeOptions<Result = any> {
  /**
   * Function used to compare the individual arguments of the
   * provided calculation function.
   *
   * @default referenceEqualityCheck
   */
  equalityCheck?: EqualityFn

  /**
   * If provided, used to compare a newly generated output value against
   * previous values in the cache. If a match is found,
   * the old value is returned. This addresses the common
   * ```ts
   * todos.map(todo => todo.id)
   * ```
   * use case, where an update to another field in the original data causes
   * a recalculation due to changed references, but the output is still
   * effectively the same.
   *
   * @since 4.1.0
   */
  resultEqualityCheck?: EqualityFn<Result>

  /**
   * The maximum size of the cache used by the selector.
   * A size greater than 1 means the selector will use an
   * LRU (Least Recently Used) cache, allowing for the caching of multiple
   * results based on different sets of arguments.
   *
   * @default 1
   */
  maxSize?: number
}

/**
 * Creates a memoized version of a function with an optional
 * LRU (Least Recently Used) cache. The memoized function uses a cache to
 * store computed values. Depending on the `maxSize` option, it will use
 * either a singleton cache (for a single entry) or an
 * LRU cache (for multiple entries).
 *
 * **Note**: This function was previously known as `defaultMemoize`.
 *
 * @param func - The function to be memoized.
 * @param equalityCheckOrOptions - Either an equality check function or an options object.
 * @returns A memoized function with a `.clearCache()` method attached.
 *
 * @template Func - The type of the function that is memoized.
 *
 * @see {@link https://reselect.js.org/api/lruMemoize `lruMemoize`}
 *
 * @public
 */
export function lruMemoize<Func extends AnyFunction>(
  func: Func,
  equalityCheckOrOptions?: EqualityFn | LruMemoizeOptions<ReturnType<Func>>
) {
  const providedOptions =
    typeof equalityCheckOrOptions === 'object'
      ? equalityCheckOrOptions
      : { equalityCheck: equalityCheckOrOptions }

  const {
    equalityCheck = referenceEqualityCheck,
    maxSize = 1,
    resultEqualityCheck
  } = providedOptions

  let resultsCount = 0

  // Most recently used first. Holds at most `maxSize` entries, and at least one.
  let entries: Entry[] = []

  /* `memoized` reads `arguments` only by index, by length, and through
   * `func.apply`. Passing `arguments` itself to another function that V8 does
   * not inline makes V8 allocate the `arguments` object on every call, cache
   * hits included, once several selectors share this code. So keys are compared
   * here, entries move to the front by shifting in place, and `arguments` is
   * copied only on a miss. A hit allocates nothing. */
  function memoized() {
    const { length } = arguments
    const current = entries
    const size = current.length
    const newest = current[0]

    if (newest !== undefined && newest.key.length === length) {
      const { key } = newest
      let i = 0
      while (i < length && equalityCheck(key[i], arguments[i])) i++
      if (i === length) return newest.value as ReturnType<Func>
    }

    for (let j = 1; j < size; j++) {
      const entry = current[j]
      const { key } = entry

      if (key.length === length) {
        let i = 0
        while (i < length && equalityCheck(key[i], arguments[i])) i++

        if (i === length) {
          for (; j > 0; j--) current[j] = current[j - 1]
          current[0] = entry
          return entry.value as ReturnType<Func>
        }
      }
    }

    // oxlint-disable-next-line unicorn/no-new-array -- presized, so a miss allocates one exact-length array
    const args: unknown[] = new Array(length)
    for (let i = 0; i < length; i++) args[i] = arguments[i]

    // apply arguments instead of spreading for performance.
    // @ts-ignore
    let value = func.apply(null, arguments) as ReturnType<Func>
    let isNewResult = true

    if (resultEqualityCheck) {
      // `func` may have cleared the cache or called `memoized` again.
      const latest = entries
      const latestSize = latest.length

      for (let j = 0; j < latestSize; j++) {
        if (resultEqualityCheck(latest[j].value as ReturnType<Func>, value)) {
          value = latest[j].value as ReturnType<Func>
          isNewResult = false
          break
        }
      }
    }

    if (isNewResult) resultsCount++

    const target = entries
    let i = target.length
    // A `maxSize` below 1 or NaN keeps one entry; a fractional one rounds down.
    if (i && !(i + 1 <= maxSize)) i--
    for (; i > 0; i--) target[i] = target[i - 1]
    target[0] = { key: args, value }

    return value
  }

  memoized.clearCache = () => {
    entries = []
    memoized.resetResultsCount()
  }

  memoized.resultsCount = () => resultsCount

  memoized.resetResultsCount = () => {
    resultsCount = 0
  }

  return memoized as Func & Simplify<DefaultMemoizeFields>
}
