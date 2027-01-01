<!--
	One device, for an admin (A1): its name and room, the console tab it
	shows on in its room and whether it counts for security (both for the
	whole household), its name in rules, what
	it reports and its history, where it is used, its id, plugin and hub
	(`DeviceAbout`), and deleting it.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { liveRules } from '#lib/rules.svelte.js';
	import { repointAll } from '#lib/ruleAdmin.js';
	import { core } from '#lib/core.svelte.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { devices } from '#lib/devices.svelte.js';
	import { displayName } from '#lib/devices.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { scenes } from '#lib/scenes.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { SYMBOLS, cardFor, kindOf } from '#lib/card.js';
	import { isSystemDevice, roomOf, SYSTEM_PLACE } from '#lib/summary.js';
	import { kindLabel, pluginLabel, seenText } from '#lib/inventory.js';
	import { chartable, readingsOf, usesOf } from '#lib/deviceView.js';
	import type { RuleRef } from '#lib/uses.js';
	import { alertRules as loadAlertRules } from '#lib/admin.js';
	import type { AlertRule } from '#lib/alerts.js';
	import { deleteDevices, patchDevice } from '#lib/deviceAdmin.js';
	import {
		REPLACE_HELP,
		REPLACE_SINCE,
		cleanedLines,
		deleteLists,
		deleteOne,
		mayStillBeOn,
		stillOnQuestion,
		turnedOffLine,
		loadUses,
		pluginUseGroups,
		useGroups,
		type DeviceUses
	} from '#lib/deviceReplace.js';
	import { isModeId } from '#lib/coreIds.js';
	import ReplaceFlow from '#lib/components/admin/ReplaceFlow.svelte';
	import Chart from '#lib/components/Chart.svelte';
	import SaveBar from '#lib/components/admin/SaveBar.svelte';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import DeviceAbout from '#lib/components/DeviceAbout.svelte';
	import { household } from '#lib/household.svelte.js';
	import { devicesIn, TABS, tabChoicesOf, type TabId } from '#lib/console/room.js';
	import { guards } from '#lib/security.js';
	import { choiceFor, ownTab } from '#lib/console/placing.js';
	import { setDeviceTab } from '#lib/console/tabChoice.js';
	import { ecosystemName, loadDeviceEcosystem } from '#lib/mqttDevices.js';
	import { rotations } from '#lib/rotations.svelte.js';
	import { rotatable } from '#lib/rotations.js';
	import { historyKept } from '#lib/historyKept.svelte.js';
	import { canGoEarlier } from '#lib/historyKept.js';

	const id = $derived(page.params.id ?? '');
	const device = $derived(devices.byId[id]);
	const card = $derived(device ? cardFor(device, clock.now) : null);
	const room = $derived(device ? roomOf(device, rooms.list) : undefined);
	// One of homeCore's own that has no room by nature (a mode).
	const system = $derived(device ? isSystemDevice(device) : false);
	const name = $derived(device ? displayName(device) : id);
	const fromPlugin = $derived(!!device && !device.plugin_id?.startsWith('core.'));

	// The ecosystem a device over MQTT comes in through (homeCore 0.1.126), for
	// saying what it is there: an admin's, and only for a device no plugin owns.
	// Asked once per device, not on each report it makes: `device` is a new
	// object with every state change, so the effect follows only these two.
	let ecosystem = $state<{ profile: string } | null>(null);
	const deviceId = $derived(device?.device_id ?? null);
	const pluginId = $derived(device?.plugin_id ?? '');
	$effect(() => {
		ecosystem = null;
		const which = deviceId;
		const pid = pluginId;
		if (!session.isAdmin || !which || pid.startsWith('plugin.') || pid.startsWith('core.')) return;
		let gone = false;
		void loadDeviceEcosystem(which).then((r) => {
			if (r.ok && !gone) ecosystem = r.data;
		});
		return () => (gone = true);
	});

	// The rotations made for it, and the way to make one (homeCore 0.1.130).
	$effect(() => {
		if (session.can('automations:read')) void rotations.load();
	});
	const itsRotations = $derived(
		deviceId ? rotations.list.filter((r) => r.device_id === deviceId) : []
	);
	const mayRotate = $derived(
		!!device && session.can('automations:write') && rotations.loaded && rotatable(device)
	);

	// Back to where it was opened from: a plugin's devices, a room, or Devices.
	const back = $derived.by(() => {
		const from = page.url.searchParams.get('from') ?? '';
		if (from.startsWith('plugin:')) {
			const pid = from.slice(7);
			return {
				href: `/settings/plugins/${encodeURIComponent(pid)}?tab=devices`,
				label: pluginLabel(pid)
			};
		}
		if (from.startsWith('room:')) {
			const rid = from.slice(5);
			const r = rooms.list.find((x) => x.id === rid);
			if (r) return { href: `/settings/rooms?r=${encodeURIComponent(rid)}`, label: r.name };
		}
		return { href: '/settings/devices', label: 'Devices' };
	});
	$effect(() => heading.show(null, back));
	// The head's own line: online or not with what it's doing, then what and where it is.
	const pageState = $derived(
		!device
			? undefined
			: !device.available
				? { kind: 'bad' as const, word: 'Offline' }
				: card?.alarm
					? { kind: 'bad' as const, word: card.alarm[0]!.toUpperCase() + card.alarm.slice(1) }
					: { kind: 'good' as const, word: 'Online' }
	);
	const facts = $derived(
		device
			? [
					kindLabel(card?.kind ?? ''),
					room?.name ?? (system ? SYSTEM_PLACE : 'No room'),
					pluginLabel(device.plugin_id),
					`heard ${seenText(device, clock.now)}`
				]
					.filter(Boolean)
					.join(' · ')
			: undefined
	);
	// A reading that names a device — a speaker's group leader — says its name.
	const nameOf = (x: string) => {
		const d = devices.byId[x];
		return d ? displayName(d) : undefined;
	};

	const rules: RuleRef[] = $derived(liveRules.list);
	let alertRules = $state<AlertRule[]>([]);
	onMount(async () => {
		liveRules.start();
		alertRules = (await loadAlertRules()) ?? [];
	});
	const uses = $derived(device ? usesOf(device, rules, scenes.list, alertRules) : null);

	// ---- what uses it, as homeCore itself lists it (homeCore 0.3.28) ----
	const fromCore = $derived(core.since(REPLACE_SINCE) && session.can('automations:read'));
	let coreUses = $state<DeviceUses | null>(null);
	let usesTrouble = $state<string | null>(null);
	async function readUses() {
		const which = id;
		const res = await loadUses(which);
		if (which !== id) return;
		if (res.ok) {
			coreUses = res.data;
			usesTrouble = null;
		} else usesTrouble = res.error;
	}
	$effect(() => {
		coreUses = null;
		usesTrouble = null;
		if (fromCore && id) void readUses();
	});
	const useList = $derived(
		coreUses ? [...useGroups(coreUses), ...pluginUseGroups(coreUses.plugins)] : []
	);
	const mayReplace = $derived(
		core.since(REPLACE_SINCE) &&
			session.can('devices:write') &&
			session.can('automations:write') &&
			session.can('scenes:write')
	);

	// ---- another device in its place, in every rule (homeCore 0.1.82) ----
	let instead = $state('');
	let insteadNote = $state<string | null>(null);
	const others = $derived(
		Object.values(devices.byId)
			.filter((d) => d.device_id !== id)
			.sort((a, b) => displayName(a).localeCompare(displayName(b)))
	);
	async function useInstead() {
		const to = devices.byId[instead];
		if (!device || !to || !uses) return;
		const n = uses.rules.length;
		const yes = await ask({
			title: `Use ${displayName(to)} in ${n === 1 ? 'its automation' : `its ${n} automations`}?`,
			body: `Every place ${n === 1 ? 'it names' : 'they name'} ${displayName(device)} will name ${displayName(to)}. ${displayName(device)} itself stays as it is.`,
			go: 'Change them'
		});
		if (!yes) return;
		const res = await repointAll(id, to.device_id);
		insteadNote = res.ok
			? `${res.data.changed.length === 1 ? 'One automation now names' : `${res.data.changed.length} automations now name`} ${displayName(to)}.`
			: res.error;
		if (res.ok) {
			instead = '';
			await liveRules.load();
		}
	}

	// ---- name and room, saved together ----
	let draftName = $state<string | null>(null);
	let draftRoom = $state<string | null>(null);
	const roomId = $derived(draftRoom ?? room?.id ?? '');
	const changed = $derived(
		(draftName !== null && draftName.trim() !== name) ||
			(draftRoom !== null && draftRoom !== (room?.id ?? ''))
	);
	let saving = $state(false);
	let trouble = $state<string | null>(null);
	async function save() {
		const body: Record<string, unknown> = {};
		if (draftName !== null && draftName.trim() !== name) body.name = draftName.trim() || null;
		if (draftRoom !== null) body.area = rooms.list.find((r) => r.id === draftRoom)?.name ?? null;
		saving = true;
		trouble = await patchDevice(id, body);
		saving = false;
		if (!trouble) draftName = draftRoom = null;
	}
	const discard = () => (draftName = draftRoom = null);

	// ---- the console tab it shows on, as the console's "⋯" sets it ----
	const choices = $derived(tabChoicesOf(household.doc.console?.tabs));
	const chosenTab = $derived(choices[id]);
	// Where it lands by itself, with the console laid out as wide as a laptop's.
	const own = $derived(room ? ownTab(devicesIn(devices.byId, room), id, choices) : undefined);
	const sortsTo = $derived(
		!room
			? system
				? 'it has no room'
				: 'in no room'
			: (TABS.find((t) => t.id === own)?.name ?? 'not shown')
	);
	let tabNote = $state<string | null>(null);
	async function setTab(el: HTMLSelectElement) {
		const v = el.value;
		tabNote = null;
		const tab = choiceFor((v || undefined) as TabId | undefined, own);
		try {
			await setDeviceTab(id, tab);
			tabNote = tab
				? `Shows on ${room?.name ?? 'its room'}’s ${TABS.find((t) => t.id === tab)?.name} tab, for everyone.`
				: 'Shows where it sorts, for everyone.';
		} catch {
			// The choice didn't change, so Svelte won't write it back: the select does.
			el.value = chosenTab ?? '';
			tabNote = 'The house didn’t keep that.';
		}
	}

	// ---- whether it counts for security, for everyone (homeCore's `security`) ----
	const security = $derived(
		device?.security === true ? 'in' : device?.security === false ? 'out' : ''
	);
	const byType = $derived(device ? guards(kindOf(device)) : undefined);
	let securityNote = $state<string | null>(null);
	const securityHint = (v: string) =>
		v === 'out'
			? 'Left out of Everywhere › Security, the sidebar’s count and its room’s header, for everyone. It still shows on its room’s tabs and in automations.'
			: v === 'in'
				? byType
					? 'Counts for security, for everyone.'
					: 'Counts for security, for everyone. It needs a look while it’s active: motion, open, wet or on.'
				: byType
					? `Counts for security as ${byType === 'lock' ? 'a lock' : 'a door'}, for everyone.`
					: 'Doesn’t count for security, as its type says.';
	async function setSecurity(el: HTMLSelectElement) {
		const v = el.value;
		securityNote = null;
		const err = await patchDevice(id, { security: v === 'in' ? true : v === 'out' ? false : null });
		if (err) {
			// The device didn't change, so Svelte won't write it back: the select does.
			el.value = security;
			securityNote = err;
		} else securityNote = securityHint(v);
	}

	// ---- name in rules ----
	let renamingRules = $state(false);
	let canonical = $state('');
	async function saveCanonical() {
		const using = uses?.rules ?? [];
		if (using.length > 0) {
			const yes = await ask({
				title: `Change its name in automations to “${canonical}”?`,
				body: `${using.length === 1 ? 'One automation names' : `${using.length} automations name`} it as “${device?.canonical_name}”. They won’t find it under the new name until they’re changed.`,
				lost: using.slice(0, 6).map((r) => r.name),
				go: 'Change it',
				danger: true
			});
			if (!yes) return;
		}
		trouble = await patchDevice(id, { canonical_name: canonical.trim() });
		if (!trouble) renamingRules = false;
	}

	// ---- how it shows: its kind, and its buttons' names ----
	const KINDS = [
		'light',
		'switch',
		'outlet',
		'fan',
		'lock',
		'speaker',
		'tv',
		'contact_sensor',
		'door',
		'window',
		'garage',
		'gate',
		'motion_sensor',
		'occupancy_sensor',
		'temperature_sensor',
		'water_sensor',
		'keypad',
		'pico_remote',
		'bridge'
	];
	let hintNote = $state<string | null>(null);
	async function setHint(v: string) {
		hintNote = null;
		const err = await patchDevice(id, { ui_hint: v || null });
		hintNote = err ?? (v ? `Shown as ${kindLabel(v).toLowerCase()}.` : 'Shown as its plugin says.');
	}
	let symbolNote = $state<string | null>(null);
	async function setSymbol(v: string) {
		symbolNote = null;
		const err = await patchDevice(id, { status_icon: v || null });
		symbolNote =
			err ?? (v ? `Shown with the ${v} symbol.` : 'Shown with the symbol for what it is.');
	}
	const buttons = $derived.by(() => {
		if (!device) return [];
		const nums = new Set<string>(Object.keys(device.button_names ?? {}));
		const keys = [
			...Object.keys(device.attributes ?? {}),
			...Object.keys(device.schema?.attributes ?? {})
		];
		for (const k of keys) {
			const m = /^button_(\d+)$/.exec(k);
			if (m) nums.add(m[1]!);
		}
		return [...nums].sort((a, b) => Number(a) - Number(b));
	});
	let buttonDraft = $state<Record<string, string>>({});
	let buttonNote = $state<string | null>(null);
	async function saveButtons() {
		buttonNote = null;
		const err = await patchDevice(id, { button_names: buttonDraft });
		if (err) return void (buttonNote = err);
		buttonDraft = {};
		buttonNote = 'Saved.';
	}

	// ---- history ----
	const PERIODS = [
		{ label: '24 h', ms: 24 * 3600_000 },
		{ label: '7 d', ms: 7 * 24 * 3600_000 },
		{ label: '30 d', ms: 30 * 24 * 3600_000 }
	];
	let period = $state.raw(PERIODS[0]!);
	/** How many periods back the charts end: 0 is now. */
	let ago = $state(0);
	const chartEnd = $derived(ago === 0 ? undefined : Date.now() - ago * period.ms);
	/** Further back is past what homeCore keeps: nothing there to show. */
	const earlier = $derived(canGoEarlier(historyKept.days, period.ms, ago));
	const charts = $derived(device ? chartable(device) : []);

	// ---- delete ----
	/** What deleting it also changed, shown once it is gone. */
	let tidied = $state<{ id: string; name: string; lines: string[] } | null>(null);
	async function remove() {
		if (!device) return;
		// As it is called now: once it is gone only its id is left.
		const called = name;
		const using = uses ? uses.rules.length + uses.scenes.length + uses.alertRules.length : 0;
		// What uses it, read now: the list on the page may be a while old.
		let told = coreUses;
		if (fromCore) {
			const res = await loadUses(id);
			if (res.ok) told = coreUses = res.data;
		}
		const using2 = told ? deleteLists(told, false, { [id]: device.attributes?.on }) : null;
		const yes = await ask({
			title: `Delete ${name}?`,
			lost: [
				'Its name and room in homeCore go; its recorded history stays.',
				...(using2
					? using2.lost
					: using > 0
						? ['Rules that name it are turned off until someone changes them.']
						: []),
				...(fromPlugin
					? [
							core.since('0.1.82')
								? `If ${pluginLabel(device.plugin_id)} still reports it, it stays out: Devices lists it under Deleted, to bring back.`
								: `If ${pluginLabel(device.plugin_id)} still reports it, it comes back as a new device on the next report. Remove it there first.`
						]
					: [])
			],
			lists: using2?.lists.map((g) => ({
				heading: g.heading,
				items: g.rows.map((r) => r.name)
			})),
			go: 'Delete',
			danger: true
		});
		if (!yes) return;
		// One device, asked for by itself, so homeCore says what it tidied.
		// A mode goes through its own route (deleteDevices).
		if (core.since(REPLACE_SINCE) && !isModeId(id)) {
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
			// What else changed is said here, on the page the device left.
			if (lines.length) return void (tidied = { id, name: called, lines });
		} else {
			const done = await deleteDevices([id]);
			if (done.error) return void (trouble = done.error);
		}
		void goto(back.href);
	}
