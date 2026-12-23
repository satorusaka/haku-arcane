import { input, level, paint, preview, text, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode } from 'haku-sdk/widgets'
import { cell, column, dot, heading, is, line, name, palette, quiet, row, scrolling, size, update, wide } from './parts.ts'
import type { Item } from './parts.ts'

const stacks = input('stacks', 'satorusaka.arcane.stacks.v1')
const f = (field: string) => stacks.field(field)
const trouble = { field: f('trouble'), above: 0 }

const one = (item: Item, updates: boolean) => line(9, ...dot(item.state!), wide(name(item.name!)),
  ...(updates ? [when(update(value(item.updates!, { paint: 'good', typography: size(12, 'medium') })), { field: item.updates!, above: 0 })] : []),
  cell(40, value(item.running!, { typography: size(13) }), level(text('/', 'body', size(13)), 'tertiary'), value(item.total!, { level: 'tertiary', typography: size(13) })))
const list = (air: number, pin: string, updates = true): WidgetNode => scrolling(f('items'), { air, pin, empty: 'No stacks', row: item => one(item, updates) })
const summary = row(0, when(quiet('All running'), is(f('trouble'), 0)), when(row(4, value(f('trouble'), { paint: 'warn', typography: size(12, 'medium') }),
  when(paint(text('needs a look', 'body', size(12, 'medium')), 'warn'), is(f('trouble'), 1)), when(paint(text('need a look', 'body', size(12, 'medium')), 'warn'), { field: f('trouble'), above: 1 })), trouble))

const base = widget('satorusaka.arcane.stacks', '1.0.0', 'Stacks', [stacks], {
  '2x2': column(4, heading('stacks', 'Stacks'), list(3, 'pinSmall', false)),
  '4x2': column(4, heading('stacks', 'Stacks', summary), list(3, 'pinSmall')),
  '4x3..4x4': column(8, heading('stacks', 'Stacks', summary), list(6, 'pinLarge')),
}, {}, palette)

const item = (name: string, running: number, total: number, state = 'running', updates = 0) => ({ name, running, total, state, updates, pinSmall: state !== 'running', pinLarge: state !== 'running' })
export const sample = { total: 9, trouble: 2, items: [
  item('docs', 3, 4, 'partial', 1), item('games', 0, 1, 'stopped'), item('auth', 3, 3, 'running', 2), item('haku', 2, 2), item('media', 5, 5, 'running', 1),
  item('monitoring', 3, 3, 'running', 1), item('photos', 4, 4, 'running', 1), item('proxy', 1, 1), item('vault', 1, 1, 'running', 1),
] }
export default preview(base, { reports: { stacks: sample } })
