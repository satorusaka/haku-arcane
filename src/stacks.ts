import { input, level, paint, preview, text, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode } from 'haku-sdk/widgets'
import { pinned, servers } from './capabilities.ts'
import { cell, column, dot, heading, is, line, lines, missing, name, palette, on, quiet, row, scrolling, server, several, single, size, update, wide } from './parts.ts'
import type { Item } from './parts.ts'

const stacks = input('stacks', 'satorusaka.arcane.stacks.v1', { multiple: { max: servers, combine: { trouble: 'sum', items: { by: ['place', 'name'] } } } })
const f = stacks.all
const trouble = { field: f('trouble'), above: 0 }

const one = (item: Item, updates: boolean) => line(9, ...dot(item.state!), when(wide(name(item.name!)), single(stacks)),
  when(wide(updates ? row(6, name(item.name!), server(item)) : lines(0, name(item.name!), server(item, 10))), several(stacks)),
  ...(updates ? [when(update(value(item.updates!, { paint: 'good', typography: size(12, 'medium') })), { field: item.updates!, above: 0 })] : []),
  cell(40, value(item.running!, { typography: size(13) }), level(text('/', 'body', size(13)), 'tertiary'), value(item.total!, { level: 'tertiary', typography: size(13) })))
/** Up to `most` stacks that need a look stay on top. */
const list = (air: number, most: number, updates = true): WidgetNode => scrolling(f('items'), { air, pin: item => [{ field: item.state!, equals: 'running', not: true }, { field: f('trouble'), below: most + 1 }], empty: 'No stacks', row: item => one(item, updates) })
const summary = row(8, missing(stacks), when(quiet('All running'), is(f('trouble'), 0)), when(row(4, value(f('trouble'), { paint: 'warn', typography: size(12, 'medium') }),
  when(paint(text('needs a look', 'body', size(12, 'medium')), 'warn'), is(f('trouble'), 1)), when(paint(text('need a look', 'body', size(12, 'medium')), 'warn'), { field: f('trouble'), above: 1 })), trouble))

const base = widget('satorusaka.arcane.stacks', '1.2.0', 'Stacks', [stacks], {
  '2x2..2x8': column(4, heading('stacks', 'Stacks'), list(3, pinned.small, false)),
  '4x2': column(4, heading('stacks', 'Stacks', summary), list(3, pinned.small)),
  '4x3..4x8': column(8, heading('stacks', 'Stacks', summary), list(6, pinned.large)),
}, {}, palette)

const item = (name: string, running: number, total: number, state = 'running', updates = 0) => ({ name, running, total, state, updates, place: { unhealthy: 0, partial: 1, stopped: 2, running: 3 }[state]! })
export const sample = { total: 9, trouble: 2, items: [
  item('docs', 3, 4, 'partial', 1), item('games', 0, 1, 'stopped'), item('auth', 3, 3, 'running', 2), item('haku', 2, 2), item('media', 5, 5, 'running', 1),
  item('monitoring', 3, 3, 'running', 1), item('photos', 4, 4, 'running', 1), item('proxy', 1, 1), item('vault', 1, 1, 'running', 1),
] }
/** A second server, for the previews. */
export const second = { total: 3, trouble: 1, items: [item('backup', 0, 2, 'stopped'), item('files', 2, 2), item('downloads', 4, 4, 'running', 1)] }
export default preview(base, { reports: { stacks: on(['homelab', sample], ['nas', second]) } })
