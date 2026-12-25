<!--
	Making a scene (A1): choose devices by room, set each to how it should
	be — or take how they are now — try it, and save. Running it sets each
	device listed; anything not listed is left alone.
-->
<script lang="ts" module>
	/** What Copy hands the new scene: this scene as it was on screen. */
	let copied: {
		from: string;
		name: string;
		states: Record<string, Record<string, unknown>>;
	} | null = null;
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import Play from '@lucide/svelte/icons/play';
	import Plus from '@lucide/svelte/icons/plus';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import Power from '@lucide/svelte/icons/power';
	import Speaker from '@lucide/svelte/icons/speaker';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Thermometer from '@lucide/svelte/icons/thermometer';
	import Blinds from '@lucide/svelte/icons/blinds';
	import Lock from '@lucide/svelte/icons/lock';
	import Fan from '@lucide/svelte/icons/fan';
	import Cpu from '@lucide/svelte/icons/cpu';
	import type { Component } from 'svelte';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { scenes } from '#lib/scenes.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { displayName, type CoreDevice } from '#lib/devices.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { roomOf } from '#lib/summary.js';
	import { kindLabel } from '#lib/inventory.js';
	import { kindOf } from '#lib/card.js';
	import {
		asSettings,
		FIRST,
		asSteps,
		copyName,
		describeState,
		differ,
		isSteps,
		othersIn,
		RUN_SCENE,
		runsScene,
		sceneable,
		settingsOf,
		shownSettings,
		stateNow,
		stepsOf,
		unfinished,
		valueText,
		withSetting
	} from '#lib/sceneEdit.js';
	import { SWATCHES, isXy, near, swatchName, xyCss } from '#lib/colours.js';
	import { hexOf, rgbOf, rgbValue } from '#lib/details.js';
	import { pluginLabel } from '#lib/inventory.js';
	import { commandsOf } from '#lib/ruleEdit.js';
	import { choiceSources } from '#lib/rotations.js';
	import { fromShown, shownRange, toShown } from '#lib/units.js';
	import StateEdit from '#lib/components/rules/StateEdit.svelte';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { deviceCall } from '#lib/deviceAdmin.js';

	const id = $derived(page.params.id ?? 'new');
	const isNew = $derived(id === 'new');
	const scene = $derived(isNew ? undefined : scenes.list.find((s) => s.id === id));

	let name = $state('');
	let states = $state<Record<string, Record<string, unknown>>>({});
	let loadedFor = $state<string | null>(null);
	// A copy (?from=id): the scene it copies, as it was on screen when
	// Copy was pressed (copied), else as saved.
	const from = $derived(isNew ? page.url.searchParams.get('from') : null);
	const source = $derived(from === null ? undefined : scenes.list.find((s) => s.id === from));
	// Load the scene once it's known; don't overwrite edits when it changes.
	$effect(() => {
		const key = isNew ? (from === null ? 'new' : source && `copy:${from}`) : scene?.id;
		if (key === undefined || key === loadedFor) return;
		untrack(() => {
			// Nothing said or opened for the last scene shown here carries over.
			note = null;
			more = {};
			if (source) {
				const had = copied?.from === source.id ? copied : undefined;
				name = copyName(
					had?.name ?? source.name,
					scenes.list.map((s) => s.name)
				);
				states = had?.states ?? $state.snapshot(source.states ?? {});
				copied = null;
			} else {
				name = scene?.name ?? '';
				states = $state.snapshot((scene?.states ?? {}) as Record<string, Record<string, unknown>>);
			}
			loadedFor = key;
		});
	});
	/** Make a new scene from this one, edits not yet saved included; this one stays as saved. */
	function copy() {
		if (!scene) return;
		copied = { from: scene.id, name, states: $state.snapshot(states) };
		void goto(`/settings/scenes/new?from=${encodeURIComponent(scene.id)}`);
	}
	const title = $derived(
		isNew ? (source ? `Copy of ${source.name}` : 'New scene') : (scene?.name ?? 'Scene')
	);
	$effect(() => heading.show(null, { href: '/settings/scenes', label: 'Scenes' }));

	// ---- how each device is drawn ----
	const ICONS: Record<string, Component> = {
		light: Lightbulb,
		switch: Power,
		plug: Power,
		media: Speaker,
		media_player: Speaker,
		speaker: Speaker,
		scene: Sparkles,
		thermostat: Thermometer,
		climate: Thermometer,
		cover: Blinds,
		shade: Blinds,
		lock: Lock,
		fan: Fan
	};
	const iconOf = (d: CoreDevice | undefined): Component => (d && ICONS[kindOf(d)]) || Cpu;
	/** The color an entry sets, to draw beside its words: a color, else how warm its white is. */
	function swatchOf(st: Record<string, unknown>): string | undefined {
		if (st.on === false) return undefined;
		for (const v of Object.values(st)) {
			if (isXy(v)) return xyCss(v);
		}
		for (const [k, v] of Object.entries(st)) {
			if (k === 'color_temp' && typeof v === 'number') {
				// 2000 K reads amber, 6500 K a cool white.
				const cool = Math.round(Math.min(1, Math.max(0, (v - 2000) / 4500)) * 100);
				return `color-mix(in srgb, #cfe2ff ${cool}%, #ffb46b)`;
			}
			if (/colou?r|rgb/.test(k)) {
				const rgb = rgbOf(v);
				if (rgb) return hexOf(rgb);
			}
		}
		return undefined;
	}
	/** A setting's name in words, when its device's schema doesn't list it. */
	const inWords = (attr: string) => {
		const w = attr.replace(/[_-]+/g, ' ').trim();
		return w.charAt(0).toUpperCase() + w.slice(1);
	};
	const plainValue = (v: unknown) =>
		v === true ? 'on' : v === false ? 'off' : typeof v === 'object' ? JSON.stringify(v) : String(v);

	// ---- the devices to choose from, by room ----
	let query = $state('');
	const candidates = $derived(
		Object.values(devices.byId)
			.filter(sceneable)
			.map((d) => ({ d, room: roomOf(d, rooms.list), name: displayName(d) }))
	);
	const shown = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const hits = candidates.filter(
			(c) => q === '' || `${c.name} ${c.room?.name ?? ''} ${kindOf(c.d)}`.toLowerCase().includes(q)
		);
		const by = new Map<string, typeof hits>();
		for (const c of hits) {
			const k = c.room?.name ?? 'No room';
			by.set(k, [...(by.get(k) ?? []), c]);
		}
		return [...by]
			.map(([room, list]) => ({ room, list: list.sort((a, b) => a.name.localeCompare(b.name)) }))
			.sort((a, b) =>
				a.room === 'No room' ? 1 : b.room === 'No room' ? -1 : a.room.localeCompare(b.room)
			);
	});
	const chosen = $derived(
		Object.keys(states)
			.map((did) => ({ id: did, d: devices.byId[did] }))
			.sort((a, b) => (a.d ? displayName(a.d) : a.id).localeCompare(b.d ? displayName(b.d) : b.id))
	);

	/** Out of the scene, by id: a device gone from homeCore too. */
	function takeOut(did: string) {
		const next = { ...states };
		delete next[did];
		states = next;
	}
	function toggle(d: CoreDevice) {
		const next = { ...states };
		if (next[d.device_id]) delete next[d.device_id];
		else next[d.device_id] = startOf(d);
		states = next;
	}
	/**
	 * How a device joins a scene. Most as they are now; one that plays
	 * something and has no on/off (a speaker) as a step that plays — its
	 * favorite or playlist to choose — since its volume and mute are rarely
	 * what a scene is for. Music and lights: lights set, a speaker playing.
	 */
	function startOf(d: CoreDevice): Record<string, unknown> {
		// Only with something listed to choose: an empty favorites list made
		// a step the scene couldn't be saved with.
		// A plugin's scene joins to be run.
		if (runsScene(d)) return structuredClone(RUN_SCENE);
		const plays = choiceSources(d).find((s) => s.options.length);
		const onOff = d.schema?.attributes?.on?.writable;
		return plays && !onOff ? { actions: [{ action: plays.action.id }] } : stateNow(d);
	}
	const put = (did: string, attr: string, value: unknown) => {
		const d = devices.byId[did];
		states = {
			...states,
			[did]: withSetting(states[did] ?? {}, attr, value, d ? settingsOf(d, Infinity) : [])
		};
	};
	/** Leave a setting as the device has it: the scene stops setting it. */
	function drop(did: string, attr: string) {
		const { [attr]: _, ...rest } = states[did] ?? {};
		states = { ...states, [did]: rest };
	}

	// Devices showing all their settings, not just the first few.
	let more = $state<Record<string, boolean>>({});

	// ---- an entry as steps, sent one after another ----
	const setSteps = (did: string, steps: unknown[]) =>
		(states = { ...states, [did]: { actions: steps } });
	function useSteps(c: { id: string; d?: CoreDevice }, on: boolean) {
		const st = states[c.id] ?? {};
		if (on === isSteps(st)) return;
		states = {
			...states,
			[c.id]: on ? asSteps(st) : c.d ? asSettings(st, c.d) : {}
		};
	}
	function moveStep(did: string, i: number, by: number) {
		const steps = [...stepsOf(states[did] ?? {})];
		const [s] = steps.splice(i, 1);
		steps.splice(i + by, 0, s);
		setSteps(did, steps);
	}

	function takeNow() {
		const next: typeof states = {};
		for (const did of Object.keys(states)) {
			const d = devices.byId[did];
			// Steps are what to do, not how it is: they stay.
			// Its first few settings, and any other it already sets, as they are now.
			const had = states[did]!;
			next[did] =
				d && !isSteps(had)
					? stateNow(
							d,
							settingsOf(d, Infinity).filter((s, i) => i < FIRST || s.attr in had)
						)
					: had;
		}
		states = next;
	}

	// ---- try, save, delete ----
	let note = $state<string | null>(null);
	let busy = $state(false);
	async function tryIt() {
		const why = unfinished(states, (did) => devices.byId[did], displayName);
		if (why) return void (note = why);
		busy = true;
		note = null;
		// As homeCore runs it: an entry's steps one after another. A device
		// that fails stops its own steps, not the others'.
		const failed: string[] = [];
		for (const [did, st] of Object.entries(states))
			for (const cmd of isSteps(st) ? stepsOf(st) : [st]) {
				const err = await deviceCall('PATCH', `/devices/${encodeURIComponent(did)}/state`, cmd);
				if (err) {
					const d = devices.byId[did];
					failed.push(`${d ? displayName(d) : did}: ${err}`);
					break;
				}
			}
		busy = false;
		note = failed.length ? `Not sent to ${failed.join('; ')}` : 'Sent to each device.';
	}
	const dirty = $derived(
		isNew
			? name.trim() !== '' || chosen.length > 0
			: !!scene && (name.trim() !== scene.name || differ(states, scene.states ?? {}))
	);
	const facts = $derived(
		[
			chosen.length === 0
				? 'No devices yet'
				: chosen.length === 1
					? 'Sets one device'
					: `Sets ${chosen.length} devices`,
			'anything not listed is left alone',
			dirty ? 'not saved' : ''
		]
			.filter(Boolean)
			.join(' · ')
	);
	async function save() {
		const why = unfinished(states, (did) => devices.byId[did], displayName);
		if (why) return void (note = why);
		busy = true;
		const body = { name: name.trim(), states: $state.snapshot(states) };
		if (isNew) {
			const res = await fetch('/api/v1/scenes', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			}).catch(() => null);
			busy = false;
			if (!res?.ok) return void (note = 'homeCore didn’t save it.');
			// Saved: back to the list, where it now is.
			void goto('/settings/scenes');
			return;
		}
		note = await deviceCall('PUT', `/scenes/${encodeURIComponent(id)}`, body);
		busy = false;
		if (note === null) void goto('/settings/scenes');
	}
	async function remove() {
		if (!scene) return;
		const yes = await ask({
			title: `Delete ${scene.name}?`,
			body: 'Automations that run it will fail to.',
			go: 'Delete',
			danger: true
		});
		if (!yes) return;
		const err = await deviceCall('DELETE', `/scenes/${encodeURIComponent(id)}`);
		if (err) return void (note = err);
		void goto('/settings/scenes');
	}
