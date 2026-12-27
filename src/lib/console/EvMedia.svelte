<!--
	Everywhere › Media (the Everywhere board): every player in the house,
	room by room, screens before speakers as each room's Media tab has them.
	Each is a card: its picture (what's playing, else the player itself drawn,
	a screen or a speaker), what it's playing, and its volume (a slider where it
	reports a level, as a Sonos does; − and + where it only steps, as a Roku
	does) and play or pause. "Pause everything" asks first.
-->
<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Pause from '@lucide/svelte/icons/pause';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import { commands } from '#lib/commands.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { cardFor } from '#lib/card.js';
	import type { CoreDevice } from '#lib/devices.js';
	import EvHead from './EvHead.svelte';
	import Level from './Level.svelte';
	import {
		artistOf,
		hueOf,
		playerKind,
		playerName,
		remoteKeys,
		stepCmd,
		transportOf,
		volumeCmd,
		volumeOf
	} from './media.js';
	import { brandOf } from './room.js';
	import { send } from './send.js';
	import { playerRows, playingNow, silentRooms, type Place } from './everywhere.js';
	import { playNow } from '#lib/playing.js';

	let { places }: { places: Place[] } = $props();

	const rows = $derived(playerRows(places));
	const playing = $derived(playingNow(rows, commands.pending));
	const silent = $derived(silentRooms(places));
	const may = $derived(session.mayUse);
	const want = (d: CoreDevice) => commands.pending[d.device_id]?.want;
	const waiting = (d: CoreDevice) => commands.pending[d.device_id] !== undefined;

	const summary = $derived(
		rows.length === 0
			? 'Nothing in the house plays yet'
			: playing.length === 0
				? 'Nothing playing'
				: `${playing.length} playing · ${rows.length - playing.length} not playing`
	);

	const players = $derived(rows.map((r) => r.device));

	/**
	 * What a player has on, and how it is, as every place counts it
	 * (playing.ts): the header's count is the rows that say Playing.
	 */
	function nowOf(d: CoreDevice): { what: string; state: string; on: boolean } {
		const n = playNow(d, players, want(d));
		const on = n.state === 'playing';
		switch (n.state) {
			case 'offline':
				return { what: 'It isn’t answering', state: 'Offline', on };
			case 'off':
				return { what: 'Standing by', state: 'Off', on };
			case 'grouped': {
				const lead = players.find((x) => x.device_id === n.lead);
				return { what: `With ${lead ? playerName(lead) : 'its group'}`, state: 'Grouped', on };
			}
		}
		if (n.screen)
			return {
				what: n.what ?? `The ${brandOf(d.plugin_id)} home screen`,
				state: on ? 'Playing' : n.state === 'open' ? 'Open' : 'Idle',
				on
			};
		if (!n.what) return { what: 'Nothing queued', state: 'Idle', on };
		const artist = artistOf(d);
		return {
			what: artist ? `${n.what} · ${artist}` : n.what,
			state: on ? 'Playing' : 'Paused',
			on
		};
	}
	// A picture that would not load gives way to the drawing, until the player has another.
	let broken = $state<Record<string, string>>({});
	const artOf = (d: CoreDevice) => {
		const art = d.available ? cardFor(d, clock.now).art : undefined;
		return art && broken[d.device_id] !== art ? art : undefined;
	};

	/** Play or pause: the player's own, else its remote's Play key. */
	const toggleOf = (d: CoreDevice) => transportOf(d, want(d)).toggle ?? remoteKeys(d).play?.cmd;

	// A player that reports no level (a Roku) only steps: each row counts its
	// presses since the page opened, as its own remote would feel.
	let pressed = $state<Record<string, number>>({});
	function step(d: CoreDevice, by: 1 | -1) {
		void send(d, stepCmd(d, by, want(d)));
		if (!volumeOf(d, want(d)).level)
			pressed = { ...pressed, [d.device_id]: (pressed[d.device_id] ?? 0) + by };
	}
	const stepWord = (d: CoreDevice) => {
		const by = pressed[d.device_id] ?? 0;
		return by > 0 ? `Up ${by}` : by < 0 ? `Down ${-by}` : 'Steps only';
	};

	async function pauseAll() {
		const now = playing.filter((r) => toggleOf(r.device) !== undefined);
		if (now.length === 0) return;
		const yes = await ask({
			title: 'Pause everything?',
			body:
				now.length === 1
					? `${playerName(now[0]!.device)} pauses.`
					: `All ${now.length} players playing now pause.`,
			go: 'Pause',
			stay: 'Not now'
		});
		if (!yes) return;
		for (const r of now) void send(r.device, toggleOf(r.device));
	}
