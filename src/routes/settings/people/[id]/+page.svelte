<!--
	One person (A5): their role, a new password if they've forgotten theirs,
	their PIN cleared if forgotten, the keys they made, and removing them.
	The house always keeps an admin.
-->
<script lang="ts">
	import { notAdmin } from '#lib/refusals.js';
	import Avatar from '#lib/components/Avatar.svelte';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { fullDateOf } from '#lib/when.js';
	import { onMount } from 'svelte';
	import { onReturn } from '#lib/refresh.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import {
		ROLE_WORDS,
		keyState,
		keyWords,
		lastAdmin,
		ordered,
		programKeys,
		roleName,
		type ApiKey,
		type Person,
		type RoleInfo
	} from '#lib/people.js';
	import {
		clearPin,
		loadKeys,
		loadPeople,
		loadRoles,
		removePerson,
		setPassword,
		setRole
	} from '#lib/peopleAdmin.js';

	const id = $derived(page.params.id ?? '');
	let people = $state<Person[] | null>(null);
	let roles = $state<RoleInfo[]>([]);
	let keys = $state<ApiKey[]>([]);
	let failed = $state<string | null>(null);

	async function load() {
		const [p, r, k] = await Promise.all([loadPeople(), loadRoles(), loadKeys()]);
		if (!p.ok) return void (failed = p.error);
		people = p.data;
		if (r.ok) roles = ordered(r.data);
		if (k.ok) keys = k.data;
	}
	onMount(() => {
		void load();
		return onReturn(load);
	});

	const person = $derived(people?.find((p) => p.id === id));
	const isMe = $derived(person?.id === session.me?.id);
	$effect(() =>
		heading.show(null, {
			href: '/settings/people',
			label: 'People and access'
		})
	);
	// homeCore with A5 says whether a PIN is set — and ends sessions on a new role.
	const newCore = $derived(person?.has_pin !== undefined);

	// ---- role ----
	let role = $state('');
	$effect(() => {
		if (person) role = person.role;
	});
	const keeps = $derived(!!people && !!person && !lastAdmin(people, person, role));
	const changed = $derived(!!person && role !== person.role);
	let roleNote = $state<string | null>(null);
	async function saveRole() {
		if (!person || !changed) return;
		if (isMe) {
			const ok = await ask({
				title: `Make yourself ${roleName(role).toLowerCase()}?`,
				body: 'You’ll be signed out, and sign in again without admin. You won’t be able to undo this yourself.',
				go: 'Change my role',
				danger: true
			});
			if (!ok) return;
		}
		const r = await setRole(person.id, role);
		if (!r.ok) return void (roleNote = r.error);
		if (isMe) return void (await session.signOut(), goto('/login'));
		roleNote = newCore
			? `${person.username} is now ${roleName(role).toLowerCase()}. They’re signed out everywhere and sign in again under it.`
			: `${person.username} is now ${roleName(role).toLowerCase()}. It applies when they next sign in.`;
		await load();
	}

	const title = $derived(person ? `${person.username}${isMe ? ' (you)' : ''}` : 'Person');
	const facts = $derived(person ? `Since ${fullDateOf(person.created_at)}` : undefined);

	// ---- password ----
	let settingPassword = $state(false);
	let password = $state('');
	let passwordNote = $state<string | null>(null);
	async function savePassword(e: SubmitEvent) {
		e.preventDefault();
		if (!person) return;
		if (password.length < 8) return void (passwordNote = 'At least 8 characters.');
		const r = await setPassword(person.id, password);
		if (!r.ok) return void (passwordNote = r.error);
		password = '';
		settingPassword = false;
		passwordNote = `Set. ${person.username} is signed out everywhere; give them the new one in person.`;
	}

	// ---- PIN ----
	let pinNote = $state<string | null>(null);
	async function forgetPin() {
		if (!person) return;
		const r = await clearPin(person.id);
		if (!r.ok)
			return void (pinNote =
				r.status === 404 || r.status === 405
					? 'This homeCore can’t clear someone else’s PIN yet.'
					: r.error);
		pinNote = `Removed. ${person.username} can choose another on Me.`;
		await load();
	}

	// ---- keys ----
	const theirs = $derived(
		person
			? programKeys(keys)
					.filter((k) => k.owner_uid === person.id && keyState(k, clock.now) === 'in use')
					.sort((a, b) => b.created_at.localeCompare(a.created_at))
			: []
	);

	// ---- remove ----
	let removeNote = $state<string | null>(null);
	async function remove() {
		if (!person) return;
		const ok = await ask({
			title: `Delete ${person.username}?`,
			body: 'They can’t sign in any more. Automations, scenes and pages they made stay.',
			lost: [
				'Their own Home, phone bar and preferences',
				...(theirs.length
					? [`${theirs.length === 1 ? 'The key' : `The ${theirs.length} keys`} they made`]
					: [])
			],
			go: 'Delete',
			danger: true
		});
		if (!ok) return;
		const r = await removePerson(person.id);
		if (!r.ok) return void (removeNote = r.error);
		void goto('/settings/people');
	}
