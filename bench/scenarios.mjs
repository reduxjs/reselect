/**
 * Scenarios for one selector instance shared by many components: a list of N
 * `<TodoListItem>`s each calling `selectTodoById(state, id)`, and components
 * calling `selectItemsByCategory(state, category)` over a 1000-item array.
 *
 * One `pass` is one dispatch followed by one render of every component, in
 * order. Each render compares the result to that component's previous result,
 * as `useSelector` does, and counts a new reference as a re-render.
 *
 * The scenarios take the `reselect` module as an argument, so the counter spec
 * runs them against `src` and the benches run them against both bundles.
 * `EXPECTED` is the count table both of them check against.
 */

export const DISPATCHES = ['unrelated', 'one changed', 'item added']
/**
 * `weakMap, no args cache` passes a passthrough `argsMemoize`, so every call
 * runs the input selectors and goes straight to the results cache. It prices
 * the arguments cache for a shared selector, whose arguments differ on almost
 * every call. The `+ resultEquality` arms add a shallow `resultEqualityCheck`.
 * `per component` gives each component its own `lru 1` selector (the old
 * `useMemo` factory pattern); `per component, weakMap` does the same with the
 * default `createSelector`.
 */
export const ARMS = [
  'weakMap',
  'weakMap, no args cache',
  'weakMap + resultEquality',
  'lru 1',
  'lru K',
  'per component',
  'per component, weakMap',
  'per component, weakMap + resultEquality'
]

export const ITEM_COUNT = 1000
export const CATEGORIES = 5

const todoState = n => {
  const ids = Array.from({ length: n }, (_, id) => id)
  const entities = {}
  for (const id of ids) entities[id] = { id, title: 't' + id, done: false }
  return { todos: { ids, entities }, unrelated: 0 }
}

/**
 * `item added` keeps the list at N: the oldest todo leaves and a new id takes
 * its slot, so a component unmounts and a new one mounts with an id the cache
 * has not seen.
 */
const todoDispatch = {
  unrelated: (state, tick) => ({ ...state, unrelated: tick }),
  'one changed': (state, tick) => {
    const { ids, entities } = state.todos
    const id = ids[tick % ids.length]
    const todo = entities[id]
    return {
      ...state,
      todos: {
        ids,
        entities: { ...entities, [id]: { ...todo, done: !todo.done } }
      }
    }
  },
  'item added': (state, tick) => {
    const { ids, entities } = state.todos
    const slot = tick % ids.length
    const nextIds = ids.slice()
    const id = ids[slot] + ids.length
    nextIds[slot] = id
    const nextEntities = {}
    for (const each of nextIds) nextEntities[each] = entities[each]
    nextEntities[id] = { id, title: 't' + id, done: false }
    return { ...state, todos: { ids: nextIds, entities: nextEntities } }
  }
}

const categoryState = () => ({
  items: Array.from({ length: ITEM_COUNT }, (_, id) => ({
    id,
    category: id % CATEGORIES,
    value: 0
  })),
  nextId: ITEM_COUNT,
  unrelated: 0
})

/**
 * `item added` drops the first item and appends a new one. ITEM_COUNT is a
 * multiple of CATEGORIES, so the new item lands in the dropped item's category
 * and every category keeps its size.
 */
const categoryDispatch = {
  unrelated: (state, tick) => ({ ...state, unrelated: tick }),
  'one changed': (state, tick) => {
    const items = state.items.slice()
    const index = tick % items.length
    items[index] = { ...items[index], value: items[index].value + 1 }
    return { ...state, items }
  },
  'item added': state => {
    const items = state.items.slice(1)
    const id = state.nextId
    items.push({ id, category: id % CATEGORIES, value: 0 })
    return { ...state, items, nextId: id + 1 }
  }
}

/**
 * Builds the selector factory for one arm. `lru K` gives both caches room for
 * every distinct argument list in a pass: N ids, or CATEGORIES categories.
 */
const shallowEqual = (a, b) => {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  for (const key of keys) if (a[key] !== b[key]) return false
  return true
}

const passthrough = fn => fn

const arming = ({ createSelector, lruMemoize }, arm, k) => {
  if (arm === 'weakMap' || arm === 'per component, weakMap')
    return createSelector
  if (arm === 'weakMap, no args cache')
    return (inputs, combiner) =>
      createSelector(inputs, combiner, { argsMemoize: passthrough })
  if (arm.endsWith('+ resultEquality'))
    return (inputs, combiner) =>
      createSelector(inputs, combiner, {
        memoizeOptions: { resultEqualityCheck: shallowEqual }
      })
  const maxSize = arm === 'lru K' ? k : 1
  return (inputs, combiner) =>
    createSelector(inputs, combiner, {
      memoize: lruMemoize,
      memoizeOptions: { maxSize },
      argsMemoize: lruMemoize,
      argsMemoizeOptions: { maxSize }
    })
}

