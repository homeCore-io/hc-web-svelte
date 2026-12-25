<!--
	An ecosystem's device logins (Devices over MQTT, screen 5): each device
	that talks to homeCore's broker itself logs in with its own name and
	password. A new login's password is shown once, with what to type into
	the device; a new password, or removing the login, shuts the old one out.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import Plus from '@lucide/svelte/icons/plus';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { session } from '#lib/me.svelte.js';
	import { copyText } from '#lib/runtimes.js';
	import { heading } from '#lib/heading.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { agoOf } from '#lib/when.js';
	import { loadBroker, type BrokerStatus } from '#lib/pluginAdmin.js';
	import EcoTabs from '#lib/components/mqtt/EcoTabs.svelte';
	import {
		addLogin,
		ecosystemName,
		loadLogins,
		loadProfile,
		removeLogin,
		resetLogin,
		slug,
		type DeviceLogin
	} from '#lib/mqttDevices.js';

	const name = $derived(page.params.name ?? '');
	const label = $derived(ecosystemName(name));
	$effect(() => heading.show(null, { href: '/settings/mqtt', label: 'Devices over MQTT' }));

	let file = $state<string | null>(null);
	let logins = $state<DeviceLogin[] | null>(null);
	let asks = $state<boolean | null>(null);
	let broker = $state<BrokerStatus | null>(null);
	let failed = $state<string | null>(null);
	let note = $state<string | null>(null);
	let busy = $state(false);
	let adding = $state(false);
	let newLabel = $state('');
	let newUser = $state('');
	/** A password just made: shown this once. */
	let shown = $state<{ user: string; password: string } | null>(null);
	let copied = $state(false);

	// Where a device reaches the broker: its own address when it names one, else
	// this homeCore's, as the browser reached it (a broker listening on every
	// address, or only this machine, names none a device can use).
	const brokerHost = $derived(
		broker && !['0.0.0.0', '::', '127.0.0.1', 'localhost', '::1'].includes(broker.host)
			? broker.host
			: page.url.hostname
	);

	// The device's own name, by its label: "Garage plug" → "tasmota-garage-plug".
	const suggestedUser = $derived(newLabel.trim() ? `${slug(name)}-${slug(newLabel)}` : '');

	async function load() {
		const asking = name;
		const [l, p, b] = await Promise.all([loadLogins(asking), loadProfile(asking), loadBroker()]);
		if (asking !== name) return;
		if (!l.ok) return void (failed = l.error);
		failed = null;
		logins = l.data.logins;
		asks = l.data.broker_asks;
		if (p.ok) file = p.data.profile.file;
		if (b.ok) broker = b.data;
	}
	// Each ecosystem from the start; a password shown for one isn't for the next.
	$effect(() => {
		void name;
		untrack(() => {
			shown = null;
			note = failed = null;
			void load();
		});
	});

	async function add() {
		const user = (newUser.trim() || suggestedUser).trim();
		if (!user) return void (note = 'Say what the login is for.');
		busy = true;
		const r = await addLogin(name, user, newLabel.trim());
		busy = false;
		if (!r.ok) return void (note = r.error);
		note = null;
		shown = r.data;
		copied = false;
		adding = false;
		newLabel = '';
		newUser = '';
		await load();
	}

	async function reset(l: DeviceLogin) {
		const yes = await ask({
			title: `A new password for ${l.user}?`,
			body: 'The old one stops working: the device can’t connect with it again until it has the new one.',
			go: 'New password'
		});
		if (!yes) return;
		const r = await resetLogin(l.user);
		if (!r.ok) return void (note = r.error);
		shown = { user: l.user, password: r.data.password };
		copied = false;
	}

	async function remove(l: DeviceLogin) {
		const yes = await ask({
			title: `Remove ${l.user}?`,
			body: 'The device can’t connect with it again. One connected now stays until it drops.',
			go: 'Remove',
			danger: true
		});
		if (!yes) return;
		const r = await removeLogin(l.user);
		note = r.ok ? `${l.user} removed.` : r.error;
		if (shown?.user === l.user) shown = null;
		await load();
	}

	const facts = $derived(
		`Each ${label} device logs in to homeCore’s broker with its own name and password${
			logins ? ` · ${logins.length === 1 ? 'one login' : `${logins.length} logins`}` : ''
		}`
	);

	async function copy(text: string) {
		copied = await copyText(text);
		if (!copied) note = 'The browser wouldn’t copy it. Select the password and copy it by hand.';
	}
</script>

