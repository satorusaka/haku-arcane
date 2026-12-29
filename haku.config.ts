import { defineExtension } from 'haku-sdk/extension'
import { container, overview, stacks, updates } from './src/capabilities.ts'
import { complications } from './src/complications.ts'
import containerWidget from './src/container.ts'
import overviewWidget from './src/overview.ts'
import stacksWidget from './src/stacks.ts'
import updatesWidget from './src/updates.ts'

export default defineExtension({
  id: 'satorusaka.arcane',
  title: 'Arcane',
  description: 'Your Docker containers, stacks and available updates, from your own Arcane.',
  icon: 'deployed_code',
  iconFile: 'icon.png',
  repository: 'satorusaka/haku-arcane',
  version: '1.5.0',
  haku: '0.3.0',
  widgets: [updatesWidget, containerWidget, stacksWidget, overviewWidget],
  complications,
  capabilities: [updates, container, stacks, overview],
  settings: [
    { key: 'address', label: 'Arcane address', type: 'address' },
    { key: 'apiKey', label: 'API key', secret: true },
  ],
  apiKey: { setting: 'apiKey', create: { setting: 'address', path: '/system/api-keys' } },
  runtime: {
    module: 'src/module.ts',
    refreshSeconds: 30,
    actions: true,
    local: [{ setting: 'address', protocols: ['http', 'https'], purpose: 'Reads your containers from Arcane, and updates one when you tap Update' }],
    sendTo: { apiKey: ['local:address'] },
  },
})
