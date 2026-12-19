import microMemoize from 'micro-memoize'
import { createSelector, createStructuredSelector, lruMemoize } from 'reselect'
import { describe, expectTypeOf, test } from 'vitest'

interface RootState {
  todos: {
    id: number
    completed: boolean
  }[]
}

const state: RootState = {
  todos: [
    { id: 0, completed: false },
    { id: 1, completed: false }
  ]
}

describe('deep nesting', () => {
  test('Deep Nesting First And Second createSelector Overload', () => {
    type State = { foo: string }
    const readOne = (state: State) => state.foo

    const selector0 = createSelector(readOne, one => one)
    const selector1 = createSelector(selector0, s => s)
    const selector2 = createSelector(selector1, s => s)
    const selector3 = createSelector(selector2, s => s)
    const selector4 = createSelector(selector3, s => s)
    const selector5 = createSelector(selector4, s => s)
    const selector6 = createSelector(selector5, s => s)
    const selector7 = createSelector(selector6, s => s)
    const selector8 = createSelector(selector7, s => s)
    const selector9 = createSelector(selector8, s => s)
    const selector10 = createSelector(selector9, s => s, {
      memoize: microMemoize
    })
    selector10.dependencies[0].dependencies[0].dependencies[0].dependencies[0]
      .dependencies[0].dependencies[0].dependencies[0].dependencies[0]
      .dependencies[0].dependencies[0].memoizedResultFunc.clearCache
    const selector11 = createSelector(selector10, s => s)
    const selector12 = createSelector(selector11, s => s)
    const selector13 = createSelector(selector12, s => s)
    const selector14 = createSelector(selector13, s => s)
    const selector15 = createSelector(selector14, s => s)
    const selector16 = createSelector(selector15, s => s)
    const selector17 = createSelector(selector16, s => s)
    const selector18 = createSelector(selector17, s => s)
    const selector19 = createSelector(selector18, s => s)
    const selector20 = createSelector(selector19, s => s)
    selector20.dependencies[0].dependencies[0].dependencies[0].dependencies[0]
      .dependencies[0].dependencies[0].dependencies[0].dependencies[0]
      .dependencies[0].dependencies[0].memoizedResultFunc.cache
    const selector21 = createSelector(selector20, s => s)
    const selector22 = createSelector(selector21, s => s)
    const selector23 = createSelector(selector22, s => s)
    const selector24 = createSelector(selector23, s => s)
    const selector25 = createSelector(selector24, s => s)
    const selector26 = createSelector(selector25, s => s)
    const selector27 = createSelector(selector26, s => s)
    const selector28 = createSelector(selector27, s => s)
    const selector29 = createSelector(selector28, s => s)
    const selector30 = createSelector(selector29, s => s)
    selector30.dependencies[0].dependencies[0].dependencies[0].dependencies[0]
      .dependencies[0].dependencies[0].dependencies[0].dependencies[0]
      .dependencies[0].dependencies[0].dependencies[0].dependencies[0]
      .dependencies[0].dependencies[0].dependencies[0].dependencies[0]
      .dependencies[0].dependencies[0].dependencies[0].dependencies[0]
      .dependencies[0].dependencies[0].dependencies[0].dependencies[0]
      .dependencies[0].dependencies[0].dependencies[0].dependencies[0]
      .dependencies[0].dependencies[0].memoizedResultFunc.clearCache
  })
  test('Deep Nesting Second createSelector Overload', () => {
    type State = { foo: string }
    const readOne = (state: State) => state.foo

    const selector0 = createSelector(readOne, one => one)
    const selector1 = createSelector(selector0, s => s, {
      memoize: lruMemoize
    })
    const selector2 = createSelector(selector1, s => s, {
      memoize: lruMemoize
    })
    const selector3 = createSelector(selector2, s => s, {
      memoize: lruMemoize
    })
    const selector4 = createSelector(selector3, s => s, {
      memoize: lruMemoize
    })
    const selector5 = createSelector(selector4, s => s, {
      memoize: lruMemoize
    })
    const selector6 = createSelector(selector5, s => s, {
      memoize: lruMemoize
    })
    const selector7 = createSelector(selector6, s => s, {
      memoize: lruMemoize
    })
    const selector8 = createSelector(selector7, s => s, {
      memoize: lruMemoize
    })
    const selector9 = createSelector(selector8, s => s, {
      memoize: lruMemoize
    })
    const selector10 = createSelector(selector9, s => s, {
      memoize: lruMemoize
    })
    const selector11 = createSelector(selector10, s => s, {
      memoize: lruMemoize
    })
    const selector12 = createSelector(selector11, s => s, {
      memoize: lruMemoize
    })
    const selector13 = createSelector(selector12, s => s, {
      memoize: lruMemoize
    })
    const selector14 = createSelector(selector13, s => s, {
      memoize: lruMemoize
    })
    const selector15 = createSelector(selector14, s => s, {
      memoize: lruMemoize
    })
    const selector16 = createSelector(selector15, s => s, {
      memoize: lruMemoize
    })
    const selector17 = createSelector(selector16, s => s, {
      memoize: lruMemoize
    })
    const selector18 = createSelector(selector17, s => s, {
      memoize: lruMemoize
    })
    const selector19 = createSelector(selector18, s => s, {
      memoize: lruMemoize
    })
    const selector20 = createSelector(selector19, s => s, {
      memoize: lruMemoize
    })
    const selector21 = createSelector(selector20, s => s, {
      memoize: lruMemoize
    })
    const selector22 = createSelector(selector21, s => s, {
      memoize: lruMemoize
    })
    const selector23 = createSelector(selector22, s => s, {
      memoize: lruMemoize
    })
    const selector24 = createSelector(selector23, s => s, {
      memoize: lruMemoize
    })
    const selector25 = createSelector(selector24, s => s, {
      memoize: lruMemoize
    })
    const selector26 = createSelector(selector25, s => s, {
      memoize: lruMemoize
    })
    const selector27 = createSelector(selector26, s => s, {
      memoize: lruMemoize
    })
    const selector28 = createSelector(selector27, s => s, {
      memoize: lruMemoize
    })
    const selector29 = createSelector(selector28, s => s, {
      memoize: lruMemoize
    })
  })

  test('Deep Nesting Third createSelector Overload', () => {
    type State = { foo: string }
    const readOne = (state: State) => state.foo

    const selector0 = createSelector(readOne, one => one)
    const selector1 = createSelector([selector0], s => s)
    const selector2 = createSelector([selector1], s => s)
    const selector3 = createSelector([selector2], s => s)
    const selector4 = createSelector([selector3], s => s)
    const selector5 = createSelector([selector4], s => s)
    const selector6 = createSelector([selector5], s => s)
    const selector7 = createSelector([selector6], s => s)
    const selector8 = createSelector([selector7], s => s)
    const selector9 = createSelector([selector8], s => s)
    const selector10 = createSelector([selector9], s => s)
    const selector11 = createSelector([selector10], s => s)
    const selector12 = createSelector([selector11], s => s)
    const selector13 = createSelector([selector12], s => s)
    const selector14 = createSelector([selector13], s => s)
    const selector15 = createSelector([selector14], s => s)
    const selector16 = createSelector([selector15], s => s)
    const selector17 = createSelector([selector16], s => s)
    const selector18 = createSelector([selector17], s => s)
    const selector19 = createSelector([selector18], s => s)
    const selector20 = createSelector([selector19], s => s)
    const selector21 = createSelector([selector20], s => s)
    const selector22 = createSelector([selector21], s => s)
    const selector23 = createSelector([selector22], s => s)
    const selector24 = createSelector([selector23], s => s)
    const selector25 = createSelector([selector24], s => s)
    const selector26 = createSelector([selector25], s => s)
    const selector27 = createSelector([selector26], s => s)
    const selector28 = createSelector([selector27], s => s)
    const selector29 = createSelector([selector28], s => s)
    const selector30 = createSelector([selector29], s => s)
  })

  test('createSelector Parameter Limit', () => {
    const selector = createSelector(
      (state: { testString: string }) => state.testString,
      (state: { testNumber: number }) => state.testNumber,
      (state: { testBoolean: boolean }) => state.testBoolean,
      (state: { testString: string }) => state.testString,
      (state: { testString: string }) => state.testString,
      (state: { testString: string }) => state.testString,
      (state: { testString: string }) => state.testString,
      (state: { testNumber: number }) => state.testNumber,
      (state: { testStringArray: string[] }) => state.testStringArray,
      (state: { testString: string }) => state.testString,
      (state: { testNumber: number }) => state.testNumber,
      (state: { testBoolean: boolean }) => state.testBoolean,
      (state: { testString: string }) => state.testString,
      (state: { testString: string }) => state.testString,
      (state: { testString: string }) => state.testString,
      (state: { testString: string }) => state.testString,
      (state: { testNumber: number }) => state.testNumber,
      (state: { testStringArray: string[] }) => state.testStringArray,
      (state: { testString: string }) => state.testString,
      (state: { testNumber: number }) => state.testNumber,
      (state: { testBoolean: boolean }) => state.testBoolean,
      (state: { testString: string }) => state.testString,
      (state: { testString: string }) => state.testString,
      (state: { testString: string }) => state.testString,
      (state: { testString: string }) => state.testString,
      (state: { testNumber: number }) => state.testNumber,
      (state: { testStringArray: string[] }) => state.testStringArray,
      (state: { testString: string }) => state.testString,
      (state: { testNumber: number }) => state.testNumber,
      (state: { testBoolean: boolean }) => state.testBoolean,
      (state: { testString: string }) => state.testString,
      (state: { testString: string }) => state.testString,
      (state: { testString: string }) => state.testString,
      (state: { testString: string }) => state.testString,
      (state: { testNumber: number }) => state.testNumber,
      (state: { testStringArray: string[] }) => state.testStringArray,
      (
        foo1: string,
        foo2: number,
        foo3: boolean,
        foo4: string,
        foo5: string,
        foo6: string,
        foo7: string,
        foo8: number,
        foo9: string[],
        foo10: string,
        foo11: number,
        foo12: boolean,
        foo13: string,
        foo14: string,
        foo15: string,
        foo16: string,
        foo17: number,
        foo18: string[],
        foo19: string,
        foo20: number,
        foo21: boolean,
        foo22: string,
        foo23: string,
        foo24: string,
        foo25: string,
        foo26: number,
        foo27: string[],
        foo28: string,
        foo29: number,
        foo30: boolean,
        foo31: string,
        foo32: string,
        foo33: string,
        foo34: string,
        foo35: number,
        foo36: string[]
      ) => {
        return {
          foo1,
          foo2,
          foo3,
          foo4,
          foo5,
          foo6,
          foo7,
          foo8,
          foo9,
          foo10,
          foo11,
          foo12,
          foo13,
          foo14,
          foo15,
          foo16,
          foo17,
          foo18,
          foo19,
          foo20,
          foo21,
          foo22,
          foo23,
          foo24,
          foo25,
          foo26,
          foo27,
          foo28,
          foo29,
          foo30,
          foo31,
          foo32,
          foo33,
          foo34,
          foo35,
          foo36
        }
      }
    )
  })
})

