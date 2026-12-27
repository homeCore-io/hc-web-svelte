<!--
	A room in the console's look (the FamilyRoom, Office and LivingRoom
	boards): a header with the room's name, what it's like now, its locks and
	doors, and Room on and Room off; the person's favorites from the room; then
	tabs, each one screen: Doors, Lights, Switches, Media, Climate, Water,
	Sensors, Cameras, as the room has them (room.ts). What the room's cameras
	saw in the last half hour shows as pills in the header, as the household
	chose (cameras.ts); each opens the Cameras tab at that event. The tab shown is kept in the
	address (`?tab=`), so each room opens where the person left it. Each
	device on a tab has a "⋯" for the tab and room it shows in (Placer).

	The room is laid out as the person and the household arranged it in
	Customize (layout.ts): its favorites, its tabs and the one it opens on,
	the Lights tab's columns and hidden lights, its picture and pills.
	Customize itself (`?customize`) is drawn in its place, loaded only then.

	Behind the header, the room's drawing (pictures.ts), lit live by its
	lights, or the household's photo of it with its light spots (photo.ts),
	unless the household chose it plain. Loaded only by the console's look.
-->
<script lang="ts">
	import { page } from '$app/state';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { devices } from '#lib/devices.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import type { CoreDevice } from '#lib/devices.js';
	import Icon from '#lib/components/Icon.svelte';
	import LightsTab from './LightsTab.svelte';
	import MediaTab from './MediaTab.svelte';
	import ClimateTab from './ClimateTab.svelte';
	import DoorsTab from './DoorsTab.svelte';
	import WaterTab from './WaterTab.svelte';
	import SensorsTab from './SensorsTab.svelte';
	import SwitchesTab from './SwitchesTab.svelte';
	import CamerasTab from './CamerasTab.svelte';
	import Placer from './Placer.svelte';
	import { Placer as Placing, providePlacer } from './placer.svelte.js';
	import { camEvents } from './camEvents.svelte.js';
	import AudioBar from './AudioBar.svelte';
	import RoomPicture from './RoomPicture.svelte';
	import RoomPhoto from './RoomPhoto.svelte';
	import { isPlayer } from './media.js';
	import { RoomNow } from './roomNow.svelte.js';
	import HeaderPills from './HeaderPills.svelte';
	import { isSparse, tabToShow, tabWith } from './layout.js';
	import { openDevice } from '#lib/popup.js';
	import { session } from '#lib/me.svelte.js';
	import type { TabId } from './room.js';
	import type { Component } from 'svelte';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import { household } from '#lib/household.svelte.js';

	let { id }: { id: string } = $props();

	// The Lights tab is laid out for the width the panel has (room.ts), once it's known.
	let across = $state(0);
	// The room as it is now, arranged as the person and the household chose (roomNow.svelte.ts).
	const r = new RoomNow(
		() => id,
		() => across
	);
	const room = $derived(r.room);
	const list = $derived(r.list);
	const lay = $derived(r.lay);
	const model = $derived(r.model);
	const arranged = $derived(r.arranged);
	const tab = $derived(tabToShow(arranged, page.url.searchParams.get('tab')));

	// ---- one page: a panel for each kind, in the tabs' order (the default) ----
	// Unless chosen one way: one page where the whole room fits this screen,
	// else tabs. Tried as one page first, and again when the window changes.
	let whole = $state<HTMLElement>();
	let fits = $state(true);
	let measured = $state(false);
	// A room with next to nothing in it is one page whatever the screen: tabs
	// would hold a single thing each.
	const few = $derived(isSparse(arranged.shown));
	const board = $derived(lay.view === 'board' || (lay.view === 'auto' && (fits || few)));
	$effect(() => {
		void id;
		if (lay.view !== 'auto') return;
		fits = true;
		measured = false;
		const again = () => {
			fits = true;
			measured = false;
		};
		window.addEventListener('resize', again);
		return () => window.removeEventListener('resize', again);
	});
	$effect(() => {
		const el = whole;
		if (!el || lay.view !== 'auto' || !fits) return;
		// Judged once the page has settled: the lights lay themselves out for the
		// width they find, and are taller for a moment before they do.
		let timer: ReturnType<typeof setTimeout> | undefined;
		const look = () => {
			clearTimeout(timer);
			timer = setTimeout(() => {
				// The page is at least the screen's height; taller means scrolling.
				const room = parseFloat(getComputedStyle(el).minHeight) || window.innerHeight;
				if (el.offsetHeight > room + 0.5) fits = false;
				measured = true;
			}, 150);
		};
		const seen = new ResizeObserver(look);
		seen.observe(el);
		look();
		return () => {
			clearTimeout(timer);
			seen.disconnect();
		};
	});
	/** The lights and the switches share a panel, where the first of them stands. */
	const panels = $derived.by(() => {
		const ids = arranged.shown.map((t) => t.id);
		const both = ids.includes('lights') && ids.includes('switches');
		return arranged.shown.filter((t) => !(both && t.id === 'switches'));
	});
	// A room with next to nothing in it: more of its picture, and what it has listed beside the controls.
	const sparse = $derived(board && few);
	const withSwitches = $derived(
		arranged.shown.some((t) => t.id === 'lights') && arranged.shown.some((t) => t.id === 'switches')
	);
	// An asked-for kind (`?tab=`, as a camera's pill asks) is brought into view.
	$effect(() => {
		const asked = page.url.searchParams.get('tab');
		if (board && asked)
			document.getElementById(`room-panel-${asked}`)?.scrollIntoView({ block: 'nearest' });
	});

	// ---- Customize, in the address; loaded the first time it's asked for ----
	const customizing = $derived(page.url.searchParams.has('customize'));
	let Customize = $state<Component<{ id: string }> | null>(null);
	$effect(() => {
		if (customizing && !Customize)
			void import('./Customize.svelte').then((m) => (Customize = m.default));
	});
	const customizeHref = $derived.by(() => {
		const url = new URL(page.url.href);
		url.searchParams.set('customize', '');
		return url.pathname + url.search.replace(/customize=(&|$)/, 'customize$1');
	});
	const fader = $derived(r.fader);
	const sw = $derived(r.sw);
	const may = $derived(r.may);
	const choose = r.choose;
	// Each device's "⋯": where it shows, for the household (Placer).
	const placing = providePlacer(
		new Placing(r.width, (moved) => {
			// Shown as tabs, the room goes to the tab the device is on now.
			const to = tabWith(model.byTab, arranged.shown, moved);
			if (!board && to && to !== tab) choose(to);
		})
	);
	$effect(() => {
		void id;
		return () => placing.close();
	});

	// The page draws its own title, in the header.
	$effect(() => heading.ownTitle());

	const card = r.card;

	// ---- the rooms either side, and what the room is like now ----
	const prev = $derived(r.prev);
	const next = $derived(r.next);
	const lit = $derived(r.lit);
	const photo = $derived(r.photo);
	const glow = $derived(r.glow);

	// ---- Room on and off, favorites ----
	const busy = $derived(r.busy);
	const trouble = $derived(r.trouble);
	const power = (on: boolean) => r.power(on);
	const favs = $derived(r.favs);
	const useFav = (d: CoreDevice) => r.useFav(d);

	// ---- the room's audio ----
	const players = $derived(r.players);
	const audio = $derived(r.audio);
	const choices = $derived(r.choices);
	const { playThrough, volStep, volMute, volLevel } = r;
	const stepNote = $derived(r.stepNote);
	const audioNote = $derived(r.audioNote);

	// ---- what the room's cameras saw lately, as pills ----
	$effect(() => camEvents.follow(r.roomCams));
	let tabBox = $state<HTMLElement>();
	const keys = (e: KeyboardEvent) => r.tabKeys(e, tab, tabBox);
