<!--
	A device's state, drawn, for an Everywhere tile: a door shut or swung
	open, a padlock closed or with its shackle lifted, an eye for something
	else watched, a drop with a tick when dry and over a puddle when it finds
	water; dashed when the device is offline. It takes its color from the tile.
-->
<script lang="ts">
	let {
		kind,
		ok = true,
		away = false
	}: {
		kind: 'door' | 'lock' | 'watch' | 'drop';
		/** Shut, locked, at rest or dry. */
		ok?: boolean;
		/** Offline: drawn at rest, dashed, since how it is isn't known. */
		away?: boolean;
	} = $props();
	const rest = $derived(ok || away);
</script>

<svg
	class="art"
	class:off={!rest}
	class:away
	viewBox="0 0 40 40"
	width="40"
	height="40"
	aria-hidden="true"
>
	{#if kind === 'door'}
		<path class="frame" d="M9 36V5h22v31" />
		<path d="M5 36h30" />
		{#if rest}
			<rect class="leaf" x="12" y="8" width="16" height="28" />
			<circle class="dot" cx="24.5" cy="22.5" r="1.4" />
		{:else}
			<path class="leaf swung" d="M12 8l11 4v24l-11-2z" />
			<circle class="dot" cx="20" cy="23.5" r="1.4" />
		{/if}
	{:else if kind === 'lock'}
		<rect class="leaf" x="9" y="18" width="22" height="17" rx="4" />
		{#if rest}
			<path d="M14 18v-5a6 6 0 0 1 12 0v5" />
		{:else}
			<path d="M14 18v-7a6 6 0 0 1 11.6-2.2" />
		{/if}
		<path d="M20 25v4" />
	{:else if kind === 'watch'}
		<path class="leaf" d="M4 20s6-10 16-10 16 10 16 10-6 10-16 10S4 20 4 20z" />
		<circle cx="20" cy="20" r="4.5" />
	{:else}
		<path class="leaf" d="M20 4s-10 11.5-10 18.5a10 10 0 0 0 20 0C30 15.5 20 4 20 4z" />
		{#if rest}
			<path d="M15.5 22.5l3.200 3.200 5.800-6.200" />
		{:else}
			<path class="ripple" d="M6 36.5q3.500-2.500 7 0t7 0 7 0 7 0" />
		{/if}
	{/if}
</svg>

<style>
	.art {
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.frame {
		opacity: 0.55;
	}
	.leaf {
		fill: color-mix(in srgb, currentColor 16%, transparent);
	}
	.off .leaf {
		fill: color-mix(in srgb, currentColor 34%, transparent);
	}
	.away {
		stroke-dasharray: 3 3.5;
		opacity: 0.75;
	}
	.dot {
		fill: currentColor;
		stroke: none;
	}
	.ripple {
		animation: ripple 1.6s ease-in-out infinite;
	}
	@keyframes ripple {
		50% {
			transform: translateX(2px);
			opacity: 0.5;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ripple {
			animation: none;
		}
	}
</style>
