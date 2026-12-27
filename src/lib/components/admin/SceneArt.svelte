<!--
	A scene drawn (sceneList.ts): the colors it sets as bands, the devices a
	homeCore scene sets as their icons (lit for the ones it turns on), or the
	keypad button a plugin's scene is. Drawing only: the row says the same in words.
-->
<script lang="ts">
	import type { SceneArt } from '#lib/sceneList.js';
	import type { CardSymbol } from '#lib/card.js';
	import Icon from '#lib/components/Icon.svelte';
	import Sparkles from '@lucide/svelte/icons/sparkles';

	let {
		art,
		iconOf,
		active = false
	}: {
		art: SceneArt;
		/** The icon of a device a scene sets; undefined for one that is gone. */
		iconOf: (id: string) => CardSymbol | undefined;
		active?: boolean;
	} = $props();
	const ROOM = 6;
	const sets = $derived(art.kind === 'sets' ? art.sets : []);
	const shown = $derived(sets.length > ROOM ? sets.slice(0, ROOM - 1) : sets);
</script>

<span class="art {art.kind}" class:active aria-hidden="true">
	{#if art.kind === 'palette'}
		{#each art.colors as c, i (i)}<span class="band" style:background={c}></span>{/each}
	{:else if art.kind === 'sets'}
		{#if sets.length === 0}
			<Sparkles size={22} />
		{:else}
			{#each shown as s (s.id)}
				{@const icon = iconOf(s.id)}
				<span class="thing" class:on={s.on === true} class:off={s.on === false} class:gone={!icon}
					>{#if icon}<Icon name={icon} size={18} />{:else}?{/if}</span
				>
			{/each}
			{#if sets.length > shown.length}<span class="thing more">+{sets.length - shown.length}</span
				>{/if}
		{/if}
	{:else}
		<span class="keypad">
			<i></i>
			<i class="pressed">{art.number ?? ''}</i>
			<i></i>
		</span>
	{/if}
</span>

<style>
	.art {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		width: 100%;
		height: 72px;
		box-sizing: border-box;
		overflow: hidden;
		border-radius: var(--r-m);
		background: var(--surface-2);
		color: var(--ink-muted);
	}
	.palette {
		gap: 0;
	}
	.band {
		flex: 1;
		align-self: stretch;
	}
	.thing {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: var(--r-pill);
		background: var(--surface);
		border: 1px solid var(--line);
		color: var(--ink-muted);
		font-size: var(--text-small);
	}
	.thing.on {
		background: var(--state-on-bg);
		border-color: var(--state-on);
		color: var(--state-on);
	}
	.thing.off {
		opacity: 0.6;
	}
	.thing.gone {
		border-style: dashed;
	}
	.thing.more {
		border: 0;
		background: none;
		font-variant-numeric: tabular-nums;
	}
	.keypad {
		display: flex;
		flex-direction: column;
		gap: 3px;
		width: 56px;
		padding: 5px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-s);
		background: var(--surface);
	}
	.keypad i {
		display: grid;
		place-items: center;
		height: 14px;
		border-radius: var(--r-pill);
		background: var(--track-off);
		font-style: normal;
		font-size: var(--text-label);
		font-weight: 700;
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}
	.keypad .pressed {
		background: var(--ink-muted);
		color: var(--surface);
	}
	.active .keypad .pressed {
		background: var(--state-on);
	}
	.active {
		box-shadow: inset 0 0 0 1.5px var(--state-on);
	}
</style>
