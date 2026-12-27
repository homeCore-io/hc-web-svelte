<!--
	Alerts that share a cause, as one card (alertGroups.ts): the automations a
	removed device turned off, or one plugin's devices all not answering. It
	says how many and which, offers what fixes or answers all of them at once,
	and opens to each one with everything a single alert offers.
-->
<script lang="ts">
	import type { AlertGroup } from '#lib/alertGroups.js';
	import { automationName, worst } from '#lib/alertGroups.js';
	import { acknowledgeAlert } from '#lib/admin.js';
	import { repointAll } from '#lib/ruleAdmin.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { core } from '#lib/core.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { displayName } from '#lib/devices.js';
	import { pluginLabel } from '#lib/inventory.js';
	import { session } from '#lib/me.svelte.js';
	import AlertList from './AlertList.svelte';
	import Icon from './Icon.svelte';
	import ReplaceDevice from './ReplaceDevice.svelte';

	let { group }: { group: AlertGroup } = $props();

	const n = $derived(group.members.length);
	const severity = $derived(worst(group.members));
	const unseen = $derived(group.members.filter((a) => !a.acknowledged));
	const canSee = $derived(core.since('0.1.81') && session.can('devices:command'));
	const canFix = $derived(group.type === 'removed' && session.can('automations:write'));
	const nameOf = (id: string) => {
		const d = devices.byId[id];
		return d ? displayName(d) : id;
	};
	const title = $derived(
		group.type === 'removed'
			? `${n} automations are off: they used ${group.subject}, which was removed`
			: `${n} ${pluginLabel(group.subject)} devices are not answering`
	);
	const names = $derived(
		group.members.map((a) => (group.type === 'removed' ? automationName(a) : nameOf(a.device_id)))
	);
	// The oldest says how long this has been so.
	const oldest = $derived(Math.min(...group.members.map((a) => Date.parse(a.raised_at))));
	const since = $derived.by(() => {
		const mins = Math.max(0, Math.round((clock.now - oldest) / 60_000));
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins} min`;
		const h = Math.floor(mins / 60);
		return h < 48 ? `${h} h` : `${Math.floor(h / 24)} d`;
	});

	// Open stays open while the group lasts, whatever joins or leaves it.
	let open = $state(false);
	let note = $state<string | null>(null);
	let busy = $state(false);
	let fixing = $state(false);

	async function seeAll() {
		busy = true;
		const fails = (await Promise.all(unseen.map((a) => acknowledgeAlert(a.id)))).filter(Boolean);
		busy = false;
		note = fails.length
			? `${fails.length} of ${unseen.length} could not be marked: ${fails[0]}`
			: null;
	}
	async function replaceWith(to: string) {
		const toName = nameOf(to);
		const yes = await ask({
			title: `Use ${toName} instead?`,
			body: `Every automation that used the removed device ${group.subject} will use ${toName}, and those turned off because it was removed are turned on again.`,
			go: 'Use it'
		});
		if (!yes) return;
		busy = true;
		const r = await repointAll(group.subject, to);
		busy = false;
		if (!r.ok) return void (note = r.error);
		// homeCore clears each alert itself once its automation is back on.
		note = null;
		fixing = false;
	}
</script>

<section
	class="group"
	class:critical={severity === 'critical'}
	class:seen={unseen.length === 0}
	aria-label={title}
>
	<div class="top">
		<span class="icon"><Icon name={group.type === 'offline' ? 'router' : 'alert'} size={18} /></span
		>
		<span class="text">
			<span class="message">{title}</span>
			<span class="where"
				>{names.slice(0, 3).join(', ')}{n > 3 ? ` and ${n - 3} more` : ''}{unseen.length === 0
					? ' · all seen'
					: unseen.length < n
						? ` · ${n - unseen.length} seen`
						: ''}</span
			>
		</span>
		<span class="count" aria-hidden="true">{n}</span>
		<span class="since">{since}</span>
	</div>
	{#if note}<p class="hc-notice bad note" role="alert">{note}</p>{/if}
	<div class="acts">
		<button
			type="button"
			class="hc-btn quiet small each"
			aria-expanded={open}
			onclick={() => (open = !open)}
			>{open ? 'Hide them' : n === 2 ? 'Show both' : `Show all ${n}`}</button
		>
		{#if canFix}
			<button
				type="button"
				class="hc-btn go small"
				aria-expanded={fixing}
				disabled={busy}
				onclick={() => (fixing = !fixing)}>Choose another device for all</button
			>
		{/if}
		{#if group.type === 'offline' && session.can('plugins:read')}
			<a class="hc-btn small" href={`/settings/plugins/${encodeURIComponent(group.subject)}`}
				>Open {pluginLabel(group.subject)}</a
			>
		{/if}
		{#if canSee && unseen.length}
			<button type="button" class="hc-btn small" disabled={busy} onclick={seeAll}
				>{unseen.length === n ? 'Seen, all of them' : `Seen, the other ${unseen.length}`}</button
			>
		{/if}
	</div>
	{#if fixing}
		<ReplaceDevice
			removed={group.subject}
			{busy}
			onpick={replaceWith}
			oncancel={() => (fixing = false)}
		/>
	{/if}
	{#if open}
		<div class="members"><AlertList list={group.members} act /></div>
	{/if}
</section>

<style>
	.group {
		display: flex;
		flex-direction: column;
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--card-line);
	}
	.critical {
		background: var(--alert-bg);
		border-color: var(--alert-line);
	}
	.top {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 60px;
		padding: var(--space-2) 14px var(--space-2) 10px;
	}
	.seen .top {
		opacity: 0.6;
	}
	.icon {
		width: 36px;
		height: 36px;
		flex: none;
		border-radius: var(--r-m);
		display: grid;
		place-items: center;
		background: var(--alert-bg);
		color: var(--alert);
	}
	.critical .icon {
		background: var(--alert);
		color: var(--alert-ink);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.message {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.where {
		overflow-wrap: anywhere;
		line-height: 1.3;
	}
	.where,
	.since {
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.since {
		font-variant-numeric: tabular-nums;
		font-size: var(--text-small);
		flex: none;
	}
	/* How many are behind this card, where a single alert has nothing. */
	.count {
		flex: none;
		min-width: 28px;
		height: 28px;
		padding: 0 var(--space-2);
		box-sizing: border-box;
		border-radius: var(--r-pill);
		display: grid;
		place-items: center;
		background: var(--alert-bg);
		color: var(--alert);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		padding: var(--space-2) 10px;
		border-top: 1px solid var(--card-line);
	}
	.each {
		margin-right: auto;
	}
	a.hc-btn {
		text-decoration: none;
	}
	.note {
		margin: 0 10px var(--space-2);
	}
	.members {
		padding: var(--space-2) 10px 10px;
		border-top: 1px solid var(--card-line);
	}
</style>
