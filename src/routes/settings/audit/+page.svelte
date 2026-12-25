<!--
	Audit (A6): who changed what, and when, as sentences. A person's repeated
	sign-ins on a day are one row; changes stand alone. A row opens to say
	exactly what homeCore recorded.

	A person, a day, "refused" and one thing (?about=device:<id>, from a
	device's or a rule's page) are asked of homeCore, so they reach the whole
	audit — and from homeCore 0.1.82 so are changes and sign-ins. The words
	are matched in what's loaded.
-->
<script lang="ts">
	import { hour12 } from '#lib/units.js';
	import LogIn from '@lucide/svelte/icons/log-in';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Ban from '@lucide/svelte/icons/ban';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import DateField from '#lib/components/pick/DateField.svelte';
	import { fullDateOf, momentOf } from '#lib/when.js';
	import { onMount, untrack } from 'svelte';
	import { onReturn } from '#lib/refresh.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { core } from '#lib/core.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { displayName } from '#lib/devices.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import {
		auditMatches,
		auditRows,
		auditWords,
		whoOf,
		type AuditEntry,
		type AuditFilter
	} from '#lib/system.js';
	import { loadAudit, loadRefused } from '#lib/systemAdmin.js';
	import { loadPeople } from '#lib/peopleAdmin.js';
	import type { Person } from '#lib/people.js';

	// Back to System when opened from it; otherwise to Settings, which lists it too.
	$effect(() =>
		heading.show(
			null,
			page.url.searchParams.get('from') === 'system'
				? { href: '/settings/system', label: 'System' }
				: { href: '/settings', label: 'Settings' }
		)
	);

	const PAGE = 500;
	let entries = $state<AuditEntry[]>([]);
	let failed = $state<string | null>(null);
	let more = $state(true);
	let busy = $state(false);
	/** `uid:<id>` — a person, asked of homeCore; `as:<words>` — anyone else, matched here. */
	let who = $state('');
	let what = $state<AuditFilter>('all');
	let since = $state('');
	let query = $state('');
	let open = $state<string | null>(null);
	let accounts = $state<Person[]>([]);

	// One thing's history: `?about=device:<id>`, `automation:<id>`.
	const about = $derived.by(() => {
		const a = page.url.searchParams.get('about');
		const i = a?.indexOf(':') ?? -1;
		return a && i > 0 ? { kind: a.slice(0, i), id: a.slice(i + 1) } : null;
	});
	const aboutName = $derived(
		!about
			? ''
			: about.kind === 'device' && devices.byId[about.id]
				? displayName(devices.byId[about.id]!)
				: (page.url.searchParams.get('name') ?? about.id)
	);
	// homeCore 0.1.82 picks out sign-ins and changes itself; before, they're matched here.
	const byKind = $derived(core.since('0.1.82'));
	const ask = $derived({
		actor_id: who.startsWith('uid:') ? who.slice(4) : undefined,
		since: since ? new Date(`${since}T00:00:00`).toISOString() : undefined,
		target_kind: about?.kind,
		target_id: about?.id,
		...(byKind && what === 'signins' ? { event_type: 'auth.*' } : {}),
		...(byKind && what === 'changes' ? { event_type: '!auth.*', result: 'success' as const } : {})
	});
	async function load(older = false) {
		busy = true;
		const before = older ? entries[entries.length - 1]?.ts : undefined;
		const q = { limit: PAGE, before, ...ask };
		const r = refused ? await loadRefused(q) : await loadAudit(q);
		busy = false;
		if (!r.ok) return void (failed = r.error);
		failed = null;
		const seen = new Set(older ? entries.map((e) => e.id) : []);
		const fresh = r.data.filter((e) => !seen.has(e.id));
		entries = older ? [...entries, ...fresh] : r.data;
		more = r.data.length === PAGE;
	}
	onMount(() => {
		void loadPeople().then((p) => p.ok && (accounts = p.data));
		// Back to the page: the newest again, unless older pages were asked for.
		return onReturn(() => entries.length <= PAGE && load());
	});
	// What homeCore filters changes the page: ask again from the newest.
	const refused = $derived(what === 'refused');
	$effect(() => {
		void ask.actor_id;
		void ask.since;
		void ask.target_id;
		void ask.event_type;
		void refused;
		untrack(() => void load());
	});

	// Everyone with an account, then whoever else is in what's loaded.
	const others = $derived(
		[...new Set(entries.map(whoOf))].filter((w) => !accounts.some((p) => p.username === w)).sort()
	);
	const said = (e: AuditEntry) =>
		`${auditWords(e)
			.map((w) => w.t)
			.join('')} ${e.event_type} ${e.target_id ?? ''} ${e.ip ?? ''}`.toLowerCase();
	const rows = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return auditRows(
			entries.filter(
				(e) =>
					(!who.startsWith('as:') || whoOf(e) === who.slice(3)) &&
					auditMatches(e, what) &&
					(!q || said(e).includes(q))
			)
		);
	});
	const changesRecorded = $derived(
		entries.some((e) => /^(automation|device|area|scene|helper|mode|plugin)\./.test(e.event_type))
	);
	function when(r: { first: AuditEntry; all: AuditEntry[] }): string {
		const fmt = (ts: string) => momentOf(ts, clock.now);
		if (r.all.length === 1) return fmt(r.first.ts);
		const first = new Date(r.all[r.all.length - 1]!.ts);
		const last = new Date(r.first.ts);
		// "8:45 – 8:46 PM": the locale's own range, said once and short.
		const range = new Intl.DateTimeFormat(undefined, {
			hour12: hour12(),
			hour: 'numeric',
			minute: '2-digit'
		});
		return `${fmt(r.first.ts).split(',')[0]}, ${range.formatRange(first, last)}`;
	}
	const WHAT: { id: AuditFilter; label: string }[] = [
		{ id: 'all', label: 'Everything' },
		{ id: 'changes', label: 'Changes' },
		{ id: 'signins', label: 'Sign-ins' },
		{ id: 'refused', label: 'Refused' }
	];
	const signin = (a: AuditEntry) => /^auth\./.test(a.event_type);

	// ---- the last two weeks of what's loaded, a bar a day ----
	const DAYS = 14;
	const chart = $derived.by(() => {
		const dayOf = (t: number | string) => {
			const d = new Date(t);
			return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000);
		};
		const end = dayOf(clock.now);
		// Only as far back as what's loaded reaches, unless that is all there is.
		const oldest = entries.length ? dayOf(entries[entries.length - 1]!.ts) : end;
		const n = more ? Math.min(DAYS, Math.max(1, end - oldest + 1)) : DAYS;
		const bars = Array.from({ length: n }, () => ({ all: 0, refused: 0 }));
		for (const e of entries) {
			const i = n - 1 - (end - dayOf(e.ts));
			if (i < 0 || i >= n) continue;
			bars[i]!.all += 1;
			if (e.result !== 'success') bars[i]!.refused += 1;
		}
		return {
			bars,
			n,
			top: Math.max(1, ...bars.map((b) => b.all)),
			total: bars.reduce((sum, b) => sum + b.all, 0),
			refused: bars.reduce((sum, b) => sum + b.refused, 0),
			from: new Date(clock.now - (n - 1) * 86400000)
		};
	});
	const dayText = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	const facts = $derived(
		`Who changed what, and when · ${
			busy && entries.length === 0
				? 'loading'
				: `${entries.length} loaded${more ? ', older ones below' : ''}`
		}`
	);

	function detailOf(a: AuditEntry): string[] {
		const out = [`${a.event_type} · ${a.result}`];
		if (a.target_kind) out.push(`${a.target_kind}: ${a.target_id ?? ''}`);
		const d = Object.entries(a.detail ?? {}).map(
			([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`
		);
		if (d.length) out.push(d.join(' · '));
		if (a.ip) out.push(`from ${a.ip}${a.user_agent ? ` · ${a.user_agent.slice(0, 80)}` : ''}`);
		return out;
	}
</script>

{#if !session.can('audit:read')}
	<p class="quiet">The audit is for the house’s admins.</p>
{:else}
	<SettingsPage title="Audit" {facts}>
		{#if !about && entries.length > 0}
			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">
						{chart.n === 1 ? 'Today' : `The last ${chart.n} days`}
					</h2>
					<span class="hc-small"
						>{chart.total === 1 ? 'One record' : `${chart.total} records`}{chart.refused > 0
							? ` · ${chart.refused} refused`
							: ''}{what !== 'all' || who || since ? ' · of what is chosen' : ''}</span
					>
				</div>
				<div class="hc-panel-body">
					<div class="chart" role="img" aria-label={`${chart.total} records in ${chart.n} days`}>
						{#each chart.bars as b, i (i)}
							<span
								class:bad={b.refused > 0}
								class:none={b.all === 0}
								style:height={`${b.all === 0 ? 2 : Math.max(8, (b.all / chart.top) * 100)}%`}
								title={`${dayText(new Date(chart.from.getTime() + i * 86400000))}: ${b.all}`}
							></span>
						{/each}
					</div>
					<div class="hc-day-ticks">
						<span>{dayText(chart.from)}</span>
						<span>Today</span>
					</div>
				</div>
			</section>
		{/if}

		<div class="hc-toolbar">
			<div class="chips" role="radiogroup" aria-label="What">
				{#each WHAT as w (w.id)}
					<button
						type="button"
						class="hc-chip"
						class:on={what === w.id}
						role="radio"
						aria-checked={what === w.id}
						onclick={() => (what = w.id)}>{w.label}</button
					>
				{/each}
			</div>
			<span class="grow"></span>
			<label class="pick"
				>Who
				<select class="hc-select" bind:value={who}>
					<option value="">Anyone</option>
					{#if accounts.length}<optgroup label="People"
							>{#each accounts as p (p.id)}<option value={`uid:${p.id}`}
									>{p.username}{p.id === session.me?.id ? ' (you)' : ''}</option
								>{/each}</optgroup
						>{/if}
					{#if others.length}<optgroup label="Also in what’s loaded"
							>{#each others as o (o)}<option value={`as:${o}`}>{o}</option>{/each}</optgroup
						>{/if}
				</select>
			</label>
			<label class="pick"
				>Since
				<DateField
					bind:value={since}
					label="Since"
					optional
					max={new Date(clock.now).toISOString().slice(0, 10)}
				/>
			</label>
			<input
				class="hc-input find"
				type="search"
				placeholder="Search: a name, a room, an address"
				aria-label="Search the audit"
				bind:value={query}
			/>
		</div>
		{#if about}
			<div class="hc-notice">
				<span class="hc-notice-text">Everything recorded about <strong>{aboutName}</strong></span>
				<button
					type="button"
					class="hc-btn small"
					onclick={() => goto('/settings/audit', { replace: true })}>Show all</button
				>
			</div>
		{/if}
		{#if entries.length && !changesRecorded && !about}
			<div class="hc-notice">
				<span class="hc-notice-text"
					>This homeCore records sign-ins, accounts and keys, but not changes to automations,
					devices, rooms and scenes. A newer one does.</span
				>
			</div>
		{/if}
		{#if failed}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{failed}</span></div>
		{/if}
		<section class="hc-panel">
			{#if rows.length === 0}
				<div class="hc-empty">
					<strong
						>{busy
							? 'Loading'
							: entries.length || who || since || what !== 'all'
								? 'Nothing matches'
								: 'Nothing recorded yet'}</strong
					>
					{busy
						? 'Asking homeCore for its audit.'
						: entries.length || who || since || what !== 'all'
							? 'No record fits this choice. Try Everything, or an earlier day.'
							: 'Sign-ins and changes show here as they happen.'}
				</div>
			{:else}
				<ol class="hc-list feed">
					{#each rows as r (r.first.id)}
						{@const key = String(r.first.id)}
						{@const no = r.first.result !== 'success'}
						{@const Icon = no ? Ban : signin(r.first) ? LogIn : Pencil}
						<li class="row" class:refused={no}>
							<button
								type="button"
								class="hc-item"
								aria-expanded={open === key}
								onclick={() => (open = open === key ? null : key)}
							>
								<span class="when">{when(r)}</span>
								<span class="hc-item-icon" aria-hidden="true"
									><Icon size={16} strokeWidth={1.9} /></span
								>
								<span class="words"
									>{#each auditWords(r.first) as w, j (j)}{#if w.strong}<strong>{w.t}</strong
											>{:else}{w.t}{/if}{/each}</span
								>
								{#if r.all.length > 1}<span class="hc-small count">{r.all.length} times</span>{/if}
								<span class="more" aria-hidden="true"
									>{#if open === key}<ChevronDown size={16} />{:else}<ChevronRight
											size={16}
										/>{/if}</span
								>
							</button>
							{#if open === key}
								<div class="detail">
									{#each detailOf(r.first) as line, j (j)}<span>{line}</span>{/each}
									{#if r.all.length > 1}<span
											>Each one is a row in homeCore’s audit; this page groups a person’s repeats in
											a day.</span
										>{/if}
								</div>
							{/if}
						</li>
					{/each}
				</ol>
			{/if}
		</section>
		{#if rows.length > 0 && more}
			{#if query.trim() || what === 'changes' || what === 'signins' || who.startsWith('as:')}
				<p class="hc-small foot">
					Matched in the {entries.length} loaded, back to {fullDateOf(
						entries[entries.length - 1]!.ts
					)}. Older ones may match too.
				</p>
			{/if}
			<button type="button" class="hc-btn older" onclick={() => load(true)} disabled={busy}
				>{busy ? 'Loading…' : 'Older'}</button
			>
		{/if}
	</SettingsPage>
{/if}

<style>
	.chart {
		display: flex;
		align-items: flex-end;
		gap: 3px;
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
	.chart span.bad {
		background: var(--state-bad);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.pick {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	.find {
		flex: 1 1 220px;
		max-width: 320px;
	}
	.feed {
		list-style: none;
	}
	.row + .row {
		border-top: 1px solid var(--card-line);
	}
	.row > .hc-item {
		width: 100%;
		flex-wrap: nowrap;
		min-height: var(--row);
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.row > .hc-item:hover,
	.row > .hc-item[aria-expanded='true'] {
		background: var(--surface-2);
	}
	.when {
		flex: none;
		width: 150px;
		font-variant-numeric: tabular-nums;
		font-size: var(--text-small);
		color: var(--ink-muted);
	}
	.words {
		flex: 1;
		min-width: 0;
		font-size: var(--text-body);
		line-height: 20px;
		overflow-wrap: anywhere;
	}
	.count {
		flex: none;
	}
	.more {
		display: flex;
		flex: none;
		color: var(--ink-3);
	}
	.refused :global(.hc-item-icon) {
		background: var(--state-bad-bg);
		color: var(--state-bad-ink);
	}
	.detail {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 0 var(--space-4) var(--space-3);
		font-family: var(--font-num);
		font-size: 12px;
		line-height: 18px;
		color: var(--ink-muted);
		overflow-wrap: anywhere;
	}
	.foot {
		margin: 0;
	}
	.older {
		align-self: flex-start;
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	@media (max-width: 700px) {
		.row > .hc-item {
			flex-wrap: wrap;
			gap: var(--space-2);
		}
		.when {
			order: 1;
			flex: 1 1 100%;
			width: auto;
			padding-left: 44px;
		}
		.find {
			max-width: none;
		}
	}
</style>