</script>

{#if !session.can('scenes:write')}
	<p class="plain">Scenes are for people who may change the house.</p>
{:else if isNew && from !== null && !source}
	<p class="plain">{scenes.list.length ? 'There is no such scene to copy.' : 'Loading…'}</p>
{:else if !isNew && !scene && loadedFor === null}
	<p class="plain">{scenes.list.length ? 'There is no such scene.' : 'Loading…'}</p>
{:else}
	<SettingsPage title={name.trim() || title} {facts}>
		{#snippet actions()}
			<button type="button" class="hc-btn" disabled={chosen.length === 0 || busy} onclick={tryIt}
				><Play size={15} aria-hidden="true" />Try it</button
			>
			<button
				type="button"
				class="hc-btn go"
				disabled={!dirty || name.trim() === '' || chosen.length === 0 || busy}
				onclick={save}>Save scene</button
			>
		{/snippet}

		{#if note}
			<div class="hc-notice" role="status"><span class="hc-notice-text">{note}</span></div>
		{/if}

		<section class="hc-panel">
			<div class="hc-panel-body top">
				<label class="hc-field name">
					<span class="hc-label">Name</span>
					<input class="hc-input" bind:value={name} placeholder="Movie night" />
				</label>
				<button type="button" class="hc-btn" disabled={chosen.length === 0} onclick={takeNow}
					>Set to how they are now</button
				>
			</div>
		</section>

		<div class="cols">
			<section class="hc-panel pool" aria-label="Add devices">
				<div class="hc-panel-head"><h2 class="hc-eyebrow">Add devices</h2></div>
				<div class="hc-panel-body poolbody">
					<label class="search">
						<Search size={16} aria-hidden="true" />
						<input
							type="search"
							bind:value={query}
							placeholder="Find a device"
							aria-label="Find a device to add"
						/>
					</label>
					{#each shown as g (g.room)}
						<p class="hc-eyebrow room">{g.room}</p>
						{#each g.list as c (c.d.device_id)}
							<label class="pick">
								<input
									type="checkbox"
									checked={!!states[c.d.device_id]}
									onchange={() => toggle(c.d)}
								/>
								<span class="pname">{c.name}</span>
								<span class="hc-small">{kindLabel(kindOf(c.d))}</span>
							</label>
						{/each}
					{/each}
					{#if shown.length === 0}<p class="hc-small">No device matches.</p>{/if}
				</div>
			</section>

			<section class="sets" aria-label="What the scene sets">
				{#if chosen.length === 0}
					<div class="hc-panel">
						<div class="hc-empty">
							<strong>Nothing in the scene yet</strong>
							Choose devices from the list. Running the scene sets each one; anything not listed is left
							alone.
						</div>
					</div>
				{/if}
				{#each chosen as c (c.id)}
					{@const st = states[c.id] ?? {}}
					{@const all = c.d ? settingsOf(c.d, Infinity) : []}
					{@const settings = shownSettings(all, st, !!more[c.id])}
					{@const others = othersIn(st, all)}
					{@const steps = isSteps(st)}
					{@const Icon = iconOf(c.d)}
					{@const sw = swatchOf(st)}
					{@const dn = c.d ? displayName(c.d) : 'A device that is gone'}
					<div class="hc-panel dev">
						<div class="dhead">
							<span class="hc-item-icon" aria-hidden="true"><Icon size={16} /></span>
							<span class="dname">
								<strong>{dn}</strong>
								<span class="hc-small">
									{#if !c.d}
										It was <code>{c.id}</code>
									{:else}
										{roomOf(c.d, rooms.list)?.name ?? 'No room'} ·
										{#if runsScene(c.d)}a scene from {pluginLabel(c.d.plugin_id ?? '')}{:else}now
											{describeState(stateNow(c.d), all)}{/if}
									{/if}
								</span>
							</span>
							{#if c.d && !runsScene(c.d)}
								<span class="sets-to">
									{#if sw}<i class="dot" style:background={sw} aria-hidden="true"></i>{/if}
									<span class="hc-state" class:on={st.on !== false} class:off={st.on === false}
										>Set {describeState(st, all)}</span
									>
								</span>
							{/if}
							<button
								type="button"
								class="hc-btn icon quiet"
								aria-label={`Take ${dn} out of the scene`}
								onclick={() => takeOut(c.id)}><X size={16} /></button
							>
						</div>
						{#if c.d && !runsScene(c.d) && commandsOf(c.d).length}
							<div
								class="hc-seg how"
								role="radiogroup"
								aria-label={`How the scene sets ${displayName(c.d)}`}
							>
								<button
									type="button"
									role="radio"
									aria-checked={!steps}
									onclick={() => useSteps(c, false)}>Set it</button
								>
								<button
									type="button"
									role="radio"
									aria-checked={steps}
									onclick={() => useSteps(c, true)}>Steps, in order</button
								>
							</div>
						{/if}
						{#if !c.d}
							<p class="hc-small">
								This device is gone from homeCore. Take it out, or bring it back.
							</p>
						{:else if runsScene(c.d)}
							<p class="hc-small">Runs this scene, as its plugin has it set.</p>
						{:else if steps}
							{@const list = stepsOf(st)}
							<p class="hc-small">
								Each is sent when the one before has gone, for a speaker to join a group before it
								plays, say.
							</p>
							<ol class="steps">
								{#each list as step, i (i)}
									<li>
										<div class="step">
											<StateEdit
												deviceId={c.id}
												device={c.d}
												value={step}
												label={`Step ${i + 1}`}
												onchange={(v) =>
													setSteps(
														c.id,
														list.map((x, j) => (j === i ? v : x))
													)}
											/>
										</div>
										<div class="order">
											<button
												type="button"
												class="hc-btn icon quiet"
												aria-label={`Move step ${i + 1} up`}
												disabled={i === 0}
												onclick={() => moveStep(c.id, i, -1)}><ChevronUp size={16} /></button
											>
											<button
												type="button"
												class="hc-btn icon quiet"
												aria-label={`Move step ${i + 1} down`}
												disabled={i === list.length - 1}
												onclick={() => moveStep(c.id, i, 1)}><ChevronDown size={16} /></button
											>
											<button
												type="button"
												class="hc-btn icon quiet"
												aria-label={`Remove step ${i + 1}`}
												onclick={() =>
													setSteps(
														c.id,
														list.filter((_, j) => j !== i)
													)}><X size={16} /></button
											>
										</div>
									</li>
								{/each}
							</ol>
							{#if list.length === 0}<p class="hc-small">No steps yet: it does nothing.</p>{/if}
							<button
								type="button"
								class="hc-btn small add"
								onclick={() => setSteps(c.id, [...list, undefined])}
								><Plus size={14} aria-hidden="true" />Add a step</button
							>
						{:else}
							<div class="controls">
								{#each settings as s (s.attr)}
									{#if s.kind === 'bool'}
										{#if s.attr !== 'on'}<span class="blabel">{s.label}</span>{/if}
										<div class="hc-seg" role="radiogroup" aria-label={s.label}>
											<button
												type="button"
												role="radio"
												aria-checked={st[s.attr] === true}
												onclick={() => put(c.id, s.attr, true)}>On</button
											>
											<button
												type="button"
												role="radio"
												aria-checked={st[s.attr] === false}
												onclick={() => put(c.id, s.attr, false)}>Off</button
											>
										</div>
										{#if s.attr !== 'on' && s.attr in st}<button
												type="button"
												class="hc-btn small quiet leave"
												aria-label={`Leave ${s.label} as it is`}
												onclick={() => drop(c.id, s.attr)}>Leave</button
											>{/if}
									{:else if s.kind === 'range'}
										<!-- In the person's units, kept in the schema's: 70 °F set as 21.111 °C. -->
										{@const r = shownRange(s, s.unit)}
										<label class="range">
											<span>{s.label}</span>
											<input
												type="range"
												min={r.min}
												max={r.max}
												step={r.step}
												value={toShown(
													Number(st[s.attr] ?? c.d.attributes[s.attr] ?? s.max),
													s.unit
												)}
												disabled={st.on === false}
												oninput={(e) =>
													put(c.id, s.attr, fromShown(Number(e.currentTarget.value), s.unit))}
											/>
											<span class="val"
												>{st.on === false
													? 'Off'
													: st[s.attr] === undefined
														? 'Left'
														: valueText(s, st[s.attr])}</span
											>
										</label>
										{#if st[s.attr] !== undefined && st.on !== false}
											<button
												type="button"
												class="hc-btn small quiet leave"
												aria-label={`Leave ${s.label} as it is`}
												onclick={() => drop(c.id, s.attr)}>Leave</button
											>
										{/if}
									{:else if s.kind === 'colour'}
										{@const v = st[s.attr]}
										<div class="range colour">
											<span>{s.label}</span>
											<div class="swatches" role="group" aria-label={s.label}>
												{#if isXy(v) && !swatchName(v)}
													<button
														type="button"
														class="swatch"
														style:background={xyCss(v)}
														aria-label="As it was taken"
														aria-pressed="true"
														disabled={st.on === false}
													></button>
												{/if}
												{#each SWATCHES as [label, css, xy] (label)}
													<button
														type="button"
														class="swatch"
														style:background={css}
														aria-label={label}
														aria-pressed={isXy(v) && near(v, xy)}
														disabled={st.on === false}
														onclick={() => put(c.id, s.attr, xy)}
													></button>
												{/each}
											</div>
											<span class="val"
												>{st.on === false
													? 'Off'
													: v === undefined
														? 'Left'
														: (swatchName(v) ?? 'As taken')}</span
											>
										</div>
										{#if v !== undefined && st.on !== false}
											<button
												type="button"
												class="hc-btn small quiet leave"
												aria-label={`Leave ${s.label} as it is`}
												onclick={() => drop(c.id, s.attr)}>Leave</button
											>
										{/if}
									{:else if s.kind === 'rgb'}
										{@const v = st[s.attr] ?? c.d.attributes[s.attr]}
										{@const rgb = rgbOf(v)}
										<label class="range">
											<span>{s.label}</span>
											<input
												type="color"
												value={rgb ? hexOf(rgb) : '#ffffff'}
												disabled={st.on === false}
												onchange={(e) =>
													put(
														c.id,
														s.attr,
														rgbValue(e.currentTarget.value, Array.isArray(v) ? 'array' : 'object')
													)}
											/>
											<span class="val"
												>{st.on === false ? 'Off' : st[s.attr] === undefined ? 'Left' : 'Set'}</span
											>
										</label>
										{#if st[s.attr] !== undefined && st.on !== false}
											<button
												type="button"
												class="hc-btn small quiet leave"
												aria-label={`Leave ${s.label} as it is`}
												onclick={() => drop(c.id, s.attr)}>Leave</button
											>
										{/if}
									{:else if s.kind === 'enum'}
										<label class="range">
											<span>{s.label}</span>
											<select
												class="hc-select"
												value={String(st[s.attr] ?? '')}
												disabled={st.on === false}
												onchange={(e) =>
													e.currentTarget.value === ''
														? drop(c.id, s.attr)
														: put(c.id, s.attr, e.currentTarget.value)}
											>
												<option value="">Leave as it is</option>
												{#each s.options ?? [] as o (o.value)}<option value={o.value}
														>{o.label}</option
													>{/each}
											</select>
										</label>
									{/if}
								{/each}
							</div>
							{#each others as [attr, v] (attr)}
								<p class="other">
									Also sets {inWords(attr)} to {plainValue(v)}
									<button type="button" class="hc-btn small quiet" onclick={() => drop(c.id, attr)}
										>Stop setting it</button
									>
								</p>
							{/each}
							{#if all.length > settings.length || more[c.id]}
								<button
									type="button"
									class="hc-btn small quiet morebtn"
									aria-expanded={!!more[c.id]}
									onclick={() => (more = { ...more, [c.id]: !more[c.id] })}
									>{more[c.id]
										? 'Fewer settings'
										: `More settings (${all.length - settings.length})`}</button
								>
							{/if}
						{/if}
					</div>
				{/each}
			</section>
		</div>
		{#if scene}
			<section class="hc-panel">
				<div class="hc-panel-head"><h2 class="hc-eyebrow">Upkeep</h2></div>
				<div class="hc-panel-body foot">
					<span class="hc-small grow"
						>Copy makes a new scene from this one, edits not yet saved included. Deleting it leaves
						automations that run it with nothing to run.</span
					>
					<button type="button" class="hc-btn" disabled={busy} onclick={copy}>Copy</button>
					<button type="button" class="hc-btn danger" onclick={remove}>Delete</button>
				</div>
			</section>
		{/if}
	</SettingsPage>
{/if}

<style>
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-3);
	}
	.name {
		flex: 1 1 260px;
		max-width: 480px;
	}
	.cols {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	@media (min-width: 900px) {
		.cols {
			display: grid;
			grid-template-columns: minmax(240px, 320px) minmax(0, 1fr);
			align-items: start;
			gap: var(--space-5);
		}
		.pool {
			position: sticky;
			top: 84px;
			max-height: calc(100dvh - 120px);
			overflow: auto;
		}
	}
	.poolbody {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.sets {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}
	.search {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		height: var(--control);
		padding: 0 var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink-muted);
	}
	.search:focus-within {
		border-color: var(--accent);
	}
	.search input {
		flex: 1;
		min-width: 0;
		border: none;
		background: none;
		outline: none;
		color: var(--ink);
		font: inherit;
		font-size: var(--text-note);
	}
	.room {
		margin-top: var(--space-2);
	}
	.pick {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-s);
	}
	.pick input {
		accent-color: var(--accent);
	}
	.pname {
		flex: 1;
		min-width: 0;
		font-size: var(--text-body);
	}
	.dev {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
	}
	.dev p {
		margin: 0;
	}
	.dhead {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}
	.dname {
		flex: 1 1 180px;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.sets-to {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
	}
	.dot {
		flex: none;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 1px solid var(--line-strong);
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}
	.range {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex: 1 1 240px;
		min-width: 0;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.range input {
		flex: 1;
		min-width: 0;
		accent-color: var(--accent);
	}
	.range input[type='color'] {
		flex: 0 0 48px;
		height: var(--control-s);
		padding: 0;
		border: 1px solid var(--line);
		border-radius: var(--r-s);
		background: none;
	}
	.swatches {
		flex: 1;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.swatch {
		width: 28px;
		height: 28px;
		padding: 0;
		border-radius: 50%;
		border: 2px solid var(--line);
		cursor: pointer;
	}
	.swatch[aria-pressed='true'] {
		outline: 2px solid var(--ink);
		outline-offset: 2px;
	}
	.swatch:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.val {
		min-width: 52px;
		text-align: right;
		font-family: var(--font-num);
		color: var(--ink);
	}
	.blabel {
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.how,
	.add,
	.morebtn {
		align-self: flex-start;
	}
	.other {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.steps {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.steps li {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-2);
		padding: var(--space-2);
		border-radius: var(--r-m);
		background: var(--surface-2);
	}
	.step {
		flex: 1 1 220px;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		min-width: 0;
	}
	.order {
		display: flex;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}
	.grow {
		flex: 1 1 240px;
	}
	.plain {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
</style>
