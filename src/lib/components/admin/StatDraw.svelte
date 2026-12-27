<!-- The small drawing under a figure: pips, a meter, a line, or a bar in parts (statDraw.ts). -->
<script lang="ts">
	import type { Draw } from '#lib/statDraw.js';

	let { draw }: { draw: Draw } = $props();
</script>

{#if draw.kind === 'pips'}
	{#if draw.pips.length}
		<span class="pips" aria-hidden="true">
			{#each draw.pips as p (p.key)}<i class={p.tone} title={p.title}></i>{/each}
		</span>
	{/if}
{:else if draw.kind === 'meter'}
	<span class="meter" class:bad={draw.bad} aria-hidden="true"
		><i style:width={`${draw.share * 100}%`}></i></span
	>
{:else if draw.kind === 'spark'}
	{#if draw.points}
		<svg class="spark" viewBox="0 0 120 24" preserveAspectRatio="none" aria-hidden="true"
			><polyline points={draw.points} /></svg
		>
	{/if}
{:else}
	<span class="parts" aria-hidden="true">
		{#each draw.parts as p (p.tone)}<i class={p.tone} style:flex-grow={p.share} title={p.label}
			></i>{/each}
	</span>
{/if}

<style>
	.pips {
		display: flex;
		flex-wrap: wrap;
		gap: 3px;
		margin-block: 2px;
	}
	.pips i {
		width: 8px;
		height: 14px;
		border-radius: var(--r-pill);
		background: var(--track-off);
	}
	.pips .good {
		background: var(--state-good);
	}
	.pips .bad {
		background: var(--state-bad);
	}
	.pips .warn {
		background: var(--state-on);
	}
	.pips .info {
		background: var(--state-info);
	}
	.meter,
	.parts {
		display: flex;
		height: 6px;
		border-radius: var(--r-pill);
		background: var(--track-off);
		overflow: hidden;
		margin-block: 4px;
	}
	.meter i {
		border-radius: var(--r-pill);
		background: var(--state-good);
		transition: width 0.4s;
	}
	.meter.bad {
		background: var(--state-bad-bg);
		box-shadow: inset 0 0 0 1px var(--state-bad);
	}
	.meter.bad i {
		background: var(--state-bad);
	}
	.parts {
		gap: 1px;
		background: none;
	}
	.parts i {
		flex: 1 1 0;
		min-width: 2px;
	}
	.parts .history {
		background: var(--state-info);
	}
	.parts .state {
		background: var(--state-media);
	}
	.parts .backups {
		background: var(--state-on);
	}
	.parts .other {
		background: var(--ink-3);
	}
	.parts .free {
		background: var(--track-off);
	}
	.spark {
		width: 100%;
		max-width: 160px;
		height: 24px;
	}
	.spark polyline {
		fill: none;
		stroke: var(--state-info);
		stroke-width: 1.5;
		vector-effect: non-scaling-stroke;
	}
	@media (prefers-reduced-motion: reduce) {
		.meter i {
			transition: none;
		}
	}
</style>