describe('many input selectors', () => {
  type State = { value: number }

  test('createStructuredSelector with 60 keys', () => {
    const selector = createStructuredSelector({
      key1: (state: State) => state.value,
      key2: (state: State) => state.value,
      key3: (state: State) => state.value,
      key4: (state: State) => state.value,
      key5: (state: State) => state.value,
      key6: (state: State) => state.value,
      key7: (state: State) => state.value,
      key8: (state: State) => state.value,
      key9: (state: State) => state.value,
      key10: (state: State) => state.value,
      key11: (state: State) => state.value,
      key12: (state: State) => state.value,
      key13: (state: State) => state.value,
      key14: (state: State) => state.value,
      key15: (state: State) => state.value,
      key16: (state: State) => state.value,
      key17: (state: State) => state.value,
      key18: (state: State) => state.value,
      key19: (state: State) => state.value,
      key20: (state: State) => state.value,
      key21: (state: State) => state.value,
      key22: (state: State) => state.value,
      key23: (state: State) => state.value,
      key24: (state: State) => state.value,
      key25: (state: State) => state.value,
      key26: (state: State) => state.value,
      key27: (state: State) => state.value,
      key28: (state: State) => state.value,
      key29: (state: State) => state.value,
      key30: (state: State) => state.value,
      key31: (state: State) => state.value,
      key32: (state: State) => state.value,
      key33: (state: State) => state.value,
      key34: (state: State) => state.value,
      key35: (state: State) => state.value,
      key36: (state: State) => state.value,
      key37: (state: State) => state.value,
      key38: (state: State) => state.value,
      key39: (state: State) => state.value,
      key40: (state: State) => state.value,
      key41: (state: State) => state.value,
      key42: (state: State) => state.value,
      key43: (state: State) => state.value,
      key44: (state: State) => state.value,
      key45: (state: State) => state.value,
      key46: (state: State) => state.value,
      key47: (state: State) => state.value,
      key48: (state: State) => state.value,
      key49: (state: State) => state.value,
      key50: (state: State) => state.value,
      key51: (state: State) => state.value,
      key52: (state: State) => state.value,
      key53: (state: State) => state.value,
      key54: (state: State) => state.value,
      key55: (state: State) => state.value,
      key56: (state: State) => state.value,
      key57: (state: State) => state.value,
      key58: (state: State) => state.value,
      key59: (state: State) => state.value,
      key60: (state: State) => state.value
    })

    expectTypeOf(selector.dependencies)
      .toHaveProperty('length')
      .toEqualTypeOf<60>()
    expectTypeOf(selector.memoizedResultFunc)
      .parameters.toHaveProperty('length')
      .toEqualTypeOf<60>()
    expectTypeOf(selector).returns.toHaveProperty('key60').toBeNumber()
  })

  test('createSelector with 60 input selectors', () => {
    const selector = createSelector(
      [
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State) => state.value,
        (state: State, id: number) => id
      ],
      (...values) => values.length
    )

    expectTypeOf(selector.dependencies)
      .toHaveProperty('length')
      .toEqualTypeOf<60>()
    expectTypeOf(selector).parameters.toEqualTypeOf<[State, number]>()
    expectTypeOf(selector).returns.toBeNumber()
  })
})