</script>

<EvHead title="Media" {summary} glow="#8c64ff">
	<button type="button" class="hbtn" disabled={!may || playing.length === 0} onclick={pauseAll}
		>Pause everything</button
	>
</EvHead>

<section class="evlist" aria-label="Playing in every room">
	{#if rows.length === 0}
		<p class="quiet">No room has a player yet.</p>
	{/if}
	<div class="cards">
		{#each rows as r (r.device.device_id)}
			{@const d = r.device}
			{@const n = nowOf(d)}
			{@const art = artOf(d)}
			{@const vol = volumeOf(d, want(d))}
			{@const toggle = toggleOf(d)}
			{@const screen = playerKind(d) === 'screen'}
			<div
				class="pcard"
				class:on={n.on}
				class:away={!d.available}
				style:--tint={`hsl(${hueOf(d.device_id)} 70% 62%)`}
			>
				<span class="art" class:screen aria-hidden="true">
					{#if art}
						<img src={art} alt="" onerror={() => (broken = { ...broken, [d.device_id]: art })} />
					{:else if screen}
						<svg viewBox="0 0 64 64">
							<rect class="body" x="8" y="14" width="48" height="30" rx="3" />
							<path d="M24 52h16M32 44v8" />
							{#if n.on}<path class="mark" d="M28 23v12l10-6z" />{/if}
						</svg>
					{:else}
						<svg viewBox="0 0 64 64">
							<rect class="body" x="18" y="8" width="28" height="48" rx="5" />
							<circle cx="32" cy="21" r="4" />
							<circle class="cone" cx="32" cy="40" r="8.5" />
							<circle class="mark" cx="32" cy="40" r="2.2" />
						</svg>
					{/if}
					{#if n.on}<span class="eq"><i></i><i></i><i></i></span>{/if}
				</span>
				<div class="who">
					{#if r.place.room}
						<a class="evname" href={`/rooms/${r.place.room.id}?tab=media`}
							><b>{playerName(d, r.place.name)}</b><small
								>{r.place.name} · {brandOf(d.plugin_id)}</small
							></a
						>
					{:else}
						<div class="evname">
							<b>{playerName(d)}</b><small>{r.place.name} · {brandOf(d.plugin_id)}</small>
						</div>
					{/if}
					<div class="evname what">
						<b>{n.what}</b><small class:playing={n.on}
							>{commands.notes[d.device_id] ?? n.state}</small
						>
					</div>
				</div>
				<div class="foot">
					<div class="vol">
						{#if vol.level}
							<Volume2 size={14} strokeWidth={2} class="spk" aria-hidden="true" />
							<Level
								label={`${playerName(d)} volume`}
								value={vol.level.value}
								min={vol.level.min}
								max={vol.level.max}
								muted={vol.muted === true}
								disabled={!may || !d.available}
								waiting={waiting(d)}
								oncommit={(v) => void send(d, volumeCmd(d, v))}
							/>
							<span class="num">{Math.round(vol.level.value)}</span>
						{:else if vol.steps}
							<button
								type="button"
								class="xbtn"
								aria-label={`${playerName(d)} volume down`}
								disabled={!may || !d.available}
								onclick={() => step(d, -1)}>−</button
							>
							<span class="sw">{stepWord(d)}</span>
							<button
								type="button"
								class="xbtn"
								aria-label={`${playerName(d)} volume up`}
								disabled={!may || !d.available}
								onclick={() => step(d, 1)}>+</button
							>
						{/if}
					</div>
					<button
						type="button"
						class="play"
						aria-label={`${n.on ? 'Pause' : 'Play'} ${playerName(d)}`}
						aria-busy={waiting(d) || undefined}
						disabled={!may || !d.available || !toggle}
						onclick={() => void send(d, toggle)}
					>
						{#if n.on}<Pause size={16} fill="currentColor" aria-hidden="true" />{:else}<Play
								size={16}
								fill="currentColor"
								aria-hidden="true"
							/>{/if}
					</button>
				</div>
			</div>
		{/each}
	</div>
	{#if silent.length > 0}
		<div class="evrow quietrow">
			<span class="quiet"
				>Rooms with nothing to play: {silent.length === 1
					? '1 room'
					: `${silent.length} rooms`}</span
			>
		</div>
	{/if}
</section>

<style>
	/* A card a player: its picture, what it has on, its volume and play. */
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
		gap: var(--space-3);
		padding-bottom: var(--space-3);
	}
	.pcard {
		display: grid;
		grid-template-columns: 88px minmax(0, 1fr);
		grid-template-areas:
			'art who'
			'foot foot';
		gap: var(--space-3);
		padding: var(--space-3);
		border: 1px solid var(--con-edge);
		border-radius: 16px;
		background: color-mix(in srgb, var(--ink) 4%, transparent);
		min-width: 0;
	}
	.pcard.on {
		/* style-guard: ok the dark look's media ink has no token, as below */
		border-color: color-mix(in srgb, var(--media-ink, #b9a3ff) 55%, transparent);
		background:
			radial-gradient(
				120% 90% at 0% 0%,
				color-mix(in srgb, var(--tint) 22%, transparent),
				transparent 70%
			),
			color-mix(in srgb, var(--ink) 4%, transparent);
	}
	.pcard.away .art,
	.pcard.away .who {
		opacity: 0.55;
	}
	.art {
		grid-area: art;
		position: relative;
		width: 88px;
		height: 88px;
		border-radius: var(--r-m);
		overflow: hidden;
		display: grid;
		place-items: center;
		background: radial-gradient(
			circle at 30% 20%,
			color-mix(in srgb, var(--tint) 45%, transparent),
			color-mix(in srgb, var(--tint) 12%, #0c0d14) 75%
		);
		box-shadow: 0 8px 16px -10px rgba(0, 0, 0, 0.9);
		/* The drawing reads on the tint in either look. */
		/* style-guard: ok a drawing over the player's own tint, which is data */
		color: #fff;
	}
	.art.screen {
		background: radial-gradient(circle at 50% 120%, #3a1b6b, #0c0d14 70%);
	}
	.art img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	/* No picture to show: the player itself, drawn. */
	.art svg {
		width: 64px;
		height: 64px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
		opacity: 0.85;
	}
	.art .body {
		/* style-guard: ok over the player's own tint */
		fill: rgb(255 255 255 / 0.1);
	}
	.art .cone {
		/* style-guard: ok over the player's own tint */
		fill: rgb(255 255 255 / 0.16);
	}
	.art .mark {
		fill: currentColor;
		stroke: none;
	}
	.eq {
		position: absolute;
		right: 6px;
		bottom: 6px;
		display: flex;
		align-items: flex-end;
		gap: 2px;
		height: 14px;
		padding: 3px 4px;
		border-radius: 6px;
		/* style-guard: ok a dark wash over artwork */
		background: rgb(0 0 0 / 0.55);
	}
	.eq i {
		width: 3px;
		height: 100%;
		border-radius: var(--r-pill);
		/* style-guard: ok over the dark wash */
		background: #fff;
		transform-origin: bottom;
		animation: eq 0.9s ease-in-out infinite;
	}
	.eq i:nth-child(2) {
		animation-delay: -0.3s;
	}
	.eq i:nth-child(3) {
		animation-delay: -0.6s;
	}
	@keyframes eq {
		50% {
			transform: scaleY(0.3);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.eq i {
			animation: none;
		}
	}
	.who {
		grid-area: who;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: var(--space-2);
		min-width: 0;
	}
	.who .evname {
		width: auto;
	}
	.what b {
		font-weight: 500;
		white-space: normal;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
	}
	.what small.playing {
		color: var(--media-ink, #b9a3ff);
	}
	.foot {
		grid-area: foot;
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.vol {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.vol :global(.spk) {
		flex: none;
		color: var(--ink-muted);
	}
	.num {
		width: 24px;
		flex: none;
		font: 500 12px var(--font-num);
		color: var(--ink-muted);
		text-align: right;
	}
	.sw {
		flex: 1;
		font-size: var(--text-small);
		color: var(--ink-muted);
		text-align: center;
		white-space: nowrap;
	}
	.play {
		flex: none;
		width: 42px;
		height: 42px;
		border: 0;
		border-radius: 50%;
		display: grid;
		place-items: center;
		background: var(--ink);
		color: var(--bg);
		cursor: pointer;
	}
	.play:disabled {
		cursor: default;
		opacity: 0.3;
	}
	.play[aria-busy='true'] {
		opacity: 0.7;
	}
	.quietrow {
		min-height: 40px;
	}
	:global(.ev.phone) .play {
		width: 44px;
		height: 44px;
	}
</style>
