<!--
	Settings › Extensions (13 U9): the UI extensions installed, where each came
	from (the Catalog, a file, or by hand), and the drawings plugins bring, which
	come and go with their plugin. Removing one draws what used its drawings
	as Classic does (U5). New ones come from the Catalog.
-->
<script lang="ts">
	import { bare } from '#lib/bare.js';
	import { onMount } from 'svelte';
	import { session } from '#lib/me.svelte.js';
	import { extensions, fileUrl } from '#lib/extensions.svelte.js';
	import ExtensionPreview from '#lib/components/ExtensionPreview.svelte';
	import { pluginUis } from '#lib/pluginUi/uis.svelte.js';
	import { isRiveSlot } from '#lib/rive/source.js';
	import Shapes from '@lucide/svelte/icons/shapes';
	import Store from '@lucide/svelte/icons/store';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { pluginLabel } from '#lib/inventory.js';

	const mayChange = $derived(session.isAdmin || session.can('plugins:write'));
	onMount(() => {
		pluginUis.ensure();
		void extensions.load();
	});

	const FAMILY: Record<string, string> = {
		climate: 'Thermostats',
		lights: 'Lights',
		switches: 'Switches',
		scenes: 'Scenes',
		doors: 'Doors and locks',
		readings: 'Readings',
		watching: 'Watching',
		media: 'Players'
	};
	const draws = (fams: string[]) => [...new Set(fams.map((f) => FAMILY[f] ?? f))].join(', ');
	const FROM = { catalog: 'From the Catalog', file: 'From a file' } as const;

	const fromPlugins = $derived(
		pluginUis
			.looks('look.drawing')
			.filter(isRiveSlot)
			.map((s) => ({
				id: s.id,
				name: s.slot.label ?? s.slot.element,
				plugin: pluginLabel(s.pluginId),
				draws: draws(s.slot.draws ?? [])
			}))
	);

	const facts = $derived(
		[
			'Drawings and cards the looks can choose; they never command anything',
			extensions.loaded
				? extensions.list.length === 1
					? 'one installed'
					: `${extensions.list.length || 'none'} installed`
				: '',
			fromPlugins.length ? `${fromPlugins.length} from plugins` : ''
		]
			.filter(Boolean)
			.join(' · ')
	);

	let busy = $state<string | null>(null);
	let note = $state<string | null>(null);
	async function drop(id: string, name: string) {
		busy = id;
		note = null;
		const r = await fetch(`/ui/extensions/${encodeURIComponent(id)}`, bare('DELETE'));
		busy = null;
		if (!r.ok) {
			note =
				((await r.json().catch(() => ({}))) as { error?: string }).error ??
				'It couldn’t be removed.';
			return;
		}
		note = `${name} removed. Looks that used it draw those things as Classic does.`;
		await extensions.load();
	}
</script>

<SettingsPage title="Extensions" {facts}>
	{#snippet actions()}
		{#if mayChange}<a class="hc-btn go" href="/settings/plugins/add?kind=extensions"
				><Store size={16} aria-hidden="true" />Open the Catalog</a
			>{/if}
	{/snippet}

	{#if note}<p class="note" role="status">{note}</p>{/if}

	<section class="hc-panel">
		<div class="hc-panel-head">
			<h2 class="hc-eyebrow">Installed</h2>
			{#if extensions.loaded}<span class="hc-small">{extensions.list.length}</span>{/if}
		</div>
		{#if !extensions.loaded}
			<p class="hc-small pad">Loading…</p>
		{:else if extensions.list.length === 0}
			<div class="hc-empty">
				<strong>No extensions yet</strong>
				The Catalog has some; an admin can also add one from a file there. A look picks them in its Drawings.
				{#if mayChange}<a class="hc-btn" href="/settings/plugins/add?kind=extensions"
						>Open the Catalog</a
					>{/if}
			</div>
		{:else}
			<ul class="hc-list">
				{#each extensions.list as x (x.id)}
					<li class="hc-item">
						{#if x.preview}
							<ExtensionPreview src={fileUrl(x, x.preview)} name={x.preview} label={x.name} small />
						{:else}
							<span class="hc-item-icon" aria-hidden="true"><Shapes size={17} /></span>
						{/if}
						<span class="hc-item-body">
							{x.name}
							<span class="hc-small"
								>{draws(x.elements.map((e) => e.draws))} · {x.version} · {x.installed
									? FROM[x.installed.from]
									: 'Copied in by hand'}</span
							>
						</span>
						{#if mayChange}
							<button
								type="button"
								class="hc-btn small"
								disabled={busy === x.id}
								onclick={() => drop(x.id, x.name)}>{busy === x.id ? 'Removing…' : 'Remove'}</button
							>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="hc-panel">
		<div class="hc-panel-head">
			<h2 class="hc-eyebrow">Brought by plugins</h2>
			<span class="hc-small">These come and go with their plugin, and update with it</span>
		</div>
		{#if fromPlugins.length === 0}
			<div class="hc-empty">
				<strong>None of the plugins brings one</strong>
				A plugin that draws its own devices lists its drawings here.
			</div>
		{:else}
			<ul class="hc-list">
				{#each fromPlugins as p (p.id)}
					<li class="hc-item">
						<span class="hc-item-icon" aria-hidden="true"><Shapes size={17} /></span>
						<span class="hc-item-body">
							{p.name}
							<span class="hc-small">{p.draws} · with {p.plugin}</span>
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</SettingsPage>

<style>
	.note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface);
		font-size: var(--text-note);
	}
	.pad {
		margin: 0;
		padding: var(--space-4);
	}
	.hc-item-body {
		display: flex;
		flex-direction: column;
	}
</style>
