// Runs the module in Haku's own sandbox against a made-up Arcane.
import assert from 'node:assert/strict'
import test from 'node:test'
import { ModuleError, startModule } from 'haku-sdk/testing'
import type { ModuleRequest } from 'haku-sdk/testing'

const now = '2026-12-24T04:00:00.000Z'
const host = (id: string, name: string, change: object = {}) => ({ id, name, status: 'online', enabled: true, ...change })
const update = (currentVersion: string, latestVersion = '', change: object = {}) => ({ hasUpdate: true, checkTime: '2026-12-24T03:40:00.5Z', currentVersion, latestVersion, ...change })
const container = (name: string, change: object = {}, compose?: [string, string]) => ({
  id: `id-${name}`, names: [name], state: 'running', status: 'Up 3 days', updateInfo: { ...update('1.0.0'), hasUpdate: false, checkTime: '2026-12-24T03:00:00Z' },
  labels: compose ? { 'com.docker.compose.project': compose[0], 'com.docker.compose.service': compose[1] } : {}, ...change,
})
const sample = (cpuPercent: number, mb: number) => ({ resourceSample: { cpuPercent, memoryUsageBytes: mb * 1_048_576, memoryLimitBytes: 16_384 * 1_048_576 } })
const containers = [
  container('immich-immich-1', { ...sample(12.4, 1945.6), status: 'Up 3 days (healthy)', updateInfo: update('3.2.0', '3.3.1') }, ['immich', 'immich']),
  container('auth-postgres-1', { ...sample(2, 388), updateInfo: update('16.11-alpine', '17.7-alpine') }, ['auth', 'postgres']),
  container('docs-app-1', { ...sample(88, 819.2), status: 'Up 2 hours (unhealthy)', updateInfo: update('latest') }, ['docs', 'app']),
  container('docs-worker-2', { state: 'exited', status: 'Exited (137) 2 days ago' }, ['docs', 'worker']),
  container('solo', { ...sample(0, 5), updateInfo: update('2.0.0', '2.0.1', { blocked: true }) }),
]
const stack = (name: string, runningCount: number, serviceCount: number) => ({ name, status: 'running', runningCount, serviceCount })
const stacks = [stack('immich', 1, 1), stack('auth', 1, 1), stack('games', 0, 1), stack('docs', 1, 2)]

type Arcane = { hosts?: unknown[]; containers?: Record<string, unknown[]>; answer?: (request: ModuleRequest) => Response | undefined }
const start = (arcane: Arcane = {}) => startModule({
  settings: { address: '192.168.1.20:3552', apiKey: 'made-up-key' }, now,
  respond: request => {
    const answer = arcane.answer?.(request)
    if (answer) return answer
    const { pathname, searchParams } = request.url
    const page = (items: unknown[]) => {
      const [from, limit] = [Number(searchParams.get('start') ?? 0), Number(searchParams.get('limit'))]
      return Response.json({ success: true, data: items.slice(from, from + limit), pagination: { hasNextPage: items.length > from + limit } })
    }
    if (pathname === '/api/agents') return page(arcane.hosts ?? [host('0', 'homelab')])
    const [, id, what] = /^\/api\/agents\/([^/]+)\/(containers|projects)$/.exec(pathname) ?? []
    if (what === 'containers') return page(arcane.containers?.[id!] ?? containers)
    if (what === 'projects') return page(stacks)
    return Response.json({ success: false }, { status: 404 })
  },
})
const rejects = (work: Promise<unknown>, pattern: RegExp) => assert.rejects(work, error => error instanceof ModuleError && pattern.test(error.message))
const value = (reports: { key: string; capability: string; value: unknown }[], key: string, capability: string) =>
  reports.find(report => report.key === key && report.capability === `satorusaka.arcane.${capability}.v1`)!.value as any

