<!--
	Scenes (A1): every scene in the house as an admin's list, the way Devices
	lists devices (sceneList.ts). homeCore's own scenes (a set of devices and
	what to set each to) and the ones plugins bring (a Lutron button, a Hue
	room's scene), each saying who provides it and how it is now, where it can
	tell. A Hue scene in several rooms is one row that opens to each room's
	copy.

	The star puts a scene on Home's scenes row for the house (homeScenes.ts),
	for people who may change the house's content. Several at once: on Home or
	off it, or to a room (a plugin's scene; homeCore's have no room). A
	homeCore scene opens its editor, a plugin's its device page.
-->
<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Plus from '@lucide/svelte/icons/plus';
	import Search from '@lucide/svelte/icons/search';
	import Star from '@lucide/svelte/icons/star';
	import X from '@lucide/svelte/icons/x';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Play from '@lucide/svelte/icons/play';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { commands } from '#lib/commands.svelte.js';
	import ScenesTransfer from '#lib/components/admin/ScenesTransfer.svelte';
	import { scenes } from '#lib/scenes.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { household } from '#lib/household.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import SceneArt from '#lib/components/admin/SceneArt.svelte';
	import { cardFor } from '#lib/card.js';
	import ArrowDownUp from '@lucide/svelte/icons/arrow-down-up';
	import { clock } from '#lib/clock.svelte.js';
	import { moveDevices } from '#lib/deviceAdmin.js';
	import { withHomeScenes } from '#lib/homeScenes.js';
	import {
		lastRunText,
		providers,
		sceneCounts,
		sceneRows,
		shownScenes,
		sortScenes,
		withRefs,
		type Chip,
		type SceneRow,
		type SortKey
	} from '#lib/sceneList.js';

	// The filters and the sort live in the address, so Back returns to the same list.
	const params = $derived(page.url.searchParams);
	const chip = $derived((params.get('show') as Chip | null) ?? 'all');
	const from = $derived(params.get('from') ?? '');
	const sort = $derived((params.get('sort') as SortKey | null) ?? 'name');
	const desc = $derived(params.has('desc'));
	let query = $state(page.url.searchParams.get('q') ?? '');
	function set(changes: Record<string, string | null>) {
		const next = new URL(page.url.href);
		for (const [key, value] of Object.entries(changes)) {
			if (value === null || value === '') next.searchParams.delete(key);
			else next.searchParams.set(key, value);
		}
		void goto(`${next.pathname}${next.search}`, { replace: true, reset: false });
	}

	const homeRefs = $derived(household.doc.home?.scenes ?? []);
	let moving = $state(false);
	const rows = $derived(sceneRows(devices.byId, scenes.list, rooms.list, homeRefs));
	const shape = $derived({ from, query });
	const shown = $derived(sortScenes(shownScenes(rows, { ...shape, chip }), sort, desc));
	const tally = $derived(sceneCounts(rows, shape));
	const byFrom = $derived(providers(rows));
	const roomNames = $derived([...rooms.list].sort((a, b) => a.name.localeCompare(b.name)));

	const CHIPS: { id: Chip; label: string }[] = [
		{ id: 'all', label: 'All' },
		{ id: 'home', label: 'On Home' },
		{ id: 'active', label: 'Active' },
		{ id: 'noroom', label: 'No room' }
	];
	const COLUMNS: { id: SortKey; label: string }[] = [
		{ id: 'name', label: 'Name' },
		{ id: 'room', label: 'Room' },
		{ id: 'from', label: 'From' },
		{ id: 'now', label: 'Now' },
		{ id: 'run', label: 'Last run' },
		{ id: 'home', label: 'On Home' }
	];
	// No scene has been run since homeCore started: the column would be a row of blanks.
	const anyRun = $derived(shown.some((r) => r.lastRun || r.copies?.some((c) => c.lastRun)));
	const columns = $derived(anyRun ? COLUMNS : COLUMNS.filter((c) => c.id !== 'run'));
	// The icon a device's card draws, whatever it is doing now: for the devices a homeCore scene sets.
	const iconOf = (id: string) => {
		const d = devices.byId[id];
		return d ? cardFor({ ...d, attributes: {} }).icon : undefined;
	};
	// Sorted by room or by what provides them, the cards sit under a heading for each.
	const grouped = $derived.by(() => {
		const word = (r: SceneRow) => (sort === 'room' ? r.roomText : sort === 'from' ? r.from : '');
		const out: { title: string; rows: SceneRow[] }[] = [];
		for (const r of shown) {
			const last = out[out.length - 1];
			if (last && last.title === word(r)) last.rows.push(r);
			else out.push({ title: word(r), rows: [r] });
		}
		return out;
	});

	// ---- the house's Home row: the stars ----
	const mayHouse = $derived(session.can('content:write'));
	const mayMove = $derived(session.can('devices:write'));
	const starWhy =
		'Choosing Home’s scenes for everyone needs permission to change the house’s content';
	const putOnHome = (refs: string[], on: boolean) =>
		household.change((d) => withHomeScenes(d, withRefs(d.home?.scenes ?? [], refs, on)));

	// ---- a Hue scene's rooms, opened ----
	let open = $state<Record<string, boolean>>({});
	const flip = (key: string) => (open = { ...open, [key]: !open[key] });

	// ---- several at once, by ref; a Hue scene's row picks every copy ----
	let picked = $state<Record<string, boolean>>({});
	const present = $derived(new Set(rows.flatMap((r) => r.refs)));
	// Only what's shown: a row ticked, then hidden by a search, isn't acted on unseen.
	const visible = $derived(new Set(shown.flatMap((r) => r.refs)));
	const selected = $derived(
		Object.keys(picked).filter((r) => picked[r] && present.has(r) && visible.has(r))
	);
	const allPicked = (r: SceneRow) => r.refs.every((x) => picked[x]);
	const somePicked = (r: SceneRow) => r.refs.some((x) => picked[x]);
	const pick = (refs: string[], on: boolean) => {
		const next = { ...picked };
		for (const r of refs) next[r] = on;
		picked = next;
	};
	const allOn = $derived(shown.length > 0 && shown.every(allPicked));
	let busy = $state(false);
	let note = $state<string | null>(null);
	const scenesWord = (n: number) => (n === 1 ? 'One scene' : `${n} scenes`);

	// ---- run one from its row ----
	const mayRun = $derived(session.mayRunScenes);
	let running = $state<string | null>(null);
	async function run(r: SceneRow) {
		const target = r.refs[0]!;
		running = r.key;
		const result = target.startsWith('device:')
			? await commands.act(target.slice(7), 'activate')
			: await scenes.run(target.slice(target.indexOf(':') + 1));
		running = null;
		note =
			result === true
				? `${r.name} ran.`
				: `${r.name} didn't run${typeof result === 'string' ? `: ${result}` : ''}.`;
	}
	const made = $derived(rows.filter((r) => r.core).length);
	const facts = $derived(
		devices.loaded
			? `${rows.length === 1 ? 'One scene' : `${rows.length} scenes`} · ${rows.filter((r) => r.active).length} active now · ${made} made here, ${rows.length - made} from plugins`
			: undefined
	);

	async function bulkHome(on: boolean) {
		const n = selected.length;
		await putOnHome(selected, on);
		note = `${scenesWord(n)} ${on ? 'now on Home' : 'taken off Home'}.`;
		picked = {};
	}

	async function moveTo(roomId: string) {
		const room = rooms.list.find((r) => r.id === roomId) ?? null;
		const ids = selected.filter((r) => r.startsWith('device:')).map((r) => r.slice(7));
		const skipped = selected.length - ids.length;
		const skip =
			skipped > 0
				? ` ${skipped === 1 ? 'One homeCore scene was' : `${skipped} homeCore scenes were`} left as they are: homeCore’s own scenes have no room.`
				: '';
		if (ids.length === 0) return void (note = skip.trim());
		busy = true;
		const err = await moveDevices(ids, room?.name ?? null);
		busy = false;
		note = err ?? `${scenesWord(ids.length)} moved to ${room?.name ?? 'no room'}.${skip}`;
		if (!err) picked = {};
	}
</script>

{#snippet star(r: SceneRow)}
	<button
		type="button"
		class="star"
		class:on={r.onHome}
		aria-pressed={r.onHome}
		disabled={!mayHouse}
		title={mayHouse ? undefined : starWhy}
		aria-label={`${r.name}${r.copies || !r.room ? '' : `, ${r.room.name}`} on Home`}
		onclick={() => void putOnHome(r.refs, !r.onHome)}
		><Star size={17} fill={r.onHome ? 'currentColor' : 'none'} aria-hidden="true" /></button
	>
{/snippet}

{#snippet copyCount(r: SceneRow)}
	{@const n = r.copies?.filter((c) => c.onHome).length ?? 0}
	<span class="muted">{n > 0 ? `${n} of ${r.copies?.length}` : ''}</span>
{/snippet}

{#snippet nowCell(r: SceneRow)}
	{#if r.active}<span class="hc-state on">Active</span>{:else}<span class="muted">{r.now}</span
		>{/if}
{/snippet}

{#snippet runButton(r: SceneRow)}
	{#if !r.copies}
		<button
			type="button"
			class="hc-btn small"
			disabled={!mayRun || running !== null}
			title={mayRun ? undefined : 'You may look, not run scenes'}
			aria-label={`Run ${r.name}${r.room ? `, ${r.room.name}` : ''}`}
			onclick={() => void run(r)}
			><Play size={14} aria-hidden="true" />{running === r.key ? 'Running' : 'Run'}</button
		>
	{/if}
{/snippet}

{#if !session.can('scenes:write')}
	<p class="quiet">Scenes are for people who may change the house.</p>
{:else}
	<SettingsPage title="Scenes" {facts}>
		{#snippet actions()}
			<button
				type="button"
				class="hc-btn"
				aria-expanded={moving}
				aria-controls="scenes-move"
				onclick={() => (moving = !moving)}>Import or export</button
			>
			<a class="hc-btn go" href="/settings/scenes/new"
				><Plus size={16} aria-hidden="true" />New scene</a
			>
		{/snippet}
		{#if moving}
			<section class="hc-panel" id="scenes-move">
				<div class="hc-panel-head">
					<h2>Import or export scenes</h2>
					<span class="hc-small">A file of scenes, from this house or another</span>
				</div>
				<div class="hc-panel-body">
					<ScenesTransfer onadded={() => void scenes.load()} />
				</div>
			</section>
		{/if}
		<div class="hc-toolbar">
			<label class="search">
				<Search size={18} aria-hidden="true" />
				<input
					type="search"
					bind:value={query}
					onchange={() => set({ q: query.trim() })}
					placeholder="Name, room or what provides it"
					aria-label="Find a scene"
				/>
			</label>
			<div class="chips" role="group" aria-label="Show">
				{#each CHIPS as c (c.id)}
					<button
						type="button"
						class="hc-chip"
						class:on={chip === c.id}
						aria-pressed={chip === c.id}
						onclick={() => set({ show: c.id === 'all' ? null : c.id })}
						>{c.label} <span class="n">{tally[c.id]}</span></button
					>
				{/each}
			</div>
			<span class="grow"></span>
			<label class="from"
				>From
				<select
					class="hc-select"
					value={from}
					onchange={(e) => set({ from: e.currentTarget.value })}
				>
					<option value="">Any</option>
					{#each byFrom as p (p.id)}<option value={p.id}>{p.label} · {p.count}</option>{/each}
				</select>
			</label>
		</div>

		{#if note}<p class="note" role="status">{note}</p>{/if}

		{#if !devices.loaded}
			<p class="quiet">Loading scenes…</p>
		{:else if rows.length === 0}
			<section class="hc-panel">
				<div class="hc-empty">
					<strong>No scenes yet</strong>
					A scene sets several devices at once (Movie night, Bedtime) and can be run from Scenes or by
					an automation.
					<a class="hc-btn go" href="/settings/scenes/new"
						><Plus size={16} aria-hidden="true" />New scene</a
					>
				</div>
			</section>
		{:else if shown.length === 0}
			<p class="quiet">
				No scene matches{query.trim() ? ` “${query.trim()}”` : ' this filter'}.
				<button
					type="button"
					class="clear"
					onclick={() => {
						query = '';
						set({ q: null, show: null, from: null });
					}}>Show them all</button
				>
			</p>
		{:else}
			<div class="sortbar">
				<label class="all"
					><input
						type="checkbox"
						checked={allOn}
						onchange={() =>
							pick(
								shown.flatMap((r) => r.refs),
								!allOn
							)}
					/> Select all shown</label
				>
				<span class="grow"></span>
				<label class="from"
					>Sort by
					<select
						class="hc-select"
						value={sort}
						onchange={(e) =>
							set({ sort: e.currentTarget.value === 'name' ? null : e.currentTarget.value })}
					>
						{#each columns as c (c.id)}<option value={c.id}>{c.label}</option>{/each}
					</select>
				</label>
				<button
					type="button"
					class="hc-btn small quiet"
					aria-pressed={desc}
					onclick={() => set({ desc: desc ? null : '1' })}
					><ArrowDownUp size={14} aria-hidden="true" />{desc ? 'Reversed' : 'In order'}</button
				>
			</div>
			{#each grouped as g (g.title)}
				{#if g.title}
					<h2 class="hc-eyebrow group">{g.title} <span class="n">{g.rows.length}</span></h2>
				{/if}
				<ul class="cards" aria-label={g.title ? `Scenes: ${g.title}` : 'Scenes'}>
					{#each g.rows as r (r.key)}
						<li class="card" class:on={somePicked(r)} class:active={r.active}>
							<div class="top">
								<SceneArt art={r.art} {iconOf} active={r.active} />
								<input
									class="cb"
									type="checkbox"
									aria-label={`Select ${r.name}${r.copies ? `, all ${r.copies.length} rooms` : ''}`}
									checked={allPicked(r)}
									indeterminate={!allPicked(r) && somePicked(r)}
									onchange={() => pick(r.refs, !allPicked(r))}
								/>
								<span class="home"
									>{#if r.copies}{@render copyCount(r)}{:else}{@render star(r)}{/if}</span
								>
							</div>
							<div class="meta">
								{#if r.copies}
									<button
										type="button"
										class="disc nm"
										aria-expanded={!!open[r.key]}
										onclick={() => flip(r.key)}
										>{#if open[r.key]}<ChevronDown
												size={16}
												aria-hidden="true"
											/>{:else}<ChevronRight size={16} aria-hidden="true" />{/if}{r.name}</button
									>
								{:else}
									<a class="nm" href={r.href}>{r.name}</a>
								{/if}
								<span class="sub"
									><span class:none={r.noRoom && !r.copies}>{r.roomText}</span> ·
									<b>{r.from}</b>{r.detail ? ` · ${r.detail}` : ''}</span
								>
								<span class="foot">
									{@render nowCell(r)}
									{#if r.lastRun}<span class="muted">Ran {lastRunText(r.lastRun, clock.now)}</span
										>{/if}
									<span class="grow"></span>
									{@render runButton(r)}
								</span>
							</div>
							{#if r.copies && open[r.key]}
								<ul class="copies">
									{#each r.copies as c (c.key)}
										<li class:on={!!picked[c.key]}>
											<input
												type="checkbox"
												aria-label={`Select ${c.name}, ${c.roomText}`}
												checked={!!picked[c.key]}
												onchange={() => pick([c.key], !picked[c.key])}
											/>
											<span class="text">
												<a href={c.href} class:none={c.noRoom}>{c.roomText}</a>
												<span class="sub"
													>{c.detail || c.from}{c.lastRun
														? ` · ran ${lastRunText(c.lastRun, clock.now)}`
														: ''}</span
												>
											</span>
											{@render nowCell(c)}
											{@render star(c)}
											{@render runButton(c)}
										</li>
									{/each}
								</ul>
							{/if}
						</li>
					{/each}
				</ul>
			{/each}
		{/if}
		{#if shown.length > 0}
			<p class="quiet">
				{shown.length} of {tally.all} shown.{mayHouse
					? ''
					: ' Choosing which go on Home for everyone is for people who may change the house’s content.'}
			</p>
		{/if}
	</SettingsPage>

	{#if selected.length > 0}
		<div class="bulk" role="region" aria-label="Selected scenes">
			<strong>{selected.length} selected</strong>
			{#if mayHouse}
				<button type="button" disabled={busy} onclick={() => bulkHome(true)}>Show on Home</button>
				<button type="button" disabled={busy} onclick={() => bulkHome(false)}>Take off Home</button>
			{/if}
			{#if mayMove}
				<label
					>Move to
					<select
						disabled={busy}
						value=""
						onchange={(e) => {
							const v = e.currentTarget.value;
							e.currentTarget.value = '';
							if (v !== '') void moveTo(v === '-' ? '' : v);
						}}
					>
						<option value="">Choose a room…</option>
						{#each roomNames as room (room.id)}<option value={room.id}>{room.name}</option>{/each}
						<option value="-">No room</option>
					</select>
				</label>
			{/if}
			<button type="button" class="clear" aria-label="Clear selection" onclick={() => (picked = {})}
				><X size={18} aria-hidden="true" /></button
			>
		</div>
	{/if}
{/if}

<style>
	.search {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex: 1 1 260px;
		max-width: 320px;
		height: var(--control);
		padding: 0 var(--space-3);
		border-radius: var(--r-m);
		background: var(--surface);
		border: 1px solid var(--line);
		color: var(--ink-muted);
	}
	.search:focus-within {
		border-color: var(--accent);
	}
	.search input {
		flex: 1;
		min-width: 0;
		border: none;
		background: none;
		outline: none;
		color: var(--ink);
		font: inherit;
		font-size: var(--text-note);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.n {
		opacity: 0.7;
		font-variant-numeric: tabular-nums;
	}
	.from {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	select {
		height: var(--control);
		padding: 0 var(--space-2);
		border-radius: var(--r-m);
		border: 1px solid var(--line-strong);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
	}
	.note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface);
		font-size: var(--text-note);
	}
	.grow {
		flex: 1;
	}
	.quiet,
	.muted {
		color: var(--ink-muted);
	}
	.quiet {
		margin: 0;
		font-size: var(--text-note);
	}
	.quiet .clear {
		margin-left: 6px;
		padding: 0;
		border: none;
		background: none;
		color: var(--accent);
		font: inherit;
		font-weight: 600;
	}

	/* ---- the table ---- */
	.sortbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.all {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	.group {
		margin: var(--space-2) 0 0;
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr));
		gap: var(--space-3);
		align-items: start;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
		padding: var(--space-2);
		border: 1px solid var(--card-line);
		border-radius: var(--r-l);
		background: var(--surface);
	}
	.card.active {
		border-color: var(--state-on);
	}
	.card.on {
		background: var(--nav-on);
	}
	/* One opened to its rooms takes the row, so each room's line has room. */
	.card:has(.copies) {
		grid-column: 1 / -1;
	}
	.card:has(.copies) .top {
		max-width: 320px;
	}
	.top {
		position: relative;
	}
	.top .cb {
		position: absolute;
		top: 6px;
		left: 6px;
		width: 18px;
		height: 18px;
	}
	.top .home {
		position: absolute;
		top: 0;
		right: 0;
		display: grid;
		place-items: center;
		min-width: 36px;
		height: 36px;
		border-radius: var(--r-pill);
		background: color-mix(in srgb, var(--surface) 80%, transparent);
		font-size: var(--text-small);
	}
	.top .home:empty,
	.top .home:has(.muted:empty) {
		display: none;
	}
	.meta {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		padding: 0 var(--space-1) var(--space-1);
	}
	.nm {
		color: var(--ink);
		font-weight: 600;
		text-decoration: none;
		overflow-wrap: anywhere;
	}
	a.nm:hover,
	.copies a:hover {
		text-decoration: underline;
	}
	.disc {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		font-weight: 600;
		text-align: left;
		cursor: pointer;
	}
	.disc :global(svg) {
		flex: none;
		color: var(--ink-muted);
	}
	.sub {
		color: var(--ink-muted);
		font-size: var(--text-small);
	}
	.sub b {
		font-weight: 600;
		color: var(--ink-2);
	}
	.none {
		color: var(--state-bad-ink);
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		min-height: 32px;
		margin-top: var(--space-1);
		font-size: var(--text-small);
	}
	.copies {
		margin: 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--card-line);
	}
	.copies li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		padding: var(--space-2) var(--space-1);
	}
	.copies li + li {
		border-top: 1px solid var(--card-line);
	}
	.copies li.on {
		background: var(--nav-on);
	}
	.copies .text {
		flex: 1 1 160px;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.copies a {
		color: var(--ink);
		font-weight: 600;
		text-decoration: none;
	}
	.star {
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
		border: 0;
		border-radius: 18px;
		background: none;
		color: var(--ink-muted);
	}
	.star.on {
		color: var(--accent);
	}
	.star:hover:not(:disabled) {
		background: color-mix(in srgb, var(--ink) 8%, transparent);
	}
	.star:disabled {
		opacity: 0.45;
	}

	.bulk {
		position: sticky;
		bottom: calc(72px + env(safe-area-inset-bottom));
		z-index: 3;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-3);
		margin-top: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius);
		background: var(--ink);
		color: var(--bg);
		box-shadow: var(--shadow);
	}
	@media (min-width: 700px) and (orientation: landscape), (min-width: 1100px) {
		.bulk {
			bottom: var(--space-4);
		}
	}
	.bulk strong {
		flex: 1;
	}
	.bulk label {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.bulk > button:not(.clear) {
		height: 38px;
		padding: 0 16px;
		border-radius: 19px;
		border: none;
		background: var(--bg);
		color: var(--ink);
		font: inherit;
		font-weight: 700;
	}
	.bulk .clear {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 38px;
		height: 38px;
		border-radius: 19px;
		border: 1px solid color-mix(in srgb, var(--bg) 40%, transparent);
		background: none;
		color: var(--bg);
	}
</style>
