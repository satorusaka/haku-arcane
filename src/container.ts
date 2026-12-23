import { capsule, input, preview, stack, text, value, when, widget, paint, level } from 'haku-sdk/widgets'
import type { WidgetRef } from 'haku-sdk/widgets'
import { bar, dot, is, line, lines, name, palette, quiet, row, size, update, wide } from './parts.ts'

const container = input('container', 'satorusaka.arcane.container.v1')
const f = (field: string) => container.field(field)
const running = is(f('running'), true)

const reading = (words: string, number: WidgetRef, unit: string | WidgetRef, share: WidgetRef, points: number) => wide(stack({ axis: 'vertical', align: 'stretch', gap: 5 },
  quiet(words, 11, 'tertiary'), value(number, { unit, unitStyle: 'compact', fallback: '—', typography: size(points), unitTypography: size(11) }), bar(share)))
const readings = (gap: number, points: number) => when(stack({ axis: 'horizontal', align: 'start', gap, fill: true },
  reading('CPU', f('cpu'), '%', f('cpu'), points), reading('Memory', f('memory'), f('memoryUnit'), f('memoryShare'), points)), running)
const status = row(6, ...dot(f('state')), quiet(f('stateText')))
const waiting = when(update(paint(text(f('update'), 'body', { family: 'mono', size: 11, lines: 1 }), 'good')), { field: f('update'), present: true })
const since = level(text(f('since'), 'body', { size: 12, lines: 1 }), 'tertiary')

const base = widget('satorusaka.arcane.container', '1.0.0', 'Container', [container], {
  '2x1': capsule(line(12, ...dot(f('state'), 10), wide(lines(1, name(f('name'), 14), quiet(f('stateText')))))),
  '2x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
    lines(3, name(f('name'), 16), status, waiting), readings(6, 16), when(since, is(f('running'), false))),
  '4x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 8, fill: true },
    stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 }, wide(lines(3, name(f('name'), 16), status)), stack({ axis: 'vertical', align: 'end', gap: 5 }, since, waiting)), readings(20, 20)),
}, {}, palette)

export const sample = { name: 'immich', state: 'running', stateText: 'Healthy', running: true, since: 'Up 3 days', cpu: 12, memory: 842, memoryUnit: 'MB', memoryShare: 41, update: '3.3.1' }
export default preview(base, { reports: { container: sample } })
