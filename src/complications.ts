import { concat, defineComplication, fmt, iconWhen, input, setting, textSetting } from 'haku-sdk/widgets'
import { overview, updates as updatesCapability } from './capabilities.ts'
import { second as calm } from './overview.ts'
import { sample } from './updates.ts'

const settings = { label: textSetting('Name', 'Docker') }
const host = setting(settings, 'label')

const waiting = input('updates', updatesCapability.name)
const count = waiting.field('count')
const some = [{ field: count, above: 0 }]
const updatesText = fmt.when(some, concat(fmt.number(count), fmt.when([{ field: count, equals: 1 }], ' update', ' updates')), 'Up to date')

const updates = defineComplication({
  key: 'satorusaka.arcane.updates-reading', release: '1.0.0', title: 'Available updates', shape: 'inline', inputs: [waiting], settings,
  content: { icon: iconWhen(some, 'update', 'check_circle'), text: updatesText, label: host, spoken: concat('Containers on ', host, ': ', updatesText), short: host },
  preview: { settings: { label: 'homelab' }, reports: { updates: sample } },
})

const docker = input('docker', overview.name)
const unhealthy = [{ field: docker.field('unhealthy'), above: 0 }]
const containersText = fmt.when(unhealthy, concat(fmt.number(docker.field('unhealthy')), ' unhealthy'), concat(fmt.number(docker.field('running')), ' running'))

const containers = defineComplication({
  key: 'satorusaka.arcane.containers-reading', release: '1.0.0', title: 'Containers', shape: 'inline', inputs: [docker], settings,
  content: { icon: iconWhen(unhealthy, 'error', 'deployed_code'), text: containersText, label: host, spoken: concat('Containers on ', host, ': ', containersText), short: host },
  preview: { settings: { label: 'nas' }, reports: { docker: calm } },
})

export const complications = [updates, containers]
