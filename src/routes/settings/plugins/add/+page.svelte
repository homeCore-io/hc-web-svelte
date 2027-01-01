<!--
	The Catalog (13 U9): a tab per kind. Plugins, grouped by their registry
	category; UI extensions are CatalogExtensions.

	Adding a plugin (A4): from homeCore's signed registry — what each is, its
	versions; installing downloads it, checks its signature and starts it.
	It does nothing until it has its settings, so its settings come next.
-->
<script lang="ts">
	import { notAdmin } from '#lib/refusals.js';
	import { onDestroy, onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { wide } from '#lib/wide.svelte.js';
	import { core } from '#lib/core.svelte.js';
	import {
		compareVersions,
		named,
		needsCore,
		nameOf,
		packageOf,
		sizeOf,
		type Platform,
		versionOf,
		type PluginRecord,
		type RegistryPlugin,
		isRuntimeHost
	} from '#lib/plugins.js';
	import {
		installLabel,
		installedText,
		isInstalledVersion,
		listed,
		setShowsInstalled,
		showsInstalled
	} from '#lib/catalog.js';
	import {
		install,
		loadRegistry,
		loadPlacements,
		loadRuntimes,
		loadStatus,
		runtimeName,
		runtimesToChoose,
		wasPlaced,
		loadPublishers,
		publisherConflict,
		publisherOf,
		type PublisherConflict,
		type Copy,
		type Placement,
		type Runtime
	} from '#lib/pluginAdmin.js';
	import InstallSteps from '#lib/components/plugins/InstallSteps.svelte';
	import { installsAtOnce, kindName, runtimeNeeds, type Needs } from '#lib/runtimes.js';
	import Search from '@lucide/svelte/icons/search';
	import Plug from '@lucide/svelte/icons/plug';
	import PluginIcon from '#lib/components/plugins/PluginIcon.svelte';
	import { pluginIconUrls } from '#lib/pluginIcon.js';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import PublisherRefused from '#lib/components/plugins/PublisherRefused.svelte';
	import {
		ALL_SOURCES,
		SOURCES_DOCS,
		asksMore,
		asksOf,
		byline,
		canDo,
		contactLink,
		fromSource,
		runsLine,
		ended,
		tooOldForSources,
		tooOldLine,
		isOfficial,
		originLine,
		repoLink,
		reviewLine,
		setContained,
		licenseLine,
		sourceBadge,
		sourceChips,
		troubled,
		withdrawnLine,
		type CatalogSource,
		type Hidden
	} from '#lib/sources.js';
	import FolderLock from '@lucide/svelte/icons/folder-lock';
	import Globe from '@lucide/svelte/icons/globe';
	import Usb from '@lucide/svelte/icons/usb';
	import EthernetPort from '@lucide/svelte/icons/ethernet-port';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import Check from '@lucide/svelte/icons/check';

	$effect(() => heading.show(null, { href: '/settings/plugins', label: 'Plugins' }));

	const KINDS = [
		['plugins', 'Plugins'],
		['extensions', 'UI extensions']
	] as const;
	const kind = $derived(
		page.url.searchParams.get('kind') === 'extensions' ? 'extensions' : 'plugins'
	);

	let registry = $state<RegistryPlugin[] | null>(null);
	/** What homeCore runs on (core 0.3.26): which package's size to show. */
	let platform = $state<Platform | null>(null);
	let runtimes = $state<Runtime[]>([]);
	let placements = $state<Placement[]>([]);
	let have = $state<PluginRecord[]>([]);
	// Who published each installed plugin (core 0.2.2; only the full list says).
	let publishers = $state<Record<string, { publisher?: string; publisher_label?: string }>>({});
	let failed = $state<string | null>(null);

	// Categories, from the registry; a plugin without one is Other.
	const catOf = (p: RegistryPlugin) => p.category?.trim() || 'Other';
	let cat = $state('All');
	const cats = $derived(
		registry?.some((p) => p.category?.trim())
			? ['All', ...[...new Set(registry.map(catOf))].sort((a, b) => a.localeCompare(b))]
			: []
	);
	// Installed plugins are left out unless asked for; the Plugins page keeps those.
	let showInstalled = $state(showsInstalled());
	const toggleInstalled = () => setShowsInstalled((showInstalled = !showInstalled));
	// The sources the Catalog reads (core 0.3.26), and what they offer that is not shown.
	let sources = $state<CatalogSource[]>([]);
	let notShown = $state<Hidden[]>([]);
	// The source filter, kept in the address so a source's row can link to its plugins.
	const source = $derived(page.url.searchParams.get('source') ?? ALL_SOURCES);
	const chips = $derived(sourceChips(registry ?? [], sources));
	function pickSource(id: string) {
		const q = new URLSearchParams(page.url.search);
		if (id === ALL_SOURCES) q.delete('source');
		else q.set('source', id);
		void goto(`?${q}`, { replace: true });
	}
	const inSource = $derived(fromSource(registry ?? [], source));
	const inCat = $derived(inSource.filter((p) => cat === 'All' || catOf(p) === cat));
	let query = $state('');
	const listedNow = $derived(listed(inCat, have, showInstalled));
	const hidden = $derived(inCat.length - listedNow.length);
	const shown = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return q
			? listedNow.filter((p) =>
					`${p.name} ${p.description ?? ''} ${p.id}`.toLowerCase().includes(q)
				)
			: listedNow;
	});
	const inCatCount = (c: string) => inSource.filter((p) => c === 'All' || catOf(p) === c).length;
	async function read() {
		failed = null;
		const [r, s, rt, pl] = await Promise.all([
			loadRegistry(),
			loadStatus(),
			loadRuntimes(),
			loadPlacements()
		]);
		if (pl.ok) placements = pl.data;
		if (rt.ok) runtimes = rt.data.runtimes;
		if (!r.ok) return void (failed = r.error);
		registry = named(r.data.plugins).sort((a, b) => a.name.localeCompare(b.name));
		sources = r.data.sources ?? [];
		notShown = r.data.hidden ?? [];
		platform = r.data.platform ?? null;
		if (s.ok) have = s.data;
	}
	onMount(read);
	const facts = $derived(
		kind === 'extensions'
			? 'Drawings and cards for this app'
			: registry
				? `${
						sources.filter((x) => x.enabled).length > 1
							? `From ${sources.filter((x) => x.enabled).length} sources`
							: 'From the homeCore registry · signed releases'
					} · ${registry.length} plugins, ${have.filter((p) => !isRuntimeHost(p.plugin_id)).length} installed`
				: 'From the homeCore registry · signed releases'
	);
	const TABS = KINDS.map(([id, label]) => ({
		id,
		label,
		href: id === 'plugins' ? '?' : '?kind=extensions'
	}));
	onMount(async () => void (publishers = await loadPublishers()));

	const chosenId = $derived(page.url.searchParams.get('id'));
	const chosen = $derived(registry?.find((p) => p.id === chosenId));
	/** The newest version a plugin has, for its card. */
	const newest = (p: { versions: { version: string }[] }) =>
		p.versions
			.map((v) => v.version)
			.sort(compareVersions)
			.pop();
	const versions = $derived(
		chosen
			? chosen.versions
					.map((v) => v.version)
					.sort(compareVersions)
					.reverse()
			: []
	);
	/** What a version needs that this homeCore isn't, or undefined. */
	const needs = (v: string) =>
		needsCore(
			chosen?.versions.find((x) => x.version === v),
			core.version
		);
	let version = $state('');
	// The newest this homeCore runs; the newest of all when none do.
	$effect(() => {
		void chosen;
		version = versions.find((v) => needs(v) === undefined) ?? versions[0] ?? '';
	});
	const tooNew = $derived(version ? needs(version) : undefined);
	// What this version needs to run: homeCore itself, or a runtime of some kind.
	const artifactsOf = (p: typeof chosen, v: string) =>
		p?.versions.find((x) => x.version === v)?.artifacts ?? [];
	const need = $derived<Needs>(
		chosen
			? runtimeNeeds(artifactsOf(chosen, version), runtimes, {
					count: (id) => placements.filter((p) => p.runtime_id === id).length,
					has: (id) => placements.some((p) => p.runtime_id === id && p.plugin_id === chosen.id)
				})
			: { state: 'here' }
	);
	const blocked = $derived(need.state !== 'here' && need.state !== 'ready');
	/** The kind of runtime a plugin needs, for its row in the list, or null. */
	const runtimeKind = (p: NonNullable<typeof chosen>) => {
		const latest = [...p.versions].sort((a, b) => compareVersions(a.version, b.version)).pop();
		const n = runtimeNeeds(latest?.artifacts ?? [], []);
		return n.state === 'here' ? null : kindName(n.kind);
	};
	const installed = $derived(chosen ? have.find((p) => p.plugin_id === chosen.id) : undefined);
	// Copies of a package (core 0.3.2), unless it runs once (the Assistant).
	const canCopy = $derived(!!chosen && !chosen.single_instance && core.since('0.3.2'));
	// Other copies of it (a second Z-Wave network), each a plugin of its own.
	const copies = $derived(
		chosen ? have.filter((p) => p.plugin_id !== chosen.id && packageOf(p) === chosen.id) : []
	);
	const pick = (id: string) =>
		void goto(`?id=${encodeURIComponent(id)}`, { replace: wide.current });

	// ---- a plugin from another source ----
	const foreign = $derived(!!chosen && !isOfficial(chosen));
	// Runtimes too old to be given a source's plugin: said before the person
	// tries, and the install waits when none that can run it is new enough.
	const tooOld = $derived(
		foreign && need.state === 'ready' ? need.on.filter((r) => tooOldForSources(r)) : []
	);
	const allTooOld = $derived(
		need.state === 'ready' && tooOld.length > 0 && tooOld.length === need.on.length
	);
	const withdrawn = $derived(chosen ? withdrawnLine(chosen, version || undefined) : null);
	/** The version installed here, when its source has since withdrawn just that version. */
	const installedWithdrawn = $derived(
		chosen && installed && !chosen.withdrawn && versionOf(installed)
			? withdrawnLine(chosen, versionOf(installed)!)
			: null
	);
	/** Let it out of its own folder once installed: off unless the person says so. */
	let uncontained = $state(false);
	$effect(() => {
		void chosenId;
		uncontained = false;
	});
	/** What this version asks for that the installed one did not. */
	const more = $derived(
		chosen && foreign && installed && version
			? asksMore(chosen, versionOf(installed) ?? undefined, version)
			: []
	);

	let busy = $state(false);
	let note = $state<string | null>(null);
	// More than one runtime could run it: homeCore asks which, and so do we.
	let choices = $state<string[]>([]);
	let runOn = $state('');
	// Where it will run: homeCore itself, or a plugin runtime, which then
	// is what keeps it to its own folder.
	const where = $derived(
		runsLine(need, runOn || undefined, kindName, (r) =>
			tooOld.some((o) => o.runtime_id === r.runtime_id)
		)
	);
	const can = $derived(
		chosen && foreign
			? canDo(asksOf(chosen, version || undefined), !uncontained, where.on, where.waitsFor)
			: []
	);
	$effect(() => {
		void chosen;
		void version;
		choices = [];
		runOn = '';
	});
	let placed = $state<{ id: string; runs: string; name: string; on: string; now: boolean } | null>(
		null
	);
	// Placed, and its runtime says it keeps exiting: said here, where the
	// person is waiting for it to start.
	const exiting = $derived.by(() => {
		if (!placed) return undefined;
		const code = `crash_loop.${placed.id}`;
		for (const p of have) {
			if (!isRuntimeHost(p.plugin_id)) continue;
			const n = (p.notices ?? []).find((x) => x.code === code);
			if (n) return n;
		}
		return undefined;
	});
	// A runtime installs a placed plugin the next time it checks in, about
	// every 30 seconds. Look for it until it runs, then open it the same way a
	// direct install does.
	let watching: ReturnType<typeof setInterval> | undefined;
	let looking = $state(false);
	const stopWatching = () => {
		clearInterval(watching);
		watching = undefined;
		looking = false;
	};
	onDestroy(stopWatching);
	function watchFor(id: string) {
		stopWatching();
		let until = Date.now() + 5 * 60_000;
		looking = true;
		watching = setInterval(async () => {
			if (Date.now() > until) return stopWatching();
			const [s, pl] = await Promise.all([loadStatus(), loadPlacements()]);
			if (pl.ok) placements = pl.data;
			// A runtime that says where it is gets as long as it needs.
			if (pl.ok && pl.data.some((p) => p.plugin_id === id && p.progress))
				until = Date.now() + 5 * 60_000;
			if (!s.ok) return;
			have = s.data;
			if (s.data.some((p) => p.plugin_id === id && p.status === 'active')) {
				stopWatching();
				void goto(`/settings/plugins/${encodeURIComponent(id)}?new`);
			}
		}, 1000);
	}
	// Another plugin, or another version, is a new question.
	$effect(() => {
		void chosen;
		void version;
		if (placed && placed.id !== chosen?.id) {
			placed = null;
			stopWatching();
		}
	});
	// Placed earlier and not running yet (a reload, or back from elsewhere):
	// still on its way, so say so instead of offering it again.
	$effect(() => {
		if (!chosen || placed || looking || !registry) return;
		const on = placements.find((p) => p.plugin_id === chosen.id);
		if (!on || have.some((p) => p.plugin_id === chosen.id && p.status === 'active')) return;
		placed = {
			id: chosen.id,
			runs: chosen.id,
			name: chosen.name,
			on: runtimeName(
				runtimes.find((x) => x.runtime_id === on.runtime_id),
				on.runtime_id
			),
			now: installsAtOnce(
				runtimes.find((x) => x.runtime_id === on.runtime_id),
				core.since('0.1.114')
			)
		};
		watchFor(chosen.id);
	});
	const waiting = $derived(!!placed && placed.id === chosen?.id && looking);
	// Its steps, once homeCore can say them (0.3.23); in words before that.
	const steps = $derived(
		placed && core.since('0.3.23')
			? placements.find((p) => p.plugin_id === placed?.runs)
			: undefined
	);
	// Refused as from another publisher than the one installed: said in full,
	// with replacing it as a separate, confirmed step.
	let refused = $state<PublisherConflict | null>(null);
	const canAddAnother = $derived(canCopy && !!installed && !choices.length && !refused);
	$effect(() => {
		void chosen;
		void version;
		refused = null;
	});
	// Which copy the last attempt was for, so choosing a runtime after it
	// finishes that attempt rather than starting another.
	let asCopy: Copy | undefined;
	/**
	 * Install it: over the one there (named, so a package from another
	 * publisher is refused rather than added beside it), or, with
	 * `{ newInstance: true }`, as another copy.
	 */
	async function go(replacePublisher = false, copy?: Copy) {
		if (!chosen) return;
		copy ??= choices.length ? asCopy : installed ? { instance: installed.plugin_id } : undefined;
		asCopy = copy;
		busy = true;
		placed = null;
		refused = null;
		stopWatching();
		note = `Downloading ${chosen.name} and checking its signature`;
		// Installing from another source is agreeing to what this screen says of it.
		const from =
			foreign && chosen.source ? { source: chosen.source.id, acceptRisk: true } : undefined;
		const r = await install(chosen.id, version, runOn || undefined, replacePublisher, copy, from);
		// Contained unless the person turned that off above: by homeCore, or
		// by the runtime it was placed on.
		if (r.ok && from && uncontained) {
			const id = wasPlaced(r.data) ? r.data.plugin_id || chosen.id : r.data.installed;
			const out = await setContained(id, false);
			if (!out.ok) {
				busy = false;
				note = `${chosen.name} is installed and kept to its own folder: turning containment off did not work (${out.error}) You can do that on its page.`;
				return;
			}
		}
		busy = false;
		const conflict = publisherConflict(r, chosen.id);
		if (conflict) {
			refused = conflict;
			note = null;
			return;
		}
		if (!r.ok) {
			const ids = runtimesToChoose(r);
			if (!ids.length) return void (note = r.error);
			choices = ids;
			// One too old for a source's plugin is listed, and cannot be chosen.
			runOn = ids.find((id) => !tooOld.some((o) => o.runtime_id === id)) ?? '';
			note = null;
			return;
		}
		if (wasPlaced(r.data)) {
			const id = r.data.placed_on;
			placed = {
				id: chosen.id,
				// A copy runs under its own id (`plugin.zwave-2`).
				runs: r.data.plugin_id || chosen.id,
				name: chosen.name,
				on: runtimeName(
					runtimes.find((x) => x.runtime_id === id),
					id
				),
				now: installsAtOnce(
					runtimes.find((x) => x.runtime_id === id),
					core.since('0.1.114')
				)
			};
			choices = [];
			note = null;
			watchFor(r.data.plugin_id || chosen.id);
			return;
		}
		// Its own page, if it has one (a sign-in, say), else its settings: the page decides.
		void goto(`/settings/plugins/${encodeURIComponent(r.data.installed)}?new`);
	}
