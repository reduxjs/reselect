// TODO: Add test for React Redux connect function

import lodashMemoize from 'lodash/memoize'
import microMemoize from 'micro-memoize'
import {
  createSelector,
  createSelectorCreator,
  lruMemoize,
  weakMapMemoize
} from 'reselect'

import type { OutputSelector, OutputSelectorFields } from 'reselect'
import type { RootState } from './testUtils'
import {
  deepClone,
  isMemoizedSelector,
  localTest,
  setEnvToProd,
  toggleCompleted
} from './testUtils'

// Construct 1E6 states for perf test outside of the perf test so as to not change the execute time of the test function
const numOfStates = 1_000_000
interface StateA {
  a: number
}

interface StateAB {
  a: number
  b: number
}

interface StateSub {
  sub: {
    a: number
  }
}

const states: StateAB[] = []

for (let i = 0; i < numOfStates; i++) {
  states.push({ a: 1, b: 2 })
}

describe('Basic selector behavior', () => {
  test('basic selector', () => {
    const selector = createSelector(
      (state: StateA) => state.a,
      a => a,
      { devModeChecks: { identityFunctionCheck: 'never' } }
    )
    const firstState = { a: 1 }
    const firstStateNewPointer = { a: 1 }
    const secondState = { a: 2 }

    expect(selector(firstState)).toBe(1)
    expect(selector(firstState)).toBe(1)
    expect(selector.recomputations()).toBe(1)
    expect(selector(firstStateNewPointer)).toBe(1)
    expect(selector.recomputations()).toBe(1)
    expect(selector(secondState)).toBe(2)
    expect(selector.recomputations()).toBe(2)
  })

  test("don't pass extra parameters to inputSelector when only called with the state", () => {
    const selector = createSelector(
      (...params: any[]) => params.length,
      a => a,
      { devModeChecks: { identityFunctionCheck: 'never' } }
    )
    expect(selector({})).toBe(1)
  })

  test('basic selector multiple keys', () => {
    const selector = createSelector(
      (state: StateAB) => state.a,
      (state: StateAB) => state.b,
      (a, b) => a + b
    )
    const state1 = { a: 1, b: 2 }
    expect(selector(state1)).toBe(3)
    expect(selector(state1)).toBe(3)
    expect(selector.recomputations()).toBe(1)
    const state2 = { a: 3, b: 2 }
    expect(selector(state2)).toBe(5)
    expect(selector(state2)).toBe(5)
    expect(selector.recomputations()).toBe(2)
  })

  test('accepts undefined options after an array of input selectors', () => {
    const selector = createSelector(
      [(state: StateA) => state.a],
      a => a * 2,
      undefined
    )

    expect(selector({ a: 2 })).toBe(4)
    expect(selector({ a: 2 })).toBe(4)
    expect(selector.recomputations()).toBe(1)
  })

  test('falls back to creator options when options are undefined', () => {
    let equalityChecks = 0
    const createLruSelector = createSelectorCreator({
      memoize: lruMemoize,
      memoizeOptions: {
        equalityCheck: (a: unknown, b: unknown) => {
          equalityChecks++
          return a === b
        }
      }
    })

    const selector = createLruSelector(
      [(state: StateA) => state.a],
      a => a * 2,
      undefined
    )

    expect(selector.memoize).toBe(lruMemoize)
    expect(selector({ a: 2 })).toBe(4)
    expect(selector({ a: 3 })).toBe(6)
    expect(equalityChecks).toBeGreaterThan(0)
  })

  test('rejects an undefined result function', () => {
    const selectA = (state: StateA) => state.a
    const message =
      'createSelector expects an output function after the inputs, but received: [undefined]'

    // @ts-expect-error Missing result function
    expect(() => createSelector([selectA], undefined)).toThrow(message)
    // @ts-expect-error Missing result function
    expect(() => createSelector(selectA, selectA, undefined)).toThrow(message)
  })

  test('basic selector invalid input selector', () => {
    expect(() =>
      createSelector(
        // @ts-ignore
        (state: StateAB) => state.a,
        function input2(state: StateAB) {
          return state.b
        },
        'not a function',
        (a: any, b: any) => a + b
      )
    ).toThrow(
      'createSelector expects all input-selectors to be functions, but received the following types: [function unnamed(), function input2(), string]'
    )

    expect(() =>
      // @ts-ignore
      createSelector((state: StateAB) => state.a, 'not a function')
    ).toThrow(
      'createSelector expects an output function after the inputs, but received: [string]'
    )
  })

  const isCoverage = process.env.COVERAGE

  describe.skipIf(isCoverage)('performance checks', () => {
    beforeAll(setEnvToProd)

    // don't run performance tests for coverage
    test.skipIf(isCoverage)('basic selector cache hit performance', () => {
      const selector = createSelector(
        (state: StateAB) => state.a,
        (state: StateAB) => state.b,
        (a, b) => a + b
      )
      const state1 = { a: 1, b: 2 }

      const start = performance.now()
      for (let i = 0; i < 1_000_000; i++) {
        selector(state1)
      }
      const totalTime = performance.now() - start

      expect(selector(state1)).toBe(3)
      expect(selector.recomputations()).toBe(1)
      // Expected a million calls to a selector with the same arguments to take less than 1 second
      expect(totalTime).toBeLessThan(2000)
    })

    // don't run performance tests for coverage
    test.skipIf(isCoverage)(
      'basic selector cache hit performance for state changes but shallowly equal selector args',
      () => {
        const selector = createSelector(
          (state: StateAB) => state.a,
          (state: StateAB) => state.b,
          (a, b) => a + b
        )

        const start = new Date()
        for (let i = 0; i < numOfStates; i++) {
          selector(states[i])
        }
        const totalTime = new Date().getTime() - start.getTime()

        expect(selector(states[0])).toBe(3)
        expect(selector.recomputations()).toBe(1)

        // Expected a million calls to a selector with the same arguments to take less than 1 second
        expect(totalTime).toBeLessThan(2000)
      }
    )
  })
  test('memoized composite arguments', () => {
    const selector = createSelector(
      (state: StateSub) => state.sub,
      sub => sub,
      { devModeChecks: { identityFunctionCheck: 'never' } }
    )
    const state1 = { sub: { a: 1 } }
    expect(selector(state1)).toEqual({ a: 1 })
    expect(selector(state1)).toEqual({ a: 1 })
    expect(selector.recomputations()).toBe(1)
    const state2 = { sub: { a: 2 } }
    expect(selector(state2)).toEqual({ a: 2 })
    expect(selector.recomputations()).toBe(2)
  })

  test('first argument can be an array', () => {
    const selector = createSelector(
      [state => state.a, state => state.b],
      (a, b) => {
        return a + b
      }
    )
    expect(selector({ a: 1, b: 2 })).toBe(3)
    expect(selector({ a: 1, b: 2 })).toBe(3)
    expect(selector.recomputations()).toBe(1)
    expect(selector({ a: 3, b: 2 })).toBe(5)
    expect(selector.recomputations()).toBe(2)
  })

  test('can accept props', () => {
    let called = 0
    const selector = createSelector(
      (state: StateAB) => state.a,
      (state: StateAB) => state.b,
      (state: StateAB, props: { c: number }) => props.c,
      (a, b, c) => {
        called++
        return a + b + c
      }
    )
    expect(selector({ a: 1, b: 2 }, { c: 100 })).toBe(103)
  })

  test('recomputes result after exception', () => {
    let called = 0
    const selector = createSelector(
      (state: StateA) => state.a,
      () => {
        called++
        throw Error('test error')
      }
    )
    expect(() => selector({ a: 1 })).toThrow('test error')
    expect(() => selector({ a: 1 })).toThrow('test error')
    expect(called).toBe(2)
  })

  test('memoizes previous result before exception', () => {
    let called = 0
    const selector = createSelector(
      (state: StateA) => state.a,
      a => {
        called++
        if (a > 1) throw Error('test error')
        return a
      },
      { devModeChecks: { identityFunctionCheck: 'never' } }
    )
    const state1 = { a: 1 }
    const state2 = { a: 2 }
    expect(selector(state1)).toBe(1)
    expect(() => selector(state2)).toThrow('test error')
    expect(selector(state1)).toBe(1)
    expect(called).toBe(2)
  })
})