test('lists the host with its containers as parts, and sends the key only to Arcane', async () => {
  await using module = await start()
  const listed = await module.catalog()
  assert.deepEqual(listed.map(({ key, label, partOf }) => [key, label, partOf]), [
    ['0', 'homelab', undefined], ['0/immich-immich-1', 'immich', '0'], ['0/auth-postgres-1', 'auth-postgres', '0'],
    ['0/docs-app-1', 'docs-app', '0'], ['0/docs-worker-2', 'docs-worker-2', '0'], ['0/solo', 'solo', '0'],
  ])
  assert.ok(module.requests.every(({ url, method, headers }) => url.origin === 'http://192.168.1.20:3552' && method === 'GET' && headers['x-api-key'] === 'made-up-key'))
})

test('reports updates with their versions, major ones marked and blocked ones left out', async () => {
  await using module = await start()
  await module.catalog()
  const report = value(await module.refresh(['0']), '0', 'updates')
  assert.deepEqual([report.count, report.names, report.checkedAt], [3, 'auth-postgres, docs-app and 1 more', '2026-12-24T03:40:00.500Z'])
  assert.deepEqual(report.items, [
    { name: 'auth-postgres', stack: 'auth', from: '16.11-alpine', to: '17.7-alpine', major: true },
    { name: 'docs-app', stack: 'docs', from: '', to: 'New image', major: false },
    { name: 'immich', stack: 'immich', from: '3.2.0', to: '3.3.1', major: false },
  ])
})

test('reports a container, running, unhealthy and stopped', async () => {
  await using module = await start()
  await module.catalog()
  const reports = await module.refresh(['0/immich-immich-1', '0/docs-app-1', '0/docs-worker-2', '0/gone'])
  const immich = value(reports, '0/immich-immich-1', 'container')
  assert.deepEqual({ ...immich, memoryShare: Math.round(immich.memoryShare) },
    { name: 'immich', state: 'running', stateText: 'Healthy', running: true, since: 'Up 3 days', cpu: 12.4, memory: 1.9, memoryUnit: 'GB', memoryShare: 12, update: '3.3.1' })
  const app = value(reports, '0/docs-app-1', 'container')
  assert.deepEqual([app.state, app.since, app.memory, app.memoryUnit, app.update], ['unhealthy', 'Up 2 hours', 819, 'MB', 'Update'])
  const worker = value(reports, '0/docs-worker-2', 'container')
  assert.deepEqual([worker.state, worker.stateText, worker.since, worker.cpu, worker.memory], ['stopped', 'Stopped', '2 days ago', null, null])
  assert.equal(value(reports, '0/gone', 'container'), null)
})

test('reports stacks that need a look first, and pins them', async () => {
  await using module = await start()
  await module.catalog()
  const report = value(await module.refresh(['0']), '0', 'stacks')
  assert.deepEqual([report.total, report.trouble], [4, 2])
  assert.deepEqual(report.items.map(({ name, state, updates, pinSmall }: any) => [name, state, updates, pinSmall]),
    [['docs', 'unhealthy', 1, true], ['games', 'stopped', 0, true], ['auth', 'running', 1, false], ['immich', 'running', 1, false]])
})

test('pins no stack when the ones that need a look would fill the tile', async () => {
  const pins = async (stopped: number) => {
    const all = Array.from({ length: 8 }, (_, index) => stack(`stack-${index}`, index < stopped ? 0 : 1, 1))
    await using module = await start({ answer: ({ url }) => url.pathname.endsWith('/projects') ? Response.json({ data: all }) : undefined })
    await module.catalog()
    const { items } = value(await module.refresh(['0']), '0', 'stacks')
    assert.ok(items.slice(0, stopped).every(({ state }: any) => state === 'stopped'), 'still first')
    return [items.filter(({ pinSmall }: any) => pinSmall).length, items.filter(({ pinLarge }: any) => pinLarge).length]
  }
  assert.deepEqual(await pins(2), [2, 2])
  assert.deepEqual(await pins(3), [0, 3])
  assert.deepEqual(await pins(4), [0, 0])
})