</script>

{#snippet kind(tab: TabId | undefined)}
	{#if tab === 'lights'}
		<LightsTab
			tab={model.lights}
			order={lay.columns}
			room={room?.name ?? ''}
			{fader}
			{sw}
			{may}
			dock={model.byTab.media.length > 0}
		/>
	{:else if tab === 'media'}
		<MediaTab
			screens={players.screens}
			speakers={players.speakers}
			room={room?.name ?? ''}
			{may}
			{fader}
			{audio}
			{audioNote}
			onstep={volStep}
			onmute={volMute}
			extras={model.byTab.media.filter((d) => !isPlayer(d))}
		/>
	{:else if tab === 'climate'}
		<ClimateTab list={model.byTab.climate} room={room?.name ?? ''} {fader} {sw} {may} />
	{:else if tab === 'doors'}
		<DoorsTab list={model.byTab.doors} room={room?.name ?? ''} {may} />
	{:else if tab === 'water'}
		<WaterTab list={model.byTab.water} room={room?.name ?? ''} {may} />
	{:else if tab === 'sensors'}
		<SensorsTab list={model.byTab.sensors} all={list} room={room?.name ?? ''} />
	{:else if tab === 'switches'}
		<SwitchesTab list={model.byTab.switches} room={room?.name ?? ''} {may} />
	{:else if tab === 'timers'}
		<SwitchesTab list={model.byTab.timers} room={room?.name ?? ''} {may} />
	{:else if tab === 'cameras'}
		<CamerasTab list={model.byTab.cameras} room={room?.name ?? ''} {may} {sw} />
	{/if}
{/snippet}

{#if !devices.loaded || !household.loaded}
	<p class="quiet pad">Loading the house</p>
{:else if room === undefined}
	<p class="quiet pad">This room isn't in the house any more.</p>
{:else if customizing}
	{#if Customize}<Customize {id} />{:else}<p class="quiet pad">Opening Customize</p>{/if}
{:else}
	<div class="croom" bind:this={whole}>
		<section class="hero" class:tall={sparse} aria-label={room.name}>
			{#if photo}<RoomPhoto
					src={photo.src}
					focus={photo.focus}
					{glow}
				/>{:else if lay.picture !== 'plain'}<RoomPicture picture={lit.picture} g={lit.g} />{/if}
			<div class="band" aria-hidden="true"></div>
			<div class="hc">
				<div class="who">
					<div class="tl">
						{#if prev}<a
								class="step"
								href={`/rooms/${prev.id}`}
								aria-label={`Previous room, ${prev.name}`}
								><ChevronLeft size={16} strokeWidth={2.4} aria-hidden="true" /></a
							>{/if}
						<h1 class="title">{room.name}</h1>
						{#if next}<a
								class="step"
								href={`/rooms/${next.id}`}
								aria-label={`Next room, ${next.name}`}
								><ChevronRight size={16} strokeWidth={2.4} aria-hidden="true" /></a
							>{/if}
					</div>
					<div class="chips">
						<HeaderPills {r} />
					</div>
				</div>
				<div class="side">
					{#if trouble}<p class="trouble" role="alert">{trouble}</p>{/if}
					<div class="acts">
						<a
							class="ghost"
							href={customizeHref}
							title="Arrange this room: favorites, tabs, lights, its picture and pills"
							><SlidersHorizontal size={14} strokeWidth={2} aria-hidden="true" />Customize</a
						>
						<!-- Only where they would reach a light: not over cameras' spotlights alone. -->
						{#if r.hasPower}<div class="pair" role="group" aria-label={`${room.name} lights`}>
								<button
									type="button"
									disabled={!may || busy !== null}
									aria-busy={busy === 'on' || undefined}
									onclick={() => power(true)}>{busy === 'on' ? 'Turning on…' : 'Room on'}</button
								>
								<button
									type="button"
									disabled={!may || busy !== null}
									aria-busy={busy === 'off' || undefined}
									onclick={() => power(false)}
									>{busy === 'off' ? 'Turning off…' : 'Room off'}</button
								>
							</div>{/if}
					</div>
				</div>
			</div>
		</section>

		{#if favs.length > 0}
			<div class="favs" data-scroll-x role="group" aria-label={`${room.name} favorites`}>
				{#each favs as d (d.device_id)}
					{@const c = card(d)}
					<button type="button" class="fav" class:on={c.tone === 'on'} onclick={() => useFav(d)}>
						<span class="fi"><Icon name={c.icon} size={16} /></span>
						<span class="ft">{c.name}<small>{c.stateLine || 'Scene'}</small></span>
					</button>
				{/each}
			</div>
		{/if}

		{#if household.missing}
			<!-- The tabs are as homeCore sorts them until the household's layout arrives. -->
			<p class="quiet pad" role="status">
				Couldn’t load the household’s layout, so these tabs may not be as it arranged them. Trying
				again.
			</p>
		{/if}
		{#if arranged.shown.length === 0}
			<p class="quiet pad">Nothing in {room.name} yet.</p>
		{:else if board}
			<div
				class="board"
				bind:clientWidth={across}
				style:visibility={lay.view === 'auto' && !measured ? 'hidden' : undefined}
			>
				{#each panels as t (t.id)}
					<section
						class="bp"
						class:wide={t.id === 'cameras' || t.id === 'media'}
						id={`room-panel-${t.id}`}
						aria-label={t.id === 'lights' && withSwitches ? 'Lights and switches' : t.name}
						class:lights={t.id === 'lights'}
					>
						<h2 class="bh">
							{t.id === 'lights' && withSwitches ? 'Lights and switches' : t.name}
						</h2>
						{@render kind(t.id)}
						{#if t.id === 'lights' && withSwitches}
							<div class="more">{@render kind('switches')}</div>
						{/if}
					</section>
				{/each}
				{#if sparse}
					<section class="bp facts" aria-label={`Everything in ${room.name}`}>
						<h2 class="bh">In this room</h2>
						<ul class="things">
							{#each list as d (d.device_id)}
								{@const c = card(d)}
								<li>
									<button
										type="button"
										class="thing"
										class:on={c.tone === 'on'}
										onclick={() => openDevice(d.device_id, page.url)}
									>
										<span class="fi"><Icon name={c.icon} size={16} /></span>
										<span class="ft"
											>{c.name}<small
												>{d.device_type === 'scene'
													? 'Scene'
													: c.stateLine || 'Nothing reported'}</small
											></span
										>
									</button>
								</li>
							{/each}
						</ul>
						<p class="hint">
							{list.length === 1 ? 'That is all' : `Those ${list.length} are all`} that {room.name} has.
							{#if session.can('areas:write')}<a href="/settings/rooms">Add to this room</a>{/if}
						</p>
					</section>
				{/if}
			</div>
		{:else}
			<!-- svelte-ignore a11y_interactive_supports_focus -->
			<div
				class="subs"
				data-scroll-x
				role="tablist"
				aria-label="In this room"
				tabindex="-1"
				bind:this={tabBox}
				onkeydown={keys}
			>
				{#each arranged.shown as t (t.id)}
					<button
						type="button"
						class="sub"
						class:on={t.id === tab}
						role="tab"
						id={`tab-${t.id}`}
						data-tab={t.id}
						aria-selected={t.id === tab}
						aria-controls="room-panel"
						tabindex={t.id === tab ? 0 : -1}
						onclick={() => choose(t.id)}>{t.name}<span class="n">{t.count}</span></button
					>
				{/each}
			</div>
			<div
				class="panel"
				id="room-panel"
				role="tabpanel"
				bind:clientWidth={across}
				aria-labelledby={`tab-${tab}`}
			>
				{@render kind(tab)}
			</div>
		{/if}

		{#if model.byTab.media.length > 0}
			<AudioBar
				room={room.name}
				{audio}
				choice={audio?.device_id ?? ''}
				{choices}
				{may}
				{stepNote}
				onchoose={playThrough}
				onstep={volStep}
				onmute={volMute}
				onlevel={volLevel}
			/>
		{/if}
	</div>
	<Placer p={placing} />
{/if}

<style>
	.croom {
		--con-edge-strong: color-mix(in srgb, var(--ink) 9%, transparent);
		display: flex;
		flex-direction: column;
		min-height: calc(100dvh - var(--header-h, 52px));
	}
	.pad {
		padding: var(--space-6) 28px;
	}
	.quiet {
		color: var(--ink-muted);
	}

	/* ---- the header: the room's drawing, shaded where the words go ---- */
	.hero {
		position: relative;
		min-height: 190px;
		display: flex;
		align-items: flex-end;
		background: #0c0d12;
	}
	.band {
		position: absolute;
		inset: 0;
		background:
			linear-gradient(
				90deg,
				rgba(7, 8, 11, 0.92) 0%,
				rgba(7, 8, 11, 0.55) 38%,
				rgba(7, 8, 11, 0) 70%
			),
			linear-gradient(0deg, rgba(7, 8, 11, 0.9), rgba(7, 8, 11, 0) 45%);
	}
	/* In the light theme the drawing shows through a pale wash, under dark words. */
	:global(:root[data-theme='light']) .band {
		background:
			linear-gradient(
				90deg,
				rgba(243, 240, 234, 0.95) 0%,
				rgba(243, 240, 234, 0.75) 40%,
				rgba(243, 240, 234, 0.35) 100%
			),
			linear-gradient(0deg, rgba(243, 240, 234, 0.9), rgba(243, 240, 234, 0) 50%);
	}
	.hc {
		position: relative;
		flex: 1;
		display: flex;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: 18px;
		padding: 28px 28px 22px;
	}
	.who {
		flex: 1 1 300px;
		min-width: 0;
	}
	.tl {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.title {
		margin: 0;
		font-size: 46px;
		font-weight: 800;
		letter-spacing: -0.02em;
		line-height: 1.05;
		overflow-wrap: anywhere;
	}
	.step {
		flex: none;
		width: 36px;
		height: 36px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		background: color-mix(in srgb, var(--ink) 12%, transparent);
		color: var(--ink);
	}
	.step:hover {
		background: color-mix(in srgb, var(--ink) 20%, transparent);
	}
	.chips {
		display: flex;
		gap: 6px;
		margin-top: var(--space-3);
		flex-wrap: wrap;
	}
	.acts {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.ghost {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 32px;
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--r-m);
		background: rgba(12, 13, 18, 0.62);
		text-decoration: none;
		backdrop-filter: blur(18px);
		color: var(--ink-muted);
		font-size: 12.5px;
		font-weight: 600;
		cursor: pointer;
	}
	:global(:root[data-theme='light']) .ghost {
		background: rgba(255, 255, 255, 0.8);
		color: var(--ink);
	}
	:global(:root[data-theme='light']) .ghost:hover {
		background: #fff;
	}
	.ghost:hover {
		color: var(--ink);
	}
	.ghost:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.side {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: var(--space-2);
	}
	.trouble {
		margin: 0;
		max-width: 320px;
		font-size: var(--text-small);
		color: var(--alert);
		text-align: right;
	}
	.pair {
		display: flex;
		padding: 3px;
		border-radius: 12px;
		background: rgba(12, 13, 18, 0.62);
		backdrop-filter: blur(18px);
	}
	:global(:root[data-theme='light']) .pair {
		background: rgba(255, 255, 255, 0.7);
	}
	.pair button {
		height: 32px;
		padding: 0 14px;
		border: 0;
		border-radius: 9px;
		background: transparent;
		color: var(--ink);
		font-size: var(--text-note);
		font-weight: 600;
		cursor: pointer;
	}
	.pair button:hover:not(:disabled) {
		background: color-mix(in srgb, var(--ink) 12%, transparent);
	}
	.pair button:disabled {
		cursor: default;
		opacity: 0.6;
	}

	/* ---- favorites ---- */
	.favs {
		display: flex;
		gap: 10px;
		padding: 14px var(--space-6);
		overflow-x: auto;
		box-shadow: inset 0 -1px 0 var(--con-edge);
	}
	.fav {
		flex: none;
		display: flex;
		align-items: center;
		gap: 10px;
		height: 48px;
		padding: 0 14px 0 var(--space-2);
		border: 0;
		border-radius: var(--radius);
		background: color-mix(in srgb, var(--ink) 6%, transparent);
		color: var(--ink);
		font-size: 12.5px;
		font-weight: 600;
		text-align: left;
		cursor: pointer;
	}
	.fav:hover {
		background: color-mix(in srgb, var(--ink) 10%, transparent);
	}
	.fi {
		width: 32px;
		height: 32px;
		border-radius: var(--r-m);
		display: grid;
		place-items: center;
		background: color-mix(in srgb, var(--ink) 8%, transparent);
	}
	.fav.on .fi {
		background: var(--track-on);
		color: #2a1704;
	}
	.ft small {
		display: block;
		max-width: 180px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--text-label);
		font-weight: 500;
		color: var(--ink-muted);
	}

	/* ---- tabs ---- */
	.subs {
		display: flex;
		gap: var(--space-1);
		padding: var(--space-3) var(--space-6) 0;
		overflow-x: auto;
	}
	.sub {
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		height: 38px;
		padding: 0 var(--space-4);
		border: 0;
		border-radius: 11px 11px 0 0;
		background: transparent;
		color: var(--ink-muted);
		font-size: var(--text-note);
		font-weight: 600;
		cursor: pointer;
	}
	.sub:hover {
		color: var(--ink);
	}
	.sub.on {
		background: color-mix(in srgb, var(--ink) 6%, transparent);
		color: var(--ink);
	}
	.sub:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.n {
		font: 500 11px var(--font-num);
		color: var(--ink-muted);
	}
	/* One page: a panel for each kind, side by side where they fit. */
	.board {
		display: flex;
		flex-wrap: wrap;
		align-items: stretch;
		gap: var(--space-3);
		margin: var(--space-4) var(--space-6) 18px;
	}
	.bp {
		flex: 1 1 300px;
		min-width: 0;
		max-width: 100%;
		box-sizing: border-box;
		padding: var(--space-3) var(--space-1) var(--space-4) 0;
		border-radius: 16px;
		background: color-mix(in srgb, var(--ink) 6%, transparent);
	}
	/* The lights take the width they need, and the rest sit beside them. */
	.bp.lights {
		flex: 0 1 auto;
		width: max-content;
	}
	.bp.wide {
		flex-basis: 520px;
	}
	/* A sparse room: its picture stands taller, and what it has is listed beside its controls. */
	.hero.tall {
		min-height: clamp(240px, 40dvh, 420px);
	}
	/* A short screen (a tablet on its side) keeps the room to one screen first. */
	@media (max-height: 820px) {
		.hero.tall {
			min-height: clamp(150px, 24dvh, 240px);
		}
	}
	.bp.facts {
		flex: 1 1 280px;
		max-width: 520px;
		padding-right: var(--space-3);
	}
	.things {
		list-style: none;
		margin: 0;
		padding: 0 var(--space-3) 0 var(--space-4);
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.thing {
		width: 100%;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 48px;
		padding: var(--space-1) var(--space-3);
		border: 1px solid transparent;
		border-radius: var(--r-m);
		background: none;
		color: var(--ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.thing:hover {
		background: color-mix(in srgb, var(--ink) 6%, transparent);
	}
	.thing .fi {
		flex: none;
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: var(--r-pill);
		background: color-mix(in srgb, var(--ink) 8%, transparent);
		color: var(--ink-muted);
	}
	.thing.on .fi {
		background: var(--lit-bg);
		color: var(--lit-ink);
	}
	.thing .ft {
		min-width: 0;
		display: flex;
		flex-direction: column;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.thing .ft small {
		font-weight: 400;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.hint {
		margin: var(--space-3) var(--space-5) 0;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.hint a {
		color: var(--accent);
		font-weight: 600;
		text-decoration: none;
	}
	/* A column gives way to its panel, so tiles wrap inside it and never poke out. */
	.bp:not(.lights) :global(.col) {
		flex-shrink: 1;
	}
	.bh {
		margin: 0 0 var(--space-3);
		padding: 0 var(--space-5);
		font-size: var(--text-label);
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--ink-muted);
	}
	.more {
		margin-top: var(--space-4);
	}
	.panel {
		margin: 0 var(--space-6) 18px;
		padding: 18px var(--space-1) 18px 0;
		border-radius: 0 16px 16px 16px;
		background: color-mix(in srgb, var(--ink) 6%, transparent);
		flex: 1;
	}

	@media (max-width: 1100px) {
		.hc {
			padding: 22px var(--space-4) 18px;
		}
		.title {
			font-size: 36px;
		}
		.favs,
		.subs {
			padding-left: var(--space-4);
			padding-right: var(--space-4);
		}
		.panel {
			margin: 0 var(--space-4) var(--space-4);
		}
		.board {
			margin: var(--space-3) var(--space-4) var(--space-4);
		}
	}
	/* A shorter window: a slimmer header, so the tab below keeps its room. */
	@media (max-height: 820px) {
		.hero {
			min-height: 0;
		}
		.hc {
			padding-top: var(--space-4);
			padding-bottom: var(--space-3);
		}
		.title {
			font-size: 32px;
		}
		.chips {
			margin-top: var(--space-2);
		}
		.subs {
			padding-top: var(--space-2);
		}
		.panel {
			padding-top: var(--space-3);
			padding-bottom: var(--space-3);
		}
	}
</style>
