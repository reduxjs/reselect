/**
 * Quick survey of `micro` cases: the current bundle only, one process, each
 * case printed as soon as it finishes. For mapping how costs scale (size
 * ladders, large N), not for judging a change; `run.mjs` does that.
 *
 * Differences from `run.mjs`:
 *   - only the `current` variant of each shape runs. Controls still run both
 *     variants of the same function, and their gap is printed as the noise
 *     floor for the run.
 *   - each round is sized by passes, not ticks with a minimum, so a pass that
 *     takes milliseconds still gets rounds near `--target-ms`.
 *   - no interleaving and no repeats. Results from one process, in case order.
 *
 * Usage (after `node bench/build.mjs`):
 *   node --expose-gc bench/survey.mjs --set=scenarios [--sizes=...] [--arms=...]
 *     [--scenarios=...] [--dispatches=...] [--rounds=5] [--target-ms=100]
 */
import { cases } from './cases.mjs'
import { config } from './workload.mjs'

const flag = (name, fallback) => {
  const found = process.argv.find(arg => arg.startsWith(`--${name}=`))
  return found === undefined ? fallback : found.slice(name.length + 3)
}

const ROUNDS = Number(flag('rounds', 5))
const TARGET_ROUND_MS = Number(flag('target-ms', 100))
const FILTER = flag('filter', '')

/** See `nextJob` in `run.mjs`: `resultEqualityCheck` makes a `WeakRef` per recomputation. */
const nextJob = () => new Promise(resolve => setImmediate(resolve))

const collectGarbage = () => {
  globalThis.gc?.()
  globalThis.gc?.()
}

const callsPerTick = descriptor =>
  descriptor.callsPerTick ?? config.callsPerTick

/** One round on a fresh instance: prime one tick of calls, then time `ticks` more. */
const runRound = async (descriptor, ticks) => {
  await nextJob()
  const instance = descriptor.instantiate()
  const calls = callsPerTick(descriptor)
  for (let call = 0; call < calls; call += 1) instance.run()
  collectGarbage()
  const startedAt = performance.now()
  for (let tick = 0; tick < ticks; tick += 1) {
    for (let call = 0; call < calls; call += 1) instance.run()
  }
  const elapsed = performance.now() - startedAt
  return { elapsed, recomputations: instance.recomputations() }
}

/** Doubles the tick count until a round takes a tenth of the target, then scales up. */
const calibrate = async descriptor => {
  let ticks = 1
  for (;;) {
    const { elapsed } = await runRound(descriptor, ticks)
    if (elapsed >= TARGET_ROUND_MS / 10 || ticks >= 1 << 20) {
      return Math.max(1, Math.round(ticks * (TARGET_ROUND_MS / elapsed)))
    }
    ticks *= 2
  }
}

const selected = cases.filter(
  descriptor =>
    descriptor.kind === 'micro' &&
    (descriptor.isControl || descriptor.variant === 'current') &&
    (!FILTER || descriptor.name.includes(FILTER))
)

const width = Math.max(...selected.map(({ name }) => name.length))
console.log(
  `${'case'.padEnd(width)}  variant  ${'ns/call'.padStart(12)}  ${'median'.padStart(12)}  ticks  recomputations`
)

const controls = new Map()
let mismatches = 0

for (const descriptor of selected) {
  const ticks = await calibrate(descriptor)
  const times = []
  let recomputations = 0
  for (let round = 0; round < ROUNDS; round += 1) {
    const result = await runRound(descriptor, ticks)
    times.push(result.elapsed)
    recomputations = result.recomputations
  }
  times.sort((a, b) => a - b)
  const calls = ticks * callsPerTick(descriptor)
  const ns = (times[0] * 1e6) / calls
  const median = (times[Math.floor(times.length / 2)] * 1e6) / calls
  const expected = descriptor.expected(ticks, {
    ...config,
    callsPerTick: callsPerTick(descriptor)
  })
  const check =
    recomputations === expected
      ? 'ok'
      : `MISMATCH ${recomputations} vs ${expected}`
  if (recomputations !== expected) mismatches += 1
  if (descriptor.isControl) {
    const pair = controls.get(descriptor.name) ?? {}
    pair[descriptor.variant] = ns
    controls.set(descriptor.name, pair)
  }
  console.log(
    `${descriptor.name.padEnd(width)}  ${descriptor.variant.padEnd(7)}  ${ns.toFixed(1).padStart(12)}  ${median.toFixed(1).padStart(12)}  ${String(ticks).padStart(5)}  ${check}`
  )
}

if (controls.size > 0) {
  console.log('\nControls (same function, base vs current bundle):')
  for (const [name, { base, current }] of controls) {
    if (base === undefined || current === undefined) continue
    console.log(
      `  ${name.padEnd(width)}  ${(((current - base) / base) * 100).toFixed(1)}%`
    )
  }
}

if (mismatches > 0) {
  console.error(`\n${mismatches} recomputation mismatch(es)`)
  process.exitCode = 1
}
