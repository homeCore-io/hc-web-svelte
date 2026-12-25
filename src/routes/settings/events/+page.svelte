<!--
	Events (A6): everything the house reports, newest first, in words — a
	device changed and who changed it, a rule ran, a command went out, a
	timer started. Readings that change all the time fold into one line each,
	and a device that keeps re-declaring its controls says so once.
-->
<script lang="ts">
	import { page } from '$app/state';
	import Cpu from '@lucide/svelte/icons/cpu';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import Workflow from '@lucide/svelte/icons/workflow';
	import Send from '@lucide/svelte/icons/send';
	import Timer from '@lucide/svelte/icons/timer';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Server from '@lucide/svelte/icons/server';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';
	import Download from '@lucide/svelte/icons/download';
	import Search from '@lucide/svelte/icons/search';
	import type { Component } from 'svelte';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { clock } from '#lib/clock.svelte.js';
	import { timeOf } from '#lib/when.js';
	import { onMount } from 'svelte';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { live } from '#lib/live.svelte.js';
	import { displayName } from '#lib/devices.js';
	import { eventRow, folded, onlyNoise, type EventHouse, type EventRow } from '#lib/system.js';
	import { loadEvents } from '#lib/systemAdmin.js';

	// Back to System when opened from it; otherwise to Settings, which lists it too.
	$effect(() =>
		heading.show(
			null,
			page.url.searchParams.get('from') === 'system'
				? { href: '/settings/system', label: 'System' }
				: { href: '/settings', label: 'Settings' }
		)
	);

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	type Json = any;
	const KEEP = 1500;
	let events = $state<Json[]>([]);
	let failed = $state<string | null>(null);
	let noise = $state(false);
	let room = $state('');
	let kind = $state('');
	let find = $state('');
	const KINDS = [
		{ id: '', label: 'Everything' },
		{ id: 'device', label: 'Devices' },
		{ id: 'rule', label: 'Automations' },
		{ id: 'command', label: 'Commands' },
		{ id: 'scene', label: 'Scenes' },
		{ id: 'warn', label: 'Worth a look' }
	];
	let paused = $state(false);
	let held = $state<Json[]>([]);

	onMount(() => {
		void loadEvents(500).then((r) => {
			if (!r.ok) return void (failed = r.error);
			// Live frames may have arrived first; keep both, newest first.
			events = [...events, ...r.data.map((x) => x.event)].slice(0, KEEP);
		});
		return live.listen((f) => {
			const e = f as Json;
			if (!e?.type || e.type === 'snapshot' || e.type === 'plugin_heartbeat') return;
			if (paused) held = [e, ...held].slice(0, KEEP);
			else events = [e, ...events].slice(0, KEEP);
		});
	});
	function resume() {
		events = [...held, ...events].slice(0, KEEP);
		held = [];
		paused = false;
	}

	const house: EventHouse = {
		name: (id) => {
			const d = devices.byId[id];
			return d ? displayName(d) : undefined;
		},
		schema: (id) => devices.byId[id]?.schema ?? undefined,
		room: (id) => rooms.list.find((r) => r.deviceIds.includes(id))?.name
	};

	// Every row in the chosen room, before the kind is chosen: the chips count
	// them and the chart draws them, so both show what a choice would bring.
	const inRoom = $derived.by((): { row: EventRow; noisy: boolean }[] => {
		const out: { row: EventRow; noisy: boolean }[] = [];
		for (const e of events) {
			const r = eventRow(e, house);
			if (!r || (room && r.room !== room)) continue;
			out.push({ row: r, noisy: onlyNoise(e) });
		}
		return out;
	});
	const rows = $derived.by((): EventRow[] => {
		const noisy = new Set<EventRow>();
		const out: EventRow[] = [];
		for (const { row, noisy: n } of inRoom) {
			if (kind && row.kind !== kind) continue;
			if (n && !noise) noisy.add(row);
			out.push(row);
		}
		const q = find.trim().toLowerCase();
		const all = folded(out, (r) => noisy.has(r));
		return (
			q ? all.filter((r) => `${textOf(r)} ${r.room ?? ''}`.toLowerCase().includes(q)) : all
		).slice(0, 400);
	});
	const textOf = (r: EventRow) => r.words.map((w) => w.t).join('');
	// Rows that share a minute sit under one heading, so the time is said once.
	const groups = $derived.by(() => {
		const out: { key: string; at: string; rows: EventRow[] }[] = [];
		for (const r of rows) {
			const key = String(Math.floor(Date.parse(r.at) / 60000));
			const last = out[out.length - 1];
			if (last && last.key === key) last.rows.push(r);
			else out.push({ key, at: r.at, rows: [r] });
		}
		return out;
	});

	// What is shown, as a file a spreadsheet opens. Made here; nothing is asked of homeCore.
	const cell = (t: string) => `"${t.replaceAll('"', '""')}"`;
	function exportCsv() {
		const lines = ['Time,Kind,Room,Event'];
		for (const r of rows)
			lines.push([r.at, r.kind, r.room ?? '', textOf(r)].map((t) => cell(t)).join(','));
		const url = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/csv' }));
		const a = document.createElement('a');
		a.href = url;
		a.download = `homecore-events-${new Date().toISOString().slice(0, 10)}.csv`;
		document.body.append(a);
		a.click();
		a.remove();
		// Safari starts a download a moment after the click: a link revoked now saves nothing.
		setTimeout(() => URL.revokeObjectURL(url), 10_000);
	}
	const tally = $derived.by(() => {
		const n: Record<string, number> = { '': inRoom.length };
		for (const { row } of inRoom) n[row.kind] = (n[row.kind] ?? 0) + 1;
		return n;
	});

	// ---- the last hour, a bar a minute ----
	const SPAN = 60;
	const chart = $derived.by(() => {
		const end = Math.floor(clock.now / 60000);
		// Only as far back as what's loaded reaches: an empty stretch before it
		// would say nothing happened, when it's only that nothing was fetched.
		const oldest = inRoom.reduce(
			(min, { row }) => Math.min(min, Math.floor(Date.parse(row.at) / 60000)),
			end
		);
		const whole = events.length < 500 || end - oldest >= SPAN;
		const n = whole ? SPAN : Math.max(10, end - oldest + 1);
		const bars = Array.from({ length: n }, () => ({ all: 0, warn: 0 }));
		for (const { row } of inRoom) {
			const i = n - 1 - (end - Math.floor(Date.parse(row.at) / 60000));
			if (i < 0 || i >= n) continue;
			bars[i]!.all += 1;
			if (row.kind === 'warn') bars[i]!.warn += 1;
		}
		const top = Math.max(1, ...bars.map((b) => b.all));
		const total = bars.reduce((sum, b) => sum + b.all, 0);
		const warn = bars.reduce((sum, b) => sum + b.warn, 0);
		const busiest = bars.reduce((best, b, i) => (b.all > bars[best]!.all ? i : best), 0);
		return { bars, top, total, warn, busiest, n, from: (end - n + 1) * 60000 };
	});
	const roomNames = $derived(rooms.list.map((r) => r.name).sort());
	const at = (ts: string) => timeOf(ts);
	const MARK: Record<string, Component> = {
		device: Cpu,
		rule: Workflow,
		command: Send,
		timer: Timer,
		scene: Sparkles,
		system: Server,
		warn: TriangleAlert
	};
	const facts = $derived(
		`Everything the house reports, newest first · ${paused ? 'paused' : 'live'}`
	);