/**
 * Each scenario's `build(make, count)` returns one selector. `perComponent`
 * says what a component's argument is; the `per component` arm calls `build`
 * once per component and the others call it once.
 */
export const SCENARIOS = [
  {
    name: 'todo by id',
    family: 'todo',
    build: (make, count) =>
      make(
        [state => state.todos.entities, (_state, id) => id],
        (entities, id) => {
          count()
          return entities[id]
        }
      )
  },
  {
    name: 'todo by id, derived',
    family: 'todo',
    build: (make, count) =>
      make(
        [state => state.todos.entities, (_state, id) => id],
        (entities, id) => {
          count()
          const todo = entities[id]
          return { ...todo, label: todo.title + (todo.done ? ' (done)' : '') }
        }
      )
  },
  {
    name: 'todo by id, narrow input',
    family: 'todo',
    build: (make, count) =>
      make([(state, id) => state.todos.entities[id]], todo => {
        count()
        return { ...todo, label: todo.title + (todo.done ? ' (done)' : '') }
      })
  },
  {
    name: 'items by category',
    family: 'category',
    build: (make, count) =>
      make(
        [state => state.items, (_state, category) => category],
        (items, category) => {
          count()
          return items.filter(item => item.category === category)
        }
      )
  },
  {
    name: 'count by category (composed)',
    family: 'category',
    build: (make, count) => {
      const selectByCategory = make(
        [state => state.items, (_state, category) => category],
        (items, category) => {
          count()
          return items.filter(item => item.category === category)
        }
      )
      return make([selectByCategory], items => {
        count()
        return items.length
      })
    }
  },
  {
    name: 'items by category, new props object',
    family: 'category',
    propsObject: true,
    build: (make, count) =>
      make(
        [state => state.items, (_state, props) => props.category],
        (items, category) => {
          count()
          return items.filter(item => item.category === category)
        }
      )
  }
]

/**
 * One scenario instance. `pass(tick)` dispatches and renders every component,
 * and returns nothing; the counters are read through the getters.
 */
export const createScenario = (module, scenario, dispatch, arm, n) => {
  let recomputations = 0
  let newRefs = 0
  const count = () => {
    recomputations += 1
  }
  const isTodo = scenario.family === 'todo'
  const k = isTodo ? n : CATEGORIES
  const make = arming(module, arm, k)
  const dispatcher = (isTodo ? todoDispatch : categoryDispatch)[dispatch]
  let state = isTodo ? todoState(n) : categoryState()

  const perComponent = arm.startsWith('per component')
  const shared = perComponent ? null : scenario.build(make, count)
  const selectors = perComponent
    ? Array.from({ length: n }, () => scenario.build(make, count))
    : null
  const last = new Array(n).fill(undefined)
  let tick = 0

  const argFor = isTodo
    ? (current, slot) => current.todos.ids[slot]
    : scenario.propsObject
      ? (_current, slot) => ({ category: slot % CATEGORIES, sortBy: 'id' })
      : (_current, slot) => slot % CATEGORIES

  const pass = () => {
    state = dispatcher(state, tick)
    // A todo slot whose id changed is a new component: it mounts with no
    // previous result and, in the `per component` arm, a new selector.
    if (isTodo && dispatch === 'item added') {
      const slot = tick % n
      last[slot] = undefined
      if (perComponent) selectors[slot] = scenario.build(make, count)
    }
    tick += 1
    for (let slot = 0; slot < n; slot += 1) {
      const select = perComponent ? selectors[slot] : shared
      const result = select(state, argFor(state, slot))
      if (result !== last[slot]) {
        last[slot] = result
        newRefs += 1
      }
    }
  }

  return {
    pass,
    recomputations: () => recomputations,
    newRefs: () => newRefs
  }
}

/**
 * The same dispatch and render loop with a plain property read in place of the
 * selector. Counts one recomputation per pass so the harness can check that it
 * ran every pass.
 */
