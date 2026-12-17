import * as reselect from 'reselect'
import { setGlobalDevModeChecks } from 'reselect'
import {
  ARMS,
  DISPATCHES,
  EXPECTED,
  SCENARIOS,
  createScenario
} from '../bench/scenarios.mjs'

/**
 * Recomputations and new result references per render pass for one selector
 * shared by N components, across dispatch kinds and memoizer setups. The table
 * of expected counts lives in `bench/scenarios.mjs`, which the scenario benches
 * also use, so a bench whose recomputation count matches has run the work this
 * spec describes.
 */

const STEADY_PASSES = 5

beforeAll(() => {
  setGlobalDevModeChecks({
    inputStabilityCheck: 'never',
    identityFunctionCheck: 'never',
    cacheSizeCheck: 'never'
  })
})

afterAll(() => {
  setGlobalDevModeChecks({
    inputStabilityCheck: 'once',
    identityFunctionCheck: 'once',
    cacheSizeCheck: 'once'
  })
})

describe.each(SCENARIOS.map(scenario => [scenario.name, scenario] as const))(
  '%s',
  (_name, scenario) => {
    const combinations = DISPATCHES.flatMap(dispatch =>
      ARMS.flatMap(arm => [10, 30].map(n => [dispatch, arm, n] as const))
    )

    test.each(combinations)('%s, %s, N=%i', (dispatch, arm, n) => {
      const expected = EXPECTED(scenario, dispatch, arm, n)
      const instance = createScenario(reselect, scenario, dispatch, arm, n)

      instance.pass()
      expect({
        recomputations: instance.recomputations(),
        newRefs: instance.newRefs()
      }).toEqual({
        recomputations: expected.recomputations[0],
        newRefs: expected.newRefs[0]
      })

      const steady = []
      for (let pass = 0; pass < STEADY_PASSES; pass += 1) {
        const recomputations = instance.recomputations()
        const newRefs = instance.newRefs()
        instance.pass()
        steady.push({
          recomputations: instance.recomputations() - recomputations,
          newRefs: instance.newRefs() - newRefs
        })
      }

      expect(steady).toEqual(
        Array.from({ length: STEADY_PASSES }, () => ({
          recomputations: expected.recomputations[1],
          newRefs: expected.newRefs[1]
        }))
      )
    })
  }
)
