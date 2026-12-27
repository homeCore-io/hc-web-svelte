<!--
	A display drawn small: a tablet with the pages it carries as its tabs, lit
	when it is in use now and dark when not. Drawing only: the words beside it
	say the same.
-->
<script lang="ts">
	import { tabsShown } from '#lib/display.js';

	let {
		tabs,
		lit = false,
		known = true
	}: { tabs: { key: string; label: string }[]; lit?: boolean; known?: boolean } = $props();
	const fit = $derived(tabsShown(tabs, 4));
</script>

<span class="tablet" class:lit aria-hidden="true">
	<span class="screen">
		<span class="tabs">
			{#if known}
				{#each fit.shown as t, i (t.key)}<span class="tab" class:first={i === 0}>{t.label}</span
					>{/each}
				{#if fit.more}<span class="tab more">+{fit.more}</span>{/if}
			{:else}
				<span class="tab ghost"></span><span class="tab ghost"></span>
			{/if}
		</span>
		<span class="body"><i></i><i></i><i></i><i></i><i></i><i></i></span>
	</span>
	<span class="cam"></span>
</span>

<style>
	.tablet {
		position: relative;
		flex: none;
		display: block;
		width: 200px;
		max-width: 100%;
		aspect-ratio: 16 / 10;
		padding: 7px;
		box-sizing: border-box;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-m);
		background: var(--surface-2);
	}
	.cam {
		position: absolute;
		top: 2px;
		left: 50%;
		width: 3px;
		height: 3px;
		border-radius: var(--r-pill);
		background: var(--line-strong);
	}
	.screen {
		display: flex;
		flex-direction: column;
		gap: 5px;
		height: 100%;
		padding: 6px;
		box-sizing: border-box;
		border-radius: var(--r-s, 6px);
		background: var(--track-off);
		overflow: hidden;
		opacity: 0.6;
	}
	.lit .screen {
		background: var(--state-on-bg);
		box-shadow: inset 0 0 0 1px var(--state-on);
		opacity: 1;
	}
	.tabs {
		display: flex;
		gap: 3px;
		min-width: 0;
	}
	.tab {
		flex: 0 1 auto;
		min-width: 0;
		padding: 1px 5px;
		border-radius: var(--r-pill);
		background: var(--surface);
		color: var(--ink-muted);
		/* style-guard: ok a label inside a small drawing, said in words beside it */
		font-size: 9px;
		line-height: 1.5;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.tab.first {
		color: var(--ink);
		font-weight: 700;
	}
	.lit .tab.first {
		background: var(--state-on);
		color: var(--surface);
	}
	.tab.more {
		flex: none;
	}
	.tab.ghost {
		width: 28px;
		height: 13px;
	}
	.body {
		flex: 1;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-auto-rows: 1fr;
		gap: 4px;
		min-height: 0;
	}
	.body i {
		border-radius: var(--r-s);
		background: var(--surface);
		opacity: 0.7;
	}
	.lit .body i:nth-child(2),
	.lit .body i:nth-child(4) {
		background: var(--state-on);
		opacity: 0.45;
	}
</style>
