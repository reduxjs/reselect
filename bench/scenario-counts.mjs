import * as current from './.build/reselect.mjs'
import { ARMS, DISPATCHES, SCENARIOS, createScenario } from './scenarios.mjs'

/**
 * Recomputations and new result references (re-renders) per render pass for
 * every scenario, measured on the working-tree bundle. One cold pass, then
 * PASSES steady passes; the steady columns are per pass.
 *
 *   node bench/scenario-counts.mjs [--sizes=10,30,100,300]
 */

const PASSES = 5
const sizes = (
  process.argv.find(arg => arg.startsWith('--sizes='))?.slice(8) ?? '10,100'
)
  .split(',')
  .map(Number)

const rows = []
for (const scenario of SCENARIOS) {
  for (const dispatch of DISPATCHES) {
    for (const arm of ARMS) {
      for (const n of sizes) {
        const instance = createScenario(current, scenario, dispatch, arm, n)
        instance.pass()
        const firstRecomputations = instance.recomputations()
        const firstRefs = instance.newRefs()
        for (let pass = 0; pass < PASSES; pass += 1) instance.pass()
        rows.push([
          scenario.name,
          dispatch,
          arm,
          n,
          firstRecomputations,
          (instance.recomputations() - firstRecomputations) / PASSES,
          (instance.newRefs() - firstRefs) / PASSES
        ])
      }
    }
  }
}

console.log(
  '| scenario | dispatch | arm | N | first pass recomputes | recomputes/pass | re-renders/pass |'
)
console.log('|---|---|---|---|---|---|---|')
for (const row of rows) console.log(`| ${row.join(' | ')} |`)