describe('Combining selectors', () => {
  test('chained selector', () => {
    const selector1 = createSelector(
      (state: StateSub) => state.sub,
      sub => sub,
      { devModeChecks: { identityFunctionCheck: 'never' } }
    )
    const selector2 = createSelector(selector1, sub => sub.a)
    const state1 = { sub: { a: 1 } }
    expect(selector2(state1)).toBe(1)
    expect(selector2(state1)).toBe(1)
    expect(selector2.recomputations()).toBe(1)
    const state2 = { sub: { a: 2 } }
    expect(selector2(state2)).toBe(2)
    expect(selector2.recomputations()).toBe(2)
  })

  test('chained selector with props', () => {
    const selector1 = createSelector(
      (state: StateSub) => state.sub,
      (state: StateSub, props: { x: number; y: number }) => props.x,
      (sub, x) => ({ sub, x })
    )
    const selector2 = createSelector(
      selector1,
      (state: StateSub, props: { x: number; y: number }) => props.y,
      (param, y) => param.sub.a + param.x + y
    )
    const state1 = { sub: { a: 1 } }
    expect(selector2(state1, { x: 100, y: 200 })).toBe(301)
    expect(selector2(state1, { x: 100, y: 200 })).toBe(301)
    expect(selector2.recomputations()).toBe(1)
    const state2 = { sub: { a: 2 } }
    expect(selector2(state2, { x: 100, y: 201 })).toBe(303)
    expect(selector2.recomputations()).toBe(2)
  })

  test('chained selector with variadic args', () => {
    const selector1 = createSelector(
      (state: StateSub) => state.sub,
      (state: StateSub, props: { x: number; y: number }, another: number) =>
        props.x + another,
      (sub, x) => ({ sub, x })
    )
    const selector2 = createSelector(
      selector1,
      (state: StateSub, props: { x: number; y: number }) => props.y,
      (param, y) => param.sub.a + param.x + y
    )
    const state1 = { sub: { a: 1 } }
    expect(selector2(state1, { x: 100, y: 200 }, 100)).toBe(401)
    expect(selector2(state1, { x: 100, y: 200 }, 100)).toBe(401)
    expect(selector2.recomputations()).toBe(1)
    const state2 = { sub: { a: 2 } }
    expect(selector2(state2, { x: 100, y: 201 }, 200)).toBe(503)
    expect(selector2.recomputations()).toBe(2)
  })

  test('override valueEquals', () => {
    // a rather absurd equals operation we can verify in tests
    const createOverridenSelector = createSelectorCreator(
      lruMemoize,
      (a, b) => typeof a === typeof b
    )
    const selector = createOverridenSelector(
      (state: StateA) => state.a,
      a => a,
      { devModeChecks: { identityFunctionCheck: 'never' } }
    )
    expect(selector({ a: 1 })).toBe(1)
    expect(selector({ a: 2 })).toBe(1) // yes, really true
    expect(selector.recomputations()).toBe(1)
    // @ts-expect-error
    expect(selector({ a: 'A' })).toBe('A')
    expect(selector.recomputations()).toBe(2)
  })
})

