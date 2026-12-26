import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeContext, RuntimeReport, RuntimeResource } from 'haku-sdk/runtime'
import { container as containerCapability, overview as overviewCapability, rows, stacks as stacksCapability, updates as updatesCapability } from './capabilities.ts'

type Settings = { address: string }
type Context = RuntimeContext<Settings>
/** A Docker host. Arcane calls it an environment, or an agent in its API. */
type Host = { id: string; name: string; enabled: boolean }
type Container = {
  id: string; names: string[]; state: string; status: string; labels: Record<string, string> | null
  resourceSample?: { cpuPercent?: number; memoryUsageBytes: number; memoryLimitBytes: number }
  updateInfo?: { hasUpdate: boolean; blocked?: boolean; checkTime: string; currentVersion: string; latestVersion: string }
}
type Stack = { name: string; status: string; runningCount: number; serviceCount: number }
type Page<T> = { data: T[] | null; pagination?: { hasNextPage?: boolean } }
/** One line of what Arcane updated, by the id the container had before. */
type Done = { resourceId: string; status: string; startTime: string }
type HostData = { containers: Container[]; stacks: Stack[]; names: Map<Container, string> }

const pageSize = 100
/** Haku asks for up to 20 resources a call, so calls close together share one read. */
const freshMs = 10_000
const hostCapabilities = [updatesCapability.name, stacksCapability.name, overviewCapability.name]

/** What Haku was told each host has, to notice a new, renamed or removed container. */
const listed = new Map<string, string>()
/** The hosts Haku was told about, one that didn't answer included. */
let hostsListed = ''
let read: { at: number; hosts: Host[]; data: Map<string, Promise<HostData>> } | undefined

/**
 * Updates started from Haku, by the container's key, until Arcane is done with them. `since` is Arcane's own time.
 * A failed one keeps its `problem` for a while.
 */
const started = new Map<string, { container: Container; since: number; at: number; problem?: string }>()
const updateLimitMs = 30 * 60_000
const problemMs = 10 * 60_000

const server = (ctx: Context) => ctx.settings.address.includes('://') ? ctx.settings.address : `http://${ctx.settings.address}`
const send = (ctx: Context, path: string, method = 'GET') => ctx.fetch(new URL(`/api${path}`, server(ctx)), { method, headers: { 'X-API-Key': ctx.secret('apiKey') } })
const unknownKey = (ctx: Context) => ctx.keyRejected('Arcane doesn’t know this key.')

async function ask<T>(ctx: Context, path: string): Promise<Page<T>> {
  const response = await send(ctx, path)
  if (response.status === 401) throw unknownKey(ctx)
  if (response.status === 403) {
    const permission = /permission denied: ([\w:.-]+)/.exec(await response.text())?.[1]
    throw ctx.keyRejected(permission ? `Turn on ${permission} for this key.` : 'This key may not read containers.')
  }
  const location = response.headers.location
  if (response.status >= 300 && response.status < 400 && location) {
    throw new Error(`This address forwards to another. Use ${new URL(location, server(ctx)).origin} instead.`)
  }
  const answer = response.ok ? await response.json<Page<T>>().catch(() => undefined) : undefined
  if (answer && 'data' in answer) return answer
  if (response.ok || response.status === 404) throw new Error('There’s no Arcane at this address.')
  throw new Error(`Arcane answered ${response.status}.`)
}
async function all<T>(ctx: Context, path: string): Promise<T[]> {
  const found: T[] = []
  while (true) {
    const { data, pagination } = await ask<T>(ctx, `${path}${path.includes('?') ? '&' : '?'}limit=${pageSize}&start=${found.length}`)
    found.push(...data ?? [])
    if (!data?.length || !pagination?.hasNextPage) return found
  }
}

async function readHosts(ctx: Context) {
  // Version 3 moved a host's address in the API from `environments` to `agents`.
  const probe = await send(ctx, '/agents?limit=1')
  if (probe.status === 404 && (await send(ctx, '/environments?limit=1')).status !== 404) throw new Error('Haku needs Arcane 3 or later.')
  const hosts = await all<Host>(ctx, '/agents')
  // Arcane answers a key without this permission with an empty list.
  if (!hosts.length) throw ctx.keyRejected('Turn on environments:list for this key.')
  return hosts.filter(({ enabled }) => enabled)
}

