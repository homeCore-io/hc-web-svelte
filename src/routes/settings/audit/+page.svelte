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
			'Audit',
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
	<div class="page">
		<div class="tools">
			<label
				>Who
				<select bind:value={who}>
					<option value="">anyone</option>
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
			<label
				>Since
				<DateField
					bind:value={since}
					label="Since"
					optional
					max={new Date(clock.now).toISOString().slice(0, 10)}
				/>
			</label>
			<label
				>What
				<select bind:value={what}>
					<option value="all">everything</option>
					<option value="changes">changes only</option>
					<option value="signins">sign-ins</option>
					<option value="refused">refused</option>
				</select>
			</label>
			<input
				type="search"
				placeholder="Search: a name, a room, an address"
				aria-label="Search the audit"
				bind:value={query}
			/>
		</div>
		{#if about}
			<p class="about">
				Everything recorded about <strong>{aboutName}</strong>
				<button
					type="button"
					class="link"
					onclick={() => goto('/settings/audit', { replaceState: true })}>Show all</button
				>
			</p>
		{/if}
		{#if entries.length && !changesRecorded && !about}
			<p class="lit">
				This homeCore records sign-ins, accounts and keys, but not changes to rules, devices, rooms
				and scenes. A newer one does.
			</p>
		{/if}
		{#if failed}<p class="note bad" role="alert">{failed}</p>{/if}
		{#if rows.length === 0}
			<p class="empty">
				{busy
					? 'Loading…'
					: entries.length || who || since || what !== 'all'
						? 'Nothing matches.'
						: 'Nothing recorded yet.'}
			</p>
		{:else}
			<ol class="list">
				{#each rows as r (r.first.id)}
					{@const key = String(r.first.id)}
					<li class:refused={r.first.result !== 'success'}>
						<button aria-expanded={open === key} onclick={() => (open = open === key ? null : key)}>
							<span class="when">{when(r)}</span>
							<span class="words"
								>{#each auditWords(r.first) as w, j (j)}{#if w.strong}<strong>{w.t}</strong
										>{:else}{w.t}{/if}{/each}</span
							>
							{#if r.all.length > 1}<span class="count">{r.all.length} times</span>{/if}
						</button>
						{#if open === key}
							<div class="detail">
								{#each detailOf(r.first) as line, j (j)}<span>{line}</span>{/each}
								{#if r.all.length > 1}<span
										>Each one is a row in homeCore’s audit; this page groups a person’s repeats in a
										day.</span
									>{/if}
							</div>
						{/if}
					</li>
				{/each}
			</ol>
			{#if more}
				{#if query.trim() || what === 'changes' || what === 'signins' || who.startsWith('as:')}
					<p class="quiet">
						Matched in the {entries.length} loaded, back to {fullDateOf(
							entries[entries.length - 1]!.ts
						)}. Older ones may match too.
					</p>
				{/if}
				<button class="plain" onclick={() => load(true)} disabled={busy}
					>{busy ? 'Loading…' : 'Older'}</button
				>
			{/if}
		{/if}
	</div>
{/if}

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
	}
	label {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--ink-muted);
		font-size: 13px;
	}
	input[type='search'] {
		flex: 1 1 220px;
		height: 34px;
		padding: 0 12px;
		border-radius: 17px;
		border: 1px solid var(--line);
		background: var(--surface);
	}
	select {
		height: 34px;
		border-radius: 10px;
		border: 1px solid var(--line);
		background: var(--surface);
		padding: 0 8px;
	}
	.about {
		margin: 0;
		display: flex;
		align-items: baseline;
		gap: 8px;
	}
	.about .link {
		border: none;
		background: none;
		padding: 0;
		color: var(--accent);
		font: inherit;
		font-weight: 600;
	}
	.lit {
		margin: 0;
		padding: 12px 16px;
		border-radius: var(--radius);
		background: var(--lit-bg);
		color: var(--lit-ink);
		line-height: 1.5;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 4px 0;
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--card-line);
	}
	.list li + li {
		border-top: 1px solid var(--line);
	}
	.list button {
		width: 100%;
		display: grid;
		grid-template-columns: minmax(110px, 160px) minmax(0, 1fr) auto;
		gap: 14px;
		align-items: center;
		min-height: 50px;
		padding: 8px 16px;
		border: none;
		background: none;
		text-align: left;
	}
	.refused .words {
		color: var(--alert);
	}
	.when {
		font-size: 13px;
		color: var(--ink-muted);
	}
	.words {
		line-height: 1.45;
		overflow-wrap: anywhere;
	}
	.count {
		height: 24px;
		padding: 0 10px;
		border-radius: 12px;
		display: flex;
		align-items: center;
		font-size: 12px;
		font-weight: 700;
		background: var(--surface-2);
		color: var(--ink-muted);
		white-space: nowrap;
	}
	.detail {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 0 16px 12px;
		color: var(--ink-muted);
		font-size: 13px;
		line-height: 1.55;
		overflow-wrap: anywhere;
	}
	.plain {
		align-self: flex-start;
		height: 36px;
		padding: 0 16px;
		border-radius: 18px;
		border: 1px solid var(--line);
		background: var(--surface);
		font-weight: 700;
	}
	.empty {
		margin: 0;
		padding: 14px 16px;
		border-radius: var(--radius);
		border: 1px dashed var(--line);
		color: var(--ink-muted);
	}
	.note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: 10px;
		background: var(--alert-bg);
		font-weight: 600;
	}
	.bad {
		color: var(--alert);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: 13px;
	}
	@media (max-width: 640px) {
		.list button {
			grid-template-columns: minmax(0, 1fr) auto;
		}
		.when {
			grid-column: 1 / -1;
		}
	}
</style>
