import { GCProfiler } from 'node:v8'
import { cases } from './cases.mjs'

/**
 * Bytes allocated per call for every `micro` case.
 *
 * Runs with a young generation large enough that the measured window triggers
 * no garbage collection, so the growth of `heapUsed` across the window is the
 * memory the calls allocated. A `GCProfiler` confirms no collection ran; a
 * window with one is reported as such instead of a number. The same loop
 * calling an empty function gives the baseline subtracted from every case.
 *
 * Run through `pnpm bench:alloc`, which builds first and passes the V8 flags.
 * This is a bench output, not a test: it reads V8's heap accounting, which
 * rounds to allocation pages in places and is not a stable assertion target.
 */

const CALLS = Number(
  process.argv.find(arg => arg.startsWith('--calls='))?.slice(8) ?? 100_000
)
const WARMUP = 20_000
/**
 * Scenario cases (`--set=scenarios`) make one call a whole render pass, so they
 * start from fewer calls per window and report bytes per pass.
 */
const SCENARIO_CALLS = 4_000
const SCENARIO_WARMUP = 200
const SCENARIO_MIN_CALLS = 8
const SAMPLES = 5
const FILTER =
  process.argv.find(arg => arg.startsWith('--filter='))?.slice(9) ?? ''

const gc = globalThis.gc
if (typeof gc !== 'function') {
  throw new Error('run with node --expose-gc')
}

const MIN_CALLS = 1_000

/**
 * V8 keeps every `WeakRef` target created or dereferenced in the current job
 * alive until the job ends. `resultEqualityCheck` makes a `WeakRef` per
 * recomputation, so one synchronous run over every case runs out of memory.
 * Yielding to the event loop between windows ends the job.
 */
const nextJob = () => new Promise(resolve => setImmediate(resolve))

/**
 * Returns the smallest per-call reading over SAMPLES windows. A case that
 * allocates enough to collect inside the window is retried with half as many
 * calls, down to MIN_CALLS.
 */
const measure = async (
  run,
  { start = CALLS, warmup = WARMUP, min = MIN_CALLS } = {}
) => {
  for (let i = 0; i < warmup; i++) run()
  await nextJob()
  for (let calls = start; calls >= min; calls = Math.floor(calls / 2)) {
    const readings = []
    for (let sample = 0; sample < SAMPLES; sample++) {
      await nextJob()
      gc()
      const profiler = new GCProfiler()
      profiler.start()
      const before = process.memoryUsage().heapUsed
      for (let i = 0; i < calls; i++) run()
      const after = process.memoryUsage().heapUsed
      const { statistics } = profiler.stop()
      if (statistics.length === 0) readings.push((after - before) / calls)
    }
    if (readings.length > 0) return { bytes: Math.min(...readings), calls }
  }
  return { bytes: null, calls: 0 }
}

const noop = () => undefined
const floor = (await measure(noop)).bytes

/** `--survey`: the current bundle only, skipping the base copy of each shape. */
const SURVEY = process.argv.includes('--survey')

const selected = cases.filter(
  descriptor =>
    descriptor.kind === 'micro' &&
    (!FILTER || descriptor.name.includes(FILTER)) &&
    (!SURVEY || descriptor.variant !== 'base')
)

// Rows print as each case finishes, so a long run shows progress.
const width = Math.max(...selected.map(({ name }) => name.length))
console.log(`empty-loop floor ${floor.toFixed(2)} B/call (subtracted)`)
console.log(`${'case'.padEnd(width)}  variant  B/call   window`)
for (const descriptor of selected) {
  const instance = descriptor.instantiate()
  const { bytes, calls } = await measure(
    instance.run,
    descriptor.callsPerTick === undefined
      ? undefined
      : {
          start: SCENARIO_CALLS,
          warmup: SCENARIO_WARMUP,
          min: SCENARIO_MIN_CALLS
        }
  )
  const shown =
    bytes === null ? 'gc in window' : Math.max(0, bytes - floor).toFixed(1)
  console.log(
    `${descriptor.name.padEnd(width)}  ${descriptor.variant.padEnd(7)}  ${shown.padStart(6)}   ${calls}`
  )
}
