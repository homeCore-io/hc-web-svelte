<!--
	Notifications (A0): where homeCore can send a message — homecore.toml's
	`[[notify.channels]]`, one channel at a time through the form engine, with
	a test send and the automations that use each.
-->
<script lang="ts">
	import { notAdmin } from '#lib/refusals.js';
	import { timeOf } from '#lib/when.js';
	import { onMount, untrack } from 'svelte';
	import { liveRules } from '#lib/rules.svelte.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Plus from '@lucide/svelte/icons/plus';
	import Smartphone from '@lucide/svelte/icons/smartphone';
	import Mail from '@lucide/svelte/icons/mail';
	import Send from '@lucide/svelte/icons/send';
	import Bell from '@lucide/svelte/icons/bell';
	import type { Component } from 'svelte';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { wide } from '#lib/wide.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { FormState } from '#lib/form.svelte.js';
	import { describe, valuesOf } from '#lib/descriptor.js';
	import { loadConfig, putConfig, restart } from '#lib/config.js';
	import {
		PROVIDERS,
		channelOf,
		channelsOf,
		descriptorFor,
		isProvider,
		nameProblem,
		rulesSendingTo,
		sendTest,
		summary,
		valuesOfChannel,
		type Channel,
		type Provider
	} from '#lib/notify.js';
	import ListDetail from '#lib/components/admin/ListDetail.svelte';
	import { alertRules } from '#lib/admin.js';
	import type { AlertRule } from '#lib/alerts.js';
	import SaveBar from '#lib/components/admin/SaveBar.svelte';
	import SectionForm from '#lib/components/form/SectionForm.svelte';

	let channels = $state<Channel[] | null>(null);
	let batteryChannel = $state<string | null>(null);
	/** `[alerts] notify_channel`: where wet, smoke, jammed and offline alerts go. */
	let alertsChannel = $state<string | null>(null);
	let alertRuleList = $state<AlertRule[]>([]);
	const rules = $derived(liveRules.list as { id: string; name: string; actions?: unknown }[]);
	let trouble = $state<string | null>(null);
	let saving = $state(false);
	let saved = $state(false);

	async function load() {
		const got = await loadConfig();
		if (typeof got === 'string') return void (trouble = got);
		channels = channelsOf(got.config.parsed);
		const b = (got.config.parsed as { battery?: { notify_channel?: unknown } }).battery;
		batteryChannel = typeof b?.notify_channel === 'string' ? b.notify_channel : null;
		const a = (got.config.parsed as { alerts?: { notify_channel?: unknown } }).alerts;
		alertsChannel = typeof a?.notify_channel === 'string' ? a.notify_channel : null;
		trouble = null;
	}
	onMount(async () => {
		await load();
		liveRules.start();
		const alerting = await alertRules();
		alertRuleList = alerting ?? [];
	});

	// ---- which channel: ?c=name, or ?new=type ----
	const askedName = $derived(page.url.searchParams.get('c'));
	const askedNew = $derived(page.url.searchParams.get('new'));
	const adding = $derived(page.url.searchParams.has('add'));
	const current = $derived(
		channels?.find((c) => c.name === askedName) ??
			(wide.current && askedNew === null && !adding ? channels?.[0] : undefined)
	);
	const type = $derived(askedNew !== null && isProvider(askedNew) ? askedNew : current?.type);
	const chosen = $derived(askedName !== null || askedNew !== null || adding);
	const open = (q: string) =>
		goto(`/settings/notifications${q}`, { replace: wide.current, reset: !wide.current });

	// Before the effect below resets it: a page opened straight at ?new=… runs
	// that effect while the script is still being read.
	let tested = $state<{ ok: boolean; text: string } | null>(null);
	const form = new FormState();
	// A channel chosen (or a new one begun) starts a fresh form. Set before
	// the page draws, so the form never shows the last channel's fields.
	$effect.pre(() => {
		const t = type;
		const c = current;
		const isNew = askedNew !== null;
		if (t === undefined) return;
		untrack(() => {
			const d = descriptorFor(t);
			form.descriptor = d;
			form.load(isNew || !c ? {} : valuesOf(d, valuesOfChannel(c)));
			tested = null;
		});
	});

	const title = $derived(
		askedNew !== null
			? `New ${PROVIDERS[askedNew as Provider]?.label ?? ''} channel`
			: (current?.name ?? null)
	);
	// On a phone the chosen channel is the page: its name is the title.
	const alone = $derived(!wide.current && chosen);
	$effect(() =>
		alone
			? heading.show(null, { href: '/settings/notifications', label: 'Notifications' })
			: undefined
	);
	const pageTitle = $derived(
		!alone ? 'Notifications' : adding ? 'Add a channel' : (title ?? 'Channel')
	);
	const facts = $derived(
		alone
			? undefined
			: `Where homeCore can send a message${
					channels
						? ` · ${channels.length === 1 ? 'one channel' : `${channels.length} channels`}`
						: ''
				}`
	);
	/** A picture for each service; a bell for one this app doesn't know. */
	const ICONS: Record<string, Component> = { pushover: Smartphone, email: Mail, telegram: Send };
	const iconOf = (t: string): Component => ICONS[t] ?? Bell;
	/** How many things send to a channel, for its row. */
	const sendersOf = (name: string) =>
		rulesSendingTo(rules, name).length +
		alertRuleList.filter((r) => r.notify === name || r.notify === 'all').length +
		(alertsChannel === name || alertsChannel === 'all' ? 1 : 0) +
		(batteryChannel === name || batteryChannel === 'all' ? 1 : 0);

	// ---- saving ----
	const others = $derived((channels ?? []).filter((c) => askedNew !== null || c !== current));
	const draftName = $derived(String(form.draft.name ?? '').trim());
	const badName = $derived(nameProblem(draftName, others));
	const renaming = $derived(
		current !== undefined && askedNew === null && draftName !== current.name
	);
	const using = $derived(current ? rulesSendingTo(rules, current.name) : []);
	/** Everything else that sends here, in words: alert rules and homeCore's own alerts. */
	const alsoUsing = $derived.by(() => {
		if (!current) return [];
		const here = (c: string | null | undefined) => c === current.name || c === 'all';
		return [
			...alertRuleList
				.filter((r) => here(r.notify))
				.map((r) => ({
					what: `The alert rule “${r.name}”`,
					lost: `The alert rule “${r.name}” tells it, and will fail to.`
				})),
			...(here(alertsChannel)
				? [
						{
							what: 'Wet, smoke, jammed and offline alerts',
							lost: 'Wet, smoke, jammed and offline alerts are sent here.'
						}
					]
				: []),
			...(here(batteryChannel)
				? [{ what: 'Low-battery alerts', lost: 'Low-battery alerts are sent here.' }]
				: [])
		];
	});
	const blocked = $derived(
		badName ?? (form.blocked ? 'Fill in or fix the fields marked in red first.' : null)
	);
	const saveSummary = $derived(
		renaming && using.length > 0
			? `Renaming it: ${using.length === 1 ? 'one automation still uses' : `${using.length} automations still use`} “${current!.name}”.`
			: form.changes.map((c) => `${c.field.label}: ${describe(c.field, c.now)}`).join(' · ')
	);

	async function write(items: Channel[]): Promise<boolean> {
		saving = true;
		const err = await putConfig({ array_of_tables: { section: 'notify.channels', items } });
		saving = false;
		if (err) {
			trouble = err;
			return false;
		}
		saved = true;
		await load();
		return true;
	}

	async function save() {
		if (!channels || type === undefined) return;
		const next = channelOf(type, { ...form.draft, name: draftName });
		const items =
			askedNew !== null ? [...channels, next] : channels.map((c) => (c === current ? next : c));
		// On a phone the form is its own screen: saved, back to the list.
		if (await write(items)) void open(wide.current ? `?c=${encodeURIComponent(next.name)}` : '');
	}

	async function remove() {
		if (!channels || !current) return;
		const lost = [
			...using.map((r) => `“${r.name}” sends here, and will fail to.`),
			...alsoUsing.map((w) => w.lost)
		];
		const yes = await ask({
			title: `Delete ${current.name}?`,
			body: 'It is taken out of homecore.toml. homeCore stops using it when it next restarts.',
			lost,
			go: 'Delete',
			danger: true
		});
		if (!yes) return;
		if (await write(channels.filter((c) => c !== current))) void open('');
	}

	// ---- test ----
	let testing = $state(false);
	/** What the test says; homeCore's own words when left empty. */
	let testText = $state('');
	async function test() {
		if (!current) return;
		testing = true;
		const err = await sendTest(current.name, testText);
		testing = false;
		const at = timeOf(Date.now());
		tested = err
			? { ok: false, text: err }
			: { ok: true, text: `A test went to ${current.name} at ${at}. Check that it arrived.` };
	}
	// Every channel at once, from the list.
	let testedAll = $state<{ ok: boolean; text: string } | null>(null);
	async function testAll() {
		testedAll = null;
		testing = true;
		const err = await sendTest('all');
		testing = false;
		const at = timeOf(Date.now());
		testedAll = err
			? { ok: false, text: err }
			: { ok: true, text: `A test went to every channel at ${at}. Check that each arrived.` };
	}

	async function restartNow() {
		const yes = await ask({
			title: 'Restart homeCore?',
			lost: [
				'Every screen in the house disconnects until it is back, usually under a minute.',
				'Plugins restart and reconnect to their devices.',
				'Automations don’t run while it is down.'
			],
			go: 'Restart',
			danger: true
		});
		if (!yes) return;
		trouble = await restart();
		if (!trouble) saved = false;
	}
