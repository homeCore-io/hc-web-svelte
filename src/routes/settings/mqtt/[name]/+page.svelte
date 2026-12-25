<!--
	One ecosystem's devices (Devices over MQTT, screen 2): each device it takes
	in, what it reports and what it is. Its ecosystem's suggestions taken all at
	once, a type given to several, or one device opened to say what it is.
	Every change is written to the profile and applies at once.
-->
<script lang="ts">
	import { whileShown } from '#lib/refresh.js';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { wide } from '#lib/wide.svelte.js';
	import { agoOf } from '#lib/when.js';
	import TypeSheet from '#lib/components/mqtt/TypeSheet.svelte';
	import EcoTabs from '#lib/components/mqtt/EcoTabs.svelte';
	import { goto } from '$app/navigation';
	import { ask } from '#lib/confirm.svelte.js';
	import {
		ecosystemName,
		loadProfile,
		loadTypes,
		readingsLine,
		setDevices,
		turnOff,
		suggestionChanges,
		typeLabel,
		untypedOf,
		type DeviceChange,
		type DeviceType,
		type ProfileDevice,
		type ProfileStatus
	} from '#lib/mqttDevices.js';

	const name = $derived(page.params.name ?? '');
	const label = $derived(ecosystemName(name));
	$effect(() => heading.show(null, { href: '/settings/mqtt', label: 'Devices over MQTT' }));

	let profile = $state<ProfileStatus | null>(null);
	let devices = $state<ProfileDevice[]>([]);
	let types = $state<DeviceType[]>([]);
	let failed = $state<string | null>(null);
	let note = $state<string | null>(null);
	let busy = $state(false);
	let onlyUntyped = $state(false);
	/** On a phone, the list's rows are ticked rather than opened. */
	let selecting = $state(false);
	let query = $state('');
	let picked = $state<Record<string, boolean>>({});
	let bulkType = $state('');
	let open = $state<ProfileDevice | null>(null);
	let openedAsked = false;

	/** Why the last refresh failed, while what came before stays shown. */
	let stale = $state<string | null>(null);
	async function load() {
		const asking = name;
		const r = await loadProfile(asking);
		// Another ecosystem opened meanwhile: this answer is for the last one.
		if (asking !== name) return;
		if (!r.ok) {
			if (profile) stale = r.error;
			else failed = r.error;
			return;
		}
		failed = stale = null;
		profile = r.data.profile;
		devices = r.data.devices;
		// Arrived from a device's own page: open its sheet, once.
		const asked = page.url.searchParams.get('device');
		if (asked && !openedAsked) {
			openedAsked = true;
			open = devices.find((d) => d.device_id === asked) ?? null;
		}
	}
	// Each ecosystem from the start: the page stays mounted from one to another.
	$effect(() => {
		void name;
		untrack(() => {
			profile = null;
			devices = [];
			picked = {};
			open = null;
			note = failed = stale = null;
			void load();
		});
	});
	onMount(() => {
		void loadTypes().then((r) => {
			if (r.ok) types = r.data.types;
			else note = `The device types didn’t load, so there are none to choose: ${r.error}`;
		});
		return whileShown(load, 20_000);
	});

	const counted = $derived(untypedOf(devices));
	const shown = $derived(
		(onlyUntyped ? counted.untyped : devices).filter((d) => {
			const q = query.trim().toLowerCase();
			return !q || d.name.toLowerCase().includes(q) || d.device_id.toLowerCase().includes(q);
		})
	);
	// Only rows shown count: those a search hides are left as they are.
	const chosen = $derived(shown.filter((d) => picked[d.device_id]));
	const allOn = $derived(shown.length > 0 && shown.every((d) => picked[d.device_id]));
	const sortedTypes = $derived([...types].sort((a, b) => a.name.localeCompare(b.name)));

	async function change(changes: DeviceChange[], done: string): Promise<string | null> {
		busy = true;
		const r = await setDevices(name, changes);
		busy = false;
		if (!r.ok) return r.error;
		note = done;
		await load();
		return null;
	}

	async function useSuggestions() {
		const changes = suggestionChanges(devices);
		const n = changes.length;
		const error = await change(
			changes,
			n === 1 ? 'One device now has its type.' : `${n} devices now have their types.`
		);
		if (error) note = error;
	}

	async function setBulk() {
		if (!bulkType) return;
		const changes = chosen.map((d) => ({
			device_id: d.device_id,
			device_type: bulkType,
			name: d.configured?.name ?? null
		}));
		const error = await change(
			changes,
			`${changes.length === 1 ? 'One device now has' : `${changes.length} devices now have`} the type ${typeLabel(bulkType)}.`
		);
		if (error) note = error;
		else {
			picked = {};
			bulkType = '';
		}
	}

	async function off() {
		if (!profile) return;
		const yes = await ask({
			title: `Turn ${label} off?`,
			body: `Its devices stay, and stop being updated until it's on again. Its profile is kept as it is, changes and all.`,
			go: 'Turn off'
		});
		if (!yes) return;
		busy = true;
		const r = await turnOff(profile.file);
		busy = false;
		if (!r.ok) return void (note = r.error);
		void goto('/settings/mqtt');
	}

	const facts = $derived(
		profile
			? [
					devices.length === 1 ? 'One device' : `${devices.length} devices`,
					counted.untyped.length > 0
						? counted.untyped.length === 1
							? 'one needs a type'
							: `${counted.untyped.length} need a type`
						: '',
					profile.shipped ? 'comes with homeCore' : 'yours',
					profile.file
				]
					.filter(Boolean)
					.join(' · ')
			: undefined
	);

	function toggleAll() {
		const next = { ...picked };
		for (const d of shown) next[d.device_id] = !allOn;
		picked = next;
	}
