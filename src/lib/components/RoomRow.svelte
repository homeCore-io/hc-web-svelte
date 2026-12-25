<!--
	A room on Home (C5): its name, a one-line summary, and "All off" while
	anything in it is on. The row opens the room; "All off" is a control of its
	own (D2).
-->
<script lang="ts">
	import { houseNow } from '#lib/houseNow.svelte.js';
	import { devices as house } from '#lib/devices.svelte.js';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import type { CardView } from '#lib/card.js';
	import { allOffTargets, roomSummary } from '#lib/summary.js';
	import { allOff } from '#lib/allOff.js';
	import type { CoreDevice } from '#lib/devices.js';
	import Icon from './Icon.svelte';
	import RoomIcon from './RoomIcon.svelte';

	let {
		href,
		name,
		icon,
		cards,
		devices,
		temperature
	}: {
		href: string;
		name: string;
		/** The room's icon, as the household chose it (D10). */
		icon?: string;
		cards: CardView[];
		devices: CoreDevice[];
		/** The room's temperature, as its box says it: "68°". */
		temperature?: string;
	} = $props();

	const summary = $derived(
		roomSummary(cards, temperature, houseNow.lightIds, houseNow.playingIds, house.byId)
	);
	const targets = $derived(allOffTargets(cards, house.byId));
	const alert = $derived(cards.some((c) => c.alarm === 'wet'));

	const off = () => allOff(targets, devices);
</script>

<div class="room" class:alert>
	<a {href} class="cover" aria-label={`Open ${name}`}></a>
	<span class="icon"
		>{#if alert}<Icon name="alert" />{:else}<RoomIcon name={icon} />{/if}</span
	>
	<span class="text">
		<span class="name">{name}</span>
		<span class="summary">{summary}</span>
	</span>
	{#if targets.length > 0}
		<button class="off" onclick={off}>All off</button>
	{/if}
	<ChevronRight size={18} aria-hidden="true" class="chev" />
</div>

<style>
	.room {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 64px;
		box-sizing: border-box;
		padding: 10px 10px 10px var(--space-3);
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--card-line);
		box-shadow: var(--shadow);
	}
	.cover {
		position: absolute;
		inset: 0;
		border-radius: var(--radius);
		z-index: 1;
	}
	.icon {
		width: 40px;
		height: 40px;
		flex: none;
		border-radius: var(--radius-chip);
		background: var(--surface-2);
		color: var(--ink-muted);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.alert {
		background: var(--alert-bg);
		border-color: var(--alert-line);
	}
	.alert .icon {
		background: var(--alert);
		color: var(--alert-ink);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.name {
		font-size: var(--text-row);
		font-weight: 600;
	}
	.summary {
		font-size: var(--text-note);
		color: var(--ink-muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.alert .summary {
		color: var(--alert);
		font-weight: 600;
	}
	.off {
		position: relative;
		z-index: 2;
		height: 36px;
		padding: 0 var(--space-3);
		border-radius: 18px;
		border: 1px solid var(--line);
		background: var(--surface-2);
		font-size: var(--text-note);
		font-weight: 600;
		flex: none;
	}
	.room :global(.chev) {
		color: var(--ink-muted);
		flex: none;
	}
</style>
