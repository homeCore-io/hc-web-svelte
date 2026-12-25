<!--
	A picture on a page (14 §6), from the pictures library (design 15): filling
	its place or shown whole. A video shows its first frame here (P6).
-->
<script lang="ts">
	import { kindOptions } from '#lib/kindOptions.svelte.js';
	import type { KindProps } from '#lib/kinds.js';
	import { PICTURE_BUILT_IN } from '#lib/options.js';
	import { isLibrary, isVideo, sized } from '#lib/pictures.svelte.js';

	let { card, page, label, options }: KindProps<'picture'> = $props();
	const o = $derived(options ?? kindOptions.of(page, 'picture', card.ref, PICTURE_BUILT_IN));
	// Only the app's own pictures: never an address someone typed.
	const src = $derived(isLibrary(o.src) ? sized(o.src, isVideo(o.src) ? 'poster' : 'screen') : '');
	const caption = $derived(String(o.caption ?? '').trim());
	const fit = $derived(o.fit === 'contain' ? 'contain' : 'cover');
</script>

<figure class="picture" aria-label={label ?? (caption || 'Picture')}>
	{#if src}
		<img {src} alt={caption} style:object-fit={fit} loading="lazy" decoding="async" />
	{:else}
		<p class="quiet">No picture yet. Choose one in its settings.</p>
	{/if}
	{#if caption && src}<figcaption>{caption}</figcaption>{/if}
</figure>

<style>
	.picture {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 96px;
		height: 100%;
		margin: 0;
		overflow: hidden;
		border: 1px solid var(--card-line);
		border-radius: var(--feel-card-radius, var(--radius));
		background: var(--surface);
	}
	img {
		flex: 1;
		width: 100%;
		min-height: 0;
		display: block;
	}
	figcaption {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		padding: 18px var(--space-3) var(--space-2);
		background: linear-gradient(transparent, rgba(0, 0, 0, 0.6));
		color: #fff;
		font-size: var(--text-note);
		font-weight: 600;
	}
	.quiet {
		margin: auto;
		padding: var(--space-3);
		color: var(--ink-muted);
		text-align: center;
		font-size: var(--text-note);
	}
</style>
