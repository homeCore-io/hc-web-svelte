<!--
	Changing one of the house's own looks (13 §11): the look editor, for
	people who may edit the house's pages. Classic and Lit aren't changed;
	they are copied first.
-->
<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { household } from '#lib/household.svelte.js';
	import { personal } from '#lib/personal.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { look } from '#lib/look.svelte.js';
	import { looksOf, paletteOf } from '#lib/layers.js';
	import { BUILT_IN, allLooks, type Look } from '#lib/looks/model.js';
	import LookEditor from '#lib/components/looks/LookEditor.svelte';
	import { heading } from '#lib/heading.svelte.js';
	import SettingsPage from '#lib/components/SettingsPage.svelte';

	const id = $derived(page.params.id ?? '');
	const all = $derived(looksOf(undefined, household.doc));
	const mine = $derived(
		allLooks(household.doc.looks)
			.slice(BUILT_IN.length)
			.find((l) => l.id === id)
	);
	$effect(() => heading.show(null, { href: '/settings/look', label: 'Look' }));
	// The theme on screen before the editor shows the look's.
	const palette = paletteOf(personal.doc, household.doc, look.def);

	async function save(next: Look): Promise<string | null> {
		await household.change((d) => ({
			...d,
			looks: (d.looks ?? []).map((l) => ((l as { id?: unknown })?.id === next.id ? next : l))
		}));
		return household.trouble;
	}
</script>

{#if !session.can('content:write')}
	<p class="quiet">Settings are for people who may change the house.</p>
{:else}
	<SettingsPage
		title={mine?.name ?? 'Look'}
		facts="One of the house's own looks. Classic and Lit aren't changed; they are copied first."
	>
		{#if !household.loaded}
			<p class="quiet" role="status">Loading…</p>
		{:else if !mine}
			<section class="hc-panel">
				<div class="hc-empty">
					<strong>This look isn’t one of the house’s own</strong>
					It may have been deleted, or it is a built-in look.
					<a class="hc-btn" href="/settings/look">Back to Look</a>
				</div>
			</section>
		{:else}
			{#key mine.id}
				<LookEditor
					initial={mine}
					{all}
					{palette}
					admin={session.isAdmin || session.can('plugins:write')}
					{save}
					back={() => goto('/settings/look')}
				/>
			{/key}
		{/if}
	</SettingsPage>
{/if}

<style>
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
</style>
