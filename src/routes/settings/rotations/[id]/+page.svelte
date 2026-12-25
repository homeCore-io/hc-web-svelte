<!--
	Making a rotation: a device, what to choose among (its favorites, playlists,
	presets, as it has them now), in what order, and how often it moves on.
	Saved, it can be tried here, and played by an automation with Play from a rotation.
-->
<script lang="ts">
	import TimeField from '#lib/components/pick/TimeField.svelte';
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { beforeNavigate, goto } from '$app/navigation';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import Play from '@lucide/svelte/icons/play';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import { rotations } from '#lib/rotations.svelte.js';
	import {
		ORDERS,
		summary,
		WEEKDAYS,
		fullTime,
		hhmm,
		tidyWhen,
		whenWords,
		type ChoiceWhen,
		choiceKind,
		choiceName,
		choiceSources,
		commandFor,
		cronLooksRight,
		isChoice,
		rotatable,
		type ChoiceSource,
		type PeriodUnit,
		type RotationAdvance,
		type RotationChoice,
		type RotationOrder
	} from '#lib/rotations.js';
	import { devices } from '#lib/devices.svelte.js';
	import { displayName } from '#lib/devices.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { roomOf } from '#lib/summary.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import type { Option } from '#lib/details.js';
	import { radioKeys } from '#lib/radios.js';

	const id = $derived(page.params.id ?? 'new');
	const isNew = $derived(id === 'new');
	const saved = $derived(isNew ? undefined : rotations.byId(id));

	let name = $state('');
	let deviceId = $state('');
	let choices = $state<RotationChoice[]>([]);
	let order = $state<RotationOrder>('in_turn');
	type Pace = 'each_use' | 'every' | 'schedule';
	let pace = $state<Pace>('each_use');
	let everyN = $state(1);
	let everyUnit = $state<PeriodUnit>('day');
	let cron = $state('0 0 */2 * * *');
	let note = $state<string | null>(null);
	let busy = $state(false);
	let filled = $state<string | null>(null);

	$effect(() => {
		if (session.can('automations:read')) void rotations.load();
	});

	// Fill the form once per rotation opened, when it has arrived.
	$effect(() => {
		const key = id;
		const r = saved;
		untrack(() => {
			if (filled === key) return;
			// Nothing of the last one opened carries over.
			note = null;
			openWhen = null;
			everyN = 1;
			everyUnit = 'day';
			cron = '0 0 */2 * * *';
			if (isNew) {
				name = '';
				deviceId = page.url.searchParams.get('for') ?? '';
				choices = [];
				order = 'in_turn';
				pace = 'each_use';
				filled = key;
			} else if (r) {
				name = r.name;
				deviceId = r.device_id;
				choices = r.choices.map((c) => ({ ...c, command: { ...c.command } }));
				order = r.order;
				const a = r.advance;
				if (a === 'each_use') pace = 'each_use';
				else if ('every' in a) {
					pace = 'every';
					everyN = a.every.n;
					everyUnit = a.every.unit;
				} else {
					pace = 'schedule';
					cron = a.schedule.cron;
				}
				filled = key;
			}
		});
	});

	const title = $derived(isNew ? 'New rotation' : (saved?.name ?? 'Rotation'));
	$effect(() => heading.show(null, { href: '/settings/rotations', label: 'Rotations' }));
	/** An action's id in words, when its device no longer says what it is called. */
	const inWords = (id: unknown) => {
		const w = String(id ?? '')
			.replace(/[_-]+/g, ' ')
			.trim();
		return w ? w.charAt(0).toUpperCase() + w.slice(1) : 'Something to play';
	};

	// ---- the device and what it offers ----
	const candidates = $derived(
		Object.values(devices.byId)
			.filter(rotatable)
			.map((d) => ({ d, name: displayName(d), room: roomOf(d, rooms.list)?.name }))
			.sort((a, b) => a.name.localeCompare(b.name))
	);
	const device = $derived(devices.byId[deviceId]);
	const sources = $derived<ChoiceSource[]>(device ? choiceSources(device) : []);

	const chosenIndex = (s: ChoiceSource, o: Option) => choices.findIndex((c) => isChoice(c, s, o));
	function toggle(s: ChoiceSource, o: Option) {
		const i = chosenIndex(s, o);
		choices =
			i >= 0 ? choices.filter((_, j) => j !== i) : [...choices, { command: commandFor(s, o) }];
		// The rows below are by place: one taken out moves the open one on.
		if (i >= 0) openWhen = null;
	}
	function move(i: number, by: number) {
		const j = i + by;
		if (j < 0 || j >= choices.length) return;
		const next = [...choices];
		[next[i], next[j]] = [next[j]!, next[i]!];
		choices = next;
		openWhen = null;
	}
	/**
	 * Whether the device still lists it (else it is skipped when it comes
	 * round). An empty list is one it hasn't filled in yet — a Sonos starting
	 * up — and says nothing is gone, as homeCore reads it.
	 */
	const stillThere = (c: RotationChoice) => {
		const from = sources.filter((s) => s.action.id === c.command.action);
		return (
			from.length === 0 ||
			from.every((s) => s.options.length === 0) ||
			from.some((s) => s.options.some((o) => isChoice(c, s, o)))
		);
	};

	async function changeDevice(select: HTMLSelectElement) {
		const next = select.value;
		if (choices.length && next !== deviceId) {
			const yes = await ask({
				title: 'Choose for another device?',
				body: 'Its choices are for this one, so they go.',
				go: 'Change device'
			});
			// Declined: the list shows the device it still is.
			if (!yes) return void (select.value = deviceId);
			choices = [];
		}
		deviceId = next;
	}

	// ---- when each choice may play ----
	const modes = $derived(
		Object.values(devices.byId)
			.filter((d) => d.plugin_id === 'core.mode')
			.map((d) => ({ id: d.device_id, name: displayName(d) }))
			.sort((a, b) => a.name.localeCompare(b.name))
	);
	const modeName = (id: string) => modes.find((m) => m.id === id)?.name ?? 'a mode that is gone';
	/** The modes to tick for a choice: every mode, and any it names that is gone, to untick. */
	const modesFor = (w: ChoiceWhen) => [
		...modes,
		...(w.modes ?? [])
			.filter((m) => !modes.some((x) => x.id === m))
			.map((m) => ({ id: m, name: 'A mode that is gone' }))
	];
	let openWhen = $state<number | null>(null);
	function setWhen(i: number, change: (w: ChoiceWhen) => ChoiceWhen) {
		const next = [...choices];
		const c = next[i]!;
		const only_when = tidyWhen(change({ ...(c.only_when ?? {}) }));
		next[i] = only_when ? { ...c, only_when } : { label: c.label, command: c.command };
		choices = next;
	}
	const flip = <T,>(list: T[] | undefined, x: T) =>
		(list ?? []).includes(x) ? (list ?? []).filter((y) => y !== x) : [...(list ?? []), x];

	// ---- saving ----
	const advance = $derived<RotationAdvance>(
		pace === 'each_use'
			? 'each_use'
			: pace === 'every'
				? { every: { n: Math.max(1, Math.round(everyN) || 1), unit: everyUnit } }
				: { schedule: { cron: cron.trim() } }
	);
	const problem = $derived(
		!name.trim()
			? 'Give it a name.'
			: !deviceId
				? 'Choose a device.'
				: choices.length === 0
					? 'Choose at least one thing for it to play.'
					: choices.some(
								(c) => c.only_when?.between && c.only_when.between.start === c.only_when.between.end
						  )
						? 'A choice’s “between” starts and ends at the same time, so it would never play.'
						: pace === 'schedule' && !cronLooksRight(cron)
							? 'A schedule has six parts, seconds first: 0 0 */2 * * * is every two hours.'
							: null
	);

	const facts = $derived(
		device
			? `${displayName(device)} · ${summary({ choices, order, advance })}`
			: deviceId
				? 'Its device is gone'
				: 'A device, what to choose among, in what order, and how often it moves on'
	);
	const draft = $derived({ name: name.trim(), device_id: deviceId, choices, order, advance });
	/** Whether there is anything here that isn't saved. */
	const dirty = $derived(
		isNew
			? draft.name !== '' || choices.length > 0
			: !!saved &&
					stable(draft) !==
						stable({
							name: saved.name,
							device_id: saved.device_id,
							choices: saved.choices,
							order: saved.order,
							advance: saved.advance
						})
	);
	/** Set on the way out after a save or delete, which the leave check lets by. */
	let leaving = false;
	beforeNavigate((nav) => {
		if (!dirty || leaving || nav.to === null) return;
		nav.cancel();
		// Closing the tab: the browser asks; a page can't.
		if (nav.type === 'leave') return;
		const to = nav.to.url;
		void ask({
			title: 'Leave without saving?',
			body: 'Your changes to this rotation haven’t been saved.',
			go: 'Leave',
			stay: 'Keep editing',
			danger: true
		}).then((yes) => {
			if (!yes) return;
			leaving = true;
			void goto(`${to.pathname}${to.search}${to.hash}`);
		});
	});

	async function save() {
		if (problem) return void (note = problem);
		busy = true;
		const r = await rotations.save(isNew ? null : id, draft);
		busy = false;
		if (typeof r === 'string') return void (note = r);
		// Saved: back to the list, past the leave check.
		leaving = true;
		await goto('/settings/rotations');
		leaving = false;
	}

	/** JSON with its keys in order, to compare a draft with what's saved. */
	function stable(v: unknown): string {
		return JSON.stringify(v, (_, x) =>
			x && typeof x === 'object' && !Array.isArray(x)
				? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)))
				: x
		);
	}

	async function tryIt() {
		busy = true;
		const r = await rotations.play(id);
		busy = false;
		note = typeof r === 'string' ? r : `Playing ${r.played}.`;
	}

	async function remove() {
		const yes = await ask({
			title: `Delete ${saved?.name ?? 'this rotation'}?`,
			body: 'Automations that play from it will play nothing.',
			go: 'Delete',
			danger: true
		});
		if (!yes) return;
		const r = await rotations.remove(id);
		if (r === true) {
			leaving = true;
			void goto('/settings/rotations');
		} else note = r;
	}
