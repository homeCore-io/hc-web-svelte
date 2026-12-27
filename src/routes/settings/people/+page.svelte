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
	import Check from '@lucide/svelte/icons/check';
	import Minus from '@lucide/svelte/icons/minus';
	import X from '@lucide/svelte/icons/x';
	import Eye from '@lucide/svelte/icons/eye';
	import KeySquare from '@lucide/svelte/icons/key-square';
	import Clock from '@lucide/svelte/icons/clock';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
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

<!-- What a role may do with one thing: a tick, an eye for see only, a dash for no. The word stays for a screen reader. -->
{#snippet mark(v: string)}
	{#if v === 'yes'}<span class="mk yes"
			><Check size={16} aria-hidden="true" /><span class="sr">Yes</span></span
		>
	{:else if v === 'see'}<span class="mk see" title="Can see, not change"
			><Eye size={16} aria-hidden="true" /><span class="seeword">Can see</span></span
		>
	{:else if v === 'no'}<span class="mk not"
			><X size={16} aria-hidden="true" /><span class="sr">No</span></span
		>
	{:else}<span class="mk no"><Minus size={16} aria-hidden="true" /><span class="sr">No</span></span
		>{/if}
{/snippet}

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
		{:else}
			<ul class="people" aria-label="People">
				{#each people as p (p.id)}
					<li>
						<a class="person" class:me={me(p)} href={href(p)} aria-label={`Open ${p.username}`}>
							<Avatar person={p.id} name={p.username} size={56} />
							<span class="body">
								<span class="nm"
									>{p.username}{#if me(p)}<span class="hc-state tag info">You</span>{/if}</span
								>
								<span class="hc-small">Since {since(p.created_at)}</span>
								<span class="facts">
									<span class="fact role"
										><ShieldCheck size={14} aria-hidden="true" />{roleName(p.role)}</span
									>
									{#if p.has_pin === undefined}
										<span class="fact"><KeySquare size={14} aria-hidden="true" />PIN not known</span
										>
									{:else}
										<span class="fact" class:good={p.has_pin}
											><KeySquare size={14} aria-hidden="true" />{pin(p)}</span
										>
									{/if}
									<span class="fact"
										><Clock size={14} aria-hidden="true" />{seen[p.id]
											? `Seen ${daysAgo(seen[p.id]!)}`
											: 'Not seen lately'}</span
									>
								</span>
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
											<td>{@render mark(v)}</td>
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
									<span class="allows">
										{#each cellsOf(r.scopes) as v, i (i)}
											<span class="allow">{@render mark(v)}<span>{COLUMNS[i]?.label}</span></span>
										{/each}
									</span>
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
	/* The table scrolls inside its panel when the window is narrower than its columns. */
	.tablewrap {
		overflow-x: auto;
		/* The words kept for screen readers sit out of the flow: without this they
		   escape the scrolling box and widen the whole page. */
		position: relative;
	}
	.matrix th,
	.matrix td {
		padding-inline: var(--space-3);
	}
	.matrix thead th {
		white-space: normal;
		min-width: 84px;
	}
	.people {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.person {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		height: 100%;
		box-sizing: border-box;
		padding: var(--space-4);
		border: 1px solid var(--card-line);
		border-radius: var(--r-l);
		background: var(--surface);
		color: var(--ink);
		text-decoration: none;
	}
	.person:hover {
		border-color: var(--line-strong);
	}
	.person.me {
		border-color: var(--state-info);
	}
	.person > :global(svg) {
		flex: none;
		color: var(--ink-muted);
	}
	.body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-2);
	}
	.fact {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px var(--space-2);
		border: 1px solid var(--line);
		border-radius: var(--r-pill);
		color: var(--ink-muted);
		font-size: var(--text-small);
	}
	.fact.role {
		color: var(--ink);
		font-weight: 600;
	}
	.fact.good {
		color: var(--state-good);
	}
	.mk {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: var(--text-small);
	}
	.mk.yes {
		color: var(--state-good);
	}
	.mk.see {
		color: var(--state-info);
	}
	/* A cross where the role could have had it and does not; a dash where it does not apply. */
	.mk.not {
		color: var(--ink-2);
	}
	.mk.no {
		color: var(--ink-muted);
		opacity: 0.55;
	}
	.matrix td {
		text-align: center;
	}
	.matrix thead th:not(:first-child) {
		text-align: center;
	}
	.matrix .mk {
		justify-content: center;
	}
	/* In the table the eye stands alone; its words stay for a screen reader, and the phone's list spells them. */
	.matrix .seeword {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.allows {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 4px var(--space-3);
		margin-top: var(--space-2);
		width: 100%;
	}
	.allow {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-small);
		color: var(--ink-muted);
	}
	.nm {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2);
		font-weight: 600;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.quiet {
		color: var(--ink-muted);
		margin: 0;
		font-size: var(--text-note);
	}
	.matrix tr.mine :is(td, th) {
		background: var(--nav-on);
	}
	section .hc-item-body {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
	}
</style>
