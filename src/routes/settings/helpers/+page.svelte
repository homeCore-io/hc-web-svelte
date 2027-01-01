<!--
	Helpers (A1): devices homeCore provides for rules to use — timers,
	switches, counters, groups and more. Make one, run it by hand, change its
	settings, see which rules use it, delete it.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { liveRules } from '#lib/rules.svelte.js';
	import { core } from '#lib/core.svelte.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Plus from '@lucide/svelte/icons/plus';
	import Minus from '@lucide/svelte/icons/minus';
	import { devices } from '#lib/devices.svelte.js';
	import { displayName, type CoreDevice } from '#lib/devices.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { wide } from '#lib/wide.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { clock as now } from '#lib/clock.svelte.js';
	import { cardFor } from '#lib/card.js';
	import { placeName, roomOf } from '#lib/summary.js';
	import { FormState } from '#lib/form.svelte.js';
	import { describe, valuesOf } from '#lib/descriptor.js';
	import {
		clock,
		configFrom,
		createBody,
		descriptorOf,
		helperKinds,
		idFor,
		markOf,
		isHelper,
		remaining,
		valuesFrom,
		type HelperType
	} from '#lib/helpers.js';
	import { rulesNaming, type RuleRef } from '#lib/uses.js';
	import { deleteDevices, deviceCall, patchDevice } from '#lib/deviceAdmin.js';
	import { PLACEHOLDER, removedId, removedLabel } from '#lib/removedDevices.js';
	import {
		REPLACE_SINCE,
		cleanedLines,
		deleteLists,
		deleteOne,
		mayStillBeOn,
		stillOnQuestion,
		turnedOffLine,
		loadUses
	} from '#lib/deviceReplace.js';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import ListDetail from '#lib/components/admin/ListDetail.svelte';
	import SaveBar from '#lib/components/admin/SaveBar.svelte';
	import SectionForm from '#lib/components/form/SectionForm.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import HelperMark from '#lib/components/admin/HelperMark.svelte';

	// A second's tick while a timer is shown running.
	let tick = $state(Date.now());
	onMount(() => {
		const t = setInterval(() => (tick = Date.now()), 1000);
		return () => clearInterval(t);
	});

	const rules: RuleRef[] = $derived(liveRules.list);
	onMount(() => liveRules.start());

	const helpers = $derived(
		Object.values(devices.byId)
			.filter(isHelper)
			.sort((a, b) => displayName(a).localeCompare(displayName(b)))
	);
	// ---- which: ?h=id, ?new, ?new=type ----
	const asked = $derived(page.url.searchParams.get('h'));
	const newType = $derived(page.url.searchParams.get('new'));
	const making = $derived(page.url.searchParams.has('new'));
	/** A threshold whose device was deleted still names it (`DELETED:<id>`), to be read as removed. */
	const gone = $derived(
		removedId(asked ? devices.byId[asked]?.attributes?.source_device_id : null)
	);
	const choices = $derived([
		...(gone ? [{ value: `${PLACEHOLDER}${gone}`, label: removedLabel(gone) }] : []),
		...Object.values(devices.byId)
			.filter((d) => d.device_type !== 'scene' && d.device_id !== asked)
			.map((d) => ({
				value: d.device_id,
				label: `${displayName(d)} · ${placeName(d, rooms.list, 'no room')}`
			}))
			.sort((a, b) => a.label.localeCompare(b.label))
	]);
	const kinds = $derived(helperKinds(choices, core.since('0.1.82')));
	const groups = $derived(
		kinds
			.map((k) => ({ kind: k, items: helpers.filter((h) => (h.device_type ?? '') === k.type) }))
			.filter((g) => g.items.length > 0)
	);

	const helper = $derived<CoreDevice | undefined>(
		(asked ? devices.byId[asked] : undefined) ??
			(wide.current && !making && !asked ? helpers[0] : undefined)
	);
	const kind = $derived(kinds.find((k) => k.type === (making ? newType : helper?.device_type)));
	const chosen = $derived(asked !== null || making);
	const open = (q: string) =>
		goto(`/settings/helpers${q}`, { replace: wide.current, reset: !wide.current });
	// On a phone the chosen helper is the page: its name is the title.
	const alone = $derived(!wide.current && chosen);
	$effect(() =>
		alone
			? heading.show(
					null,
					making && kind
						? { href: '/settings/helpers?new', label: 'Kinds' }
						: { href: '/settings/helpers', label: 'Helpers' }
				)
			: undefined
	);
	const title = $derived(
		!alone
			? 'Helpers'
			: making
				? kind
					? `New ${kind.label.toLowerCase()}`
					: 'New helper'
				: helper
					? displayName(helper)
					: 'Helper'
	);
	const facts = $derived(
		alone
			? undefined
			: `Devices homeCore provides, for automations to use · ${
					helpers.length === 1 ? 'one helper' : `${helpers.length} helpers`
				}`
	);

	// ---- the form: settings when editing; name, room and settings when making ----
	const form = new FormState();
	let name = $state('');
	let roomId = $state('');
	let trouble = $state<string | null>(null);
	let saving = $state(false);
	// Keyed on the kind and the helper's id only: a device arriving elsewhere
	// in the house must not reset what's being typed.
	const kindType = $derived(kind?.type);
	const helperId = $derived(helper?.device_id);
	$effect.pre(() => {
		void kindType;
		void helperId;
		const isNew = making;
		untrack(() => {
			const k = kind;
			const h = helper;
			trouble = null;
			if (!k) return;
			form.descriptor = descriptorOf(isNew ? k.create : k.edit);
			form.load(isNew ? {} : valuesOf(form.descriptor, valuesFrom(k.type, h?.attributes ?? {})));
			name = isNew ? '' : h ? displayName(h) : '';
			roomId = isNew ? '' : (h && roomOf(h, rooms.list)?.id) || '';
		});
	});
	// The settings' choices (devices for groups and thresholds) follow the
	// house; what's been typed stays.
	$effect(() => {
		if (kind) form.descriptor = descriptorOf(making ? kind.create : kind.edit);
	});
	const room = $derived(helper ? roomOf(helper, rooms.list) : undefined);
	const identityChanged = $derived(
		!!helper && !making && (name.trim() !== displayName(helper) || roomId !== (room?.id ?? ''))
	);
	const dirty = $derived(making || form.dirty || identityChanged);
	const newId = $derived(kind && name.trim() ? idFor(kind.type, name) : '');
	const blocked = $derived(
		making && name.trim() === ''
			? 'Give it a name.'
			: making && devices.byId[newId]
				? `There is already a ${kind?.label.toLowerCase()} called that.`
				: form.blocked
					? 'Fill in or fix the settings marked in red first.'
					: null
	);
	const summary = $derived(
		making
			? `Automations will call it ${newId || '…'}`
			: [
					...(identityChanged ? ['Name or room'] : []),
					...form.changes.map((c) => `${c.field.label}: ${describe(c.field, c.now)}`)
				].join(' · ')
	);

	async function save() {
		if (!kind) return;
		saving = true;
		const roomName = rooms.list.find((r) => r.id === roomId)?.name ?? null;
		if (making) {
			const body = createBody(kind.type, name, form.draft);
			const id = idFor(kind.type, name);
			const k = kind;
			const draft = $state.snapshot(form.draft);
			trouble = await deviceCall('POST', '/glue', body);
			// homeCore takes a timer's settings only after it exists.
			if (!trouble && kind.type === 'timer') {
				const config = configFrom('timer', k.edit, draft);
				if (Object.keys(config).length)
					trouble = await deviceCall('PATCH', `/glue/${id}`, { config });
			}
			if (!trouble && roomName) trouble = await patchDevice(id, { area: roomName });
			saving = false;
			if (!trouble) {
				await devices.refresh(id);
				// On a phone the form is its own screen: saved, back to the list.
				void open(wide.current ? `?h=${encodeURIComponent(id)}` : '');
			}
			return;
		}
		if (!helper) return;
		const id = helper.device_id;
		if (identityChanged) trouble = await patchDevice(id, { name: name.trim(), area: roomName });
		if (!trouble && form.dirty) {
			const config = configFrom(kind.type, kind.edit, form.draft);
			trouble = await deviceCall('PATCH', `/glue/${id}`, { config });
		}
		saving = false;
		// homeCore doesn't announce a helper's new settings; read it again.
		if (!trouble) {
			await devices.refresh(id);
			const fresh = devices.byId[id];
			if (fresh) form.load(valuesOf(form.descriptor, valuesFrom(kind.type, fresh.attributes)));
			if (!wide.current) void open('');
		}
	}
	function discard() {
		if (making) return void open('');
		form.discard();
		if (helper) {
			name = displayName(helper);
			roomId = room?.id ?? '';
		}
	}

	// ---- running it by hand ----
	const command = async (body: Record<string, unknown>) => {
		if (!helper) return;
		trouble = await deviceCall(
			'PATCH',
			`/devices/${encodeURIComponent(helper.device_id)}/state`,
			body
		);
	};
	const a = $derived(helper?.attributes ?? {});
	// A running timer's words count down with its face, by the second; the
	// house's clock is slower and would read a different time left beside it.
	const when = (d: CoreDevice) => (d.attributes.state === 'running' ? tick : now.now);
	const left = $derived(helper ? remaining(a, tick) : null);
	const isOn = $derived(
		a.on === true || a.state === 'running' || a.active === true || a.above === true
	);
	/** How much of a running timer is left, 0 to 100. */
	const leftShare = $derived.by(() => {
		const total = Number(a.duration_secs);
		return left !== null && total > 0 ? Math.min(100, (left / total) * 100) : null;
	});
	let setTo = $state('');

	// ---- uses and delete ----
	const using = $derived(helper ? rulesNaming(rules, helper.device_id, helper.canonical_name) : []);
	// Asked with the page, so homeCore's version is known by the time Delete is pressed.
	$effect(() => core.load());
	const tidies = $derived(core.since(REPLACE_SINCE));
	const asksUses = $derived(tidies && session.can('automations:read'));
	/** What deleting one also changed, said until the next or until closed. */
	let tidied = $state<{ title: string; lines: string[] } | null>(null);
	async function remove() {
		if (!helper) return;
		const label = displayName(helper);
		const id = helper.device_id;
		// What uses it, asked of homeCore now: scenes, alert rules and groups too.
		const told = asksUses ? await loadUses(id) : null;
		const yes = await ask({
			title: `Delete ${label}?`,
			lost: told?.ok
				? deleteLists(told.data, false, { [id]: helper.attributes?.on }).lost.length > 0
					? deleteLists(told.data, false, { [id]: helper.attributes?.on }).lost
					: ['Nothing uses it.']
				: [
						...(told && !told.ok ? [`homeCore did not say what uses it (${told.error}).`] : []),
						using.length > 0
							? `${using.length === 1 ? 'One automation uses' : `${using.length} automations use`} it, and ${using.length === 1 ? 'is' : 'are'} turned off until changed: ${using.map((r) => r.name).join(', ')}.`
							: 'No automations use it.'
					],
			lists: told?.ok
				? deleteLists(told.data, false, { [id]: helper.attributes?.on }).lists.map((g) => ({
						heading: g.heading,
						items: g.rows.map((r) => r.name)
					}))
				: undefined,
			go: 'Delete',
			danger: true
		});
		if (!yes) return;
		tidied = null;
		if (tidies) {
			// Asked for by itself, so homeCore says what it tidied.
			let res = await deleteOne(id);
			// A plugin switches it and it could not be turned off: asked again, in so many words.
			const still = res.ok ? null : mayStillBeOn(res.said);
			if (still) {
				const anyway = await ask({
					...stillOnQuestion([still]),
					go: 'Delete anyway',
					danger: true
				});
				if (!anyway) return;
				res = await deleteOne(id, true);
			}
			if (!res.ok) return void (trouble = res.error);
			const lines = [
				...turnedOffLine(res.data?.turned_off),
				...cleanedLines(res.data?.affected_rules ?? [], res.data?.cleaned, false, res.data?.plugins)
			];
			if (lines.length > 0) tidied = { title: `Deleted ${label}`, lines };
		} else {
			const done = await deleteDevices([id]);
			if (done.error) return void (trouble = done.error);
		}
		void open('');
	}
