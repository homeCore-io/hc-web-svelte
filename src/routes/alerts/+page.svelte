<!--
	Alerts (N7): everything the house's state says needs attention, as
	homeCore raised it (H4). Each clears itself when the state does.
-->
<script lang="ts">
	import { alerts } from '#lib/alerts.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import AlertList from '#lib/components/AlertList.svelte';
	import { acknowledgeAlert } from '#lib/admin.js';
	import { core } from '#lib/core.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { pluginLabel } from '#lib/inventory.js';
	import { groupAlerts, pictureOf } from '#lib/alertGroups.js';
	import AlertGroup from '#lib/components/AlertGroup.svelte';
	import AlertPicture, { type Only } from '#lib/components/AlertPicture.svelte';

	const unseen = $derived(alerts.list.filter((a) => !a.acknowledged));
	const canSee = $derived(core.since('0.1.81') && session.can('devices:command'));
	// The picture counts every open alert; a bar pressed in it narrows the list.
	// The clock only moves an alert between "open for" buckets, so it is read by the minute.
	const minute = $derived(Math.floor(clock.now / 60_000) * 60_000);
	const picture = $derived(pictureOf(alerts.list, minute, pluginLabel));
	let only = $state<Only>(null);
	const AGE_UNDER: Record<string, [number, number]> = {
		hour: [0, 3_600_000],
		day: [3_600_000, 86_400_000],
		week: [86_400_000, 7 * 86_400_000],
		older: [7 * 86_400_000, Infinity]
	};
	const shown = $derived.by(() => {
		const o = only;
		if (!o) return alerts.list;
		if (o.by === 'kind') return alerts.list.filter((a) => a.kind === o.id);
		if (o.by === 'source')
			return alerts.list.filter((a) => (a.device_plugin_id ?? a.plugin_id ?? '') === o.id);
		const [from, to] = AGE_UNDER[o.id] ?? [0, Infinity];
		return alerts.list.filter((a) => {
			const ms = Math.max(0, minute - Date.parse(a.raised_at));
			return ms >= from && ms < to;
		});
	});
	// What was picked has cleared: back to everything, not an empty page.
	$effect(() => {
		if (only && shown.length === 0) only = null;
	});
	const segments = $derived(groupAlerts(shown));
	let busy = $state(false);
	let note = $state<string | null>(null);
	async function seeAll() {
		busy = true;
		const fails = (await Promise.all(unseen.map((a) => acknowledgeAlert(a.id)))).filter(Boolean);
		busy = false;
		note = fails[0] ?? null;
	}
</script>

<div class="stack">
	{#if !alerts.known}
		<p class="quiet">
			{core.older('0.1.76')
				? 'This homeCore doesn’t report alerts yet. It needs v0.1.76 or later.'
				: 'Loading'}
		</p>
	{:else if alerts.list.length === 0}
		<p class="calm">Nothing needs attention.</p>
	{:else}
		<div class="head">
			<span class="count"
				>{alerts.list.length}
				{alerts.list.length === 1 ? 'alert' : 'alerts'}{unseen.length < alerts.list.length
					? ` · ${unseen.length} not seen`
					: ''}</span
			>
			{#if canSee && unseen.length > 0}
				<button type="button" class="all" disabled={busy} onclick={seeAll}>Mark all seen</button>
			{/if}
		</div>
		{#if note}<p class="note" role="alert">{note}</p>{/if}
		{#if alerts.list.length > 1}
			<AlertPicture {picture} {only} onpick={(next) => (only = next)} />
		{/if}
		{#if only}
			<p class="only">
				Showing {shown.length} of {alerts.list.length}: {only.label.toLowerCase()}
				<button type="button" class="hc-btn quiet small" onclick={() => (only = null)}
					>Show all</button
				>
			</p>
		{/if}
		<div class="list">
			{#each segments as seg (seg.group ? seg.group.cause : `one:${seg.one[0]!.id}`)}
				{#if seg.group}
					<AlertGroup group={seg.group} />
				{:else}
					<AlertList list={seg.one} act />
				{/if}
			{/each}
		</div>
	{/if}
	<a class="link" href="/alerts/batteries">All batteries, lowest first</a>
	{#if session.can('automations:write')}
		<a class="link" href="/settings/alerts">Alert rules, and what’s ignored</a>
	{/if}
</div>

<style>
	.stack {
		max-width: 860px;
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		margin-top: var(--space-2);
	}
	.quiet,
	.calm {
		margin: 0;
		color: var(--ink-muted);
	}
	.calm {
		font-size: 16px;
	}
	.head {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin-bottom: calc(-1 * var(--space-2));
	}
	.count {
		flex: 1;
		color: var(--ink-muted);
	}
	.all {
		height: 34px;
		padding: 0 14px;
		border-radius: 17px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-size: var(--text-body);
		font-weight: 600;
	}
	.note {
		margin: 0;
		color: var(--alert);
		font-weight: 600;
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.only {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		color: var(--ink-muted);
	}
	.link {
		align-self: flex-start;
		color: var(--accent);
		font-weight: 600;
		text-decoration: none;
	}
</style>
