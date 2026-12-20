import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

// Run the panel's two status effects in isolation. No network or clock waits.
const panel = readFileSync('features/storefront/components/RidePanel.tsx', 'utf8')
const first = panel.indexOf('\n', panel.indexOf('  const tripCode = view?.trip?.confirmationCode'))
const last = panel.indexOf('  // The assigned driver', first)
assert.ok(first > 0 && last > first)
const compiled = ts.transpileModule(panel.slice(first, last), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  reportDiagnostics: true,
})
assert.equal(compiled.diagnostics?.length, 0)
const flush = () => new Promise<void>(resolve => setImmediate(resolve))
const ride = { requestId: 'current', status: 'matching' }
type Status = typeof ride | null
function mount(initial: Status = null, live = true) {
  const effects: Array<() => (() => void) | undefined> = []
  const reads: Array<{ signal: AbortSignal; timeoutMs: number; resolve: (value: Status) => void; reject: () => void }> = []
  const state = { view: initial, failed: false, ticks: 0 }
  let timer: (() => void) | undefined, focus: (() => void) | undefined
  const bindings = {
    window: {
      setInterval(fn: () => void, delay: number) { assert.equal(delay, 5000); timer = fn; return 1 },
      clearInterval() { timer = undefined },
      addEventListener(name: string, fn: () => void) { assert.equal(name, 'focus'); focus = fn },
      removeEventListener() { focus = undefined },
    },
    useRef: (current: boolean) => ({ current }),
    useEffect: (effect: typeof effects[number]) => effects.push(effect),
    requestId: ride.requestId, proof: null, tick: 0, view: initial, live,
    setView: (value: Status) => { state.view = value },
    setFailed: (value: boolean | ((prev: boolean) => boolean)) => {
      state.failed = typeof value === 'function' ? value(state.failed) : value
    },
    setTick: () => { state.ticks++ },
    gql: (_: string, variables: unknown, options: { signal: AbortSignal; timeoutMs: number }) => {
      assert.deepEqual(variables, { id: ride.requestId, proof: null })
      return new Promise((resolve, reject) => reads.push({ ...options,
        resolve: value => resolve({ riderRequestStatus: value }), reject: () => reject(Error('offline')) }))
    },
  }
  Function(...Object.keys(bindings), compiled.outputText)(...Object.values(bindings))
  assert.equal(effects.length, 2)
  let stop = effects[0]()
  const remove = effects[1]()
  return { state, reads, fire() { timer?.(); focus?.() }, restart() { stop?.(); stop = effects[0]() },
    close() { stop?.(); remove?.() } }
}

test('focus and polling cannot starve a valid response slower than five seconds', async () => {
  const f = mount()
  assert.equal(f.reads[0].timeoutMs, 9000)
  f.fire()
  assert.equal(f.state.ticks, 0)
  f.reads[0].resolve(ride); await flush()
  assert.equal(f.state.view, ride)
  f.fire(); assert.ok(f.state.ticks > 0)
})

test('a superseded completion cannot paint or release the replacement read', async () => {
  const f = mount()
  f.restart(); assert.ok(f.reads[0].signal.aborted)
  f.reads[0].resolve(ride); await flush(); f.fire()
  assert.equal(f.state.view, null); assert.equal(f.state.ticks, 0)
  f.close(); f.reads[1].resolve(ride); await flush(); f.fire()
  assert.equal(f.state.view, null); assert.equal(f.state.ticks, 0)
})

test('transport failure marks the last read stale until recovery', async () => {
  const f = mount(ride)
  f.reads[0].reject(); await flush()
  assert.equal(f.state.view, ride); assert.ok(f.state.failed)
  f.fire(); assert.ok(f.state.ticks > 0)
  f.restart(); f.reads[1].resolve(ride); await flush()
  assert.equal(f.state.failed, false)
})

for (const result of [null, { ...ride, requestId: 'different' }]) {
  test(`clear the previous ride on ${result ? 'mismatched' : 'unavailable'} status`, async () => {
    const f = mount(ride)
    f.reads[0].resolve(result); await flush()
    assert.equal(f.state.view, null); assert.ok(f.state.failed)
  })
}

test('completed rides do not resume periodic or focus refresh', async () => {
  const done = { ...ride, status: 'completed' }
  const f = mount(done, false)
  f.reads[0].resolve(done); await flush(); f.fire()
  assert.equal(f.state.ticks, 0)
})
