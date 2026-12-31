<!--
	A settings page (design 16): the shared frame, then the page's own parts
	one under another. It draws its own title, so the shell draws none. Two
	widths only: the full frame, or a reading column for a form.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { heading } from '#lib/heading.svelte.js';
	import PageHead, { type PageTab, type StateKind } from './PageHead.svelte';

	let {
		title,
		mark,
		state,
		facts,
		actions,
		tabs = [],
		tab,
		ontab,
		width = 'full',
		children
	}: {
		title: string;
		/** A picture before the title: a plugin's icon. */
		mark?: Snippet;
		state?: { kind: StateKind; word: string };
		facts?: string;
		actions?: Snippet;
		tabs?: PageTab[];
		tab?: string;
		ontab?: (id: string) => void;
		width?: 'full' | 'reading';
		children: Snippet;
	} = $props();

	$effect(() => heading.ownTitle());
</script>

<div class="settings-page" class:reading={width === 'reading'}>
	<PageHead {title} {mark} {state} {facts} {actions} {tabs} {tab} {ontab} />
	{@render children()}
</div>

<style>
	.settings-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		max-width: 1320px;
		padding-top: var(--space-4);
	}
	.settings-page.reading {
		max-width: 760px;
	}
</style>
