<!--
	A room as Home shows it, small: its photo, lit where its lights are, or
	its drawing with the lamps that are on; the room's icon when the household
	chose it plain. For Settings › Rooms' list and the room's own panel.
-->
<script lang="ts">
	import { devices } from '#lib/devices.svelte.js';
	import { household } from '#lib/household.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { commands } from '#lib/commands.svelte.js';
	import type { Room } from '#lib/house.js';
	import RoomIcon from '#lib/components/RoomIcon.svelte';
	import RoomPicture from '#lib/console/RoomPicture.svelte';
	import RoomPhoto from '#lib/console/RoomPhoto.svelte';
	import { anyLit, roomPicture } from '#lib/console/pictures.js';
	import { photoGlow, photoLit, photoSpots } from '#lib/console/photo.js';
	import { roomIn } from '#lib/console/layout.js';
	import { devicesIn } from '#lib/console/room.js';

	let { room, big = false }: { room: Room; big?: boolean } = $props();

	const wants = (id: string) => commands.pending[id]?.want;
	// Exactly what Home's tile works out (homeNow.svelte.ts).
	const lay = $derived(roomIn(household.doc.console?.rooms, room.id));
	const list = $derived(devicesIn(devices.byId, room));
	const lit = $derived(roomPicture(room.name, list, clock.now, wants, lay.links, devices.byId));
	const plain = $derived(lay.picture === 'plain');
	const photo = $derived(lay.picture === 'photo' ? household.photoOf(room.id) : undefined);
	const glow = $derived(
		photo
			? photoGlow(photoSpots(lay.spots, lit.picture, lit.spots), devices.byId, clock.now, wants)
			: []
	);
	const dark = $derived(photo ? !photoLit(glow) : !anyLit(lit.picture, lit.g));
</script>

<span class="thumb" class:big class:plain aria-hidden="true">
	{#if photo}
		<RoomPhoto src={photo.src} focus={photo.focus} {glow} size="tile" shade={false} />
	{:else if !plain}
		<RoomPicture picture={lit.picture} g={lit.g} />
	{:else}
		<RoomIcon name={household.iconOf(room.id)} size={big ? 28 : 18} />
	{/if}
	{#if !plain}<span class="dim" class:off={dark}></span>{/if}
</span>

<style>
	.thumb {
		position: relative;
		flex: none;
		display: grid;
		place-items: center;
		width: 72px;
		height: 44px;
		border-radius: var(--r-s);
		overflow: hidden;
		isolation: isolate;
		/* style-guard: ok Home's tile ground */
		background: #0e1016;
	}
	.thumb.big {
		width: 100%;
		height: 132px;
		border-radius: var(--r-m);
	}
	.thumb.plain {
		background: var(--surface-2);
		color: var(--ink-muted);
	}
	.dim {
		position: absolute;
		inset: 0;
		/* style-guard: ok the wash Home lays over a room with no light on */
		background: #07080b;
		opacity: 0;
		transition: opacity 0.4s;
		pointer-events: none;
	}
	.dim.off {
		opacity: 0.18;
	}
	@media (prefers-reduced-motion: reduce) {
		.dim {
			transition: none;
		}
	}
</style>
