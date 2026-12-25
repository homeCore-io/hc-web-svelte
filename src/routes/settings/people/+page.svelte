<!--
	People & access (A5): everyone with an account — their role, their PIN,
	when they were last about — and what each role allows, read from
	homeCore's own scopes. Adding a person; API keys; displays.
-->
<script lang="ts">
	import { listOf, notAdmin } from '#lib/refusals.js';
	import { fullDateOf } from '#lib/when.js';
	import { onMount } from 'svelte';
	import { onReturn } from '#lib/refresh.js';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Plus from '@lucide/svelte/icons/plus';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import Monitor from '@lucide/svelte/icons/monitor';
	import Info from '@lucide/svelte/icons/info';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import { session } from '#lib/me.svelte.js';
	import { wide } from '#lib/wide.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { daysAgo } from '#lib/settings.js';
	import {
		COLUMNS,
		ROLE_WORDS,
		advice,
		cellsOf,
		keyGroups,
		ordered,
		roleName,
		type ApiKey,
		type Person,
		type RoleInfo
	} from '#lib/people.js';
	import { lastActive, loadKeys, loadPeople, loadRoles } from '#lib/peopleAdmin.js';

	let people = $state<Person[] | null>(null);
	let roles = $state<RoleInfo[]>([]);
	let keys = $state<ApiKey[] | null>(null);
	let displays = $state<number | null>(null);
	let seen = $state<Record<string, string>>({});
	let failed = $state<string | null>(null);

	onMount(() => {
		void load();
		return onReturn(load);
	});
	async function load() {
		// Each read on its own: keys and displays are counted even if people were refused.
		const [p, r, k, d] = await Promise.all([
			loadPeople(),
			loadRoles(),
			loadKeys(),
			listOf<{ revoked?: boolean }[]>('/displays')
		]);
		if (r.ok) roles = ordered(r.data);
		if (k.ok) keys = k.data;
		if (d.ok) displays = d.value.filter((x) => !x.revoked).length;
		if (!p.ok) return void (failed = p.error);
		failed = null;
		people = [...p.data].sort((a, b) => a.created_at.localeCompare(b.created_at));
		void lastActive(p.data).then((s) => (seen = s));
	}

	const said = $derived(people ? advice(people, roles) : null);
	const liveKeys = $derived(keys ? keyGroups(keys, clock.now).live.length : null);
	const since = (iso: string) => fullDateOf(iso);
	const pin = (p: Person) => (p.has_pin === undefined ? '' : p.has_pin ? 'PIN set' : 'No PIN');
	const last = (p: Person) => (seen[p.id] ? `Last seen ${daysAgo(seen[p.id]!)}` : '');
	const href = (p: Person) => `/settings/people/${encodeURIComponent(p.id)}`;
	const me = (p: Person) => p.id === session.me?.id;
	const myRole = $derived(people?.find(me)?.role);
	const facts = $derived(
		[
			'Everyone with an account, and what each role allows',
			people ? (people.length === 1 ? 'one person' : `${people.length} people`) : '',
			liveKeys === null
				? ''
				: liveKeys === 1
					? 'one API key in use'
					: `${liveKeys || 'no'} API keys in use`,
			displays === null ? '' : displays === 1 ? 'one display' : `${displays || 'no'} displays`
		]
			.filter(Boolean)
			.join(' · ')
	);
</script>

