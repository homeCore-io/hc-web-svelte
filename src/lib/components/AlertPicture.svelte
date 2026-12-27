<!--
	What is open now, drawn above the Alerts list (alertGroups.ts): how many of
	each kind, where they come from, and how long they have been open. A bar is
	a filter: press it and the list shows only those. homeCore keeps no history
	of alerts, so nothing here is about the past.
-->
<script lang="ts">
	import type { AlertPicture, Share } from '#lib/alertGroups.js';

	export type Only = { by: 'kind' | 'source' | 'age'; id: string; label: string } | null;
	let {
		picture,
		only = null,
		onpick
	}: { picture: AlertPicture; only?: Only; onpick: (next: Only) => void } = $props();

	const most = (list: Share[]) => Math.max(1, ...list.map((s) => s.count));
	const pick = (by: NonNullable<Only>['by'], s: Share) =>
		onpick(only?.by === by && only.id === s.id ? null : { by, id: s.id, label: s.label });
	const on = (by: NonNullable<Only>['by'], s: Share) => only?.by === by && only.id === s.id;
	// The longest lists stop at five rows; the rest are one row that says so.
	const top = (list: Share[]) => list.slice(0, 5);
	const rest = (list: Share[]) => list.slice(5).reduce((n, s) => n + s.count, 0);
	// On a phone only the kinds show until asked: three panels would push the list off the screen.
	let more = $state(false);
</script>

{#snippet bars(title: string, by: 'kind' | 'source', list: Share[])}
	<section class="panel" class:extra={by === 'source'}>
		<h2>{title}</h2>
		<ul>
			{#each top(list) as s (s.id)}
				<li>
					<button
						type="button"
						class:on={on(by, s)}
						aria-pressed={on(by, s)}
						onclick={() => pick(by, s)}
					>
						<span class="label">{s.label}</span>
						<span class="track"><i style:width={`${(s.count / most(list)) * 100}%`}></i></span>
						<span class="n">{s.count}</span>
					</button>
				</li>
			{/each}
			{#if rest(list)}
				<li class="rest">and {rest(list)} from {list.length - 5} more</li>
			{/if}
		</ul>
	</section>
{/snippet}

<div class="picture" class:more aria-label="Open alerts at a glance">
	{@render bars('By kind', 'kind', picture.kinds)}
	{@render bars('Where from', 'source', picture.sources)}
	<section class="panel extra">
		<h2>Open for</h2>
		<div class="cols">
			{#each picture.ages as s (s.id)}
				<button
					type="button"
					class="col"
					class:on={on('age', s)}
					aria-pressed={on('age', s)}
					disabled={s.count === 0}
					onclick={() => pick('age', s)}
				>
					<span class="n">{s.count}</span>
					<span class="stem"><i style:height={`${(s.count / most(picture.ages)) * 100}%`}></i></span
					>
					<span class="label">{s.label}</span>
				</button>
			{/each}
		</div>
	</section>
	<button
		type="button"
		class="hc-btn quiet small toggle"
		aria-expanded={more}
		onclick={() => (more = !more)}
		>{more ? 'Show less' : 'Where from, and open for how long'}</button
	>
</div>

<style>
	.picture {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
		gap: var(--space-3);
	}
	.panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--card-line);
		min-width: 0;
	}
	h2 {
		margin: 0;
		font-size: var(--text-small);
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--ink-muted);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	li button {
		width: 100%;
		display: grid;
		grid-template-columns: minmax(0, 1.6fr) minmax(40px, 1fr) auto;
		align-items: center;
		gap: var(--space-2);
		min-height: 30px;
		padding: 2px var(--space-2);
		border: 1px solid transparent;
		border-radius: var(--r-s);
		background: none;
		color: var(--ink);
		font: inherit;
		font-size: var(--text-note);
		text-align: left;
		cursor: pointer;
	}
	@media (pointer: coarse) {
		li button {
			min-height: 40px;
		}
	}
	li button:hover,
	.col:hover:not(:disabled) {
		background: var(--surface-2);
	}
	li button.on,
	.col.on {
		border-color: var(--accent);
		background: var(--surface-2);
	}
	/* A long name takes a second line: three dots would hide what the bar counts. */
	.label {
		overflow-wrap: anywhere;
		line-height: 1.2;
	}
	.track {
		height: 8px;
		border-radius: var(--r-pill);
		background: var(--surface-2);
		overflow: hidden;
	}
	.track i,
	.stem i {
		display: block;
		border-radius: var(--r-pill);
		background: var(--alert);
		transition:
			width 0.3s,
			height 0.3s;
	}
	.track i {
		height: 100%;
	}
	.n {
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.rest {
		padding: 2px var(--space-2);
		font-size: var(--text-small);
		color: var(--ink-muted);
	}
	.cols {
		flex: 1;
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: var(--space-1);
		min-height: 120px;
	}
	.col {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-1);
		padding: var(--space-1) 2px;
		border: 1px solid transparent;
		border-radius: var(--r-s);
		background: none;
		color: var(--ink);
		font: inherit;
		cursor: pointer;
	}
	.col:disabled {
		cursor: default;
		color: var(--ink-muted);
	}
	.stem {
		flex: 1;
		width: 14px;
		min-height: 40px;
		display: flex;
		align-items: flex-end;
		border-radius: var(--r-pill);
		background: var(--surface-2);
		overflow: hidden;
	}
	.stem i {
		width: 100%;
	}
	.col .label {
		white-space: normal;
		text-align: center;
		font-size: var(--text-small);
		color: var(--ink-muted);
		line-height: 1.2;
	}
	.toggle {
		display: none;
		justify-self: start;
	}
	@media (max-width: 640px) {
		.picture:not(.more) .extra {
			display: none;
		}
		.toggle {
			display: inline-flex;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.track i,
		.stem i {
			transition: none;
		}
	}
</style>
