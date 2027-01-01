<!--
	Devices (A1): every device the house has, as an admin's list — what's
	wrong first (no room, battery low, offline), by plugin, and several at
	once: move them to a room, or delete them. Each opens its own page.
-->
<script lang="ts">
	import { fullDateOf } from '#lib/when.js';
	import { onMount } from 'svelte';
	import { onReturn } from '#lib/refresh.js';
	import { live } from '#lib/live.svelte.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Download from '@lucide/svelte/icons/download';
	import Icon from '#lib/components/Icon.svelte';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { devices } from '#lib/devices.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { core } from '#lib/core.svelte.js';
	import { isModeId } from '#lib/coreIds.js';
	import { wide } from '#lib/wide.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import {
		counts,
		kinds,
		placeOf,
		pluginLabel,
		plugins,
		rowsOf,
		segments,
		shownRows,
		type Filter
	} from '#lib/inventory.js';
	import DeviceBand from '#lib/components/admin/DeviceBand.svelte';
	import { deleteDevices, moveDevices } from '#lib/deviceAdmin.js';
	import {
		REPLACE_HELP,
		REPLACE_SINCE,
		cleanedLines,
		deleteLists,
		stillOnQuestion,
		turnedOffLine,
		loadUsesOf,
		mergeCleaned
	} from '#lib/deviceReplace.js';
	import { isSystemDevice } from '#lib/summary.js';

	// The filter lives in the address, so Back returns to the same list.
	const params = $derived(page.url.searchParams);
	const filter = $derived((params.get('show') as Filter | null) ?? 'all');
	const plugin = $derived(params.get('plugin') ?? '');
	const scenes = $derived(params.has('scenes'));
	const kind = $derived(params.get('kind') ?? '');
	let query = $state(page.url.searchParams.get('q') ?? '');
	function set(key: string, value: string | null) {
		const next = new URL(page.url.href);
		if (value === null || value === '') next.searchParams.delete(key);
		else next.searchParams.set(key, value);
		void goto(`${next.pathname}${next.search}`, { replace: true, reset: false });
	}

	const rows = $derived(rowsOf(devices.byId, rooms.list, clock.now));
	const shape = $derived({ plugin, scenes, query, kind });
	const shown = $derived(shownRows(rows, { ...shape, filter }));
	// A long house is drawn a hundred at a time; choosing and Export still take all that match.
	const PAGE = 100;
	let limit = $state(PAGE);
	const drawn = $derived(shown.slice(0, limit));
	$effect(() => {
		void filter;
		void shape;
		limit = PAGE;
	});
	const tally = $derived(counts(rows, shape));
	const byPlugin = $derived(plugins(rows, scenes));
	const sceneCount = $derived(rows.filter((r) => r.scene).length);
	// The band above the list: the whole house, whatever the list is narrowed to.
	const whole = $derived(counts(rows, { plugin: '', scenes, query: '' }));
	const kindParts = $derived(segments(kinds(rows, scenes), 8));
	const pluginParts = $derived(segments(byPlugin, 8));
	// A kind is its own filter: searching for "Light" would also find a switch
	// named Garage Lights and the lightning sensor.
	const pickKind = (label: string) => set('kind', label);
	const facts = $derived(
		devices.loaded
			? [
					tally.all === 1 ? 'One device' : `${tally.all} devices`,
					tally.offline ? `${tally.offline} offline` : 'none offline',
					tally.battery
						? tally.battery === 1
							? 'one battery low'
							: `${tally.battery} batteries low`
						: '',
					tally.noroom ? `${tally.noroom} in no room` : ''
				]
					.filter(Boolean)
					.join(' · ')
			: undefined
	);
	const roomNames = $derived([...rooms.list].sort((a, b) => a.name.localeCompare(b.name)));

	const CHIPS: { id: Filter; label: string }[] = [
		{ id: 'all', label: 'All' },
		{ id: 'noroom', label: 'No room' },
		{ id: 'battery', label: 'Battery low' },
		{ id: 'offline', label: 'Offline' }
	];

	// ---- devices a plugin no longer reports (homeCore's count, a guess) ----
	interface Orphans {
		total_orphans: number;
		plugins: {
			plugin_id: string;
			plugin_reports: number;
			core_holds: number;
			suspects: { device_id: string; name: string; stale_secs?: number }[];
		}[];
	}
	let orphans = $state<Orphans | null>(null);
	// Plugin devices someone removed, kept out until brought back (homeCore 0.1.82).
	interface Removed {
		device_id: string;
		plugin_id: string;
		name: string;
		removed_at: string;
	}
	let removed = $state<Removed[] | null>(null);
	// Deleted devices follow the search too (#81).
	const shownRemoved = $derived(
		(removed ?? []).filter((r) =>
			query.trim()
				? `${r.name} ${pluginLabel(r.plugin_id)} ${r.device_id}`
						.toLowerCase()
						.includes(query.trim().toLowerCase())
				: true
		)
	);
	const loadRemoved = async () => {
		const res = await fetch('/api/v1/devices/removed').catch(() => null);
		removed = res?.ok ? ((await res.json()) as Removed[]) : null;
	};
	async function loadOrphans() {
		const res = await fetch('/api/v1/devices/orphaned').catch(() => null);
		if (res?.ok) orphans = (await res.json()) as Orphans;
	}
	onMount(() => {
		void loadRemoved();
		void loadOrphans();
		// A device removed now joins Removed; one removed elsewhere, too.
		const stop = live.listen((frame) => {
			if ((frame as { type: string }).type === 'device_removed') void loadRemoved();
		});
		const away = onReturn(() => {
			void loadRemoved();
			void loadOrphans();
		});
		return () => {
			stop();
			away();
		};
	});
	async function bringBack(r: Removed) {
		const res = await fetch(`/api/v1/devices/removed/${encodeURIComponent(r.device_id)}`, {
			method: 'DELETE'
		}).catch(() => null);
		note = res?.ok
			? `${r.name} comes back the next time ${pluginLabel(r.plugin_id)} reports it.`
			: 'homeCore didn’t bring it back.';
		await loadRemoved();
	}
	const selectOrphans = (ids: string[]) => {
		const next = { ...picked };
		for (const id of ids) next[id] = true;
		picked = next;
	};

	// ---- several at once ----
	let picked = $state<Record<string, boolean>>({});
	const selected = $derived(Object.keys(picked).filter((id) => picked[id] && devices.byId[id]));
	const allOn = $derived(shown.length > 0 && shown.every((r) => picked[r.id]));
	const toggleAll = () => {
		const next = { ...picked };
		for (const r of shown) next[r.id] = !allOn;
		picked = next;
	};
	let busy = $state(false);
	let note = $state<string | null>(null);

	async function moveTo(roomId: string) {
		const room = rooms.list.find((r) => r.id === roomId) ?? null;
		// A mode has no room to be in: it is left where it is, and said so.
		const movable = selected.filter((id) => !isSystemDevice(devices.byId[id]!));
		const left = selected.length - movable.length;
		const skip =
			left > 0
				? ` ${left === 1 ? 'One is' : `${left} are`} homeCore’s own and ${left === 1 ? 'has' : 'have'} no room, so ${left === 1 ? 'it was' : 'they were'} left as ${left === 1 ? 'it is' : 'they are'}.`
				: '';
		if (movable.length === 0) {
			note = `Nothing moved.${skip}`;
			return;
		}
		busy = true;
		const err = await moveDevices(movable, room?.name ?? null);
		busy = false;
		note =
			err ??
			`${movable.length === 1 ? 'One device' : `${movable.length} devices`} moved to ${room?.name ?? 'no room'}.${skip}`;
		if (!err) picked = {};
	}

	/** One device into a room, from its own row. */
	async function setRoom(id: string, roomId: string) {
		const room = rooms.list.find((r) => r.id === roomId);
		if (!room) return;
		const err = await moveDevices([id], room.name);
		note = err ?? `${rows.find((r) => r.id === id)?.name ?? 'It'} is in ${room.name} now.`;
	}

	/** What the list shows now, as a CSV file from the browser. */
	function exportShown() {
		const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
		const lines = [
			['Name', 'Kind', 'Room', 'Plugin', 'Now', 'Last heard', 'Id'],
			...shown.map((r) => [
				r.name,
				r.kindLabel,
				r.room?.name ?? '',
				r.pluginLabel,
				r.offline ? 'Offline' : r.now,
				r.seen,
				r.id
			])
		];
		const url = URL.createObjectURL(
			new Blob([lines.map((l) => l.map(cell).join(',')).join('\n') + '\n'], { type: 'text/csv' })
		);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'homecore-devices.csv';
		document.body.append(a);
		a.click();
		a.remove();
		// Safari starts a download a moment after the click: a link revoked now saves nothing.
		setTimeout(() => URL.revokeObjectURL(url), 10_000);
		note = `Saved ${shown.length === 1 ? 'one device' : `${shown.length} devices`} to your downloads.`;
	}

	// Asked with the page, so homeCore's version is known by the time Delete is pressed.
	$effect(() => core.load());
	const asksUses = $derived(core.since(REPLACE_SINCE) && session.can('automations:read'));
	/** What a deletion also changed, said until the next one or until closed. */
	let tidied = $state<{ title: string; lines: string[] } | null>(null);
	async function remove() {
		const ids = [...selected];
		const names = ids.map((id) => rows.find((r) => r.id === id)?.name ?? id);
		const many = names.length > 1;
		const fromPlugins = ids.filter((id) => !devices.byId[id]?.plugin_id?.startsWith('core.'));
		// What uses them, asked of homeCore now, so the question says what goes with them.
		// Modes too: a plugin's settings may follow one.
		const told = asksUses ? await loadUsesOf(ids) : null;
		const on = Object.fromEntries(ids.map((id) => [id, devices.byId[id]?.attributes?.on]));
		const using = told ? deleteLists(told.uses, many, on) : null;
		const yes = await ask({
			title: `Delete ${many ? `${names.length} devices` : names[0]}?`,
			body: many
				? names.slice(0, 8).join(', ') + (names.length > 8 ? `, and ${names.length - 8} more` : '')
				: undefined,
			lost: [
				many
					? 'Their names and rooms in homeCore go; recorded history stays.'
					: 'Its name and room in homeCore go; its recorded history stays.',
				...(fromPlugins.length > 0
					? [
							removed !== null
								? 'A plugin that still reports one doesn’t bring it back: it’s listed under Deleted, to bring back.'
								: 'A plugin that still reports one brings it back as new on its next report. Remove it in the plugin (or its hub) first.'
						]
					: []),
				...(using ? using.lost : []),
				...(!told || told.error
					? [
							(told?.error
								? `homeCore did not say what uses ${told.missed === 1 ? 'one of them' : `${told.missed} of them`} (${told.error}). `
								: '') +
								`Automations that name ${many ? 'them' : 'it'} are turned off until someone changes them.`
						]
					: [])
			],
			lists: using?.lists.map((g) => ({
				heading: g.heading,
				items: g.rows.map((r) => r.name)
			})),
			go: 'Delete',
			danger: true,
			typed: names.length > 5 ? 'delete' : undefined
		});
		if (!yes) return;
		busy = true;
		let done = await deleteDevices(ids);
		busy = false;
		tidied = null;
		if (done.error) return void (note = done.error);
		// Switches a plugin controls that could not be turned off stayed: asked
		// about by themselves, in so many words.
		const kept = done.stillOn ?? [];
		let left = 0;
		if (kept.length > 0) {
			const anyway = await ask({
				...stillOnQuestion(kept),
				go: kept.length === 1 ? 'Delete anyway' : 'Delete them anyway',
				danger: true
			});
			if (anyway) {
				busy = true;
				const rest = await deleteDevices(
					kept.map((k) => k.device_id),
					true
				);
				busy = false;
				if (rest.error) return void (note = rest.error);
				done = {
					error: null,
					rules: [...new Set([...done.rules, ...rest.rules])],
					cleaned: { ...done.cleaned, ...rest.cleaned },
					plugins: done.plugins,
					turnedOff: { ...done.turnedOff, ...rest.turnedOff }
				};
			} else left = kept.length;
		}
		const gone = names.length - left;
		const nameOf = (id: string) => names[ids.indexOf(id)] ?? id;
		const title =
			gone === 0
				? 'Nothing deleted'
				: many
					? `${gone} ${gone === 1 ? 'device' : 'devices'} deleted`
					: `Deleted ${names[0]}`;
		const lines = [
			...kept.slice(0, left).map((k) => `${k.name} was not deleted: it may still be on.`),
			...Object.entries(done.turnedOff ?? {}).flatMap(([id, t]) => turnedOffLine(t, nameOf(id))),
			...cleanedLines(done.rules, mergeCleaned(done.cleaned), many, done.plugins)
		];
		note = lines.length > 0 ? null : `${title}.`;
		if (lines.length > 0) tidied = { title, lines };
		picked = {};
	}
