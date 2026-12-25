import { defineCapability } from 'haku-sdk/extension'

const count = { type: 'number' } as const
const reading = { type: 'number', nullable: true } as const
const flag = { type: 'boolean' } as const
const words = (maxLength: number) => ({ type: 'string', maxLength }) as const
const maybe = (maxLength: number) => ({ type: 'string', maxLength, nullable: true }) as const
const object = <P extends Record<string, unknown>>(properties: P) => ({ type: 'object' as const, required: Object.keys(properties), properties })

/** The most rows a widget's list takes. */
export const rows = 32
/** The most servers one widget takes. */
export const servers = 8
/** The most stacks that stay on top of the scrolling list, in a small tile and in a large one. With more, none do. */
export const pinned = { small: 2, large: 3 }

const state = { type: 'string' as const, maxLength: 12, enum: ['running', 'unhealthy', 'partial', 'stopped'] }

/** One host's containers with a newer image, and the action that updates one. */
export const updates = defineCapability({
  name: 'satorusaka.arcane.updates.v2',
  report: object({
    count, checkedAt: maybe(32), names: words(160),
    items: { type: 'array', maxItems: rows, items: object({
      // The container's whole name, which stays the same when an update gives it a new id.
      id: words(255), name: words(64), stack: words(64), from: words(32), to: words(32), major: flag,
      updating: flag, problem: maybe(48),
    }) },
  }),
  actions: { update: { args: object({ container: words(255) }) } },
})

export const container = defineCapability({
  name: 'satorusaka.arcane.container.v1',
  report: object({
    name: words(64), state, stateText: words(16), running: flag, since: words(64),
    cpu: reading, memory: reading, memoryUnit: words(4), memoryShare: reading, update: maybe(32),
  }),
  actions: {},
})

export const stacks = defineCapability({
  name: 'satorusaka.arcane.stacks.v1',
  report: object({
    total: count, trouble: count,
    items: { type: 'array', maxItems: rows, items: object({
      name: words(64), running: count, total: count, state, updates: count,
      // Its place in the list, which several servers share: what needs a look comes first.
      place: count,
    }) },
  }),
  actions: {},
})

export const overview = defineCapability({
  name: 'satorusaka.arcane.overview.v1',
  report: object({
    host: words(64), running: count, stopped: count, unhealthy: count, updates: count,
    // The containers using the most memory, and what the first uses, which every bar is measured against.
    most: count,
    busiest: { type: 'array', maxItems: rows, items: object({ name: words(64), state, cpu: reading, memory: count, memoryUnit: words(4), bytes: count }) },
  }),
  actions: {},
})