describe('Customizing selectors', () => {
  test('custom memoize', () => {
    const hashFn = (...args: any[]) =>
      args.reduce((acc, val) => acc + '-' + JSON.stringify(val))
    const customSelectorCreator = createSelectorCreator(lodashMemoize, hashFn)
    const selector = customSelectorCreator(
      (state: StateAB) => state.a,
      (state: StateAB) => state.b,
      (a, b) => a + b
    )
    expect(selector({ a: 1, b: 2 })).toBe(3)
    expect(selector({ a: 1, b: 2 })).toBe(3)
    expect(selector.recomputations()).toBe(1)
    expect(selector({ a: 1, b: 3 })).toBe(4)
    expect(selector.recomputations()).toBe(2)
    expect(selector({ a: 1, b: 3 })).toBe(4)
    expect(selector.recomputations()).toBe(2)
    expect(selector({ a: 2, b: 3 })).toBe(5)
    expect(selector.recomputations()).toBe(3)
    // TODO: Check correct memoize function was called
  })

  test('createSelector accepts direct memoizer arguments', () => {
    let memoizer1Calls = 0
    let memoizer2Calls = 0
    let memoizer3Calls = 0

    const lruMemoizeAcceptsFirstArgDirectly = createSelector(
      (state: StateAB) => state.a,
      (state: StateAB) => state.b,
      (a, b) => a + b,
      {
        memoize: lruMemoize,
        memoizeOptions: (a, b) => {
          memoizer1Calls++
          return a === b
        }
      }
    )

    lruMemoizeAcceptsFirstArgDirectly({ a: 1, b: 2 })
    lruMemoizeAcceptsFirstArgDirectly({ a: 1, b: 3 })

    expect(memoizer1Calls).toBeGreaterThan(0)

    const lruMemoizeAcceptsArgsAsArray = createSelector(
      (state: StateAB) => state.a,
      (state: StateAB) => state.b,
      (a, b) => a + b,
      {
        memoize: lruMemoize,
        memoizeOptions: [
          (a, b) => {
            memoizer2Calls++
            return a === b
          }
        ]
      }
    )

    lruMemoizeAcceptsArgsAsArray({ a: 1, b: 2 })
    lruMemoizeAcceptsArgsAsArray({ a: 1, b: 3 })

    expect(memoizer2Calls).toBeGreaterThan(0)

    const createSelectorWithSeparateArg = createSelectorCreator(
      lruMemoize,
      (a, b) => {
        memoizer3Calls++
        return a === b
      }
    )

    const lruMemoizeAcceptsArgFromCSC = createSelectorWithSeparateArg(
      (state: StateAB) => state.a,
      (state: StateAB) => state.b,
      (a, b) => a + b
    )

    lruMemoizeAcceptsArgFromCSC({ a: 1, b: 2 })
    lruMemoizeAcceptsArgFromCSC({ a: 1, b: 3 })

    expect(memoizer3Calls).toBeGreaterThan(0)
  })

  localTest.todo(
    'Test order of execution in a selector',
    ({ store, state }) => {
      // original options untouched.
      const selectorOriginal = createSelector(
        (state: RootState) => state.todos,
        todos => todos.map(({ id }) => id),
        {
          memoize: lruMemoize,
          devModeChecks: { inputStabilityCheck: 'always' },
          memoizeOptions: {
            equalityCheck: (a, b) => false,
            resultEqualityCheck: (a, b) => false
          }
        }
      )
      selectorOriginal(deepClone(state))
      selectorOriginal(deepClone(state))
      const selectorDefaultParametric = createSelector(
        [
          (state: RootState, id: number) => id,
          (state: RootState) => state.todos
        ],
        (id, todos) => todos.filter(todo => todo.id === id)
      )
      selectorDefaultParametric(state, 1)
      selectorDefaultParametric(state, 1)
    }
  )
})

