import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { buildSchema, graphql } from 'graphql'
import ts from 'typescript'

// Exercise the page and its actual GraphQL document without connecting to a fleet.
const schema = buildSchema(readFileSync('schema.graphql', 'utf8'))
const file = 'features/platform/vehicles/screens/VehiclesPage.tsx'
const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
  fileName: file,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
})
const row = (id: number) => ({ id: String(id).padStart(3, '0'), label: 'Van', status: 'active', drivers: [], documents: [] })
const fleet = Array.from({ length: 101 }, (_, i) => row(101 - i))

type Params = { status?: string; page?: string | string[] }
async function render(params: Params, rows = fleet, fault = '') {
  const jsx = (type: string, props: object) => ({ type, props })
  const tags = new Proxy({}, { get: (_, name) => name })
  const screen: any = {}
  const keystoneClient = async (source: string, variableValues: Record<string, unknown>) => {
    if (fault === 'failed') return { success: false, error: 'private detail' }
    const scoped = (where: any) => rows.filter(v => !where.status || v.status === where.status.equals)
    const result = await graphql({ schema, source, variableValues, rootValue: {
      vehicles: ({ where, orderBy, take, skip }: any) => {
        const list = scoped(where)
        if (orderBy[1]?.id === 'asc') list.sort((a, b) => a.id.localeCompare(b.id))
        return list.slice(skip, skip + take)
      },
      vehiclesCount: ({ where }: any) => fault === 'missing' ? null : scoped(where).length + Number(fault === 'changed'),
      fleets: [], driverProfiles: [],
    } })
    assert.equal(result.errors, undefined, result.errors?.[0]?.message)
    return { success: true, data: result.data }
  }
  runInNewContext(outputText, { exports: screen, URLSearchParams, require: (id: string) => {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' }
    if (id === '@/features/dashboard/lib/keystoneClient') return { keystoneClient }
    return tags
  } })
  const nodes: any[] = []
  function visit(node: any) {
    if (Array.isArray(node)) node.forEach(visit)
    else if (node?.props) { nodes.push(node); visit(node.props.children) }
  }
  visit(await screen.VehiclesPage({ searchParams: Promise.resolve(params) }))
  return {
    ids: nodes.filter(n => n.type === 'VehicleReviewTrack').map(n => n.props.vehicleId),
    pager: nodes.find(n => n.type === 'QueuePagination')?.props,
    empty: nodes.some(n => n.type === 'PlatformEmpty'),
    retry: nodes.find(n => n.type === 'a' && n.props.children === 'Retry')?.props.href,
    issues: nodes.find(n => n.type === 'QueueIssues')?.props.issues,
  }
}

test('all 101 same-label vehicles are reachable once, in ID order within status', async () => {
  const first = await render({ status: 'active' })
  assert.equal(first.pager?.total, 101)
  const next = first.pager.hrefFor(2)
  assert.equal(next, '?status=active&page=2')
  const last = await render(Object.fromEntries(new URLSearchParams(next)))
  assert.deepEqual([...first.ids, ...last.ids], fleet.map(v => v.id).reverse())
  assert.equal(last.pager.pageCount, 2)
  assert.equal(last.pager.firstItem, 101)
})

test('a shrinking list offers recovery, not a false empty result', async () => {
  const stale = await render({ page: '2' }, fleet.slice(1))
  assert.equal(stale.pager?.staleReason, 'page_out_of_range')
  assert.equal(stale.empty, false)
  const current = await render(Object.fromEntries(new URLSearchParams(stale.pager.hrefFor(1))), fleet.slice(1))
  assert.equal(current.ids.length, 100)
  assert.equal(current.pager.pageCount, 1)
})

test('a partial page or missing count never confirms an empty queue', async () => {
  const stale = await render({}, [], 'changed')
  assert.equal(stale.pager?.staleReason, 'count_mismatch')
  assert.equal(stale.empty, false)
  const missing = await render({}, [], 'missing')
  assert.equal(missing.empty, false)
  assert.ok(missing.retry)
})

test('retry keeps the requested status and page', async () => {
  const failed = await render({ status: 'active', page: '2' }, fleet, 'failed')
  assert.equal(failed.retry, '?status=active&page=2')
  assert.deepEqual((await render(Object.fromEntries(new URLSearchParams(failed.retry)))).ids, ['101'])
})

test('invalid page values are bounded and explained', async () => {
  for (const page of ['0', '-1', '1.2', '10001', ['2', '3']]) {
    const result = await render({ page }, [row(1)])
    assert.ok(result.issues?.length)
    assert.deepEqual(result.ids, ['001'])
  }
})

test('a genuine filtered empty result and normal first page still render', async () => {
  const empty = await render({ status: 'maintenance' })
  assert.equal(empty.empty, true)
  assert.deepEqual(empty.ids, [])
  assert.deepEqual((await render({}, [row(5)])).ids, ['005'])
})
