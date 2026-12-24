var __module = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all2) => {
    for (var name in all2)
      __defProp(target, name, { get: all2[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/module.ts
  var module_exports = {};
  __export(module_exports, {
    catalog: () => catalog,
    refresh: () => refresh
  });

  // node_modules/haku-sdk/lib/chunk-M73TU4LD.js
  var sandboxUnavailableModules = [
    "assert",
    "async_hooks",
    "buffer",
    "child_process",
    "cluster",
    "crypto",
    "dgram",
    "diagnostics_channel",
    "dns",
    "domain",
    "events",
    "fs",
    "fs/promises",
    "http",
    "http2",
    "https",
    "inspector",
    "module",
    "net",
    "os",
    "path",
    "perf_hooks",
    "process",
    "querystring",
    "readline",
    "repl",
    "stream",
    "string_decoder",
    "sys",
    "timers",
    "tls",
    "trace_events",
    "tty",
    "url",
    "util",
    "v8",
    "vm",
    "wasi",
    "worker_threads",
    "zlib"
  ];
  var builtins = new RegExp(`^(node:.*|${sandboxUnavailableModules.map((name) => name.replace("/", "\\/")).join("|")})(\\/.*)?$`);
  function defineRuntimeModule(module) {
    return module;
  }

  // node_modules/haku-sdk/lib/extension.js
  function defineCapability(definition) {
    return definition;
  }

  // src/capabilities.ts
  var count = { type: "number" };
  var reading = { type: "number", nullable: true };
  var flag = { type: "boolean" };
  var words = (maxLength) => ({ type: "string", maxLength });
  var maybe = (maxLength) => ({ type: "string", maxLength, nullable: true });
  var object = (properties) => ({ type: "object", required: Object.keys(properties), properties });
  var rows = 32;
  var pinned = { small: 2, large: 3 };
  var state = { type: "string", maxLength: 12, enum: ["running", "unhealthy", "partial", "stopped"] };
  var updates = defineCapability({
    name: "satorusaka.arcane.updates.v1",
    report: object({
      count,
      checkedAt: maybe(32),
      names: words(160),
      items: { type: "array", maxItems: rows, items: object({ name: words(64), stack: words(64), from: words(32), to: words(32), major: flag }) }
    }),
    actions: {}
  });
  var container = defineCapability({
    name: "satorusaka.arcane.container.v1",
    report: object({
      name: words(64),
      state,
      stateText: words(16),
      running: flag,
      since: words(64),
      cpu: reading,
      memory: reading,
      memoryUnit: words(4),
      memoryShare: reading,
      update: maybe(32)
    }),
    actions: {}
  });
  var stacks = defineCapability({
    name: "satorusaka.arcane.stacks.v1",
    report: object({
      total: count,
      trouble: count,
      items: { type: "array", maxItems: rows, items: object({ name: words(64), running: count, total: count, state, updates: count, pinSmall: flag, pinLarge: flag }) }
    }),
    actions: {}
  });
  var overview = defineCapability({
    name: "satorusaka.arcane.overview.v1",
    report: object({
      host: words(64),
      running: count,
      stopped: count,
      unhealthy: count,
      updates: count,
      // The containers using the most memory. Each bar is measured against the first.
      busiest: { type: "array", maxItems: rows, items: object({ name: words(64), state, cpu: reading, memory: count, memoryUnit: words(4), share: count }) }
    }),
    actions: {}
  });

  // src/module.ts
  var pageSize = 100;
  var freshMs = 1e4;
  var hostCapabilities = [updates.name, stacks.name, overview.name];
  var listed = /* @__PURE__ */ new Map();
  var hostsListed = "";
  var read;
  var server = (ctx) => ctx.settings.address.includes("://") ? ctx.settings.address : `http://${ctx.settings.address}`;
  var send = (ctx, path) => ctx.fetch(new URL(`/api${path}`, server(ctx)), { headers: { "X-API-Key": ctx.secret("apiKey") } });
  async function ask(ctx, path) {
    const response = await send(ctx, path);
    if (response.status === 401) throw ctx.keyRejected("Arcane doesn\u2019t know this key.");
    if (response.status === 403) {
      const permission = /permission denied: ([\w:.-]+)/.exec(await response.text())?.[1];
      throw ctx.keyRejected(permission ? `Turn on ${permission} for this key.` : "This key may not read containers.");
    }
    const location = response.headers.location;
    if (response.status >= 300 && response.status < 400 && location) {
      throw new Error(`This address forwards to another. Use ${new URL(location, server(ctx)).origin} instead.`);
    }
    const answer = response.ok ? await response.json().catch(() => void 0) : void 0;
    if (answer && "data" in answer) return answer;
    if (response.ok || response.status === 404) throw new Error("There\u2019s no Arcane at this address.");
    throw new Error(`Arcane answered ${response.status}.`);
  }
  async function all(ctx, path) {
    const found = [];
    while (true) {
      const { data, pagination } = await ask(ctx, `${path}${path.includes("?") ? "&" : "?"}limit=${pageSize}&start=${found.length}`);
      found.push(...data ?? []);
      if (!data?.length || !pagination?.hasNextPage) return found;
    }
  }
  async function readHosts(ctx) {
    const probe = await send(ctx, "/agents?limit=1");
    if (probe.status === 404 && (await send(ctx, "/environments?limit=1")).status !== 404) throw new Error("Haku needs Arcane 3 or later.");
    const hosts = await all(ctx, "/agents");
    if (!hosts.length) throw ctx.keyRejected("Turn on environments:list for this key.");
    return hosts.filter(({ enabled }) => enabled);
  }
  function shortName({ names, labels }) {
    const [stack, service] = [labels?.["com.docker.compose.project"], labels?.["com.docker.compose.service"]];
    const name = names[0]?.replace(/^\//, "") || "Container";
    return stack && service && name === `${stack}-${service}-1` ? stack === service ? service : `${stack}-${service}` : name;
  }
  var nameOf = ({ names }) => names[0]?.replace(/^\//, "") ?? "";
  async function readHost(ctx, host) {
    const base = `/agents/${encodeURIComponent(host.id)}`;
    const [containers, stacks2] = await Promise.all([
      // Arcane adds CPU and memory only to a list sorted by them.
      all(ctx, `${base}/containers?sort=memoryUsage&order=desc`),
      all(ctx, `${base}/projects`)
    ]);
    const named = containers.filter(nameOf);
    return { containers: named, stacks: stacks2, names: new Map(named.map((container2) => [container2, shortName(container2).slice(0, 64)])) };
  }
  async function current(ctx) {
    if (read && ctx.now() - read.at < freshMs) return read;
    return read = { at: ctx.now(), hosts: await readHosts(ctx), data: /* @__PURE__ */ new Map() };
  }
  function dataOf(ctx, from, host) {
    const known = from.data.get(host.id);
    if (known) return known;
    const reading2 = readHost(ctx, host);
    from.data.set(host.id, reading2);
    reading2.catch(() => {
      if (read === from) read = void 0;
    });
    return reading2;
  }
  var idsOf = (hosts) => hosts.map(({ id }) => id).join(" ");
  var signature = (host, { containers }) => JSON.stringify([host.name, ...containers.map(nameOf).sort()]);
  function stateOf({ state: state2, status }) {
    const since = (/^(Up .+?)(?: \(.*\))?$/.exec(status)?.[1] ?? /^Exited \(\d+\) (.+)$/.exec(status)?.[1] ?? "").slice(0, 64);
    if (state2 === "running") {
      const [word, text] = status.includes("(unhealthy)") ? ["unhealthy", "Unhealthy"] : ["running", status.includes("(healthy)") ? "Healthy" : status.includes("(health: starting)") ? "Starting" : "Running"];
      return { state: word, stateText: text, running: true, since };
    }
    if (state2 === "restarting") return { state: "unhealthy", stateText: "Restarting", running: false, since: "" };
    return { state: "stopped", stateText: state2 === "paused" ? "Paused" : state2 === "created" ? "Not started" : "Stopped", running: false, since: state2 === "paused" ? "" : since };
  }
  var size = (bytes) => {
    const mb = bytes / 1048576;
    return mb >= 1e3 ? [Math.round(mb / 1024 * 10) / 10, "GB"] : [Math.round(mb), "MB"];
  };
  var version = (text) => text.trim().slice(0, 32);
  var waiting = ({ updateInfo }) => Boolean(updateInfo?.hasUpdate && !updateInfo.blocked);
  function isMajor(from, to) {
    const [old, next] = [from, to].map((text) => /^v?(\d+)(?=\.|-|$)/.exec(text)?.[1]);
    return old !== void 0 && next !== void 0 && Number(next) > Number(old);
  }
  var newVersion = ({ updateInfo }) => {
    const [from, to] = [version(updateInfo?.currentVersion ?? ""), version(updateInfo?.latestVersion ?? "")];
    return to && to !== from ? to : null;
  };
  function updatesReport({ containers, names }) {
    const found = containers.filter(waiting).map((container2) => {
      const from = version(container2.updateInfo.currentVersion);
      const to = newVersion(container2);
      return { name: names.get(container2), stack: (container2.labels?.["com.docker.compose.project"] ?? "").slice(0, 64), from: to ? from : "", to: to ?? "New image", major: Boolean(to && isMajor(from, to)) };
    }).sort((a, b) => a.name.localeCompare(b.name));
    const checks = containers.map(({ updateInfo }) => Date.parse(updateInfo?.checkTime ?? "")).filter((at) => at > 0);
    const first = found.slice(0, 2).map(({ name }) => name).join(", ");
    return {
      count: found.length,
      checkedAt: checks.length ? new Date(Math.max(...checks)).toISOString() : null,
      names: found.length > 2 ? `${first} and ${found.length - 2} more` : first,
      items: found.slice(0, rows)
    };
  }
  function containerReport(container2, { names }) {
    const { resourceSample: sample } = container2;
    const state2 = stateOf(container2);
    const [memory, memoryUnit] = sample && state2.running ? size(sample.memoryUsageBytes) : [null, "MB"];
    return {
      name: names.get(container2),
      ...state2,
      cpu: state2.running ? sample?.cpuPercent ?? null : null,
      memory,
      memoryUnit,
      memoryShare: memory !== null && sample.memoryLimitBytes ? Math.min(100, sample.memoryUsageBytes / sample.memoryLimitBytes * 100) : null,
      update: waiting(container2) ? newVersion(container2) ?? "Update" : null
    };
  }
  var place = { unhealthy: 0, partial: 1, stopped: 2, running: 3 };
  function stacksReport({ stacks: stacks2, containers }) {
    const items = stacks2.map((stack) => {
      const own = containers.filter(({ labels }) => labels?.["com.docker.compose.project"] === stack.name);
      const state2 = own.some((container2) => stateOf(container2).state === "unhealthy") ? "unhealthy" : !stack.runningCount ? "stopped" : stack.runningCount < stack.serviceCount ? "partial" : "running";
      return { name: stack.name.slice(0, 64), running: stack.runningCount, total: stack.serviceCount, state: state2, updates: own.filter(waiting).length };
    }).sort((a, b) => place[a.state] - place[b.state] || a.name.localeCompare(b.name));
    const trouble = items.filter(({ state: state2 }) => state2 !== "running").length;
    return {
      total: items.length,
      trouble,
      items: items.slice(0, rows).map((item) => ({ ...item, pinSmall: item.state !== "running" && trouble <= pinned.small, pinLarge: item.state !== "running" && trouble <= pinned.large }))
    };
  }
  function overviewReport(host, data) {
    const states = data.containers.map(stateOf);
    const running = data.containers.filter((container2) => container2.resourceSample && stateOf(container2).running).sort((a, b) => b.resourceSample.memoryUsageBytes - a.resourceSample.memoryUsageBytes).slice(0, rows);
    const most = running[0]?.resourceSample.memoryUsageBytes || 1;
    return {
      host: host.name.slice(0, 64),
      running: states.filter(({ running: running2 }) => running2).length,
      stopped: states.filter(({ state: state2 }) => state2 === "stopped").length,
      unhealthy: states.filter(({ state: state2 }) => state2 === "unhealthy").length,
      updates: data.containers.filter(waiting).length,
      busiest: running.map((container2) => {
        const sample = container2.resourceSample;
        const [memory, memoryUnit] = size(sample.memoryUsageBytes);
        return { name: data.names.get(container2), state: stateOf(container2).state, cpu: sample.cpuPercent ?? null, memory, memoryUnit, share: sample.memoryUsageBytes / most * 100 };
      })
    };
  }
  var keyOf = (host, container2) => `${host.id}/${nameOf(container2)}`;
  var { catalog, refresh } = defineRuntimeModule({
    async catalog(ctx) {
      read = void 0;
      listed.clear();
      const from = await current(ctx);
      hostsListed = idsOf(from.hosts);
      const found = await Promise.allSettled(from.hosts.map((host) => dataOf(ctx, from, host)));
      const failed = found.find((result) => result.status === "rejected");
      if (failed && !found.some(({ status }) => status === "fulfilled")) throw failed.reason;
      return from.hosts.flatMap((host, index) => {
        const result = found[index];
        const whole = { key: host.id, label: host.name.slice(0, 120) || "Docker", icon: "deployed_code", order: index, capabilities: hostCapabilities };
        if (result.status === "rejected") return [whole];
        listed.set(host.id, signature(host, result.value));
        return [whole, ...result.value.containers.map((container2) => ({
          key: keyOf(host, container2),
          label: result.value.names.get(container2),
          icon: "deployed_code",
          order: index,
          capabilities: [container.name],
          partOf: host.id
        }))];
      });
    },
    async refresh(ctx, keys) {
      const from = await current(ctx);
      const wanted = from.hosts.filter(({ id }) => keys.some((key) => key === id || key.startsWith(`${id}/`)));
      const found = /* @__PURE__ */ new Map();
      const results = await Promise.allSettled(wanted.map((host) => dataOf(ctx, from, host)));
      results.forEach((result, index) => {
        if (result.status === "fulfilled") found.set(wanted[index].id, result.value);
      });
      const failed = results.find((result) => result.status === "rejected");
      if (failed && !found.size) throw failed.reason;
      const changed = wanted.some((host) => found.has(host.id) && listed.get(host.id) !== signature(host, found.get(host.id)));
      if (changed || hostsListed !== idsOf(from.hosts)) await ctx.resources.reload();
      return keys.flatMap((key) => {
        const host = from.hosts.find(({ id }) => key === id || key.startsWith(`${id}/`));
        const data = host && found.get(host.id);
        if (key.includes("/")) {
          const container2 = data?.containers.find((container3) => keyOf(host, container3) === key);
          return [{ key, capability: container.name, value: container2 ? containerReport(container2, data) : null }];
        }
        return [
          { key, capability: updates.name, value: data ? updatesReport(data) : null },
          { key, capability: stacks.name, value: data ? stacksReport(data) : null },
          { key, capability: overview.name, value: data ? overviewReport(host, data) : null }
        ];
      });
    }
  });
  return __toCommonJS(module_exports);
})();
