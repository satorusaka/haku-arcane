// What the four widgets share: their colours and the small pieces they are made of.
import { circle, fitList, frame, icon, level, mapClamp, modify, padding, paint, rect, scene, sceneSize, stack, text, value, when } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'
import { rows } from './capabilities.ts'

export type Item = Readonly<Record<string, WidgetRef>>
type Words = string | WidgetRef

export const palette = {
  good: { light: '#1f9d55', dark: '#4cd97b' }, warn: { light: '#b86e00', dark: '#f5b83d' }, bad: { light: '#d1372c', dark: '#ff6b5e' },
  idle: { light: '#a3a4a8', dark: '#6a6b70' }, rail: { light: '#dbdbd8', dark: '#313236' },
}

export const size = (size: number, weight: 'light' | 'regular' | 'medium' = 'regular') => ({ size, weight })
export const is = (field: WidgetRef, equals: string | boolean | number): WidgetPredicate => ({ field, equals })

export const row = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', gap }, ...nodes)
export const apart = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', justify: 'between', gap }, ...nodes)
export const line = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', justify: 'start', gap, fill: true }, ...nodes)
export const lines = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'vertical', align: 'start', gap }, ...nodes)
export const column = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap, fill: true }, ...nodes)
export const wide = (node: WidgetNode) => modify(node, frame({ width: 'fill' }))
/** A column of a table, its text against the right edge. */
export const cell = (width: number, ...nodes: WidgetNode[]) => modify(stack({ axis: 'horizontal', justify: 'end', align: 'center', gap: 4, fill: true }, ...nodes), frame({ width }))

export const name = (words: Words, points = 13) => text(words, 'body', { ...size(points, 'medium'), lines: 1 })
export const quiet = (words: Words, points = 12, ink: 'secondary' | 'tertiary' = 'secondary') => level(text(words, 'body', { size: points, lines: 1 }), ink)
export const heading = (glyph: Parameters<typeof icon>[0], title: string, ...end: WidgetNode[]) =>
  apart(8, row(6, level(icon(glyph, undefined, 16), 'secondary'), level(name(title), 'secondary')), ...end)

const states = [['running', 'good', 'Running'], ['unhealthy', 'bad', 'Unhealthy'], ['partial', 'warn', 'Partly running'], ['stopped', 'idle', 'Stopped']] as const
export const dot = (state: WidgetRef, across = 8): WidgetNode[] => states.map(([of, ink, words]) =>
  when(modify(scene([across, across], [circle([across / 2, across / 2], across / 2, ink)], { equivalent: words }), frame({ width: across, height: across })), is(state, of)))

export const bar = (share: WidgetRef, width: number | 'fill' = 'fill', most: WidgetRef | number = 100) => modify(scene('fill', [
  rect(0, 0, sceneSize.width, 4, 'rail', 2), rect(0, 0, mapClamp(share, 0, most, 0, sceneSize.width), 4, 'accent', 2),
], { equivalent: share, fallback: 'No reading' }), frame({ width, height: 4 }))

/** The green mark of a waiting update, with its number or version. */
export const update = (words: WidgetNode) => row(3, paint(icon('arrow_circle_up', 'Update available', 14), 'good'), words)
/** How long ago Arcane last looked for updates. */
export const checked = (at: WidgetRef) => when(row(3, quiet('Checked', 11, 'tertiary'), value(at, { format: 'duration', direction: 'since', style: 'largest', level: 'tertiary', typography: size(11) }), quiet('ago', 11, 'tertiary')), { field: at, present: true })

type Picked = { picked: WidgetRef; missing: WidgetRef }
/** What a widget says only when it shows several servers, and only when it shows one. */
export const several = ({ picked }: Picked): WidgetPredicate => ({ field: picked, above: 1 })
export const single = ({ picked }: Picked): WidgetPredicate => ({ field: picked, above: 1, not: true })
export const away = ({ missing }: Picked): WidgetPredicate => ({ field: missing, above: 0 })
/** The server a row of several comes from. */
export const server = (item: Item, points = 11) => quiet(item['entry.name']!, points, 'tertiary')
/** How many of several servers don't answer, whose containers are missing from the widget. */
export const missing = (from: Picked) => when(row(3, value(from.missing, { paint: 'warn', typography: size(12, 'medium') }), paint(text('offline', 'body', { ...size(12, 'medium'), lines: 1 }), 'warn')), away(from))

/** A list that slowly scrolls by itself when it is longer than its tile. */
export const scrolling = (source: WidgetRef, options: { row: (item: Item) => WidgetNode; air: number; empty: string; pin?: (item: Item) => WidgetPredicate[] }) => fitList(source, {
  limit: rows, overflow: 'scroll', empty: quiet(options.empty, 13), ...(options.pin ? { pin: options.pin } : {}),
  row: item => modify(options.row(item), padding({ horizontal: 0, vertical: options.air })),
})

/** A widget's sample reports as the servers the Owner picked, the way Haku hands them over. */
export const on = (...servers: [name: string, report: Record<string, unknown> | null][]) => ({ entries: servers.map(([name, report], index) => ({
  ...report, entry: { key: name, name, color: ['amber', 'blue', 'red', 'green'][index % 4]!, index, availability: report ? 'ready' : 'unavailable' },
})) })
