<!--
	Modes (A1): states the whole house is in, for rules to check. A mode that
	follows the sun has its offsets moved here; one people and rules turn on
	and off is switched here and can be made new.

	What homeCore can't yet do through its API is said, not hidden: give a
	sun-following mode its events before homeCore 0.1.82, or rename a mode
	before 0.1.81. Renaming keeps its id, so rules naming it carry on.
-->
<script lang="ts">
	import { hhmmOf, minutesOf } from '#lib/when.js';
	import { onMount } from 'svelte';
	import { onReturn } from '#lib/refresh.js';
	import { live as stream } from '#lib/live.svelte.js';
	import { liveRules } from '#lib/rules.svelte.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import Sun from '@lucide/svelte/icons/sun';
	import Moon from '@lucide/svelte/icons/moon';
	import { devices } from '#lib/devices.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { core } from '#lib/core.svelte.js';
	import { wide } from '#lib/wide.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import {
		builtIn,
		howOf,
		minutes,
		modeIdFor,
		offsetText,
		spans,
		SUN_EVENTS,
		sunWords,
		type CoreMode
	} from '#lib/modes.js';
	import { rulesNaming, type RuleRef } from '#lib/uses.js';
	import { deleteMode, deviceCall } from '#lib/deviceAdmin.js';
	import { REPLACE_SINCE, loadUses, pluginLines, pluginUseGroups } from '#lib/deviceReplace.js';
	import { MODE_PREFIX, isModeId } from '#lib/coreIds.js';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { clock } from '#lib/clock.svelte.js';
	import ListDetail from '#lib/components/admin/ListDetail.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import ModeCriteria from '#lib/components/rules/ModeCriteria.svelte';
	import type { Rule } from '#lib/ruleWords.js';

	let modes = $state<CoreMode[] | null>(null);
	const rules: RuleRef[] = $derived(liveRules.list);
	let trouble = $state<string | null>(null);
	async function load() {
		const res = await fetch('/api/v1/modes').catch(() => null);
		if (res?.ok) modes = (await res.json()) as CoreMode[];
		else trouble = 'homeCore wouldn’t list its modes.';
	}
	onMount(() => {
		void load();
		liveRules.start();
		// A mode made, removed or changed elsewhere arrives as its device's news.
		const stop = stream.listen((frame) => {
			const f = frame as { type: string; device?: { device_type?: string }; device_id?: string };
			if (
				((f.type === 'device_added' || f.type === 'device_metadata_changed') &&
					f.device?.device_type === 'mode') ||
				(f.type === 'device_removed' && isModeId(f.device_id ?? ''))
			)
				void load();
		});
		const away = onReturn(load);
		return () => {
			stop();
			away();
		};
	});

	// The mode's device carries what changes live: on, and today's times.
	const live = (id: string) => devices.byId[id]?.attributes ?? {};

	const asked = $derived(page.url.searchParams.get('m'));
	const making = $derived(page.url.searchParams.has('new'));
	const mode = $derived(
		modes?.find((m) => m.config.id === asked) ?? (wide.current && !making ? modes?.[0] : undefined)
	);
	const chosen = $derived(asked !== null || making);
	const open = (q: string) =>
		goto(`/settings/modes${q}`, { replace: wide.current, reset: !wide.current });
	// On a phone the chosen mode is the page: its name is the title, Modes the way back.
	const alone = $derived(!wide.current && chosen);
	$effect(() =>
		alone ? heading.show(null, { href: '/settings/modes', label: 'Modes' }) : undefined
	);
	const title = $derived(alone ? (making ? 'New mode' : (mode?.config.name ?? 'Mode')) : 'Modes');
	const onCount = $derived((modes ?? []).filter((m) => live(m.config.id).on === true).length);
	const facts = $derived(
		alone
			? undefined
			: `States the whole house is in, for automations to check${modes ? ` · ${onCount} of ${modes.length} on now` : ''}`
	);
	const nowAt = $derived.by(() => {
		const d = new Date(clock.now);
		return d.getHours() * 60 + d.getMinutes();
	});

	const a = $derived(mode ? live(mode.config.id) : {});
	// Offsets as last asked for, ahead of homeCore's reload of modes.toml.
	let pending = $state<Record<string, number>>({});
	const offsetOf = (key: 'on_offset_minutes' | 'off_offset_minutes') =>
		mode ? (pending[`${mode.config.id}.${key}`] ?? mode.config[key] ?? 0) : 0;
	// Today's times from the sun and the offset: homeCore doesn't refresh the
	// mode's own `effective_on` when an offset moves.
	const sunAt = (e: string | undefined) =>
		e === 'Sunrise' ? minutes(a.sunrise_today) : e === 'Sunset' ? minutes(a.sunset_today) : null;
	const at = (e: string | undefined, off: number) => {
		const base = sunAt(e);
		return base === null ? null : (((base + off) % 1440) + 1440) % 1440;
	};
	const onAt = $derived(at(mode?.config.on_event, offsetOf('on_offset_minutes')));
	const offAt = $derived(at(mode?.config.off_event, offsetOf('off_offset_minutes')));
	const today = $derived(onAt !== null && offAt !== null ? spans(onAt, offAt) : []);
	// The rules homeCore makes from a mode's definition switch it, not check it.
	const using = $derived(
		mode
			? rulesNaming(rules, mode.config.id).filter(
					(r) => !mode.definition?.generated_rule_ids.includes(r.id)
				)
			: []
	);

	const command = async (body: Record<string, unknown>) => {
		if (!mode) return;
		trouble = await deviceCall(
			'PATCH',
			`/devices/${encodeURIComponent(mode.config.id)}/state`,
			body
		);
		// homeCore rewrites modes.toml and reloads; read the config again.
		if (!trouble && ('on_offset_minutes' in body || 'off_offset_minutes' in body))
			setTimeout(load, 800);
	};
	function nudge(key: 'on_offset_minutes' | 'off_offset_minutes', by: number) {
		if (!mode) return;
		const next = offsetOf(key) + by;
		pending = { ...pending, [`${mode.config.id}.${key}`]: next };
		void command({ [key]: next });
	}

	// ---- which sun events a solar mode follows (homeCore 0.1.82) ----
	const sunSettable = $derived(core.since('0.1.82'));
	async function setEvent(key: 'on_event' | 'off_event', event: string) {
		if (!mode) return;
		trouble = await deviceCall('PATCH', `/modes/${encodeURIComponent(mode.config.id)}`, {
			[key]: event
		});
		if (!trouble) setTimeout(load, 800);
	}

	// ---- a new mode that follows the sun ----
	let sunName = $state('');
	let sunOn = $state('Sunset');
	let sunOff = $state('Sunrise');
	const sunId = $derived(modeIdFor(sunName));
	async function makeSolar() {
		const id = sunId;
		trouble = await deviceCall('POST', '/modes', { id, name: sunName.trim(), kind: 'solar' });
		if (trouble) return;
		trouble = await deviceCall('PATCH', `/modes/${encodeURIComponent(id)}`, {
			on_event: sunOn,
			off_event: sunOff
		});
		if (trouble) return;
		sunName = '';
		setTimeout(async () => {
			await load();
			void open(`?m=${encodeURIComponent(id)}`);
		}, 800);
	}

	// ---- a new manual mode ----
	let name = $state('');
	const newId = $derived(modeIdFor(name));
	async function make() {
		const id = newId;
		trouble = await deviceCall('POST', '/modes', { id, name: name.trim(), kind: 'manual' });
		if (trouble) return;
		name = '';
		await load();
		void open(`?m=${encodeURIComponent(id)}`);
	}

	// ---- renaming (homeCore 0.1.81): the id, and every rule's reference, stays ----
	let renaming = $state(false);
	let newName = $state('');
	function startRename() {
		renaming = true;
		newName = mode?.config.name ?? '';
	}
	async function rename() {
		if (!mode || newName.trim() === '' || newName.trim() === mode.config.name) return;
		trouble = await deviceCall('PATCH', `/modes/${encodeURIComponent(mode.config.id)}`, {
			name: newName.trim()
		});
		if (trouble === null) {
			renaming = false;
			await load();
		}
	}
	$effect(() => {
		void mode?.config.id;
		renaming = false;
	});

	async function remove() {
		if (!mode) return;
		// The plugins whose own settings follow it (a time of day in a presence
		// plugin), asked of homeCore now. They keep following it.
		const told = core.since(REPLACE_SINCE) ? await loadUses(mode.config.id) : null;
		const named = told?.ok ? told.data.plugins : undefined;
		const yes = await ask({
			title: `Delete ${mode.config.name}?`,
			lost: [
				...(using.length > 0
					? [
							`${using.length === 1 ? 'One rule checks' : `${using.length} rules check`} it and won’t find it: ${using.map((r) => r.name).join(', ')}.`
						]
					: ['No rules check it.']),
				...pluginLines(named)
			],
			lists: pluginUseGroups(named).map((g) => ({
				heading: g.heading,
				items: g.rows.map((r) => r.name)
			})),
			go: 'Delete',
			danger: true
		});
		if (!yes) return;
		trouble = (await deleteMode(mode.config.id)).error;
		if (!trouble) {
			await load();
			void open('');
		}
	}

	const hh = (m: number) => minutesOf(m);
	const sunriseAt = $derived(minutes(a.sunrise_today));
	const sunsetAt = $derived(minutes(a.sunset_today));
	/** Under the mode's name: when it came on and when it goes off, where today's times say. */
	const since = $derived.by(() => {
		if (!mode) return '';
		if (mode.config.kind !== 'solar' || onAt === null || offAt === null) return howOf(mode);
		const day = (m: number, word: string) => (m > nowAt ? '' : `${word} `);
		return a.on === true
			? `On since ${hh(onAt)} · turns off ${day(offAt, 'tomorrow')}at ${hh(offAt)}`
			: `Off since ${hh(offAt)} · turns on ${day(onAt, 'tomorrow')}at ${hh(onAt)}`;
	});
	const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
	/** Sunrise and sunset come as "07:31": said in the person's clock. */
	const clockOf = hhmmOf;
