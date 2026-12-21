import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as jsx from 'react/jsx-runtime'

// Inspect the rendered suggestion rows before passive effects, during debounce and
// after controlled completions. No requests, device APIs, storage or journey actions.
const fileName = 'features/storefront/components/PlanRide.tsx'
const { outputText, diagnostics } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
  fileName, reportDiagnostics: true,
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
})
assert.equal(diagnostics?.length, 0)

function mount() {
  const state: any[] = []
  let cursor = 0, effects: Array<() => void> = []
  let timer: (() => void) | undefined
  const calls: { resolve: (rows: object[]) => void; reject: () => void }[] = []
  const hooks = {
    useState(initial: any) {
      const i = cursor++
      if (!(i in state)) state[i] = initial
      return [state[i], (v: any) => { state[i] = typeof v === 'function' ? v(state[i]) : v }]
    },
    useRef: () => ({ current: null }),
    useMemo(fn: () => unknown, deps: unknown[]) {
      const i = cursor++
      if (!state[i] || deps.some((v, j) => v !== state[i].deps[j])) state[i] = { deps, value: fn() }
      return state[i].value
    },
    useEffect(fn: () => unknown, deps: unknown[]) {
      const i = cursor++
      if (!state[i] || deps.some((v, j) => v !== state[i].deps[j])) effects.push(() => {
        state[i]?.cleanup?.()
        state[i] = { deps, cleanup: fn() }
      })
    },
  }
  const imports: Record<string, unknown> = {
    react: hooks, 'react/jsx-runtime': jsx, './WhenPanel': {}, './ui': { Icon: {}, cx: () => '' },
    '../lib/places': {
      useRecentPlaces: () => [], milesBetween: () => 1,
      searchPlaces: () => new Promise<object[]>((resolve, reject) => calls.push({ resolve, reject })),
    },
  }
  const out: any = {}
  Function('exports', 'require', 'window', outputText)(out, (name: string) => {
    assert.ok(Object.hasOwn(imports, name), name)
    return imports[name]
  }, { setTimeout(fn: () => void) { timer = fn }, clearTimeout() { timer = undefined } })
  function render(near: number[] | null = null) {
    cursor = 0
    effects = []
    const nodes: any[] = []
    function walk(node: any) {
      if (Array.isArray(node)) return node.forEach(walk)
      if (node?.props) { nodes.push(node); walk(node.props.children) }
    }
    walk(out.PlanRide({ field: 'dropoff', near, onEdit: () => {} }))
    const input = nodes.find(n => n.props.placeholder === 'Where to?')
    const view = {
      type: (value: string) => input.props.onChange({ target: { value } }),
      rows: nodes.filter(n => n.props.title).map(n => n.props.title),
      busy: nodes.find(n => n.type === 'ul').props['aria-busy'],
      failed: nodes.some(n => String(n.type) === 'li' && String(n.props.children).includes('Search is unavailable')),
    }
    effects.forEach(fn => fn())
    return view
  }
  return { render, run() { assert.ok(timer); timer(); return calls[calls.length - 1] } }
}
const flush = () => new Promise<void>(resolve => setImmediate(resolve))
const map = 'Set location on map'
const row = (name: string) => ({ name, label: name })

test('a new destination hides previous selectable rows before the debounce fires', async () => {
  const { render, run } = mount()
  render().type('first')
  render()
  run().resolve([row('First')])
  await flush()
  const first = render()
  assert.deepEqual(first.rows, ['First', map])
  first.type('second')
  const changed = render()
  assert.deepEqual(changed.rows, [map])
  assert.equal(changed.busy, true)
  assert.deepEqual(render().rows, [map])
  run().resolve([row('Second')])
  await flush()
  assert.deepEqual(render().rows, ['Second', map])
})

test('late responses cannot replace newer results, and a changed search area invalidates rows', async () => {
  const { render, run } = mount()
  render().type('old')
  render()
  const old = run()
  render().type('new')
  render()
  run().resolve([row('New')])
  await flush()
  old.resolve([row('Old')])
  await flush()
  assert.deepEqual(render().rows, ['New', map])
  assert.deepEqual(render([0, 0]).rows, [map])
})

test('a failure belongs only to its query and clearing stops the busy state', async () => {
  const { render, run } = mount()
  render().type('first')
  render()
  run().reject()
  await flush()
  assert.equal(render().failed, true)
  render().type('next')
  assert.equal(render().failed, false)
  render().type('')
  assert.equal(render().busy, false)
})
