import { input, preview, stack, value, when, widget } from 'haku-sdk/widgets'
import { servers } from './capabilities.ts'
import { bar, cell, column, dot, heading, is, line, lines, missing, name, on, palette, quiet, row, scrolling, server, several, single, size, wide } from './parts.ts'

const docker = input('docker', 'satorusaka.arcane.overview.v1', { multiple: { max: servers, combine: {
  host: 'first', running: 'sum', stopped: 'sum', unhealthy: 'sum', updates: 'sum', most: 'max', busiest: { by: ['bytes'], descending: true },
} } })
const f = docker.all

const big = size(32, 'light')
const count = (words: string, field: string, ink?: string) => wide(stack({ axis: 'vertical', align: 'start', gap: 2 },
  ...(ink ? [when(value(f(field), { paint: ink, typography: big }), { field: f(field), above: 0 }), when(value(f(field), { level: 'tertiary', typography: big }), is(f(field), 0))] : [value(f(field), { typography: big })]), quiet(words)))
const counts = stack({ axis: 'horizontal', align: 'start', gap: 8 }, count('Running', 'running'), count('Stopped', 'stopped'), count('Unhealthy', 'unhealthy', 'bad'), count('Updates', 'updates', 'good'))
const head = heading('deployed_code', 'Docker', row(8, missing(docker), when(quiet(f('host'), 12, 'tertiary'), single(docker)),
  when(row(4, value(docker.picked, { level: 'tertiary', typography: size(12) }), quiet('servers', 12, 'tertiary')), several(docker))))
const small = { unitStyle: 'compact' as const, fallback: '—', typography: size(12), unitTypography: size(11) }

/** The counts over the containers using the most memory, with bars this wide. */
const tall = (across: number) => column(10, head, counts, scrolling(f('busiest'), { air: 4, empty: 'Nothing running', row: item => line(9, ...dot(item.state!), when(wide(name(item.name!)), single(docker)),
  when(wide(lines(0, name(item.name!), server(item))), several(docker)), bar(item.bytes!, across, f('most')),
  cell(54, value(item.memory!, { unit: item.memoryUnit!, ...small })), cell(38, value(item.cpu!, { unit: '%', digits: 0, level: 'secondary', ...small }))) }))

const base = widget('satorusaka.arcane.overview', '1.2.0', 'Docker overview', [docker], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 8, fill: true }, head, counts),
  '4x3..4x8': tall(64),
  '5x3..6x8': tall(110),
}, {}, palette)

const item = (name: string, cpu: number, memory: number, memoryUnit: string, state = 'running') => ({ name, cpu, memory, memoryUnit, bytes: memory * (memoryUnit === 'GB' ? 1024 : 1) * 1_048_576, state })
export const sample = { host: 'homelab', running: 22, stopped: 2, unhealthy: 1, updates: 7, most: 1.9 * 1024 * 1_048_576, busiest: [
  item('jellyfin', 34, 1.9, 'GB'), item('paperless', 88, 1.2, 'GB', 'unhealthy'), item('immich', 12, 842, 'MB'), item('authentik', 3, 610, 'MB'),
  item('postgres', 2, 388, 'MB'), item('haku', 1, 240, 'MB'), item('uptime-kuma', 1, 122, 'MB'), item('vaultwarden', 0, 74, 'MB'), item('caddy', 0, 48, 'MB'),
] }
/** A second server, for the previews. */
export const second = { host: 'nas', running: 9, stopped: 1, unhealthy: 0, updates: 2, most: 640 * 1_048_576, busiest: [item('syncthing', 4, 640, 'MB'), item('samba', 1, 96, 'MB'), item('backup', 0, 60, 'MB')] }
export default preview(base, { reports: { docker: on(['homelab', sample], ['nas', second]) } })