</script>

{#if !session.isAdmin}
	<p class="quiet">
		{notAdmin('People and access are for the house’s admins.', 'manage people')}
	</p>
{:else}
	<SettingsPage {title} {facts} width="reading">
		{#if failed}
			<div class="hc-notice bad" role="alert">
				<CircleAlert size={18} aria-hidden="true" /><span class="hc-notice-text">{failed}</span>
			</div>
		{:else if people === null}
			<p class="quiet" role="status">Loading…</p>
		{:else if !person}
			<section class="hc-panel">
				<div class="hc-empty">
					<strong>Nobody has that account</strong>
					They may have been removed.
					<a class="hc-btn" href="/settings/people">Everyone</a>
				</div>
			</section>
		{:else}
			<header class="who">
				<Avatar person={person.id} name={person.username} size={72} />
				<span class="whotext">
					<span
						class="hc-state tag"
						class:on={person.role === 'admin'}
						class:info={person.role !== 'admin'}>{roleName(person.role)}</span
					>
					<span class="hc-small">{ROLE_WORDS[person.role]?.what ?? ''}</span>
				</span>
			</header>
			{#if page.url.searchParams.get('added')}
				<div class="hc-notice" role="status">
					<span class="hc-notice-text"
						>Added. Give {person.username} their password in person. They can change it, and set a PIN,
						on Me.</span
					>
				</div>
			{/if}

			<section class="hc-panel">
				<div class="hc-panel-head"><h2 class="hc-eyebrow">Role</h2></div>
				<div class="hc-panel-body stack">
					<div class="roles" role="radiogroup" aria-label="Role">
						{#each roles as r (r.role)}
							<button
								type="button"
								class="hc-choice"
								class:on={role === r.role}
								role="radio"
								aria-checked={role === r.role}
								onclick={() => (role = r.role)}
							>
								<strong>{roleName(r.role)}</strong>
								<span class="hc-small">{ROLE_WORDS[r.role]?.what ?? ''}</span>
							</button>
						{/each}
					</div>
					{#if changed && !keeps}
						<div class="hc-notice">
							<span class="hc-notice-text"
								>{person.username} is the house’s only admin, so stays one. Make someone else an admin
								first.</span
							>
						</div>
					{:else if changed}
						<div class="row">
							<span class="hc-small"
								>{newCore
									? `${isMe ? 'Your' : `${person.username}’s`} sessions end when you save, so the new role applies at once.`
									: 'It applies when they next sign in.'}</span
							>
							<button type="button" class="hc-btn quiet" onclick={() => (role = person.role)}
								>Cancel</button
							>
							<button type="button" class="hc-btn go" onclick={saveRole}>Save</button>
						</div>
					{/if}
					{#if roleNote}<p class="hc-small" role="status">{roleNote}</p>{/if}
				</div>
			</section>

			<section class="hc-panel">
				<div class="hc-panel-head"><h2 class="hc-eyebrow">Password</h2></div>
				<div class="hc-panel-body stack">
					{#if isMe}
						<span class="hc-small">Change your own on <a href="/me#password">Me</a>.</span>
					{:else if settingPassword}
						<form class="row" onsubmit={savePassword}>
							<input
								class="hc-input grow"
								type="password"
								bind:value={password}
								autocomplete="new-password"
								aria-label="New password"
								placeholder="New password"
								required
							/>
							<button class="hc-btn go" type="submit">Set</button>
							<button type="button" class="hc-btn quiet" onclick={() => (settingPassword = false)}
								>Cancel</button
							>
						</form>
					{:else}
						<div class="row">
							<span class="hc-small grow"
								>Set a new one if {person.username} has forgotten theirs. They’re signed out everywhere,
								phones and computers.</span
							>
							<button type="button" class="hc-btn" onclick={() => (settingPassword = true)}
								>Set a new password</button
							>
						</div>
					{/if}
					{#if passwordNote}<p class="hc-small" role="status">{passwordNote}</p>{/if}
				</div>
			</section>

			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">PIN for displays</h2>
					{#if person.has_pin !== undefined}
						<span class="hc-state" class:good={person.has_pin} class:off={!person.has_pin}
							>{person.has_pin ? 'Set' : 'Not set'}</span
						>
					{/if}
				</div>
				<div class="hc-panel-body stack">
					{#if person.has_pin === undefined}
						<span class="hc-small"
							>{person.username} sets their own on Me. This homeCore doesn’t say whether one is set.</span
						>
					{:else if person.has_pin}
						<div class="row">
							<span class="hc-small grow"
								>If it’s forgotten, remove it here so {isMe ? 'you' : 'they'} can choose another on Me.</span
							>
							<button type="button" class="hc-btn" onclick={forgetPin}>Remove PIN</button>
						</div>
					{:else}
						<span class="hc-small"
							>{isMe ? 'You set yours' : `${person.username} sets their own`} on Me.</span
						>
					{/if}
					{#if pinNote}<p class="hc-small" role="status">{pinNote}</p>{/if}
				</div>
			</section>

			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">Keys {isMe ? 'you' : 'they'} made</h2>
					{#if theirs.length > 0}<a class="hc-btn small quiet" href="/settings/people/keys"
							>API keys</a
						>{/if}
				</div>
				{#if theirs.length === 0}
					<p class="hc-small pad">None in use.</p>
				{:else}
					<ul class="hc-list">
						{#each theirs as k (k.id)}
							<li class="hc-item">
								<span class="hc-item-icon"><KeyRound size={16} aria-hidden="true" /></span>
								<span class="hc-item-body"
									>{k.label}<span class="hc-small">Can {keyWords(k.scopes)}</span></span
								>
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			{#if !isMe}
				<section class="hc-panel">
					<div class="hc-panel-head"><h2 class="hc-eyebrow">Remove</h2></div>
					<div class="hc-panel-body stack">
						<div class="row">
							<span class="hc-small grow"
								>{lastAdmin(people, person)
									? 'The house’s only admin can’t be removed.'
									: `${person.username} can’t sign in any more and their own Home is deleted. Automations, scenes and pages they made stay.`}</span
							>
							{#if !lastAdmin(people, person)}
								<button type="button" class="hc-btn danger" onclick={remove}
									>Delete {person.username}</button
								>
							{/if}
						</div>
						{#if removeNote}
							<div class="hc-notice bad" role="alert">
								<span class="hc-notice-text">{removeNote}</span>
							</div>
						{/if}
					</div>
				</section>
			{/if}
		{/if}
	</SettingsPage>
{/if}

<style>
	.quiet {
		margin: 0;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.who {
		display: flex;
		align-items: center;
		gap: var(--space-4);
	}
	.whotext {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		min-width: 0;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.stack p {
		margin: 0;
	}
	.roles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
		gap: var(--space-3);
	}
	.roles .hc-choice {
		cursor: pointer;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-2) var(--space-3);
	}
	.grow {
		flex: 1 1 240px;
		min-width: 0;
	}
	.pad {
		margin: 0;
		padding: var(--space-3) var(--space-4);
	}
	.hc-item-body {
		display: flex;
		flex-direction: column;
	}
</style>
