<!--
	The app's frame (02 — N2, N3): one set of destinations, three ways to reach
	them. A bottom bar on phones and on tablets held upright; a rail on tablets
	held sideways; a sidebar with the rooms in it on laptops and desktops.
	Chosen by CSS alone, so turning a tablet changes the frame without a reload.

	The sidebar folds to the rail's icons for more room; this screen remembers
	it (`hc.sidebar`, read before the first paint in `app.html`), as folding
	suits a small laptop and not a big monitor.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { hasSettings } from '#lib/settings.js';
	import { page } from '$app/state';
	import EditMenu from './EditMenu.svelte';
	import Search from '@lucide/svelte/icons/search';
	import Bell from '@lucide/svelte/icons/bell';
	import Settings from '@lucide/svelte/icons/settings';
	import {
		EVERYWHERE_VIEWS,
		SIDEBAR,
		backFor,
		barFor,
		focusMain,
		isAt,
		titleFor
	} from '#lib/nav.js';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import PanelLeftClose from '@lucide/svelte/icons/panel-left-close';
	import PanelLeftOpen from '@lucide/svelte/icons/panel-left-open';
	import { barOf, homeRoomOrder, ref } from '#lib/layers.js';
	import { personal } from '#lib/personal.svelte.js';
	import { household } from '#lib/household.svelte.js';
	import { followEdit } from '#lib/editFrame.svelte.js';
	import { view } from '#lib/view.svelte.js';
	import EditBar from './EditBar.svelte';
	import Mark from './Mark.svelte';
	import UnlockedBar from './UnlockedBar.svelte';
	import { alerts } from '#lib/alerts.svelte.js';
	import { adding } from '#lib/adding.svelte.js';
	import RoomIcon from './RoomIcon.svelte';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import Speaker from '@lucide/svelte/icons/speaker';
	import Thermometer from '@lucide/svelte/icons/thermometer';
	import Lock from '@lucide/svelte/icons/lock';
	import Droplets from '@lucide/svelte/icons/droplets';
	import CloudSun from '@lucide/svelte/icons/cloud-sun';
	import AppWindow from '@lucide/svelte/icons/app-window';
	// A plugin's page under Everywhere (`app.page`) names its symbol; any
	// other gets a plain one.
	const PAGE_ICONS: Record<string, typeof CloudSun> = { weather: CloudSun };
	const EV_ICONS = {
		light: Lightbulb,
		speaker: Speaker,
		thermometer: Thermometer,
		lock: Lock,
		water: Droplets
	};
	import Avatar from './Avatar.svelte';
	import SideRoomStatus from './SideRoomStatus.svelte';
	import { kindOptions } from '#lib/kindOptions.svelte.js';
	import { pluginUis } from '#lib/pluginUi/uis.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { byRoom } from '#lib/summary.js';
	import { homeStyle } from '#lib/styles.js';
	import { session } from '#lib/me.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { live } from '#lib/live.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import DetailsHost from './DetailsHost.svelte';
	import SearchBox from './SearchBox.svelte';
	import { finder } from '#lib/finder.svelte.js';
	import AskButton from '#lib/pluginUi/AskButton.svelte';
	import { assistant } from '#lib/pluginUi/assistant.svelte.js';

	let { children }: { children: Snippet } = $props();

	const pathname = $derived(page.url.pathname);
	const title = $derived(heading.text ?? titleFor(pathname));
	const back = $derived(heading.back ?? backFor(pathname));
	const bar = $derived(
		barFor(
			barOf(
				personal.doc,
				rooms.list.map((r) => r.id),
				household.doc
			),
			rooms.list,
			// The house's pages and this person's own (G30).
			[...(household.doc.built ?? []), ...(personal.doc.built ?? [])]
		)
	);
	// The rooms in the order Home shows them: the household's, then this person's.
	// Bars that stick under the header (Customise, Edit, the rule editor's)
	// follow its real height: on a phone the title and back link can wrap.
	let headerHeight = $state(64);
	$effect(() => {
		document.documentElement.style.setProperty('--header-h', `${headerHeight}px`);
	});
	// "Rooms in the sidebar" (G3): each room with its status.
	const withStatus = $derived(kindOptions.shellRooms('home') === 'status');
	// The room field shows every room on Home, so the sidebar doesn't (11 §2.3, mockup A).
	const field = $derived(
		homeStyle(view.changes('home'), kindOptions.shellRooms('home')) === 'field'
	);
	const grouped = $derived(withStatus ? byRoom(devices.byId, rooms.list) : null);
	const roomsInOrder = $derived(
		homeRoomOrder(rooms.list, (r) => ref.room(r.id), view.changes('home')).shown
	);

	// ---- Edit mode (N6), in the address (N5) ----
	const edit = followEdit();
	const key = $derived(edit.key);
	const editingHere = $derived(edit.here);
	let folded = $state(
		typeof document !== 'undefined' && document.documentElement.dataset.sidebar === 'folded'
	);
	function fold() {
		folded = !folded;
		if (folded) document.documentElement.dataset.sidebar = 'folded';
		else delete document.documentElement.dataset.sidebar;
		try {
			if (folded) localStorage.setItem('hc.sidebar', 'folded');
			else localStorage.removeItem('hc.sidebar');
		} catch {
			// Folded for now; open again next time.
		}
	}
	function foldKey(e: KeyboardEvent) {
		if (e.key === '\\' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
			e.preventDefault();
			fold();
		}
	}

	const liveLabel = $derived(
		live.state === 'live'
			? 'Connected to homeCore'
			: live.state === 'connecting'
				? 'Connecting to homeCore'
				: 'homeCore is not answering'
	);
