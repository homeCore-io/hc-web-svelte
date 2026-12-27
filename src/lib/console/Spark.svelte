<!--
	One reading over the last 24 hours as a small line (the Everywhere Climate
	tiles), from homeCore's history. It is asked for once, when the tile is
	first drawn; the reading now continues the line, so the house's updates
	never ask again. A read that fails says so and is asked again in a minute.
-->
<script lang="ts">
	import { sparkOf, sparkPoints, type SparkPoint } from './spark.js';

	let {
		deviceId,
		attr,
		current
	}: {
		deviceId: string;
		attr: string;
		/** The reading now, in the attribute's own unit. */
		current?: number;
	} = $props();

	const DAY = 24 * 3600_000;
	const AGAIN_MS = 60_000;
	const W = 200;
	const H = 30;

	let points = $state<SparkPoint[] | null>(null);
	let failed = $state(false);
	let until = $state(Date.now());

	// As plain values: a prop reads through to a view made again on every
	// change in the house, and the read must not be made again with it.
	const askId = $derived(deviceId);
	const askAttr = $derived(attr);

	$effect(() => {
		const id = askId;
		const name = askAttr;
		let gone = false;
		let again: ReturnType<typeof setTimeout> | undefined;
		const read = () => {
			const stop = Date.now();
			const q = new URLSearchParams({
				attribute: name,
				from: new Date(stop - DAY).toISOString(),
				limit: '1000',
				max_points: '60'
			});
			fetch(`/api/v1/devices/${encodeURIComponent(id)}/history?${q}`)
				.then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
				.then((rows: { value: unknown; recorded_at: string }[]) => {
					if (gone) return;
					points = sparkPoints(rows);
					until = stop;
					failed = false;
				})
				.catch(() => {
					if (gone) return;
					failed = true;
					again = setTimeout(read, AGAIN_MS);
				});
		};
		points = null;
		failed = false;
		read();
		return () => {
			gone = true;
			clearTimeout(again);
		};
	});

	const now = $derived(current);
	const spark = $derived(points ? sparkOf(points, until - DAY, until, W, H, now) : null);
</script>

{#if spark}
	<svg class="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
		<path class="area" d={spark.area} />
		<path class="line" d={spark.line} vector-effect="non-scaling-stroke" />
	</svg>
{:else if failed && !points}
	<span class="none" role="status">Its last day couldn't be read. Trying again.</span>
{:else}
	<span class="none" aria-hidden="true"></span>
{/if}

<style>
	.spark {
		display: block;
		width: 100%;
		height: 30px;
	}
	.line {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	.area {
		fill: currentColor;
		opacity: 0.14;
	}
	.none {
		display: block;
		height: 30px;
		font-size: var(--text-label);
		line-height: 30px;
		color: var(--ink-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