</script>

<SettingsPage title="Catalog" {facts} tabs={TABS} tab={kind}>
	{#if kind === 'extensions'}
		{#await import('#lib/components/CatalogExtensions.svelte') then { default: CatalogExtensions }}
			<CatalogExtensions />
		{/await}
	{:else if !session.can('plugins:write')}
		<p class="quiet">
			{notAdmin('Plugins are for the house’s admins.', 'add plugins from the Catalog')}
		</p>
	{:else if failed}
		<div class="hc-notice" role="alert">
			<TriangleAlert size={18} aria-hidden="true" />
			<span class="hc-notice-text"
				>The plugin registry could not be reached
				<span class="hc-small"
					>Installed plugins keep working. New plugins and versions show once it answers.</span
				>
				<details class="raw">
					<summary>What homeCore said</summary>
					<code>{failed}</code>
				</details>
			</span>
			<button type="button" class="hc-btn small" onclick={read}>Try again</button>
		</div>
	{:else if registry === null}
		<p class="quiet">Reading the registry…</p>
	{:else}
		{#each troubled(sources) as bad (bad.id)}
			<div class="hc-notice" role="status">
				<TriangleAlert size={18} aria-hidden="true" />
				<span class="hc-notice-text"
					>{bad.problem?.message}
					<span class="more">{bad.problem?.remedy}</span></span
				>
				{#if session.isAdmin}<a class="hc-btn small" href="/settings/plugins/sources">Sources</a
					>{/if}
			</div>
		{/each}
		{#if chips.length}
			<div class="chips sources" role="group" aria-label="Source">
				{#each chips as c (c.id)}
					<button
						type="button"
						class="hc-chip"
						class:on={source === c.id}
						aria-pressed={source === c.id}
						onclick={() => pickSource(c.id)}>{c.label} <span class="n">{c.count}</span></button
					>
				{/each}
				{#if session.isAdmin}<a class="hc-small" href="/settings/plugins/sources">Manage sources</a
					>{/if}
			</div>
		{/if}
		<div class="hc-toolbar">
			<label class="search">
				<Search size={18} aria-hidden="true" />
				<input
					type="search"
					bind:value={query}
					placeholder="Name or what it connects"
					aria-label="Find a plugin"
				/>
			</label>
			<div class="chips" role="group" aria-label="Kind">
				{#each cats as c (c)}
					<button
						type="button"
						class="hc-chip"
						class:on={cat === c}
						aria-pressed={cat === c}
						onclick={() => (cat = c)}>{c} <span class="n">{inCatCount(c)}</span></button
					>
				{/each}
			</div>
			<span class="grow"></span>
			{#if have.length}
				<label class="pick"
					><input
						type="checkbox"
						class="hc-switch"
						checked={showInstalled}
						onchange={toggleInstalled}
					/>
					Show installed{!showInstalled && hidden ? ` (${hidden})` : ''}</label
				>
			{/if}
		</div>
		{#if !chosen}
			<!-- Nothing chosen: the catalog as cards. Choosing one opens it beside the list. -->
			<ul class="grid">
				{#each shown as p (p.id)}
					{@const mine = have.find((h) => h.plugin_id === p.id)}
					<li>
						<button type="button" class="hc-panel tile" onclick={() => pick(p.id)}>
							<span class="top">
								<PluginIcon icon={pluginIconUrls(null, p)} size={52}>
									<span class="hc-item-icon" aria-hidden="true"><Plug size={24} /></span>
								</PluginIcon>
								<span class="named"
									><strong>{p.name}</strong>
									<span class="hc-small">{byline(p)}</span></span
								>
							</span>
							<span class="hc-small line">{p.description || 'No description in the registry.'}</span
							>
							<span class="foot">
								{#if chips.length}<span class="hc-state tag {sourceBadge(p.source).tone}"
										>{sourceBadge(p.source).word}</span
									>{/if}
								{#if p.withdrawn}<span class="hc-state tag bad">Withdrawn</span>{/if}
								<span class="hc-small hc-num">{newest(p) ?? ''}</span>
								{#if runtimeKind(p)}<span class="hc-small">{runtimeKind(p)} runtime</span>{/if}
								<span class="grow"></span>
								{#if mine}<span class="hc-state tag good">Installed</span
									>{:else if !p.withdrawn}<span class="hc-btn small go">Install</span>{/if}
							</span>
						</button>
					</li>
				{:else}
					<li class="hc-empty">
						<strong
							>{query.trim()
								? 'No plugin matches'
								: hidden
									? 'Everything here is installed'
									: 'Nothing here yet'}</strong
						>
						{#if query.trim()}
							<button type="button" class="hc-btn small" onclick={() => (query = '')}
								>Show them all</button
							>
						{:else if hidden}
							<button type="button" class="hc-btn small" onclick={toggleInstalled}
								>Show installed</button
							>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="backrow">
				<a class="hc-btn small quiet" href="?">All plugins</a>
			</p>
			<div class="split" class:one={!wide.current}>
				{#if wide.current || !chosen}
					<ul class="list">
						{#each shown as p (p.id)}
							{@const mine = have.find((h) => h.plugin_id === p.id)}
							<li>
								<button
									type="button"
									class="hc-pick"
									aria-current={chosen?.id === p.id ? 'page' : undefined}
									onclick={() => pick(p.id)}
								>
									<PluginIcon icon={pluginIconUrls(null, p)} size={40}>
										<span class="hc-item-icon" aria-hidden="true"><Plug size={18} /></span>
									</PluginIcon>
									<span class="text">
										<strong>{p.name}</strong>
										<span class="hc-small"
											>{p.description || 'No description in the registry.'}</span
										>
										{#if mine}<span class="hc-state good"
												>{installedText(
													mine,
													publishers[p.id]?.publisher,
													sources.find((x) => x.id === mine.source)?.name
												)}</span
											>{:else if runtimeKind(p)}<span class="hc-small"
												>Runs in a {runtimeKind(p)} runtime</span
											>{/if}
									</span>
								</button>
							</li>
						{:else}
							<li class="hc-empty">
								<strong
									>{query.trim()
										? 'No plugin matches'
										: hidden
											? 'Everything here is installed'
											: 'Nothing here yet'}</strong
								>
								{#if query.trim()}
									<button type="button" class="hc-btn small" onclick={() => (query = '')}
										>Show them all</button
									>
								{:else if hidden}
									<button type="button" class="hc-btn small" onclick={toggleInstalled}
										>Show installed</button
									>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
				{#if chosen}
					<section class="hc-panel">
						<div class="hc-panel-head">
							{#if pluginIconUrls(null, chosen)}
								<PluginIcon icon={pluginIconUrls(null, chosen)} size={64} />
							{/if}
							<div class="who">
								<h2 class="hc-section-title">{chosen.name}</h2>
								<p class="hc-small">{chosen.description || 'No description in the registry.'}</p>
								{#if foreign}
									<p class="from">
										<span class="hc-state tag {sourceBadge(chosen.source).tone}"
											>{sourceBadge(chosen.source).word}</span
										>
										<span class="hc-small">{byline(chosen)}</span>
									</p>
								{/if}
							</div>
							<span class="hc-state tag" class:good={!!installed} class:off={!installed}
								>{installed ? 'Installed' : 'Not installed'}</span
							>
						</div>
						<div class="hc-panel-body card">
							{#if installedWithdrawn && installedWithdrawn !== withdrawn}
								<div class="hc-notice bad" role="status">
									<TriangleAlert size={18} aria-hidden="true" />
									<span class="hc-notice-text"
										>{installedWithdrawn}
										<span class="more"
											>That is the version installed here. It keeps running until you put another in
											its place or remove it.</span
										></span
									>
								</div>
							{/if}
							{#if withdrawn}
								<div class="hc-notice bad" role="status">
									<TriangleAlert size={18} aria-hidden="true" />
									<span class="hc-notice-text"
										>{withdrawn}
										<span class="more"
											>{chosen.withdrawn
												? 'It can’t be installed.'
												: 'Choose another version.'}{installed
												? ' The one installed here keeps running until you remove it.'
												: ''}</span
										></span
									>
								</div>
							{/if}
							{#if foreign}
								<div class="risk">
									<strong>{reviewLine(chosen)}</strong>
									<span class="hc-small">Install it only if you trust who made it.</span>
								</div>
								<section class="tell">
									<h3 class="hc-eyebrow">Where it comes from</h3>
									<p>
										{#if repoLink(chosen)}<a
												href={repoLink(chosen)}
												target="_blank"
												rel="noreferrer">{originLine(chosen, version || undefined)}</a
											>{:else}{originLine(chosen, version || undefined)}{/if}
									</p>
									<p class="hc-small">
										{licenseLine(chosen)}. Updates must come from the same place.
										{#if contactLink(chosen.contact)}<a
												href={contactLink(chosen.contact)}
												target="_blank"
												rel="noreferrer">Contact its author</a
											>{/if}
									</p>
								</section>
								<section class="tell">
									<h3 class="hc-eyebrow">Where it runs</h3>
									<p>{where.line}</p>
								</section>
								<section class="tell">
									<h3 class="hc-eyebrow">What it can do</h3>
									<ul class="can">
										{#each can as c (c.title)}
											<li class={c.tone}>
												<span class="sign" aria-hidden="true">
													{#if c.title.startsWith('Can reach')}<Globe size={18} />
													{:else if c.title.startsWith('Listens on')}<EthernetPort size={18} />
													{:else if c.title.startsWith('Not installed until')}<TriangleAlert
															size={18}
														/>
													{:else if c.tone === 'asks'}<Usb size={18} />
													{:else if c.title.startsWith('Asks for nothing')}<Check size={18} />
													{:else}<FolderLock size={18} />{/if}
												</span>
												<span class="what"
													><strong>{c.title}</strong><span class="hc-small">{c.detail}</span></span
												>
											</li>
										{/each}
									</ul>
									{#if more.length}
										<p class="asks-more">
											<strong>This version asks for more than the one you have:</strong>
											{more.join(', ')}.
										</p>
									{/if}
								</section>
								<label class="uncontain">
									<span class="what"
										><strong>Run without containment</strong>
										<span class="hc-small"
											>{need.state === 'here'
												? 'It could then read homeCore’s settings and passwords and every plugin’s files.'
												: 'It could then read everything its runtime can, the runtime’s key to homeCore and the other plugins there included.'}
											Leave this off unless its author says it needs it.</span
										></span
									>
									<input type="checkbox" class="hc-switch" bind:checked={uncontained} />
								</label>
							{/if}
							<dl class="hc-kv">
								<dt>Id</dt>
								<dd class="mono">{chosen.id}</dd>
								{#if chosen.category}<dt>Kind</dt>
									<dd>{chosen.category}</dd>{/if}
								<dt>Size</dt>
								<dd>{sizeOf(chosen, version, platform) ?? 'Not said'}</dd>
							</dl>
							<label class="hc-field">
								<span class="hc-label">Version</span>
								<select class="hc-select" bind:value={version}
									>{#each versions as v, i (v)}<option value={v}
											>{v}{i === 0 ? ' · the latest' : ''}{needs(v)
												? ` · needs homeCore ${needs(v)}`
												: ''}</option
										>{/each}</select
								>
							</label>
							{#if need.state === 'here'}
								<p class="quiet">
									{#if foreign}
										Downloads it from {chosen.repo
											? `github.com/${chosen.repo}`
											: 'where its source says'}, checks it against the list {chosen.source?.name ??
											'its source'} signed, and starts it{uncontained
											? ' without containment'
											: ' kept to its own folder'}. It does nothing until you give it its settings.
										Updates are never automatic.
									{:else}
										Downloads it from the homeCore-io releases, checks its signature and checksum,
										and starts it. It does nothing until you give it its settings.
									{/if}
								</p>
							{:else}
								<section class="needs {need.state}" aria-label="What it needs">
									<strong>Needs a {kindName(need.kind)} runtime</strong>
									{#if need.state === 'none'}
										<span
											>It runs in a container you set up yourself, and you don't have one yet. <a
												href="/settings/plugins/runtimes">Add a runtime</a
											>, start its container and paste its key, then install this.</span
										>
									{:else if need.state === 'waiting'}
										<span
											>{need.added.map((r) => r.name).join(', ')}
											{need.added.length === 1 ? "hasn't" : "haven't"} connected yet. Paste its key into
											the runtime's page, then install this.
											<a href="/settings/plugins/runtimes">Plugin runtimes</a></span
										>
									{:else if need.state === 'full'}
										<span
											>{need.full.map((r) => `${r.name} holds ${r.max_plugins}`).join(', ')}, as
											many plugins as you set it to. Raise the limit in
											<a href="/settings/plugins/runtimes">Plugin runtimes</a>, or add another
											runtime.</span
										>
									{:else if need.state === 'mismatch'}
										<span
											>This version is built for {need.want}, and your {kindName(need.kind)} runtimes
											run on
											{need.have}.</span
										>
									{:else}
										<span
											>{need.on.length === 1
												? `It goes to ${need.on[0]?.name}, which installs it offline and starts it.`
												: `${need.on.length} runtimes can run it; you choose which.`}
											{foreign
												? 'homeCore downloads it and checks it against the source’s signed list first.'
												: 'homeCore checks its signature first.'} It does nothing until you give it its
											settings.</span
										>
										{#each need.on.filter((r) => r.outdated) as old (old.runtime_id)}
											<span class="old"
												>{old.name} is version {old.host_version}, and homeCore expects {old.min_host_version}
												or later. Update it first: pull the newer image and restart its container.</span
											>
										{/each}
										{#each tooOld as old (old.runtime_id)}
											<span class="old">{tooOldLine(old)}</span>
										{/each}
									{/if}
								</section>
							{/if}
							{#if installed}
								<p class="quiet">
									<strong
										>{versionOf(installed)
											? `Installed: ${versionOf(installed)}.`
											: 'Installed, but its version isn’t known.'}</strong
									>
									{#if publishers[installed.plugin_id]}From {publisherOf(
											publishers[installed.plugin_id]!
										)}.{/if}
									{#if !isInstalledVersion(version, installed)}Installing {version} replaces it and keeps
										its settings.{/if}
								</p>
							{/if}
							{#if copies.length}
								<p class="quiet">
									Also installed:
									{#each copies as c, i (c.plugin_id)}{#if i},
										{/if}<a href={`/settings/plugins/${encodeURIComponent(c.plugin_id)}`}
											>{nameOf(c, chosen)}</a
										>{/each}.
								</p>
							{/if}
							{#if choices.length}
								<fieldset class="choose">
									<legend>More than one runtime can run it. Which one?</legend>
									{#each choices as c (c)}
										{@const rt = runtimes.find((x) => x.runtime_id === c)}
										{@const old = tooOld.some((o) => o.runtime_id === c)}
										<label class="radio"
											><input
												type="radio"
												name="runtime"
												value={c}
												disabled={old}
												bind:group={runOn}
											/>
											<span
												><strong>{runtimeName(rt, c)}</strong>{#if rt?.kind}<em
														>{[
															kindName(rt.kind),
															rt.arch,
															old ? `version ${rt.host_version}, too old for this plugin` : ''
														]
															.filter(Boolean)
															.join(' · ')}</em
													>{/if}</span
											></label
										>
									{/each}
								</fieldset>
							{/if}
							{#if tooNew}
								<p class="quiet">
									<strong
										>{version} needs homeCore {tooNew} or later; this is {core.version}.</strong
									> Choose an earlier version, or update homeCore first.
								</p>
							{/if}
							<button
								type="button"
								class="hc-btn"
								class:go={!(isInstalledVersion(version, installed) && !choices.length)}
								disabled={busy ||
									waiting ||
									!version ||
									!!tooNew ||
									blocked ||
									allTooOld ||
									!!withdrawn}
								onclick={() => go()}
							>
								{busy
									? 'Installing'
									: waiting
										? `Waiting for ${placed?.on}`
										: choices.length
											? `Run it on ${runtimeName(
													runtimes.find((x) => x.runtime_id === runOn),
													runOn
												)}`
											: installLabel(chosen.name, version, installed)}
							</button>
							{#if canAddAnother}
								<p class="another">
									<button
										type="button"
										class="hc-btn small"
										disabled={busy || waiting || !version || !!tooNew || blocked || allTooOld}
										onclick={() => go(false, { newInstance: true })}
										>Add another {chosen.name}</button
									>
									For a second hub or network: a plugin of its own, with its own settings, devices and
									name.
								</p>
							{/if}
							{#if refused}
								<PublisherRefused
									conflict={refused}
									name={chosen.name}
									{busy}
									onreplace={() => go(true)}
									onbeside={canCopy ? () => go(false, { newInstance: true }) : undefined}
									ondismiss={() => (refused = null)}
								/>
							{/if}
							{#if placed}
								{#if steps && waiting}
									<InstallSteps name={placed.name} runtime={placed.on} placed={steps} />
									<p class="quiet">
										This page opens {placed.name} once it’s running. You can leave; it keeps installing,
										and
										<a href="/settings/plugins/runtimes">Plugin runtimes</a> shows what each one runs.
									</p>
								{:else}
									<p class="note" role="status">
										{placed.name} is going to <strong>{placed.on}</strong>, which {placed.now
											? 'is installing and starting it now'
											: 'installs and starts it the next time it checks in, usually within a minute'}.
										This page opens it once it’s running;
										<a href="/settings/plugins/runtimes">Plugin runtimes</a> shows what each one runs.
									</p>
								{/if}
								{#if exiting}
									<p class="note bad" role="alert">
										{placed.name} was installed on {placed.on} and does not stay running.
										{ended(exiting.message)}
										{ended(exiting.remedy)}
									</p>
								{/if}
							{/if}
							{#if note}<p class="note" role="status">{note}</p>{/if}
						</div>
					</section>
				{/if}
			</div>
		{/if}
		{#if notShown.length || sources.length > 1}
			<details class="about-sources">
				<summary class="hc-small"
					>Plugins from other sources are listed by their authors or the source, and are not
					reviewed by homeCore{notShown.length ? `. ${notShown.length} not shown` : ''}</summary
				>
				{#if notShown.length}
					<ul class="hidden-list">
						{#each notShown as h (h.source.id + h.id)}
							<li>
								<span class="hc-item-icon" aria-hidden="true"><EyeOff size={16} /></span>
								<span class="named">
									<strong>{h.name}</strong>
									<span class="hc-small">From {h.source.name}. Not shown: {h.reason}.</span>
								</span>
							</li>
						{/each}
					</ul>
				{/if}
				<p class="hc-small">
					<a href={SOURCES_DOCS} target="_blank" rel="noreferrer">How sources work</a>
				</p>
			</details>
		{/if}
	{/if}
</SettingsPage>

<style>
	.chips.sources {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.named {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.from {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: var(--space-1) 0 0;
	}
	.risk {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: var(--space-3) var(--space-4);
		border-radius: var(--r-m);
		background: var(--lit-bg);
		color: var(--lit-ink);
	}
	.risk .hc-small {
		color: inherit;
	}
	.tell {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.tell p,
	.tell h3 {
		margin: 0;
	}
	.can {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.can li,
	.uncontain {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
	}
	.can .sign {
		flex: none;
		width: 34px;
		height: 34px;
		display: grid;
		place-items: center;
		border-radius: var(--r-m);
		background: var(--surface-2);
		color: var(--ink-2);
	}
	.can .open .sign,
	.can .asks .sign {
		background: var(--lit-bg);
		color: var(--lit-ink);
	}
	.what {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}
	.asks-more {
		margin: 0;
		color: var(--alert);
	}
	.uncontain {
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--r-m);
		cursor: pointer;
	}
	.about-sources summary {
		cursor: pointer;
	}
	.hidden-list {
		list-style: none;
		margin: var(--space-3) 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
		gap: var(--space-3);
	}
	.hidden-list li {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border: 1px dashed var(--line);
		border-radius: var(--r-l);
	}
	.needs {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 12px 14px;
		border-radius: 12px;
		background: var(--lit-bg);
		color: var(--lit-ink);
		font-size: 14px;
	}
	.needs.ready {
		background: var(--surface-2);
		color: var(--ink);
	}
	.needs .old {
		color: var(--alert);
		font-weight: 600;
	}
	.needs a {
		color: inherit;
		font-weight: 700;
	}
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
		gap: var(--space-4);
	}
	.grid > .hc-empty {
		grid-column: 1 / -1;
	}
	.tile {
		width: 100%;
		height: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-4);
		color: var(--ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.tile:hover {
		border-color: var(--line-strong);
	}
	.tile:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.tile .top {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-width: 0;
		font-size: var(--text-row);
	}
	/* The usual symbol takes the side of a plugin's own icon, so rows line up. */
	.tile .hc-item-icon {
		width: 52px;
		height: 52px;
	}
	.list .hc-item-icon {
		width: 40px;
		height: 40px;
	}
	.tile .line {
		flex: 1;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.tile .foot {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		margin-top: var(--space-1);
	}
	.tile .grow {
		flex: 1;
	}
	.backrow {
		margin: 0;
	}
	.split {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
		gap: var(--space-4);
		align-items: start;
	}
	.split.one {
		grid-template-columns: minmax(0, 1fr);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.list .hc-pick {
		width: 100%;
		align-items: flex-start;
		background: none;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.list .hc-pick[aria-current='page'] {
		background: var(--surface);
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.who {
		flex: 1 1 200px;
		min-width: 0;
	}
	.who p {
		margin: 0;
	}
	.search {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex: 1 1 220px;
		max-width: 320px;
		height: var(--control);
		padding: 0 var(--space-3);
		border-radius: var(--r-m);
		background: var(--surface);
		border: 1px solid var(--line);
		color: var(--ink-muted);
	}
	.search:focus-within {
		border-color: var(--accent);
	}
	.search input {
		flex: 1;
		min-width: 0;
		border: none;
		background: none;
		outline: none;
		color: var(--ink);
		font: inherit;
		font-size: var(--text-note);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.n {
		opacity: 0.7;
		font-variant-numeric: tabular-nums;
	}
	.pick {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-note);
	}
	.raw {
		margin-top: 6px;
		font-size: var(--text-small);
		font-weight: 500;
		color: var(--ink-muted);
	}
	.raw code {
		display: block;
		margin-top: 4px;
		overflow-wrap: anywhere;
	}
	.hc-notice-text .hc-small {
		display: block;
		font-weight: 500;
	}
	.card {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
	}
	.mono {
		font-family: var(--font-num);
		font-size: var(--text-note);
	}
	.choose {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 10px 12px;
		border: 1px solid var(--line);
		border-radius: 12px;
	}
	.choose legend {
		padding: 0 4px;
		font-weight: 600;
	}
	.radio {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.radio span {
		display: flex;
		flex-direction: column;
	}
	.radio em {
		font-style: normal;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	/* The version already installed: installing it again is the quiet choice. */
	.note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: 10px;
		background: var(--lit-bg);
		color: var(--lit-ink);
		font-weight: 600;
	}
	.note.bad {
		color: var(--alert);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	.quiet a {
		color: var(--accent);
	}
	.another {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
		line-height: 1.45;
	}
</style>