</script>

{#if !session.can('automations:write')}
	<p class="plain">Making rotations is for those who may change automations.</p>
{:else if !isNew && rotations.loaded && !saved && rotations.failed}
	<p class="plain">{rotations.failed} <a href="/settings/rotations">All rotations</a></p>
{:else if !isNew && rotations.loaded && !saved}
	<p class="plain">This rotation is gone. <a href="/settings/rotations">All rotations</a></p>
{:else}
	<SettingsPage title={name.trim() || title} {facts}>
		{#snippet actions()}
			{#if !isNew && session.mayUse}
				<button type="button" class="hc-btn" disabled={busy} onclick={tryIt}
					><Play size={15} aria-hidden="true" />{dirty ? 'Play as saved' : 'Play now'}</button
				>
			{/if}
			<button type="button" class="hc-btn go" disabled={busy} onclick={save}>Save</button>
		{/snippet}

		{#if note}
			<div class="hc-notice" role="status"><span class="hc-notice-text">{note}</span></div>
		{/if}

		<section class="hc-panel">
			<div class="hc-panel-body two">
				<label class="hc-field">
					<span class="hc-label">Name</span>
					<input class="hc-input" type="text" bind:value={name} placeholder="Bathroom music" />
				</label>
				<label class="hc-field">
					<span class="hc-label">Device</span>
					<select
						class="hc-select"
						value={deviceId}
						onchange={(e) => changeDevice(e.currentTarget)}
					>
						<option value="" disabled>Choose a device…</option>
						{#each candidates as c (c.d.device_id)}
							<option value={c.d.device_id}>{c.name}{c.room ? ` · ${c.room}` : ''}</option>
						{/each}
						{#if deviceId && !device}<option value={deviceId}>A device that is gone</option>{/if}
					</select>
					{#if deviceId && !device}<span class="hc-small"
							>It was <code>{deviceId}</code>. Choose another, or bring it back.</span
						>{/if}
				</label>
			</div>
		</section>

		{#if device}
			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">What it plays from</h2>
					<span class="hc-small"
						>{choices.length === 0
							? 'Nothing chosen'
							: choices.length === 1
								? 'One chosen'
								: `${choices.length} chosen`}</span
					>
				</div>
				<div class="hc-panel-body stack">
					{#if sources.every((s) => s.options.length === 0)}
						<p class="hc-small">
							{displayName(device)} doesn't list any yet. Its plugin fills these in once it has looked.
						</p>
					{/if}
					{#each sources as s (s.action.id)}
						{#if s.options.length}
							<fieldset class="source">
								<legend class="hc-label">{s.action.label}</legend>
								<div class="opts">
									{#each s.options as o (o.value)}
										{@const n = chosenIndex(s, o)}
										<button
											type="button"
											class="hc-chip"
											class:on={n >= 0}
											aria-pressed={n >= 0}
											onclick={() => toggle(s, o)}
											>{o.label}{#if n >= 0}<span class="n">{n + 1}</span>{/if}</button
										>
									{/each}
								</div>
							</fieldset>
						{/if}
					{/each}
				</div>
			</section>
		{/if}

		{#if choices.length}
			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">In this order</h2>
					<span class="hc-small">{ORDERS.find((o) => o.value === order)?.hint}</span>
				</div>
				<div class="cycle" aria-hidden="true">
					{#each choices as c, i (i)}
						<span
							class="stop"
							class:now={!dirty && saved?.now?.current === i}
							class:gone={!stillThere(c)}
							class:limited={!!c.only_when}><b>{i + 1}</b>{choiceName(c, sources)}</span
						>
					{/each}
				</div>
				<ol class="hc-list">
					{#each choices as c, i (i)}
						<li class="hc-item">
							<span class="hc-item-icon num" aria-hidden="true">{i + 1}</span>
							<span class="hc-item-body text">
								<span>{choiceName(c, sources)}</span>
								<span class="hc-small">{choiceKind(c, sources) ?? inWords(c.command.action)}</span>
								{#if !stillThere(c)}
									<span class="warn"
										><CircleAlert size={14} aria-hidden="true" />Gone from the device; skipped when
										it comes round</span
									>
								{/if}
							</span>
							<button
								type="button"
								class="hc-btn small"
								class:quiet={!c.only_when}
								aria-expanded={openWhen === i}
								onclick={() => (openWhen = openWhen === i ? null : i)}
								>{c.only_when ? whenWords(c.only_when, modeName) : 'Any time'}</button
							>
							<span class="moves">
								<button
									type="button"
									class="hc-btn icon quiet"
									aria-label={`Move ${choiceName(c, sources)} up`}
									disabled={i === 0}
									onclick={() => move(i, -1)}><ChevronUp size={18} /></button
								>
								<button
									type="button"
									class="hc-btn icon quiet"
									aria-label={`Move ${choiceName(c, sources)} down`}
									disabled={i === choices.length - 1}
									onclick={() => move(i, 1)}><ChevronDown size={18} /></button
								>
								<button
									type="button"
									class="hc-btn icon quiet"
									aria-label={`Take ${choiceName(c, sources)} out`}
									onclick={() => {
										choices = choices.filter((_, j) => j !== i);
										openWhen = null;
									}}><X size={18} /></button
								>
							</span>
							{#if openWhen === i}
								{@const w = c.only_when ?? {}}
								{@const ms = modesFor(w)}
								<div class="whenedit">
									{#if ms.length}
										<div class="wrow">
											<span class="wk">When</span>
											<div class="opts">
												{#each ms as m (m.id)}
													{@const on = w.modes?.includes(m.id) ?? false}
													<button
														type="button"
														class="hc-chip"
														class:on
														aria-pressed={on}
														onclick={() =>
															setWhen(i, (x) => ({ ...x, modes: flip(x.modes, m.id) }))}
														>{m.name} is on</button
													>
												{/each}
											</div>
										</div>
									{/if}
									<div class="wrow">
										<label class="wk"
											><input
												type="checkbox"
												class="hc-switch"
												checked={!!w.between}
												onchange={(e) =>
													setWhen(i, (x) => ({
														...x,
														between: e.currentTarget.checked
															? { start: '22:00:00', end: '06:00:00' }
															: undefined
													}))}
											/> Between</label
										>
										{#if w.between}
											<TimeField
												label="From"
												value={hhmm(w.between.start)}
												onchange={(t) => {
													// A cleared field keeps the time it had.
													if (t)
														setWhen(i, (x) => ({
															...x,
															between: { start: fullTime(t), end: x.between!.end }
														}));
												}}
											/>
											<span class="hc-small">and</span>
											<TimeField
												label="Until"
												value={hhmm(w.between.end)}
												onchange={(t) => {
													if (t)
														setWhen(i, (x) => ({
															...x,
															between: { start: x.between!.start, end: fullTime(t) }
														}));
												}}
											/>
										{/if}
									</div>
									<div class="wrow">
										<span class="wk">On</span>
										<div class="opts">
											{#each WEEKDAYS as d (d)}
												{@const on = w.days?.includes(d) ?? false}
												<button
													type="button"
													class="hc-chip"
													class:on
													aria-pressed={on}
													onclick={() => setWhen(i, (x) => ({ ...x, days: flip(x.days, d) }))}
													>{d}</button
												>
											{/each}
										</div>
									</div>
									<p class="hc-small">
										Outside this it is passed over, and one playing gives way to the next that is
										for now. No days chosen means every day.
									</p>
								</div>
							{/if}
						</li>
					{/each}
				</ol>
			</section>
		{/if}

		<section class="hc-panel">
			<div class="hc-panel-head"><h2 class="hc-eyebrow">Order and pace</h2></div>
			<div class="hc-panel-body stack">
				<div class="setting">
					<div class="what">
						<strong>Order</strong>
						<span class="hc-small">{ORDERS.find((o) => o.value === order)?.hint}</span>
					</div>
					<div
						class="hc-seg"
						role="radiogroup"
						aria-label="Order"
						tabindex="-1"
						onkeydown={radioKeys}
					>
						{#each ORDERS as o (o.value)}
							<button
								type="button"
								role="radio"
								aria-checked={order === o.value}
								tabindex={order === o.value ? 0 : -1}
								onclick={() => (order = o.value)}>{o.label}</button
							>
						{/each}
					</div>
				</div>
				<div class="setting">
					<div class="what">
						<strong>Moves on</strong>
						<span class="hc-small">
							{#if pace === 'each_use'}
								Every time an automation plays it, the next one.
							{:else if pace === 'every'}
								Until then, every time it plays it plays the same one: one playlist all morning,
								however often someone walks in.
							{:else}
								A new one each time this comes round, in the scheduler's form, seconds first:
								<code>0 0 */2 * * *</code> every two hours, <code>0 0 8 * * Mon-Fri</code> weekday mornings.
							{/if}
						</span>
					</div>
					<div class="pace">
						<div
							class="hc-seg"
							role="radiogroup"
							aria-label="Moves on"
							tabindex="-1"
							onkeydown={radioKeys}
						>
							{#each [{ id: 'each_use', label: 'Each time' }, { id: 'every', label: 'Every so often' }, { id: 'schedule', label: 'On a schedule' }] as const as c (c.id)}
								<button
									type="button"
									role="radio"
									aria-checked={pace === c.id}
									tabindex={pace === c.id ? 0 : -1}
									onclick={() => (pace = c.id)}>{c.label}</button
								>
							{/each}
						</div>
						{#if pace === 'every'}
							<div class="every">
								<span class="hc-small">Every</span>
								<span class="hc-stepper">
									<button
										type="button"
										aria-label="Fewer"
										disabled={everyN <= 1}
										onclick={() => (everyN = Math.max(1, Math.round(everyN) - 1))}
										><Minus size={16} /></button
									>
									<span>{Math.max(1, Math.round(everyN) || 1)}</span>
									<button
										type="button"
										aria-label="More"
										onclick={() => (everyN = Math.max(1, Math.round(everyN) || 1) + 1)}
										><Plus size={16} /></button
									>
								</span>
								<div class="hc-seg" role="group" aria-label="Hours, days or weeks">
									{#each ['hour', 'day', 'week'] as const as u (u)}
										<button
											type="button"
											aria-pressed={everyUnit === u}
											onclick={() => (everyUnit = u)}>{everyN === 1 ? u : `${u}s`}</button
										>
									{/each}
								</div>
							</div>
						{:else if pace === 'schedule'}
							<label class="hc-field">
								<span class="hc-label">Schedule</span>
								<input class="hc-input mono" type="text" bind:value={cron} />
							</label>
						{/if}
					</div>
				</div>
			</div>
		</section>

		{#if problem && dirty}<p class="hc-small">{problem}</p>{/if}
		{#if !isNew}
			<p class="hc-small">
				An automation plays it with the step <b>Play from a rotation</b>, and moves it on without
				playing with <b>Move a rotation on</b>.
			</p>
			<section class="hc-panel">
				<div class="hc-panel-head"><h2 class="hc-eyebrow">Upkeep</h2></div>
				<div class="hc-panel-body setting">
					<div class="what">
						<strong>Delete this rotation</strong>
						<span class="hc-small">Automations that play from it will play nothing.</span>
					</div>
					<button type="button" class="hc-btn danger" disabled={busy} onclick={remove}
						>Delete</button
					>
				</div>
			</section>
		{/if}
	</SettingsPage>
{/if}

<style>
	.two {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: var(--space-4);
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.source {
		margin: 0;
		padding: 0;
		border: 0;
		min-width: 0;
	}
	.source legend {
		padding: 0;
		margin-bottom: var(--space-2);
		font-size: var(--text-small);
		font-weight: 600;
		color: var(--ink-2);
	}
	.opts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.n {
		font-variant-numeric: tabular-nums;
		opacity: 0.7;
	}
	.cycle {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--card-line);
	}
	.stop {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		max-width: 100%;
		padding: 2px 10px 2px 2px;
		border-radius: var(--r-pill);
		background: var(--surface-2);
		font-size: var(--text-small);
		overflow-wrap: anywhere;
	}
	.stop b {
		display: grid;
		place-items: center;
		flex: none;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: var(--line-strong);
		font-size: var(--text-label);
		font-variant-numeric: tabular-nums;
	}
	.stop.limited {
		box-shadow: inset 0 0 0 1px var(--line-strong);
	}
	.stop.now b {
		background: var(--state-on);
		color: var(--accent-ink);
	}
	.stop.gone {
		color: var(--ink-muted);
		text-decoration: line-through;
	}
	.num {
		font-size: var(--text-small);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.text {
		display: flex;
		flex-direction: column;
	}
	.moves {
		display: flex;
		gap: 2px;
	}
	.warn {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--state-bad-ink);
		font-size: var(--text-small);
		font-weight: 500;
	}
	.whenedit {
		flex: 1 1 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-3);
		border-radius: var(--r-m);
		background: var(--surface-2);
	}
	.whenedit p {
		margin: 0;
	}
	.wrow {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.wk {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 64px;
		font-size: var(--text-note);
		font-weight: 600;
		color: var(--ink-2);
	}
	.setting {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3) var(--space-5);
	}
	.setting + .setting {
		padding-top: var(--space-4);
		border-top: 1px solid var(--card-line);
	}
	.what {
		flex: 1 1 260px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.pace {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: var(--space-3);
		min-width: 0;
	}
	.every {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.hc-stepper > span {
		min-width: 40px;
	}
	.mono {
		font-family: var(--font-num);
		min-width: 0;
		width: 240px;
		max-width: 100%;
	}
	.plain {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	@media (max-width: 700px) {
		.pace {
			align-items: flex-start;
		}
	}
</style>
