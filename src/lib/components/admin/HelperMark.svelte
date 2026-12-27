<!-- A helper's small drawing (markOf in helpers.ts): a timer's ring with what is left, a switch's rocker, a count, or a light. -->
<script lang="ts">
	import type { HelperMark } from '#lib/helpers.js';

	let { mark, size = 36 }: { mark: HelperMark; size?: number } = $props();
	/** The ring's length, for a radius of 15 in a 36 box. */
	const RING = 2 * Math.PI * 15;
</script>

<svg
	class="mark {mark.kind} {mark.kind === 'timer' ? mark.state : ''}"
	class:on={(mark.kind === 'switch' || mark.kind === 'light') && mark.on}
	viewBox="0 0 36 36"
	width={size}
	height={size}
	aria-hidden="true"
>
	{#if mark.kind === 'timer'}
		<circle class="track" cx="18" cy="18" r="15" />
		{#if mark.share > 0}
			<circle
				class="left"
				cx="18"
				cy="18"
				r="15"
				stroke-dasharray={`${mark.share * RING} ${RING}`}
				transform="rotate(-90 18 18)"
			/>
		{/if}
		{#if mark.state === 'finished'}
			<path class="glyph" d="M12 18.5l4 4 8-9" />
		{:else if mark.state === 'paused'}
			<path class="glyph" d="M15 13v10M21 13v10" />
		{:else if mark.state === 'cancelled'}
			<path class="glyph" d="M13.5 13.5l9 9M22.5 13.5l-9 9" />
		{:else if mark.state === 'running'}
			<path class="glyph hand" d="M18 18V10.5" />
			<circle class="pin" cx="18" cy="18" r="1.6" />
		{:else}
			<path class="glyph" d="M18 11v7l4 3" />
		{/if}
	{:else if mark.kind === 'switch'}
		<rect class="track" x="5" y="11" width="26" height="14" rx="7" />
		<circle class="knob" cx={mark.on ? 24 : 12} cy="18" r="5" />
	{:else if mark.kind === 'count'}
		<rect class="track" x="4" y="8" width="28" height="20" rx="5" />
		<text x="18" y="22.5" text-anchor="middle">{mark.text}</text>
	{:else}
		<circle class="track" cx="18" cy="18" r="11" />
		<circle class="knob" cx="18" cy="18" r="5" />
	{/if}
</svg>

<style>
	.mark {
		flex: none;
		fill: none;
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-linejoin: round;
		color: var(--ink-muted);
	}
	.track {
		stroke: var(--track-off);
	}
	.left {
		stroke: var(--ink-muted);
	}
	.glyph {
		stroke: currentColor;
		stroke-width: 2;
	}
	.pin {
		fill: currentColor;
	}
	.running {
		color: var(--state-on);
	}
	.running .left {
		stroke: var(--state-on);
		transition: stroke-dasharray 1s linear;
	}
	.running .hand {
		transform-origin: 18px 18px;
		animation: sweep 4s linear infinite;
	}
	.paused .left {
		stroke: var(--state-on);
		opacity: 0.5;
	}
	.finished {
		color: var(--state-good);
	}
	.finished .track {
		stroke: var(--state-good);
		opacity: 0.5;
	}
	.cancelled .left {
		stroke-dasharray: 2 5;
	}
	.switch .track {
		fill: var(--track-off);
		stroke: none;
	}
	.knob {
		fill: var(--ink-muted);
	}
	.switch.on .track {
		fill: var(--state-on-bg);
		stroke: var(--state-on);
		stroke-width: 1.5;
	}
	.on .knob {
		fill: var(--state-on);
	}
	.light.on .track {
		stroke: var(--state-on);
	}
	text {
		fill: var(--ink);
		stroke: none;
		font-size: 11px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	@keyframes sweep {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.running .hand {
			animation: none;
		}
		.running .left {
			transition: none;
		}
	}
</style>