/** Docker Compose names a container `stack-service-1`. The number says nothing when there is only one. */
function shortName({ names, labels }: Container) {
  const [stack, service] = [labels?.['com.docker.compose.project'], labels?.['com.docker.compose.service']]
  const name = names[0]?.replace(/^\//, '') || 'Container'
  return stack && service && name === `${stack}-${service}-1` ? stack === service ? service : `${stack}-${service}` : name
}
const nameOf = ({ names }: Container) => names[0]?.replace(/^\//, '') ?? ''

const baseOf = (host: Host) => `/agents/${encodeURIComponent(host.id)}`
/** An updated container gets a new id in Docker, so Haku knows it by its host and name. */
const keyOf = (host: Host, container: Container) => `${host.id}/${nameOf(container)}`

/** Forgets the updates that are done, and marks the ones that failed. */
async function follow(ctx: Context, host: Host, containers: Container[]) {
  const own = [...started].filter(([key]) => key.startsWith(`${host.id}/`))
  if (!own.length) return
  // Without an answer the containers still tell when an update is done.
  const done = own.some(([, { problem }]) => !problem)
    ? await ask<Done>(ctx, `${baseOf(host)}/updater/history?limit=50`).then(({ data }) => data ?? [], () => []) : []
  for (const [key, update] of own) {
    const now = containers.find(container => keyOf(host, container) === key)
    const result = done.find(({ resourceId, startTime }) => resourceId === update.container.id && Date.parse(startTime) >= update.since)
    if (now && (now.id !== update.container.id || !waiting(now))) started.delete(key)
    else if (update.problem) { if (ctx.now() - update.at > problemMs) started.delete(key) }
    else if (result?.status === 'failed') started.set(key, { ...update, at: ctx.now(), problem: 'Update failed' })
    else if (result || ctx.now() - update.at > updateLimitMs) started.delete(key)
    // Docker removes the old container before it adds the new one.
    else if (!now) containers.push(update.container)
  }
}

async function readHost(ctx: Context, host: Host): Promise<HostData> {
  const base = baseOf(host)
  const [containers, stacks] = await Promise.all([
    // Arcane adds CPU and memory only to a list sorted by them.
    all<Container>(ctx, `${base}/containers?sort=memoryUsage&order=desc`),
    all<Stack>(ctx, `${base}/projects`),
  ])
  const named = containers.filter(nameOf)
  await follow(ctx, host, named)
  return { containers: named, stacks, names: new Map(named.map(container => [container, shortName(container).slice(0, 64)])) }
}

async function current(ctx: Context) {
  if (read && ctx.now() - read.at < freshMs) return read
  return read = { at: ctx.now(), hosts: await readHosts(ctx), data: new Map() }
}
function dataOf(ctx: Context, from: NonNullable<typeof read>, host: Host) {
  const known = from.data.get(host.id)
  if (known) return known
  const reading = readHost(ctx, host)
  from.data.set(host.id, reading)
  // A failed read isn't kept.
  reading.catch(() => { if (read === from) read = undefined })
  return reading
}
const idsOf = (hosts: Host[]) => hosts.map(({ id }) => id).join(' ')
const signature = (host: Host, { containers }: HostData) => JSON.stringify([host.name, ...containers.map(nameOf).sort()])

type State = 'running' | 'unhealthy' | 'partial' | 'stopped'
/** Docker's words, such as `Up 3 days (unhealthy)` and `Exited (0) 2 days ago`. */
function stateOf({ state, status }: Container): { state: State; stateText: string; running: boolean; since: string } {
  const since = (/^(Up .+?)(?: \(.*\))?$/.exec(status)?.[1] ?? /^Exited \(\d+\) (.+)$/.exec(status)?.[1] ?? '').slice(0, 64)
  if (state === 'running') {
    const [word, text] = status.includes('(unhealthy)') ? ['unhealthy', 'Unhealthy'] as const
      : ['running', status.includes('(healthy)') ? 'Healthy' : status.includes('(health: starting)') ? 'Starting' : 'Running'] as const
    return { state: word, stateText: text, running: true, since }
  }
  if (state === 'restarting') return { state: 'unhealthy', stateText: 'Restarting', running: false, since: '' }
  return { state: 'stopped', stateText: state === 'paused' ? 'Paused' : state === 'created' ? 'Not started' : 'Stopped', running: false, since: state === 'paused' ? '' : since }
}

const size = (bytes: number): [number, string] => {
  const mb = bytes / 1_048_576
  return mb >= 1000 ? [Math.round(mb / 1024 * 10) / 10, 'GB'] : [Math.round(mb), 'MB']
}
const version = (text: string) => text.trim().slice(0, 32)
const waiting = ({ updateInfo }: Container) => Boolean(updateInfo?.hasUpdate && !updateInfo.blocked)
/** The first number of both versions, when both have one and the new one is higher: Postgres 16 to 17. */
function isMajor(from: string, to: string) {
  const [old, next] = [from, to].map(text => /^v?(\d+)(?=\.|-|$)/.exec(text)?.[1])
  return old !== undefined && next !== undefined && Number(next) > Number(old)
}
/** Often only the image behind a tag changed, and there is no newer version to name. */
const newVersion = ({ updateInfo }: Container) => {
  const [from, to] = [version(updateInfo?.currentVersion ?? ''), version(updateInfo?.latestVersion ?? '')]
  return to && to !== from ? to : null
}

function updatesReport(host: Host, { containers, names }: HostData) {
  const found = containers.filter(waiting).map(container => {
    const from = version(container.updateInfo!.currentVersion)
    const to = newVersion(container)
    const update = started.get(keyOf(host, container))
    return {
      id: nameOf(container), name: names.get(container)!, stack: (container.labels?.['com.docker.compose.project'] ?? '').slice(0, 64), from: to ? from : '', to: to ?? 'New image', major: Boolean(to && isMajor(from, to)),
      updating: Boolean(update && !update.problem), problem: update?.problem ?? null,
    }
  }).sort((a, b) => a.name.localeCompare(b.name))
  const checks = containers.map(({ updateInfo }) => Date.parse(updateInfo?.checkTime ?? '')).filter(at => at > 0)
  const first = found.slice(0, 2).map(({ name }) => name).join(', ')
  return {
    count: found.length, checkedAt: checks.length ? new Date(Math.max(...checks)).toISOString() : null,
    names: found.length > 2 ? `${first} and ${found.length - 2} more` : first, items: found.slice(0, rows),
  }
}

function containerReport(container: Container, { names }: HostData) {
  const { resourceSample: sample } = container
  const state = stateOf(container)
  const [memory, memoryUnit] = sample && state.running ? size(sample.memoryUsageBytes) : [null, 'MB']
  return {
    name: names.get(container)!, ...state, cpu: state.running ? sample?.cpuPercent ?? null : null, memory, memoryUnit: memoryUnit as string,
    memoryShare: memory !== null && sample!.memoryLimitBytes ? Math.min(100, sample!.memoryUsageBytes / sample!.memoryLimitBytes * 100) : null,
    update: waiting(container) ? newVersion(container) ?? 'Update' : null,
  }
}

const place: Record<State, number> = { unhealthy: 0, partial: 1, stopped: 2, running: 3 }
function stacksReport({ stacks, containers }: HostData) {
  const items = stacks.map(stack => {
    const own = containers.filter(({ labels }) => labels?.['com.docker.compose.project'] === stack.name)
    const state: State = own.some(container => stateOf(container).state === 'unhealthy') ? 'unhealthy'
      : !stack.runningCount ? 'stopped' : stack.runningCount < stack.serviceCount ? 'partial' : 'running'
    return { name: stack.name.slice(0, 64), running: stack.runningCount, total: stack.serviceCount, state, updates: own.filter(waiting).length, place: place[state] }
  }).sort((a, b) => a.place - b.place || a.name.localeCompare(b.name))
  return { total: items.length, trouble: items.filter(({ state }) => state !== 'running').length, items: items.slice(0, rows) }
}

function overviewReport(host: Host, data: HostData) {
  const states = data.containers.map(stateOf)
  const running = data.containers.filter(container => container.resourceSample && stateOf(container).running)
    .sort((a, b) => b.resourceSample!.memoryUsageBytes - a.resourceSample!.memoryUsageBytes).slice(0, rows)
  return {
    host: host.name.slice(0, 64), running: states.filter(({ running }) => running).length, stopped: states.filter(({ state }) => state === 'stopped').length,
    unhealthy: states.filter(({ state }) => state === 'unhealthy').length, updates: data.containers.filter(waiting).length,
    most: running[0]?.resourceSample!.memoryUsageBytes || 1,
    busiest: running.map(container => {
      const sample = container.resourceSample!
      const [memory, memoryUnit] = size(sample.memoryUsageBytes)
      return { name: data.names.get(container)!, state: stateOf(container).state, cpu: sample.cpuPercent ?? null, memory, memoryUnit, bytes: sample.memoryUsageBytes }
    }),
  }
}

export const { identify, catalog, refresh, invoke } = defineRuntimeModule<Settings>({
  async identify(ctx) {
    const { currentVersion, updateAvailable } = await (await ctx.fetch(new URL('/api/version', server(ctx)))).json<{ currentVersion?: string; updateAvailable?: boolean }>()
    if (!currentVersion || updateAvailable === undefined) return null
    const [version, major] = /^v?((\d+)\.[\d.]+)/.exec(currentVersion)?.slice(1) ?? []
    if (Number(major) < 3) throw new Error('Haku needs Arcane 3 or later.')
    return version ? `Arcane ${version}` : 'Arcane'
  },

  async catalog(ctx) {
    read = undefined
    listed.clear()
    const from = await current(ctx)
    hostsListed = idsOf(from.hosts)
    const found = await Promise.allSettled(from.hosts.map(host => dataOf(ctx, from, host)))
    const failed = found.find(result => result.status === 'rejected')
    // One host being away is no reason to lose the others.
    if (failed && !found.some(({ status }) => status === 'fulfilled')) throw failed.reason
    return from.hosts.flatMap((host, index): RuntimeResource[] => {
      const result = found[index]!
      const whole = { key: host.id, label: host.name.slice(0, 120) || 'Docker', icon: 'deployed_code', order: index, capabilities: hostCapabilities }
      if (result.status === 'rejected') return [whole]
      listed.set(host.id, signature(host, result.value))
      return [whole, ...result.value.containers.map(container => ({
        key: keyOf(host, container), label: result.value.names.get(container)!, icon: 'deployed_code', order: index, capabilities: [containerCapability.name], partOf: host.id,
      }))]
    })
  },

  async refresh(ctx, keys) {
    const from = await current(ctx)
    const wanted = from.hosts.filter(({ id }) => keys.some(key => key === id || key.startsWith(`${id}/`)))
    const found = new Map<string, HostData>()
    const results = await Promise.allSettled(wanted.map(host => dataOf(ctx, from, host)))
    results.forEach((result, index) => { if (result.status === 'fulfilled') found.set(wanted[index]!.id, result.value) })
    const failed = results.find(result => result.status === 'rejected')
    if (failed && !found.size) throw failed.reason

    const changed = wanted.some(host => found.has(host.id) && listed.get(host.id) !== signature(host, found.get(host.id)!))
    // Listing again also reads again, after 10 seconds instead of 30, which shows the end of an update sooner.
    const updating = [...started.values()].some(({ problem }) => !problem)
    if (changed || updating || hostsListed !== idsOf(from.hosts)) await ctx.resources.reload()

    return keys.flatMap((key): RuntimeReport[] => {
      const host = from.hosts.find(({ id }) => key === id || key.startsWith(`${id}/`))
      const data = host && found.get(host.id)
      if (key.includes('/')) {
        const container = data?.containers.find(container => keyOf(host!, container) === key)
        return [{ key, capability: containerCapability.name, value: container ? containerReport(container, data!) : null }]
      }
      return [
        { key, capability: updatesCapability.name, value: data ? updatesReport(host!, data) : null },
        { key, capability: stacksCapability.name, value: data ? stacksReport(data) : null },
        { key, capability: overviewCapability.name, value: data ? overviewReport(host!, data) : null },
      ]
    })
  },
  async invoke(ctx, { key, capability, action, args }) {
    if (capability !== updatesCapability.name || action !== 'update') return 'declined'
    const host = (await current(ctx)).hosts.find(({ id }) => id === key)
    // The id changes with every update, so it is read now. This list isn't sorted, so Arcane doesn't have to measure anything.
    const container = host && (await all<Container>(ctx, `${baseOf(host)}/containers`)).find(container => nameOf(container) === args.container)
    if (!container || !waiting(container)) return 'declined'
    const own = keyOf(host, container)
    if (started.has(own) && !started.get(own)!.problem) return 'accepted'

    const response = await send(ctx, `${baseOf(host)}/containers/${encodeURIComponent(container.id)}/update?async=true`, 'POST')
    if (response.status === 401) throw unknownKey(ctx)
    // Reading still works without this permission, so the connection goes on.
    const problem = response.status === 403 ? 'Turn on image-updates:apply' : response.ok ? undefined : 'Update failed'
    if (problem) ctx.log('warn', response.status === 403 ? 'Turn on image-updates:apply for this key to update containers.' : `Arcane answered ${response.status} to an update.`)
    const since = problem ? 0 : Date.parse((await response.json<{ data?: { startedAt?: string } }>().catch(() => undefined))?.data?.startedAt ?? '') || 0
    started.set(own, { container, since, at: ctx.now(), problem })
    read = undefined
    await ctx.resources.reload()
    return problem ? 'declined' : 'accepted'
  },
})