</script>

{#if !session.can('devices:write')}
	<p class="quiet">Helpers are for people who may change the house.</p>
{:else}
	<SettingsPage {title} {facts}>
		{#snippet actions()}
			{#if !alone}
				<button type="button" class="hc-btn go" onclick={() => open('?new')}
					><Plus size={16} aria-hidden="true" />New helper</button
				>
			{/if}
		{/snippet}
		{#if tidied}
			<section class="hc-panel tidied" role="status">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">{tidied.title}</h2>
					<button type="button" class="hc-btn small quiet" onclick={() => (tidied = null)}
						>Close</button
					>
				</div>
				<ul class="hc-list">
					{#each tidied.lines as line, i (i)}<li class="hc-item">
							<span class="hc-item-body">{line}</span>
						</li>{/each}
				</ul>
			</section>
		{/if}
		<ListDetail {chosen} label="Helpers">
			{#snippet list()}
				{#if groups.length === 0}
					<div class="hc-panel">
						<div class="hc-empty">
							<strong>No helpers yet</strong>
							A timer, a switch, a counter or a group, made here for automations to use.
							<button type="button" class="hc-btn go" onclick={() => open('?new')}
								><Plus size={16} aria-hidden="true" />New helper</button
							>
						</div>
					</div>
				{/if}
				{#each groups as g (g.kind.type)}
					<h2 class="hc-eyebrow group">{g.kind.plural} <span>{g.items.length}</span></h2>
					<ul class="items">
						{#each g.items as h (h.device_id)}
							{@const r = roomOf(h, rooms.list)}
							{@const at = h.attributes ?? {}}
							{@const on =
								at.on === true || at.state === 'running' || at.active === true || at.above === true}
							<li>
								<a
									class="hc-pick"
									href={`?h=${encodeURIComponent(h.device_id)}`}
									aria-current={helper === h && !making ? 'page' : undefined}
									onclick={(e) => {
										e.preventDefault();
										void open(`?h=${encodeURIComponent(h.device_id)}`);
									}}
								>
									<HelperMark mark={markOf(h.device_type ?? '', at, tick)} />
									<span class="text">
										<strong>{displayName(h)}</strong>
										<span class="hc-small">{r?.name ?? 'No room'}</span>
									</span>
									<span class="hc-state" class:on class:off={!on}
										>{cardFor(h, when(h)).stateLine}</span
									>
								</a>
							</li>
						{/each}
					</ul>
				{/each}
			{/snippet}
			{#snippet detail()}
				{#if making && !kind}
					<section class="hc-panel">
						<div class="hc-panel-head">
							<div class="who">
								{#if wide.current}<h2 class="hc-section-title">New helper</h2>{/if}
								<p class="hc-small">What should it be?</p>
							</div>
						</div>
						<div class="hc-panel-body kinds">
							{#each kinds as k (k.type)}
								<button type="button" class="hc-choice" onclick={() => open(`?new=${k.type}`)}>
									<strong>{k.label}</strong>
									<span class="hc-small">{k.what}</span>
								</button>
							{/each}
						</div>
					</section>
				{:else if kind && (making || helper)}
					<section class="hc-panel">
						<div class="hc-panel-head head">
							<div class="who">
								{#if wide.current}
									<h2 class="hc-section-title">
										{making ? `New ${kind.label.toLowerCase()}` : displayName(helper!)}
									</h2>
								{/if}
								<p class="hc-small">{making ? kind.what : kind.label}</p>
							</div>
							{#if helper && !making}
								<span class="hc-state tag" class:on={isOn} class:off={!isOn}
									>{cardFor(helper, when(helper)).stateLine}</span
								>
							{/if}
						</div>
						<div class="hc-panel-body body">
							{#if trouble}
								<div class="hc-notice bad" role="alert">
									<span class="hc-notice-text">{trouble}</span>
								</div>
							{/if}

							{#if helper && !making}
								<div class="live" class:on={isOn}>
									{#if kind.type === 'timer'}
										<HelperMark mark={markOf('timer', a, tick)} size={72} />
										<span class="big"
											>{left !== null ? clock(left) : clock(Number(a.duration_secs) || 0)}</span
										>
										<span class="acts">
											{#if a.state === 'running'}
												<button
													type="button"
													class="hc-btn"
													onclick={() => command({ command: 'pause' })}>Pause</button
												>
												<button
													type="button"
													class="hc-btn"
													onclick={() => command({ command: 'cancel' })}>Cancel</button
												>
											{:else if a.state === 'paused'}
												<button
													type="button"
													class="hc-btn go"
													onclick={() => command({ command: 'resume' })}>Resume</button
												>
												<button
													type="button"
													class="hc-btn"
													onclick={() => command({ command: 'cancel' })}>Cancel</button
												>
											{:else}
												{#if !(Number(a.default_secs ?? a.duration_secs) > 0)}
													<small class="why">Set how long it runs for first</small>
												{/if}
												<button
													type="button"
													class="hc-btn go"
													disabled={!(Number(a.default_secs ?? a.duration_secs) > 0)}
													title={Number(a.default_secs ?? a.duration_secs) > 0
														? undefined
														: 'Set how long it runs for first'}
													onclick={() =>
														command({
															command: 'start',
															duration_secs: Number(a.default_secs ?? a.duration_secs)
														})}>Start</button
												>
											{/if}
										</span>
										{#if leftShare !== null}
											<span
												class="bar"
												role="img"
												aria-label={`${Math.round(leftShare)} percent left`}
												><span style:width={`${leftShare}%`}></span></span
											>
										{/if}
									{:else if kind.type === 'switch'}
										<span class="big">{a.on ? 'On' : 'Off'}</span>
										<span class="acts">
											<Toggle
												on={a.on === true}
												label={displayName(helper)}
												onchange={(on) => command({ on })}
											/>
										</span>
									{:else if kind.type === 'counter'}
										<span class="big">{String(a.count ?? 0)}</span>
										<span class="acts">
											<span class="hc-stepper">
												<button
													type="button"
													aria-label="Count down"
													onclick={() => command({ command: 'decrement' })}
													><Minus size={16} /></button
												>
												<span>{String(a.count ?? 0)}</span>
												<button
													type="button"
													aria-label="Count up"
													onclick={() => command({ command: 'increment' })}
													><Plus size={16} /></button
												>
											</span>
											<button
												type="button"
												class="hc-btn"
												onclick={() => command({ command: 'reset' })}>Reset</button
											>
										</span>
									{:else if kind.type === 'button'}
										<span class="big small">{cardFor(helper, now.now).stateLine}</span>
										<span class="acts">
											<button
												type="button"
												class="hc-btn go"
												onclick={() => command({ command: 'press' })}>Press</button
											>
										</span>
									{:else if kind.type === 'select'}
										{@const options = (Array.isArray(a.options) ? a.options : []).map(String)}
										<span class="big small">{String(a.selected ?? '') || 'Nothing chosen'}</span>
										<span class="acts">
											{#if options.length <= 5}
												<span class="hc-seg" role="group" aria-label="Now">
													{#each options as o (o)}
														<button
															type="button"
															aria-pressed={String(a.selected ?? '') === o}
															onclick={() => command({ command: 'select', option: o })}>{o}</button
														>
													{/each}
												</span>
											{:else}
												<select
													class="hc-select"
													aria-label="Now"
													value={String(a.selected ?? '')}
													onchange={(e) =>
														command({ command: 'select', option: e.currentTarget.value })}
												>
													{#each options as o (o)}<option value={o}>{o}</option>{/each}
												</select>
											{/if}
										</span>
									{:else if kind.type === 'number' || kind.type === 'text' || kind.type === 'datetime'}
										<span class="big"
											>{String(a.value ?? '') || 'Not set'}{kind.type === 'number' &&
											a.unit &&
											String(a.value ?? '') !== ''
												? ` ${a.unit}`
												: ''}</span
										>
										<span class="acts">
											<input
												class="hc-input setto"
												bind:value={setTo}
												aria-label="Set to"
												placeholder={kind.type === 'datetime' ? '2026-10-17T07:00' : 'Set to'}
											/>
											<button
												type="button"
												class="hc-btn"
												disabled={setTo.trim() === ''}
												onclick={() => {
													const v = kind.type === 'number' ? Number(setTo) : setTo;
													void command({ command: 'set', value: v });
													setTo = '';
												}}>Set</button
											>
											{#if kind.type === 'number'}
												<button
													type="button"
													class="hc-btn icon"
													aria-label="Down a step"
													onclick={() => command({ command: 'decrement' })}
													><Minus size={16} /></button
												>
												<button
													type="button"
													class="hc-btn icon"
													aria-label="Up a step"
													onclick={() => command({ command: 'increment' })}
													><Plus size={16} /></button
												>
											{:else if a.value !== undefined && a.value !== ''}
												<button
													type="button"
													class="hc-btn quiet"
													onclick={() => command({ command: 'clear' })}>Clear</button
												>
											{/if}
										</span>
									{:else}
										<span class="big small">{cardFor(helper, now.now).stateLine}</span>
									{/if}
								</div>
							{/if}

							<div class="identity">
								<label class="hc-field">
									<span class="hc-label">Name</span>
									<input
										class="hc-input"
										bind:value={name}
										placeholder={kind.type === 'counter' ? 'Deck Door Opens' : 'Name'}
									/>
								</label>
								<label class="hc-field">
									<span class="hc-label">Room</span>
									<select class="hc-select" bind:value={roomId}>
										<option value="">No room</option>
										{#each [...rooms.list].sort((x, y) => x.name.localeCompare(y.name)) as r (r.id)}
											<option value={r.id}>{r.name}</option>
										{/each}
									</select>
								</label>
							</div>
							{#if form.descriptor.sections[0]?.fields.length}
								<SectionForm {form} section={form.descriptor.sections[0]} showKeys={false} />
							{/if}
							{#if kind.type === 'schedule' && !making && core.older('0.1.82')}
								<p class="hc-small">
									homeCore can’t change a schedule’s times once it’s made: delete it and make it
									again.
								</p>
							{/if}
						</div>

						{#if helper && !making}
							<div class="hc-panel-head">
								<p class="hc-eyebrow uses">
									{using.length === 0
										? 'No automations use it'
										: using.length === 1
											? 'Used by one automation'
											: `Used by ${using.length} automations`}
								</p>
							</div>
							{#if using.length === 0}
								<p class="hc-small pad">Automations call it <code>{helper.device_id}</code>.</p>
							{:else}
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
							<div class="foot">
								<button type="button" class="hc-btn danger" onclick={remove}>Delete</button>
								{#if using.length > 0}
									<span class="hc-small"
										>Deleting it turns off the {using.length === 1
											? 'automation'
											: `${using.length} automations`} above until they’re changed.</span
									>
								{/if}
							</div>
						{/if}
					</section>
				{/if}
			{/snippet}
		</ListDetail>
	</SettingsPage>
	{#if dirty && kind}
		<SaveBar
			count={making ? 1 : form.changes.length + (identityChanged ? 1 : 0)}
			{summary}
			{saving}
			{blocked}
			{save}
			{discard}
			saveLabel={making ? 'Make it' : 'Save'}
		/>
	{/if}
{/if}

<style>
	.group {
		display: flex;
		gap: var(--space-2);
		margin: var(--space-3) var(--space-3) var(--space-2);
	}
	.group:first-child {
		margin-top: 0;
	}
	.group span {
		opacity: 0.7;
	}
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
	.head {
		flex-wrap: wrap;
		gap: var(--space-3);
	}
	.who {
		flex: 1 1 200px;
		min-width: 0;
	}
	.who p,
	.pad,
	.uses {
		margin: 0;
	}
	.pad {
		padding: 0 var(--space-4) var(--space-4);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.kinds {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
		gap: var(--space-3);
	}
	.kinds .hc-choice {
		cursor: pointer;
	}
	.kinds .hc-choice:hover {
		border-color: var(--line-strong);
	}
	.live {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface-2);
	}
	.live.on {
		border-color: var(--state-on);
		background: var(--state-on-bg);
	}
	.big {
		flex: 1 1 120px;
		min-width: 0;
		font-size: var(--text-title);
		line-height: 34px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		overflow-wrap: anywhere;
	}
	.big.small {
		font-size: var(--text-section);
		line-height: 26px;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	/* Why Start is grey, said where a finger can read it. */
	.why {
		color: var(--ink-muted);
		font-size: var(--text-small);
		text-align: right;
	}
	.setto {
		width: 180px;
		max-width: 100%;
	}
	.bar {
		flex: 1 1 100%;
		height: 6px;
		border-radius: var(--r-pill);
		background: var(--line);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--state-on);
	}
	.identity {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: var(--space-3);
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
