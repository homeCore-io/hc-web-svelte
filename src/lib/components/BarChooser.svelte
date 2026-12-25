<!--
	Choosing a phone bar (N2): up to four places, in order, then More. Used on
	Me for a person's own bar and in Settings for the household's.
-->
<script lang="ts">
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import X from '@lucide/svelte/icons/x';
	import { BAR_CHOICES, BAR_SIZE, nudgeFavourite } from '#lib/layers.js';
	import { rooms } from '#lib/rooms.svelte.js';

	let {
		bar,
		label,
		set,
		pages = []
	}: {
		bar: string[];
		label: string;
		set: (next: string[]) => void;
		/** Pages it may hold (G30): the house's, and on Me the person's own. */
		pages?: { id: string; name: string }[];
	} = $props();

	const NAMES: Record<string, string> = {
		home: 'Home',
		pages: 'Pages',
		scenes: 'Scenes',
		alerts: 'Alerts',
		search: 'Search'
	};
	const nameOf = (d: string) =>
		d.startsWith('room:')
			? (rooms.list.find((r) => `room:${r.id}` === d)?.name ?? 'Room')
			: d.startsWith('page:')
				? (pages.find((p) => `page:${p.id}` === d)?.name ?? 'Page')
				: NAMES[d]!;
	const addable = $derived([
		...BAR_CHOICES.filter((d) => !bar.includes(d)),
		...rooms.list.map((r) => `room:${r.id}`).filter((d) => !bar.includes(d)),
		...pages.map((p) => `page:${p.id}`).filter((d) => !bar.includes(d))
	]);
</script>

<ol class="hc-list bar" aria-label={label}>
	{#each bar as d, i (d)}
		<li class="hc-item">
			<span class="hc-item-body"><strong>{nameOf(d)}</strong></span>
			<button
				class="hc-btn icon quiet small"
				aria-label={`Move ${nameOf(d)} left`}
				disabled={i === 0}
				onclick={() => set(nudgeFavourite(bar, d, -1))}><ArrowUp size={16} /></button
			>
			<button
				class="hc-btn icon quiet small"
				aria-label={`Move ${nameOf(d)} right`}
				disabled={i === bar.length - 1}
				onclick={() => set(nudgeFavourite(bar, d, 1))}><ArrowDown size={16} /></button
			>
			<button
				class="hc-btn icon quiet small"
				aria-label={`Take ${nameOf(d)} off the bar`}
				disabled={bar.length === 1}
				onclick={() => set(bar.filter((x) => x !== d))}><X size={16} /></button
			>
		</li>
	{/each}
	<li class="hc-item more"><span class="hc-item-body hc-small">More</span></li>
</ol>
{#if bar.length < BAR_SIZE}
	<label class="hc-field add">
		<span class="hc-label">Add a place</span>
		<select
			class="hc-select"
			value=""
			onchange={(e) => {
				const v = e.currentTarget.value;
				if (v) set([...bar, v]);
				e.currentTarget.value = '';
			}}
		>
			<option value="" disabled>Choose a place</option>
			{#each addable as d (d)}<option value={d}>{nameOf(d)}</option>{/each}
		</select>
	</label>
{/if}

<style>
	.bar {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: var(--r-m);
	}
	.bar :global(.hc-btn:disabled) {
		opacity: 0.3;
	}
	.add {
		margin-top: var(--space-3);
		max-width: 320px;
	}
</style>
