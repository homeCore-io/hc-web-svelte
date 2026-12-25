<!--
	Plugins (A4): what connects homeCore to devices — each running or not,
	its devices, its version and any newer one in the registry; what's wrong
	first. Adding one, and the plugin runtimes.
-->
<script lang="ts">
	import { whileShown } from '#lib/refresh.js';
	import { onMount } from 'svelte';
	import { core } from '#lib/core.svelte.js';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Plug from '@lucide/svelte/icons/plug';
	import Plus from '@lucide/svelte/icons/plus';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { session } from '#lib/me.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { live } from '#lib/live.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { kindsBy } from '#lib/pluginKinds.js';
	import {
		heldBy,
		incomingVersion,
		packageOf,
		rowsOf,
		withHeld,
		type PluginRecord,
		type RegistryPlugin
	} from '#lib/plugins.js';
	import { ask } from '#lib/confirm.svelte.js';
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
	const updatable = $derived(rows.filter((r) => r.update && !arriving.has(r.id)));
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
	async function updateEvery() {
		const list = updatable.map((r) => ({
			id: r.id,
			package: packageOf(r.record),
			name: r.name,
			version: r.update!
		}));
		const yes = await ask({
			title: `Update ${list.length} plugins?`,
			body: 'Each is downloaded from the registry, its signature checked, and restarted, one at a time. Their settings stay.',
			lost: updatable.map((r) => `${r.name}${r.version ? ` ${r.version}` : ''} to ${r.update}`),
			go: 'Update all'
		});
		if (!yes) return;
		updating = true;
		said = null;
		const done = await updateAll(list, (i, p) => {
			said = { ok: true, text: `Updating ${i + 1} of ${list.length}: ${p.name}` };
		});
		updating = false;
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
				<a class="hc-btn" href="/settings/plugins/runtimes"
					>Runtimes{runtimes === null ? '' : ` · ${runtimes || 'none'}`}{#if behind.size}<span
							class="hc-state on">{updateWord(behindKind)}</span
						>{/if}</a
				>
			{/if}
			{#if updates > 1 && session.can('plugins:write')}
				<button type="button" class="hc-btn" disabled={updating} onclick={updateEvery}
					>Update all ({updates})</button
				>
			{/if}
			{#if session.isAdmin || session.can('plugins:write')}
				<a class="hc-btn go" href="/settings/plugins/add"
					><Plus size={16} aria-hidden="true" />Add a plugin</a
				>
			{/if}
		{/snippet}

		{#if said}
			<div class="hc-notice" class:bad={!said.ok} role="status">
				<span class="hc-notice-text">{said.text}</span>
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
			<section class="hc-panel">
				{#if shown.length === 0}
					<div class="hc-empty">
						<strong>None like that</strong>
						<button type="button" class="hc-btn small" onclick={() => (chip = 'all')}
							>Show them all</button
						>
					</div>
				{:else}
					<ul class="hc-list" aria-label="Plugins">
						{#each shown as r (r.id)}
							<li>
								<a class="hc-item row" href={href(r.id)}>
									<span class="hc-item-icon" class:trouble={troubled(r)} aria-hidden="true"
										><Plug size={16} strokeWidth={1.9} /></span
									>
									<span class="hc-item-body who">
										<span>{r.name}</span>
										<span class="hc-small what" class:bad={!!r.notice}
											>{r.notice
												? r.notice.message
												: r.what || holds[r.id] || 'No devices yet'}</span
										>
									</span>
									<span class="ver">
										<span>{r.version ?? 'No version'}</span>
										{#if arriving.has(r.id)}<span class="hc-state info"
												>Updating to {arriving.get(r.id)}</span
											>{:else if r.update}<span class="hc-state on">Update to {r.update}</span
											>{:else if behind.has(r.id)}<span class="hc-state on"
												>{updateWord(behind.get(r.id))}</span
											>{/if}
									</span>
									<span class="num hc-small"
										>{r.devices === 1 ? 'One device' : `${r.devices} devices`}</span
									>
									<span class="state">
										<span class={`hc-state ${kindOf(r)}`}>{r.state.word}</span>
										{#if r.state.detail}<span class="hc-small">{r.state.detail}</span>{/if}
									</span>
									<ChevronRight size={18} aria-hidden="true" />
								</a>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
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
	li + li .row {
		border-top: 1px solid var(--card-line);
	}
	li:first-child .row {
		border-top: 0;
	}
	.row {
		flex-wrap: nowrap;
		color: var(--ink);
		text-decoration: none;
	}
	.row:hover {
		background: var(--surface-2);
	}
	.row > :global(svg) {
		flex: none;
		color: var(--ink-muted);
	}
	.who {
		display: flex;
		flex-direction: column;
		flex: 3 1 200px;
	}
	.what {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.what.bad {
		color: var(--state-bad-ink);
	}
	.trouble {
		background: var(--state-bad-bg);
		color: var(--state-bad-ink);
	}
	.ver {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		flex: 1 1 130px;
		min-width: 0;
		font-family: var(--font-num);
		font-size: var(--text-note);
	}
	.ver .hc-state {
		font-family: var(--font);
	}
	.num {
		flex: 0 0 90px;
	}
	.state {
		display: flex;
		flex-direction: column;
		gap: 2px;
		flex: 1 1 150px;
		min-width: 0;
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
	@media (max-width: 760px) {
		.row {
			flex-wrap: wrap;
		}
		.who {
			flex: 1 1 60%;
		}
		.num {
			display: none;
		}
		.ver,
		.state {
			flex: 1 1 40%;
			padding-left: 44px;
		}
		.state {
			padding-left: 0;
		}
	}
</style>
