# Haku · Arcane

A Haku extension that shows your Docker containers, stacks and available updates from your own [Arcane](https://getarcane.app).

![The widgets](docs/widgets-dark.png)

- **Available updates** (2×1, 2×2, 4×2 to 4×8): how many containers have an update, and which. A new major version is amber. "New image" means the same tag has a newer image, without a version Arcane could name. Turn on **Allow updates** in the widget's settings for an Update button on each row (4×2 and up). It acts on a second tap, and the list then turns pages instead of scrolling.
- **Container** (2×1, 2×2, 4×2): one container's status, CPU and memory, and its update if there is one.
- **Stacks** (2×2 to 2×8, 4×2 to 4×8): every stack with how many of its services run. Stacks that aren't fully running, or have an unhealthy container, come first. Up to two of them (three in the larger sizes) stay on top while the rest scrolls.
- **Docker overview** (4×2, and 4×3 to 6×8): containers running, stopped and unhealthy, and updates. The taller sizes add the containers using the most memory.

Available updates, Stacks and Docker overview can each show up to eight servers as one: totals for all of them, and one list with the server's name on each row. A server that doesn't answer counts as offline.

![Available updates with its buttons](docs/updates-dark.png)

Other long lists scroll by themselves. The widgets can't start or stop anything yet.

Full pages can show a server's available updates, and how many containers run or are unhealthy.

## Set it up

Needs Arcane 3 or later.

1. In Arcane, open **API keys** (`/system/api-keys`) and add a key with only these permissions: `environments:list`, `containers:list`, `containers:read`, `projects:list` and `image-updates:list`. To update containers from Haku, add `image-updates:apply`.
2. In Studio, install the extension from `satorusaka/haku-arcane`, add the integration, and enter Arcane's address and the key.

The extension connects only to that address, which is also the only place the key goes. It only reads, and updates a container when someone taps Update. Never commit a key to this repository.

Each Arcane environment is a device in Haku, with its containers as parts. A new or removed container shows up by itself. Haku reads Arcane every 30 seconds; how often Arcane looks for updates is set in Arcane.

An update runs in Arcane, the same as its own Update button. The row shows it working until the new container runs, and "Update failed" for ten minutes if it doesn't; Arcane's activity says why.

Containers hidden in Arcane are left out. A container pinned to an exact version may show no update, because Arcane doesn't look for one by default.

## Develop

Needs Node 24. `npm install` brings [haku-sdk](https://github.com/satorusaka/Haku/blob/main/docs/sdk/getting-started.md), which has everything else.

| Command | What |
| --- | --- |
| `npm run preview` | The widgets with made-up data, at http://127.0.0.1:5181, following your edits |
| `npm run dev -- --settings settings.json` | The module in Haku's sandbox against your own Arcane. Git ignores `settings.json`: `{ "address": "192.168.1.20:3552", "apiKey": "…" }` |
| `npm run build` | Rebuilds `release/` and `haku-extension.json` |
| `npm test` | The module in Haku's sandbox against a made-up Arcane |
| `npm run verify` | Checks the release matches the source, Haku accepts it and every widget fits. Needs Chrome or Chromium |

| Path | What |
| --- | --- |
| `haku.config.ts` | The extension: its version, widgets, settings and what the module may reach |
| `src/module.ts` | The module Haku runs in its sandbox: Arcane's API to reports |
| `src/capabilities.ts` | What the module reports to the four widgets |
| `src/updates.ts`, `src/container.ts`, `src/stacks.ts`, `src/overview.ts` | The widgets; `src/parts.ts` holds what they share |
| `src/complications.ts` | The small readings for full pages |
| `release/`, `haku-extension.json` | What Haku installs. Generated: run `npm run build` |

Tested with Arcane 3.4.2.

## Release

Bump `version` in `haku.config.ts` (and a widget's own version if it changed), run `npm run build`, `npm test` and `npm run verify`, commit, then publish a GitHub Release whose tag is `v<version>`.

The icon is Arcane’s logo from [Dashboard Icons](https://github.com/homarr-labs/dashboard-icons) (Apache License 2.0), resized. It belongs to its owner, who has no part in this extension.