</script>

{#if !session.can('devices:write')}
	<p class="quiet">Modes are for people who may change the house.</p>
{:else}
	<SettingsPage {title} {facts}>
		{#snippet actions()}
			{#if !alone}
				<button type="button" class="hc-btn go" onclick={() => open('?new')}
					><Plus size={16} aria-hidden="true" />New mode</button
				>
			{/if}
		{/snippet}
		{#if trouble}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{trouble}</span></div>
		{/if}
		<ListDetail {chosen} label="Modes">
			{#snippet list()}
				<ul class="items">
					{#each modes ?? [] as m (m.config.id)}
						{@const on = live(m.config.id).on === true}
						<li>
							<a
								class="hc-pick"
								href={`?m=${encodeURIComponent(m.config.id)}`}
								aria-current={mode === m && !making ? 'page' : undefined}
								onclick={(e) => {
									e.preventDefault();
									void open(`?m=${encodeURIComponent(m.config.id)}`);
								}}
							>
								<span class="text"
									><strong>{m.config.name}</strong><span class="sub">{howOf(m)}</span></span
								>
								<span class="hc-state" class:on class:off={!on}>{on ? 'On' : 'Off'}</span>
							</a>
						</li>
					{/each}
				</ul>
			{/snippet}
			{#snippet detail()}
				{#if making}
					<section class="hc-panel">
						{#if wide.current}<div class="hc-panel-head">
								<h2 class="hc-section-title">New mode</h2>
							</div>{/if}
						<div class="hc-panel-body kinds">
							<div class="hc-choice on">
								<strong>On or off by hand and by automations</strong>
								<span>Guests, Vacation, Movie: people and automations switch it.</span>
								<label class="hc-field">
									<span class="hc-label">Name</span>
									<input class="hc-input" bind:value={name} placeholder="Guests" />
								</label>
								<span class="sub"
									>Automations will call it <code>{name.trim() ? newId : `${MODE_PREFIX}…`}</code
									></span
								>
								<button
									type="button"
									class="hc-btn go"
									disabled={name.trim() === '' || modes?.some((m) => m.config.id === newId)}
									onclick={make}>Make it</button
								>
							</div>
							<div class="hc-choice">
								<strong>Follows the sun</strong>
								<span>On between two sun events, each with an offset.</span>
								{#if sunSettable}
									<label class="hc-field">
										<span class="hc-label">Name</span>
										<input class="hc-input" bind:value={sunName} placeholder="Evening" />
									</label>
									<label class="hc-field">
										<span class="hc-label">On at</span>
										<select class="hc-select" bind:value={sunOn}
											>{#each SUN_EVENTS as ev (ev)}<option value={ev}>{cap(sunWords(ev))}</option
												>{/each}</select
										>
									</label>
									<label class="hc-field">
										<span class="hc-label">Off at</span>
										<select class="hc-select" bind:value={sunOff}
											>{#each SUN_EVENTS as ev (ev)}<option value={ev}>{cap(sunWords(ev))}</option
												>{/each}</select
										>
									</label>
									<span class="sub">Offsets are moved on its page once it’s made.</span>
									<button
										type="button"
										class="hc-btn go"
										disabled={sunName.trim() === '' ||
											sunOn === sunOff ||
											modes?.some((m) => m.config.id === sunId)}
										onclick={makeSolar}>Make it</button
									>
								{:else}
									<span class="gap"
										>This homeCore can’t give a new mode its sun events from here, only by editing
										modes.toml. Night and Day already follow the sun, and their offsets can be
										moved.</span
									>
								{/if}
							</div>
							<div class="hc-choice">
								<strong>On while something is true</strong>
								<span>Everyone’s away, it’s raining: checked as it changes.</span>
								<span class="gap"
									>Make it here as “by hand and by automations”, then choose what turns it on and
									off.</span
								>
							</div>
						</div>
					</section>
				{:else if mode}
					{@const c = mode.config}
					<section class="hc-panel">
						<div class="hc-panel-head head">
							<div class="who">
								{#if wide.current}<h2 class="hc-section-title">{c.name}</h2>{/if}
								<p class="hc-small">{since}</p>
							</div>
							<span class="hc-state tag" class:on={a.on === true} class:off={a.on !== true}
								>{a.on === true ? 'On now' : 'Off now'}</span
							>
							{#if c.kind === 'manual'}
								<Toggle on={a.on === true} label={c.name} onchange={(on) => command({ on })} />
							{/if}
							{#if core.since('0.1.81') && !renaming}
								<button type="button" class="hc-btn small" onclick={startRename}>Rename</button>
							{/if}
						</div>
						<div class="hc-panel-body body">
							{#if renaming}
								<form
									class="rename"
									onsubmit={(e) => {
										e.preventDefault();
										void rename();
									}}
								>
									<input class="hc-input" bind:value={newName} aria-label="New name" />
									<button
										type="submit"
										class="hc-btn go"
										disabled={newName.trim() === '' || newName.trim() === c.name}>Rename</button
									>
									<button type="button" class="hc-btn quiet" onclick={() => (renaming = false)}
										>Cancel</button
									>
									<span class="hc-small">Automations call it <code>{c.id}</code> still.</span>
								</form>
							{/if}

							{#if c.kind === 'solar' && c.on_event && c.off_event}
								{#if today.length > 0}
									<div class="hc-day" aria-label="Today">
										<p class="hc-eyebrow">Today</p>
										<div class="marks" aria-hidden="true">
											{#if sunriseAt !== null}<span
													class="mark"
													style:left={`${(sunriseAt / 1440) * 100}%`}><Sun size={16} /></span
												>{/if}
											{#if sunsetAt !== null}<span
													class="mark"
													style:left={`${(sunsetAt / 1440) * 100}%`}><Moon size={16} /></span
												>{/if}
											<span class="now" style:left={`${(nowAt / 1440) * 100}%`}>Now</span>
										</div>
										<div class="hc-day-bar">
											{#each today as sp (sp.from)}
												<span
													style:left={`${(sp.from / 1440) * 100}%`}
													style:width={`${((sp.to - sp.from) / 1440) * 100}%`}
												></span>
											{/each}
											<i style:left={`${(nowAt / 1440) * 100}%`} title="Now"></i>
										</div>
										<div class="hc-day-ticks">
											{#each [0, 360, 720, 1080, 1440] as m (m)}<span
													>{minutesOf(m % 1440, true)}</span
												>{/each}
										</div>
										<span class="hc-small"
											>Shaded while {c.name} is on. Sunrise {clockOf(a.sunrise_today)}, sunset {clockOf(
												a.sunset_today
											)}.</span
										>
									</div>
								{/if}
								{#each [{ title: 'Turns on', event: c.on_event, key: 'on_offset_minutes' as const, at: onAt }, { title: 'Turns off', event: c.off_event, key: 'off_offset_minutes' as const, at: offAt }] as e (e.key)}
									<div class="edge">
										<span class="t">{e.title}</span>
										{#if sunSettable}
											<div class="hc-seg" role="group" aria-label={`${e.title} at`}>
												{#each SUN_EVENTS as sv (sv)}
													<button
														type="button"
														aria-pressed={e.event === sv}
														onclick={() =>
															setEvent(
																e.key === 'on_offset_minutes' ? 'on_event' : 'off_event',
																sv
															)}>{cap(sunWords(sv))}</button
													>
												{/each}
											</div>
										{:else}
											<span class="ev">At {sunWords(e.event)}</span>
										{/if}
										<span class="hc-stepper">
											<button
												type="button"
												aria-label="5 minutes earlier"
												onclick={() => nudge(e.key, -5)}><Minus size={16} /></button
											>
											<span>{offsetText(offsetOf(e.key))}</span>
											<button
												type="button"
												aria-label="5 minutes later"
												onclick={() => nudge(e.key, 5)}><Plus size={16} /></button
											>
										</span>
										<span class="at"
											>Today at <strong>{e.at !== null ? hh(e.at) : 'no time'}</strong></span
										>
									</div>
								{/each}
								{#if core.older('0.1.82')}
									<p class="hc-small">
										Which sun event it follows is set in modes.toml; this homeCore can’t change it
										from here.
									</p>
								{/if}
							{:else if c.kind === 'manual' && session.can('automations:write')}
								{#key c.id}
									<ModeCriteria
										modeId={c.id}
										modeName={c.name}
										definition={mode.definition}
										rules={rules as unknown as Rule[]}
										onsaved={async () => {
											await load();
											await liveRules.load();
										}}
									/>
								{/key}
							{/if}
						</div>
						<div class="hc-panel-head">
							<p class="hc-eyebrow uses">
								{using.length === 0
									? 'No automations check it'
									: using.length === 1
										? 'Used by one automation'
										: `Used by ${using.length} automations`}
							</p>
						</div>
						{#if using.length > 0}
							<ul class="hc-list">
								{#each using as r (r.id)}
									<li class="hc-item">
										<a
											class="hc-item-body"
											href={`/settings/automations/${encodeURIComponent(r.id)}`}>{r.name}</a
										>
										<span
											class="hc-state"
											class:on={r.enabled !== false}
											class:off={r.enabled === false}>{r.enabled === false ? 'Off' : 'On'}</span
										>
									</li>
								{/each}
							</ul>
						{/if}
						<details class="idline">
							<summary class="hc-small">Its id, for automations written as text</summary>
							<code>{c.id}</code>
						</details>
						{#if !builtIn(c.id)}
							<div class="foot">
								<button type="button" class="hc-btn danger" onclick={remove}>Delete</button>
								{#if core.older('0.1.81')}<span class="hc-small"
										>This homeCore can’t rename a mode.</span
									>{/if}
							</div>
						{/if}
					</section>
				{/if}
			{/snippet}
		</ListDetail>
	</SettingsPage>
{/if}

<style>
	.items {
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
	.sub {
		color: var(--ink-muted);
		font-size: var(--text-note);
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
	.marks {
		position: relative;
		height: 20px;
	}
	.mark,
	.now {
		position: absolute;
		top: 0;
		transform: translateX(-50%);
	}
	.mark {
		display: flex;
		color: var(--state-on);
	}
	.now {
		padding: 0 var(--space-2);
		border-radius: var(--r-s);
		background: var(--ink);
		color: var(--surface);
		font-size: var(--text-label);
		font-weight: 600;
		line-height: 16px;
	}
	.idline {
		padding: var(--space-2) var(--space-4) var(--space-3);
	}
	.idline summary {
		cursor: pointer;
	}
	.idline code {
		display: inline-block;
		margin-top: var(--space-1);
		font-family: var(--font-num);
		font-size: var(--text-small);
		color: var(--ink-2);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.rename {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.kinds {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: var(--space-3);
	}
	.kinds :global(.hc-choice > span:not(.sub)) {
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	.gap {
		padding: var(--space-2) var(--space-3);
		border-radius: var(--r-m);
		background: var(--surface-2);
		font-size: var(--text-note);
	}
	.edge {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		padding-top: var(--space-4);
		border-top: 1px solid var(--card-line);
	}
	.t {
		flex: none;
		width: 76px;
		font-size: var(--text-note);
		font-weight: 600;
		color: var(--ink-2);
	}
	.at {
		margin-left: auto;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.at strong {
		color: var(--ink);
		font-variant-numeric: tabular-nums;
	}
	.foot {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-top: 1px solid var(--card-line);
	}
	.hc-item a {
		color: var(--ink);
		text-decoration: none;
	}
	.hc-item a:hover {
		text-decoration: underline;
	}
	.quiet {
		color: var(--ink-muted);
	}
</style>