</script>

{#if !session.can('devices:write')}
	<p class="quiet">Settings are for people who may change the house.</p>
{:else if !device}
	<SettingsPage title="Device">
		{#if tidied?.id === id}
			<section class="hc-panel">
				<div class="hc-panel-head"><h2 class="hc-eyebrow">Deleted {tidied.name}</h2></div>
				<ul class="hc-list">
					{#each tidied.lines as line, i (i)}<li class="hc-item">
							<span class="hc-item-body">{line}</span>
						</li>{/each}
				</ul>
				<div class="hc-panel-body rows">
					<p class="hc-small">
						Its recorded history stays. <a href={REPLACE_HELP} target="_blank" rel="noreferrer"
							>What deleting a device changes</a
						>
					</p>
					<a class="hc-btn audit" href={back.href}>Back to {back.label}</a>
				</div>
			</section>
		{:else if devices.loaded}
			<section class="hc-panel">
				<div class="hc-empty">
					<strong>There is no such device</strong>
					It may have been deleted. homeCore knew it as <code>{id}</code>.
					<a class="hc-btn" href="/settings/devices">All devices</a>
				</div>
			</section>
		{:else}
			<p class="quiet">Loading…</p>
		{/if}
	</SettingsPage>
{:else}
	<SettingsPage title={name} state={pageState} {facts}>
		{#snippet actions()}
			<a class="hc-btn" href={`?device=${encodeURIComponent(id)}`}>Open as the household sees it</a>
		{/snippet}

		{#if trouble}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{trouble}</span></div>
		{/if}

		<div class="grid">
			<section class="hc-panel">
				<div class="hc-panel-head"><h2 class="hc-eyebrow">Now</h2></div>
				<ul class="hc-list readings">
					{#each readingsOf(device, nameOf) as r (r.attr)}
						<li class="hc-item" class:diag={r.diagnostic}>
							<span class="hc-item-body k">{r.label}<code>{r.attr}</code></span>
							{#if r.detail}
								<details class="v">
									<summary>{r.value}</summary>
									<pre>{r.detail}</pre>
								</details>
							{:else}
								<span class="v"
									>{#if r.swatch}<span class="swatch" style:background={r.swatch}
										></span>{/if}{r.value}</span
								>
							{/if}
						</li>
					{:else}
						<li class="hc-empty">
							<strong>Nothing reported yet</strong>
							Its readings show here once it reports.
						</li>
					{/each}
				</ul>
			</section>

			<section class="hc-panel">
				<div class="hc-panel-head"><h2 class="hc-eyebrow">Settings</h2></div>
				<div class="hc-panel-body rows">
					<label class="hc-field">
						<span class="hc-label">Name</span>
						<input
							class="hc-input"
							value={draftName ?? name}
							oninput={(e) => (draftName = e.currentTarget.value)}
							class:changed={draftName !== null && draftName.trim() !== name}
						/>
					</label>
					{#if device.name_override && device.name_override !== device.name}
						<p class="hc-small">
							{pluginLabel(device.plugin_id)} calls it “{device.name}”.
							<button type="button" class="link" onclick={() => (draftName = device.name)}
								>Use that</button
							>
						</p>
					{/if}
					{#if system && !room}
						<div class="hc-field">
							<span class="hc-label">Room</span>
							<p class="hc-small">
								{SYSTEM_PLACE}. This is one of homeCore’s own and belongs to the house, not a room.
							</p>
						</div>
					{:else}
						<label class="hc-field">
							<span class="hc-label">Room</span>
							<select
								class="hc-select"
								value={roomId}
								onchange={(e) => (draftRoom = e.currentTarget.value)}
							>
								<option value="">No room</option>
								{#each [...rooms.list].sort((a, b) => a.name.localeCompare(b.name)) as r (r.id)}
									<option value={r.id}>{r.name}</option>
								{/each}
							</select>
						</label>
					{/if}
					<label class="hc-field">
						<span class="hc-label">Shown as</span>
						<select
							class="hc-select"
							value={device.ui_hint ?? ''}
							onchange={(e) => setHint(e.currentTarget.value)}
						>
							<option value=""
								>As {pluginLabel(device.plugin_id)} says{device.device_type
									? ` (${kindLabel(device.device_type).toLowerCase()})`
									: ''}</option
							>
							{#each KINDS as k (k)}<option value={k}>{kindLabel(k)}</option>{/each}
						</select>
					</label>
					{#if hintNote}<p class="hc-small" role="status">{hintNote}</p>{/if}
					{#if ecosystem}
						<p class="hc-small">
							It comes in through {ecosystemName(ecosystem.profile)}.
							<a
								href={`/settings/mqtt/${encodeURIComponent(ecosystem.profile)}?device=${encodeURIComponent(device.device_id)}`}
								>{device.device_type ? 'Change what it is' : 'Say what it is, for its controls'}</a
							>
						</p>
					{/if}
					<label class="hc-field">
						<span class="hc-label">Symbol</span>
						<select
							class="hc-select"
							value={device.status_icon ?? ''}
							onchange={(e) => setSymbol(e.currentTarget.value)}
						>
							<option value="">The one for what it is</option>
							{#each SYMBOLS as s (s.icon)}<option value={s.icon}>{s.label}</option>{/each}
						</select>
					</label>
					{#if symbolNote}<p class="hc-small" role="status">{symbolNote}</p>{/if}
					<label class="hc-field">
						<span class="hc-label">Console tab</span>
						<select
							class="hc-select"
							value={chosenTab ?? ''}
							disabled={!session.can('content:write')}
							onchange={(e) => setTab(e.currentTarget)}
						>
							<option value="">As it sorts ({sortsTo})</option>
							{#each TABS as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
						</select>
					</label>
					{#if tabNote}<p class="hc-small" role="status">{tabNote}</p>{/if}
					<label class="hc-field">
						<span class="hc-label">Security</span>
						<select
							class="hc-select"
							value={security}
							disabled={!session.can('devices:write')}
							onchange={(e) => setSecurity(e.currentTarget)}
						>
							<option value=""
								>As its type says ({byType === 'lock'
									? 'counts: a lock'
									: byType === 'door'
										? 'counts: a door'
										: 'doesn’t count'})</option
							>
							<option value="in">Counts for security</option>
							<option value="out">Not for security</option>
						</select>
					</label>
					{#if securityNote}<p class="hc-small" role="status">{securityNote}</p>
					{:else if security === 'out'}<p class="hc-small">{securityHint('out')}</p>{/if}
					<div class="hc-field">
						<span class="hc-label">Name in automations</span>
						{#if renamingRules}
							<span class="inline">
								<input
									class="hc-input mono"
									bind:value={canonical}
									aria-label="Name in automations"
								/>
								<button
									type="button"
									class="hc-btn small go"
									disabled={canonical.trim() === ''}
									onclick={saveCanonical}>Save</button
								>
								<button
									type="button"
									class="hc-btn small quiet"
									onclick={() => (renamingRules = false)}>Cancel</button
								>
							</span>
						{:else}
							<span class="inline">
								{#if device.canonical_name}<code>{device.canonical_name}</code>{:else}<span
										class="hc-small">Not given yet</span
									>{/if}
								<button
									type="button"
									class="hc-btn small"
									onclick={() => {
										canonical = device.canonical_name ?? '';
										renamingRules = true;
									}}>Change</button
								>
							</span>
						{/if}
						<span class="hc-small">
							Set once, so renaming the device never breaks an automation.
							{uses && uses.rules.length > 0
								? `${uses.rules.length === 1 ? 'One automation uses' : `${uses.rules.length} automations use`} it.`
								: 'No automations use it.'}
						</span>
					</div>
					{#if itsRotations.length}
						<p class="hc-small">
							In {itsRotations.length === 1 ? 'the rotation' : 'the rotations'}
							{#each itsRotations as r, i (r.id)}{i ? ', ' : ''}<a
									href={`/settings/rotations/${r.id}`}>{r.name}</a
								>{/each}.
						</p>
					{:else if mayRotate}
						<p class="hc-small">
							Its presets or playlists can change on their own:
							<a href={`/settings/rotations/new?for=${encodeURIComponent(device.device_id)}`}
								>make a rotation</a
							>.
						</p>
					{/if}
					{#if buttons.length}
						<p class="hc-eyebrow">Its buttons, by number</p>
						<p class="hc-small">A name here wins over what the bridge calls it.</p>
						{#each buttons as b (b)}
							<label class="hc-field">
								<span class="hc-label">Button {b}</span>
								<input
									class="hc-input"
									value={buttonDraft[b] ?? device.button_names?.[b] ?? ''}
									placeholder="As the bridge says"
									oninput={(e) => (buttonDraft = { ...buttonDraft, [b]: e.currentTarget.value })}
								/>
							</label>
						{/each}
						{#if Object.keys(buttonDraft).length}
							<button type="button" class="hc-btn go small" onclick={saveButtons}
								>Save button names</button
							>
						{/if}
						{#if buttonNote}<p class="hc-small" role="status">{buttonNote}</p>{/if}
					{/if}
				</div>
			</section>

			{#if charts.length > 0}
				<section class="hc-panel wide">
					<div class="hc-panel-head">
						<h2 class="hc-eyebrow">History</h2>
						<div class="hc-seg" role="radiogroup" aria-label="Period">
							{#each PERIODS as p (p.label)}
								<button
									type="button"
									role="radio"
									aria-checked={period === p}
									onclick={() => {
										period = p;
										ago = 0;
									}}>{p.label}</button
								>
							{/each}
						</div>
					</div>
					<div class="hc-panel-body">
						<div class="charts">
							{#each charts as c (c.attr)}
								<Chart
									deviceId={id}
									attr={c.attr}
									label={c.label}
									unit={c.unit}
									bool={c.bool}
									current={device.attributes[c.attr]}
									span={period.ms}
									end={chartEnd}
								/>
							{/each}
						</div>
						<div class="when">
							{#if earlier}
								<button type="button" class="hc-btn small" onclick={() => (ago += 1)}
									>Earlier {period.label}</button
								>
							{/if}
							{#if ago > 0}
								<button type="button" class="hc-btn small" onclick={() => (ago -= 1)}
									>Later {period.label}</button
								>
								<button type="button" class="hc-btn small quiet" onclick={() => (ago = 0)}
									>Now</button
								>
							{/if}
						</div>
					</div>
				</section>
			{/if}

			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">Used by</h2>
					{#if coreUses}<span class="hc-small"
							>{useList.reduce((n, g) => n + g.rows.length, 0)}</span
						>
					{:else if uses && !fromCore}<span class="hc-small"
							>{uses.rules.length + uses.scenes.length + uses.alertRules.length}</span
						>{/if}
				</div>
				{#if fromCore}
					{#if usesTrouble}
						<p class="hc-small pad" role="alert">
							homeCore would not say what uses it: {usesTrouble}
							<button type="button" class="link" onclick={readUses}>Try again</button>
						</p>
					{:else if !coreUses}
						<p class="hc-small pad">Asking homeCore…</p>
					{:else if useList.length > 0}
						<ul class="hc-list uses">
							{#each useList as g (g.heading)}
								{#each g.rows as r (r.key)}<li class="hc-item">
										<span class="hc-item-body" class:off={r.muted}>
											{#if r.href}<a href={r.href}>{r.name}</a>{:else}{r.name}{/if}
											{#if r.note}<span class="hc-small note">{r.note}</span>{/if}
										</span>
										<span class="hc-small">{r.kind === 'Plugin' ? g.heading : r.kind}</span>
									</li>{/each}
							{/each}
						</ul>
					{:else}
						<p class="hc-small pad">Nothing in homeCore names it.</p>
					{/if}
				{:else if uses && uses.rules.length + uses.scenes.length + uses.alertRules.length > 0}
					<ul class="hc-list uses">
						{#each uses.rules as r (r.id)}<li class="hc-item">
								<a class="hc-item-body" href={`/settings/automations/${encodeURIComponent(r.id)}`}
									>{r.name}</a
								>
								<span class="hc-small">Automation</span>
							</li>{/each}
						{#each uses.scenes as s (s.id)}<li class="hc-item">
								<a class="hc-item-body" href={`/settings/scenes/${encodeURIComponent(s.id)}`}
									>{s.name}</a
								>
								<span class="hc-small">Scene</span>
							</li>{/each}
						{#each uses.alertRules as a (a.id)}<li class="hc-item">
								<a class="hc-item-body" href="/settings/alerts">{a.name}</a>
								<span class="hc-small">Alert rule</span>
							</li>{/each}
					</ul>
				{:else}
					<p class="hc-small pad">No automations, scenes or alert rules name it.</p>
				{/if}
				<div class="hc-panel-body rows">
					{#if card?.alarm}
						<p class="hc-small">Its {card.alarm} is a built-in alert, which needs no rule.</p>
					{/if}
					{#if !mayReplace && uses?.rules.length && core.since('0.1.82') && session.can('automations:write')}
						<label class="hc-field">
							<span class="hc-label">Replaced? Use another device in its automations</span>
							<span class="inline">
								<select class="hc-select" bind:value={instead}>
									<option value="">Choose a device…</option>
									{#each others as d (d.device_id)}<option value={d.device_id}
											>{displayName(d)}</option
										>{/each}
								</select>
								<button type="button" class="hc-btn small" disabled={!instead} onclick={useInstead}
									>Use it instead</button
								>
							</span>
						</label>
						{#if insteadNote}<p class="hc-small" role="status">{insteadNote}</p>{/if}
					{/if}
					{#if session.can('audit:read')}
						<a
							class="hc-btn small quiet audit"
							href={`/settings/audit?about=device:${encodeURIComponent(id)}`}
							>Who has changed it, in the audit</a
						>
					{/if}
				</div>
			</section>

			{#if mayReplace}
				<ReplaceFlow {id} ondone={readUses} />
			{/if}

			<section class="hc-panel">
				<div class="hc-panel-head"><h2 class="hc-eyebrow">About</h2></div>
				<div class="hc-panel-body rows">
					{#if device.manufacturer || device.model || device.sw_version}
						<dl class="hc-kv">
							{#if device.manufacturer}
								<dt>Made by</dt>
								<dd>{device.manufacturer}</dd>
							{/if}
							{#if device.model}
								<dt>Model</dt>
								<dd>{device.model}</dd>
							{/if}
							{#if device.sw_version}
								<dt>Firmware</dt>
								<dd><code>{device.sw_version}</code></dd>
							{/if}
						</dl>
					{/if}
					<DeviceAbout {device} hubHref={(hub) => `/settings/devices/${encodeURIComponent(hub)}`} />
				</div>
			</section>
		</div>

		<div class="foot">
			<button type="button" class="hc-btn danger" onclick={remove}>Delete</button>
			<span class="hc-small">
				Delete it from homeCore.
				{#if fromPlugin && core.since('0.1.82')}If {pluginLabel(device.plugin_id)} still reports it, it
					stays out: Devices lists it under Deleted, to bring back.{:else if fromPlugin}If {pluginLabel(
						device.plugin_id
					)} still reports it, it comes back on the next report. Remove it there first.{/if}
			</span>
		</div>
	</SettingsPage>

	{#if changed}
		<SaveBar
			count={(draftName !== null && draftName.trim() !== name ? 1 : 0) +
				(draftRoom !== null && draftRoom !== (room?.id ?? '') ? 1 : 0)}
			summary={[
				draftName !== null && draftName.trim() !== name
					? `Name: ${draftName.trim() || device.name}`
					: '',
				draftRoom !== null
					? `Room: ${rooms.list.find((r) => r.id === draftRoom)?.name ?? 'none'}`
					: ''
			]
				.filter(Boolean)
				.join(' · ')}
			{saving}
			{save}
			{discard}
		/>
	{/if}
{/if}

<style>
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-5);
		align-items: start;
	}
	@media (min-width: 1000px) {
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.wide {
			grid-column: 1 / -1;
		}
	}
	.rows {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.rows p {
		margin: 0;
	}
	.rows:empty {
		display: none;
	}
	.hc-input.changed {
		border-color: var(--accent);
	}
	.mono {
		font-family: var(--font-num);
	}
	.inline {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
	}
	.inline .hc-select,
	.inline .hc-input {
		flex: 1 1 180px;
	}
	code {
		font-family: var(--font-num);
		font-size: 12px;
		overflow-wrap: anywhere;
	}
	.link {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
	.rows a:not(.hc-btn) {
		color: var(--accent);
	}
	.readings .hc-item {
		flex-wrap: nowrap;
		align-items: flex-start;
		min-height: var(--row);
	}
	.readings .diag {
		color: var(--ink-muted);
	}
	.k {
		display: flex;
		flex-direction: column;
		font-weight: 500;
	}
	.k code {
		font-size: var(--text-label);
		color: var(--ink-3);
	}
	.v {
		flex: 0 1 55%;
		min-width: 0;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-2);
		text-align: right;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	details.v {
		display: block;
	}
	details.v summary {
		cursor: pointer;
	}
	pre {
		margin: var(--space-2) 0 0;
		padding: var(--space-2);
		border-radius: var(--r-s);
		background: var(--surface-2);
		font-family: var(--font-num);
		font-size: 12px;
		font-weight: 400;
		text-align: left;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.swatch {
		flex: none;
		width: 16px;
		height: 16px;
		border-radius: 50%;
		border: 1px solid var(--line-strong);
	}
	.charts {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
		gap: var(--space-4);
	}
	.when {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}
	.when:empty {
		display: none;
	}
	.uses a {
		color: var(--ink);
		text-decoration: none;
	}
	.uses a:hover {
		text-decoration: underline;
	}
	.uses .note {
		display: block;
	}
	.uses .off,
	.uses .off a {
		color: var(--ink-muted);
	}
	.pad {
		margin: 0;
		padding: var(--space-3) var(--space-4) 0;
	}
	.audit {
		align-self: flex-start;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		padding-top: var(--space-4);
		border-top: 1px solid var(--card-line);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
	}
</style>
