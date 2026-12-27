<!--
	Rotations: shared lists of presets, playlists and favorites that automations play
	one at a time, so what plays changes on its own. Each shows what plays now
	and next, and any choice its device no longer offers; Play and Skip try it.
-->
<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import Play from '@lucide/svelte/icons/play';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import Shuffle from '@lucide/svelte/icons/shuffle';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import { rotations } from '#lib/rotations.svelte.js';
	import { choiceName, choiceSources, summary } from '#lib/rotations.js';
	import { devices } from '#lib/devices.svelte.js';
	import { displayName } from '#lib/devices.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';

	$effect(() => heading.show(null, { href: '/settings', label: 'Settings' }));
	$effect(() => {
		if (session.can('automations:read')) void rotations.load();
	});

	const mayEdit = $derived(session.can('automations:write'));
	const mayPlay = $derived(session.mayUse);

	let note = $state<string | null>(null);
	let busy = $state<string | null>(null);

	const deviceName = (id: string) => {
		const d = devices.byId[id];
		return d ? displayName(d) : 'A device that is gone';
	};
	const facts = $derived(
		[
			'Presets, playlists and favorites an automation plays one at a time',
			rotations.loaded && !rotations.failed
				? rotations.list.length === 1
					? 'one rotation'
					: `${rotations.list.length} rotations`
				: ''
		]
			.filter(Boolean)
			.join(' · ')
	);
	/** A rotation's choices as the strip names them: at most this many, the rest said as a number. */
	const SHOWN = 10;
	const names = (r: (typeof rotations.list)[number]) => {
		const d = devices.byId[r.device_id];
		const sources = d ? choiceSources(d) : [];
		return r.choices.map((c) => choiceName(c, sources));
	};

	async function play(id: string) {
		busy = id;
		const r = await rotations.play(id);
		busy = null;
		note =
			typeof r === 'string'
				? r
				: `Playing ${r.played}.${r.missing.length ? ' Skipped what its device no longer has.' : ''}`;
	}
	async function skip(id: string) {
		busy = id;
		const r = await rotations.advance(id);
		busy = null;
		note = typeof r === 'string' ? r : `Next time it plays ${r.current_name}.`;
	}
</script>

{#if !session.can('automations:read')}
	<p class="plain">Rotations are for those who may see automations.</p>
{:else}
	<SettingsPage title="Rotations" {facts}>
		{#snippet actions()}
			{#if mayEdit}
				<a class="hc-btn go" href="/settings/rotations/new"
					><Plus size={16} aria-hidden="true" />New rotation</a
				>
			{/if}
		{/snippet}

		{#if note}
			<div class="hc-notice" role="status"><span class="hc-notice-text">{note}</span></div>
		{/if}

		{#if !rotations.loaded}
			<p class="plain">Loading rotations…</p>
		{:else if rotations.failed}
			<div class="hc-notice bad" role="alert">
				<span class="hc-notice-text">{rotations.failed}</span>
			</div>
		{:else if rotations.list.length === 0}
			<section class="hc-panel">
				<div class="hc-empty">
					<strong>No rotations yet</strong>
					Make one for a WLED's presets or a speaker's playlists and favorites, then have an automation
					play from it (at sunset, when someone walks in) with the step Play from a rotation.
					{#if mayEdit}
						<a class="hc-btn go" href="/settings/rotations/new"
							><Plus size={16} aria-hidden="true" />New rotation</a
						>
					{/if}
				</div>
			</section>
		{:else}
			<section class="hc-panel">
				<ul class="hc-list">
					{#each rotations.list as r (r.id)}
						{@const now = r.now}
						{@const gone = !devices.byId[r.device_id] && devices.loaded}
						<li class="hc-item rot">
							<span class="hc-item-icon" aria-hidden="true"><Shuffle size={16} /></span>
							<a href={`/settings/rotations/${r.id}`} class="hc-item-body open">
								<span>{r.name}</span>
								<span class="hc-small">{deviceName(r.device_id)} · {summary(r)}</span>
								{#if now?.missing_names.length}
									<span class="warn"
										><CircleAlert size={14} aria-hidden="true" />
										{now.missing_names.join(', ')}
										{now.missing_names.length === 1 ? 'is' : 'are'} gone from the device; skipped</span
									>
								{/if}
							</a>
							<ol class="strip" aria-label={`What ${r.name} plays, in order`}>
								{#each names(r).slice(0, SHOWN) as n, i (i)}
									{@const isNow = now?.current === i}
									{@const isNext = now?.next === i && !isNow}
									{@const isGone = !!now?.missing.includes(i)}
									<li class:now={isNow} class:next={isNext} class:gone={isGone}>
										{#if isNow}<span class="tag">Now</span>{:else if isNext}<span class="tag"
												>Next</span
											>{:else if isGone}<span class="tag">Gone</span>{/if}
										<span class="nm">{n}</span>
									</li>
								{/each}
								{#if r.choices.length > SHOWN}<li class="more">
										and {r.choices.length - SHOWN} more
									</li>{/if}
							</ol>
							<span class="state">
								{#if gone}
									<span class="hc-state bad">Device gone</span>
								{:else if now?.current_name}
									<span class="hc-state on">Now {now.current_name}</span>
								{:else}
									<span class="hc-state off">Not played yet</span>
								{/if}
								{#if now?.next_name}<span class="hc-small">Next {now.next_name}</span>{/if}
							</span>
							{#if mayPlay}
								<span class="acts">
									<button
										type="button"
										class="hc-btn small"
										aria-label={`Play ${r.name} now`}
										disabled={busy === r.id}
										onclick={() => play(r.id)}><Play size={14} aria-hidden="true" />Play</button
									>
									<button
										type="button"
										class="hc-btn small quiet"
										aria-label={`Skip to the next in ${r.name}`}
										disabled={busy === r.id}
										onclick={() => skip(r.id)}
										><SkipForward size={14} aria-hidden="true" />Skip</button
									>
								</span>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</SettingsPage>
{/if}

<style>
	.open {
		display: flex;
		flex-direction: column;
		gap: 2px;
		color: var(--ink);
		text-decoration: none;
	}
	.open:hover > span:first-child {
		text-decoration: underline;
	}
	.rot {
		flex-wrap: wrap;
	}
	.strip {
		order: 5;
		flex: 1 1 100%;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.strip li {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		max-width: 100%;
		padding: 4px var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--r-pill);
		background: var(--surface-2);
		color: var(--ink-muted);
		font-size: var(--text-small);
	}
	.strip .nm {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.strip .tag {
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		font-size: 0.68rem;
	}
	.strip li.now {
		border-color: var(--state-on);
		background: var(--state-on-bg);
		color: var(--state-on-ink);
	}
	.strip li.next {
		border-color: var(--state-on);
		border-style: dashed;
		color: var(--ink);
	}
	.strip li.gone {
		border-color: var(--state-bad);
		color: var(--state-bad-ink);
		text-decoration: line-through;
	}
	.strip li.gone .tag {
		text-decoration: none;
	}
	.strip li.more {
		border-style: dashed;
	}
	.state {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 2px;
		min-width: 0;
		max-width: 260px;
	}
	.acts {
		display: flex;
		gap: var(--space-2);
	}
	.warn {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--state-bad-ink);
		font-size: var(--text-small);
		font-weight: 500;
	}
	.plain {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	@media (max-width: 700px) {
		.state {
			align-items: flex-start;
			max-width: none;
			flex: 1 1 100%;
		}
	}
</style>
