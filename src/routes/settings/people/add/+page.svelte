<!--
	Adding a person (A5): what they should be able to do first, then the
	name they sign in with and a first password. A PIN is theirs alone, so
	they set it on Me.
-->
<script lang="ts">
	import { notAdmin } from '#lib/refusals.js';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import UserRound from '@lucide/svelte/icons/user-round';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { MAIN_ROLES, ROLE_WORDS, ordered, roleName, type RoleInfo } from '#lib/people.js';
	import { addPerson, loadRoles } from '#lib/peopleAdmin.js';

	$effect(() => heading.show(null, { href: '/settings/people', label: 'People and access' }));

	let roles = $state<RoleInfo[]>([]);
	let role = $state('');
	let more = $state(false);
	onMount(async () => {
		const r = await loadRoles();
		if (!r.ok) return;
		roles = ordered(r.data);
		role = roles.some((x) => x.role === 'household_member') ? 'household_member' : 'user';
	});
	const main = $derived(
		[...MAIN_ROLES]
			.filter((id) => roles.some((r) => r.role === id))
			.map((id) => roles.find((r) => r.role === id)!)
	);
	const rest = $derived(roles.filter((r) => !MAIN_ROLES.includes(r.role)));
	const shown = $derived(more || rest.some((r) => r.role === role) ? [...main, ...rest] : main);

	let username = $state('');
	let password = $state('');
	let busy = $state(false);
	let note = $state<string | null>(null);
	async function add(e: SubmitEvent) {
		e.preventDefault();
		note = null;
		if (password.length < 8) return void (note = 'The password needs at least 8 characters.');
		busy = true;
		const r = await addPerson(username.trim(), password, role);
		busy = false;
		if (!r.ok)
			return void (note =
				r.status === 409 ? `There’s already someone called “${username.trim()}”.` : r.error);
		void goto(`/settings/people/${encodeURIComponent(r.data.id)}?added=1`);
	}
</script>

{#if !session.isAdmin}
	<p class="quiet">
		{notAdmin('People and access are for the house’s admins.', 'manage people')}
	</p>
{:else}
	<SettingsPage
		title="Add a person"
		facts="What they should be able to do first, then the name they sign in with and a first password"
	>
		<form class="split" onsubmit={add}>
			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow" id="roles-h">What should they be able to do?</h2>
				</div>
				<div class="hc-panel-body roles" role="radiogroup" aria-labelledby="roles-h">
					{#each shown as r (r.role)}
						<button
							type="button"
							class="hc-choice"
							class:on={role === r.role}
							role="radio"
							aria-checked={role === r.role}
							onclick={() => (role = r.role)}
						>
							<strong
								>{roleName(r.role)}
								{#if r.role === 'household_member'}<span class="hc-state tag on"
										>Suggested for family</span
									>{/if}</strong
							>
							<span class="hc-small">{ROLE_WORDS[r.role]?.what ?? r.scopes.join(', ')}</span>
						</button>
					{/each}
					{#if rest.length && shown.length < roles.length}
						<button type="button" class="hc-btn small quiet more" onclick={() => (more = true)}
							>More roles: {rest.map((r) => roleName(r.role).toLowerCase()).join(', ')}</button
						>
					{/if}
				</div>
			</section>

			<section class="hc-panel">
				<div class="hc-panel-head who">
					<span class="hc-item-icon"><UserRound size={18} aria-hidden="true" /></span>
					<span class="whotext">
						<strong>{username.trim() || 'The new person'}</strong>
						{#if role}<span
								class="hc-state tag"
								class:on={role === 'admin'}
								class:info={role !== 'admin'}>{roleName(role)}</span
							>{/if}
					</span>
				</div>
				<div class="hc-panel-body fields">
					<label class="hc-field">
						<span class="hc-label">Name they sign in with</span>
						<input
							class="hc-input"
							bind:value={username}
							autocomplete="off"
							autocapitalize="none"
							spellcheck="false"
							required
						/>
					</label>
					<label class="hc-field">
						<span class="hc-label">First password</span>
						<input
							class="hc-input"
							class:bad={password.length > 0 && password.length < 8}
							type="password"
							bind:value={password}
							autocomplete="new-password"
							required
						/>
						<!-- Said as it's typed, not after homeCore refuses it (#91). -->
						<span class="hc-small" class:short={password.length > 0 && password.length < 8}
							>At least 8 characters{password.length > 0 && password.length < 8
								? ` (${8 - password.length} more)`
								: ''}. Give it to them in person; they can change it on Me.</span
						>
					</label>
					<div class="aside">
						<strong>PIN for displays</strong>
						<span class="hc-small"
							>They set their own on Me. A PIN is theirs alone, and only they should know it.</span
						>
					</div>
					{#if note}
						<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{note}</span></div>
					{/if}
					<button
						class="hc-btn go large"
						type="submit"
						disabled={busy || !role || !username.trim() || password.length < 8}
						>{busy ? 'Adding…' : `Add as ${roleName(role || 'user').toLowerCase()}`}</button
					>
				</div>
			</section>
		</form>
	</SettingsPage>
{/if}

<style>
	.split {
		display: grid;
		grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
		gap: var(--space-5);
		align-items: start;
	}
	@media (max-width: 900px) {
		.split {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.roles {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.roles .hc-choice {
		cursor: pointer;
	}
	.roles strong {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.more {
		align-self: flex-start;
		white-space: normal;
		text-align: left;
	}
	.who {
		justify-content: flex-start;
	}
	.whotext {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.fields {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.aside {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: var(--space-3);
		border-radius: var(--r-m);
		background: var(--surface-2);
		font-size: var(--text-body);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	.short {
		color: var(--state-bad-ink);
	}
</style>
