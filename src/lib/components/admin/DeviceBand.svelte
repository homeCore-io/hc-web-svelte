<!--
	Settings › Devices, at a glance: what the house is made of by kind and by
	plugin, each a bar whose parts filter the list, and how many answer and
	how many batteries are low. Counts follow the list's own filters.
-->
<script lang="ts">
	import type { Segment } from '#lib/inventory.js';

	let {
		byKind,
		byPlugin,
		total,
		offline,
		battery,
		kind = '',
		plugin = '',
		filter = 'all',
		onkind,
		onplugin,
		onshow
	}: {
		byKind: Segment[];
		byPlugin: Segment[];
		total: number;
		offline: number;
		battery: number;
		/** The kind and plugin the list is narrowed to now, to mark them. */
		kind?: string;
		plugin?: string;
		filter?: string;
		onkind: (label: string) => void;
		onplugin: (id: string) => void;
		onshow: (filter: 'offline' | 'battery') => void;
	} = $props();

	const answering = $derived(total - offline);
	// The ring's arc: how much of the house answers.
	const R = 22;
	const AROUND = 2 * Math.PI * R;
	const arc = $derived(total ? (answering / total) * AROUND : 0);
</script>

{#snippet bar(title: string, parts: Segment[], chosen: string, pick: (id: string) => void)}
	<div class="split">
		<span class="hc-eyebrow">{title}</span>
		<div class="bar" role="group" aria-label={title}>
			{#each parts as p, i (p.label)}
				{#if p.id}
					<button
						type="button"
						class={`seg s${i}`}
						class:chosen={chosen === p.id}
						style:flex-grow={p.count}
						aria-pressed={chosen === p.id}
						aria-label={`${p.label}: ${p.count}`}
						title={`${p.label}: ${p.count}`}
						onclick={() => pick(chosen === p.id ? '' : p.id)}
					></button>
				{:else}
					<span class="seg rest" style:flex-grow={p.count} title={`${p.label}: ${p.count}`}></span>
				{/if}
			{/each}
		</div>
		<ul class="legend">
			{#each parts as p, i (p.label)}
				<li>
					{#if p.id}
						<button
							type="button"
							class:chosen={chosen === p.id}
							onclick={() => pick(chosen === p.id ? '' : p.id)}
							><i class={`s${i}`}></i>{p.label} <b>{p.count}</b></button
						>
					{:else}
						<span><i class="rest"></i>{p.label} <b>{p.count}</b></span>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
{/snippet}

<section class="band" aria-label="Devices at a glance">
	<div class="in">
		{@render bar('By kind', byKind, kind, onkind)}
		{@render bar('By plugin', byPlugin, plugin, onplugin)}
		<div class="figs">
			<button
				type="button"
				class="fig"
				class:bad={offline > 0}
				class:chosen={filter === 'offline'}
				disabled={offline === 0}
				onclick={() => onshow('offline')}
			>
				<svg viewBox="0 0 56 56" width="56" height="56" aria-hidden="true">
					<circle class="track" cx="28" cy="28" r={R} />
					<circle
						class="arc"
						cx="28"
						cy="28"
						r={R}
						stroke-dasharray={`${arc} ${AROUND}`}
						transform="rotate(-90 28 28)"
					/>
				</svg>
				<span class="words">
					<span class="hc-eyebrow">Answering</span>
					<b>{answering} of {total}</b>
					<span class="hc-small">{offline ? `${offline} offline` : 'None offline'}</span>
				</span>
			</button>
			<button
				type="button"
				class="fig"
				class:bad={battery > 0}
				class:chosen={filter === 'battery'}
				disabled={battery === 0}
				onclick={() => onshow('battery')}
			>
				<svg viewBox="0 0 56 56" width="56" height="56" aria-hidden="true">
					<rect class="cell" x="10" y="18" width="32" height="20" rx="4" />
					<rect class="nub" x="43" y="24" width="4" height="8" rx="1.5" />
					<rect class="juice" x="13" y="21" width={battery ? 7 : 26} height="14" rx="2" />
				</svg>
				<span class="words">
					<span class="hc-eyebrow">Batteries</span>
					<b>{battery ? `${battery} low` : 'Good'}</b>
					<span class="hc-small">{battery ? 'Show them' : 'None low'}</span>
				</span>
			</button>
		</div>
	</div>
</section>

<style>
	/* The band is the container; its grid is inside, so it can follow the band's width. */
	.in {
		display: grid;
		grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 1fr);
		gap: var(--space-4);
	}
	.band {
		padding: var(--space-4);
		border: 1px solid var(--card-line);
		border-radius: var(--r-l);
		background: var(--surface);
		container-type: inline-size;
	}
	.split {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
	}
	.bar {
		display: flex;
		gap: 2px;
		height: 22px;
		border-radius: var(--r-s);
		overflow: hidden;
	}
	.seg {
		all: unset;
		flex: 1 1 0;
		min-width: 4px;
		box-sizing: border-box;
		cursor: pointer;
	}
	span.seg {
		cursor: default;
	}
	.seg:hover,
	.seg.chosen {
		box-shadow: inset 0 0 0 2px var(--ink);
	}
	.seg:focus-visible {
		box-shadow: inset 0 0 0 2px var(--accent);
	}
	.s0 {
		background: var(--state-info);
	}
	.s1 {
		background: var(--state-on);
	}
	.s2 {
		background: var(--state-good);
	}
	.s3 {
		background: var(--state-media);
	}
	.s4 {
		background: var(--ink-3);
	}
	.s5 {
		background: var(--ink-muted);
	}
	.s6 {
		background: var(--cool);
	}
	.rest {
		background: var(--track-off);
	}
	.legend {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 2px var(--space-3);
		font-size: var(--text-small);
		color: var(--ink-muted);
	}
	.legend button,
	.legend span {
		all: unset;
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		padding: 2px 0;
	}
	.legend button {
		cursor: pointer;
	}
	.legend button:hover,
	.legend button.chosen {
		color: var(--ink);
		text-decoration: underline;
	}
	.legend button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
		border-radius: var(--r-s);
	}
	.legend i {
		width: 10px;
		height: 10px;
		border-radius: var(--r-pill);
	}
	.legend b {
		color: var(--ink);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.figs {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
	}
	.fig {
		all: unset;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--card-line);
		border-radius: var(--r-m);
		background: var(--surface-2);
		cursor: pointer;
		min-width: 0;
	}
	.fig:disabled {
		cursor: default;
	}
	.fig:not(:disabled):hover,
	.fig.chosen {
		border-color: var(--line-strong);
	}
	.fig:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.words {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.words b {
		font-size: var(--text-body);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.fig.bad .hc-small {
		color: var(--state-bad-ink);
	}
	svg {
		flex: none;
		fill: none;
	}
	.track {
		stroke: var(--track-off);
		stroke-width: 6;
	}
	.arc {
		stroke: var(--state-good);
		stroke-width: 6;
		stroke-linecap: round;
		transition: stroke-dasharray 0.4s;
	}
	.fig.bad .track {
		stroke: var(--state-bad);
	}
	.cell {
		stroke: var(--ink-muted);
		stroke-width: 2;
	}
	.nub {
		fill: var(--ink-muted);
	}
	.juice {
		fill: var(--state-good);
	}
	.fig.bad .juice {
		fill: var(--state-bad);
	}
	@container (max-width: 820px) {
		.in {
			grid-template-columns: minmax(0, 1fr);
		}
		.figs {
			flex-direction: row;
			flex-wrap: wrap;
		}
		.fig {
			flex: 1 1 200px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.arc {
			transition: none;
		}
	}
</style>
