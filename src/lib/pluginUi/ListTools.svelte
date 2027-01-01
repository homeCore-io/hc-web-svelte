<!--
	The toolbar over a list of devices: search, a sort, and chips that narrow
	it. One for every plugin's device screen and the app's own (`<hc-list-tools>`,
	listTools.svelte.ts), so they look and answer alike. Drawn inside the
	element's shadow root: everything it needs is here, on the app's tokens.
-->
<svelte:options css="injected" />

<script lang="ts">
	import type { ListState } from './listView.js';

	export interface Chip {
		id: string;
		label: string;
		/** A chip for trouble (not answering, low battery): red, and after the others. */
		bad?: boolean;
	}
	export interface Sort {
		id: string;
		label: string;
	}

	let {
		state: s,
		placeholder = 'Find a device',
		chips = [],
		sorts = [],
		counts = {},
		none = false,
		onchange
	}: {
		state: ListState;
		placeholder?: string;
		chips?: Chip[];
		sorts?: Sort[];
		/** How many rows each chip has; a chip with none is left out. */
		counts?: Record<string, number>;
		/** Nothing matched the last time the list was drawn. */
		none?: boolean;
		onchange: (next: Partial<ListState>) => void;
	} = $props();

	// `All` first, the plugin's kinds, then trouble.
	const shown = $derived(
		[
			{ id: 'all', label: 'All' } as Chip,
			...chips.filter((c) => !c.bad),
			...chips.filter((c) => c.bad)
		].filter((c) => c.id === 'all' || c.id === s.chip || (counts[c.id] ?? 0) > 0)
	);
	const narrowed = $derived(s.q.trim() !== '' || s.chip !== 'all');
</script>

<div class="tools">
	<div class="top">
		<input
			class="find"
			type="search"
			{placeholder}
			aria-label={placeholder}
			value={s.q}
			oninput={(e) => onchange({ q: e.currentTarget.value })}
		/>
		{#if sorts.length > 1}
			<label class="sort">
				<span>Sort</span>
				<select
					value={s.sort}
					onchange={(e) => onchange({ sort: e.currentTarget.value, dir: 'asc' })}
				>
					{#each sorts as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
				</select>
			</label>
			<button
				type="button"
				class="dir"
				aria-pressed={s.dir === 'desc'}
				aria-label="Reverse the order"
				title="Reverse the order"
				onclick={() => onchange({ dir: s.dir === 'desc' ? 'asc' : 'desc' })}
				><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"
					><path
						d={s.dir === 'desc' ? 'M8 13V3M4 7l4-4 4 4' : 'M8 3v10M4 9l4 4 4-4'}
						fill="none"
						stroke="currentColor"
						stroke-width="1.6"
						stroke-linecap="round"
						stroke-linejoin="round"
					/></svg
				></button
			>
		{/if}
		<span class="acts"><svelte:element this={"slot"}></svelte:element></span>
	</div>
	{#if shown.length > 1}
		<div class="chips" role="group" aria-label="Show" data-scroll-x>
			{#each shown as c (c.id)}
				<button
					type="button"
					class="chip"
					class:on={s.chip === c.id}
					class:bad={c.bad}
					aria-pressed={s.chip === c.id}
					onclick={() => onchange({ chip: c.id })}
					>{c.label} <span class="n">{counts[c.id] ?? 0}</span></button
				>
			{/each}
		</div>
	{/if}
	{#if none && narrowed}
		<p class="none" role="status">
			<strong>Nothing matches</strong>
			<button type="button" onclick={() => onchange({ q: '', chip: 'all' })}>Clear</button>
		</p>
	{/if}
</div>

<style>
	.tools {
		display: grid;
		gap: var(--space-3);
		margin-bottom: var(--space-4);
		font-size: var(--text-body);
		color: var(--ink);
	}
	.top {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-3);
	}
	.find,
	select {
		height: var(--control);
		min-width: 0;
		box-sizing: border-box;
		padding: 0 var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line-strong);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-size: var(--text-body);
	}
	.find {
		width: 260px;
	}
	.sort {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.dir {
		display: inline-grid;
		place-items: center;
		width: var(--control);
		height: var(--control);
		margin-left: calc(var(--space-2) * -1);
		padding: 0;
		border-radius: var(--r-m);
		border: 1px solid var(--line-strong);
		background: var(--surface);
		color: var(--ink);
		cursor: pointer;
	}
	.acts {
		display: flex;
		flex: 1;
		justify-content: flex-end;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: var(--control-s);
		padding: 0 var(--space-3);
		border-radius: var(--r-pill);
		border: 1px solid var(--line-strong);
		background: transparent;
		color: var(--ink);
		font: inherit;
		font-size: var(--text-note);
		font-weight: 600;
		white-space: nowrap;
		cursor: pointer;
	}
	.chip .n {
		font-family: var(--font-num);
		font-size: var(--text-small);
		font-weight: 500;
		color: var(--ink-muted);
	}
	.chip.bad,
	.chip.bad .n {
		color: var(--state-bad-ink);
	}
	.chip.on {
		background: var(--ink);
		border-color: var(--ink);
		color: var(--bg);
	}
	.chip.on .n {
		color: var(--bg);
	}
	.find:focus-visible,
	select:focus-visible,
	.dir:focus-visible,
	.chip:focus-visible,
	.none button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.none {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin: 0;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.none strong {
		color: var(--ink);
	}
	.none button {
		padding: 0;
		border: none;
		background: none;
		color: var(--accent);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
	@media (pointer: coarse) {
		.chip {
			min-height: var(--target);
		}
		.find,
		select {
			font-size: max(16px, 1em);
		}
	}
	/* A phone: search across the top, the sort beside it, chips in one row to swipe. */
	@media (max-width: 640px) {
		.find {
			flex: 1 1 100%;
			width: auto;
		}
		.acts {
			justify-content: flex-start;
		}
		.chips {
			flex-wrap: nowrap;
			overflow-x: auto;
			scrollbar-width: none;
		}
	}
</style>
