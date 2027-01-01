<!--
	A plugin's own icon: the picture its author shipped, served by homeCore
	(`pluginIconUrls`). Always an `<img>`, never inline, so the file can do
	nothing here. It is the first thing people look for, so it is drawn large:
	the picture fills all but a thin rim of the tile.

	A plugin with one icon gets a white plate with a hairline, in every theme:
	a maker's mark is drawn for white, and stays as its maker drew it. A plugin
	that also ships one for dark themes drew for both grounds: its pictures sit
	on the theme's own tile, the dark one in a dark theme. With no icon, or one
	that doesn't load, the usual symbol shows instead (`children`, else a plug).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import Plug from '@lucide/svelte/icons/plug';
	import { iconShown, type IconUrls } from '#lib/pluginIcon.js';

	let {
		icon,
		size = 44,
		children
	}: {
		icon: IconUrls | null | undefined;
		/** The tile's side, in px. */
		size?: number;
		/** What shows when there is no icon. */
		children?: Snippet;
	} = $props();

	const failed = new SvelteSet<string>();
	const shown = $derived(iconShown(icon, failed));
</script>

{#if shown}
	<span class="tile" class:plate={!shown.dark} style:--side={`${size}px`} aria-hidden="true">
		<img
			class="light"
			class:both={!!shown.dark}
			src={shown.light}
			alt=""
			loading="lazy"
			decoding="async"
			draggable="false"
			onerror={() => failed.add(shown.light)}
		/>
		{#if shown.dark}
			{@const dark = shown.dark}
			<img
				class="dark"
				src={dark}
				alt=""
				loading="lazy"
				decoding="async"
				draggable="false"
				onerror={() => failed.add(dark)}
			/>
		{/if}
	</span>
{:else if children}
	{@render children()}
{:else}
	<span class="tile plain" style:--side={`${size}px`} aria-hidden="true">
		<Plug size={Math.round(size / 2)} strokeWidth={1.8} />
	</span>
{/if}

<style>
	.tile {
		flex: none;
		display: grid;
		place-items: center;
		box-sizing: border-box;
		width: var(--side);
		height: var(--side);
		/* A thin rim: the picture is drawn at 0.86 of the tile's side. */
		padding: calc(var(--side) * 0.07);
		border-radius: var(--r-m);
		background: var(--surface-2);
		color: var(--ink-muted);
		overflow: hidden;
	}
	/* One icon: white under it in every theme, with a hairline so the plate
	   has an edge on a white card. */
	.tile.plate {
		/* style-guard: ok a maker's mark is drawn for white, whatever the theme */
		background: #fff;
		/* style-guard: ok the white plate's own edge, the same in every theme */
		box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.1);
	}
	.tile.plain {
		padding: 0;
	}
	img {
		grid-area: 1 / 1;
		width: 100%;
		height: 100%;
		object-fit: contain;
		user-select: none;
	}
	.dark {
		display: none;
	}
	/* Dark: the device's, unless the person chose light; or their own choice
	   (which the Console look also sets). */
	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .dark {
			display: block;
		}
		:global(:root:not([data-theme='light'])) .light.both {
			display: none;
		}
	}
	:global(:root[data-theme='dark']) .dark {
		display: block;
	}
	:global(:root[data-theme='dark']) .light.both {
		display: none;
	}
</style>