describe('argsMemoize and memoize', () => {
  localTest('passing memoize directly to createSelector', ({ store }) => {
    const state = store.getState()
    const selectorDefault = createSelector(
      (state: RootState) => state.todos,
      todos => todos.map(({ id }) => id)
    )
    const selectorDefaultParametric = createSelector(
      [(state: RootState, id: number) => id, (state: RootState) => state.todos],
      (id, todos) => todos.filter(todo => todo.id === id),
      { memoize: lruMemoize }
    )
    selectorDefaultParametric(state, 0)
    selectorDefaultParametric(state, 1)
    selectorDefaultParametric(state, 1)
    selectorDefaultParametric(deepClone(state), 1)
    selectorDefaultParametric(deepClone(state), 0)
    selectorDefaultParametric(deepClone(state), 0)

    const outPutSelectorFields: (keyof OutputSelectorFields)[] = [
      'memoize',
      'argsMemoize',
      'resultFunc',
      'memoizedResultFunc',
      'lastResult',
      'dependencies',
      'recomputations',
      'resetRecomputations',
      'dependencyRecomputations',
      'resetDependencyRecomputations'
    ]
    const memoizerFields: Exclude<
      keyof OutputSelector,
      keyof OutputSelectorFields
    >[] = ['clearCache', 'resultsCount', 'resetResultsCount']
    const allFields: (keyof OutputSelector)[] = [
      ...outPutSelectorFields,
      ...memoizerFields
    ]
    const hasUndefinedValues = (object: object) => {
      return Object.values(object).some(e => e == null)
    }
    const isArrayOfFunctions = (array: any[]) =>
      array.every(e => typeof e === 'function')
    expect(selectorDefault).toBeMemoizedSelector()
    expect(selectorDefault)
      .to.be.a('function')
      .that.has.all.keys(allFields)
      .and.satisfies(isMemoizedSelector)
      .and.has.own.property('clearCache')
      .that.is.a('function')
      .with.lengthOf(0)
    expect(selectorDefault.resultFunc).to.be.a('function')
    expect(selectorDefault.memoizedResultFunc).to.be.a('function')
    expect(selectorDefault.lastResult).to.be.a('function')
    expect(selectorDefault.dependencies).to.be.an('array').that.is.not.empty
    expect(selectorDefault.recomputations).to.be.a('function')
    expect(selectorDefault.dependencyRecomputations).to.be.a('function')
    expect(selectorDefault.resetRecomputations).to.be.a('function')
    expect(selectorDefault.resetDependencyRecomputations).to.be.a('function')
    expect(selectorDefault.memoize).to.be.a('function')
    expect(selectorDefault.argsMemoize).to.be.a('function')
    expect(selectorDefault.clearCache).to.be.a('function')
    expect(selectorDefault.lastResult()).toBeUndefined()
    expect(selectorDefault.recomputations()).toBe(0)
    expect(selectorDefault(state)).to.be.an('array').that.is.not.empty
    expect(selectorDefault.recomputations()).toBe(1)
    expect(selectorDefault.dependencyRecomputations()).toBe(1)
    store.dispatch(toggleCompleted(0))
    selectorDefault(store.getState())
    const defaultSelectorLastResult1 = selectorDefault.lastResult()
    store.dispatch(toggleCompleted(0))
    selectorDefault(store.getState())
    const defaultSelectorLastResult2 = selectorDefault.lastResult()
    expect(selectorDefault.recomputations()).toBe(3)
    expect(selectorDefault.dependencyRecomputations()).toBe(3)
    for (let i = 0; i < 10; i++) {
      store.dispatch(toggleCompleted(0))
      selectorDefault(store.getState())
    }
    expect(selectorDefault.recomputations()).toBe(13)
    expect(selectorDefault.dependencyRecomputations()).toBe(13)
    // Default memoize does not preserve referential equality.
    expect(defaultSelectorLastResult1).not.toBe(defaultSelectorLastResult2)
    expect(defaultSelectorLastResult1).toStrictEqual(defaultSelectorLastResult2)
  })

  localTest('passing argsMemoize directly to createSelector', ({ store }) => {
    const otherCreateSelector = createSelectorCreator({
      memoize: microMemoize,
      argsMemoize: microMemoize
    })
    const selectorDefault = otherCreateSelector(
      [(state: RootState) => state.todos],
      todos => todos.map(({ id }) => id),
      { memoize: lruMemoize, argsMemoize: lruMemoize }
    )
    expect(selectorDefault(store.getState())).to.be.an('array').that.is.not
      .empty
    expect(selectorDefault.recomputations()).toBe(1)
    expect(selectorDefault.dependencyRecomputations()).toBe(1)
    selectorDefault(store.getState())
    // toggling the completed flag forces the default memoizer to recalculate.
    store.dispatch(toggleCompleted(0))
    selectorDefault(store.getState())
    store.dispatch(toggleCompleted(1))
    selectorDefault(store.getState())
    store.dispatch(toggleCompleted(2))
    selectorDefault(store.getState())
    selectorDefault(store.getState())
    selectorDefault(store.getState())
    store.dispatch(toggleCompleted(2))
    expect(selectorDefault.recomputations()).toBe(4)
    expect(selectorDefault.dependencyRecomputations()).toBe(4)
    selectorDefault(store.getState())
    store.dispatch(toggleCompleted(0))
    const defaultSelectorLastResult1 = selectorDefault.lastResult()
    selectorDefault(store.getState())
    store.dispatch(toggleCompleted(0))
    const defaultSelectorLastResult2 = selectorDefault.lastResult()
    expect(selectorDefault.recomputations()).toBe(6)
    expect(selectorDefault.dependencyRecomputations()).toBe(6)
    expect(defaultSelectorLastResult1).not.toBe(defaultSelectorLastResult2)
    expect(defaultSelectorLastResult1).toStrictEqual(defaultSelectorLastResult2)
    for (let i = 0; i < 10; i++) {
      store.dispatch(toggleCompleted(0))
      selectorDefault(store.getState())
    }
    expect(selectorDefault.recomputations()).toBe(16)
    expect(selectorDefault.dependencyRecomputations()).toBe(16)
    // original options untouched.
    const selectorOriginal = createSelector(
      [(state: RootState) => state.todos],
      todos => todos.map(({ id }) => id)
    )
    selectorOriginal(store.getState())
    const start = performance.now()
    for (let i = 0; i < 1_000_000_0; i++) {
      selectorOriginal(store.getState())
    }
    const totalTime = performance.now() - start
    expect(totalTime).toBeLessThan(1000)
    selectorOriginal(store.getState())
    for (let i = 0; i < 10; i++) {
      store.dispatch(toggleCompleted(0))
      selectorOriginal(store.getState())
    }
    expect(selectorOriginal.recomputations()).toBe(11)
    expect(selectorOriginal.dependencyRecomputations()).toBe(11)
    const selectorDefaultParametric = createSelector(
      [(state: RootState, id: number) => id, (state: RootState) => state.todos],
      (id, todos) => todos.filter(todo => todo.id === id)
    )
    selectorDefaultParametric(store.getState(), 1)
    selectorDefaultParametric(store.getState(), 1)
    expect(selectorDefaultParametric.recomputations()).toBe(1)
    expect(selectorDefaultParametric.dependencyRecomputations()).toBe(1)
    selectorDefaultParametric(store.getState(), 2)
    selectorDefaultParametric(store.getState(), 1)
    expect(selectorDefaultParametric.recomputations()).toBe(2)
    expect(selectorDefaultParametric.dependencyRecomputations()).toBe(2)
    selectorDefaultParametric(store.getState(), 2)
    expect(selectorDefaultParametric.recomputations()).toBe(2)
    expect(selectorDefaultParametric.dependencyRecomputations()).toBe(2)
    const selectorDefaultParametricArgsWeakMap = createSelector(
      [(state: RootState, id: number) => id, (state: RootState) => state.todos],
      (id, todos) => todos.filter(todo => todo.id === id),
      { argsMemoize: weakMapMemoize }
    )
    const selectorDefaultParametricWeakMap = createSelector(
      [(state: RootState, id: number) => id, (state: RootState) => state.todos],
      (id, todos) => todos.filter(todo => todo.id === id),
      { memoize: weakMapMemoize }
    )
    selectorDefaultParametricArgsWeakMap(store.getState(), 1)
    selectorDefaultParametricArgsWeakMap(store.getState(), 1)
    expect(selectorDefaultParametricArgsWeakMap.recomputations()).toBe(1)
    expect(
      selectorDefaultParametricArgsWeakMap.dependencyRecomputations()
    ).toBe(1)
    selectorDefaultParametricArgsWeakMap(store.getState(), 2)
    selectorDefaultParametricArgsWeakMap(store.getState(), 1)
    expect(selectorDefaultParametricArgsWeakMap.recomputations()).toBe(2)
    expect(
      selectorDefaultParametricArgsWeakMap.dependencyRecomputations()
    ).toBe(2)
    selectorDefaultParametricArgsWeakMap(store.getState(), 2)
    // If we call the selector with 1, then 2, then 1 and back to 2 again,
    // `lruMemoize` will recompute a total of 4 times,
    // but weakMapMemoize will recompute only twice.
    expect(selectorDefaultParametricArgsWeakMap.recomputations()).toBe(2)
    expect(
      selectorDefaultParametricArgsWeakMap.dependencyRecomputations()
    ).toBe(2)
    for (let i = 0; i < 10; i++) {
      selectorDefaultParametricArgsWeakMap(store.getState(), 1)
      selectorDefaultParametricArgsWeakMap(store.getState(), 2)
      selectorDefaultParametricArgsWeakMap(store.getState(), 3)
      selectorDefaultParametricArgsWeakMap(store.getState(), 4)
      selectorDefaultParametricArgsWeakMap(store.getState(), 5)
    }
    expect(selectorDefaultParametricArgsWeakMap.recomputations()).toBe(5)
    expect(
      selectorDefaultParametricArgsWeakMap.dependencyRecomputations()
    ).toBe(5)
    for (let i = 0; i < 10; i++) {
      selectorDefaultParametric(store.getState(), 1)
      selectorDefaultParametric(store.getState(), 2)
      selectorDefaultParametric(store.getState(), 3)
      selectorDefaultParametric(store.getState(), 4)
      selectorDefaultParametric(store.getState(), 5)
    }
    expect(selectorDefaultParametric.recomputations()).toBe(5)
    expect(selectorDefaultParametric.dependencyRecomputations()).toBe(5)
    for (let i = 0; i < 10; i++) {
      selectorDefaultParametricWeakMap(store.getState(), 1)
      selectorDefaultParametricWeakMap(store.getState(), 2)
      selectorDefaultParametricWeakMap(store.getState(), 3)
      selectorDefaultParametricWeakMap(store.getState(), 4)
      selectorDefaultParametricWeakMap(store.getState(), 5)
    }
    expect(selectorDefaultParametricWeakMap.recomputations()).toBe(5)
    expect(selectorDefaultParametricWeakMap.dependencyRecomputations()).toBe(5)
  })

  localTest('passing argsMemoize to createSelectorCreator', ({ store }) => {
    const state = store.getState()
    const createSelectorMicroMemoize = createSelectorCreator({
      memoize: microMemoize,
      memoizeOptions: { isEqual: (a, b) => a === b },
      argsMemoize: microMemoize,
      argsMemoizeOptions: { isEqual: (a, b) => a === b }
    })
    const selectorMicroMemoize = createSelectorMicroMemoize(
      (state: RootState) => state.todos,
      todos => todos.map(({ id }) => id)
    )
    expect(selectorMicroMemoize(state)).to.be.an('array').that.is.not.empty
    // Checking existence of fields related to `argsMemoize`
    expect(selectorMicroMemoize.cache).to.be.an('object')
    expect(selectorMicroMemoize.fn).to.be.a('function')
    expect(selectorMicroMemoize.isMemoized).to.be.true
    expect(selectorMicroMemoize.options).to.be.an('object')
    // @ts-expect-error
    expect(selectorMicroMemoize.clearCache).toBeUndefined()
    expect(selectorMicroMemoize.memoizedResultFunc).to.be.a('function')
    // Checking existence of fields related to `memoize`
    expect(selectorMicroMemoize.memoizedResultFunc.cache).to.be.an('object')
    expect(selectorMicroMemoize.memoizedResultFunc.fn).to.be.a('function')
    expect(selectorMicroMemoize.memoizedResultFunc.isMemoized).to.be.true
    expect(selectorMicroMemoize.memoizedResultFunc.options).to.be.an('object')
    // @ts-expect-error
    expect(selectorMicroMemoize.memoizedResultFunc.clearCache).toBeUndefined()
    // Checking existence of fields related to the actual memoized selector
    expect(selectorMicroMemoize.dependencies).to.be.an('array').that.is.not
      .empty
    expect(selectorMicroMemoize.lastResult()).to.be.an('array').that.is.not
      .empty
    expect(
      selectorMicroMemoize.memoizedResultFunc([
        {
          id: 0,
          completed: true,
          title: 'Practice telekinesis for 15 minutes',
          description: 'Just do it'
        }
      ])
    ).to.be.an('array').that.is.not.empty
    expect(selectorMicroMemoize.recomputations()).to.be.a('number')
    expect(selectorMicroMemoize.dependencyRecomputations()).to.be.a('number')
    expect(selectorMicroMemoize.resultFunc).to.be.a('function')
    expect(
      selectorMicroMemoize.resultFunc([
        {
          id: 0,
          completed: true,
          title: 'Practice telekinesis for 15 minutes',
          description: 'Just do it'
        }
      ])
    ).to.be.an('array').that.is.not.empty

    const selectorMicroMemoizeOverridden = createSelectorMicroMemoize(
      [(state: RootState) => state.todos],
      todos => todos.map(({ id }) => id),
      { memoize: lruMemoize, argsMemoize: lruMemoize }
    )
    expect(selectorMicroMemoizeOverridden(state)).to.be.an('array').that.is.not
      .empty
    // Checking existence of fields related to `argsMemoize`
    expect(selectorMicroMemoizeOverridden.clearCache).to.be.a('function')
    // @ts-expect-error
    expect(selectorMicroMemoizeOverridden.cache).toBeUndefined()
    // @ts-expect-error
    expect(selectorMicroMemoizeOverridden.fn).toBeUndefined()
    // @ts-expect-error
    expect(selectorMicroMemoizeOverridden.isMemoized).toBeUndefined()
    // @ts-expect-error
    expect(selectorMicroMemoizeOverridden.options).toBeUndefined()
    // Checking existence of fields related to `memoize`
    expect(
      selectorMicroMemoizeOverridden.memoizedResultFunc.clearCache
    ).to.be.a('function')
    expect(
      // @ts-expect-error
      selectorMicroMemoizeOverridden.memoizedResultFunc.cache
    ).toBeUndefined()
    // @ts-expect-error
    expect(selectorMicroMemoizeOverridden.memoizedResultFunc.fn).toBeUndefined()
    expect(
      // @ts-expect-error
      selectorMicroMemoizeOverridden.memoizedResultFunc.isMemoized
    ).toBeUndefined()
    expect(
      // @ts-expect-error
      selectorMicroMemoizeOverridden.memoizedResultFunc.options
    ).toBeUndefined()
    // Checking existence of fields related to the actual memoized selector
    expect(selectorMicroMemoizeOverridden.dependencies).to.be.an('array').that
      .is.not.empty
    expect(selectorMicroMemoizeOverridden.lastResult()).to.be.an('array').that
      .is.not.empty
    expect(
      selectorMicroMemoizeOverridden.memoizedResultFunc([
        {
          id: 0,
          completed: true,
          title: 'Practice telekinesis for 15 minutes',
          description: 'Just do it'
        }
      ])
    ).to.be.an('array').that.is.not.empty
    expect(selectorMicroMemoizeOverridden.recomputations()).to.be.a('number')
    expect(selectorMicroMemoizeOverridden.dependencyRecomputations()).to.be.a(
      'number'
    )
    expect(
      selectorMicroMemoizeOverridden.resultFunc([
        {
          id: 0,
          completed: true,
          title: 'Practice telekinesis for 15 minutes',
          description: 'Just do it'
        }
      ])
    ).to.be.an('array').that.is.not.empty

    const selectorMicroMemoizeOverrideArgsMemoizeOnly =
      createSelectorMicroMemoize(
        (state: RootState) => state.todos,
        todos => todos.map(({ id }) => id),
        {
          argsMemoize: lruMemoize,
          argsMemoizeOptions: { resultEqualityCheck: (a, b) => a === b }
        }
      )
    expect(selectorMicroMemoizeOverrideArgsMemoizeOnly(state)).to.be.an('array')
      .that.is.not.empty
    // Checking existence of fields related to `argsMemoize`
    expect(selectorMicroMemoizeOverrideArgsMemoizeOnly.clearCache).to.be.a(
      'function'
    )
    // @ts-expect-error
    expect(selectorMicroMemoizeOverrideArgsMemoizeOnly.cache).toBeUndefined()
    // @ts-expect-error
    expect(selectorMicroMemoizeOverrideArgsMemoizeOnly.fn).toBeUndefined()
    expect(
      // @ts-expect-error
      selectorMicroMemoizeOverrideArgsMemoizeOnly.isMemoized
    ).toBeUndefined()
    // @ts-expect-error
    expect(selectorMicroMemoizeOverrideArgsMemoizeOnly.options).toBeUndefined()
    expect(
      // Checking existence of fields related to `memoize`
      // @ts-expect-error Note that since we did not override `memoize` in the options object,
      // memoizedResultFunc.clearCache becomes an invalid field access, and we get `cache`, `fn`, `isMemoized` and `options` instead.
      selectorMicroMemoizeOverrideArgsMemoizeOnly.memoizedResultFunc.clearCache
    ).toBeUndefined()
    expect(
      selectorMicroMemoizeOverrideArgsMemoizeOnly.memoizedResultFunc.cache
    ).to.be.a('object')
    expect(
      selectorMicroMemoizeOverrideArgsMemoizeOnly.memoizedResultFunc.fn
    ).to.be.a('function')
    expect(
      selectorMicroMemoizeOverrideArgsMemoizeOnly.memoizedResultFunc.isMemoized
    ).to.be.true
    expect(
      selectorMicroMemoizeOverrideArgsMemoizeOnly.memoizedResultFunc.options
    ).to.be.a('object')
    // Checking existence of fields related to the actual memoized selector
    expect(selectorMicroMemoizeOverrideArgsMemoizeOnly.dependencies).to.be.an(
      'array'
    ).that.is.not.empty
    expect(selectorMicroMemoizeOverrideArgsMemoizeOnly.lastResult()).to.be.an(
      'array'
    ).that.is.not.empty
    expect(
      selectorMicroMemoizeOverrideArgsMemoizeOnly.memoizedResultFunc([
        {
          id: 0,
          completed: true,
          title: 'Practice telekinesis for 15 minutes',
          description: 'Just do it'
        }
      ])
    ).to.be.an('array').that.is.not.empty
    expect(
      selectorMicroMemoizeOverrideArgsMemoizeOnly.recomputations()
    ).to.be.a('number')
    expect(
      selectorMicroMemoizeOverrideArgsMemoizeOnly.dependencyRecomputations()
    ).to.be.a('number')
    expect(
      selectorMicroMemoizeOverrideArgsMemoizeOnly.resultFunc([
        {
          id: 0,
          completed: true,
          title: 'Practice telekinesis for 15 minutes',
          description: 'Just do it'
        }
      ])
    ).to.be.an('array').that.is.not.empty

    const selectorMicroMemoizeOverrideMemoizeOnly = createSelectorMicroMemoize(
      [(state: RootState) => state.todos],
      todos => todos.map(({ id }) => id),
      { memoize: lruMemoize }
    )
    expect(selectorMicroMemoizeOverrideMemoizeOnly(state)).to.be.an('array')
      .that.is.not.empty
    // Checking existence of fields related to `argsMemoize`
    // @ts-expect-error Note that since we did not override `argsMemoize` in the options object,
    // selector.clearCache becomes an invalid field access, and we get `cache`, `fn`, `isMemoized` and `options` instead.
    expect(selectorMicroMemoizeOverrideMemoizeOnly.clearCache).toBeUndefined()
    expect(selectorMicroMemoizeOverrideMemoizeOnly).to.have.all.keys([
      'cache',
      'fn',
      'isMemoized',
      'options',
      'resultFunc',
      'memoizedResultFunc',
      'lastResult',
      'dependencies',
      'recomputations',
      'resetRecomputations',
      'memoize',
      'argsMemoize',
      'dependencyRecomputations',
      'resetDependencyRecomputations'
    ])
    expect(selectorMicroMemoizeOverrideMemoizeOnly.cache).to.be.an('object')
    expect(selectorMicroMemoizeOverrideMemoizeOnly.fn).to.be.a('function')
    expect(selectorMicroMemoizeOverrideMemoizeOnly.isMemoized).to.be.true
    expect(selectorMicroMemoizeOverrideMemoizeOnly.options).to.be.an('object')
    // Checking existence of fields related to `memoize`
    expect(selectorMicroMemoizeOverrideMemoizeOnly.memoizedResultFunc)
      .to.be.a('function')
      .that.has.all.keys(['clearCache', 'resultsCount', 'resetResultsCount'])
    expect(
      selectorMicroMemoizeOverrideMemoizeOnly.memoizedResultFunc.clearCache
    ).to.be.a('function')
    // Checking existence of fields related to the actual memoized selector
    expect(selectorMicroMemoizeOverrideMemoizeOnly.dependencies).to.be.an(
      'array'
    ).that.is.not.empty
    expect(selectorMicroMemoizeOverrideMemoizeOnly.lastResult()).to.be.an(
      'array'
    ).that.is.not.empty
    expect(
      selectorMicroMemoizeOverrideMemoizeOnly.memoizedResultFunc([
        {
          id: 0,
          completed: true,
          title: 'Practice telekinesis for 15 minutes',
          description: 'Just do it'
        }
      ])
    ).to.be.an('array').that.is.not.empty
    expect(selectorMicroMemoizeOverrideMemoizeOnly.recomputations()).to.be.a(
      'number'
    )
    expect(
      selectorMicroMemoizeOverrideMemoizeOnly.dependencyRecomputations()
    ).to.be.a('number')
    expect(
      selectorMicroMemoizeOverrideMemoizeOnly.resultFunc([
        {
          id: 0,
          completed: true,
          title: 'Practice telekinesis for 15 minutes',
          description: 'Just do it'
        }
      ])
    ).to.be.an('array').that.is.not.empty
  })

  localTest(
    'pass options object to createSelectorCreator ',
    ({ store, state }) => {
      const createSelectorMicro = createSelectorCreator({
        memoize: microMemoize,
        memoizeOptions: { isEqual: (a, b) => a === b }
      })
      const selectorMicro = createSelectorMicro(
        [(state: RootState) => state.todos],
        todos => todos.map(({ id }) => id)
      )
      const selector = createSelector(
        [(state: RootState) => state.todos],
        todos => todos.map(({ id }) => id)
      )
      const selector1 = createSelector(
        [(state: RootState) => state.todos],
        todos => todos.map(({ id }) => id),
        { memoize: weakMapMemoize }
      )
      expect(() =>
        //@ts-expect-error
        createSelectorMicro([(state: RootState) => state.todos], 'a')
      ).toThrowError(
        TypeError(
          `createSelector expects an output function after the inputs, but received: [string]`
        )
      )
      const selectorDefault = createSelector(
        (state: RootState) => state.users,
        users => users.user.details.preferences.notifications.push.frequency
      )
      const selectorDefault1 = createSelector(
        (state: RootState) => state.users.user,
        user => user.details.preferences.notifications.push.frequency
      )
      let called = 0
      const selectorDefault2 = createSelector(
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => {
          called++
          return state.users
        },
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState) => state.users,
        (state: RootState, id: number) => state.users,
        users => {
          return users.user.details.preferences.notifications.push.frequency
        },
        { devModeChecks: { inputStabilityCheck: 'never' } }
      )
      const start = performance.now()
      for (let i = 0; i < 10_000_000; i++) {
        selectorDefault(state)
      }
      expect(performance.now() - start).toBeLessThan(1000)
      selectorDefault1(state)
      const stateBeforeChange = store.getState()
      selectorDefault2(store.getState(), 0)
      const stateBeforeChange1 = store.getState()
      store.dispatch(toggleCompleted(0))
      const stateAfterChange = store.getState()
      expect(stateBeforeChange1).not.toBe(stateAfterChange)
      expect(stateBeforeChange1.alerts).toBe(stateAfterChange.alerts)
      expect(stateBeforeChange1.todos[1]).toBe(stateAfterChange.todos[1])
      expect(stateBeforeChange1).toBe(stateBeforeChange)
      expect(stateBeforeChange1.alerts).toBe(stateBeforeChange.alerts)
    }
  )
})