</script>

{#if !session.can('devices:read')}
	<p class="quiet">Events are for the house’s admins.</p>
{:else}
	<SettingsPage title="Events" {facts}>
		{#snippet actions()}
			<button type="button" class="hc-btn" disabled={rows.length === 0} onclick={exportCsv}>
				<Download size={15} aria-hidden="true" />Export
			</button>
			<button type="button" class="hc-btn" onclick={() => (paused ? resume() : (paused = true))}>
				{#if paused}<Play size={15} aria-hidden="true" />Resume{held.length
						? ` · ${held.length} new`
						: ''}{:else}<Pause size={15} aria-hidden="true" />Pause{/if}
			</button>
		{/snippet}

		<section class="hc-panel">
			<div class="hc-panel-head">
				<h2 class="hc-eyebrow">
					{chart.n === SPAN ? 'The last hour' : `The last ${chart.n} minutes`}
				</h2>
				<span class="hc-small"
					>{chart.total === 1 ? 'One event' : `${chart.total} events`}{chart.warn > 0
						? ` · ${chart.warn} worth a look`
						: ''}</span
				>
			</div>
			<div class="hc-panel-body">
				<div
					class="chart"
					role="img"
					aria-label={`${chart.total} events in the last ${chart.n} minutes`}
				>
					{#each chart.bars as b, i (i)}
						<span
							class:warn={b.warn > 0}
							class:none={b.all === 0}
							style:height={`${b.all === 0 ? 2 : Math.max(8, (b.all / chart.top) * 100)}%`}
							title={`${at(new Date(chart.from + i * 60000).toISOString())}: ${b.all}`}
						></span>
					{/each}
				</div>
				<div class="hc-day-ticks">
					<span>{at(new Date(chart.from).toISOString())}</span>
					{#if chart.total > 0}<span
							>Busiest minute {at(new Date(chart.from + chart.busiest * 60000).toISOString())}: {chart
								.bars[chart.busiest]!.all}</span
						>{/if}
					<span>Now</span>
				</div>
			</div>
		</section>

		<div class="hc-toolbar">
			<div class="chips" role="group" aria-label="What">
				{#each KINDS as k (k.id)}
					<button
						type="button"
						class="hc-chip"
						class:on={kind === k.id}
						aria-pressed={kind === k.id}
						onclick={() => (kind = k.id)}
						>{k.label} <span class="n">{tally[k.id] ?? 0}</span></button
					>
				{/each}
			</div>
			<span class="grow"></span>
			<label class="find">
				<Search size={15} aria-hidden="true" />
				<input
					type="search"
					class="hc-input"
					placeholder="Find an event"
					aria-label="Find an event"
					bind:value={find}
				/>
			</label>
			<label class="pick"
				>Room
				<select class="hc-select" bind:value={room}>
					<option value="">Any</option>
					{#each roomNames as r (r)}<option value={r}>{r}</option>{/each}
				</select>
			</label>
			<label class="pick check"
				><input type="checkbox" class="hc-switch" bind:checked={noise} /> Constant readings</label
			>
		</div>

		{#if failed}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{failed}</span></div>
		{/if}
		<section class="hc-panel">
			{#if rows.length === 0}
				<div class="hc-empty">
					<strong>Nothing yet</strong>
					{kind || room || find.trim()
						? 'No event matches this choice.'
						: 'Events show here as devices report, automations run and commands go out.'}
				</div>
			{:else}
				{#each groups as g (g.key)}
					<h3 class="minute">
						{at(g.at)}
						<span>· {g.rows.length === 1 ? 'One event' : `${g.rows.length} events`}</span>
					</h3>
					<ol class="hc-list feed">
						{#each g.rows as r, i (`${r.key}:${r.at}:${i}`)}
							{@const Icon = MARK[r.kind]}
							<li class={r.kind} class:fold={(r.count ?? 1) > 1 && r.kind !== 'warn'}>
								{#snippet inside()}
									<span class="hc-item-icon" aria-hidden="true"
										>{#if Icon}<Icon size={16} strokeWidth={1.9} />{/if}</span
									>
									{#if r.readings?.length && (r.count ?? 1) <= 1}
										<span class="words read">
											<strong>{r.words[0]?.t}</strong>
											{#each r.readings as x, j (j)}
												<span class="reading"
													>{#if x.label}<span class="hc-small">{x.label}</span>{/if}<span
														class="val">{x.value}</span
													>{#if x.dir === 'up'}<ArrowUp
															size={13}
															strokeWidth={2.2}
															aria-label="up"
														/>{:else if x.dir === 'down'}<ArrowDown
															size={13}
															strokeWidth={2.2}
															aria-label="down"
														/>{/if}</span
												>
											{/each}
											{#if r.by}<span class="hc-small">{r.by}</span>{/if}
										</span>
									{:else}
										<span class="words"
											>{#each r.words as w, j (j)}{#if w.strong}<strong>{w.t}</strong
													>{:else}{w.t}{/if}{/each}</span
										>
									{/if}
									{#if r.room}<span class="hc-small room">{r.room}</span>{/if}
								{/snippet}
								{#if r.href}
									<a class="hc-item open" href={r.href}>{@render inside()}</a>
								{:else}
									<div class="hc-item">{@render inside()}</div>
								{/if}
							</li>
						{/each}
					</ol>
				{/each}
			{/if}
		</section>
		<p class="hc-small foot">
			homeCore keeps its last thousand events; these start from there and carry on live.
		</p>
	</SettingsPage>
{/if}

<style>
	.chart {
		display: flex;
		align-items: flex-end;
		gap: 2px;
		height: 72px;
		margin-bottom: 6px;
	}
	.chart span {
		flex: 1;
		min-width: 0;
		border-radius: 2px 2px 0 0;
		background: var(--state-info);
	}
	.chart span.none {
		background: var(--line);
	}
	.chart span.warn {
		background: var(--state-on);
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
	.feed {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.feed .hc-item {
		flex-wrap: nowrap;
		min-height: var(--row);
		color: inherit;
		text-decoration: none;
	}
	.feed li + li .hc-item {
		border-top: 1px solid var(--card-line);
	}
	.feed .open:hover {
		background: var(--surface-2);
	}
	.minute {
		margin: 0;
		padding: var(--space-2) var(--space-4);
		border-top: 1px solid var(--card-line);
		border-bottom: 1px solid var(--card-line);
		background: var(--surface-2);
		font-size: var(--text-small);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.minute span {
		color: var(--ink-muted);
		font-weight: 400;
	}
	.find {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--ink-muted);
		min-width: min(100%, 200px);
	}
	.feed .fold {
		color: var(--ink-muted);
	}
	.feed .warn .hc-item-icon {
		background: var(--state-on-bg);
		color: var(--state-on-ink);
	}
	.words {
		flex: 1;
		min-width: 0;
		font-size: var(--text-body);
		line-height: 20px;
		overflow-wrap: anywhere;
	}
	.words.read {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-4);
	}
	.reading {
		display: inline-flex;
		align-items: baseline;
		gap: 6px;
		color: var(--ink-muted);
	}
	.reading .val {
		color: var(--ink);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.reading :global(svg) {
		align-self: center;
	}
	.room {
		flex: none;
	}
	.foot {
		margin: 0;
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	@media (max-width: 700px) {
		.room {
			display: none;
		}
		.feed .hc-item {
			gap: var(--space-2);
		}
	}
</style>
