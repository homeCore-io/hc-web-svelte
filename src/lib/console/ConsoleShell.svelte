<!--
	The console's frame (the HomeConsole board): a toolbar across the top
	with search, alerts, the household's settings and the person's own; down
	the side, the whole home, the house's Everywhere views and every room in
	Home's order. The sidebar folds to a slim rail of icons, and each person's
	choice follows them to every screen they sign in to.

	The page itself is drawn in the middle as it is in the standard frame, so
	Home, rooms and pages, Edit and Customise, and a device's details all work
	here too. Loaded only when a look puts the app in the console's frame.
-->
<script lang="ts">
	import { pressedInside } from '#lib/pressed.js';
	import { tick, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import Search from '@lucide/svelte/icons/search';
	import Bell from '@lucide/svelte/icons/bell';
	import Settings from '@lucide/svelte/icons/settings';
	import House from '@lucide/svelte/icons/house';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import Music from '@lucide/svelte/icons/music';
	import Thermometer from '@lucide/svelte/icons/thermometer';
	import Shield from '@lucide/svelte/icons/shield';
	import Droplets from '@lucide/svelte/icons/droplets';
	import DoorOpen from '@lucide/svelte/icons/door-open';
	import Cctv from '@lucide/svelte/icons/cctv';
	import CloudSun from '@lucide/svelte/icons/cloud-sun';
	import AppWindow from '@lucide/svelte/icons/app-window';
	import { pluginUis } from '#lib/pluginUi/uis.svelte.js';
	// A plugin's page under Everywhere (`app.page`, Weather say) names its
	// symbol; any other gets a plain one.
	const PAGE_ICONS: Record<string, typeof CloudSun> = { weather: CloudSun };
	import PanelLeftClose from '@lucide/svelte/icons/panel-left-close';
	import PanelLeftOpen from '@lucide/svelte/icons/panel-left-open';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { backFor, focusMain, titleFor } from '#lib/nav.js';
	import { homeRoomOrder, ref } from '#lib/layers.js';
	import { personal } from '#lib/personal.svelte.js';
	import { household } from '#lib/household.svelte.js';
	import { view } from '#lib/view.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { byRoom } from '#lib/summary.js';
	import { alerts } from '#lib/alerts.svelte.js';
	import { automationNeeds } from '#lib/automationNeeds.svelte.js';
	import { adding } from '#lib/adding.svelte.js';
	import { finder } from '#lib/finder.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { live } from '#lib/live.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { followEdit } from '#lib/editFrame.svelte.js';
	import Mark from '#lib/components/Mark.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import RoomIcon from '#lib/components/RoomIcon.svelte';
	import SideRoomStatus from '#lib/components/SideRoomStatus.svelte';
	import EditMenu from '#lib/components/EditMenu.svelte';
	import EditBar from '#lib/components/EditBar.svelte';
	import UnlockedBar from '#lib/components/UnlockedBar.svelte';
	import DetailsHost from '#lib/components/DetailsHost.svelte';
	import SearchBox from '#lib/components/SearchBox.svelte';
	import AskButton from '#lib/pluginUi/AskButton.svelte';
	import { assistant } from '#lib/pluginUi/assistant.svelte.js';
	import YouMenu from './YouMenu.svelte';
	import HouseMenu, { houseItems } from './HouseMenu.svelte';
	import { sidebarOf, withConsole } from './style.js';
	import HomePills from './HomePills.svelte';
	import { camOf, isCamera, seesNow } from './cameras.js';
	import { commands } from '#lib/commands.svelte.js';
	import EverywhereStatus from './EverywhereStatus.svelte';
	import { everyRoom, placesOf, statusOf } from './everywhere.js';
	import { tabChoicesOf } from './room.js';
	import { MediaQuery } from 'svelte/reactivity';
	import { SETTINGS, mayOpen } from '#lib/settings.js';
	import { SETTINGS_ICONS } from '#lib/settingsIcons.js';
	import { houseDevices } from '#lib/inventory.js';

	let { children }: { children: Snippet } = $props();

	const pathname = $derived(page.url.pathname);
	// Customizing a room (layout.ts): the room's settings take the sidebar's place.
	const customizing = $derived(
		pathname.startsWith('/rooms/') && page.url.searchParams.has('customize')
	);
	const title = $derived(heading.text ?? titleFor(pathname));
	// In Settings the sidebar is Settings' own list (design 16), so the way back
	// to Settings above a page's title isn't drawn; a page deeper keeps its own.
	const inSettings = $derived(pathname === '/settings' || pathname.startsWith('/settings/'));
	const rawBack = $derived(heading.back ?? backFor(pathname));
	const back = $derived(inSettings && rawBack?.href === '/settings' ? null : rawBack);
	let settingQuery = $state('');
	const settingsList = $derived(
		SETTINGS.filter(
			(i) =>
				mayOpen(i, (sc) => session.can(sc), session.isAdmin) &&
				`${i.label} ${i.words}`.toLowerCase().includes(settingQuery.trim().toLowerCase())
		)
	);
	const offlineCount = $derived(
		inSettings ? houseDevices(devices.byId).filter((d) => !d.available).length : 0
	);
	const hereIn = (slug: string) =>
		pathname === `/settings/${slug}` || pathname.startsWith(`/settings/${slug}/`);

	// ---- the sidebar: open, or folded to the rail; the person's own choice ----
	// A tablet stood up has room for the rail alone, whatever the choice: the
	// sidebar slides over the page when asked for and goes again on the next tap
	// elsewhere or the next page, and the choice stays as it was.
	const tablet = new MediaQuery('(min-width: 761px) and (max-width: 900px)', false);
	let peek = $state(false);
	const chosen = $derived(sidebarOf(personal.doc.console) === 'folded');
	const over = $derived(tablet.current && peek);
	const folded = $derived(tablet.current ? !peek : chosen);
	let side = $state<HTMLElement>();
	let collapser = $state<HTMLElement>();
	function fold() {
		if (tablet.current) {
			peek = !peek;
			return;
		}
		const next = chosen ? undefined : 'folded';
		void personal.change((d) => withConsole(d, { sidebar: next }));
	}
	function keys(e: KeyboardEvent) {
		if (e.key === 'Escape' && over) {
			peek = false;
			return;
		}
		if (e.key === 'Escape' && menu !== null) {
			e.preventDefault();
			closeMenu(true);
			return;
		}
		if (e.key === '\\' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
			e.preventDefault();
			fold();
		}
	}

	// The rooms in the order Home shows them: the household's, then this person's.
	const roomsInOrder = $derived(
		homeRoomOrder(rooms.list, (r) => ref.room(r.id), view.changes('home')).shown
	);
	const grouped = $derived(byRoom(devices.byId, rooms.list));

	// The house's Everywhere views: each a page of its own, with a word on how it is now.
	const EVERYWHERE = [
		{ id: 'lights', label: 'Lights', icon: Lightbulb },
		{ id: 'media', label: 'Media', icon: Music },
		{ id: 'climate', label: 'Climate', icon: Thermometer },
		{ id: 'security', label: 'Security', icon: Shield },
		{ id: 'water', label: 'Water', icon: Droplets }
	] as const;
	const everywhere = $derived(
		statusOf(
			placesOf(
				grouped,
				everyRoom(roomsInOrder, rooms.list),
				tabChoicesOf(household.doc.console?.tabs)
			),
			commands.pending
		)
	);

	// Cameras, where the house has any: a page of their own, lit while one sees something now.
	const cameras = $derived(Object.values(devices.byId).filter(isCamera));
	const seeing = $derived(
		cameras.some((d) => d.available && seesNow(camOf(d, devices.byId)) !== undefined)
	);

	// ---- Edit mode (N6), in the address (N5), as the standard frame has it ----
	const edit = followEdit();
	const key = $derived(edit.key);
	const editingHere = $derived(edit.here);

	// Bars that stick under the toolbar (Customise, Edit) follow its height.
	let barHeight = $state(52);
	$effect(() => {
		document.documentElement.style.setProperty('--header-h', `${barHeight}px`);
	});

	// ---- the two menus: the household's settings, and the person's own ----
	let menu = $state<'you' | 'house' | null>(null);
	let opener: HTMLElement | null = null;
	let menuBox = $state<HTMLElement>();
	const houseList = $derived(houseItems((s) => session.can(s), session.isAdmin));
	async function openMenu(which: 'you' | 'house', e: MouseEvent) {
		if (menu === which) return closeMenu();
		opener = e.currentTarget as HTMLElement;
		menu = which;
		await tick();
		menuBox?.focus();
	}
	function closeMenu(refocus = false) {
		menu = null;
		if (refocus) opener?.focus();
		opener = null;
	}
	function outside(e: PointerEvent) {
		if (over && !side?.contains(e.target as Node) && !collapser?.contains(e.target as Node))
			peek = false;
		if (menu === null || pressedInside(menuBox, opener)) return;
		const t = e.target as Node;
		if (menuBox?.contains(t) || opener?.contains(t)) return;
		closeMenu();
	}
	// The keyboard leaving a menu (Tab past its end, or back into the page from
	// the browser's own bar) closes it, as a click elsewhere does.
	function focusElsewhere(e: FocusEvent) {
		if (menu === null) return;
		const t = e.target as Node;
		if (menuBox?.contains(t) || opener?.contains(t)) return;
		closeMenu();
	}
	afterNavigate(() => {
		peek = false;
		if (menu !== null) closeMenu();
	});

	const alertCount = $derived(alerts.loud.length);
	const liveLabel = $derived(
		live.state === 'live'
			? 'Connected to homeCore'
			: live.state === 'connecting'
				? 'Connecting to homeCore'
				: 'homeCore is not answering'
	);
	const me = $derived(session.me?.username ?? '');
</script>

<svelte:window onkeydown={keys} onpointerdown={outside} onfocusin={focusElsewhere} />

<div class="console" class:folded class:over class:customizing>
	<a class="skip" href="#main" onclick={(e) => focusMain(e)}>Skip to content</a>
	<header class="tb" bind:offsetHeight={barHeight}>
		<button
			bind:this={collapser}
			class="hc-btn quiet icon small collapse"
			aria-label={folded ? 'Open the sidebar' : 'Fold the sidebar'}
			aria-expanded={!folded}
			title={folded ? 'Open the sidebar (Ctrl+\\)' : 'Fold the sidebar (Ctrl+\\)'}
			onclick={fold}
		>
			{#if folded}
				<PanelLeftOpen size={18} strokeWidth={1.9} aria-hidden="true" />
			{:else}
				<PanelLeftClose size={18} strokeWidth={1.9} aria-hidden="true" />
			{/if}
		</button>
		<a class="brand" href="/" title="Home"><Mark size={26} /><span>homeCore</span></a>
		<span
			class="live"
			data-state={live.state}
			role="status"
			aria-label={liveLabel}
			title={liveLabel}
		></span>
		<button
			class="find"
			aria-label="Search"
			title="Search (Ctrl+K)"
			onclick={() => (finder.open = true)}
		>
			<Search size={14} strokeWidth={2} aria-hidden="true" />
			<span class="words">Search devices, rooms, scenes</span>
			<kbd aria-hidden="true">Ctrl K</kbd>
		</button>
		<a
			class="hc-btn quiet small tbtn bell"
			href="/alerts"
			aria-label={alertCount > 0 ? `Alerts: ${alertCount}` : 'Alerts'}
			aria-current={pathname.startsWith('/alerts') ? 'page' : undefined}
		>
			<Bell size={16} strokeWidth={2} aria-hidden="true" />
			{#if alertCount > 0}<span class="count" aria-hidden="true"
					>{alertCount > 99 ? '99+' : alertCount}</span
				>{/if}
		</a>
		<AskButton variant="console" />
		{#if houseList.length > 0}
			<button
				class="hc-btn quiet icon small tbtn"
				aria-label="Household settings"
				aria-expanded={menu === 'house'}
				aria-haspopup="dialog"
				onclick={(e) => openMenu('house', e)}
			>
				<Settings size={17} strokeWidth={1.9} aria-hidden="true" />
			</button>
		{/if}
		<button
			class="avatar"
			aria-label="You: your own settings"
			aria-expanded={menu === 'you'}
			aria-haspopup="dialog"
			onclick={(e) => openMenu('you', e)}
		>
			<Avatar person={session.me?.id} name={me} size={34} />
		</button>
	</header>

	<div class="body">
		<nav class="src" bind:this={side} aria-label="Home and rooms">
			{#if inSettings}
				<a class="si" href="/" title="Back to the house">
					<ChevronLeft size={17} strokeWidth={1.9} aria-hidden="true" />
					<span class="lbl">Back to the house</span>
				</a>
				{#if !folded}
					<label class="find">
						<Search size={15} strokeWidth={1.9} aria-hidden="true" />
						<input
							type="search"
							bind:value={settingQuery}
							placeholder="Find a setting"
							aria-label="Find a setting"
						/>
					</label>
				{/if}
				{#each ['house', 'system'] as const as group (group)}
					{@const items = settingsList.filter((i) => i.group === group)}
					{#if items.length > 0}
						<span class="sep" aria-hidden="true"></span>
						<p class="sh">{group === 'house' ? 'House' : 'System'}</p>
						{#each items as item (item.slug)}
							{@const Icon = SETTINGS_ICONS[item.slug]}
							{@const n =
								item.slug === 'devices'
									? offlineCount
									: item.slug === 'alerts'
										? alertCount
										: item.slug === 'automations'
											? automationNeeds.count
											: 0}
							<a
								class="si"
								href={`/settings/${item.slug}`}
								aria-current={hereIn(item.slug) ? 'page' : undefined}
								title={item.label}
							>
								{#if Icon}<Icon size={17} strokeWidth={1.9} aria-hidden="true" />{/if}
								<span class="lbl">{item.label}</span>
								{#if n > 0}<span class="status bad num"
										>{n}{item.slug === 'devices' ? ' offline' : ''}</span
									>{/if}
							</a>
						{/each}
					{/if}
				{/each}
				{#if settingsList.length === 0}<p class="none">Nothing by that name.</p>{/if}
			{:else}
				<a
					class="si"
					href="/"
					aria-current={pathname === '/' ? 'page' : undefined}
					title="Whole home"
				>
					<House size={17} strokeWidth={1.9} aria-hidden="true" />
					<span class="lbl">Whole home</span>
				</a>
				<span class="sep" aria-hidden="true"></span>
				<p class="sh">Everywhere</p>
				{#each EVERYWHERE as v (v.id)}
					{@const s = everywhere[v.id]}
					<a
						class="si"
						href={`/everywhere/${v.id}`}
						aria-current={pathname === `/everywhere/${v.id}` ? 'page' : undefined}
						title={s.word ? `${v.label}: ${s.full ?? s.word}` : v.label}
					>
						<v.icon size={17} strokeWidth={1.9} aria-hidden="true" />
						<span class="lbl">{v.label}</span>
						<EverywhereStatus status={s} />
					</a>
				{/each}
				{#if cameras.length > 0}
					<a
						class="si"
						href="/cameras"
						aria-current={pathname === '/cameras' ? 'page' : undefined}
						title={seeing ? 'Cameras: one sees something now' : 'Cameras'}
					>
						<Cctv size={17} strokeWidth={1.9} aria-hidden="true" />
						<span class="lbl">Cameras</span>
						{#if seeing}<span class="seeing" aria-label="One sees something now"></span>{/if}
					</a>
				{/if}
				{#each pluginUis.pages( 'everywhere', EVERYWHERE.map((v) => v.id) ) as p (p.id)}
					{@const Drawn = PAGE_ICONS[String(p.slot.icon ?? '')] ?? AppWindow}
					<a
						class="si"
						href={`/everywhere/${p.id}`}
						aria-current={pathname === `/everywhere/${p.id}` ? 'page' : undefined}
						title={p.label}
					>
						<Drawn size={17} strokeWidth={1.9} aria-hidden="true" />
						<span class="lbl">{p.label}</span>
					</a>
				{/each}
				<span class="sep" aria-hidden="true"></span>
				{#if folded}
					<button class="si" aria-label="Rooms" title="Rooms" onclick={fold}>
						<DoorOpen size={17} strokeWidth={1.9} aria-hidden="true" />
					</button>
				{:else if roomsInOrder.length > 0}
					<p class="sh">Rooms</p>
					{#each roomsInOrder as r (r.id)}
						<a
							class="si room"
							href={`/rooms/${r.id}`}
							aria-current={pathname === `/rooms/${r.id}` ? 'page' : undefined}
							title={r.name}
							><RoomIcon name={household.iconOf(r.id)} size={16} /><span class="lbl">{r.name}</span
							><SideRoomStatus room={r.id} list={grouped.get(r.id) ?? []} /></a
						>
					{/each}
				{/if}
			{/if}
		</nav>

		<div class="stage" class:with-sheet={adding.page !== null}>
			<UnlockedBar />
			{#if back || heading.kicker || !heading.owned}
				<div class="head">
					<div class="titles">
						{#if back}<a class="back" href={back.href}
								><ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />{back.label}</a
							>{/if}
						{#if heading.kicker}<span class="kicker">{heading.kicker.long}</span>{/if}
						{#if !heading.owned}<h1>{title}</h1>{/if}
						{#if pathname === '/' && !editingHere}<HomePills />{/if}
					</div>
					{#if key !== null}<EditMenu pageKey={key} />{/if}
				</div>
			{/if}
			<main
				id="main"
				tabindex="-1"
				class:editing={editingHere}
				class:bleed={heading.owned && !editingHere && !inSettings}
			>
				{#if editingHere}<EditBar key={key!} />{/if}
				{#if key !== null && !editingHere && household.trouble}<p class="trouble" role="alert">
						{household.trouble}
					</p>{/if}
				{@render children()}
			</main>
		</div>
		<!-- The assistant's panel, loaded the first time it opens. -->
		{#if assistant.open}
			{#await import('#lib/pluginUi/AskPanel.svelte') then m}<m.default top="52px" />{/await}
		{/if}
	</div>

	{#if menu !== null}
		<div
			class="menu"
			role="dialog"
			tabindex="-1"
			aria-label={menu === 'you' ? 'Your settings' : 'Household settings'}
			bind:this={menuBox}
		>
			{#if menu === 'you'}
				<YouMenu close={() => closeMenu()} />
			{:else}
				<HouseMenu items={houseList} />
			{/if}
		</div>
	{/if}
	<DetailsHost />
	<SearchBox />
</div>

<style>
	.console {
		/* The console's surfaces, from the theme's colors: glass over the page. */
		--con-bar: color-mix(in srgb, var(--surface) 85%, transparent);
		--con-side: color-mix(in srgb, var(--side) 80%, transparent);
		--con-edge: color-mix(in srgb, var(--ink) 6%, transparent);
		--con-hover: color-mix(in srgb, var(--ink) 5%, transparent);
		--con-raise: color-mix(in srgb, var(--ink) 7%, transparent);
		--con-here: color-mix(in srgb, var(--accent) 15%, transparent);
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		background:
			radial-gradient(
				1200px 600px at 30% -10%,
				color-mix(in srgb, var(--accent) 9%, transparent),
				transparent 60%
			),
			var(--bg);
		color: var(--ink);
	}

	/* ---- the toolbar ---- */
	.tb {
		position: sticky;
		top: 0;
		z-index: 20;
		height: 52px;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
		padding: 0 14px;
		background: var(--con-bar);
		backdrop-filter: blur(20px);
		box-shadow: inset 0 -1px 0 var(--con-edge);
	}
	/* Nothing in the toolbar is squeezed or cut off; the search gives way first. */
	.tb > * {
		flex: none;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 9px;
		margin-right: var(--space-3);
		font-size: var(--text-row);
		font-weight: 800;
		letter-spacing: -0.01em;
		text-decoration: none;
		color: var(--ink);
	}
	.live {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--track-off);
		transition: background var(--quick);
	}
	.live[data-state='live'] {
		background: var(--track-on);
		box-shadow: 0 0 8px var(--track-on);
	}
	.live[data-state='offline'] {
		background: var(--alert);
	}
	.tb .find {
		flex: 1 1 120px;
		min-width: 36px;
		max-width: 360px;
		height: 32px;
		margin: 0 auto;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: 0 var(--space-3);
		overflow: hidden;
		white-space: nowrap;
		border: 0;
		border-radius: 9px;
		background: var(--con-hover);
		color: var(--ink-muted);
		font: 500 13px var(--font);
		text-align: left;
	}
	.find:hover {
		background: var(--con-raise);
	}
	.find .words {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.find kbd {
		font: 500 11px var(--font);
	}
	.tbtn[aria-expanded='true'],
	.tbtn[aria-current='page'] {
		background: var(--con-raise);
		color: var(--ink);
	}
	.count {
		color: var(--alert);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.avatar {
		width: 34px;
		height: 34px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
	}
	.avatar[aria-expanded='true'] {
		box-shadow: 0 0 0 2px var(--accent);
	}

	/* ---- the sidebar, and the rail it folds to ---- */
	.body {
		flex: 1;
		display: flex;
		min-height: 0;
	}
	.src {
		position: sticky;
		top: 52px;
		height: calc(100dvh - 52px);
		box-sizing: border-box;
		overflow-y: auto;
		flex: 0 0 250px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: var(--space-3) 10px;
		background: var(--con-side);
		box-shadow: inset -1px 0 0 var(--con-edge);
	}
	.sh {
		margin: 0;
		padding: var(--space-3) 10px 6px;
		font-size: var(--text-label);
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--ink-muted);
	}
	.sep {
		display: none;
	}
	.si {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		height: 32px;
		flex: none;
		box-sizing: border-box;
		padding: 0 10px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: color-mix(in srgb, var(--ink) 85%, transparent);
		font: 500 13px var(--font);
		text-align: left;
		text-decoration: none;
	}
	.si:hover {
		background: var(--con-hover);
	}
	.si[aria-current='page'] {
		background: var(--con-here);
		color: var(--ink);
		font-weight: 600;
	}
	.lbl {
		/* The view's name stays whole; a long word beside it gives way. */
		flex: none;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.src {
		scrollbar-width: thin;
		scrollbar-color: var(--line-strong) transparent;
	}
	.find {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex: none;
		height: var(--control-s);
		margin: var(--space-2) 0 0;
		padding: 0 10px;
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink-muted);
	}
	.find:focus-within {
		border-color: var(--accent);
	}
	.find input {
		flex: 1;
		min-width: 0;
		border: 0;
		outline: 0;
		background: none;
		font-size: var(--text-note);
	}
	.status.bad {
		margin-left: auto;
		font-size: var(--text-small);
		color: var(--state-bad-ink);
	}
	.none {
		margin: 0;
		padding: var(--space-3) 10px;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.seeing {
		margin-left: auto;
		width: 7px;
		height: 7px;
		flex: none;
		border-radius: 50%;
		background: #ffc46b;
		box-shadow: 0 0 8px #ffc46b;
	}
	/* The rail has no room for a count's words: the page says them. */
	.folded .src .status.bad {
		display: none;
	}
	.folded .seeing {
		position: absolute;
		top: 8px;
		right: 8px;
	}

	/* A tablet stood up: the sidebar over the page, the rail's room kept under it. */
	.over .body::before {
		content: '';
		flex: 0 0 64px;
	}
	.over .src {
		position: fixed;
		left: 0;
		width: 250px;
		z-index: 40;
		background: var(--side);
		box-shadow:
			inset -1px 0 0 var(--con-edge),
			12px 0 32px rgba(0, 0, 0, 0.45);
	}

	/* Folded: the rail of icons, the room list behind one button. */
	.customizing .src {
		display: none;
	}
	.folded .src {
		flex-basis: 64px;
		align-items: center;
		gap: 6px;
		padding: 14px 0;
	}
	.folded .si {
		position: relative;
		width: 42px;
		height: 42px;
		padding: 0;
		justify-content: center;
		border-radius: 12px;
		color: var(--ink-muted);
	}
	.folded .si[aria-current='page'] {
		background: color-mix(in srgb, var(--accent) 16%, transparent);
		color: var(--accent);
	}
	.folded .lbl,
	.folded .sh {
		display: none;
	}
	.folded .sep {
		display: block;
		width: 26px;
		height: 1px;
		margin: var(--space-1) 0;
		background: var(--con-edge);
	}

	/* ---- the page ---- */
	.stage {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.head {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: 18px 28px 10px;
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
	.kicker {
		font-size: var(--text-label);
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--ink-muted);
	}
	h1 {
		margin: 0;
		font-size: var(--text-title);
		font-weight: 800;
		letter-spacing: -0.02em;
	}
	main {
		flex: 1;
		padding: var(--space-2) 28px 28px;
	}
	.trouble {
		margin: 0 0 var(--space-3);
		font-size: var(--text-note);
		color: var(--alert);
	}
	/* A page that draws its own header (a room) runs edge to edge. */
	main.bleed {
		padding: 0;
	}
	main.editing {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		margin: 0 var(--space-2) var(--space-2);
		padding-top: var(--space-3);
		border-radius: var(--radius);
		box-shadow: inset 0 0 0 3px var(--accent);
	}
	/* Add's sheet sits under the page on a narrow screen and beside it on a wide one. */
	.stage.with-sheet {
		padding-bottom: 55dvh;
	}
	@media (min-width: 900px) {
		.stage.with-sheet {
			padding-bottom: 0;
			margin-right: 420px;
		}
	}

	/* ---- the menus, under the toolbar's right end ---- */
	.menu {
		position: fixed;
		top: 56px;
		right: 14px;
		z-index: 30;
		width: min(340px, calc(100vw - 28px));
		max-height: calc(100dvh - 70px);
		overflow-y: auto;
		box-sizing: border-box;
		padding: var(--space-2);
		border-radius: var(--r-l);
		background: color-mix(in srgb, var(--surface) 97%, transparent);
		backdrop-filter: blur(20px);
		box-shadow:
			0 30px 60px -10px rgba(0, 0, 0, 0.6),
			inset 0 1px 0 rgba(255, 255, 255, 0.1),
			0 0 0 1px var(--con-edge);
	}
	.menu:focus {
		outline: none;
	}

	/* A key to press means nothing to a finger. */
	@media (pointer: coarse) {
		.find kbd {
			display: none;
		}
	}
	/* ---- narrow screens: always the rail, the brand's mark alone ---- */
	@media (max-width: 760px) {
		.collapse,
		.brand span,
		.find kbd {
			display: none;
		}
		.brand {
			margin-right: var(--space-1);
		}
		.src {
			flex-basis: 56px;
			align-items: center;
			gap: 6px;
			padding: var(--space-3) 0;
		}
		.si {
			position: relative;
			width: 42px;
			height: 42px;
			padding: 0;
			justify-content: center;
			border-radius: 12px;
		}
		.lbl,
		.sh,
		.src :global(.status) {
			display: none;
		}
		.sep {
			display: block;
			width: 26px;
			height: 1px;
			margin: var(--space-1) 0;
			background: var(--con-edge);
		}
		.head {
			padding: 14px var(--space-4) var(--space-2);
		}
		main {
			padding: var(--space-2) 16px 24px;
		}
	}
	@media (max-width: 420px) {
		.tb {
			padding: 0 var(--space-2);
			gap: 6px;
		}
		.find .words {
			display: none;
		}
	}
</style>
