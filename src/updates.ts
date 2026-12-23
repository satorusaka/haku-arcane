import { capsule, icon, input, level, paint, preview, stack, text, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode } from 'haku-sdk/widgets'
import { apart, cell, checked, column, heading, is, line, lines, name, palette, quiet, row, scrolling, size, wide } from './parts.ts'
import type { Item } from './parts.ts'

const updates = input('updates', 'satorusaka.arcane.updates.v1')
const f = (field: string) => updates.field(field)
const some = { field: f('count'), above: 0 }
const none = is(f('count'), 0)

const code = { family: 'mono' as const, size: 11, lines: 1 }
const to = (item: Item): WidgetNode[] => [
  when(paint(text(item.to!, 'body', code), 'good'), is(item.major!, false)), when(paint(text(item.to!, 'body', code), 'warn'), is(item.major!, true)),
]
const versions = (item: Item) => row(4, when(row(4, level(text(item.from!, 'body', code), 'tertiary'), level(icon('arrow_forward', 'to', 11), 'tertiary')), { field: item.from!, equals: '', not: true }), ...to(item))
const major = (item: Item) => when(paint(text('Major', 'body', size(11, 'medium')), 'warn'), is(item.major!, true))

const upToDate = (glyph: number) => when(stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 6, fill: true },
  paint(icon('check_circle', undefined, glyph), 'good'), text('All up to date', 'body', size(14, 'medium')), checked(f('checkedAt'))), none)
const noun = (words: (words: string) => WidgetNode): WidgetNode[] => [when(words('update'), is(f('count'), 1)), when(words('updates'), { field: f('count'), equals: 1, not: true })]

const base = widget('satorusaka.arcane.updates', '1.0.0', 'Available updates', [updates], {
  '2x1': capsule(line(12, when(icon('deployed_code_update', undefined, 24), some), when(paint(icon('check_circle', undefined, 24), 'good'), none),
    when(stack({ axis: 'horizontal', align: 'baseline', gap: 5 }, value(f('count'), { typography: size(20, 'medium') }), ...noun(words => quiet(words, 13))), some), when(name('Up to date', 14), none))),
  '2x2': column(0, when(column(4, heading('deployed_code_update', 'Updates'), value(f('count'), { typography: size(44, 'light') }),
    level(text(f('names'), 'body', { size: 12, lines: 2 }), 'secondary')), some), upToDate(32)),
  '4x2': column(0, when(column(6, heading('deployed_code_update', 'Updates', checked(f('checkedAt'))),
    scrolling(f('items'), { air: 3, empty: 'Up to date', row: item => line(8, wide(name(item.name!)), versions(item)) })), some), upToDate(32)),
  '4x3..4x4': column(0, when(column(8,
    apart(8, stack({ axis: 'horizontal', align: 'baseline', gap: 6 }, value(f('count'), { typography: size(28, 'light') }), ...noun(words => text(words, 'body', size(16, 'medium')))), checked(f('checkedAt'))),
    scrolling(f('items'), { air: 5, empty: 'Up to date', row: item => line(8, wide(lines(2, name(item.name!), when(quiet(item.stack!, 11, 'tertiary'), { field: item.stack!, equals: '', not: true }))), cell(150, major(item), versions(item))) })), some), upToDate(40)),
}, {}, palette)

const item = (name: string, stack: string, from: string, to: string, major = false) => ({ name, stack, from, to, major })
export const sample = {
  count: 7, checkedAt: '2026-12-12T09:51:00Z', names: 'authentik, immich and 5 more', items: [
    item('authentik', 'auth', '2026.10.2', '2026.10.4'), item('immich', 'photos', '3.2.0', '3.3.1'), item('jellyfin', 'media', '10.11.4', '10.11.5'),
    item('paperless', 'docs', '2.20.1', '2.20.3'), item('postgres', 'auth', '16.11', '17.7', true), item('uptime-kuma', 'monitoring', '', 'New image'), item('vaultwarden', 'vault', '1.35.0', '1.35.1'),
  ],
}
export default preview(base, { reports: { updates: sample } })
