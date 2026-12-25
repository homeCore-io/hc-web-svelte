<!--
	Look (D9a, N2, 13 §11): the house's look, its own looks, its theme, and
	the phone bar for anyone who hasn't chosen their own. Each person may
	still choose differently on Me.
-->
<script lang="ts">
	import { household } from '#lib/household.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { BAR_SIZE, PALETTES, houseBar, lookOf, looksOf, paletteOf } from '#lib/layers.js';
	import { BUILT_IN, allLooks } from '#lib/looks/model.js';
	import BarChooser from '#lib/components/BarChooser.svelte';
	import LookPicker from '#lib/components/LookPicker.svelte';
	import LookShelf from '#lib/components/LookShelf.svelte';
	import SettingsPage from '#lib/components/SettingsPage.svelte';

	// The house's looks: built in and its own, not anyone's personal ones.
	const looks = $derived(looksOf(undefined, household.doc));
	const ours = $derived(allLooks(household.doc.looks).slice(BUILT_IN.length));
	const chosen = $derived(lookOf(undefined, household.doc, looks));
	const pickLook = (id: string | undefined) => household.change((d) => ({ ...d, look: id }));

	const current = $derived(paletteOf(undefined, household.doc));
	const bar = $derived(
		houseBar(
			household.doc,
			rooms.list.map((r) => r.id)
		)
	);
	const setBar = (next: string[]) => household.change((d) => ({ ...d, bar: next }));
	const themeName = $derived(PALETTES.find((p) => p.id === current)?.name);
	const facts = $derived(
		[
			'What everyone sees until they choose their own on Me',
			`${chosen.name} look`,
			themeName ? `${themeName} theme` : '',
			ours.length
				? ours.length === 1
					? 'one look of the house’s own'
					: `${ours.length} looks of the house’s own`
				: ''
		]
			.filter(Boolean)
			.join(' · ')
	);
</script>

{#if !session.can('content:write')}
	<p class="quiet">Settings are for people who may change the house.</p>
{:else}
	<SettingsPage title="Look" {facts}>
		{#if household.trouble}
			<div class="hc-notice bad" role="alert">
				<span class="hc-notice-text">{household.trouble}</span>
			</div>
		{/if}
		<section class="hc-panel">
			<div class="hc-panel-head">
				<h2 class="hc-section-title">The house's look</h2>
				<span class="hc-small">How rooms, Home and displays are drawn</span>
			</div>
			<div class="hc-panel-body body">
				<LookPicker label="The house's look" {looks} current={chosen.id} pick={pickLook} />
				<LookShelf
					label="The house's own looks"
					own={ours}
					all={looks}
					{chosen}
					save={(next) => household.change((d) => ({ ...d, looks: next }))}
					pick={pickLook}
					admin={session.isAdmin || session.can('plugins:write')}
					editHref={(id) => `/settings/look/${id}`}
				/>
			</div>
		</section>

		<section class="hc-panel">
			<div class="hc-panel-head">
				<h2 class="hc-section-title" id="palette">The house's theme</h2>
				<span class="hc-small">Its colors, light or dark</span>
			</div>
			<div class="hc-panel-body swatches" role="radiogroup" aria-labelledby="palette">
				{#each PALETTES as p (p.id)}
					<button
						type="button"
						class="hc-choice"
						class:on={current === p.id}
						role="radio"
						aria-checked={current === p.id}
						onclick={() => household.change((d) => ({ ...d, palette: p.id }))}
					>
						<span class="swatch" style:background={p.swatch}></span>
						<strong>{p.name}</strong>
					</button>
				{/each}
			</div>
		</section>

		<section class="hc-panel">
			<div class="hc-panel-head">
				<h2 class="hc-section-title" id="bar">The household's phone bar</h2>
				<span class="hc-small">Up to {BAR_SIZE} places, then More</span>
			</div>
			<div class="hc-panel-body body">
				<BarChooser
					{bar}
					label="The household's phone bar"
					set={setBar}
					pages={household.doc.built ?? []}
				/>
			</div>
		</section>
	</SettingsPage>
{/if}

<style>
	.body {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		max-width: 760px;
	}
	.swatches {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
		gap: var(--space-3);
	}
	.swatches .hc-choice {
		cursor: pointer;
	}
	.swatch {
		height: 44px;
		border-radius: var(--r-s);
		border: 1px solid var(--line);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
</style>
