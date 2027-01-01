<!--
	Plugins (A4): what connects homeCore to devices — each running or not,
	its devices, its version and any newer one in the registry; what's wrong
	first. Adding one, and the plugin runtimes.
-->
<script lang="ts">
	import { installWord } from '#lib/installProgress.js';
	import { whileShown } from '#lib/refresh.js';
	import { onMount } from 'svelte';
	import { core } from '#lib/core.svelte.js';
	import ArrowUpCircle from '@lucide/svelte/icons/circle-arrow-up';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Plug from '@lucide/svelte/icons/plug';
	import PluginIcon from '#lib/components/plugins/PluginIcon.svelte';
	import { pluginIconUrls } from '#lib/pluginIcon.js';
	import Plus from '@lucide/svelte/icons/plus';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { session } from '#lib/me.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { live } from '#lib/live.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { kindsBy } from '#lib/pluginKinds.js';
	import { fitDots, glanceBy } from '#lib/pluginGlance.js';
	import { batteryLow, cardFor } from '#lib/card.js';
	import Icon from '#lib/components/Icon.svelte';
	import {
		heldBy,
		incomingVersion,
		packageOf,
		registryOf,
		rowsOf,
		withHeld,
		type PluginRecord,
		type RegistryPlugin
	} from '#lib/plugins.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { containmentMark, installedFrom, isWithdrawn, type CatalogSource } from '#lib/sources.js';
	import { kindName } from '#lib/runtimes.js';
	import {
		loadInterpreters,
		loadPlacements,
		loadRegistry,
		loadRuntimes,
		loadStatus,
		updateAll,
		type Placement
	} from '#lib/pluginAdmin.js';

	let list = $state<PluginRecord[] | null>(null);
	let failed = $state<string | null>(null);
	let registry = $state<RegistryPlugin[]>([]);
	// The sources the Catalog reads (core 0.3.26), to say where a plugin came from.
	let sources = $state<CatalogSource[]>([]);
	/** Whether they have been read: until then no plugin is said to have lost its source. */
	let sourcesRead = $state(false);
	let noRegistry = $state<string | null>(null);
	let runtimes = $state<number | null>(null);
	let placed = $state<Placement[]>([]);
	/**
	 * Plugins on a runtime whose interpreter (Python, Node.js, …) has a newer
	 * patch, applied from the runtime's card: plugin id to the language.
	 */
	let behind = $state(new Map<string, string>());
	const updateWord = (kind?: string) => `${kind ? kindName(kind) : 'Interpreter'} update`;
	/** One language: its name; several: "Interpreter update". */
	const behindKind = $derived(
		new Set(behind.values()).size === 1 ? [...behind.values()][0] : undefined
	);

	async function load() {
		const [res, pl] = await Promise.all([loadStatus(), loadPlacements()]);
		if (pl.ok) placed = pl.data;
		if (!res.ok) return void (failed = res.error);
		failed = null;
		list = res.data;
	}
	// Read again now and then, and on coming back to the tab, so a version
	// published while the page was open shows up without a reload.
	const readRegistry = () =>
		void loadRegistry().then((r) => {
			if (r.ok) {
				registry = r.data.plugins;
				sources = r.data.sources ?? [];
				sourcesRead = true;
				noRegistry = null;
			} else noRegistry = r.error;
		});
	onMount(() => {
		void load();
		readRegistry();
		const regEvery = whileShown(readRegistry, 5 * 60_000);
		if (session.can('plugins:write'))
			void loadRuntimes().then((r) => {
				if (r.ok) runtimes = r.data.runtimes.length;
			});
		if (session.can('plugins:write'))
			void loadInterpreters().then((r) => {
				if (r.ok)
					behind = new Map(
						r.data
							.filter((u) => u.update)
							.flatMap((u) => u.plugins.map((p) => [p, u.kind] as const))
					);
			});
		// Status changes are announced; heartbeats aren't, so read again now and then.
		const stop = live.listen((f) => {
			if ((f as { type: string }).type === 'plugin_status_changed') void load();
		});
		// Often while a runtime is installing an update, so it's seen arriving.
		let last = Date.now();
		const every = whileShown(() => {
			if (arriving.size || Date.now() - last >= 30_000) {
				last = Date.now();
				void load();
			}
		}, 3_000);
		return () => {
			stop();
			every();
			regEvery();
		};
	});

	// The devices homeCore holds for each: the count its own page shows.
	const held = $derived(devices.loaded ? heldBy(Object.values(devices.byId)) : null);
	// With no description from the registry, a row says what it holds.
	const holds = $derived(devices.loaded ? kindsBy(Object.values(devices.byId)) : {});
	// Each plugin's devices as they are now: a dot each, and what is on or wrong.
	const glance = $derived(
		devices.loaded
			? glanceBy(Object.values(devices.byId), (d) => {
					const c = cardFor(d);
					return {
						kind: c.kind,
						name: c.name,
						icon: c.icon,
						tone: c.tone,
						available: c.available,
						low: batteryLow(d)
					};
				})
			: {}
	);
	/** The most dots a card draws; the rest are counted. */
	const DOTS = 48;
	const rows = $derived(
		list ? withHeld(rowsOf(list, registry, clock.now, core.version), held) : []
	);
	const running = $derived(rows.filter((r) => r.state.word === 'Running').length);
	// Versions their runtimes are still installing, by plugin.
	const arriving = $derived(
		new Map(
			(list ?? []).flatMap((p) => {
				const v = incomingVersion(placed, p);
				return v ? [[p.plugin_id, v] as const] : [];
			})
		)
	);
	// Where each of those is, in a few words (core 0.3.23), read every two
	// seconds while any is on its way.
	const arrivingWord = (id: string, name: string) => {
		const p = placed.find((x) => x.plugin_id === id);
		return p ? installWord(name, 'its runtime', p) : undefined;
	};
	$effect(() => {
		if (!arriving.size) return;
		const t = setInterval(() => void load(), 2000);
		return () => clearInterval(t);
	});
	// A plugin from another source is updated on its own page, where what the
	// new version asks for is shown: never in passing.
	const updatable = $derived(
		rows.filter((r) => r.update && !arriving.has(r.id) && !r.record.source)
	);
	const updates = $derived(updatable.length);
	const href = (id: string) => `/settings/plugins/${encodeURIComponent(id)}`;

	// ---- the row's state as a dot and a word, and which rows show ----
	type Row = (typeof rows)[number];
	const kindOf = (r: Row) =>
		r.state.tone === 'good'
			? 'good'
			: r.state.tone === 'bad'
				? 'bad'
				: r.state.word === 'Starting'
					? 'info'
					: 'off';
	const troubled = (r: Row) => r.state.tone === 'bad' || !!r.notice;
	const hasUpdate = (r: Row) => !!r.update || arriving.has(r.id) || behind.has(r.id);
	type Chip = 'all' | 'running' | 'stopped' | 'updates' | 'trouble';
	let chip = $state<Chip>('all');
	const tally = $derived({
		all: rows.length,
		running,
		stopped: rows.length - running,
		updates: rows.filter(hasUpdate).length,
		trouble: rows.filter(troubled).length
	});
	const CHIPS: { id: Chip; label: string }[] = [
		{ id: 'all', label: 'All' },
		{ id: 'running', label: 'Running' },
		{ id: 'stopped', label: 'Not running' },
		{ id: 'updates', label: 'Updates' },
		{ id: 'trouble', label: 'Trouble' }
	];
	const shown = $derived(
		rows.filter((r) =>
			chip === 'running'
				? r.state.word === 'Running'
				: chip === 'stopped'
					? r.state.word !== 'Running'
					: chip === 'updates'
						? hasUpdate(r)
						: chip === 'trouble'
							? troubled(r)
							: true
		)
	);
	const facts = $derived(
		list === null
			? 'What connects homeCore to devices'
			: [
					rows.length === 1 ? 'One plugin' : `${rows.length} plugins`,
					`${running} running`,
					updates ? `${updates} ${updates === 1 ? 'update' : 'updates'}` : ''
				]
					.filter(Boolean)
					.join(' · ')
	);

	// ---- every update at once, one plugin at a time ----
	let updating = $state(false);
	let said = $state<{ ok: boolean; text: string } | null>(null);
	/** While updating: which one is being installed, of how many. */
	let progress = $state<{ at: number; of: number; id: string; name: string } | null>(null);
	/** What the banner names: up to three, then how many more. */
	const updateNames = $derived(
		updatable.length <= 3
			? updatable.map((r) => `${r.name} ${r.update}`).join(', ')
			: `${updatable
					.slice(0, 3)
					.map((r) => r.name)
					.join(', ')} and ${updatable.length - 3} more`
	);
	async function updateEvery() {
		const list = updatable.map((r) => ({
			id: r.id,
			package: packageOf(r.record),
			name: r.name,
			version: r.update!
		}));
		const one = updatable.length === 1 ? updatable[0]!.record : null;
		const yes = await ask({
			icon: one && pluginIconUrls(one, registryOf(one, registry)),
			title:
				list.length === 1
					? `Update ${list[0]!.name} to ${list[0]!.version}?`
					: `Update ${list.length} plugins?`,
			body:
				list.length === 1
					? `It is downloaded from the registry, its signature checked, and ${list[0]!.name} restarts. Its settings stay.`
					: 'Each is downloaded from the registry, its signature checked, and restarted, one at a time. Their settings stay.',
			lost: updatable.map((r) => `${r.name}${r.version ? ` ${r.version}` : ''} to ${r.update}`),
			go: list.length === 1 ? 'Update' : 'Update all'
		});
		if (!yes) return;
		updating = true;
		said = null;
		const done = await updateAll(list, (i, p) => {
			progress = { at: i + 1, of: list.length, id: p.id, name: p.name };
		});
		updating = false;
		progress = null;
		const failed = done.filter((d) => d.error);
		const sent = done.filter((d) => d.placed).length;
		const ok = done.length - failed.length - sent;
		said = {
			ok: failed.length === 0,
			text: [
				ok ? `${ok} updated.` : '',
				sent
					? `${sent} ${sent === 1 ? 'is' : 'are'} going to ${sent === 1 ? 'its runtime' : 'their runtimes'}, which install${sent === 1 ? 's it' : ' them'} within a minute or so.`
					: '',
				...failed.map((d) => `${d.plugin.name} didn’t update: ${d.error}`)
			]
				.filter(Boolean)
				.join(' ')
		};
		await load();
	}
