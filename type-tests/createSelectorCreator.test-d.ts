import lodashMemoize from 'lodash/memoize'
import memoizeOne from 'memoize-one'
import microMemoize from 'micro-memoize'
import {
  createSelector,
  createSelectorCreator,
  lruMemoize,
  weakMapMemoize
} from 'reselect'
import type { CreateSelectorOptions } from 'reselect'
import { describe, expectTypeOf, test } from 'vitest'

interface RootState {
  todos: { id: number; completed: boolean }[]
  alerts: { id: number; read: boolean }[]
}

const state: RootState = {
  todos: [
    { id: 0, completed: false },
    { id: 1, completed: true }
  ],
  alerts: [
    { id: 0, read: false },
    { id: 1, read: true }
  ]
}

describe('createSelectorCreator', () => {
  test('options object as argument', () => {
    const createSelectorDefault = createSelectorCreator({
      memoize: lruMemoize
    })
    const createSelectorWeakMap = createSelectorCreator({
      memoize: weakMapMemoize
    })
    const createSelectorMicro = createSelectorCreator({
      memoize: microMemoize
    })
    const createSelectorOne = createSelectorCreator({
      memoize: memoizeOne
    })
    const createSelectorLodash = createSelectorCreator({
      memoize: lodashMemoize
    })
  })

  test('memoize function as argument', () => {
    const createSelectorDefault = createSelectorCreator(lruMemoize)
    const createSelectorWeakMap = createSelectorCreator(weakMapMemoize)
    const createSelectorMicro = createSelectorCreator(microMemoize)
    const createSelectorOne = createSelectorCreator(memoizeOne)
    const createSelectorLodash = createSelectorCreator(lodashMemoize)
  })

  test('array overload accepts forwarded optional options', () => {
    const makeSelectTodoCount = (options?: CreateSelectorOptions) =>
      createSelector(
        [(state: RootState) => state.todos],
        todos => todos.length,
        options
      )

    expectTypeOf(makeSelectTodoCount()).returns.toEqualTypeOf<number>()
    expectTypeOf(makeSelectTodoCount()(state)).toEqualTypeOf<number>()
  })

  test('requires an argument needed by any input selector, in either order', () => {
    const selectTodo = (state: RootState, index = 0) => state.todos[index]
    const selectAlert = (state: RootState, index: number) => state.alerts[index]

    const first = createSelector([selectTodo, selectAlert], (todo, alert) => ({
      todo,
      alert
    }))
    const second = createSelector([selectAlert, selectTodo], (alert, todo) => ({
      todo,
      alert
    }))

    expectTypeOf(first).parameters.toEqualTypeOf<[RootState, number]>()
    expectTypeOf(second).parameters.toEqualTypeOf<[RootState, number]>()
  })

  test('keeps trailing arguments optional when no input requires them', () => {
    const selectTodos = (state: RootState, start = 0, end?: number) =>
      state.todos.slice(start, end)
    const selectAlert = (state: RootState, index: number) => state.alerts[index]
    const select = createSelector(
      [selectTodos, selectAlert],
      (todos, alert) => ({
        todos,
        alert
      })
    )

    expectTypeOf(select).parameters.toEqualTypeOf<
      [RootState, number, number?]
    >()
    const optional = createSelector([selectTodos], todos => todos.length)
    expectTypeOf(optional).parameters.toEqualTypeOf<
      [RootState, number?, number?]
    >()
  })
})