{#if !session.isAdmin}
	<p class="quiet">Devices over MQTT are for the house’s admins.</p>
{:else}
	<SettingsPage title={label} {facts}>
		{#snippet actions()}
			{#if logins && !adding}
				<button type="button" class="hc-btn go" onclick={() => (adding = true)}
					><Plus size={16} aria-hidden="true" />Add a login</button
				>
			{/if}
		{/snippet}
		{#if failed}
			<div class="hc-notice bad" role="alert">
				<CircleAlert size={18} aria-hidden="true" /><span class="hc-notice-text">{failed}</span>
				<a class="hc-btn small" href="/settings/mqtt">All ecosystems</a>
			</div>
		{:else if !logins}
			<p class="quiet" role="status">Loading…</p>
		{:else}
			<EcoTabs {name} {file} current="logins" />
			{#if asks === false}
				<div class="hc-notice">
					<TriangleAlert size={18} aria-hidden="true" />
					<span class="hc-notice-text"
						>The broker doesn’t ask for logins yet
						<span class="hc-small"
							>It is only on this machine. Once it’s open to the network it asks every device for
							one; make them here first.</span
						></span
					>
					{#if broker && !broker.reachable_from_network}<a
							class="hc-btn small"
							href="/settings/plugins/runtimes">Open the broker to the network</a
						>{/if}
				</div>
			{/if}
			{#if note}
				<div class="hc-notice" role="status"><span class="hc-notice-text">{note}</span></div>
			{/if}

			{#if shown}
				<section class="hc-panel shown" aria-label="New password">
					<div class="hc-panel-head">
						<h2 class="hc-section-title">Login for {shown.user}</h2>
						<span class="hc-state tag on">The password is shown this once</span>
					</div>
					<div class="hc-panel-body">
						<div class="grid">
							<div class="cell"><span>Host</span><b class="mono">{brokerHost}</b></div>
							<div class="cell">
								<span>Port</span><b class="mono">{broker?.port ?? 'Not known'}</b>
							</div>
							<div class="cell"><span>User</span><b class="mono">{shown.user}</b></div>
							<div class="cell pw">
								<span>Password</span><b class="mono">{shown.password}</b>
								<button type="button" class="hc-btn small" onclick={() => copy(shown!.password)}
									>{copied ? 'Copied' : 'Copy'}</button
								>
							</div>
						</div>
						<p class="hc-small">
							Type these into the device’s MQTT settings{name === 'tasmota'
								? ' (in Tasmota: Configuration, then MQTT)'
								: ''}.
						</p>
						<div class="actions">
							<button type="button" class="hc-btn go" onclick={() => (shown = null)}>Done</button>
						</div>
					</div>
				</section>
			{/if}

			{#if adding}
				<section class="hc-panel">
					<div class="hc-panel-head"><h2 class="hc-section-title">New login</h2></div>
					<form
						class="hc-panel-body add"
						onsubmit={(e) => {
							e.preventDefault();
							void add();
						}}
					>
						<label class="hc-field"
							><span class="hc-label">What it’s for</span><input
								class="hc-input"
								type="text"
								bind:value={newLabel}
								placeholder="Garage plug"
							/></label
						>
						<label class="hc-field"
							><span class="hc-label">User</span><input
								type="text"
								class="hc-input mono"
								bind:value={newUser}
								placeholder={suggestedUser || `${slug(name)}-garage-plug`}
							/></label
						>
						<div class="actions">
							<button type="button" class="hc-btn quiet" onclick={() => (adding = false)}
								>Cancel</button
							>
							<button type="submit" class="hc-btn go" disabled={busy}>Make it</button>
						</div>
					</form>
				</section>
			{/if}

			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">Logins</h2>
					<span class="hc-small">{logins.length}</span>
				</div>
				{#if logins.length === 0}
					<div class="hc-empty">
						<strong>No logins yet</strong>
						A device that talks to homeCore’s broker itself needs one.
						{#if !adding}<button type="button" class="hc-btn go" onclick={() => (adding = true)}
								><Plus size={16} aria-hidden="true" />Add a login</button
							>{/if}
					</div>
				{:else}
					<ul class="hc-list">
						{#each logins as l (l.user)}
							<li class="hc-item">
								<span class="hc-item-icon"><KeyRound size={16} aria-hidden="true" /></span>
								<span class="hc-item-body">
									<span class="mono user">{l.user}</span>
									<span class="hc-small">{l.label || 'No note'}</span>
								</span>
								<span class="hc-state" class:good={!!l.last_login} class:off={!l.last_login}
									>{l.last_login
										? `Connected ${agoOf(l.last_login)}`
										: 'Not connected since homeCore started'}</span
								>
								<button type="button" class="hc-btn small" onclick={() => reset(l)}
									>New password</button
								>
								<button type="button" class="hc-btn small danger" onclick={() => remove(l)}
									>Remove</button
								>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
			<p class="hc-small">
				homeCore’s own broker checks each login, not which topics it uses. For that, run an external
				Mosquitto (Settings, Configuration, MQTT broker).
			</p>
		{/if}
	</SettingsPage>
{/if}

<style>
	.quiet {
		margin: 0;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.hc-notice-text .hc-small {
		display: block;
		font-weight: 500;
	}
	.shown {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.shown .hc-panel-body {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.shown p {
		margin: 0;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
		gap: var(--space-2);
	}
	.cell {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		padding: 10px 12px;
		border-radius: var(--r-m);
		background: var(--surface-2);
	}
	.cell span {
		font-size: var(--text-small);
		color: var(--ink-muted);
	}
	.cell b {
		font-weight: 500;
		overflow-wrap: anywhere;
	}
	.cell.pw .hc-btn {
		align-self: flex-start;
		margin-top: 6px;
	}
	.mono {
		font-family: var(--font-num);
		font-size: var(--text-body);
	}
	.user {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.hc-item-body {
		display: flex;
		flex-direction: column;
	}
	.add {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
		gap: var(--space-3);
	}
	.add .actions {
		grid-column: 1 / -1;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
	}
</style>
