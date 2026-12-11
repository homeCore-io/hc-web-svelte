<!--
	Plugins (A4): what connects homeCore to devices — each running or not,
	its devices, its version and any newer one in the registry; what's wrong
	first. Adding one, and the plugin runtimes.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { core } from '#lib/core.svelte.js';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { session } from '#lib/me.svelte.js';
	import { wide } from '#lib/wide.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { live } from '#lib/live.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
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
	onMount(() => {
		void load();
		// Read again now and then, and on coming back to the tab, so a version
		// published while the page was open shows up without a reload.
		const readRegistry = () =>
			void loadRegistry().then((r) =>
				r.ok ? (registry = r.data.plugins) : (noRegistry = r.error)
			);
		readRegistry();
		const regEvery = setInterval(readRegistry, 5 * 60_000);
		const onShow = () => document.visibilityState === 'visible' && readRegistry();
		document.addEventListener('visibilitychange', onShow);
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
		const every = setInterval(() => {
			if (arriving.size || Date.now() - last >= 30_000) {
				last = Date.now();
				void load();
			}
		}, 3_000);
		return () => {
			stop();
			clearInterval(every);
			clearInterval(regEvery);
			document.removeEventListener('visibilitychange', onShow);
		};
	});

	// The devices homeCore holds for each: the count its own page shows.
	const held = $derived(devices.loaded ? heldBy(Object.values(devices.byId)) : null);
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
			said = { ok: true, text: `Updating ${i + 1} of ${list.length}: ${p.name}…` };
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
	<div class="page">
		<div class="tools">
			<span class="sum">
				{running} running{updates ? ` · ${updates} ${updates === 1 ? 'update' : 'updates'}` : ''}
			</span>
			{#if session.can('plugins:write')}
				<a class="plain" href="/settings/plugins/runtimes"
					>Plugin runtimes{runtimes === null ? '' : ` · ${runtimes || 'none'}`}{#if behind.size}
						· <span class="tag">{updateWord(behindKind)}</span>{/if}</a
				>
			{/if}
			{#if updates > 1 && session.can('plugins:write')}
				<button type="button" class="go" disabled={updating} onclick={updateEvery}
					>Update all ({updates})</button
				>
			{/if}
			{#if session.isAdmin || session.can('plugins:write')}
				<a class="go" href="/settings/plugins/add">Catalog</a>
			{/if}
		</div>

		{#if said}
			<p class="said" class:bad={!said.ok} role="status">{said.text}</p>
		{/if}
		{#if failed}
			<p class="note bad" role="alert">{failed}</p>
		{:else if list === null}
			<p class="quiet">Loading…</p>
		{:else if rows.length === 0}
			<p class="quiet">No plugins yet. Add one to connect homeCore to your devices.</p>
		{:else if wide.current}
			<div class="table" role="table" aria-label="Plugins">
				<div class="row head" role="row">
					<span role="columnheader">Plugin</span>
					<span role="columnheader">Version</span>
					<span role="columnheader">Devices</span>
					<span role="columnheader">Running</span>
				</div>
				{#each rows as r (r.id)}
					<a class="row" role="row" href={href(r.id)}>
						<span role="cell" class="who">
							<strong>{r.name}</strong>
							<span class="what">{r.notice ? r.notice.message : r.what || r.id}</span>
						</span>
						<span role="cell" class="ver">
							{r.version ?? '—'}
							{#if arriving.has(r.id)}<span class="upd coming"
									>Updating to {arriving.get(r.id)}…</span
								>{:else if r.update}<span class="upd">Update to {r.update}</span
								>{:else if behind.has(r.id)}<span class="upd">{updateWord(behind.get(r.id))}</span
								>{/if}
						</span>
						<span role="cell" class="num">{r.devices}</span>
						<span role="cell" class="state {r.state.tone}"
							><b>{r.state.word}</b> {r.state.detail}</span
						>
					</a>
				{/each}
			</div>
		{:else}
			<ul class="list">
				{#each rows as r (r.id)}
					<li>
						<a href={href(r.id)}>
							<span class="text">
								<strong>{r.name}</strong>
								<span class="sub {r.state.tone}"
									>{r.state.word} · {r.devices} devices{r.version ? ` · ${r.version}` : ''}</span
								>
								{#if r.notice}<span class="sub bad">{r.notice.message}</span>{/if}
							</span>
							{#if arriving.has(r.id)}<span class="upd coming">Updating…</span
								>{:else if r.update}<span class="upd">Update</span>{:else if behind.has(r.id)}<span
									class="upd">{updateWord(behind.get(r.id))}</span
								>{/if}
							<ChevronRight size={18} aria-hidden="true" />
						</a>
					</li>
				{/each}
			</ul>
		{/if}

		{#if behind.size}
			<p class="quiet">
				Update all covers plugin versions only. A {behindKind ? kindName(behindKind) : 'language'}
				update restarts every plugin on that version in a runtime, so it's applied from
				<a href="/settings/plugins/runtimes">the runtime's card</a>, one runtime at a time.
			</p>
		{/if}
		{#if noRegistry}
			<p class="quiet">The registry: {noRegistry}</p>
		{/if}
	</div>
{/if}

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.sum {
		flex: 1;
		color: var(--ink-muted);
	}
	.plain,
	.go {
		height: 36px;
		padding: 0 14px;
		border-radius: 18px;
		display: inline-flex;
		align-items: center;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		font-weight: 700;
		font-size: 13px;
		text-decoration: none;
	}
	.go {
		border: none;
		background: var(--accent);
		color: var(--accent-ink);
	}
	button.go {
		font: inherit;
		font-weight: 700;
		font-size: 13px;
		cursor: pointer;
	}
	button.go:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.tag {
		display: inline-flex;
		align-items: center;
		height: 22px;
		margin-left: 6px;
		padding: 0 8px;
		border-radius: 11px;
		background: var(--lit-bg);
		color: var(--lit-ink);
		font-size: 12px;
	}
	.said {
		margin: 0;
		font-weight: 600;
	}
	.said.bad {
		color: var(--alert);
	}
	.table {
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--card-line);
		overflow: hidden;
	}
	.row {
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(0, 1.1fr) 80px minmax(0, 1.3fr);
		align-items: center;
		gap: var(--space-3);
		padding: 10px var(--space-4);
		color: var(--ink);
		text-decoration: none;
	}
	.row + .row {
		border-top: 1px solid var(--line);
	}
	a.row:hover {
		background: color-mix(in srgb, var(--surface-2) 40%, var(--surface));
	}
	.head {
		font-size: 12px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--ink-muted);
	}
	.who {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.what {
		color: var(--ink-muted);
		font-size: 13px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ver {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-family: var(--font-num);
		font-size: 13px;
	}
	.upd.coming {
		background: var(--surface-2);
		color: var(--ink-muted);
	}
	.upd {
		align-self: flex-start;
		padding: 2px 8px;
		border-radius: 10px;
		background: var(--lit-bg);
		color: var(--lit-ink);
		font-family: var(--font);
		font-size: 12px;
		font-weight: 700;
	}
	.num {
		font-family: var(--font-num);
	}
	.state {
		font-size: 13px;
		color: var(--ink-muted);
	}
	.state b {
		color: var(--ink);
	}
	/* Running reads the same here as on the plugin's own page. */
	.state.good b {
		color: light-dark(#2f6b3a, #8fd19e);
	}
	.state.bad b,
	.sub.bad,
	.bad {
		color: var(--alert);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--card-line);
		overflow: hidden;
	}
	.list li + li {
		border-top: 1px solid var(--line);
	}
	.list a {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 58px;
		padding: 8px var(--space-3) 8px var(--space-4);
		color: var(--ink);
		text-decoration: none;
	}
	.list :global(svg) {
		color: var(--ink-muted);
		flex: none;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.sub {
		font-size: 13px;
		color: var(--ink-muted);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: 13px;
	}
	.note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: 10px;
		background: var(--alert-bg);
		font-weight: 600;
	}
</style>
