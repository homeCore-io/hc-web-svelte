<!--
	Everywhere on the phone (the PhonePlan board): Lights, Media, Climate,
	Security and Water as a segmented control, each a view of every room at
	once from the console's (everywhere.ts), a row a room, with its
	house-wide action, which asks first.
-->
<script lang="ts">
	import Everywhere from '../Everywhere.svelte';
	import { VIEWS, type ViewId } from '../everywhere.js';
	import PhoneTop from './PhoneTop.svelte';
	import PluginSlot from '#lib/pluginUi/PluginSlot.svelte';
	import { pluginUis } from '#lib/pluginUi/uis.svelte.js';

	let { view }: { view: ViewId | string } = $props();
	// Pages the plugins add under Everywhere (Weather), after the house's own.
	const added = $derived(
		pluginUis.pages(
			'everywhere',
			VIEWS.map((v) => v.id)
		)
	);
	const own = $derived(added.find((p) => p.id === view));
</script>

<PhoneTop title="Everywhere">
	<nav class="seg" aria-label="Everywhere views">
		{#each VIEWS as v (v.id)}
			<a
				href={`/everywhere/${v.id}`}
				class:on={v.id === view}
				aria-current={v.id === view ? 'page' : undefined}
				data-sveltekit-replacestate
				data-sveltekit-noscroll>{v.name}</a
			>
		{/each}
		{#each added as p (p.id)}
			<a
				href={`/everywhere/${p.id}`}
				class:on={p.id === view}
				aria-current={p.id === view ? 'page' : undefined}
				data-sveltekit-replacestate
				data-sveltekit-noscroll>{p.label}</a
			>
		{/each}
	</nav>
</PhoneTop>
{#if own}
	{#key own.id}
		<div class="own"><PluginSlot pluginId={own.pluginId} ui={own.ui} slot={own.slot} /></div>
	{/key}
{:else}
	<Everywhere {view} phone />
{/if}

<style>
	.own {
		padding: var(--space-3) var(--space-3) var(--space-6);
	}
	.seg {
		display: flex;
		overflow-x: auto;
		scrollbar-width: none;
		gap: var(--space-1);
		margin-top: var(--space-3);
		padding: var(--space-1);
		border-radius: var(--radius);
		background: color-mix(in srgb, var(--ink) 5%, transparent);
	}
	.seg a {
		flex: 1 0 auto;
		min-width: 0;
		min-height: 44px;
		display: grid;
		place-items: center;
		padding: 0 var(--space-2);
		border-radius: var(--r-m);
		color: var(--ink-muted);
		font-size: 12.5px;
		font-weight: 600;
		text-decoration: none;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.seg a.on {
		background: var(--ink);
		color: var(--bg);
	}
</style>
