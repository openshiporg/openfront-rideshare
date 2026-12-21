import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import * as inspection from '../features/keystone/domain/demoSeedCompleteness'
import { requireOnboardingBootstrapResult } from '../features/platform/onboarding/domain/bootstrapResponse'

// Run the resolver and its real diagnostic without booting Keystone or opening a database.
const source = readFileSync('features/keystone/mutations/onboarding.ts', 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const resolver: Record<string, (...args: any[]) => Promise<unknown>> = {}
const imports: Record<string, unknown> = {
  '../../platform/settings/branding/store-logo': {},
  '../domain/demoSeedCompleteness': inspection,
  '../domain/requestAuthority': {},
  '../mcp-oauth/core': { originFromHeaders: () => 'https://fleet.example' },
  '../access': {
    permissions: { canManageOnboarding: ({ context }: any) => context.allowed },
    canAccessFleet: (context: any) => context.allowed,
  },
}
Function('exports', 'require', compiled.outputText)(resolver, (name: string) => imports[name])

function fixture(mode: string, existing?: 'first' | 'race') {
  const rows: Record<string, any[]> = {}
  const writes: string[] = []
  let lookups = 0
  const fleet = { id: 'fleet', slug: 'harbor-mobility-owner', status: 'active' }
  const history = { id: 'driver', fleet, user: { id: 'owner' }, status: 'active', availabilityRules: [] }
  if (existing) rows.DriverProfile = [history]
  const query: Record<string, any> = {}
  for (const name of ['Fleet', 'FleetMembership', 'ServiceArea', 'RideService', 'FareRule', 'Policy',
    'DriverProfile', 'Vehicle', 'AvailabilityRule', 'ComplianceDocument', 'PolicyEvaluation',
    'PaymentProvider', 'ProviderConnection', 'MarketplaceRegistration']) {
    const records = rows[name] ??= []
    query[name] = {
      createOne: ({ data }: any) => {
        writes.push(name)
        const record = { ...data, id: name === 'Fleet' ? fleet.id : name + records.length,
          fleet, user: data.user?.connect, serviceAreas: rows.ServiceArea }
        if (name === 'FareRule') {
          const service = rows.RideService.find(row => row.id === data.service.connect.id)
          service.fareRules = [{ ...record, service, serviceArea: rows.ServiceArea[0] }]
        }
        if (name === 'Fleet') Object.assign(fleet, { status: data.status, slug: data.slug })
        records.push(record)
        return record
      },
      findMany: () => name === 'Fleet' && existing
        ? (++lookups === 1 && existing === 'race' ? [] : [{ ...fleet }])
        : name === 'Fleet' ? records.map(row => ({ id: row.id })) : records,
      findOne: () => name === 'Fleet'
        ? { ...fleet, providers: rows.ProviderConnection, marketplaceRegistration: rows.MarketplaceRegistration[0] }
        : records[0],
    }
  }
  const progress: string[] = []
  query.User = { updateOne: ({ data }: any) => progress.push(data.onboardingStatus) }
  const context = {
    session: { itemId: 'owner' }, allowed: true, query, sudo: () => ({ query }),
    prisma: { $queryRaw: async () => [] }, transaction: (fn: (tx: unknown) => Promise<unknown>): Promise<unknown> => fn(context),
  }
  const run = async () => {
    const bootstrapRideshare = await resolver.bootstrapRideshare(null, { mode }, context)
    return requireOnboardingBootstrapResult(true, 200, { data: { bootstrapRideshare } })
  }
  return { run, context, rows, writes, progress, history }
}

for (const mode of ['minimal', 'full']) {
  test(mode + ': configure the fleet without enrolling or approving anyone', async () => {
    const { run, rows, writes, progress } = fixture(mode)
    const result = await run()
    assert.equal(result.created, true)
    assert.equal(rows.FleetMembership[0].role, 'owner')
    assert.equal(rows.RideService.length, mode === 'full' ? 2 : 1)
    assert.equal(rows.FareRule.length, rows.RideService.length)
    assert.deepEqual(rows.Policy.map(p => p.kind), ['driver_eligibility', 'vehicle_eligibility'])
    assert.deepEqual(writes.filter(name => ['DriverProfile', 'Vehicle', 'ComplianceDocument',
      'PolicyEvaluation', 'AvailabilityRule'].includes(name)), [])
    assert.equal(rows.Fleet[0].status, 'setup')
    assert.deepEqual(progress, ['in_progress', 'in_progress'])
    assert.equal(result.summary.setupComplete, false)
    assert.deepEqual(result.summary.missing, ['Fleet status set to Active', 'An active driver linked to your account', 'An active vehicle',
      ...(mode === 'full' ? ['A wheelchair-accessible vehicle for the accessible service'] : [])])
    const count = writes.length
    assert.equal((await run()).created, false)
    assert.equal(writes.length, count)
  })

  test(mode + ': a documented owner-driver can recheck without changing their records', async () => {
    const { run, rows, writes } = fixture(mode)
    await run()
    const fleet = rows.Fleet[0].fleet
    const driver = { id: 'd', fleet, user: { id: 'owner' }, status: 'active', dispatchStatus: 'offline',
      availabilityRules: [1, 2, 3, 4, 5].map(dayOfWeek => ({ dayOfWeek, status: 'active' })) }
    const vehicle = { id: 'v', fleet, status: 'active', drivers: [driver], capacity: 4, wheelchairAccessible: mode === 'full' }
    rows.DriverProfile.push(driver)
    rows.Vehicle.push(vehicle)
    for (const kind of ['driver_license', 'insurance']) rows.ComplianceDocument.push({ kind, driver })
    for (const kind of ['inspection', 'vehicle_registration']) rows.ComplianceDocument.push({ kind, vehicle })
    const pending = await run()
    assert.deepEqual(pending.summary.missing, ['Fleet status set to Active', 'Eligibility check for the driver', 'Eligibility check for the vehicle'])
    for (const policy of rows.Policy) {
      const subject = policy.kind === 'driver_eligibility' ? { driver } : { vehicle }
      policy.evaluations = [{ policy: { id: policy.id, fleet }, ...subject }]
    }
    assert.deepEqual((await run()).summary.missing, ['Fleet status set to Active'])
    // Owner explicitly opens the fleet in Operations after completing the requirements.
    rows.Fleet[0].status = fleet.status = 'active'
    const snapshot = structuredClone(rows)
    const count = writes.length
    const checked = await run()
    assert.equal(checked.created, false)
    assert.equal(checked.summary.onboardingStatus, 'completed')
    assert.equal(writes.length, count)
    assert.deepEqual(rows, snapshot)
  })
}

for (const existing of ['first', 'race'] as const) {
  test('no fleet writes on existing setup: ' + existing, async () => {
    const { run, writes, history } = fixture('full', existing)
    const original = structuredClone(history)
    assert.equal((await run()).created, false)
    assert.deepEqual(writes, [])
    assert.deepEqual(history, original)
  })
}

test('onboarding permission is required before writing', async () => {
  const { run, context, writes, progress } = fixture('minimal')
  context.allowed = false
  await assert.rejects(run, /permission/)
  assert.deepEqual([writes, progress], [[], []])
})