</script>

<svelte:window onkeydown={foldKey} />

<div class="app">
	<a class="skip" href="#main" onclick={(e) => focusMain(e)}>Skip to content</a>
	<nav class="side" aria-label="Main">
		<div class="top">
			<a class="brand" href="/" title="Home">
				<Mark />
				<span class="label">homeCore</span>
			</a>
			<button
				class="hc-btn quiet icon small fold"
				aria-label={folded ? 'Open the sidebar' : 'Fold the sidebar'}
				aria-expanded={!folded}
				title={folded ? 'Open the sidebar (Ctrl+\\)' : 'Fold the sidebar (Ctrl+\\)'}
				onclick={fold}
			>
				{#if folded}
					<PanelLeftOpen size={18} strokeWidth={1.8} aria-hidden="true" />
				{:else}
					<PanelLeftClose size={18} strokeWidth={1.8} aria-hidden="true" />
				{/if}
			</button>
		</div>

		{#each SIDEBAR as d (d.id)}
			<a
				class="dest"
				href={d.href}
				aria-current={isAt(pathname, d.href) ? 'page' : undefined}
				title={d.label}
			>
				<d.icon size={20} strokeWidth={1.8} aria-hidden="true" />
				<span class="label">{d.label}</span>
			</a>
		{/each}

		<!-- Every room at once, as the console's sidebar offers it. -->
		<div class="rooms">
			<p class="section-label">Everywhere</p>
			{#each EVERYWHERE_VIEWS as v (v.id)}
				{@const Drawn = EV_ICONS[v.icon]}
				<a
					class="room"
					href={`/everywhere/${v.id}`}
					aria-current={pathname === `/everywhere/${v.id}` ? 'page' : undefined}
					><Drawn size={16} strokeWidth={1.8} aria-hidden="true" /><span class="room-name"
						>{v.label}</span
					></a
				>
			{/each}
			{#each pluginUis.pages( 'everywhere', EVERYWHERE_VIEWS.map((v) => v.id) ) as p (p.id)}
				{@const Drawn = PAGE_ICONS[String(p.slot.icon ?? '')] ?? AppWindow}
				<a
					class="room"
					href={`/everywhere/${p.id}`}
					aria-current={pathname === `/everywhere/${p.id}` ? 'page' : undefined}
					><Drawn size={16} strokeWidth={1.8} aria-hidden="true" /><span class="room-name"
						>{p.label}</span
					></a
				>
			{/each}
		</div>

		{#if rooms.list.length > 0 && !field}
			<div class="rooms">
				<p class="section-label">Rooms</p>
				{#each roomsInOrder as r (r.id)}
					<a
						class="room"
						href={`/rooms/${r.id}`}
						aria-current={pathname === `/rooms/${r.id}` ? 'page' : undefined}
						><RoomIcon name={household.iconOf(r.id)} size={16} /><span class="room-name"
							>{r.name}</span
						>{#if grouped}<SideRoomStatus room={r.id} list={grouped.get(r.id) ?? []} />{/if}</a
					>
				{/each}
			</div>
		{/if}

		<div class="spacer"></div>

		{#if hasSettings((s) => session.can(s), session.isAdmin)}
			<a
				class="dest"
				href="/settings"
				aria-current={isAt(pathname, '/settings') ? 'page' : undefined}
				title="Settings"
			>
				<Settings size={20} strokeWidth={1.8} aria-hidden="true" />
				<span class="label">Settings</span>
			</a>
		{/if}
		<a class="dest" href="/me" aria-current={isAt(pathname, '/me') ? 'page' : undefined} title="Me">
			<Avatar person={session.me?.id} name={session.me?.username ?? ''} />
			<span class="label">Me</span>
		</a>
	</nav>

	<div class="body" class:with-sheet={adding.page !== null}>
		<UnlockedBar />
		<header bind:offsetHeight={headerHeight}>
			<div class="titles">
				{#if back}<a class="back" href={back.href}
						><ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />{back.label}</a
					>{/if}
				{#if heading.kicker}<span class="kicker"
						><span class="long">{heading.kicker.long}</span><span class="short"
							>{heading.kicker.short}</span
						></span
					>{/if}
				{#if !heading.owned}<h1>{title}</h1>{/if}
			</div>
			<span
				class="live"
				data-state={live.state}
				role="status"
				aria-label={liveLabel}
				title={liveLabel}
			></span>
			{#if key !== null}<EditMenu pageKey={key} />{/if}
			<AskButton variant="shell" />
			<button
				class="hc-btn quiet icon"
				aria-label="Search"
				title="Search (⌘K)"
				onclick={() => (finder.open = true)}
			>
				<Search size={22} strokeWidth={1.8} aria-hidden="true" />
			</button>
			<a
				class="hc-btn quiet icon bell"
				href="/alerts"
				aria-label={alerts.loud.length > 0 ? `Alerts: ${alerts.loud.length}` : 'Alerts'}
			>
				<Bell size={22} strokeWidth={1.8} aria-hidden="true" />
				{#if alerts.loud.length > 0}<span class="count" aria-hidden="true"
						>{alerts.loud.length > 99 ? '99+' : alerts.loud.length}</span
					>{/if}
			</a>
		</header>
		<main id="main" tabindex="-1" class:editing={editingHere}>
			{#if editingHere}<EditBar key={key!} />{/if}
			<!-- Edit saves as it closes, so a save that fails is told here, once the bar has gone. -->
			{#if key !== null && !editingHere && household.trouble}<p class="trouble" role="alert">
					{household.trouble}
				</p>{/if}
			{@render children()}
		</main>
		<DetailsHost />
		<SearchBox />
	</div>

	<!-- The assistant's panel, loaded the first time it opens. -->
	{#if assistant.open}
		{#await import('#lib/pluginUi/AskPanel.svelte') then m}<m.default
				overTop="var(--header-h, 0px)"
			/>{/await}
	{/if}

	<nav class="bar" aria-label="Main">
		{#each bar as d (d.id)}
			<a
				href={d.href}
				aria-current={d.href !== '#search' && isAt(pathname, d.href) ? 'page' : undefined}
				onclick={(e) => {
					if (d.href !== '#search') return;
					e.preventDefault();
					finder.open = true;
				}}
			>
				{#if d.symbol}<RoomIcon name={d.symbol} size={22} />{:else}<d.icon
						size={22}
						strokeWidth={1.8}
						aria-hidden="true"
					/>{/if}
				<span>{d.label}</span>
			</a>
		{/each}
	</nav>
</div>

<style>
	.app {
		display: flex;
		min-height: 100dvh;
	}

	/* ---- Phone, and tablets held upright: the bottom bar ---- */
	.side {
		display: none;
	}
	.body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		padding-bottom: calc(64px + env(safe-area-inset-bottom));
	}
	header {
		position: sticky;
		top: 0;
		/* Above anything a card raises inside itself, so nothing scrolls over it (#27). */
		z-index: 20;
		display: flex;
		align-items: center;
		gap: var(--space-1);
		padding: calc(env(safe-area-inset-top) + 14px) var(--space-3) var(--space-2) var(--space-5);
		background: var(--bg);
	}
	.titles {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.back {
		align-self: flex-start;
		display: flex;
		align-items: center;
		gap: 2px;
		margin-left: -4px;
		color: var(--ink-muted);
		font-size: var(--text-body);
		font-weight: 600;
		text-decoration: none;
	}
	/* A finger's reach on a phone, the link drawn as it is. */
	@media (pointer: coarse), (max-width: 699px) {
		.back {
			position: relative;
		}
		.back::after {
			content: '';
			position: absolute;
			inset: -14px -8px;
		}
	}
	/* Above Home's title in the room field: the day, and the house's mode (mockup A). */
	.kicker {
		font-size: var(--text-label);
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--ink-muted);
	}
	.kicker .long {
		display: none;
	}
	@media (min-width: 700px) {
		.kicker .long {
			display: inline;
		}
		.kicker .short {
			display: none;
		}
	}
	h1 {
		margin: 0;
		font-size: var(--text-title);
		font-weight: 700;
		letter-spacing: -0.01em;
	}
	.bell {
		position: relative;
	}
	.count {
		position: absolute;
		top: 4px;
		right: 2px;
		min-width: 18px;
		height: 18px;
		padding: 0 5px;
		border-radius: var(--r-m);
		background: var(--alert);
		color: var(--alert-ink);
		font-size: var(--text-label);
		font-weight: 700;
		line-height: 18px;
		text-align: center;
	}
	.live {
		width: 8px;
		height: 8px;
		margin-right: var(--space-2);
		border-radius: 50%;
		background: var(--track-off);
		transition: background var(--quick);
	}
	.live[data-state='live'] {
		background: var(--track-on);
	}
	.live[data-state='offline'] {
		background: var(--alert);
	}
	main {
		flex: 1;
		padding: var(--space-1) var(--space-4) var(--space-6);
	}
	.trouble {
		margin: 0 0 var(--space-3);
		font-size: var(--text-note);
		color: var(--alert);
	}
	/* Edit mode's frame: the household's page never looks like one's own (N6). */
	main.editing {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		margin: 0 var(--space-2) var(--space-2);
		padding-top: var(--space-3);
		border-radius: var(--radius);
		box-shadow: inset 0 0 0 3px var(--accent);
	}

	.bar {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 3;
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		padding: 6px var(--space-2) calc(6px + env(safe-area-inset-bottom));
		background: var(--sheet);
		border-top: 1px solid var(--line);
	}
	.bar a {
		height: 52px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		text-decoration: none;
		color: var(--ink-muted);
		font-size: var(--text-label);
		font-weight: 600;
		min-width: 0;
	}
	.bar a span {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.bar a[aria-current='page'] {
		color: var(--accent);
	}

	/* Add's sheet (G-f) sits under the page on a phone and beside it on a
	   wide screen; the page makes room, so all of it stays in reach. */
	.body.with-sheet {
		padding-bottom: 55dvh;
	}
	@media (min-width: 900px) {
		.body.with-sheet {
			padding-bottom: 0;
			margin-right: 420px;
		}
	}

	/* ---- Tablets held sideways (and phones turned): the rail ---- */
	@media (min-width: 700px) and (orientation: landscape) {
		.bar {
			display: none;
		}
		.body {
			padding-bottom: 0;
		}
		.side {
			display: flex;
			flex-direction: column;
			align-items: center;
			gap: 2px;
			position: sticky;
			top: 0;
			height: 100dvh;
			width: 76px;
			flex: none;
			padding: 14px 10px;
			background: var(--side);
			border-right: 1px solid var(--line);
		}
		.label,
		.rooms,
		.fold {
			display: none;
		}
		.top {
			flex-direction: column;
		}
		.brand,
		.dest {
			width: var(--target);
			justify-content: center;
		}
	}

	/* ---- Laptops and desktops: the sidebar, with rooms ---- */
	@media (min-width: 1100px) {
		.bar {
			display: none;
		}
		.body {
			padding-bottom: 0;
		}
		.side {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: 2px;
			position: sticky;
			top: 0;
			height: 100dvh;
			overflow-y: auto;
			width: 232px;
			flex: none;
			padding: 18px var(--space-3);
			background: var(--side);
			border-right: 1px solid var(--line);
		}
		.label {
			display: inline;
		}
		.rooms {
			display: flex;
			flex-direction: column;
		}
		/* After the base rule below, so more specific than it. */
		.side .fold {
			display: inline-flex;
		}
		.top {
			flex-direction: row;
		}
		.brand,
		.dest {
			width: auto;
			justify-content: flex-start;
		}
		.brand {
			flex: 1;
			min-width: 0;
		}
		/* Folded: the rail's icons, the button to open it again under the mark. */
		:global(html[data-sidebar='folded']) .side {
			width: 76px;
			align-items: center;
			padding: 18px 10px;
		}
		:global(html[data-sidebar='folded']) .top {
			flex-direction: column;
		}
		:global(html[data-sidebar='folded']) .label,
		:global(html[data-sidebar='folded']) .rooms {
			display: none;
		}
		:global(html[data-sidebar='folded']) .brand,
		:global(html[data-sidebar='folded']) .dest {
			flex: none;
			width: var(--target);
			justify-content: center;
		}
		:global(html[data-sidebar='folded']) .brand {
			margin-bottom: 0;
		}
		:global(html[data-sidebar='folded']) .fold {
			margin-bottom: var(--space-3);
		}
		header {
			padding: 18px var(--space-6) 10px 28px;
		}
		h1 {
			font-size: 26px;
		}
		main {
			padding: var(--space-2) 28px 28px;
		}
	}

	.top {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}
	.fold {
		display: none;
		flex: none;
		margin-bottom: var(--space-3);
	}
	.fold:hover {
		background: var(--nav-on);
		color: var(--ink);
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		height: var(--target);
		padding: 0 7px;
		margin-bottom: var(--space-3);
		text-decoration: none;
		font-size: 17px;
		font-weight: 700;
	}
	.dest {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		height: 34px;
		padding: 0 10px;
		border-radius: var(--r-m);
		text-decoration: none;
		font-weight: 600;
		color: var(--ink-muted);
	}
	.dest[aria-current='page'] {
		background: var(--nav-on);
		color: var(--ink);
	}
	.rooms {
		margin-top: var(--space-3);
		gap: 1px;
	}
	.rooms .section-label {
		margin: 0 10px var(--space-1);
		font-size: var(--text-label);
	}
	.room {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 30px;
		padding: 0 10px;
		border-radius: 8px;
		text-decoration: none;
	}
	.room-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.room[aria-current='page'] {
		background: var(--nav-on);
		font-weight: 600;
	}
	.room:hover,
	.dest:hover {
		background: var(--nav-on);
	}
	.spacer {
		flex: 1;
	}
</style>
