import { input, preview, stack, value, when, widget } from 'haku-sdk/widgets'
import { bar, cell, column, dot, heading, is, line, name, palette, quiet, scrolling, size, wide } from './parts.ts'

const docker = input('docker', 'satorusaka.arcane.overview.v1')
const f = (field: string) => docker.field(field)

const big = size(32, 'light')
const count = (words: string, field: string, ink?: string) => wide(stack({ axis: 'vertical', align: 'start', gap: 2 },
  ...(ink ? [when(value(f(field), { paint: ink, typography: big }), { field: f(field), above: 0 }), when(value(f(field), { level: 'tertiary', typography: big }), is(f(field), 0))] : [value(f(field), { typography: big })]), quiet(words)))
const counts = stack({ axis: 'horizontal', align: 'start', gap: 8 }, count('Running', 'running'), count('Stopped', 'stopped'), count('Unhealthy', 'unhealthy', 'bad'), count('Updates', 'updates', 'good'))
const head = heading('deployed_code', 'Docker', quiet(f('host'), 12, 'tertiary'))
const small = { unitStyle: 'compact' as const, fallback: '—', typography: size(12), unitTypography: size(11) }

/** The counts over the containers using the most memory, with bars this wide. */
const tall = (across: number) => column(10, head, counts, scrolling(f('busiest'), { air: 4, empty: 'Nothing running', row: item => line(9, ...dot(item.state!), wide(name(item.name!)), bar(item.share!, across),
  cell(54, value(item.memory!, { unit: item.memoryUnit!, ...small })), cell(38, value(item.cpu!, { unit: '%', digits: 0, level: 'secondary', ...small }))) }))

const base = widget('satorusaka.arcane.overview', '1.1.0', 'Docker overview', [docker], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 8, fill: true }, head, counts),
  '4x3..4x8': tall(64),
  '5x3..6x8': tall(110),
}, {}, palette)

const item = (name: string, cpu: number, memory: number, memoryUnit: string, share: number, state = 'running') => ({ name, cpu, memory, memoryUnit, share, state })
export const sample = { host: 'homelab', running: 22, stopped: 2, unhealthy: 1, updates: 7, busiest: [
  item('jellyfin', 34, 1.9, 'GB', 100), item('paperless', 88, 1.2, 'GB', 63, 'unhealthy'), item('immich', 12, 842, 'MB', 43), item('authentik', 3, 610, 'MB', 31),
  item('postgres', 2, 388, 'MB', 20), item('haku', 1, 240, 'MB', 12), item('uptime-kuma', 1, 122, 'MB', 6), item('vaultwarden', 0, 74, 'MB', 4), item('caddy', 0, 48, 'MB', 2),
] }
export default preview(base, { reports: { docker: sample } })