describe('Dev-mode checks', () => {
  test.each(['development', 'production'])(
    'reads NODE_ENV only on the first recomputation when no check runs always (NODE_ENV=%s)',
    nodeEnv => {
      const env = process.env
      let nodeEnvReads = 0
      process.env = new Proxy(env, {
        get(target, key) {
          if (key === 'NODE_ENV') {
            nodeEnvReads++
            return nodeEnv
          }
          return Reflect.get(target, key)
        }
      })

      try {
        const selector = createSelector([(n: number) => n], n => n * 2, {
          memoize: lruMemoize,
          argsMemoize: lruMemoize
        })

        expect(selector(1)).toBe(2)
        expect(selector(2)).toBe(4)
        expect(selector(3)).toBe(6)

        expect(nodeEnvReads).toBe(1)
      } finally {
        process.env = env
      }
    }
  )

  test('preserves creator devModeChecks when a selector overrides a different check', () => {
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const createNoStabilitySelector = createSelectorCreator({
        memoize: weakMapMemoize,
        devModeChecks: { inputStabilityCheck: 'never' }
      })

      const selector = createNoStabilitySelector(
        [(state: StateA) => ({ a: state.a })],
        input => input,
        { devModeChecks: { identityFunctionCheck: 'never' } }
      )

      expect(selector({ a: 1 })).toEqual({ a: 1 })
      expect(consoleSpy).not.toHaveBeenCalled()
    } finally {
      consoleSpy.mockRestore()
    }
  })

  test('keeps creator always checks active when a selector overrides another check', () => {
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const createStrictSelector = createSelectorCreator({
        memoize: weakMapMemoize,
        devModeChecks: { inputStabilityCheck: 'always' }
      })

      const selector = createStrictSelector(
        [(state: StateA) => ({ a: state.a })],
        input => input,
        { devModeChecks: { identityFunctionCheck: 'never' } }
      )

      selector({ a: 1 })
      selector({ a: 2 })
      expect(consoleSpy).toHaveBeenCalledTimes(2)
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'An input selector returned a different result'
        ),
        expect.anything()
      )
    } finally {
      consoleSpy.mockRestore()
    }
  })

  test('falls back to creator devModeChecks for empty or undefined selector devModeChecks and lets direct keys override', () => {
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const createSilentSelector = createSelectorCreator({
        memoize: weakMapMemoize,
        devModeChecks: {
          inputStabilityCheck: 'never',
          identityFunctionCheck: 'never'
        }
      })

      const withEmpty = createSilentSelector(
        [(state: StateA) => ({ a: state.a })],
        input => input,
        { devModeChecks: {} }
      )
      const withUndefined = createSilentSelector(
        [(state: StateA) => ({ a: state.a })],
        input => input,
        { devModeChecks: undefined }
      )
      withEmpty({ a: 1 })
      withUndefined({ a: 1 })
      expect(consoleSpy).not.toHaveBeenCalled()

      // Direct key still overrides creator setting.
      const withOverride = createSilentSelector(
        [(state: StateA) => ({ a: state.a })],
        input => input,
        { devModeChecks: { inputStabilityCheck: 'once' } }
      )
      withOverride({ a: 1 })
      expect(consoleSpy).toHaveBeenCalledTimes(1)
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'An input selector returned a different result'
        ),
        expect.anything()
      )

      // Explicit undefined on selector still silences a creator 'always' check.
      consoleSpy.mockClear()
      const createAlwaysSelector = createSelectorCreator({
        memoize: weakMapMemoize,
        devModeChecks: { identityFunctionCheck: 'always' }
      })
      const withExplicitUndefined = createAlwaysSelector(
        [(state: StateA) => state.a],
        a => a,
        { devModeChecks: { identityFunctionCheck: undefined } }
      )
      withExplicitUndefined({ a: 1 })
      expect(consoleSpy).not.toHaveBeenCalled()

      // Explicit undefined on creator is preserved when selector overrides another check.
      const createExplicitUndefinedCreator = createSelectorCreator({
        memoize: weakMapMemoize,
        devModeChecks: { inputStabilityCheck: undefined }
      })
      const preservesCreatorUndefined = createExplicitUndefinedCreator(
        [(state: StateA) => ({ a: state.a })],
        input => input,
        { devModeChecks: { identityFunctionCheck: 'never' } }
      )
      preservesCreatorUndefined({ a: 1 })
      expect(consoleSpy).not.toHaveBeenCalled()

      // Passing null as options does not throw and keeps creator devModeChecks.
      const defaultWithNullOptions = createSelector(
        [(state: StateA) => state.a],
        a => a * 2,
        null as any
      )
      expect(defaultWithNullOptions({ a: 2 })).toBe(4)

      const creatorWithNullOptions = createSilentSelector(
        [(state: StateA) => ({ a: state.a })],
        input => input,
        null as any
      )
      expect(creatorWithNullOptions({ a: 1 })).toEqual({ a: 1 })
      expect(consoleSpy).not.toHaveBeenCalled()
    } finally {
      consoleSpy.mockRestore()
    }
  })

  test('reads creator devModeChecks getters lazily, skips shadowed getters, and reads outer devModeChecks once', () => {
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      let creatorOuterReads = 0
      let directOuterReads = 0
      let creatorIdentityReads = 0
      let creatorStabilityReads = 0
      const createDynamicSelector = createSelectorCreator({
        memoize: weakMapMemoize,
        get devModeChecks() {
          creatorOuterReads++
          return {
            get identityFunctionCheck() {
              creatorIdentityReads++
              return 'never' as const
            },
            get inputStabilityCheck() {
              creatorStabilityReads++
              return 'never' as const
            }
          }
        }
      })

      const selector = createDynamicSelector(
        [(state: StateA) => ({ a: state.a })],
        input => input,
        {
          get devModeChecks() {
            directOuterReads++
            return { identityFunctionCheck: 'never' as const }
          }
        }
      )

      // Outer devModeChecks options are each read once; inner check getters are not read eagerly.
      expect(creatorOuterReads).toBe(1)
      expect(directOuterReads).toBe(1)
      expect(creatorIdentityReads).toBe(0)
      expect(creatorStabilityReads).toBe(0)

      selector({ a: 1 })
      selector({ a: 2 })

      // Shadowed creator getter is never called; inherited getter is read once per recomputation.
      expect(creatorOuterReads).toBe(1)
      expect(directOuterReads).toBe(1)
      expect(creatorIdentityReads).toBe(0)
      expect(creatorStabilityReads).toBe(2)
      expect(consoleSpy).not.toHaveBeenCalled()
    } finally {
      consoleSpy.mockRestore()
    }
  })
})