export const createScenarioFloor = (family, dispatch, n) => {
  const isTodo = family === 'todo'
  const dispatcher = (isTodo ? todoDispatch : categoryDispatch)[dispatch]
  let state = isTodo ? todoState(n) : categoryState()
  const last = new Array(n).fill(undefined)
  let recomputations = 0
  let newRefs = 0
  let tick = 0

  const pass = () => {
    state = dispatcher(state, tick)
    tick += 1
    recomputations += 1
    for (let slot = 0; slot < n; slot += 1) {
      const result = isTodo
        ? state.todos.entities[state.todos.ids[slot]]
        : state.items[slot]
      if (result !== last[slot]) {
        last[slot] = result
        newRefs += 1
      }
    }
  }

  return {
    pass,
    recomputations: () => recomputations,
    newRefs: () => newRefs
  }
}

/**
 * Counts for the first pass (cold caches) and for every pass after it, as
 * `{ recomputations: [first, steady], newRefs: [first, steady] }`.
 *
 * In `item added` the new todo's component mounts with no previous result, so
 * it always counts as a new reference.
 */
export const EXPECTED = (scenario, dispatch, arm, n) => {
  // Both use `weakMapMemoize` for the results, so they recompute as `weakMap`
  // does. `weakMapMemoize` keeps one last result per cache, not per key, so on
  // a shared selector `resultEqualityCheck` compares against the previous
  // call's result for a different argument and never matches.
  if (arm === 'weakMap, no args cache' || arm === 'weakMap + resultEquality')
    return baseExpected(scenario, dispatch, 'weakMap', n)
  if (arm === 'per component, weakMap')
    return baseExpected(scenario, dispatch, 'per component', n)
  if (arm === 'per component, weakMap + resultEquality') {
    const counts = baseExpected(scenario, dispatch, 'per component', n)
    const unrelated = dispatch === 'unrelated'
    // Equal results keep their reference: only the changed todo's component
    // (or the newly mounted one) re-renders, and for categories only the
    // components of the one category that changed. Sizes are multiples of
    // CATEGORIES, so each category has n / CATEGORIES components.
    if (scenario.name === 'todo by id, derived')
      return { ...counts, newRefs: [n, unrelated ? 0 : 1] }
    if (scenario.name.startsWith('items by category'))
      return { ...counts, newRefs: [n, unrelated ? 0 : n / CATEGORIES] }
    // The inner filter keeps its old array for unchanged categories, so the
    // outer count recomputes only for the changed category's components.
    if (scenario.name === 'count by category (composed)')
      return {
        ...counts,
        recomputations: [
          counts.recomputations[0],
          unrelated ? 0 : n + n / CATEGORIES
        ]
      }
    return counts
  }
  return baseExpected(scenario, dispatch, arm, n)
}

const baseExpected = (scenario, dispatch, arm, n) => {
  const c = CATEGORIES
  const unrelated = dispatch === 'unrelated'
  const pair = (recomputations, newRefs) => ({ recomputations, newRefs })

  switch (scenario.name) {
    case 'todo by id': {
      // `memoize` keys on (entities, id). Only lru 1 misses with entities
      // unchanged, because consecutive calls pass different ids.
      const steady = arm === 'lru 1' ? n : unrelated ? 0 : n
      return pair([n, steady], [n, unrelated ? 0 : 1])
    }
    case 'todo by id, derived': {
      const steady = arm === 'lru 1' ? n : unrelated ? 0 : n
      return pair([n, steady], [n, steady])
    }
    case 'todo by id, narrow input': {
      // `memoize` keys on the todo alone, so only the changed or new todo misses.
      const steady = arm === 'lru 1' ? n : unrelated ? 0 : 1
      return pair([n, steady], [n, steady])
    }
    case 'items by category':
    case 'items by category, new props object': {
      const first = arm === 'weakMap' || arm === 'lru K' ? Math.min(n, c) : n
      const perChange =
        arm === 'weakMap' || arm === 'lru K' ? Math.min(n, c) : n
      const steady = arm === 'lru 1' ? n : unrelated ? 0 : perChange
      // Any change to `items` gives every category a new filtered array.
      const refs = arm === 'lru 1' ? n : unrelated ? 0 : n
      return pair([first, steady], [n, refs])
    }
    case 'count by category (composed)': {
      const shared = arm === 'weakMap' || arm === 'lru K'
      const first = shared ? 2 * Math.min(n, c) : 2 * n
      const perChange = shared ? 2 * Math.min(n, c) : 2 * n
      const steady = arm === 'lru 1' ? 2 * n : unrelated ? 0 : perChange
      // The count is a number and no category changes size, so after the first
      // pass no component sees a new result.
      return pair([first, steady], [n, 0])
    }
  }
  throw new Error(`no expected counts for ${scenario.name}`)
}
