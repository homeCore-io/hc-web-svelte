<!--
	One of the house's Everywhere views (Lights, Media, Climate, Security,
	Water): every room at once. Drawn by the console's own page, loaded only
	here. On a phone, in any look, its phone form (PhoneEverywhere): the views
	as a segmented control and rows that wrap, as the console's phone has it.
-->
<script lang="ts">
	import type { Component } from 'svelte';
	import { page } from '$app/state';
	import { phone } from '#lib/console/phone/phone.svelte.js';
	import { VIEWS, type ViewId } from '#lib/console/everywhere.js';
	import { heading } from '#lib/heading.svelte.js';
	import PluginSlot from '#lib/pluginUi/PluginSlot.svelte';
	import { pluginUis } from '#lib/pluginUi/uis.svelte.js';

	const view = $derived(page.params.view ?? '');
	// A page a plugin adds under Everywhere (`app.page`): Weather, say. The
	// house's own five keep their names whatever a plugin calls its page.
	const own = $derived(
		pluginUis
			.pages(
				'everywhere',
				VIEWS.map((v) => v.id)
			)
			.find((p) => p.id === view)
	);
	// Not one of the house's own, and the plugins' pages aren't known yet:
	// wait for them before saying there is no such view.
	const waiting = $derived(!VIEWS.some((v) => v.id === view) && !pluginUis.loaded);
	$effect(() => {
		// Its page draws its own title, as the house's views do.
		if (own && !phone.current) return heading.ownTitle();
	});
	let Everywhere = $state<Component<{ view: string }> | null>(null);
	let Phone = $state<Component<{ view: ViewId | string }> | null>(null);
	$effect(() => {
		if (phone.current) {
			if (!Phone)
				void import('#lib/console/phone/PhoneEverywhere.svelte').then((m) => (Phone = m.default));
		} else if (!Everywhere)
			void import('#lib/console/Everywhere.svelte').then((m) => (Everywhere = m.default));
	});
</script>

{#if waiting}
	<p class="quiet">Loading</p>
{:else if phone.current}
	{#if Phone}<Phone {view} />{/if}
{:else if own}
	{#key own.id}
		<div class="own"><PluginSlot pluginId={own.pluginId} ui={own.ui} slot={own.slot} /></div>
	{/key}
{:else if Everywhere}<Everywhere {view} />{/if}

<style>
	.own {
		padding: var(--space-5) var(--space-6) var(--space-8);
	}
	.quiet {
		padding: var(--space-6);
		color: var(--ink-muted);
	}
</style>
