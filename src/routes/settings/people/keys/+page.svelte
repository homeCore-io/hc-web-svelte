<!--
	API keys (A5): for scripts and other programs — what each is for, what
	it may do, when it was last used. A new key is shown once. Keys can be
	renamed, narrowed, kept to some addresses, given longer, given a new
	secret or revoked; an admin can make one for someone else. Wall tablets
	have their own keys, under Displays.
-->
<script lang="ts">
	import { pluginLabel } from '#lib/inventory.js';
	import { fullDateOf } from '#lib/when.js';
	import Plus from '@lucide/svelte/icons/plus';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { copyText } from '#lib/runtimes.js';
	import { onMount } from 'svelte';
	import { onReturn } from '#lib/refresh.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { daysAgo } from '#lib/settings.js';
	import { compareVersions } from '#lib/plugins.js';
	import {
		EXPIRY,
		LEVEL_WORDS,
		keyGroups,
		keyState,
		keyWords,
		levelOf,
		scopeChoices,
		scopesFor,
		type ApiKey,
		type KeyLevel,
		type Person,
		type RoleInfo
	} from '#lib/people.js';
	import {
		editKey,
		loadKeys,
		loadPeople,
		loadRoles,
		makeKey,
		revokeKey,
		rotateKey
	} from '#lib/peopleAdmin.js';

	$effect(() =>
		heading.show(
			null,
			session.isAdmin
				? { href: '/settings/people', label: 'People and access' }
				: { href: '/me', label: 'Me' }
		)
	);

	let keys = $state<ApiKey[] | null>(null);
	let people = $state<Person[]>([]);
	let roles = $state<RoleInfo[]>([]);
	let failed = $state<string | null>(null);
	// homeCore checks a key's addresses from 0.1.80; before, it only kept them.
	let checksAddresses = $state(false);
	async function load() {
		void fetch('/api/v1/health')
			.then((r) => r.json())
			.then((h: { version?: string }) => {
				checksAddresses = !!h.version && compareVersions(h.version, '0.1.80') >= 0;
			})
			.catch(() => {});
		const [k, p, r] = await Promise.all([loadKeys(), loadPeople(), loadRoles()]);
		if (!k.ok) return void (failed = k.error);
		keys = k.data;
		if (p.ok) people = p.data;
		if (r.ok) roles = r.data;
	}
	onMount(() => {
		void load();
		return onReturn(load);
	});

	const groups = $derived(keys ? keyGroups(keys, clock.now) : { live: [], stopped: [] });
	const mine = $derived(session.me?.scopes ?? []);
	const nameOf = (uid: string) =>
		uid === session.me?.id ? 'you' : (people.find((p) => p.id === uid)?.username ?? 'someone gone');
	/** What someone holds — the most a key of theirs can be given. */
	const scopesOf = (uid: string, fallback: string[]) => {
		if (uid === session.me?.id) return mine;
		const role = people.find((p) => p.id === uid)?.role;
		return roles.find((r) => r.role === role)?.scopes ?? fallback;
	};
	const ownerScopes = (k: ApiKey) => scopesOf(k.owner_uid, k.scopes);
	const canForOthers = $derived(session.can('api_keys:admin') && people.length > 1);
	/** Addresses as typed — commas, spaces or lines between them. */
	const addressesOf = (text: string) =>
		text
			.split(/[\s,]+/)
			.map((x) => x.trim())
			.filter(Boolean);
	const when = (iso: string | null) => (iso ? daysAgo(iso, clock.now) : 'never');
	const facts = $derived(
		[
			'For scripts and other programs',
			keys
				? groups.live.length === 1
					? 'one in use'
					: `${groups.live.length || 'none'} in use`
				: '',
			groups.stopped.length ? `${groups.stopped.length} stopped` : ''
		]
			.filter(Boolean)
			.join(' · ')
	);
	let formEl = $state<HTMLElement | undefined>(undefined);
	function startNew() {
		made = null;
		copied = '';
		fresh();
		formEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		formEl?.querySelector('input')?.focus();
	}

	// ---- a new key, or editing one ----
	let editing = $state<ApiKey | null>(null);
	let label = $state('');
	let level = $state<KeyLevel>('read');
	let custom = $state<string[]>([]);
	let expiry = $state<number | null>(90);
	/** Editing: stop it this many days from now, or leave it (null). */
	let extend = $state<number | null>(null);
	let owner = $state('');
	let addresses = $state('');
	let made = $state<{ label: string; token: string } | null>(null);
	let note = $state<string | null>(null);
	let busy = $state(false);

	const holds = $derived(editing ? ownerScopes(editing) : owner ? scopesOf(owner, mine) : mine);
	const scopes = $derived(level === 'custom' ? custom : scopesFor(level, holds));

	function fresh() {
		editing = null;
		label = '';
		level = 'read';
		custom = [];
		expiry = 90;
		extend = null;
		owner = '';
		addresses = '';
		note = null;
	}
	function edit(k: ApiKey) {
		made = null;
		editing = k;
		label = k.label;
		level = levelOf(k.scopes, ownerScopes(k));
		custom = [...k.scopes];
		extend = null;
		addresses = (k.allowed_cidrs ?? []).join(', ');
		note = null;
	}
	function pickLevel(l: KeyLevel) {
		if (l === 'custom' && level !== 'custom') custom = [...scopes];
		level = l;
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		note = null;
		if (!label.trim()) return void (note = 'Say what it’s for.');
		if (!scopes.length) return void (note = 'Give it something it may do.');
		busy = true;
		if (editing) {
			const limit = addressesOf(addresses);
			const was = editing.allowed_cidrs ?? [];
			const r = await editKey(editing.id, {
				label: label.trim(),
				scopes,
				...(extend === null ? {} : { expires_in_days: extend }),
				...(checksAddresses && limit.join() !== was.join() ? { allowed_cidrs: limit } : {})
			});
			busy = false;
			if (!r.ok) return void (note = r.error);
			fresh();
		} else {
			const r = await makeKey({
				label: label.trim(),
				scopes,
				...(expiry === null ? {} : { expires_in_days: expiry }),
				...(owner ? { owner_uid: owner } : {}),
				...(checksAddresses && addresses.trim() ? { allowed_cidrs: addressesOf(addresses) } : {})
			});
			busy = false;
			if (!r.ok) return void (note = r.error);
			made = { label: r.data.label, token: r.data.token };
			fresh();
		}
		await load();
	}

	// '' not tried, 'yes' copied, 'no' the browser wouldn't.
	let copied = $state<'' | 'yes' | 'no'>('');
	async function copy() {
		if (!made) return;
		copied = (await copyText(made.token)) ? 'yes' : 'no';
	}

	async function rotate(k: ApiKey) {
		const ok = await ask({
			title: `A new secret for “${keyName(k.label)}”?`,
			body: 'The old one stops working now. Put the new one where the program reads it.',
			go: 'New secret',
			danger: true
		});
		if (!ok) return;
		const r = await rotateKey(k.id);
		if (!r.ok) return void (note = r.error);
		fresh();
		made = { label: k.label, token: r.data.token };
		await load();
	}

	async function revoke(k: ApiKey) {
		const ok = await ask({
			title: `Revoke “${keyName(k.label)}”?`,
			body: 'It stops working at once, and can’t be turned back on.',
			go: 'Revoke',
			danger: true
		});
		if (!ok) return;
		const r = await revokeKey(k.id);
		if (!r.ok) return void (note = r.error);
		if (editing?.id === k.id) fresh();
		await load();
	}
	/** A key homeCore made for a plugin is labeled with its id: said by its name. */
	const keyName = (label: string) => {
		const m = /^plugin (plugin\.[\w-]+)$/.exec(label);
		return m ? `${pluginLabel(m[1])} plugin` : label;
	};
