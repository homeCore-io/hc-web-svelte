<!--
	One plugin (A4), in the frame every plugin shares (design 16): its name
	and state, then Overview (what it says is wrong, a newer version, its own
	screen or its figures and actions), Devices, Settings, Log, and About
	(version, where it runs, its connection, and the rare things: turning it
	off, removing its devices, uninstalling it).
-->
<script lang="ts">
	import CircleArrowUp from '@lucide/svelte/icons/circle-arrow-up';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import FolderLock from '@lucide/svelte/icons/folder-lock';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import FolderOpen from '@lucide/svelte/icons/folder-open';
	import Globe from '@lucide/svelte/icons/globe';
	import Library from '@lucide/svelte/icons/library';
	import Usb from '@lucide/svelte/icons/usb';
	import { whileShown } from '#lib/refresh.js';
	import { timeOf } from '#lib/when.js';
	import { fieldsOf, tidyLog } from '#lib/system.js';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { core } from '#lib/core.svelte.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { live } from '#lib/live.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import {
		asksMore,
		containmentOf,
		installedFrom,
		originLine,
		ended,
		repoLink,
		reviewLine,
		licenseLine,
		setContained,
		updateFrom,
		type CatalogSource,
		type Hidden
	} from '#lib/sources.js';
	import PluginIcon from '#lib/components/plugins/PluginIcon.svelte';
	import { pluginIconUrls } from '#lib/pluginIcon.js';
	import { devices } from '#lib/devices.svelte.js';
	import { alerts } from '#lib/alerts.svelte.js';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import type { PageTab, StateKind } from '#lib/components/PageHead.svelte';
	import { displayName } from '#lib/devices.js';
	import { ago, cap, kindOf } from '#lib/card.js';
	import {
		kindLabel,
		knownPluginName,
		placeOf,
		pluginLabel,
		rowOf,
		type Row
	} from '#lib/inventory.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import {
		LEVELS,
		buttonOf,
		dangerous,
		latestOf,
		sizeOf,
		type Platform,
		startedAgain,
		stateOf,
		incomingVersion,
		updateOf,
		nameOf,
		packageOf,
		firstSentence,
		registryOf,
		versionOf,
		noticesOf,
		type LogLine,
		type PluginRecord,
		type RegistryPlugin
	} from '#lib/plugins.js';
	import { installsAtOnce, kindName } from '#lib/runtimes.js';
	import {
		install,
		lifecycle,
		loadLogs,
		loadPlacements,
		loadPlugin,
		loadRuntimes,
		loadRegistry,
		removeDevices,
		previewRemoval,
		removalLists,
		publisherConflict,
		publisherOf,
		loadPublishers,
		type PublisherConflict as Conflict,
		setEnabled,
		setLogLevel,
		setName,
		runtimeName,
		uninstall,
		wasPlaced,
		type Placement
	} from '#lib/pluginAdmin.js';
	import ActionRun from '#lib/components/plugins/ActionRun.svelte';
	import PluginSettings from '#lib/components/plugins/PluginSettings.svelte';
	import PublisherRefused from '#lib/components/plugins/PublisherRefused.svelte';
	import PluginSlot from '#lib/pluginUi/PluginSlot.svelte';
	import { defineListTools, type ListToolsEl } from '#lib/pluginUi/listTools.svelte.js';
	import type { ListSpec } from '#lib/pluginUi/listView.js';
	import { pluginUis } from '#lib/pluginUi/uis.svelte.js';
	import { loadBrokerConnections } from '#lib/systemAdmin.js';
	import {
		connectionText,
		connectionsFor,
		diagnosticGroups,
		extraCopies,
		instanceFacts,
		remediationText,
		type BrokerConnections
	} from '#lib/diagnostics.js';

	const id = $derived(page.params.id ?? '');
	const tab = $derived(page.url.searchParams.get('tab') ?? 'overview');
	const setTab = (t: string) => {
		const u = new URL(page.url.href);
		u.searchParams.delete('s');
		// A list's search and chips are its own tab's.
		for (const k of ['q', 'show', 'sort']) u.searchParams.delete(k);
		if (t === 'overview') u.searchParams.delete('tab');
		else u.searchParams.set('tab', t);
		void goto(`${u.pathname}${u.search}`, { replace: true, reset: false });
	};

	let plugin = $state<PluginRecord | null>(null);
	let failed = $state<string | null>(null);
	// The registry's plugins; this one's entry is its package's.
	let registry = $state<RegistryPlugin[]>([]);
	/** What homeCore runs on (core 0.3.26): which package's size to show. */
	let platform = $state<Platform | null>(null);
	// The sources the Catalog reads (core 0.3.26), to say where this one came from.
	let sources = $state<CatalogSource[]>([]);
	/** Whether they have been read: until then the plugin is not said to have lost its source. */
	let sourcesRead = $state(false);
	const reg = $derived(plugin ? registryOf(plugin, registry) : registry.find((p) => p.id === id));
	/** What its source lists and the Catalog does not show: a plugin with no version left to install. */
	let notShown = $state<Hidden[]>([]);
	/** What it is: from the Catalog, or from its source's list when the Catalog no longer shows it. */
	const about = $derived(
		reg?.description ||
			(plugin?.source
				? notShown.find((h) => h.id === packageOf(plugin!) && h.source.id === plugin!.source)
						?.description
				: undefined)
	);
	let note = $state<string | null>(null);
	// A note about a change on its way ("…is restarting") goes once it has
	// happened, instead of staying up while the status underneath moves on.
	// "Running" here means running again: a new start, or the new version —
	// the old process can still read as active for a moment.
	let until = $state<{ want: 'running' | 'stopped'; since?: string; version?: string } | null>(
		null
	);
	$effect(() => {
		if (!until || !plugin) return;
		const running = plugin.enabled && plugin.status === 'active';
		const again =
			running &&
			(until.version
				? versionOf(plugin) === until.version
				: startedAgain(until.since, plugin.uptime_started));
		if (until.want === 'running' ? again : !running) {
			note = null;
			until = null;
		}
	});
	const expect = (want: 'running' | 'stopped', version?: string) => {
		until = { want, since: plugin?.uptime_started, version };
		// While it changes, look again often — events can be missed on a reconnect.
		for (const ms of [1500, 4000, 8000, 15000]) setTimeout(load, ms);
	};
	let busy = $state(false);
	// When it last started, moved only by a real restart: the settings form is
	// made again then (a new version can bring a new form), and not otherwise,
	// or it would drop what's being typed.
	let started = $state<string | undefined>(undefined);
	$effect(() => {
		const now = plugin?.uptime_started;
		const before = untrack(() => started);
		if (startedAgain(before, now)) started = now;
	});

	async function load() {
		const res = await loadPlugin(id);
		if (!res.ok)
			return void (failed = res.status === 404 ? `There is no plugin called “${id}”.` : res.error);
		failed = null;
		plugin = res.data;
		void loadBroker();
	}

	// The name it's shown by (core 0.3.2): what tells two copies of a plugin
	// apart ("Z-Wave upstairs", "Z-Wave garage").
	let naming = $state<string | null>(null);
	let nameNote = $state<string | null>(null);
	async function saveName() {
		if (naming === null) return;
		const r = await setName(id, naming);
		if (!r.ok) return void (nameNote = r.error);
		naming = null;
		nameNote = null;
		await load();
	}

	// Its connections to the broker (core 0.1.133, admins only): nothing is
	// shown when they can't be read — an older homeCore, an external broker.
	let broker = $state<BrokerConnections | null>(null);
	async function loadBroker() {
		if (!session.isAdmin) return;
		const r = await loadBrokerConnections();
		broker = r.ok ? r.data : null;
	}
	// Once who's signed in is known (the first load may come before it), and
	// for each plugin shown: not 15 s later with the next refresh.
	$effect(() => {
		if (session.isAdmin && id) untrack(() => void loadBroker());
	});
	const conns = $derived(connectionsFor(broker, id));
	const facts = $derived(instanceFacts(plugin?.instance, clock.now));
	const copies = $derived(extraCopies(plugin?.instance));
	const diag = $derived(diagnosticGroups(plugin?.instance?.diagnostics, clock.now));
	const remedied = $derived(plugin?.health?.remediation);
	const showConnection = $derived(
		facts.length > 0 ||
			diag.length > 0 ||
			!!remedied ||
			conns.live.length > 0 ||
			conns.recent.length > 0
	);
	onMount(() => {
		void load();
		void loadRegistry().then((r) => {
			if (!r.ok) return;
			registry = r.data.plugins;
			notShown = r.data.hidden ?? [];
			sources = r.data.sources ?? [];
			sourcesRead = true;
			platform = r.data.platform ?? null;
		});
		void findRuntime();
		void findPublisher();
		const stop = live.listen((f) => {
			const e = f as { type: string; plugin_id?: string };
			if (
				(e.type === 'plugin_status_changed' || e.type === 'plugin_capabilities') &&
				e.plugin_id === id
			)
				void load();
		});
		const every = whileShown(load, 15_000);
		return () => {
			stop();
			every();
		};
	});

	// Who published it (core 0.2.2): only the full list says, so it's read from
	// there. Nothing is shown on a homeCore that doesn't keep publishers.
	let publisher = $state<{ publisher?: string; publisher_label?: string } | null>(null);
	async function findPublisher() {
		publisher = (await loadPublishers())[id] ?? null;
	}

	// Where it runs: homeCore itself, or a plugin runtime it was placed on.
	let runsOn = $state<{ id: string; name: string; now: boolean } | null>(null);
	let placed = $state<Placement[]>([]);
	async function findRuntime() {
		const [p, r] = await Promise.all([loadPlacements(), loadRuntimes()]);
		if (p.ok) placed = p.data;
		const here = p.ok ? p.data.find((x) => x.plugin_id === id) : undefined;
		const rt =
			here && r.ok ? r.data.runtimes.find((x) => x.runtime_id === here.runtime_id) : undefined;
		runsOn = here
			? {
					id: here.runtime_id,
					name: runtimeName(rt, here.runtime_id),
					now: installsAtOnce(rt, core.since('0.1.114'))
				}
			: null;
	}

	// A version its runtime is still installing: it picks it up the next time
	// it checks in. Look often until the plugin reports it, then say so.
	const incoming = $derived(plugin ? incomingVersion(placed, plugin) : undefined);
	let watching: ReturnType<typeof setInterval> | undefined;
	$effect(() => {
		if (!incoming || watching) return;
		const want = incoming;
		const until = Date.now() + 5 * 60_000;
		watching = setInterval(async () => {
			await load();
			if (plugin && versionOf(plugin) === want) {
				note = `${name} is now ${want}.`;
			} else if (Date.now() < until) return;
			clearInterval(watching);
			watching = undefined;
		}, 3000);
	});
	onDestroy(() => clearInterval(watching));

	const name = $derived(
		plugin ? nameOf(plugin, reg) : (knownPluginName(id) ?? reg?.name ?? pluginLabel(id))
	);
	$effect(() => heading.show(null, { href: '/settings/plugins', label: 'Plugins' }));
	const health = $derived(plugin ? stateOf(plugin, clock.now) : null);
	const update = $derived(plugin ? updateOf(plugin, reg, core.version) : undefined);
	const size = $derived(
		plugin && reg && versionOf(plugin) ? sizeOf(reg, versionOf(plugin)!, platform) : undefined
	);
	const actions = $derived(
		plugin?.capabilities?.actions?.filter(
			(a) =>
				// Open to anyone signed in: those belong to the plugin's own
				// screens (the Assistant's chat), not this admin list.
				a.requires_role !== 'signed_in' &&
				(a.requires_role !== 'admin' ||
					(session.me?.role === 'admin' && session.can('plugins:write')))
		) ?? []
	);
	// One count everywhere on the page — the one its Devices tab shows.
	const its = (n: number, one: string, many: string) =>
		n === 1 ? `its device ${one}` : `its ${n} devices ${many}`;
	const mine = $derived(
		Object.values(devices.byId)
			.filter((d) => d.plugin_id === id)
			.sort((a, b) => displayName(a).localeCompare(displayName(b)))
	);
	/** "Light" → "Lights", "Switch" → "Switches", "Battery" → "Batteries". */
	const manyOf = (w: string) =>
		/(s|x|ch|sh)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`;
	// ---- its devices, as a table, for a plugin without a device screen of its
	// own: scenes apart, since a bridge can bring dozens ----
	defineListTools();
	interface DevRow extends Row {
		battery?: number;
		signal?: string;
		rssi?: number;
		model?: string;
		seenAt: number;
	}
	const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
	const devRows = $derived(
		mine.map((d): DevRow => {
			const a = d.attributes ?? {};
			const signal = typeof a.signal === 'string' && a.signal !== 'unknown' ? a.signal : undefined;
			return {
				...rowOf(d, rooms.list, clock.now),
				battery: num(a.battery_pct),
				signal,
				rssi: num(a.rssi),
				model: [d.manufacturer, d.model].filter(Boolean).join(' ') || undefined,
				seenAt: d.last_seen ? Date.parse(d.last_seen) || 0 : 0
			};
		})
	);
	const has = $derived({
		battery: devRows.some((r) => r.battery !== undefined),
		signal: devRows.some((r) => r.signal !== undefined || r.rssi !== undefined),
		model: devRows.some((r) => r.model)
	});
	const SIGNAL_RANK: Record<string, number> = { good: 0, fair: 1, poor: 2 };
	const devSpec = $derived.by((): ListSpec<DevRow> => {
		const kinds: Record<string, (r: DevRow) => boolean> = {};
		for (const r of devRows) kinds[r.kind] ??= (x) => x.kind === r.kind;
		return {
			text: (r) => [r.name, r.kindLabel, placeOf(r), r.model],
			all: (r) => !r.scene,
			chips: {
				...kinds,
				offline: (r) => r.offline,
				low: (r) => r.batteryLow
			},
			sorts: {
				trouble: (r) => (r.offline ? 0 : r.warn && !r.batteryLow ? 1 : r.batteryLow ? 2 : 3),
				name: (r) => r.name,
				kind: (r) => r.kindLabel,
				room: (r) => r.room?.name,
				battery: (r) => r.battery,
				// Strongest first: the words in their order, else the reading.
				signal: (r) =>
					r.signal ? SIGNAL_RANK[r.signal] : r.rssi !== undefined ? -r.rssi : undefined,
				model: (r) => r.model,
				heard: (r) => (r.seenAt ? -r.seenAt : undefined)
			},
			name: (r) => r.name
		};
	});
	const devChips = $derived.by(() => {
		const by = new Map<string, { label: string; count: number }>();
		for (const r of devRows) {
			const c = by.get(r.kind) ?? { label: manyOf(r.kindLabel), count: 0 };
			c.count++;
			by.set(r.kind, c);
		}
		const kinds = [...by].map(([k, c]) => ({ id: k, ...c }));
		kinds.sort((a, b) => Number(a.id === 'scene') - Number(b.id === 'scene') || b.count - a.count);
		return [
			...kinds.map(({ id, label }) => ({ id, label })),
			{ id: 'offline', label: 'Offline', bad: true },
			{ id: 'low', label: 'Low battery', bad: true }
		];
	});
	const devSorts = $derived([
		{ id: 'trouble', label: 'Trouble first' },
		{ id: 'name', label: 'Name' },
		{ id: 'kind', label: 'Kind' },
		{ id: 'room', label: 'Room' },
		...(has.battery ? [{ id: 'battery', label: 'Battery' }] : []),
		...(has.signal ? [{ id: 'signal', label: 'Signal' }] : []),
		...(has.model ? [{ id: 'model', label: 'Model' }] : []),
		{ id: 'heard', label: 'Last heard' }
	]);
	let tools = $state<ListToolsEl | undefined>(undefined);
	let devChose = $state(0);
	$effect(() => {
		if (!tools) return;
		tools.chips = devChips;
		tools.sorts = devSorts;
		// The list's own sort is known now: draw in it. (Not read here, or this would run again.)
		untrack(() => devChose++);
	});
	const devShown = $derived.by(() => {
		void devChose;
		return tools?.view ? tools.view(devRows, devSpec).rows : devRows.filter((r) => !r.scene);
	});
	const running = $derived(plugin?.status === 'active' || plugin?.status === 'starting');
	let opened = $state<string | null>(null);
	// A plugin with its own page shows that instead of its raw actions; the
	// page comes with the plugin's release.
	pluginUis.ensure();
	const page_ = $derived(pluginUis.find(id, 'plugin.page'));
	let pageFailed = $state(false);
	const ownPanel = $derived(!!page_ && !pageFailed);
	// Its own device screen, in place of the table: the list, and adding,
	// pairing and removing, as only it knows them.
	const devices_ = $derived(pluginUis.find(id, 'plugin.devices'));
	let devicesFailed = $state(false);
	// Tabs of its own (a Zigbee network's map), after Devices.
	const ownTabs = $derived(pluginUis.tabs(id));
	// Its own settings screen, in place of the form made from its settings'
	// description: for a plugin with more to set than a form shows well.
	const settings_ = $derived(pluginUis.find(id, 'plugin.settings'));
	let settingsFailed = $state(false);
	// One with a page of its own and nothing to list (the Assistant) has no Devices tab.
	// As everywhere a count of devices is shown: its scenes are run, not listed.
	// With a device screen of its own, its hub is on Overview and not counted either.
	const listed = $derived(
		mine.filter((d) => kindOf(d) !== 'scene' && !(devices_ && d.device_type === 'gateway')).length
	);
	const noDevices = $derived(mine.length === 0 && !devices_ && !!page_);

	// Just installed (Plugins › Add, `?new`): start where it needs you. One
	// with its own page (a sign-in, say) opens on it; any other on its
	// settings, which most need filled in first. Which it is shows only once
	// it has started and said, so wait for that, a few seconds at most.
	let settled = $state(untrack(() => !page.url.searchParams.has('new')));
	function settle(t: 'overview' | 'settings') {
		settled = true;
		const u = new URL(page.url.href);
		u.searchParams.delete('new');
		if (t === 'settings') u.searchParams.set('tab', t);
		void goto(`${u.pathname}${u.search}`, { replace: true, reset: false });
	}
	$effect(() => {
		if (settled) return;
		if (page_) return settle('overview');
		// Turned off, it won't start: nothing to wait for.
		if (plugin && !plugin.enabled) return settle('settings');
		// Started and its screens listed: a moment more for them to arrive.
		const up = plugin?.status === 'active' && pluginUis.loaded;
		const t = setTimeout(() => settle('settings'), up ? 2000 : 8000);
		return () => clearTimeout(t);
	});

	// ---- running ----
	async function act(what: 'start' | 'stop' | 'restart') {
		busy = true;
		const r = await lifecycle(id, what);
		busy = false;
		note = r.ok
			? what === 'restart'
				? `${name} is restarting.`
				: what === 'stop'
					? `${name} is stopping.`
					: `${name} is starting.`
			: r.error;
		if (r.ok) expect(what === 'stop' ? 'stopped' : 'running');
		else setTimeout(load, 1500);
	}

	async function doUpdate() {
		if (!update) return;
		const yes = await ask({
			icon: pluginIconUrls(plugin, reg),
			title: `Update ${name} to ${update}?`,
			body: foreign
				? `Downloads it from ${reg?.repo ? `github.com/${reg.repo}` : 'where its source says'}, checks it against the list ${reg?.source?.name ?? 'its source'} signed, and restarts ${name}. ${reviewLine(reg!) ?? ''} Its settings stay.`
				: `Downloads it from the registry (${sizeOf(reg!, update, platform) ?? 'signed'}), checks its signature, and restarts ${name}. Its settings stay${mine.length ? `; ${its(mine.length, 'is', 'are')} back within moments` : ''}.`,
			// An update that asks for more says so, and needs this yes.
			lost: asksNow.length ? [`This version asks for more: ${asksNow.join(', ')}.`] : [],
			go: 'Update'
		});
		if (!yes) return;
		await updateTo(update);
	}
	// Refused as from another publisher: said on the page, replaced only on purpose.
	let refused = $state<{ conflict: Conflict; version: string } | null>(null);
	/** The version being installed right now, while the request is out. */
	let updatingTo = $state<string | null>(null);
	async function updateTo(version: string, replacePublisher = false) {
		busy = true;
		updatingTo = version;
		refused = null;
		note = null;
		// On a runtime it stays on that runtime, even where another could run it.
		const r = await install(
			plugin ? packageOf(plugin) : id,
			version,
			runsOn?.id,
			replacePublisher,
			{ instance: id },
			updateFrom(reg)
		);
		busy = false;
		updatingTo = null;
		const conflict = publisherConflict(r, id);
		if (conflict) {
			refused = { conflict, version };
			note = null;
			return;
		}
		if (r.ok && replacePublisher) void findPublisher();
		note = !r.ok
			? r.error
			: wasPlaced(r.data)
				? null
				: `${name} ${r.data.version} is installed${r.data.activated ? ' and starting' : ' (it’s turned off, so it isn’t running)'}.${r.data.warning ? ` ${r.data.warning}` : ''}`;
		// The banner says it's on its way and the page watches for it.
		if (r.ok && wasPlaced(r.data)) await findRuntime();
		if (r.ok && !wasPlaced(r.data) && r.data.activated) expect('running', r.data.version);
		await load();
	}

	// ---- where it came from, and whether it is kept to its own folder ----
	const foreign = $derived(!!reg?.source && reg.source.kind !== 'official');
	const cameFrom = $derived(plugin ? installedFrom(plugin, sourcesRead ? sources : null) : null);
	const asksNow = $derived(
		reg && foreign && update && plugin
			? asksMore(reg, versionOf(plugin) ?? undefined, update, plugin.asks)
			: []
	);
	// Containment is homeCore's own doing, or the doing of the runtime a
	// plugin is on, which tells homeCore what is in force (core 0.3.26 says
	// which runtime; before that a plugin on a runtime shows none). Not on a
	// homeCore that doesn't say (before 0.3.26).
	const contain = $derived(
		plugin &&
			typeof plugin.contained === 'boolean' &&
			((plugin.managed && !runsOn) || !!plugin.runtime)
			? containmentOf(plugin)
			: null
	);
	async function toggleContained() {
		if (!plugin || !contain) return;
		const on = contain.state === 'open';
		if (!on) {
			const yes = await ask({
				title: `Run ${name} without containment?`,
				body: `${name} restarts and is no longer kept to its own folder.`,
				lost: [
					plugin.runtime
						? `It can then read everything ${plugin.runtime.name || 'its runtime'} can, the runtime’s key to homeCore and the other plugins there included.`
						: 'It can then read homeCore’s settings and passwords and every plugin’s files.',
					...(plugin.source ? ['homeCore has not made or reviewed this plugin.'] : [])
				],
				go: 'Run without containment',
				danger: true
			});
			if (!yes) return;
		}
		busy = true;
		const r = await setContained(id, on);
		busy = false;
		if (!r.ok) return void (note = r.error);
		note = on
			? `${name} is kept to its own folder from its next start; it is restarting.`
			: `${name} runs without containment; it is restarting.`;
		await load();
	}

	// ---- turning off, removing ----
	async function turn(on: boolean) {
		if (!on) {
			const yes = await ask({
				title: `Turn ${name} off?`,
				body: `It stops, and stays off when homeCore restarts. Its settings are kept.`,
				lost: mine.length
					? [
							`${cap(its(mine.length, 'stops', 'stop'))} reporting and can’t be controlled until it’s back on.`
						]
					: [],
				go: 'Turn off'
			});
			if (!yes) return;
		}
		busy = true;
		const r = await setEnabled(id, on);
		busy = false;
		if (!r.ok) return void (note = r.error);
		plugin = r.data;
		note = on ? `${name} is on and starting.` : `${name} is off.`;
		if (on) expect('running');
	}

	async function remove() {
		// What goes with it, from homeCore, before anything is asked (core 0.2.2).
		// An older homeCore can't say: then it's said as before, by count.
		busy = true;
		const preview = await previewRemoval(id);
		busy = false;
		const lists = preview ? removalLists(preview) : [];
		const gone = preview ? preview.devices.length : mine.length;
		const yes = await ask({
			title: `Uninstall ${name}?`,
			body: 'It’s stopped and its program deleted. You can add it again from the Catalog.',
			lost: [
				...(preview
					? preview.automations.length
						? [
								'Each automation that uses them is turned off and keeps a placeholder for the device it lost, with an alert, until you choose another device for it or delete it.'
							]
						: []
					: mine.length
						? [
								`${cap(its(mine.length, 'goes', 'go'))}, with names and rooms; automations that use them are turned off.`
							]
						: []),
				'You choose next whether its settings go too.'
			],
			lists,
			go: 'Uninstall',
			danger: true,
			typed: gone > 5 ? name.toLowerCase() : undefined
		});
		if (!yes) return;
		// Closing this keeps them: losing credentials is the step to take on purpose.
		const drop = await ask({
			title: `Delete ${name}’s settings too?`,
			body: 'Kept, they’re there if you add it again, credentials included.',
			go: 'Delete them',
			stay: 'Keep them',
			danger: true
		});
		busy = true;
		const r = await uninstall(id, !drop);
		busy = false;
		if (!r.ok) return void (note = r.error);
		void goto('/settings/plugins');
	}

	async function clearDevices() {
		const yes = await ask({
			title: `Delete ${name}’s ${mine.length === 1 ? 'device' : `${mine.length} devices`}?`,
			body: `${name} keeps running; any it still reports come back as new.`,
			lost: ['Their names and rooms in homeCore.', 'Rules that use them are turned off.'],
			go: 'Delete them',
			danger: true,
			typed: mine.length > 5 ? 'delete' : undefined
		});
		if (!yes) return;
		const r = await removeDevices(id);
		note = r.ok
			? `${r.data.deleted} devices removed${r.data.affected_rules.length ? `; turned off ${r.data.affected_rules.join(', ')}` : ''}.`
			: r.error;
	}

	// ---- how much it logs ----
	let level = $state('');
	$effect(() => {
		if (plugin && level === '') level = plugin.log_level ?? '';
	});
	// From homeCore 0.1.81 a level set here is kept in the plugin's own
	// settings — when it runs beside homeCore, which has its file.
	const levelKept = $derived(core.since('0.1.81') && !runsOn);
	async function setLevel(v: string) {
		level = v;
		const r = await setLogLevel(id, v);
		note = r.ok
			? `${name} now logs ${v} and above${levelKept ? '.' : ', until it restarts.'}`
			: r.error;
	}

	// ---- the log ----
	let logLevel = $state('info');
	let lines = $state<LogLine[] | null>(null);
	let logNote = $state<string | null>(null);
	// Read whole when the tab opens or the level changes, then only the lines
	// newer than the newest shown, kept to the last 300.
	let logRead = 0;
	async function readLog(whole = false) {
		const asked = ++logRead;
		const newest = whole ? undefined : lines?.[0]?.timestamp;
		const r = await loadLogs(id, logLevel, 300, newest);
		// Asked again meanwhile (another level, the next beat): that answer counts.
		if (asked !== logRead) return;
		if (!r.ok) return void (logNote = r.error);
		logNote = null;
		const got = [...r.data.lines].reverse();
		if (newest === undefined) lines = got;
		else if (got.length > 0) lines = [...got, ...(lines ?? [])].slice(0, 300);
	}
	$effect(() => {
		if (tab !== 'logs') return;
		void logLevel;
		lines = null;
		void untrack(() => readLog(true));
		return whileShown(() => readLog(), 5000);
	});
	// Each line said once, without the time and level its row already shows.
	const logShown = $derived(lines ? tidyLog(lines) : null);
	const time = (iso: string) => timeOf(iso, true);
	// Someone who may read plugins but not change them (plugins:read) sees how
	// each is and what it has, and nothing to press; its log is admins' (logs).
	const canWrite = $derived(session.isAdmin || session.can('plugins:write'));
	const mayRead = $derived(session.isAdmin || session.can('plugins:read'));
	const TABS = $derived<PageTab[]>([
		{ id: 'overview', label: 'Overview' },
		...(noDevices ? [] : [{ id: 'devices', label: 'Devices', count: listed }]),
		...ownTabs.map((t) => ({ id: t.id, label: t.label })),
		...(canWrite ? [{ id: 'settings', label: 'Settings' }] : []),
		...(session.isAdmin ? [{ id: 'logs', label: 'Log' }] : []),
		{ id: 'about', label: 'About' }
	]);
	// An address for a tab that isn't there (or isn't theirs) shows Overview.
	const shown = $derived(TABS.some((t) => t.id === tab) ? tab : 'overview');
	const ownTab = $derived(ownTabs.find((t) => t.id === shown));

	// ---- the frame's title line ----
	const tag = $derived.by((): { kind: StateKind; word: string } | undefined => {
		if (!plugin || !health) return undefined;
		if (health.tone === 'bad') return { kind: 'bad', word: health.word };
		if (plugin.enabled && plugin.status === 'starting') return { kind: 'info', word: health.word };
		if (health.tone !== 'good') return { kind: 'off', word: health.word };
		return update && !incoming
			? { kind: 'on', word: 'Update ready' }
			: { kind: 'good', word: health.word };
	});
	const where = $derived(runsOn ? `Runs in ${runsOn.name}` : 'Runs on homeCore');
	const heard = $derived(
		plugin?.last_heartbeat ? `${ago(clock.now - Date.parse(plugin.last_heartbeat))} ago` : undefined
	);
	/** What the plugin is, in its registry line's first sentence, to lead the facts. */
	const what = $derived(firstSentence(about));
	const factsLine = $derived(
		plugin && health
			? [
					what,
					versionOf(plugin) ? `Version ${versionOf(plugin)}` : null,
					`${mine.length} ${mine.length === 1 ? 'device' : 'devices'}`,
					where,
					health.detail ? `${health.word} ${health.detail}` : null,
					heard && !health.detail.startsWith('last heard') ? `Heard ${heard}` : null
				]
					.filter(Boolean)
					.join(' · ')
			: undefined
	);

	// ---- a plugin with no screen of its own: its figures, its devices by kind ----
	const offline = $derived(mine.filter((d) => !d.available).length);
	const raised = $derived(
		alerts.list.filter((a) => a.plugin_id === id || a.device_plugin_id === id).length
	);
	const kinds = $derived.by(() => {
		const by: Record<string, { label: string; n: number; off: number }> = {};
		for (const d of mine) {
			const label = kindLabel(kindOf(d));
			const k = (by[label] ??= { label, n: 0, off: 0 });
			k.n += 1;
			if (!d.available) k.off += 1;
		}
		return Object.values(by).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
	});
	const LEVEL_KIND: Record<string, StateKind> = {
		error: 'bad',
		warn: 'on',
		info: 'info',
		debug: 'off',
		trace: 'off'
	};
	// A button says what it does, without the dots.
	const pressOf = (a: Parameters<typeof buttonOf>[0]) => buttonOf(a).replace('…', '');
</script>

{#snippet pluginMark()}
	<PluginIcon icon={pluginIconUrls(plugin, reg)} size={40} />
{/snippet}

<SettingsPage
	title={name}
	mark={pluginIconUrls(plugin, reg) ? pluginMark : undefined}
	state={tag}
	facts={factsLine}
	actions={plugin && health && mayRead && canWrite ? headActions : undefined}
	tabs={plugin && health && mayRead ? TABS : []}
	tab={shown}
	ontab={setTab}
>
	{#if !mayRead}
		<section class="hc-panel">
			<div class="hc-empty">
				<strong>For the house’s admins</strong>
				Plugins are looked after by the people who run the house.
			</div>
		</section>
	{:else if failed}
		<div class="hc-notice bad" role="alert">
			<span class="hc-notice-text">{failed}</span>
			<a class="hc-btn small" href="/settings/plugins">All plugins</a>
		</div>
	{:else if !plugin || !health}
		<p class="hc-small">Loading…</p>
	{:else}
		{#if refused}
			<PublisherRefused
				conflict={refused.conflict}
				{name}
				{busy}
				onreplace={() => refused && updateTo(refused.version, true)}
				ondismiss={() => (refused = null)}
			/>
		{/if}
		{#if note}
			<div class="hc-notice" role="status"><span class="hc-notice-text">{note}</span></div>
		{/if}
		{#if page_ && pageFailed}
			<!-- Never a silent swap: the general page stands in only when its own didn't load. -->
			<div class="hc-notice bad" role="alert">
				<span class="hc-notice-text"
					>{name}’s own page didn’t load, so this is the general one.</span
				>
				<button type="button" class="hc-btn small" onclick={() => location.reload()}>Reload</button>
			</div>
		{/if}

		{#if shown === 'settings'}
			{#if core.since('0.3.2')}
				<section class="hc-panel">
					<div class="hc-panel-head"><h2 class="hc-eyebrow">Name</h2></div>
					<div class="hc-panel-body stack">
						<label class="hc-field">
							<span class="hc-label">What it’s called in the app</span>
							<span class="name-row">
								<input
									class="hc-input"
									class:bad={!!nameNote}
									maxlength="64"
									value={naming ?? plugin.display_name ?? ''}
									placeholder={name}
									oninput={(e) => (naming = e.currentTarget.value)}
								/>
								<button
									type="button"
									class="hc-btn go"
									disabled={naming === null || naming.trim() === (plugin.display_name ?? '')}
									onclick={saveName}>Save</button
								>
							</span>
						</label>
						<p class="hc-small">
							Useful when you run more than one copy of a plugin: “Z-Wave upstairs”, “Z-Wave
							garage”.
						</p>
						{#if nameNote}<p class="trouble" role="alert">{nameNote}</p>{/if}
					</div>
				</section>
			{/if}
			<!-- Read again when it restarts: a new version can bring a new form. -->
			{#if settings_ && !settingsFailed}
				<!-- Its own settings screen. It comes from the running plugin, so a
				     plugin that is stopped or can't draw it gets the form below. -->
				<PluginSlot
					pluginId={id}
					ui={settings_.ui}
					slot={settings_.slot}
					onfail={() => (settingsFailed = true)}
				/>
			{:else}
				{#key started}
					<PluginSettings pluginId={id} {name} running={plugin.enabled} runtime={runsOn?.name} />
				{/key}
			{/if}
		{:else if shown === 'logs'}
			<div class="hc-toolbar">
				<div class="hc-seg" role="group" aria-label="Show lines at this level and above">
					{#each LEVELS as l (l)}
						<button type="button" aria-pressed={logLevel === l} onclick={() => (logLevel = l)}
							>{cap(l)}</button
						>
					{/each}
				</div>
				<span class="hc-small">{cap(logLevel)} and above, newest first</span>
			</div>
			{#if logNote}
				<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{logNote}</span></div>
			{/if}
			<section class="hc-panel">
				{#if lines === null}
					{#if !logNote}<p class="hc-small pad">Loading…</p>{/if}
				{:else if !logShown || logShown.length === 0}
					<div class="hc-empty">
						<strong>Nothing at this level yet</strong>
						Lines show here as {name} writes them. Try a wider level, such as Debug.
					</div>
				{:else}
					<ol class="hc-list feed">
						{#each logShown as l, i (i)}
							{@const lv = l.level.toLowerCase()}
							<li class={`hc-item row ${lv}`}>
								<span class="at">{time(l.timestamp)}</span>
								<span class={`hc-state lv ${LEVEL_KIND[lv] ?? 'off'}`}>{lv}</span>
								<span class="msg"
									>{l.message}{#each fieldsOf(l) as f (f)}<span class="field">{f}</span
										>{/each}</span
								>
							</li>
						{/each}
					</ol>
				{/if}
			</section>
			<p class="hc-small foot">
				The last 300 lines are held here; older ones are in its log files.
			</p>
		{:else if shown === 'devices'}
			{#if devices_ && !devicesFailed}
				<PluginSlot
					pluginId={id}
					ui={devices_.ui}
					slot={devices_.slot}
					onfail={() => (devicesFailed = true)}
				/>
			{:else if mine.length === 0}
				<section class="hc-panel">
					<div class="hc-empty">
						<strong>No devices</strong>
						{name} reports no devices{plugin.device_count
							? `, though it says it has ${plugin.device_count}`
							: ''}.
					</div>
				</section>
			{:else}
				{#if devicesFailed}
					<div class="hc-notice" role="status">
						<span class="hc-notice-text"
							>{name}’s own device screen didn’t load, so this is the general one.</span
						>
						<button type="button" class="hc-btn small" onclick={() => location.reload()}
							>Reload</button
						>
					</div>
				{/if}
				<hc-list-tools bind:this={tools} placeholder="Find a device" onchange={() => devChose++}
				></hc-list-tools>
				{#if devShown.length}
					<section class="hc-panel">
						<table class="hc-data stacks sorts" aria-label={`${name}’s devices`}>
							<thead>
								<tr>
									<th scope="col" data-sort="name">Name</th>
									<th scope="col" data-sort="kind">Kind</th>
									<th scope="col" data-sort="room">Room</th>
									<th scope="col">Now</th>
									{#if has.battery}<th scope="col" data-sort="battery">Battery</th>{/if}
									{#if has.signal}<th scope="col" data-sort="signal">Signal</th>{/if}
									{#if has.model}<th scope="col" data-sort="model">Model</th>{/if}
									<th scope="col" class="end" data-sort="heard">Last heard</th>
								</tr>
							</thead>
							<tbody>
								{#each devShown as r (r.id)}
									<tr>
										<td
											><a
												class="dev"
												href={`/settings/devices/${encodeURIComponent(r.id)}?from=${encodeURIComponent(`plugin:${id}`)}`}
												>{r.name}</a
											></td
										>
										<td data-label="Kind" class="muted">{r.kindLabel}</td>
										<td data-label="Room" class="muted">{placeOf(r)}</td>
										<td data-label="Now">
											{#if r.offline}
												<span class="hc-state bad">Offline</span>
											{:else if r.warn}
												<span class="hc-state bad">{r.now}</span>
											{:else if r.scene}
												<span class="hc-state good">Ready</span>
											{:else}
												<span class="hc-state good">{r.now || 'Online'}</span>
											{/if}
										</td>
										{#if has.battery}
											<td data-label="Battery" class:low={r.batteryLow}
												>{r.battery === undefined ? '' : `${Math.round(r.battery)}%`}</td
											>
										{/if}
										{#if has.signal}
											<td data-label="Signal" class:low={r.signal === 'poor'}
												>{r.signal
													? cap(r.signal)
													: r.rssi !== undefined
														? `${r.rssi} dBm`
														: ''}</td
											>
										{/if}
										{#if has.model}<td data-label="Model" class="muted">{r.model ?? ''}</td>{/if}
										<td data-label="Last heard" class="muted end">{cap(r.seen)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</section>
				{/if}
			{/if}
		{:else if ownTab}
			{#key ownTab.id}
				<PluginSlot pluginId={id} ui={ownTab.ui} slot={ownTab.slot} />
			{/key}
		{:else if shown === 'about'}
			<div class="cols">
				<section class="hc-panel">
					<div class="hc-panel-head"><h2 class="hc-eyebrow">Version</h2></div>
					<dl class="hc-kv">
						<dt>Version</dt>
						<dd>
							{versionOf(plugin)
								? `${versionOf(plugin)}${reg && latestOf(reg, core.version) && !update ? ' · the latest' : ''}`
								: 'Not known'}
						</dd>
						<dt>Package</dt>
						<dd><code>{packageOf(plugin)}</code></dd>
						{#if publisher}<dt>Publisher</dt>
							<dd>{publisherOf(publisher)}</dd>{/if}
						{#if size}<dt>Size</dt>
							<dd>{size}</dd>{/if}
						<dt>Id</dt>
						<dd><code>{id}</code></dd>
					</dl>
				</section>
				<section class="hc-panel">
					<div class="hc-panel-head"><h2 class="hc-eyebrow">Running</h2></div>
					<dl class="hc-kv">
						<dt>State</dt>
						<dd>{health.word} {health.detail}</dd>
						<dt>Runs on</dt>
						<dd>
							{#if runsOn}<a href="/settings/plugins/runtimes">{runsOn.name}</a>, a {plugin.runtime
									?.kind
									? `${kindName(plugin.runtime.kind)} `
									: 'plugin '}runtime{:else}homeCore{/if}
						</dd>
						<dt>Devices</dt>
						<dd>{mine.length}</dd>
						<dt>Last heard</dt>
						<dd>{heard ?? 'Not yet'}</dd>
						<dt>Restarts</dt>
						<dd>{plugin.restart_count}</dd>
					</dl>
				</section>
				<section class="hc-panel">
					<div class="hc-panel-head"><h2 class="hc-eyebrow">Logging</h2></div>
					<div class="hc-panel-body stack">
						<label class="hc-field">
							<span class="hc-label">How much it logs</span>
							<select
								class="hc-select"
								value={level}
								onchange={(e) => setLevel(e.currentTarget.value)}
								disabled={!running || !canWrite}
							>
								{#if level === ''}<option value="">As its settings say</option>{/if}
								<!-- A finer rule ("hc_sonos=debug,info") is shown as it is, not as a blank box. -->
								{#if level !== '' && !(LEVELS as readonly string[]).includes(level)}<option
										value={level}>Custom: {level}</option
									>{/if}
								{#each LEVELS as l (l)}<option value={l}>{l}</option>{/each}
							</select>
						</label>
						<p class="hc-small">
							{levelKept
								? 'Kept in its settings, so it starts at this level too.'
								: 'Until it restarts; to keep it, change its settings.'}
						</p>
					</div>
				</section>

				{#if cameFrom || contain}
					{@const asked = [
						...(plugin.asks?.listen ?? []).map((port) => `port ${port}`),
						...(plugin.asks?.devices ?? [])
					]}
					<section class="hc-panel" aria-label="Where it comes from and what it can reach">
						<div class="hc-panel-head">
							<h2 class="hc-eyebrow">{cameFrom ? 'Where it comes from' : 'What it can reach'}</h2>
						</div>
						<ul class="origin">
							{#if cameFrom}
								<li>
									<span class="sign" aria-hidden="true"><Library size={18} /></span>
									<span class="what">
										<span class="line"
											><strong
												>{sources.find((s) => s.id === plugin?.source)?.name ?? 'A source'}</strong
											>
											<span class={`hc-state tag ${cameFrom.tone}`}>{cameFrom.word}</span></span
										>
										<span class="hc-small"
											>{cameFrom.gone
												? 'It gets no updates while its source is off or removed.'
												: ((reg && reviewLine(reg)) ??
													'Not reviewed, tested or vouched for by homeCore.')}</span
										>
										{#if reg && foreign}
											<span class="hc-small"
												>{#if repoLink(reg)}<a href={repoLink(reg)} target="_blank" rel="noreferrer"
														>{originLine(reg)}</a
													>{:else}{originLine(reg)}{/if}. {licenseLine(reg)}. Updates must come from
												the same place.</span
											>
										{/if}
									</span>
								</li>
							{/if}
							{#if contain}
								<li class={contain.state}>
									<span class="sign" aria-hidden="true"
										>{#if contain.state === 'open' || contain.state === 'cannot'}<FolderOpen
												size={18}
											/>{:else}<FolderLock size={18} />{/if}</span
									>
									<span class="what">
										<span class="line"
											><strong>{contain.word}</strong>
											{#if canWrite}
												<button
													type="button"
													class="hc-btn small"
													disabled={busy}
													onclick={toggleContained}>{contain.action}</button
												>
											{/if}</span
										>
										<span class="hc-small">{contain.line}</span>
									</span>
								</li>
								{#if asked.length}
									<li class="asks">
										<span class="sign" aria-hidden="true"><Usb size={18} /></span>
										<span class="what">
											<strong>Its package asks for {asked.join(', ')}</strong>
											<span class="hc-small"
												>Beyond its own folder, that is all it may open while contained.</span
											>
										</span>
									</li>
								{/if}
								{#if plugin.source}
									<li class="open">
										<span class="sign" aria-hidden="true"><Globe size={18} /></span>
										<span class="what">
											<strong>Can reach your network and the internet</strong>
											<span class="hc-small"
												>Every plugin that talks to devices can. homeCore cannot limit where it
												connects.</span
											>
										</span>
									</li>
								{/if}
							{/if}
						</ul>
					</section>
				{/if}

				{#if remedied || facts.length || copies.length}
					<section class="hc-panel">
						<div class="hc-panel-head"><h2 class="hc-eyebrow">Connection</h2></div>
						{#if remedied}
							<div class="hc-panel-body">
								<p
									class="remedied"
									class:bad={remedied.result === 'restart_failed' ||
										remedied.result === 'knock_offs_continued'}
								>
									{remediationText(remedied, clock.now)}
									{#if remedied.result === 'knock_offs_continued' && session.isAdmin}
										<a href="/settings/system/diagnostics">Open Diagnostics</a>
									{/if}
								</p>
							</div>
						{/if}
						{#if facts.length}
							<dl class="hc-kv">
								{#each facts as f (f.label)}
									<dt>{f.label}</dt>
									<dd>
										{#if f.label === 'Copy id'}<code>{f.value}</code>{:else}{f.value}{/if}
									</dd>
								{/each}
							</dl>
						{/if}
						{#if copies.length}
							<div class="hc-panel-body stack">
								<p class="trouble">
									{copies.length} copies of {name} are running under one id, and they push each other
									off the broker. Stop the one that shouldn’t be running.
								</p>
								<ul class="conns">
									{#each copies as c (c.instance_id)}
										<li>
											<code>{c.instance_id}</code>
											{c.pid !== undefined ? ` · process ${c.pid}` : ''} · first heard {timeOf(
												c.first_seen
											)}, last {timeOf(c.last_seen, true)}
										</li>
									{/each}
								</ul>
							</div>
						{/if}
					</section>
				{/if}
				{#if conns.live.length || conns.recent.length}
					<section class="hc-panel">
						<div class="hc-panel-head">
							<h2 class="hc-eyebrow">On the broker, as <code>{id}</code></h2>
						</div>
						<div class="hc-panel-body stack">
							{#if conns.knocked}
								<p class="trouble">
									Pushed off {conns.knocked.count === 1 ? 'once' : `${conns.knocked.count} times`}
									since {timeOf(conns.knocked.first)} by another connection under its id.
									<a href="/settings/system/diagnostics">Diagnostics</a> can refuse it.
								</p>
							{/if}
							<ul class="conns">
								{#each conns.live as c (c.id)}
									<li><b>Connected</b> {connectionText(c, clock.now)}</li>
								{/each}
								{#each conns.recent.slice(0, 5) as c (c.id)}
									<li class="muted">
										<b>{c.replaced ? 'Pushed off' : 'Closed'}</b>
										{connectionText(c, clock.now)}
									</li>
								{/each}
							</ul>
						</div>
					</section>
				{/if}
				{#if diag.length}
					<section class="hc-panel">
						<div class="hc-panel-head">
							<h2 class="hc-eyebrow">What {name} reports about itself</h2>
						</div>
						{#each diag as g (g.title)}
							{#if g.title}<h3 class="hc-label sub">{g.title}</h3>{/if}
							<dl class="hc-kv">
								{#each g.facts as f (f.label)}
									<dt>{f.label}</dt>
									<dd>{f.value}</dd>
								{/each}
							</dl>
						{/each}
					</section>
				{/if}
			</div>

			{#if canWrite}
				<section class="hc-panel">
					<div class="hc-panel-head">
						<h2 class="hc-eyebrow">Upkeep</h2>
						<span class="hc-small">Rarely needed. Each one asks first.</span>
					</div>
					<ul class="hc-list">
						{#if plugin.enabled && !runsOn}
							<li class="hc-item">
								<span class="hc-item-body"
									>Turn it off<span class="hc-small line"
										>Keeps its settings and stays off through restarts{mine.length
											? `; ${its(mine.length, 'goes', 'go')} quiet`
											: ''}.</span
									></span
								>
								<button type="button" class="hc-btn" disabled={busy} onclick={() => turn(false)}
									>Turn off</button
								>
							</li>
						{/if}
						{#if mine.length}
							<li class="hc-item">
								<span class="hc-item-body"
									>Remove its devices<span class="hc-small line"
										>{name} keeps running; any it still reports come back as new, without their names
										and rooms.</span
									></span
								>
								<button type="button" class="hc-btn danger" disabled={busy} onclick={clearDevices}
									>Remove devices</button
								>
							</li>
						{/if}
						<li class="hc-item">
							<span class="hc-item-body"
								>Uninstall<span class="hc-small line"
									>{#if runsOn}It runs in {runsOn.name} for as long as it’s installed there.{' '}{/if}Deletes
									its program and its devices; automations that use them are turned off.</span
								></span
							>
							<button type="button" class="hc-btn danger" disabled={busy} onclick={remove}
								>Uninstall</button
							>
						</li>
					</ul>
				</section>
			{/if}
		{:else}
			{#if updatingTo}
				<div class="hc-notice lit" role="status" aria-live="polite">
					<span class="hc-spin" aria-hidden="true"><LoaderCircle size={20} /></span>
					<span class="hc-notice-text"
						>Updating {name} to {updatingTo}
						<span class="more">Downloading it, checking its signature and restarting it.</span
						></span
					>
				</div>
			{:else if incoming}
				<div class="hc-notice lit" role="status">
					<span class="hc-spin" aria-hidden="true"><LoaderCircle size={20} /></span>
					<span class="hc-notice-text"
						>Updating to {incoming} in {runsOn?.name ?? 'its runtime'}.
						<span class="more"
							>{runsOn?.now
								? 'It’s installing it now.'
								: 'It installs the next time the runtime checks in, usually within a minute.'} This page
							says when it’s done.</span
						></span
					>
				</div>
			{:else if update}
				<div class="hc-notice lit">
					<CircleArrowUp size={20} aria-hidden="true" />
					<span class="hc-notice-text"
						>Version {update} is ready.
						<span class="more">You have {versionOf(plugin)}. {name} restarts to update.</span></span
					>
					{#if canWrite}
						<button type="button" class="hc-btn go" disabled={busy} onclick={doUpdate}
							>Update</button
						>
					{/if}
				</div>
			{/if}
			{#if contain && (contain.state === 'cannot' || (contain.state === 'open' && plugin.source))}
				<div class="hc-notice" class:bad={contain.state === 'cannot'}>
					<span class="hc-notice-text"
						>{contain.word}.
						<span class="more">{contain.line}</span></span
					>
					{#if canWrite}
						<button type="button" class="hc-btn" disabled={busy} onclick={toggleContained}
							>{contain.action}</button
						>
					{/if}
				</div>
			{/if}
			{#each noticesOf(plugin).filter((n) => !(contain?.state === 'cannot' && n.code === 'cannot_contain')) as n (n.code)}
				<div class="hc-notice" class:bad={n.level === 'error' || n.code === 'withdrawn'}>
					{#if n.code === 'withdrawn'}<TriangleAlert size={18} />{/if}
					<span class="hc-notice-text"
						>{n.remedy ? ended(n.message) : n.message}{#if n.remedy}{' '}<span class="more"
								>{ended(n.remedy)}</span
							>{/if}</span
					>
					{#if n.code === 'withdrawn' && canWrite}
						<a
							class="hc-btn"
							href={`/settings/plugins/add?id=${encodeURIComponent(reg?.id ?? plugin.package ?? id)}`}
							>See it in the Catalog</a
						>
					{/if}
				</div>
			{/each}

			{#if page_ && !pageFailed}
				<PluginSlot
					pluginId={id}
					ui={page_.ui}
					slot={page_.slot}
					onfail={() => (pageFailed = true)}
				/>
			{/if}

			{#if !settled}
				<!-- Just installed: its own page or its settings follow once it has started. -->
				<p class="hc-small">Starting {name}…</p>
			{:else if !ownPanel}
				<div class="hc-stats">
					<button type="button" class="hc-stat" onclick={() => setTab('devices')}>
						<span class="hc-eyebrow">Devices</span>
						<span class="hc-stat-value">{mine.length}</span>
						<span class="hc-small"
							>{mine.length === 0
								? 'None reported yet'
								: kinds
										.slice(0, 3)
										.map((k) => `${k.n} ${k.label.toLowerCase()}`)
										.join(', ')}</span
						>
					</button>
					<button
						type="button"
						class="hc-stat"
						class:bad={offline > 0}
						onclick={() => setTab('devices')}
					>
						<span class="hc-eyebrow">Offline</span>
						<span class="hc-stat-value">{offline}</span>
						<span class="hc-small"
							>{mine.length === 0
								? 'Nothing to hear from'
								: offline
									? 'Not answering now'
									: 'All answering'}</span
						>
					</button>
					<a class="hc-stat" class:bad={raised > 0} href="/alerts">
						<span class="hc-eyebrow">Alerts</span>
						<span class="hc-stat-value">{raised}</span>
						<span class="hc-small"
							>{raised ? `Raised by ${name} or its devices` : 'Nothing raised'}</span
						>
					</a>
				</div>

				{#if actions.length && canWrite}
					<section class="hc-panel">
						<div class="hc-panel-head"><h2 class="hc-eyebrow">Actions</h2></div>
						<ul class="hc-list">
							{#each actions as a (a.id)}
								{@const isOpen = opened === a.id}
								<li class="act" class:open={isOpen}>
									<div class="hc-item">
										<span class="hc-item-body"
											>{a.label}{#if a.description}<span class="hc-small line">{a.description}</span
												>{/if}</span
										>
										<button
											type="button"
											class="hc-btn small"
											class:danger={dangerous(a)}
											aria-expanded={isOpen}
											onclick={() => (opened = isOpen ? null : a.id)}
											>{isOpen ? 'Close' : pressOf(a)}</button
										>
									</div>
									{#if isOpen}
										<div class="run">
											<ActionRun pluginId={id} pluginName={name} action={a} />
										</div>
									{/if}
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			{/if}
		{/if}
	{/if}
</SettingsPage>

{#snippet headActions()}
	{#if plugin}
		{#if update && !incoming}
			<button type="button" class="hc-btn go" disabled={busy} onclick={doUpdate}>Update</button>
		{/if}
		{#if runsOn}
			<!-- Its runtime runs it for as long as it is placed there: no
			     stop, but homeCore can ask the runtime to restart it. -->
			<button type="button" class="hc-btn" disabled={busy} onclick={() => act('restart')}
				>Restart</button
			>
		{:else if plugin.enabled}
			<!-- Stopped, or crashed and given up on: start it. -->
			{#if !running}
				<button type="button" class="hc-btn go" disabled={busy} onclick={() => act('start')}
					>Start</button
				>
			{:else}
				<button type="button" class="hc-btn" disabled={busy} onclick={() => act('stop')}
					>Stop</button
				>
			{/if}
			<button type="button" class="hc-btn" disabled={busy} onclick={() => act('restart')}
				>Restart</button
			>
		{:else}
			<button type="button" class="hc-btn go" disabled={busy} onclick={() => turn(true)}
				>Turn on</button
			>
		{/if}
	{/if}
{/snippet}

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.stack p {
		margin: 0;
	}
	.origin {
		list-style: none;
		margin: 0;
		padding: var(--space-4);
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.origin li {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
	}
	.origin .sign {
		flex: none;
		width: 34px;
		height: 34px;
		display: grid;
		place-items: center;
		border-radius: var(--r-m);
		background: var(--surface-2);
		color: var(--ink-2);
	}
	.origin .contained .sign {
		background: var(--state-good-bg);
		color: var(--state-good-ink);
	}
	.origin .open .sign,
	.origin .asks .sign {
		background: var(--lit-bg);
		color: var(--lit-ink);
	}
	.origin .cannot .sign {
		background: var(--state-bad-bg);
		color: var(--state-bad-ink);
	}
	.origin .what {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		flex: 1;
	}
	.origin .line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}
	.cols {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
		gap: var(--space-4);
		align-items: start;
	}
	code {
		font-family: var(--font-num);
		font-size: 12.5px;
		overflow-wrap: anywhere;
	}
	.hc-eyebrow code {
		text-transform: none;
		letter-spacing: 0;
	}
	.line {
		display: block;
	}
	.more {
		font-weight: 500;
		color: var(--ink-2);
	}
	.pad {
		margin: 0;
		padding: var(--space-4);
	}
	.foot {
		margin: 0;
	}

	/* A figure that opens something is still a figure. */
	.hc-stat:is(a, button) {
		color: inherit;
		font: inherit;
		text-align: left;
		text-decoration: none;
		cursor: pointer;
	}
	.hc-stat:is(a, button):hover {
		border-color: var(--line-strong);
	}

	/* Its devices: a table, found by name and kind. */
	.low {
		color: var(--state-bad-ink);
	}
	.dev {
		color: var(--ink);
		font-weight: 600;
		text-decoration: none;
	}
	.dev:hover {
		text-decoration: underline;
	}
	.muted {
		color: var(--ink-muted);
	}
	.sub {
		display: block;
		margin: 0;
		padding: var(--space-3) var(--space-4) 0;
		border-top: 1px solid var(--card-line);
	}

	/* An action, and what it says back when it's open. */
	.act + .act {
		border-top: 1px solid var(--card-line);
	}
	.run {
		padding: var(--space-3) var(--space-4) var(--space-4);
		border-top: 1px solid var(--card-line);
		background: var(--surface-2);
	}

	.name-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.name-row .hc-input {
		flex: 1 1 200px;
		min-width: 0;
	}

	/* The log: the Logs page's feed, for one plugin. */
	.feed {
		max-height: 70vh;
		overflow-y: auto;
	}
	.row {
		flex-wrap: nowrap;
		align-items: flex-start;
		min-height: var(--row);
	}
	.at {
		flex: none;
		width: 84px;
		padding-top: 2px;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
		font-size: var(--text-small);
		color: var(--ink-muted);
	}
	.lv {
		flex: none;
		width: 60px;
		padding-top: 1px;
		font-size: var(--text-small);
	}
	.msg {
		flex: 1;
		min-width: 0;
		font-family: var(--font-num);
		font-size: var(--text-note);
		line-height: 20px;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.field {
		margin-left: 10px;
		color: var(--ink-muted);
	}
	.debug .msg,
	.trace .msg {
		color: var(--ink-muted);
	}

	.trouble {
		margin: 0;
		color: var(--state-bad-ink);
		font-weight: 600;
	}
	.remedied {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--r-m);
		background: var(--surface-2);
		line-height: 1.45;
	}
	.remedied.bad {
		background: var(--state-bad-bg);
		color: var(--state-bad-ink);
	}
	.conns {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		font-size: 13.5px;
		line-height: 1.45;
		overflow-wrap: anywhere;
	}
	.muted {
		color: var(--ink-muted);
	}
	@media (max-width: 700px) {
		.row {
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-2);
		}
		.at {
			width: auto;
		}
		.lv {
			width: auto;
		}
		.msg {
			flex-basis: 100%;
		}
	}
</style>