</script>

{#if !session.isAdmin}
	<p class="quiet">Devices over MQTT are for the house’s admins.</p>
{:else}
	<SettingsPage title={label} state={profile ? { kind: 'good', word: 'On' } : undefined} {facts}>
		{#snippet actions()}
			{#if profile}
				<button type="button" class="hc-btn" disabled={busy} onclick={off}>Turn off</button>
			{/if}
		{/snippet}
		{#if failed}
			<div class="hc-notice bad" role="alert">
				<CircleAlert size={18} aria-hidden="true" /><span class="hc-notice-text">{failed}</span>
				<a class="hc-btn small" href="/settings/mqtt">All ecosystems</a>
			</div>
		{:else if !profile}
			<p class="quiet" role="status">Loading…</p>
		{:else}
			<EcoTabs {name} file={profile.file} current="devices" />
			{#if note}
				<div class="hc-notice" role="status"><span class="hc-notice-text">{note}</span></div>
			{/if}
			{#if stale}
				<div class="hc-notice" role="status">
					<TriangleAlert size={18} aria-hidden="true" /><span class="hc-notice-text"
						>Not up to date: {stale}</span
					>
				</div>
			{/if}

			{#if counted.suggested.length > 0}
				<div class="hc-notice" role="status">
					<Sparkles size={20} aria-hidden="true" />
					<span class="hc-notice-text">
						{label} says what {counted.suggested.length === 1
							? 'one of them is'
							: `${counted.suggested.length} of them are`}
						<span class="hc-small"
							>From the device list it publishes. Check them below, then use them all at once.</span
						>
					</span>
					<button type="button" class="hc-btn go" disabled={busy} onclick={useSuggestions}
						>Use {counted.suggested.length === 1
							? 'the suggestion'
							: `${counted.suggested.length} suggestions`}</button
					>
				</div>
			{/if}

			<div class="hc-toolbar">
				<label class="search">
					<Search size={18} aria-hidden="true" />
					<input
						type="search"
						bind:value={query}
						placeholder="Name or ID"
						aria-label="Find a device"
					/>
				</label>
				<div class="chips" role="group" aria-label="Show">
					<button
						type="button"
						class="hc-chip"
						class:on={!onlyUntyped}
						aria-pressed={!onlyUntyped}
						onclick={() => (onlyUntyped = false)}
						>All <span class="n">{devices.length}</span></button
					>
					{#if counted.untyped.length > 0 || onlyUntyped}
						<button
							type="button"
							class="hc-chip"
							class:on={onlyUntyped}
							aria-pressed={onlyUntyped}
							onclick={() => (onlyUntyped = true)}
							>Need a type <span class="n">{counted.untyped.length}</span></button
						>
					{/if}
				</div>
				<span class="grow"></span>
				{#if !wide.current && devices.length > 1}
					<button
						type="button"
						class="hc-btn small"
						aria-pressed={selecting}
						onclick={() => {
							selecting = !selecting;
							if (!selecting) picked = {};
						}}>{selecting ? 'Done selecting' : 'Select several'}</button
					>
				{/if}
			</div>

			{#if chosen.length > 0}
				<div class="bulk" role="region" aria-label="Selected devices">
					<strong>{chosen.length} selected</strong>
					<label
						>Type
						<select class="hc-select" bind:value={bulkType}>
							<option value="">Choose a type</option>
							{#each sortedTypes as t (t.name)}<option value={t.name}>{typeLabel(t.name)}</option
								>{/each}
						</select>
					</label>
					<button type="button" class="hc-btn go" disabled={!bulkType || busy} onclick={setBulk}
						>Set type</button
					>
					<button
						type="button"
						class="hc-btn icon quiet"
						aria-label="Clear selection"
						onclick={() => (picked = {})}><X size={18} aria-hidden="true" /></button
					>
				</div>
			{/if}

			<section class="hc-panel">
				{#if devices.length === 0}
					<div class="hc-empty">
						<strong>No device yet</strong>
						Each appears the first time it reports on the broker.
					</div>
				{:else if shown.length === 0}
					<div class="hc-empty">
						<strong>No device matches</strong>
						<button
							type="button"
							class="hc-btn small"
							onclick={() => {
								query = '';
								onlyUntyped = false;
							}}>Show them all</button
						>
					</div>
				{:else if wide.current}
					<div class="scroll">
						<table class="hc-data" data-wide-only>
							<thead>
								<tr>
									<th scope="col" class="pick"
										><input
											type="checkbox"
											aria-label="Select all shown"
											checked={allOn}
											onchange={toggleAll}
										/></th
									>
									<th scope="col">Device</th>
									<th scope="col">What it reports</th>
									<th scope="col">Type</th>
									<th scope="col">Heard</th>
								</tr>
							</thead>
							<tbody>
								{#each shown as d (d.device_id)}
									<tr class:picked={picked[d.device_id]}>
										<td class="pick"
											><input
												type="checkbox"
												aria-label={`Select ${d.name}`}
												checked={!!picked[d.device_id]}
												onchange={() =>
													(picked = { ...picked, [d.device_id]: !picked[d.device_id] })}
											/></td
										>
										<td
											><button type="button" class="name" onclick={() => (open = d)}
												>{d.name}</button
											>
											{#if d.name !== d.device_id}<span class="id">{d.device_id}</span>{/if}</td
										>
										<td class="muted">{readingsLine(d.readings) || 'Nothing yet'}</td>
										<td>
											{#if d.device_type}<span class="hc-state good"
													>{typeLabel(d.device_type)}</span
												>{:else if d.suggestion}<span class="hc-state on"
													>Suggested: {typeLabel(d.suggestion)}</span
												>{:else}<button
													type="button"
													class="needs hc-state bad"
													onclick={() => (open = d)}>Needs a type</button
												>{/if}
										</td>
										<td
											>{#if d.available}<span class="muted">{agoOf(d.last_seen)}</span>{:else}<span
													class="hc-state bad">Offline</span
												>{/if}</td
										>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{:else}
					<ul class="hc-list">
						{#each shown as d (d.device_id)}
							<li>
								{#if selecting}
									<label class="hc-item tick">
										<input
											type="checkbox"
											checked={!!picked[d.device_id]}
											onchange={() => (picked = { ...picked, [d.device_id]: !picked[d.device_id] })}
										/>
										<span class="hc-item-body">
											{d.name}
											<span class="hc-small" class:bad={!d.device_type}
												>{d.device_type ? typeLabel(d.device_type) : 'Needs a type'}</span
											>
										</span>
									</label>
								{:else}
									<button type="button" class="hc-item row" onclick={() => (open = d)}>
										<span class="hc-item-body">
											{d.name}
											<span class="hc-small" class:bad={!d.device_type && !d.suggestion}
												>{d.device_type
													? typeLabel(d.device_type)
													: d.suggestion
														? `Suggested: ${typeLabel(d.suggestion)}`
														: 'Needs a type'}</span
											>
										</span>
										<ChevronRight size={18} aria-hidden="true" />
									</button>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</section>
			<p class="hc-small">
				A type gives a device its controls in the app. Changes apply at once and are kept in the
				profile; a name given in the app still wins.
			</p>
		{/if}
	</SettingsPage>
{/if}

{#if open}
	<TypeSheet
		device={open}
		ecosystem={label}
		{types}
		save={(c) => change([c], `${c.name ?? open?.name ?? 'The device'} saved.`)}
		close={() => (open = null)}
	/>
{/if}

<style>
	.quiet {
		margin: 0;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.hc-notice-text .hc-small {
		display: block;
		font-weight: 500;
	}
	.search {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex: 1 1 220px;
		max-width: 320px;
		height: var(--control);
		padding: 0 var(--space-3);
		border-radius: var(--r-m);
		background: var(--surface);
		border: 1px solid var(--line);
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
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.bulk {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--r-l);
		border: 1px solid var(--line-strong);
		background: var(--surface-2);
	}
	.bulk strong {
		flex: 1 1 auto;
	}
	.bulk label {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.scroll {
		overflow-x: auto;
	}
	.pick {
		width: 32px;
	}
	tr.picked td {
		background: var(--nav-on);
	}
	.name {
		padding: 0;
		border: none;
		background: none;
		color: var(--ink);
		font: inherit;
		font-weight: 600;
		text-align: left;
		cursor: pointer;
	}
	.name:hover {
		text-decoration: underline;
	}
	.id {
		display: block;
		font-family: var(--font-num);
		font-size: 12px;
		color: var(--ink-muted);
		overflow-wrap: anywhere;
	}
	.muted {
		color: var(--ink-muted);
	}
	.needs {
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		cursor: pointer;
	}
	.hc-list li + li > .hc-item {
		border-top: 1px solid var(--card-line);
	}
	.hc-item-body {
		display: flex;
		flex-direction: column;
	}
	.row {
		width: 100%;
		border-left: 0;
		border-right: 0;
		border-bottom: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		text-align: left;
		flex-wrap: nowrap;
	}
	.tick {
		flex-wrap: nowrap;
		cursor: pointer;
	}
	.tick input {
		width: 20px;
		height: 20px;
		accent-color: var(--accent);
	}
	.hc-small.bad {
		color: var(--state-bad-ink);
	}
</style>