</script>

{#if !session.can('devices:read')}
	<p class="quiet">Keys are for people who can see the house.</p>
{:else}
	<SettingsPage title="API keys" {facts}>
		{#snippet actions()}
			<a class="hc-btn" href="/settings/displays">Displays</a>
			<button type="button" class="hc-btn go" onclick={startNew}
				><Plus size={16} aria-hidden="true" />New key</button
			>
		{/snippet}
		<div class="split">
			<div class="col">
				<section class="hc-panel">
					<div class="hc-panel-head">
						<h2 class="hc-eyebrow">In use</h2>
						{#if keys}<span class="hc-small">{groups.live.length}</span>{/if}
					</div>
					{#if failed}
						<div class="hc-notice bad inset" role="alert">
							<span class="hc-notice-text">{failed}</span>
						</div>
					{:else if keys === null}
						<p class="hc-small pad">Loading…</p>
					{:else if groups.live.length === 0}
						<div class="hc-empty">
							<strong>No keys in use</strong>
							A key lets a script or another program reach the house without a person’s password. Wall
							tablets have their own, under Displays.
						</div>
					{:else}
						<ul class="hc-list">
							{#each groups.live as k (k.id)}
								<li class="hc-item key" class:now={editing?.id === k.id}>
									<span class="hc-item-icon" aria-hidden="true"><KeyRound size={17} /></span>
									<span class="hc-item-body">
										{keyName(k.label)}
										<span class="hc-small"
											>Made by {nameOf(k.owner_uid)}
											{daysAgo(k.created_at, clock.now)} · last used {when(
												k.last_used_at
											)}{k.expires_at ? ` · stops ${fullDateOf(k.expires_at)}` : ''}</span
										>
										<span class="hc-small">Can {keyWords(k.scopes)}</span>
										{#if k.allowed_cidrs?.length}<span class="hc-small"
												>Only from {k.allowed_cidrs.join(', ')}{checksAddresses
													? ''
													: ' (not checked by this homeCore)'}</span
											>{/if}
										<span class="mono">hc_sk_{k.prefix}…</span>
									</span>
									<span class="hc-state good">In use</span>
									<div class="acts">
										<button type="button" class="hc-btn small" onclick={() => edit(k)}
											>Change</button
										>
										<button type="button" class="hc-btn small" onclick={() => rotate(k)}
											>New secret</button
										>
										<button
											type="button"
											class="hc-btn small quiet danger"
											onclick={() => revoke(k)}>Revoke</button
										>
									</div>
								</li>
							{/each}
						</ul>
					{/if}
				</section>
				{#if groups.stopped.length}
					<section class="hc-panel">
						<div class="hc-panel-head">
							<h2 class="hc-eyebrow">Stopped</h2>
							<span class="hc-small">{groups.stopped.length}</span>
						</div>
						<ul class="hc-list">
							{#each groups.stopped as k (k.id)}
								<li class="hc-item">
									<span class="hc-item-icon" aria-hidden="true"><KeyRound size={17} /></span>
									<span class="hc-item-body old">
										{keyName(k.label)}
										<span class="hc-small"
											>Made by {nameOf(k.owner_uid)}
											{daysAgo(k.created_at, clock.now)}</span
										>
										<span class="hc-small">Could {keyWords(k.scopes)}</span>
									</span>
									<span class="hc-state off">{keyState(k, clock.now)}</span>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			</div>

			<section class="hc-panel" bind:this={formEl}>
				{#if made}
					<div class="hc-panel-head">
						<h2 class="hc-section-title">“{made.label}”</h2>
					</div>
					<div class="hc-panel-body form">
						<p class="say">
							Here is the key. It’s shown <strong>only now</strong>, so put it where the program
							reads it.
						</p>
						<code class="token">{made.token}</code>
						<div class="acts">
							<button type="button" class="hc-btn go" onclick={copy}
								>{copied === 'yes' ? 'Copied' : 'Copy'}</button
							>
							<button type="button" class="hc-btn" onclick={() => ((made = null), (copied = ''))}
								>Done</button
							>
						</div>
						{#if copied === 'no'}
							<div class="hc-notice bad" role="alert">
								<span class="hc-notice-text"
									>The browser wouldn’t copy it. Select the key above and copy it by hand.</span
								>
							</div>
						{/if}
					</div>
				{:else}
					<div class="hc-panel-head">
						<h2 class="hc-section-title">{editing ? `Editing “${editing.label}”` : 'New key'}</h2>
					</div>
					<form class="hc-panel-body form" onsubmit={save}>
						<label class="hc-field">
							<span class="hc-label">What it’s for</span>
							<input
								class="hc-input"
								bind:value={label}
								placeholder="Backup script on the NAS"
								autocomplete="off"
							/>
						</label>
						{#if !editing && canForOthers}
							<label class="hc-field">
								<span class="hc-label">Whose key</span>
								<select class="hc-select" bind:value={owner} onchange={() => (custom = [])}>
									<option value="">Yours</option>
									{#each people.filter((p) => p.id !== session.me?.id) as p (p.id)}<option
											value={p.id}>{p.username}’s</option
										>{/each}
								</select>
							</label>
						{/if}
						<fieldset>
							<legend class="hc-label">What it may do</legend>
							{#each Object.entries(LEVEL_WORDS) as [id, w] (id)}
								<label class="hc-choice choice" class:on={level === id}>
									<input
										type="radio"
										name="level"
										checked={level === id}
										onchange={() => pickLevel(id as KeyLevel)}
									/>
									<span><strong>{w.name}</strong><span class="hc-small">{w.what}</span></span>
								</label>
							{/each}
						</fieldset>
						{#if level === 'custom'}
							<div class="scopes">
								{#each scopeChoices(holds) as g (g.group)}
									<div class="group">
										<span class="gname">{g.group}</span>
										{#each g.scopes as s (s)}
											<label class="check"
												><input type="checkbox" value={s} bind:group={custom} />
												<span class="mono">{s.split(':')[1]}</span></label
											>
										{/each}
									</div>
								{/each}
							</div>
						{/if}
						{#if !editing}
							<label class="hc-field">
								<span class="hc-label">Stops working</span>
								<select class="hc-select" bind:value={expiry}>
									{#each EXPIRY as e (e.label)}<option value={e.days}>{e.label}</option>{/each}
								</select>
							</label>
						{:else}
							<label class="hc-field">
								<span class="hc-label">Stops working</span>
								<select class="hc-select" bind:value={extend}>
									<option value={null}
										>{editing.expires_at
											? `as now: ${fullDateOf(editing.expires_at)}`
											: 'as now: never'}</option
									>
									{#each EXPIRY.filter((e) => e.days !== null) as e (e.label)}<option value={e.days}
											>{e.label} from today</option
										>{/each}
								</select>
							</label>
						{/if}
						{#if checksAddresses}
							<label class="hc-field">
								<span class="hc-label">Only from (optional)</span>
								<input
									class="hc-input"
									bind:value={addresses}
									placeholder="192.168.1.0/24, 192.168.1.7"
									autocomplete="off"
									spellcheck="false"
								/>
								<span class="hc-small"
									>Networks or single addresses, from where the program runs. Leave it empty for
									anywhere. A program that reaches homeCore through this app is seen at the app’s
									address.</span
								>
							</label>
						{/if}
						{#if note}
							<div class="hc-notice bad" role="alert">
								<span class="hc-notice-text">{note}</span>
							</div>
						{/if}
						<div class="acts">
							<button class="hc-btn go" type="submit" disabled={busy}
								>{editing ? 'Save' : busy ? 'Making…' : 'Make the key'}</button
							>
							{#if editing}<button type="button" class="hc-btn quiet" onclick={fresh}>Cancel</button
								>{/if}
						</div>
						{#if !checksAddresses}
							<p class="hc-small">
								This homeCore keeps addresses a key may be used from but doesn’t check them, so this
								page doesn’t offer it. homeCore 0.1.80 does.
							</p>
						{/if}
					</form>
				{/if}
			</section>
		</div>
	</SettingsPage>
{/if}

<style>
	.split {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
		gap: var(--space-5);
		align-items: start;
	}
	.col {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		min-width: 0;
	}
	.hc-item-body {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.hc-item-body.old {
		color: var(--ink-muted);
	}
	.key {
		align-items: flex-start;
	}
	.key.now {
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.mono {
		font-family: var(--font-num);
		font-size: var(--text-small);
		color: var(--ink-2);
		overflow-wrap: anywhere;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.key .acts {
		flex: 1 1 100%;
		padding-left: 44px;
	}
	.pad,
	.say {
		margin: 0;
	}
	.pad {
		padding: var(--space-4);
	}
	.inset {
		margin: var(--space-3) var(--space-4);
	}
	.form {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.say {
		font-size: var(--text-body);
		line-height: 20px;
	}
	.token {
		display: block;
		padding: var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface-2);
		font-family: var(--font-num);
		font-size: var(--text-note);
		overflow-wrap: anywhere;
		user-select: all;
	}
	fieldset {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend {
		padding: 0;
		margin-bottom: 6px;
		font-size: var(--text-small);
		font-weight: 600;
		color: var(--ink-2);
	}
	.choice {
		flex-direction: row;
		align-items: flex-start;
		gap: var(--space-3);
		padding: var(--space-3);
		cursor: pointer;
	}
	.choice > span {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.choice input {
		margin-top: 3px;
		accent-color: var(--accent);
	}
	.scopes {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--r-m);
		background: var(--surface-2);
	}
	.group {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.gname {
		flex: none;
		width: 110px;
		font-size: var(--text-note);
		font-weight: 600;
	}
	.check {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: var(--text-note);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
</style>
