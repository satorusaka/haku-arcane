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
  reports.find(report => report.key === key && report.capability === `satorusaka.arcane.${capability}.${capability === 'updates' ? 'v2' : 'v1'}`)!.value as any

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
    { id: 'auth-postgres-1', name: 'auth-postgres', stack: 'auth', from: '16.11-alpine', to: '17.7-alpine', major: true, updating: false, problem: null },
    { id: 'docs-app-1', name: 'docs-app', stack: 'docs', from: '', to: 'New image', major: false, updating: false, problem: null },
    { id: 'immich-immich-1', name: 'immich', stack: 'immich', from: '3.2.0', to: '3.3.1', major: false, updating: false, problem: null },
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

test('reports stacks that need a look first', async () => {
  await using module = await start()
  await module.catalog()
  const report = value(await module.refresh(['0']), '0', 'stacks')
  assert.deepEqual([report.total, report.trouble], [4, 2])
  assert.deepEqual(report.items.map(({ name, state, updates, place }: any) => [name, state, updates, place]),
    [['docs', 'unhealthy', 1, 0], ['games', 'stopped', 0, 2], ['auth', 'running', 1, 3], ['immich', 'running', 1, 3]])
})

test('sums the host up, with the containers using the most memory first', async () => {
  await using module = await start()
  await module.catalog()
  const report = value(await module.refresh(['0']), '0', 'overview')
  assert.deepEqual([report.host, report.running, report.stopped, report.unhealthy, report.updates], ['homelab', 4, 1, 1, 3])
  assert.deepEqual(report.busiest.map(({ name }: any) => name), ['immich', 'docs-app', 'auth-postgres', 'solo'])
  assert.equal(report.busiest[0].bytes, report.most)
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

/** An Arcane that takes updates. `answer` is what it says to one, and `history` what it has done. */
async function updating(answer = () => Response.json({ success: true, data: { startedAt: '2026-12-24T04:00:01Z' } }, { status: 202 })) {
  const arcane = { containers: { 0: containers as { id: string }[] }, history: [] as object[] }
  const module = await start({ ...arcane, answer: ({ url, method }) =>
    method === 'POST' ? answer() : url.pathname.endsWith('/updater/history') ? Response.json({ data: arcane.history }) : undefined })
  await module.catalog()
  const tap = (container: string) => module.invoke({ key: '0', capability: 'satorusaka.arcane.updates.v2', action: 'update', args: { container } })
  /** The row after Haku lists and reads again. */
  const row = async (id = 'immich-immich-1') => {
    await module.catalog()
    return value(await module.refresh(['0']), '0', 'updates').items.find((item: any) => item.id === id)
  }
  const replace = (items: { id: string }[]) => { arcane.containers[0] = items }
  return { module, arcane, tap, row, replace, [Symbol.asyncDispose]: () => module[Symbol.asyncDispose]() }
}
const posts = (requests: ModuleRequest[]) => requests.filter(({ method }) => method === 'POST').map(({ url }) => url.pathname + url.search)
const immich = containers[0]!

test('updates a container, and says so until it has its new id', async () => {
  await using update = await updating()
  assert.equal(await update.tap('immich-immich-1'), 'accepted')
  assert.deepEqual(posts(update.module.requests), ['/api/agents/0/containers/id-immich-immich-1/update?async=true'])
  assert.equal(update.module.reloads, 1, 'the new state shows at once')
  assert.equal((await update.row()).updating, true)
  assert.equal(update.module.reloads, 2, 'and is read again soon')

  assert.equal(await update.tap('immich-immich-1'), 'accepted')
  assert.equal(posts(update.module.requests).length, 1, 'a second tap starts nothing')

  update.replace(containers.slice(1))
  assert.equal((await update.row()).updating, true, 'the row stays while Docker replaces the container')
  assert.ok(update.module.resources.some(({ key }) => key === '0/immich-immich-1'), 'and so does the container')

  update.replace([{ ...immich, id: 'new', updateInfo: { ...immich.updateInfo, hasUpdate: false } } as never, ...containers.slice(1)])
  assert.equal(await update.row(), undefined)
  const { reloads } = update.module
  await update.row()
  assert.equal(update.module.reloads, reloads, 'then Haku reads at its usual pace')
})

test('says an update failed for ten minutes, and lets it be tried again', async () => {
  await using update = await updating()
  update.arcane.history = [{ resourceId: 'id-immich-immich-1', status: 'failed', startTime: '2026-12-23T04:00:00Z' }]
  await update.tap('immich-immich-1')
  assert.equal((await update.row()).updating, true, 'an older failure says nothing about this one')
  update.arcane.history.unshift({ resourceId: 'id-immich-immich-1', status: 'failed', startTime: '2026-12-24T04:00:02.5Z' })
  const failed = await update.row()
  assert.deepEqual([failed.updating, failed.problem], [false, 'Update failed'])
  assert.equal((await update.row('docs-app-1')).problem, null)
  await update.tap('immich-immich-1')
  assert.equal(posts(update.module.requests).length, 2)
  await update.row()
  update.module.advance(11 * 60_000)
  assert.equal((await update.row()).problem, null)
})

test('names the permission a key is missing, and goes on reading', async () => {
  await using update = await updating(() => Response.json({ detail: 'permission denied: image-updates:apply' }, { status: 403 }))
  assert.equal(await update.tap('immich-immich-1'), 'declined')
  const row = await update.row()
  assert.deepEqual([row.updating, row.problem], [false, 'Turn on image-updates:apply'])
})

test('updates the container on the server it was tapped for, not its namesake', async () => {
  await using module = await start({ hosts: [host('0', 'homelab'), host('abc', 'nas')],
    answer: ({ method, url }) => method === 'POST' ? Response.json({ data: { startedAt: now } }, { status: 202 }) : undefined })
  await module.catalog()
  assert.equal(await module.invoke({ key: 'abc', capability: 'satorusaka.arcane.updates.v2', action: 'update', args: { container: 'immich-immich-1' } }), 'accepted')
  assert.deepEqual(module.requests.filter(({ method }) => method === 'POST').map(({ url }) => url.pathname), ['/api/agents/abc/containers/id-immich-immich-1/update'])
  const reports = await module.refresh(['0', 'abc'])
  assert.deepEqual(['0', 'abc'].map(key => value(reports, key, 'updates').items.find(({ name }: any) => name === 'immich').updating), [false, true])
})

test('updates only a container that has one waiting', async () => {
  await using update = await updating()
  for (const name of ['solo', 'docs-worker-2', 'gone']) assert.equal(await update.tap(name), 'declined')
  assert.deepEqual(posts(update.module.requests), [])
})

test('the Test button names Arcane, and sends nothing of the Owner’s', async () => {
  const answering = (answer: () => Response) => startModule({ settings: { address: '192.168.1.20:3552', apiKey: 'made-up-key' }, now, respond: ({ url }) => url.pathname === '/api/version' ? answer() : new Response('', { status: 404 }) })
  await using module = await answering(() => Response.json({ currentVersion: 'v3.4.2', releaseUrl: 'https://github.com/getarcaneapp/arcane/releases/latest', updateAvailable: false }))
  assert.equal(await module.identify('address'), 'Arcane 3.4.2')
  assert.ok(module.requests.length === 1 && module.requests.every(({ method, headers }) => method === 'GET' && !headers.authorization && !headers['x-api-key'] && !headers['x-emby-token'] && !headers['x-plex-token']))
  await using other = await answering(() => new Response('<html>'))
  await rejects(other.identify('address'), /no .+ at this address/)
  await using wrong = await answering(() => Response.json({ currentVersion: 'v1.9.0', updateAvailable: true }))
  await rejects(wrong.identify('address'), /needs Arcane 3 or later/)
})
