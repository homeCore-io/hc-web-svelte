<!--
	Settings › Plugins › Sources (core 0.3.26): where the Catalog finds
	plugins. homeCore's own source is always there. Another is added by its
	address: homeCore reads it, shows who runs it and the fingerprint of its
	key, and asks once. The key is then pinned; a source that changes it is
	refused until an admin confirms the new one here.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { loadRegistry, loadStatus } from '#lib/pluginAdmin.js';
	import type { PluginRecord, RegistryPlugin } from '#lib/plugins.js';
	import { agoOf } from '#lib/when.js';
	import { clock } from '#lib/clock.svelte.js';
	import {
		SOURCES_DOCS,
		addSource,
		addressProblem,
		ended,
		confirmSourceKey,
		contactLink,
		isOfficial,
		hostOf,
		loadSources,
		looksLikeAddress,
		pluginCount,
		previewSource,
		refreshSource,
		removeSource,
		setSourceEnabled,
		sourceBadge,
		sourceInitial,
		sourceFix,
		sourceLine,
		sourceStatus,
		type Hidden,
		type Preview,
		type Source,
		type Suggested
	} from '#lib/sources.js';
	import Plus from '@lucide/svelte/icons/plus';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';

	$effect(() => heading.show(null, { href: '/settings/plugins', label: 'Plugins' }));

	let sources = $state<Source[] | null>(null);
	let suggested = $state<Suggested[]>([]);
	let have = $state<PluginRecord[]>([]);
	let failed = $state<string | null>(null);
	let note = $state<string | null>(null);
	let busy = $state<string | null>(null);

	async function read() {
		const [r, s] = await Promise.all([loadSources(), loadStatus()]);
		if (s.ok) have = s.data;
		if (!r.ok) return void (failed = r.error);
		failed = null;
		sources = r.data.sources;
		suggested = r.data.suggested ?? [];
		// What the Catalog shows of each source: asked for after the sources
		// themselves, so a slow source never holds this page up.
		void loadRegistry().then((c) => {
			if (!c.ok) return;
			listed = c.data.plugins;
			notShown = c.data.hidden ?? [];
			// Reading the Catalog reads every source: one not read since homeCore
			// started has been by now, so say how it went.
			if ((sources ?? []).some((x) => x.status === 'not_read'))
				void loadSources().then((again) => again.ok && (sources = again.data.sources));
		});
	}
	onMount(read);

	/** Put a changed source back in its place in the list. */
	function put(s: Source) {
		sources = (sources ?? []).map((x) => (x.id === s.id ? s : x));
	}
	const installedFrom = (id: string) => have.filter((p) => p.source === id);

	/** The Catalog as it is now; null until it is read. */
	let listed = $state<RegistryPlugin[] | null>(null);
	let notShown = $state<Hidden[]>([]);
	/** How many of a source's plugins the Catalog shows; null while that isn't known. */
	const shownOf = (s: Source): number | null =>
		listed === null
			? null
			: s.kind === 'official'
				? listed.filter((p) => isOfficial(p)).length
				: listed.filter((p) => p.source?.id === s.id).length;
	const hiddenOf = (s: Source) => notShown.filter((h) => h.source?.id === s.id).length;
	const offered = $derived(
		listed === null
			? (sources ?? []).reduce((n, s) => n + (s.enabled && s.plugins ? s.plugins : 0), 0)
			: listed.filter((p) => !isOfficial(p)).length
	);
	const hiddenAll = $derived(notShown.length);
	const others = $derived((sources ?? []).filter((s) => s.kind !== 'official'));
	const wrong = $derived(others.filter((s) => s.status === 'problem' || s.status === 'stale'));
	const fromOthers = $derived(have.filter((p) => !!p.source).length);
	/** Of those, the ones whose source is off or no longer here: they get no updates. */
	const orphaned = $derived(
		have.filter((p) => !!p.source && !others.some((s) => s.id === p.source && s.enabled)).length
	);
	const facts = $derived(
		'Where the Catalog finds plugins. A source lists plugins; it does not make them.'
	);

	// ---- adding ----
	let adding = $state(false);
	let address = $state('');
	let looking = $state(false);
	let seen = $state<Preview | null>(null);
	let addNote = $state<string | null>(null);
	const typedWrong = $derived(addressProblem(address));

	function startAdding(url = '') {
		adding = true;
		address = url;
		seen = null;
		addNote = null;
		if (url) void look();
	}
	function stopAdding() {
		adding = false;
		seen = null;
		addNote = null;
		address = '';
	}
	async function look() {
		if (!looksLikeAddress(address)) return;
		looking = true;
		seen = null;
		addNote = null;
		const r = await previewSource(address.trim());
		looking = false;
		if (!r.ok) return void (addNote = r.error);
		seen = r.data;
	}
	async function add() {
		if (!seen) return;
		busy = 'add';
		const r = await addSource(seen.url, seen.fingerprint);
		busy = null;
		if (!r.ok) {
			// The source changed while it was being looked at: look again.
			addNote = r.error;
			seen = null;
			return;
		}
		note = `${r.data.name} is added. Its plugins are in the Catalog.`;
		stopAdding();
		await read();
	}

	// ---- one source ----
	async function refresh(s: Source, acceptChanged = false) {
		if (acceptChanged) {
			const yes = await ask({
				title: `Accept ${s.name}’s list as it is now?`,
				body: 'Its list went back: a plugin or a version that was there is gone. Accept it only if the source took that away on purpose.',
				go: 'Accept its list'
			});
			if (!yes) return;
		}
		busy = s.id;
		const r = await refreshSource(s.id, acceptChanged);
		busy = null;
		if (!r.ok) return void (note = r.error);
		put(r.data);
		note = r.data.problem ? null : `${s.name} is up to date.`;
	}
	async function turn(s: Source, on: boolean) {
		if (!on) {
			const mine = installedFrom(s.id);
			const yes = await ask({
				title: `Turn ${s.name} off?`,
				body: 'Its plugins leave the Catalog and nothing is installed from it.',
				lost: mine.length
					? [
							`${mine.length === 1 ? '1 plugin' : `${mine.length} plugins`} installed from it ${mine.length === 1 ? 'keeps' : 'keep'} running and ${mine.length === 1 ? 'gets' : 'get'} no updates.`
						]
					: [],
				go: 'Turn off'
			});
			if (!yes) return;
		}
		busy = s.id;
		const r = await setSourceEnabled(s.id, on);
		busy = null;
		if (!r.ok) return void (note = r.error);
		put(r.data);
		note = on ? `${s.name} is on.` : `${s.name} is off.`;
	}
	async function remove(s: Source) {
		const mine = installedFrom(s.id);
		const yes = await ask({
			title: `Remove ${s.name}?`,
			body: 'Its plugins leave the Catalog. You can add it again with the same address.',
			lost: mine.length
				? [
						`${mine.length === 1 ? '1 plugin' : `${mine.length} plugins`} installed from it ${mine.length === 1 ? 'stays' : 'stay'} installed, ${mine.length === 1 ? 'stops' : 'stop'} updating and ${mine.length === 1 ? 'says' : 'say'} so.`
					]
				: [],
			go: 'Remove',
			danger: true
		});
		if (!yes) return;
		busy = s.id;
		const r = await removeSource(s.id);
		busy = null;
		if (!r.ok) return void (note = r.error);
		note = `${s.name} is removed.`;
		await read();
	}
	async function confirmKey(s: Source) {
		if (!s.new_key) return;
		const yes = await ask({
			title: `Trust ${s.name}’s new key?`,
			body: `It now signs with ${s.new_key.fingerprint_short}; you confirmed ${s.fingerprint_short ?? 'another key'}. Do this only if whoever runs the source says the key changed.`,
			go: 'Trust the new key',
			danger: true
		});
		if (!yes) return;
		busy = s.id;
		const r = await confirmSourceKey(s.id, s.new_key.fingerprint);
		busy = null;
		if (!r.ok) return void (note = r.error);
		put(r.data);
		note = `${s.name} is pinned to its new key.`;
	}