</script>

{#if !session.isAdmin}
	<p class="quiet">{notAdmin('Notifications are for admins.', 'manage notifications')}</p>
{:else}
	<SettingsPage title={pageTitle} {facts}>
		{#snippet actions()}
			{#if !alone && channels !== null}
				{#if channels.length > 1}
					<button type="button" class="hc-btn" disabled={testing} onclick={testAll}
						>Test every channel</button
					>
				{/if}
				<button type="button" class="hc-btn go" onclick={() => open('?add')}
					><Plus size={16} aria-hidden="true" />Add a channel</button
				>
			{/if}
		{/snippet}
		{#if trouble}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{trouble}</span></div>
		{/if}
		{#if channels === null}
			{#if !trouble}<p class="quiet">Loading…</p>{/if}
		{:else}
			{#if saved}
				<div class="hc-notice" role="status">
					<span class="hc-notice-text"
						><strong>Saved to homecore.toml.</strong> homeCore reads channels when it starts: restart
						it to use the change.</span
					>
					<button type="button" class="hc-btn small" onclick={restartNow}>Restart homeCore</button>
				</div>
			{/if}
			{#if testedAll && !alone}
				<div class="hc-notice" class:bad={!testedAll.ok} role="status">
					<span class="hc-notice-text"
						><strong>{testedAll.ok ? 'Sent.' : 'Not everywhere.'}</strong>
						{testedAll.text}</span
					>
				</div>
			{/if}
			<ListDetail {chosen} label="Channels">
				{#snippet list()}
					{#if channels!.length > 0}
						<ul class="channels">
							{#each channels! as c (c.name)}
								{@const p = isProvider(c.type) ? PROVIDERS[c.type] : null}
								{@const Icon = iconOf(c.type)}
								{@const n = sendersOf(c.name)}
								<li>
									<a
										class="hc-pick"
										href={`?c=${encodeURIComponent(c.name)}`}
										aria-current={current === c && askedNew === null && !adding
											? 'page'
											: undefined}
										onclick={(e) => {
											e.preventDefault();
											void open(`?c=${encodeURIComponent(c.name)}`);
										}}
									>
										<span class="hc-item-icon" aria-hidden="true"
											><Icon size={17} strokeWidth={1.9} /></span
										>
										<span class="text">
											<strong>{c.name}</strong>
											<span class="hc-small">{p?.label ?? c.type} · {summary(c)}</span>
										</span>
										<span class="hc-state" class:info={n > 0} class:off={n === 0}
											>{n === 0 ? 'Unused' : n === 1 ? 'One sender' : `${n} senders`}</span
										>
									</a>
								</li>
							{/each}
						</ul>
						<p class="hc-small hint">
							Automations name a channel; <code>all</code> sends to every one.
						</p>
					{:else}
						<div class="hc-panel">
							<div class="hc-empty">
								<strong>No channels yet</strong>
								Add one so automations and alerts can reach your phone.
								<button type="button" class="hc-btn go" onclick={() => open('?add')}
									><Plus size={16} aria-hidden="true" />Add a channel</button
								>
							</div>
						</div>
					{/if}
				{/snippet}
				{#snippet detail()}
					{#if adding}
						<section class="hc-panel">
							<div class="hc-panel-head">
								<div class="who">
									{#if wide.current}<h2 class="hc-section-title">Add a channel</h2>{/if}
									<p class="hc-small">Which service should it send through?</p>
								</div>
							</div>
							<div class="hc-panel-body providers">
								{#each Object.entries(PROVIDERS) as [id, p] (id)}
									{@const Icon = iconOf(id)}
									<button type="button" class="hc-choice" onclick={() => open(`?new=${id}`)}>
										<span class="hc-item-icon" aria-hidden="true"
											><Icon size={17} strokeWidth={1.9} /></span
										>
										<strong>{p.label}</strong>
									</button>
								{/each}
							</div>
						</section>
					{:else if type !== undefined && !isProvider(type)}
						<section class="hc-panel">
							<div class="hc-panel-head">
								<h2 class="hc-section-title">{current?.name}</h2>
							</div>
							<div class="hc-empty">
								<strong>Edited in homecore.toml</strong>
								A “{type}” channel this app doesn’t know how to edit.
							</div>
						</section>
					{:else if type !== undefined}
						{@const Icon = iconOf(type)}
						<section class="hc-panel">
							<div class="hc-panel-head head">
								<span class="hc-item-icon" aria-hidden="true"
									><Icon size={17} strokeWidth={1.9} /></span
								>
								<div class="who">
									{#if wide.current}<h2 class="hc-section-title">{title}</h2>{/if}
									<p class="hc-small">
										{PROVIDERS[type].label}{current && askedNew === null
											? ` · ${summary(current)}`
											: ''}
									</p>
								</div>
								{#if tested}
									<span class="hc-state tag" class:good={tested.ok} class:bad={!tested.ok}
										>{tested.ok ? 'Test sent' : 'Test failed'}</span
									>
								{/if}
							</div>
							<div class="hc-panel-body body">
								{#if current && askedNew === null}
									<div class="test">
										<input
											class="hc-input"
											bind:value={testText}
											placeholder="What the test says (optional)"
											aria-label="What the test says"
										/>
										<button
											type="button"
											class="hc-btn"
											disabled={testing || form.dirty}
											title={form.dirty ? 'Save first: a test uses the saved channel' : undefined}
											onclick={test}>{testing ? 'Sending…' : 'Send a test'}</button
										>
									</div>
								{/if}
								{#if tested}
									<div class="hc-notice" class:bad={!tested.ok} role="status">
										<span class="hc-notice-text"
											><strong>{tested.ok ? 'Sent.' : 'Didn’t send.'}</strong>
											{tested.text}</span
										>
									</div>
								{/if}
								<SectionForm {form} section={form.descriptor.sections[0]!} showKeys={false} />
								{#if badName && form.draft.name !== undefined}
									<p class="problem" role="alert">{badName}</p>
								{/if}
							</div>
							{#if current && askedNew === null}
								<div class="hc-panel-head">
									<p class="hc-eyebrow uses">
										{using.length + alsoUsing.length === 0
											? 'Nothing sends here yet'
											: 'Sent here by'}
									</p>
								</div>
								{#if using.length + alsoUsing.length > 0}
									<ul class="hc-list">
										{#each using as r (r.id)}
											<li class="hc-item">
												<a
													class="hc-item-body"
													href={`/settings/automations/${encodeURIComponent(r.id)}`}>{r.name}</a
												>
												<span class="hc-small">Automation</span>
											</li>
										{/each}
										{#each alsoUsing as w (w.what)}
											<li class="hc-item">
												<span class="hc-item-body">{w.what}</span>
												<span class="hc-small">Alert</span>
											</li>
										{/each}
									</ul>
								{/if}
								<div class="foot">
									<button type="button" class="hc-btn danger" onclick={remove}
										>Delete this channel</button
									>
									<span class="hc-small"
										>Saved to the <code>[[notify.channels]]</code> list in homecore.toml.</span
									>
								</div>
							{/if}
						</section>
					{/if}
				{/snippet}
			</ListDetail>
		{/if}
	</SettingsPage>
	{#if channels !== null && (form.dirty || askedNew !== null)}
		<SaveBar
			count={Math.max(form.changes.length, 1)}
			summary={saveSummary}
			{saving}
			{blocked}
			{save}
			discard={() => (askedNew !== null ? open('') : form.discard())}
			saveLabel={askedNew !== null ? 'Add the channel' : 'Save'}
		/>
	{/if}
{/if}

<style>
	.channels {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.text {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}
	.text .hc-small {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.hint {
		margin: var(--space-3) var(--space-3) 0;
	}
	.head {
		flex-wrap: wrap;
		gap: var(--space-3);
	}
	.who {
		flex: 1 1 200px;
		min-width: 0;
	}
	.who p,
	.uses {
		margin: 0;
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.providers {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
		gap: var(--space-3);
	}
	.providers .hc-choice {
		flex-direction: row;
		align-items: center;
		cursor: pointer;
	}
	.providers .hc-choice:hover {
		border-color: var(--line-strong);
	}
	.test {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.test input {
		flex: 1 1 200px;
	}
	.problem {
		margin: 0;
		font-size: var(--text-note);
		color: var(--state-bad-ink);
	}
	.hc-item a {
		color: var(--ink);
		text-decoration: none;
	}
	.hc-item a:hover {
		text-decoration: underline;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-top: 1px solid var(--card-line);
	}
	.quiet {
		color: var(--ink-muted);
	}
</style>