test('sums the host up, with the containers using the most memory first', async () => {
  await using module = await start()
  await module.catalog()
  const report = value(await module.refresh(['0']), '0', 'overview')
  assert.deepEqual([report.host, report.running, report.stopped, report.unhealthy, report.updates], ['homelab', 4, 1, 1, 3])
  assert.deepEqual(report.busiest.map(({ name }: any) => name), ['immich', 'docs-app', 'auth-postgres', 'solo'])
  assert.equal(report.busiest[0].share, 100)
})

test('knows a container after an update gives it a new id, and lists again when one comes or goes', async () => {
  const arcane = { containers: { 0: containers as { id: string }[] } }
  await using module = await start(arcane)
  await module.catalog()
  arcane.containers[0] = containers.map(container => ({ ...container, id: `new-${container.id}` }))
  module.advance(30_000)
  assert.ok(value(await module.refresh(['0/solo']), '0/solo', 'container'))
  assert.equal(module.reloads, 0)
  arcane.containers[0] = containers.slice(1)
  module.advance(30_000)
  await module.refresh(['0'])
  assert.equal(module.reloads, 1)
})

test('reads every page, and shares one read between calls close together', async () => {
  const many = Array.from({ length: 230 }, (_, index) => container(`box-${index}`))
  await using module = await start({ containers: { 0: many } })
  assert.equal((await module.catalog()).length, 231)
  const requests = module.requests.length
  await module.refresh(['0'])
  await module.refresh(['0/box-7'])
  assert.equal(module.requests.length, requests)
})

test('keeps the other hosts when one is away', async () => {
  let away = true
  await using module = await start({
    hosts: [host('0', 'homelab'), host('abc', 'nas'), host('off', 'old', { enabled: false })],
    answer: ({ url }) => away && url.pathname.startsWith('/api/agents/abc/') ? new Response('', { status: 502 }) : undefined,
  })
  const listed = await module.catalog()
  assert.deepEqual(listed.filter(({ partOf }) => !partOf).map(({ label }) => label), ['homelab', 'nas'])
  assert.equal(listed.some(({ partOf }) => partOf === 'abc'), false)
  const reports = await module.refresh(['0', 'abc'])
  assert.ok(value(reports, '0', 'overview'))
  assert.equal(value(reports, 'abc', 'overview'), null)
  assert.equal(module.reloads, 0)
  away = false
  module.advance(30_000)
  await module.refresh(['0', 'abc'])
  assert.equal(module.reloads, 1, 'its containers are listed once it is back')
})

test('says what is wrong with a key, an address or an old Arcane', async () => {
  const failing = async (answer: Arcane['answer'], pattern: RegExp) => {
    await using module = await start({ answer })
    await rejects(module.catalog(), pattern)
  }
  await failing(() => Response.json({}, { status: 401 }), /doesn’t know this key/)
  await failing(({ url }) => url.pathname.endsWith('/projects') ? Response.json({ detail: 'permission denied: projects:list' }, { status: 403 }) : undefined, /Turn on projects:list/)
  await failing(({ url }) => url.pathname === '/api/agents' ? Response.json({ data: [] }) : undefined, /Turn on environments:list/)
  await failing(({ url }) => url.pathname === '/api/environments' ? Response.json({ data: [] }) : new Response('', { status: 404 }), /needs Arcane 3 or later/)
  await failing(() => new Response('', { status: 404 }), /no Arcane at this address/)
  await failing(() => new Response('<html>', { status: 200 }), /no Arcane at this address/)
  await failing(() => new Response('', { status: 301, headers: { location: 'https://arcane.lan/api/agents' } }), /Use https:\/\/arcane\.lan instead/)
  await failing(() => new Response('', { status: 500 }), /answered 500/)
})
