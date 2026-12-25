<!--
	A QR code of a short address, drawn here with no network (`qr.ts`). Always
	dark on a light plate, whatever the look: a camera needs that contrast.
	Draws nothing when the text is too long for the codes made here; the page
	says the address in words beside it either way.
-->
<script lang="ts">
	import { qrPath } from '#lib/qr.js';

	let { text, label, size = 168 }: { text: string; label: string; size?: number } = $props();
	const code = $derived(qrPath(text));
</script>

{#if code}
	<svg
		class="qr"
		role="img"
		aria-label={label}
		width={size}
		height={size}
		viewBox={`0 0 ${code.side} ${code.side}`}
		shape-rendering="crispEdges"
	>
		<rect class="plate" width={code.side} height={code.side} />
		<path class="ink" d={code.d} />
	</svg>
{/if}

<style>
	.qr {
		flex: none;
		max-width: 100%;
		height: auto;
		border-radius: var(--r-m);
	}
	/* Fixed, not the look's: a code that follows a dark look can't be scanned. */
	.plate {
		fill: white;
	}
	.ink {
		fill: black;
	}
</style>