</script>

{#snippet nowCell(r: (typeof rows)[number])}
	{#if r.offline}
		<span class="hc-state bad">Offline</span>
	{:else if r.warn}
		<span class="hc-state bad">{r.now}</span>
	{:else if r.now}
		<span class="muted">{r.now}</span>
	{:else}
		<span class="muted">Nothing to report</span>
	{/if}
{/snippet}

{#if !session.can('devices:write')}
	<p class="quiet">Settings are for people who may change the house.</p>
{:else}
	<SettingsPage title="Devices" {facts}>
		{#snippet actions()}
			<button type="button" class="hc-btn" disabled={shown.length === 0} onclick={exportShown}
				><Download size={16} aria-hidden="true" />Export</button
			>
		{/snippet}
		{#if devices.loaded && whole.all > 0}
			<DeviceBand
				byKind={kindParts}
				byPlugin={pluginParts}
				total={whole.all}
				offline={whole.offline}
				battery={whole.battery}
				{kind}
				{plugin}
				{filter}
				onkind={pickKind}
				onplugin={(id) => set('plugin', id)}
				onshow={(f) => set('show', filter === f ? null : f)}
			/>
		{/if}
		<div class="hc-toolbar">
			<label class="search">
				<Search size={18} aria-hidden="true" />
				<input
					type="search"
					bind:value={query}
					onchange={() => set('q', query.trim())}
					placeholder="Name, room, kind or id"
					aria-label="Find a device"
				/>
			</label>
			<div class="chips" role="group" aria-label="Show">
				{#each CHIPS as c (c.id)}
					<button
						type="button"
						class="hc-chip"
						class:on={filter === c.id}
						aria-pressed={filter === c.id}
						onclick={() => set('show', c.id === 'all' ? null : c.id)}
						>{c.label} <span class="n">{tally[c.id]}</span></button
					>
				{/each}
			</div>
			{#if kind}
				<button
					type="button"
					class="hc-chip on"
					aria-label={`Only ${kind}: show every kind`}
					onclick={() => set('kind', null)}>Only {kind} <X size={14} aria-hidden="true" /></button
				>
			{/if}
			<span class="grow"></span>
			<!-- On a phone too: the chips wrap, the filters follow below them (#82). -->
			<label class="pick"
				>Plugin
				<select
					class="hc-select"
					value={plugin}
					onchange={(e) => set('plugin', e.currentTarget.value)}
				>
					<option value="">Any</option>
					{#each byPlugin as p (p.id)}<option value={p.id}>{p.label} · {p.count}</option>{/each}
				</select>
			</label>
			{#if sceneCount > 0}
				<label class="pick check"
					><input
						type="checkbox"
						role="switch"
						class="hc-switch"
						checked={scenes}
						onchange={(e) => set('scenes', e.currentTarget.checked ? '1' : null)}
					/>
					Include {sceneCount} plugin scenes</label
				>
			{/if}
		</div>

		{#if note}<p class="note" role="status">{note}</p>{/if}
		{#if tidied}
			<section class="hc-panel tidied" role="status">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">{tidied.title}</h2>
					<button type="button" class="hc-btn small quiet" onclick={() => (tidied = null)}
						>Close</button
					>
				</div>
				<ul class="hc-list">
					{#each tidied.lines as line, i (i)}<li class="hc-item">
							<span class="hc-item-body">{line}</span>
						</li>{/each}
				</ul>
				<div class="hc-panel-body">
					<p class="hc-small">
						Recorded history stays. <a href={REPLACE_HELP} target="_blank" rel="noreferrer"
							>What deleting a device changes</a
						>
					</p>
				</div>
			</section>
		{/if}

		{#if orphans && orphans.total_orphans > 0 && !query.trim()}
			<!-- One line, opened to read (#80): it used to take a phone's first two screens. -->
			<details class="hc-notice orphans" aria-label="Devices plugins no longer report">
				<summary
					><TriangleAlert size={18} aria-hidden="true" /><span class="hc-notice-text"
						><strong
							>{orphans.total_orphans === 1
								? 'One device may be gone'
								: `${orphans.total_orphans} devices may be gone`}</strong
						><span class="hc-small"
							>Their plugins no longer report them: {orphans.plugins
								.map((p) => `${pluginLabel(p.plugin_id)} ${p.suspects.length}`)
								.join(', ')}</span
						></span
					><span class="hc-btn small more"
						>Review {orphans.total_orphans === 1 ? 'it' : 'them'}</span
					></summary
				>
				{#each orphans.plugins as p (p.plugin_id)}
					<div>
						<span class="why">
							<strong
								>{pluginLabel(p.plugin_id)} reports {p.plugin_reports} devices; homeCore holds {p.core_holds}.</strong
							>
							The {p.core_holds - p.plugin_reports === 1 ? 'one' : p.core_holds - p.plugin_reports} heard
							from longest ago {p.suspects.length === 1 ? 'is' : 'are'} probably gone:
							{p.suspects.map((x) => x.name).join(', ')}. Check before deleting: it’s a count, not a
							certainty.
						</span>
						<button
							type="button"
							class="hc-btn small"
							onclick={() => selectOrphans(p.suspects.map((x) => x.device_id))}
							>Select {p.suspects.length === 1 ? 'it' : 'them'}</button
						>
					</div>
				{/each}
			</details>
		{/if}

		{#if !devices.loaded}
			<p class="quiet">Loading devices…</p>
		{:else if rows.length === 0}
			<section class="hc-panel">
				<div class="hc-empty">
					<strong>No devices yet</strong>
					Devices show here as plugins find them.
					<a class="hc-btn go" href="/settings/plugins">Open Plugins</a>
				</div>
			</section>
		{:else if shown.length === 0}
			<section class="hc-panel">
				<div class="hc-empty">
					<strong>No device matches{query.trim() ? ` “${query.trim()}”` : ' this filter'}</strong>
					Try another name, or clear the filters.
					<button
						type="button"
						class="hc-btn"
						onclick={() => {
							query = '';
							set('q', null);
							set('show', null);
						}}>Show them all</button
					>
				</div>
			</section>
		{:else if wide.current}
			<div class="hc-panel tablewrap">
				<table class="hc-data" aria-label="Devices" data-wide-only>
					<thead>
						<tr>
							<th class="cb"
								><input
									type="checkbox"
									aria-label="Select all shown"
									checked={allOn}
									onchange={toggleAll}
								/></th
							>
							<th>Name</th>
							<th>Kind</th>
							<th>Room</th>
							<th>Plugin</th>
							<th>Now</th>
							<th>Last heard</th>
						</tr>
					</thead>
					<tbody>
						{#each drawn as r (r.id)}
							<tr class:on={picked[r.id]}>
								<td class="cb"
									><input
										type="checkbox"
										aria-label={`Select ${r.name}`}
										checked={!!picked[r.id]}
										onchange={() => (picked = { ...picked, [r.id]: !picked[r.id] })}
									/></td
								>
								<td class="name"
									><a class="namecell" href={`/settings/devices/${encodeURIComponent(r.id)}`}
										><span class="hc-item-icon" aria-hidden="true"
											><Icon name={r.icon} size={17} /></span
										><span class="nm">{r.name}</span></a
									></td
								>
								<td class="muted">{r.kindLabel}</td>
								<td
									>{#if r.room}{r.room.name}{:else if r.system}<span
											class="muted"
											title="One of homeCore’s own. It belongs to the house, not a room."
											>{placeOf(r)}</span
										>{:else if roomNames.length > 0}<select
											class="hc-select setroom"
											aria-label={`Set a room for ${r.name}`}
											value=""
											onchange={(e) => setRoom(r.id, e.currentTarget.value)}
										>
											<option value="">Set room</option>
											{#each roomNames as room (room.id)}<option value={room.id}>{room.name}</option
												>{/each}
										</select>{:else}<span class="none">No room</span>{/if}</td
								>
								<td class="muted">{r.pluginLabel}</td>
								<td>{@render nowCell(r)}</td>
								<td class="muted">{r.seen}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}
			<ul class="hc-panel hc-list phone">
				{#each drawn as r (r.id)}
					<li>
						<a class="hc-item" href={`/settings/devices/${encodeURIComponent(r.id)}`}>
							<span class="hc-item-icon" aria-hidden="true"><Icon name={r.icon} size={17} /></span>
							<span class="hc-item-body">
								{r.name}
								<span class="hc-small"
									>{placeOf(r)} · {r.pluginLabel}{r.now && !r.warn ? ` · ${r.now}` : ''}</span
								>
								{#if r.warn}<span class="hc-state bad">{r.now}</span>{/if}
							</span>
							<ChevronRight size={18} aria-hidden="true" />
						</a>
						{#if !r.room && roomNames.length > 0}
							<select
								class="hc-select setroom"
								aria-label={`Set a room for ${r.name}`}
								value=""
								onchange={(e) => setRoom(r.id, e.currentTarget.value)}
							>
								<option value="">Set room</option>
								{#each roomNames as room (room.id)}<option value={room.id}>{room.name}</option
									>{/each}
							</select>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		{#if shown.length > 0}
			<div class="paging">
				<p class="quiet">
					1 to {drawn.length} of {shown.length}{shown.length === tally.all
						? ''
						: ` shown, ${tally.all} in all`}{scenes || sceneCount === 0
						? ''
						: `, not counting ${sceneCount} plugin scenes`}
				</p>
				{#if drawn.length < shown.length}
					<button type="button" class="hc-btn small" onclick={() => (limit += PAGE)}
						>Show {Math.min(PAGE, shown.length - drawn.length)} more</button
					>
					<button type="button" class="hc-btn small quiet" onclick={() => (limit = shown.length)}
						>Show all</button
					>
				{/if}
			</div>
		{/if}

		{#if shownRemoved.length}
			<section class="hc-panel" aria-label="Deleted devices">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">Deleted</h2>
					<span class="hc-small">{shownRemoved.length}</span>
				</div>
				<p class="hc-small lead">
					Their plugins still report them, but they’re kept out. Bring one back and it returns the
					next time its plugin reports it, with its history.
				</p>
				<ul class="hc-list">
					{#each shownRemoved as r (r.device_id)}
						<li class="hc-item">
							<span class="hc-item-body">
								{r.name}
								<span class="hc-small"
									>{pluginLabel(r.plugin_id)} · removed {fullDateOf(r.removed_at)}</span
								>
							</span>
							<button type="button" class="hc-btn small" onclick={() => bringBack(r)}
								>Bring back</button
							>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</SettingsPage>

	{#if selected.length > 0}
		<div class="bulk" role="region" aria-label="Selected devices">
			<strong>{selected.length} selected</strong>
			<label
				>Move to
				<select
					class="hc-select"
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
			<button type="button" class="hc-btn danger" disabled={busy} onclick={remove}>Delete</button>
			<button
				type="button"
				class="hc-btn icon quiet clear"
				aria-label="Clear selection"
				onclick={() => (picked = {})}><X size={18} aria-hidden="true" /></button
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
	.pick {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	.check {
		color: var(--ink);
	}
	.note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface);
		font-size: var(--text-note);
	}
	.orphans {
		display: block;
	}
	.orphans summary {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		cursor: pointer;
		list-style: none;
	}
	.orphans summary::-webkit-details-marker {
		display: none;
	}
	.orphans summary :global(svg) {
		flex: none;
		color: var(--state-on-ink);
	}
	.orphans summary .hc-notice-text {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}
	.setroom {
		width: 100%;
		max-width: 160px;
	}
	.orphans[open] .more {
		display: none;
	}
	.orphans div {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		margin-top: var(--space-3);
		padding-top: var(--space-3);
		border-top: 1px solid var(--card-line);
	}
	.why {
		flex: 1 1 280px;
		min-width: 0;
		font-size: var(--text-note);
		line-height: 20px;
		color: var(--ink-2);
	}
	.why strong {
		display: block;
		color: var(--ink);
	}
	.tablewrap {
		overflow: hidden;
	}
	table {
		table-layout: fixed;
	}
	th,
	td {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	td {
		height: var(--row);
	}
	th.cb,
	td.cb {
		width: 36px;
		padding-right: 0;
	}
	th:nth-child(2) {
		width: 28%;
	}
	th:nth-child(6) {
		width: 18%;
	}
	th:nth-child(7) {
		width: 110px;
	}
	tr.on td {
		background: var(--nav-on);
	}
	.namecell {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-width: 0;
		color: var(--ink);
		font-weight: 600;
		text-decoration: none;
	}
	.namecell:hover .nm {
		text-decoration: underline;
	}
	.nm {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.muted,
	.quiet {
		color: var(--ink-muted);
	}
	.none {
		color: var(--ink-muted);
		font-style: italic;
	}
	.quiet {
		margin: 0;
		font-size: var(--text-note);
	}
	.lead {
		margin: 0;
		padding: var(--space-3) var(--space-4) 0;
	}
	.paging {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.phone li > .setroom {
		width: auto;
		margin: 0 var(--space-4) var(--space-3) calc(var(--space-4) + 44px);
		max-width: min(200px, calc(100% - var(--space-4) * 2 - 44px));
	}
	.phone li + li {
		border-top: 1px solid var(--card-line);
	}
	.phone a {
		flex-wrap: nowrap;
		border-top: 0;
		color: var(--ink);
		text-decoration: none;
	}
	.phone a > :global(svg) {
		flex: none;
		color: var(--ink-muted);
	}
	.phone .hc-item-body {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
	}
	.bulk {
		position: sticky;
		bottom: calc(72px + env(safe-area-inset-bottom));
		z-index: 3;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-3);
		max-width: 1320px;
		margin-top: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--r-l);
		border: 1px solid var(--line-strong);
		background: var(--surface-2);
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
		gap: var(--space-2);
		font-size: var(--text-note);
	}
</style>