</script>

{#if !session.isAdmin}
	<p class="quiet">Sources are for the house’s admins.</p>
{:else}
	<SettingsPage title="Sources" {facts}>
		{#snippet actions()}
			<a class="hc-btn" href={SOURCES_DOCS} target="_blank" rel="noreferrer">About sources</a>
			<button type="button" class="hc-btn go" onclick={() => startAdding()} disabled={adding}
				><Plus size={16} aria-hidden="true" />Add a source</button
			>
		{/snippet}

		{#if failed}
			<div class="hc-notice bad" role="alert">
				<span class="hc-notice-text"
					>The sources could not be read.
					<span class="more">{failed}</span></span
				>
				<button type="button" class="hc-btn" onclick={read}>Try again</button>
			</div>
		{:else if sources === null}
			<p class="quiet">Reading the sources…</p>
		{:else}
			<div class="hc-stats">
				<div class="hc-stat">
					<span class="hc-eyebrow">Sources</span>
					<span class="hc-stat-value">{sources.length}</span>
					<span class="hc-small"
						>{others.length
							? `homeCore’s own and ${others.length === 1 ? 'one other' : `${others.length} others`}`
							: 'Only homeCore’s own'}</span
					>
				</div>
				<div class="hc-stat">
					<span class="hc-eyebrow">From other sources</span>
					<span class="hc-stat-value">{offered}</span>
					<span class="hc-small"
						>{offered === 1 ? 'plugin' : 'plugins'} in the Catalog{hiddenAll
							? `, ${hiddenAll} not shown`
							: ''}</span
					>
				</div>
				<div class="hc-stat">
					<span class="hc-eyebrow">Installed from them</span>
					<span class="hc-stat-value">{fromOthers}</span>
					<span class="hc-small"
						>{!fromOthers
							? 'Nothing from another source runs here'
							: orphaned === fromOthers
								? 'No updates: the source is off or removed'
								: orphaned
									? `Updated only when you say. ${orphaned} with no source`
									: 'Updated only when you say'}</span
					>
				</div>
				<div class="hc-stat" class:bad={wrong.length > 0}>
					<span class="hc-eyebrow">Need a look</span>
					<span class="hc-stat-value">{wrong.length}</span>
					<span class="hc-small"
						>{wrong.length
							? wrong.map((s) => s.name).join(', ')
							: others.length
								? 'Every source reads as it should'
								: 'Nothing to check'}</span
					>
				</div>
			</div>

			{#if note}<p class="note" role="status">{note}</p>{/if}

			{#if adding}
				<section class="hc-panel add" aria-label="Add a source">
					<h2 class="hc-section-title">Add a source</h2>
					<form
						class="ask"
						onsubmit={(e) => {
							e.preventDefault();
							void look();
						}}
					>
						<label class="hc-field grow">
							<span class="hc-label">Source address</span>
							<input
								class="hc-input"
								type="url"
								inputmode="url"
								autocomplete="off"
								spellcheck="false"
								placeholder="https://plugins.example.net"
								bind:value={address}
								oninput={() => (seen = null)}
							/>
						</label>
						<button type="submit" class="hc-btn" disabled={looking || !looksLikeAddress(address)}
							>{looking ? 'Reading it…' : 'Look at it'}</button
						>
					</form>
					{#if typedWrong}<p class="hc-small">{typedWrong}</p>{/if}
					{#if addNote}
						<div class="hc-notice bad" role="alert">
							<span class="hc-notice-text">{addNote}</span>
						</div>
					{/if}
					{#if seen}
						<div class="seen">
							<span class="mark {sourceBadge(seen).kind}" aria-hidden="true"
								>{sourceInitial(seen)}</span
							>
							<div class="who">
								<strong>{seen.name}</strong>
								<span class="hc-small"
									>{pluginCount(seen.plugins)} · {hostOf(
										seen.url
									)}{#if seen.contact}{' · '}{#if contactLink(seen.contact)}<a
												href={contactLink(seen.contact)}
												target="_blank"
												rel="noreferrer">Who runs it</a
											>{:else}run by {seen.contact}{/if}{/if}</span
								>
								{#if seen.description}<span class="hc-small">{seen.description}</span>{/if}
								{#if seen.rules}<a
										class="hc-small"
										href={seen.rules}
										target="_blank"
										rel="noreferrer">Its rules</a
									>{/if}
							</div>
						</div>
						<p class="key">
							<KeyRound size={16} aria-hidden="true" />
							<span class="hc-small">Signing key</span>
							<code class="hc-num">{seen.fingerprint_short}</code>
						</p>
						<p class="hc-small">
							If whoever runs the source gave you its key’s fingerprint, it should start with this.
						</p>
						<div class="hc-notice">
							<TriangleAlert size={18} aria-hidden="true" />
							<span class="hc-notice-text">{seen.statement}</span>
						</div>
					{/if}
					<div class="row">
						{#if seen}
							<button type="button" class="hc-btn go" disabled={busy === 'add'} onclick={add}
								>{busy === 'add' ? 'Adding…' : 'Add this source'}</button
							>
						{/if}
						<button type="button" class="hc-btn" onclick={stopAdding}>Cancel</button>
					</div>
				</section>
			{/if}

			<ul class="sources">
				{#each sources as s (s.id)}
					{@const badge = sourceBadge(s)}
					{@const status = sourceStatus(s)}
					{@const fix = sourceFix(s)}
					{@const mine = installedFrom(s.id)}
					<li class="hc-panel source" class:off={!s.enabled}>
						<div class="head">
							<span class="mark {badge.kind}" aria-hidden="true">
								{#if badge.kind === 'official'}<ShieldCheck size={22} />{:else}{sourceInitial(
										s
									)}{/if}
							</span>
							<div class="who">
								<span class="name"
									><strong>{s.name}</strong>
									<span class="hc-state tag {badge.tone}">{badge.word}</span></span
								>
								<span class="hc-small">{sourceLine(s)}</span>
								{#if s.description && badge.kind === 'other'}<span class="hc-small"
										>{s.description}</span
									>{/if}
							</div>
							<div class="count">
								{#if badge.kind !== 'official'}
									<span class="hc-state tag {status.tone}">{status.word}</span>
								{/if}
								{#if pluginCount(s.plugins ?? shownOf(s))}<span class="hc-num"
										>{pluginCount(s.plugins ?? shownOf(s))}</span
									>{/if}
								{#if hiddenOf(s)}<span class="hc-small">{hiddenOf(s)} not shown in the Catalog</span
									>{/if}
								{#if mine.length}<span class="hc-small">{mine.length} installed here</span>{/if}
							</div>
						</div>

						{#if badge.kind !== 'official'}
							<dl class="hc-kv facts">
								<dt>Address</dt>
								<dd>{hostOf(s.url)}</dd>
								<dt>Signing key</dt>
								<dd><code class="hc-num">{s.fingerprint_short}</code></dd>
								{#if s.checked_at}<dt>Last read</dt>
									<dd>
										{agoOf(s.checked_at, clock.now)}{s.accepted_at && s.accepted_at !== s.checked_at
											? `; its list was last taken ${agoOf(s.accepted_at, clock.now)}`
											: ''}
									</dd>{/if}
								{#if s.rules || contactLink(s.contact)}<dt>From the source</dt>
									<dd class="links">
										{#if s.rules}<a href={s.rules} target="_blank" rel="noreferrer">Its rules</a
											>{/if}
										{#if contactLink(s.contact)}<a
												href={contactLink(s.contact)}
												target="_blank"
												rel="noreferrer">Who runs it</a
											>{/if}
									</dd>{/if}
							</dl>
							{#if s.problem && s.enabled}
								<div
									class="hc-notice"
									class:bad={s.status === 'problem'}
									class:lit={s.status === 'stale'}
									role="status"
								>
									<TriangleAlert size={18} aria-hidden="true" />
									<span class="hc-notice-text"
										>{s.problem.message}
										<span class="more">{ended(s.problem.remedy)}</span></span
									>
									{#if fix === 'key'}
										<button
											type="button"
											class="hc-btn"
											disabled={busy === s.id}
											onclick={() => confirmKey(s)}>Trust the new key</button
										>
									{:else if fix === 'accept'}
										<button
											type="button"
											class="hc-btn"
											disabled={busy === s.id}
											onclick={() => refresh(s, true)}>Accept its list as it is</button
										>
									{/if}
								</div>
							{/if}
							{#if s.left_out}
								<p class="hc-small">
									{s.left_out === 1 ? '1 entry' : `${s.left_out} entries`} in this source
									{s.left_out === 1 ? 'is' : 'are'} left out because homeCore could not use
									{s.left_out === 1 ? 'it' : 'them'}. The log says why.
								</p>
							{/if}
							<div class="row">
								{#if s.enabled}
									<button
										type="button"
										class="hc-btn small"
										disabled={busy === s.id}
										onclick={() => refresh(s)}
										><RefreshCw size={14} aria-hidden="true" />{busy === s.id
											? 'Reading…'
											: 'Refresh'}</button
									>
									<a
										class="hc-btn small"
										href="/settings/plugins/add?source={encodeURIComponent(s.id)}"
										>See its plugins</a
									>
								{/if}
								<span class="grow"></span>
								{#if s.declared}
									<span class="hc-small">Written in homecore.toml; change it there.</span>
								{:else}
									<button
										type="button"
										class="hc-btn small"
										disabled={busy === s.id}
										onclick={() => turn(s, !s.enabled)}>{s.enabled ? 'Turn off' : 'Turn on'}</button
									>
									<button
										type="button"
										class="hc-btn small"
										disabled={busy === s.id}
										onclick={() => remove(s)}>Remove</button
									>
								{/if}
							</div>
						{/if}
					</li>
				{/each}
				{#each suggested as offer (offer.url)}
					<li class="hc-panel source offer">
						<div class="head">
							<span class="mark community" aria-hidden="true">{sourceInitial(offer)}</span>
							<div class="who">
								<span class="name"
									><strong>{offer.name}</strong>
									<span class="hc-state tag off">Not added</span></span
								>
								<span class="hc-small">{offer.description}</span>
								<span class="hc-small">{hostOf(offer.url)}</span>
							</div>
							<div class="count">
								<button
									type="button"
									class="hc-btn small"
									disabled={adding}
									onclick={() => startAdding(offer.url)}>Look at it</button
								>
							</div>
						</div>
					</li>
				{/each}
			</ul>

			<p class="hc-small foot">
				homeCore’s own source is always there. No other source is added until an admin adds it.
				Removing a source keeps its plugins installed; they stop updating and say so.
				<a href={SOURCES_DOCS} target="_blank" rel="noreferrer">More about sources</a>
			</p>
		{/if}
	</SettingsPage>
{/if}

<style>
	.quiet {
		color: var(--ink-2);
	}
	.note {
		margin: 0;
		color: var(--ink-2);
		font-size: var(--text-note);
	}
	.hc-stat.bad .hc-stat-value {
		color: var(--alert);
	}
	.sources {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.source,
	.add {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
	}
	.source.off .who,
	.source.off .mark {
		opacity: 0.6;
	}
	.source.offer {
		border-style: dashed;
	}
	.head,
	.seen {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		min-width: 0;
	}
	.who {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		flex: 1;
	}
	.name {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2);
		font-size: var(--text-row);
	}
	.count {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 4px;
		white-space: nowrap;
	}
	.mark {
		flex: none;
		width: 44px;
		height: 44px;
		display: grid;
		place-items: center;
		border-radius: var(--r-m);
		font-size: var(--text-section);
		font-weight: 700;
		background: var(--surface-2);
		color: var(--ink);
	}
	.mark.official {
		background: var(--accent);
		color: var(--accent-ink, var(--surface));
	}
	.mark.community {
		background: var(--state-info-bg);
		color: var(--state-info-ink);
	}
	.mark.other {
		background: var(--state-media-bg);
		color: var(--state-media-ink);
	}
	.facts {
		margin: 0;
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
	}
	.row,
	.ask {
		display: flex;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.grow {
		flex: 1;
	}
	.ask input {
		width: 100%;
	}
	.key {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
	}
	.key code {
		font-size: var(--text-row);
		font-weight: 700;
		letter-spacing: 0.04em;
	}
	.foot {
		margin: 0;
		max-width: 70ch;
	}
	@media (max-width: 640px) {
		.head {
			flex-wrap: wrap;
		}
		.count {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			width: 100%;
			white-space: normal;
		}
	}
</style>
