<!--
	A plugin's own icon, on a neutral rounded tile: the picture its author
	shipped, served by homeCore (`pluginIconUrls`). Always an `<img>`, never
	inline, so the file can do nothing here. In a dark theme the dark one
	shows when the plugin has one; a plugin with only the usual one keeps a
	light tile there, so a dark drawing stays visible. With no icon, or one
	that doesn't load, the usual symbol shows instead (`children`, else a
	plug).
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
	<span class="tile" class:solo={!shown.dark} style:--side={`${size}px`} aria-hidden="true">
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
		padding: calc(var(--side) * 0.14);
		border-radius: var(--r-m);
		background: var(--surface-2);
		color: var(--ink-muted);
		overflow: hidden;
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
		:global(:root:not([data-theme='light'])) .tile.solo {
			background: color-mix(in srgb, var(--ink) 88%, var(--surface-2));
		}
	}
	:global(:root[data-theme='dark']) .dark {
		display: block;
	}
	:global(:root[data-theme='dark']) .light.both {
		display: none;
	}
	:global(:root[data-theme='dark']) .tile.solo {
		background: color-mix(in srgb, var(--ink) 88%, var(--surface-2));
	}
</style>