{#if !session.isAdmin}
	<p class="quiet">
		{notAdmin('People and access are for the house’s admins.', 'manage people')}
	</p>
{:else}
	<SettingsPage title="People and access" {facts}>
		{#snippet actions()}
			<a class="hc-btn" href="/settings/people/keys"
				><KeyRound size={15} aria-hidden="true" />API keys</a
			>
			<a class="hc-btn" href="/settings/displays"
				><Monitor size={15} aria-hidden="true" />Displays</a
			>
			<a class="hc-btn go" href="/settings/people/add"
				><Plus size={16} aria-hidden="true" />Add a person</a
			>
		{/snippet}

		{#if said}
			<div class="hc-notice">
				<Info size={18} aria-hidden="true" /><span class="hc-notice-text">{said}</span>
			</div>
		{/if}

		{#if failed}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{failed}</span></div>
		{:else if people === null}
			<p class="quiet">Loading…</p>
		{:else if wide.current}
			<div class="hc-panel tablewrap">
				<table class="hc-data" aria-label="People" data-wide-only>
					<thead>
						<tr>
							<th>Person</th>
							<th>Role</th>
							<th>PIN</th>
							<th>Last seen</th>
							<th class="go"><span class="sr">Open</span></th>
						</tr>
					</thead>
					<tbody>
						{#each people as p (p.id)}
							<tr>
								<th scope="row">
									<a class="who" href={href(p)}>
										<Avatar person={p.id} name={p.username} size={36} />
										<span>
											<span class="nm"
												>{p.username}{#if me(p)}<span class="hc-state tag info">You</span
													>{/if}</span
											>
											<span class="hc-small">Since {since(p.created_at)}</span>
										</span>
									</a>
								</th>
								<td>{roleName(p.role)}</td>
								<td>
									{#if p.has_pin === undefined}
										<span class="muted">Not known</span>
									{:else}
										<span class="hc-state" class:good={p.has_pin} class:off={!p.has_pin}
											>{pin(p)}</span
										>
									{/if}
								</td>
								<td class="muted">{seen[p.id] ? daysAgo(seen[p.id]!) : 'Not seen lately'}</td>
								<td class="end"
									><a class="hc-btn icon quiet" href={href(p)} aria-label={`Open ${p.username}`}
										><ChevronRight size={18} aria-hidden="true" /></a
									></td
								>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}
			<ul class="hc-panel hc-list phone">
				{#each people as p (p.id)}
					<li>
						<a class="hc-item" href={href(p)}>
							<Avatar person={p.id} name={p.username} size={36} />
							<span class="hc-item-body">
								<span class="nm"
									>{p.username}{#if me(p)}<span class="hc-state tag info">You</span>{/if}</span
								>
								<span class="hc-small"
									>{[roleName(p.role), pin(p), last(p)].filter(Boolean).join(' · ')}</span
								>
							</span>
							<ChevronRight size={18} aria-hidden="true" />
						</a>
					</li>
				{/each}
			</ul>
		{/if}

		{#if roles.length}
			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">What each role allows</h2>
					{#if myRole}<span class="hc-small">Your role is marked</span>{/if}
				</div>
				{#if wide.current}
					<div class="tablewrap">
						<table class="hc-data matrix" aria-label="What each role allows" data-wide-only>
							<thead>
								<tr>
									<th>Role</th>
									{#each COLUMNS as c (c.label)}<th>{c.label}</th>{/each}
								</tr>
							</thead>
							<tbody>
								{#each roles as r (r.role)}
									<tr class:mine={r.role === myRole}>
										<th scope="row">
											<span class="nm"
												>{roleName(r.role)}{#if r.role === myRole}<span class="hc-state tag info"
														>Your role</span
													>{/if}{#if r.role === 'household_member'}<span class="hc-state tag"
														>Suggested for family</span
													>{/if}</span
											>
											<span class="hc-small">{ROLE_WORDS[r.role]?.who ?? ''}</span>
										</th>
										{#each cellsOf(r.scopes) as v, i (i)}
											<td>
												{#if v === 'yes'}<span class="hc-state good">Yes</span>
												{:else if v === 'no'}<span class="hc-state off">No</span>
												{:else if v === 'see'}<span class="hc-state info">Can see</span>
												{:else}<span class="muted">No</span>{/if}
											</td>
										{/each}
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{:else}
					<ul class="hc-list">
						{#each roles as r (r.role)}
							<li class="hc-item">
								<span class="hc-item-body">
									<span class="nm"
										>{roleName(r.role)}{#if r.role === myRole}<span class="hc-state tag info"
												>Your role</span
											>{/if}</span
									>
									<span class="hc-small">{ROLE_WORDS[r.role]?.what ?? r.scopes.join(', ')}</span>
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
			<p class="quiet">
				Everyone can personalize their own view. Rooms and devices can’t be limited per person yet.
				That comes later.
			</p>
		{/if}
	</SettingsPage>
{/if}

<style>
	.tablewrap {
		overflow: hidden;
	}
	.who {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		color: var(--ink);
		text-decoration: none;
	}
	.who:hover .nm {
		text-decoration: underline;
	}
	.nm {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2);
		font-weight: 600;
	}
	th.go {
		width: 56px;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.muted,
	.quiet {
		color: var(--ink-muted);
	}
	.quiet {
		margin: 0;
		font-size: var(--text-note);
	}
	.matrix tr.mine :is(td, th) {
		background: var(--nav-on);
	}
	.phone li + li {
		border-top: 1px solid var(--card-line);
	}
	.phone a {
		flex-wrap: nowrap;
		border-top: 0;
		color: var(--ink);
		text-decoration: none;
	}
	.phone a > :global(svg) {
		flex: none;
		color: var(--ink-muted);
	}
	.phone .hc-item-body,
	section .hc-item-body {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
	}
</style>
