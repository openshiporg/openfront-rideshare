import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as jsx from 'react/jsx-runtime'

// Exercise the planner, its real parent callbacks and reducer. Only planner effects run.
function compile(path: string) {
  const fileName = `features/storefront/${path}`
  const result = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  })
  assert.deepEqual(result.diagnostics?.map(d => d.code), [])
  return Function('exports', 'require', 'window', result.outputText)
}
const domain = compile('domain/riderFlow.ts')
const parent = compile('screens/RiderApp.tsx')
const planner = compile('components/PlanRide.tsx')
const place = (name: string) => ({ name, label: name, detail: '', point: [1, 2] })
const old = place('Old address'), other = place('Destination')
const flush = () => new Promise<void>(resolve => setImmediate(resolve))

function mount(field = 'pickup') {
  const flow: any = {}, app: any = {}, form: any = {}
  domain(flow, () => ({}))
  let state = { ...flow.initialFlow, phase: { name: 'search', field }, pickup: old, pickupSource: 'chosen', dropoff: other }
  const send = (event: any) => { state = flow.riderFlow(state, event) }
  let timer: (() => void) | undefined, cursor = 0, inForm = false
  const slots: any[] = [], effects: (() => void)[] = []
  const requests: ((rows: object[]) => void)[] = []
  let gps: (point: number[]) => void
  const hooks = {
    useReducer: () => [state, send], useCallback: (fn: Function) => fn,
    useState(initial: any) {
      const i = cursor++
      if (!(i in slots)) slots[i] = initial
      return [slots[i], (v: any) => { slots[i] = typeof v === 'function' ? v(slots[i]) : v }]
    },
    useRef(value: any) { return slots[cursor++] ??= { current: value } },
    useMemo(fn: Function, deps: unknown[]) {
      const i = cursor++
      if (!slots[i] || deps.some((v, j) => v !== slots[i].deps[j])) slots[i] = { deps, value: fn() }
      return slots[i].value
    },
    useLayoutEffect() {},
    useEffect(fn: Function, deps: unknown[]) {
      if (!inForm) return
      const i = cursor++
      if (!slots[i] || deps.some((v, j) => v !== slots[i].deps[j])) effects.push(() => {
        slots[i]?.cleanup?.()
        slots[i] = { deps, cleanup: fn() }
      })
    },
  }
  const imports: Record<string, any> = {
    react: hooks, 'react/jsx-runtime': jsx, 'next/navigation': { useRouter: () => ({}) },
    '../domain/riderFlow': flow, '../components/PlanRide': form, '../components/SavedCard': { useSavedCard: () => null },
    './ui': { Icon: {}, cx: () => '' },
    '../lib/places': {
      useRecentPlaces: () => [], milesBetween: () => 0,
      locate: () => new Promise<number[]>(resolve => { gps = resolve }), placeAt: async () => place('GPS'),
      searchPlaces: () => new Promise<object[]>(resolve => requests.push(resolve)),
    },
  }
  const load = (id: string) => imports[id] || {}
  planner(form, load, { setTimeout(fn: () => void) { timer = fn }, clearTimeout() { timer = undefined } })
  parent(app, load)
  function render() {
    cursor = 0
    inForm = false
    const props = app.default({}).props.children.find((n: any) => n?.type === form.PlanRide).props
    inForm = true
    const nodes: any[] = []
    function walk(n: any) {
      if (Array.isArray(n)) return n.forEach(walk)
      if (n?.props) { nodes.push(n); walk(n.props.children) }
    }
    walk(form.PlanRide(props))
    effects.splice(0).forEach(fn => fn())
    const input = nodes.filter(n => n.type === 'input')[props.field === 'pickup' ? 0 : 1].props
    return { props, value: input.value, pickupValue: nodes.find(n => n.type === 'input').props.value, type: (value: string) => input.onChange({ target: { value } }),
      clear: () => nodes.find(n => n.props['aria-label'] === 'Clear').props.onClick(),
      row: (name: string) => nodes.find(n => n.props.title === name)?.props }
  }
  function pending() { render().type('new'); render(); assert.ok(timer); timer(); return requests.at(-1)! }
  return { render, pending, send, state: () => state, locate: () => gps([3, 4]) }
}

test('editing pickup invalidates only that selection before search completes', () => {
  const m = mount(); m.pending()
  assert.equal(m.state().pickup, null)
  assert.equal(m.state().dropoff, other)
})
test('Clear during pending pickup lookup cannot restore old address or late rows', async () => {
  const m = mount(), resolve = m.pending()
  m.render().clear(); m.render(); resolve([place('Late')]); await flush()
  assert.equal(m.render().row('Late'), undefined)
  assert.equal(m.render().value, '')
  assert.equal(m.state().pickup, null)
})
test('manual deletion and Back cannot reuse old destination', () => {
  const m = mount('dropoff'); m.pending(); m.render().type(''); m.render().props.onBack()
  assert.equal(m.state().dropoff, null)
  assert.equal(m.state().pickup, old)
  assert.equal(m.state().phase.name, 'home')
})
test('switching fields and picking destination still requires a new pickup', () => {
  const m = mount(); m.pending(); m.render().props.onField('dropoff'); m.render().props.onPick('dropoff', place('New destination'))
  assert.deepEqual(m.state().phase, { name: 'search', field: 'pickup' })
})
test('late location fixes cannot silently accept an edited pickup', async () => {
  const m = mount(); m.render().props.onUseLocation(); m.pending(); m.locate(); await flush()
  for (const source of ['gps', 'city']) m.send({ type: 'located', source, place: place(source) })
  assert.equal(m.state().pickup, null)
  assert.equal(m.state().phase.name, 'search')
})
test('a fresh suggestion explicitly completes the choice', async () => {
  const m = mount(); m.pending()([place('Replacement')]); await flush(); m.render().row('Replacement').onClick()
  assert.equal(m.state().pickup.label, 'Replacement')
  assert.equal(m.state().phase.name, 'choose')
})
test('fresh current location displaces the pickup draft while the planner stays mounted', async () => {
  const m = mount('dropoff')
  m.render().type(''); m.render().props.onField('pickup')
  const finish = m.pending()
  m.render().type('x'); m.render().row('Use current location').onClick()
  m.locate(); finish([place('Obsolete')]); await flush()
  assert.deepEqual(m.state().phase, { name: 'search', field: 'dropoff' })
  assert.equal(m.state().pickup.label, 'GPS')
  assert.equal(m.render().pickupValue, m.state().pickup.label)
  m.render().props.onField('pickup')
  assert.equal(m.render().value, 'GPS')
})
test('a superseded current location result cannot clear a newer pickup draft', async () => {
  const m = mount()
  m.render().type('x'); m.render().row('Use current location').onClick()
  m.render().type('newer'); m.locate(); await flush()
  assert.equal(m.render().value, 'newer')
  assert.equal(m.state().pickup, null)
})
test('focus alone preserves both selected addresses', () => {
  const m = mount(); m.render().props.onField('dropoff'); m.render().props.onBack()
  assert.equal(m.state().pickup, old); assert.equal(m.state().dropoff, other)
  assert.equal(m.state().phase.name, 'choose')
})