</script>

{#if !(session.isAdmin || session.can('plugins:read'))}
	<p class="quiet">Plugins are for the house’s admins.</p>
{:else}
	<SettingsPage title="Plugins" {facts}>
		{#snippet actions()}
			{#if session.can('plugins:write')}
				{#if session.isAdmin && sources.length}
					<a class="hc-btn" href="/settings/plugins/sources"
						>Sources{sources.length > 1 ? ` · ${sources.length}` : ''}</a
					>
				{/if}
				<a class="hc-btn" href="/settings/plugins/runtimes"
					>Runtimes{runtimes === null ? '' : ` · ${runtimes || 'none'}`}{#if behind.size}<span
							class="hc-state on">{updateWord(behindKind)}</span
						>{/if}</a
				>
			{/if}
			{#if session.isAdmin || session.can('plugins:write')}
				<a class="hc-btn go" href="/settings/plugins/add"
					><Plus size={16} aria-hidden="true" />Add a plugin</a
				>
			{/if}
		{/snippet}

		{#if progress}
			<div class="upd busy" role="status" aria-live="polite">
				<span class="spin" aria-hidden="true"><LoaderCircle size={22} /></span>
				<span class="upd-text">
					<strong>Updating {progress.name}</strong>
					<span class="hc-small"
						>{progress.of === 1
							? 'Downloading, checking its signature and restarting it'
							: `${progress.at} of ${progress.of}. Each is downloaded, checked and restarted in turn`}</span
					>
				</span>
				<span
					class="bar"
					role="progressbar"
					aria-label="Updates done"
					aria-valuemin="0"
					aria-valuemax={progress.of}
					aria-valuenow={progress.at - 1}
					><i style:width={`${((progress.at - 0.5) / progress.of) * 100}%`}></i></span
				>
			</div>
		{:else if said}
			<div class="upd" class:done={said.ok} class:bad={!said.ok} role="status">
				{#if said.ok}<CircleCheck size={22} aria-hidden="true" />{:else}<TriangleAlert
						size={22}
						aria-hidden="true"
					/>{/if}
				<span class="upd-text"><strong>{said.text}</strong></span>
				<button type="button" class="hc-btn small" onclick={() => (said = null)}>OK</button>
			</div>
		{/if}
		{#if updates > 0 && !progress}
			<div class="upd ready" role="status">
				<ArrowUpCircle size={22} aria-hidden="true" />
				<span class="upd-text">
					<strong>{updates === 1 ? 'An update is ready' : `${updates} updates are ready`}</strong>
					<span class="hc-small">{updateNames}</span>
				</span>
				{#if session.can('plugins:write')}
					<button type="button" class="hc-btn go" disabled={updating} onclick={updateEvery}
						>{updates === 1 ? 'Update' : `Update all (${updates})`}</button
					>
				{/if}
			</div>
		{/if}
		{#if noRegistry}
			<div class="hc-notice" role="status">
				<TriangleAlert size={18} aria-hidden="true" />
				<span class="hc-notice-text"
					>The plugin registry could not be reached
					<span class="hc-small"
						>Installed plugins keep working. Updates and new plugins show once it answers.</span
					>
					<details class="raw">
						<summary>What homeCore said</summary>
						<code>{noRegistry}</code>
					</details>
				</span>
				<button type="button" class="hc-btn small" onclick={readRegistry}>Try again</button>
			</div>
		{/if}
		{#if failed}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{failed}</span></div>
		{:else if list === null}
			<p class="quiet">Loading…</p>
		{:else if rows.length === 0}
			<section class="hc-panel">
				<div class="hc-empty">
					<strong>No plugins yet</strong>
					Add one to connect homeCore to your devices.
					{#if session.isAdmin || session.can('plugins:write')}
						<a class="hc-btn go" href="/settings/plugins/add"
							><Plus size={16} aria-hidden="true" />Add a plugin</a
						>
					{/if}
				</div>
			</section>
		{:else}
			<div class="hc-toolbar" role="group" aria-label="Show">
				{#each CHIPS as c (c.id)}
					{#if c.id === 'all' || c.id === 'running' || tally[c.id] > 0}
						<button
							type="button"
							class="hc-chip"
							class:on={chip === c.id}
							aria-pressed={chip === c.id}
							onclick={() => (chip = c.id)}>{c.label} <span class="n">{tally[c.id]}</span></button
						>
					{/if}
				{/each}
			</div>
			{#if shown.length === 0}
				<section class="hc-panel">
					<div class="hc-empty">
						<strong>None like that</strong>
						<button type="button" class="hc-btn small" onclick={() => (chip = 'all')}
							>Show them all</button
						>
					</div>
				</section>
			{:else}
				<ul class="cards" aria-label="Plugins">
					{#each shown as r (r.id)}
						{@const g = glance[r.id]}
						{@const fit = fitDots(g?.dots ?? [], DOTS)}
						<li>
							<a
								class="card"
								class:trouble={troubled(r)}
								class:idle={kindOf(r) === 'off'}
								class:updating={progress?.id === r.id || arriving.has(r.id)}
								class:ready={!!r.update && !arriving.has(r.id) && progress?.id !== r.id}
								href={href(r.id)}
							>
								<span class="top">
									<PluginIcon
										icon={pluginIconUrls(r.record, registryOf(r.record, registry))}
										size={60}
									>
										<span class={`mark ${kindOf(r)}`} aria-hidden="true">
											{#if g?.icon}<Icon name={g.icon} size={28} />{:else}<Plug
													size={28}
													strokeWidth={1.8}
												/>{/if}
										</span>
									</PluginIcon>
									<span class="who">
										<span class="name">{r.name}</span>
										<span class="ver">{r.version ?? 'No version'}</span>
									</span>
									<span class="state">
										<span class={`hc-state ${kindOf(r)}`}>{r.state.word}</span>
										{#if r.state.detail}<span class="hc-small">{r.state.detail}</span>{/if}
									</span>
								</span>
								{#if installedFrom(r.record, sourcesRead ? sources : null) || r.record.runtime || containmentMark(r.record) || isWithdrawn(r.record)}
									{@const from = installedFrom(r.record, sourcesRead ? sources : null)}
									{@const kept = containmentMark(r.record)}
									{@const on = r.record.runtime}
									<span class="tags">
										{#if from}<span class={`hc-state tag ${from.tone}`}>{from.word}</span>{/if}
										{#if on}<span
												class="hc-state tag off"
												title={`Runs on ${on.name}, a ${kindName(on.kind)} runtime`}
												>{on.name || `${kindName(on.kind)} runtime`}</span
											>{/if}
										{#if kept}<span class={`hc-state tag ${kept.tone}`}>{kept.word}</span>{/if}
										{#if isWithdrawn(r.record)}<span class="hc-state tag bad">Withdrawn</span>{/if}
									</span>
								{/if}
								<span class="hc-small what" class:bad={!!r.notice}
									>{r.notice ? r.notice.message : r.what || holds[r.id] || 'No devices yet'}</span
								>
								{#if fit.shown.length}
									<span class="dots" aria-hidden="true">
										{#each fit.shown as d (d.id)}<i class={d.tone} title={d.name}></i>{/each}
										{#if fit.more}<span class="more">+{fit.more}</span>{/if}
									</span>
								{/if}
								<span class="foot">
									<span class="hc-small count"
										>{r.devices === 0
											? 'No devices'
											: r.devices === 1
												? 'One device'
												: `${r.devices} devices`}{g && g.total ? ` · ${g.words}` : ''}</span
									>
									{#if progress?.id === r.id}<span class="hc-state on now"
											><span class="spin" aria-hidden="true"><LoaderCircle size={14} /></span
											>Updating now</span
										>{:else if arriving.has(r.id)}<span class="hc-state on now"
											><span class="spin" aria-hidden="true"><LoaderCircle size={14} /></span
											>Updating to {arriving.get(r.id)}{arrivingWord(r.id, r.name)
												? ` · ${arrivingWord(r.id, r.name)}`
												: ''}</span
										>{:else if r.update}<span class="hc-state on">Update to {r.update}</span
										>{:else if behind.has(r.id)}<span class="hc-state on"
											>{updateWord(behind.get(r.id))}</span
										>{/if}
									<ChevronRight size={18} aria-hidden="true" />
								</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}

		{#if behind.size}
			<p class="hc-small">
				Update all covers plugin versions only. A {behindKind ? kindName(behindKind) : 'language'}
				update restarts every plugin on that version in a runtime, so it's applied from
				<a href="/settings/plugins/runtimes">the runtime's card</a>, one runtime at a time.
			</p>
		{/if}
	</SettingsPage>
{/if}

<style>
	.n {
		opacity: 0.7;
		font-variant-numeric: tabular-nums;
	}
	.cards {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
		gap: var(--space-3);
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		height: 100%;
		box-sizing: border-box;
		padding: var(--space-4);
		border: 1px solid var(--card-line);
		border-radius: var(--r-l);
		background: var(--surface);
		color: var(--ink);
		text-decoration: none;
	}
	.card:hover {
		border-color: var(--line-strong);
		background: var(--surface-2);
	}
	.card.trouble {
		border-color: var(--state-bad);
	}
	.card.ready {
		border-color: var(--state-on);
	}
	.card.updating {
		border-color: var(--state-on);
		box-shadow: 0 0 0 2px var(--state-on-bg);
	}
	.now {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
	}
	/* The spinner stands where the state's dot would. */
	.now::before {
		display: none;
	}
	/* The update banner: lit, because it asks for something or is doing it. */
	.upd {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--r-l);
		border: 1px solid var(--state-on);
		background: var(--state-on-bg);
		color: var(--ink);
	}
	.upd > :global(svg:first-child),
	.upd > .spin {
		flex: none;
		color: var(--state-on-ink);
	}
	.upd.done {
		border-color: var(--state-good);
		background: var(--state-good-bg);
	}
	.upd.done > :global(svg:first-child) {
		color: var(--state-good);
	}
	.upd.bad {
		border-color: var(--alert-line);
		background: var(--state-bad-bg);
	}
	.upd.bad > :global(svg:first-child) {
		color: var(--state-bad-ink);
	}
	.upd-text {
		flex: 1 1 260px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: var(--text-body);
		line-height: 20px;
	}
	.upd-text .hc-small {
		color: var(--ink);
		opacity: 0.85;
		overflow-wrap: anywhere;
	}
	.bar {
		flex: 1 1 100%;
		height: 6px;
		border-radius: var(--r-pill, 999px);
		background: var(--surface-2);
		overflow: hidden;
	}
	.bar i {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--state-on);
		transition: width 400ms ease;
	}
	.spin {
		display: inline-flex;
		animation: upd-spin 900ms linear infinite;
	}
	@keyframes upd-spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.spin {
			animation: none;
		}
		.bar i {
			transition: none;
		}
	}
	.card.idle .mark,
	.card.idle .dots {
		opacity: 0.55;
	}
	.top {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-width: 0;
	}
	.mark {
		flex: none;
		display: grid;
		place-items: center;
		/* The side of the plugin's own icon (PluginIcon), so cards line up. */
		width: 60px;
		height: 60px;
		border-radius: var(--r-m);
		background: var(--surface-2);
		color: var(--ink-muted);
	}
	.mark.good {
		background: var(--state-good-bg);
		color: var(--state-good-ink);
	}
	.mark.bad {
		background: var(--state-bad-bg);
		color: var(--state-bad-ink);
	}
	.who {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-width: 0;
	}
	.name {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.ver {
		font-family: var(--font-num);
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.state {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 2px;
		flex: none;
		max-width: 50%;
		text-align: right;
	}
	.what {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	.what.bad {
		color: var(--state-bad-ink);
	}
	.dots {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		margin-top: auto;
		padding-top: var(--space-1);
	}
	.dots i {
		width: 12px;
		height: 12px;
		border-radius: var(--r-pill);
		background: var(--track-off);
	}
	.dots i.on {
		background: var(--state-on);
	}
	.dots i.neutral {
		background: var(--ink-muted);
		opacity: 0.55;
	}
	.dots i.alert {
		background: var(--state-bad);
	}
	.dots i.gone {
		background: none;
		box-shadow: inset 0 0 0 1.5px var(--state-bad);
	}
	.more {
		font-size: var(--text-small);
		color: var(--ink-muted);
		font-variant-numeric: tabular-nums;
	}
	.foot {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
	}
	.card:not(:has(.dots)) .foot {
		margin-top: auto;
	}
	.foot .count {
		flex: 1 1 auto;
		min-width: 0;
	}
	.foot > :global(svg) {
		flex: none;
		color: var(--ink-muted);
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
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
</style>
