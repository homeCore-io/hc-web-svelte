<!--
	System (A6): how homeCore is — running since when, its plugins, devices,
	alerts, the last backup and storage — how much it writes to its log, its
	versions, and restarting it. Beside the household's units, where Home's
	weather now comes from (console/weather.ts).
-->
<script lang="ts">
	import StatDraw from '#lib/components/admin/StatDraw.svelte';
	import {
		alertPips,
		backupMeter,
		diskParts,
		pluginPips,
		shareOf,
		type Draw
	} from '#lib/statDraw.js';
	import { nameOf, type PluginRecord } from '#lib/plugins.js';
	import { BACKUP_DUE_DAYS } from '#lib/settings.js';
	import { whileShown } from '#lib/refresh.js';
	import { notAdmin } from '#lib/refusals.js';
	import { dateOf, momentOf, timeOf } from '#lib/when.js';
	import { page } from '$app/state';
	import { deviceHref } from '#lib/popup.js';
	import { displayName, type CoreDevice } from '#lib/devices.js';
	import { commands } from '#lib/commands.svelte.js';
	import { alertIgnores, ignoreAlerts } from '#lib/admin.js';
	import type { AlertIgnore } from '#lib/alerts.js';
	import { onMount } from 'svelte';
	import { keepTrouble, keptTrouble, troubleCount } from '#lib/diagnostics.js';
	import { session } from '#lib/me.svelte.js';
	import { core } from '#lib/core.svelte.js';
	import { houseUnits } from '#lib/houseUnits.svelte.js';
	import { units, withHouseClock, type Clock, type TemperatureUnit } from '#lib/units.js';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Info from '@lucide/svelte/icons/info';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import ScrollText from '@lucide/svelte/icons/scroll-text';
	import Activity from '@lucide/svelte/icons/activity';
	import ClipboardList from '@lucide/svelte/icons/clipboard-list';
	import Stethoscope from '@lucide/svelte/icons/stethoscope';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { clock } from '#lib/clock.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { household } from '#lib/household.svelte.js';
	import {
		nowChoicesOf,
		nowSourceOf,
		withNowSource,
		type NowSource
	} from '#lib/console/weather.js';
	import { alerts } from '#lib/alerts.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { backupDue, daysAgo, size, uptime } from '#lib/settings.js';
	import { houseDevices } from '#lib/inventory.js';
	import {
		PRESETS,
		HISTORY_STEPS,
		historyStep,
		memoryTrend,
		sparkPoints,
		directiveOf,
		keptOf,
		pluginHealth,
		pluginHealthLine,
		readLevel,
		type PluginHealth,
		type Preset
	} from '#lib/system.js';
	import { loadConfig, putConfig } from '#lib/config.js';
	import {
		keepLevel,
		loadLevel,
		loadStatus,
		loadVersions,
		loadUpdates,
		loadKept,
		loadDiagnostics,
		restartAndWait,
		setLevel,
		type Status,
		loadConnections,
		browserOf,
		type Connection
	} from '#lib/systemAdmin.js';
	import { loadStatus as loadPlugins } from '#lib/pluginAdmin.js';
	import { newer, type Latest } from '#lib/updates.js';
	import { RELEASE_NOTES } from '#lib/docs.js';
	import { keptText } from '#lib/historyKept.js';

	let status = $state<Status | null>(null);
	let failed = $state<string | null>(null);
	let newestBytes = $state<number | null>(null);
	let versions = $state<Record<string, unknown>>({});
	let level = $state<string | null>(null);
	let levelMissing = $state(false);
	// Turned off on purpose isn't trouble: counted apart from the ones meant to run.
	let plugins = $state<PluginHealth | null>(null);
	let pluginList = $state.raw<PluginRecord[]>([]);

	let connections = $state<Connection[] | null>(null);

	// The household's temperature unit: what everyone reads until they pick their own.
	const houseChoices: { value: TemperatureUnit | undefined; label: string }[] = [
		{ value: undefined, label: 'Each browser’s' },
		{ value: 'F', label: '°F' },
		{ value: 'C', label: '°C' }
	];
	let unitNote = $state<string | null>(null);
	async function pickHouseUnit(u: TemperatureUnit | undefined) {
		const a = await houseUnits.set(u);
		unitNote = a.ok ? null : a.error;
	}

	// Where the weather on Home reads the temperature now, for the household.
	const nowSource = $derived(nowSourceOf(household.doc));
	const nowChoices = $derived(nowChoicesOf(devices.byId, rooms.list, nowSource, clock.now));
	const pickNow = (source: NowSource) => household.change((d) => withNowSource(d, source));
	async function load() {
		const [st, v, l, p, c] = await Promise.all([
			loadStatus(),
			loadVersions(),
			loadLevel(),
			loadPlugins(),
			loadConnections()
		]);
		connections = c.ok ? c.data.connections : null;
		if (!st.ok) return void (failed = st.error);
		failed = null;
		status = st.data;
		if (v.ok) versions = v.data;
		if (l.ok) level = l.data.level;
		else levelMissing = true;
		if (p.ok) {
			plugins = pluginHealth(p.data);
			pluginList = p.data;
		}
	}
	let updates = $state.raw<{ core?: Latest; app?: Latest }>({});
	// How many things Diagnostics would show: the last count while it is fresh, or gathered once.
	let troubles = $state(0);
	$effect(() => {
		if (!diagnosable) return;
		const kept = keptTrouble();
		if (kept !== undefined) return void (troubles = kept);
		void loadDiagnostics().then((d) => {
			if (!d.ok) return;
			troubles = troubleCount(d.data);
			keepTrouble(troubles);
		});
	});
	/** Everyone's sign-ins (homeCore 0.3.18, admins): null until read or when it can't be. */
	interface SignIn {
		id: string;
		user_id: string;
		username: string;
		current?: boolean;
		user_agent: string;
		started_at?: string | null;
		last_active: string;
	}
	let signIns = $state<SignIn[] | null>(null);
	let signInNote = $state('');
	/** A house that never signs out collects many: the newest eight, then all on request. */
	let allSignIns = $state(false);
	const shownSignIns = $derived(signIns ? (allSignIns ? signIns : signIns.slice(0, 8)) : []);
	async function loadSignIns() {
		const res = await fetch('/api/v1/auth/sessions/all').catch(() => null);
		// Not an admin (403) or an older homeCore: no panel, and nothing to say.
		signIns = res?.ok ? ((await res.json()) as SignIn[]) : null;
	}
	// Asked once homeCore's version is known: an older one has no such list.
	$effect(() => {
		if (core.since('0.3.18')) void loadSignIns();
	});
	async function signOut(x: SignIn) {
		const what = `${x.username} on ${browserOf(x.user_agent)}`;
		const ok = await ask({
			title: x.current ? 'Sign this browser out?' : `Sign ${what} out?`,
			body: x.current
				? 'This is the browser you are using now. You will need to sign in again.'
				: 'It stops working at once and has to sign in again.',
			go: 'Sign out'
		});
		if (!ok) return;
		const res = await fetch(`/api/v1/auth/sessions/all/${encodeURIComponent(x.id)}`, {
			method: 'DELETE'
		}).catch(() => null);
		if (res?.ok) {
			signInNote = `${what} is signed out.`;
			if (x.current) location.assign('/login');
			else await loadSignIns();
		} else
			signInNote =
				res?.status === 403
					? 'Only an admin can sign someone out.'
					: res
						? `homeCore could not sign ${what} out (${res.status}). Nothing changed; try again.`
						: 'homeCore is not answering. Nothing changed; try again.';
	}

	onMount(() => {
		void load();
		void loadUpdates().then((u) => {
			if (u.ok) updates = u.data;
		});
		// Only for the newest backup's size on its tile; the tile does without it if this fails.
		void loadKept().then((k) => {
			if (k.ok) newestBytes = k.data.backups[0]?.bytes ?? null;
		});
		return whileShown(load, 30_000);
	});

	// Counted as the Devices page counts them, plugin scenes left out.
	/** Connections grouped by who, where and which browser — a person's tabs, once. */
	const sameAs = (list: Connection[]) => {
		const by = new Map<
			string,
			{ key: string; user: string; where: string; browser: string; since: string; count: number }
		>();
		for (const c of list) {
			const user = c.user.replace(/^api_key:/, '');
			const where = c.endpoint === 'logs_stream' ? 'the log' : 'the house';
			const browser = browserOf(c.user_agent);
			const key = `${user}|${where}|${browser}`;
			const g = by.get(key);
			if (g) {
				g.count++;
				if (c.connected_at < g.since) g.since = c.connected_at;
			} else by.set(key, { key, user, where, browser, since: c.connected_at, count: 1 });
		}
		return [...by.values()];
	};
	const deviceList = $derived(houseDevices(devices.byId));
	const offline = $derived(deviceList.filter((d) => !d.available).length);
	const since = (iso: string) => {
		const d = new Date(iso);
		const today = d.toDateString() === new Date(clock.now).toDateString();
		return today ? `since ${timeOf(d)} today` : `since ${dateOf(d)}`;
	};

	// Diagnostics (`GET /diagnostics`) came in core 0.1.133, for admins.
	const diagnosable = $derived(session.isAdmin && core.since('0.1.133'));

	interface Stat {
		label: string;
		value: string;
		detail: string;
		href?: string;
		bad?: boolean;
		/** The small drawing under the value: pips, a meter, the memory line, the disk in parts. */
		draw?: Draw;
	}
	const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
	const stats = $derived.by((): Stat[] => {
		if (!status) return [];
		const due = backupDue(status.last_backup_at, clock.now);
		const pluginsBad = !!plugins && (plugins.running < plugins.all || plugins.trouble > 0);
		const memory = status.memory_bytes;
		const total = devices.loaded ? deviceList.length : status.devices_total;
		const disk = diskParts(status);
		return [
			{
				label: 'Plugins',
				value: plugins
					? plugins.all === 0
						? 'No plugins'
						: `${plugins.running} of ${plugins.all} running`
					: `${status.plugins_active} running`,
				detail: plugins
					? plugins.all === 0
						? 'Add one from the catalog'
						: pluginHealthLine(plugins) || 'All well'
					: '',
				href: '/settings/plugins',
				bad: pluginsBad,
				draw: pluginList.length ? pluginPips(pluginList, (p) => nameOf(p)) : undefined
			},
			{
				label: 'Devices',
				value: String(devices.loaded ? deviceList.length : status.devices_total),
				detail: offline ? `${offline} offline` : 'None offline',
				href: '/settings/devices',
				bad: offline > 0,
				draw: {
					kind: 'meter',
					share: shareOf(total - offline, total),
					bad: total > 0 && offline === total
				}
			},
			{
				label: 'Alerts',
				value: String(alerts.loud.length),
				detail: alerts.loud.length ? 'Need a look' : 'None now',
				href: '/alerts',
				bad: alerts.loud.length > 0,
				draw: alertPips(alerts.loud)
			},
			...(typeof memory === 'number'
				? [
						{
							label: 'Memory',
							value: size(memory),
							detail: memoryTrend(status.memory_history),
							draw: {
								kind: 'spark' as const,
								points: sparkPoints(
									(status.memory_history ?? []).map((m) => m.bytes),
									120,
									24
								)
							}
						}
					]
				: []),
			{
				label: 'Last backup',
				value: status.last_backup_at
					? cap(daysAgo(status.last_backup_at, clock.now))
					: 'None recorded',
				detail: status.last_backup_at
					? `${timeOf(new Date(status.last_backup_at))}${newestBytes !== null ? ` · ${size(newestBytes)}` : ''}${due ? ' · back up now' : ''}`
					: 'Back up now',
				href: '/settings/data',
				bad: due,
				draw: backupMeter(status.last_backup_at, BACKUP_DUE_DAYS, clock.now)
			},
			...(disk && status.disk
				? [
						{
							label: 'Storage',
							value: `${size(status.disk.free_bytes)} free`,
							detail: `of ${size(status.disk.total_bytes)} · history ${size(status.history_db_bytes)}${
								typeof status.backups_bytes === 'number'
									? ` · backups ${size(status.backups_bytes)}`
									: ''
							}`,
							href: '/settings/data',
							draw: { kind: 'parts' as const, parts: disk }
						}
					]
				: [])
		];
	});
	const facts = $derived(
		status
			? `homeCore ${status.version} · this app ${__APP_VERSION__} · up ${uptime(status.uptime_seconds)}, ${since(status.started_at)} · time zone ${status.timezone}`
			: undefined
	);

	// ---- the household's clock: how times are written until a person picks their own ----
	const clockChoices: { value: Clock | undefined; label: string }[] = [
		{ value: undefined, label: 'Each browser’s' },
		{ value: '12h', label: '12 hour' },
		{ value: '24h', label: '24 hour' }
	];
	const houseClock = $derived(household.doc.units?.clock);
	const mayContent = $derived(session.can('content:write'));
	const contentWhy = 'Needs permission to change the house’s content';
	const pickClock = (c: Clock | undefined) => household.change((d) => withHouseClock(d, c));
	const tempSample = $derived(
		(houseUnits.temperature ?? units().temperature) === 'F' ? '68 °F' : '20 °C'
	);

	// ---- how long history is kept: homecore.toml's storage.history_retention_days ----
	let historyPick = $state<number | null>(null);
	let historySaved = $state<number | null>(null);
	let historyNote = $state<string | null>(null);
	let historyBusy = $state(false);
	const historyNow = $derived(historySaved ?? status?.history_retention_days ?? 30);
	const historyDays = $derived(historyPick ?? historyNow);
	const historyText = (days: number) => keptText(days) ?? 'All of it';
	function nudgeHistory(by: 1 | -1) {
		historyNote = null;
		const next = historyStep(historyDays, by);
		historyPick = next === historyNow ? null : next;
	}
	async function saveHistory() {
		if (historyPick === null) return;
		historyBusy = true;
		const err = await putConfig({ patch: { storage: { history_retention_days: historyPick } } });
		historyBusy = false;
		if (err) return void (historyNote = err);
		historySaved = historyPick;
		historyPick = null;
		historyNote = 'Saved. homeCore reads it when it starts: restart it for this to take effect.';
	}
	const stored = $derived(status ? status.history_db_bytes + status.state_db_bytes : 0);

	// ---- the log level ----
	const reading = $derived(level === null ? null : readLevel(level));
	let editing = $state(false);
	let text = $state('');
	let keep = $state(false);
	let levelNote = $state<string | null>(null);
	async function choose(directive: string, bare: string | null) {
		levelNote = null;
		const r = await setLevel(directive);
		if (!r.ok) return void (levelNote = r.error);
		level = r.data.level;
		editing = false;
		const kept = keep ? keptOf(directive) : null;
		if (kept) {
			// The modules kept before, so ones no longer set apart are taken out.
			const got = await loadConfig();
			const was =
				typeof got === 'string'
					? {}
					: (((got.config.parsed as { logging?: { targets?: Record<string, unknown> } } | null)
							?.logging?.targets ?? {}) as Record<string, unknown>);
			const err = await keepLevel(kept.level, kept.targets, was);
			levelNote = err ?? 'Set, and kept for after a restart.';
		} else
			levelNote =
				keep && !bare
					? 'Set until homeCore restarts. It doesn’t say one level for everything, so it can’t be kept.'
					: 'Set until homeCore restarts.';
	}
	const pick = (p: Preset) => choose(directiveOf(p), PRESETS.find((x) => x.id === p)!.level);

	// ---- versions ----
	const appVersion = __APP_VERSION__;
	const coreNew = $derived(
		status && updates.core && newer(updates.core.version, status.version) ? updates.core : null
	);
	const appNew = $derived(
		updates.app && newer(updates.app.version, appVersion) ? updates.app : null
	);
	const extra = $derived(
		Object.entries(versions).filter(([k, v]) => k !== 'core' && typeof v === 'string') as [
			string,
			string
		][]
	);

	// ---- device firmware: what plugins say is out for their devices ----
	let fwIgnores = $state<AlertIgnore[]>([]);
	$effect(() => {
		void alertIgnores().then((l) => (fwIgnores = l ?? []));
	});
	const skipped = (d: CoreDevice) =>
		fwIgnores.some(
			(i) =>
				i.topic === 'firmware_update' &&
				i.key === d.attributes.firmware_latest &&
				(!i.device_id || i.device_id === d.device_id)
		);
	const firmware = $derived(
		Object.values(devices.byId).filter(
			(d) => d.attributes.firmware_update_available === true && !skipped(d)
		)
	);
	let fwNote = $state('');
	async function installFirmware(d: CoreDevice) {
		const v = String(d.attributes.firmware_latest ?? '');
		if (
			!(await ask({
				title: `Install firmware ${v} on ${displayName(d)}?`,
				// What installing does is the plugin's to say (a WLED takes a
				// backup first, an ESPHome board is rebuilt from its YAML):
				// its install action's own confirm text.
				body: d.schema?.actions?.find((x) => x.id === 'install_firmware')?.confirm,
				go: 'Install'
			}))
		)
			return;
		fwNote = (await commands.act(d.device_id, 'install_firmware', { version: v }))
			? `Installing ${v} on ${displayName(d)}. Its alert says when it's done.`
			: "It couldn't be asked.";
	}
	async function skipFirmware(d: CoreDevice) {
		const r = await ignoreAlerts({
			kind: 'plugin',
			plugin_id: d.plugin_id,
			topic: 'firmware_update',
			device_id: d.device_id,
			key: String(d.attributes.firmware_latest ?? '')
		});
		fwNote = r ?? '';
		fwIgnores = (await alertIgnores()) ?? fwIgnores;
	}

	// ---- restart ----
	let restarting = $state<string | null>(null);
	async function restartNow() {
		const ok = await ask({
			title: 'Restart homeCore?',
			lost: [
				'Every screen in the house disconnects until it’s back.',
				`${plugins ? `Its ${plugins.all} plugins restart` : 'Its plugins restart'}; devices reappear as they reconnect.`,
				'Rules don’t run until it’s back.'
			],
			go: 'Restart'
		});
		if (!ok) return;
		restarting = 'Restarting…';
		const r = await restartAndWait((secs) => (restarting = `Waiting for homeCore… ${secs} s`));
		restarting = r.ok ? `Back after ${r.data.secs} seconds.` : r.error;
		await load();
	}
</script>

{#if !session.isAdmin}
	<p class="quiet">
		{notAdmin('The system is for the house’s admins.', 'manage the system')}
	</p>
{:else}
	<SettingsPage
		title="System"
		state={status ? { kind: 'good', word: 'Running' } : undefined}
		{facts}
	>
		{#snippet actions()}
			{#if diagnosable}<a class="hc-btn" href="/settings/system/diagnostics"
					>Diagnostics{#if troubles}<span class="hc-state tag on">{troubles}</span>{/if}</a
				>{/if}
			<a class="hc-btn" href={RELEASE_NOTES} target="_blank" rel="noreferrer">Release notes</a>
		{/snippet}

		{#if failed}
			<div class="hc-notice bad" role="alert">
				<TriangleAlert size={18} aria-hidden="true" />
				<span class="hc-notice-text">{failed}</span>
			</div>
		{:else if !status}
			<p class="quiet">Loading…</p>
		{:else}
			{#if restarting}
				<div class="hc-notice" role="status">
					<Info size={18} aria-hidden="true" />
					<span class="hc-notice-text">{restarting}</span>
				</div>
			{/if}

			<div class="hc-stats even">
				{#each stats as t (t.label)}
					<svelte:element
						this={t.href ? 'a' : 'div'}
						href={t.href}
						class="hc-stat"
						class:bad={t.bad}
					>
						<span class="hc-eyebrow">{t.label}</span>
						<span class="hc-stat-value">{t.value}</span>
						{#if t.draw}<StatDraw draw={t.draw} />{/if}
						<span class="hc-small">{t.detail}</span>
					</svelte:element>
				{/each}
			</div>

			{#if coreNew || appNew}
				<div class="hc-notice" role="status">
					<Info size={18} aria-hidden="true" />
					<span class="hc-notice-text">
						{#if coreNew}homeCore <span class="mono">{coreNew.version}</span> is out.{/if}
						{#if appNew}This app <span class="mono">{appNew.version}</span> is out.{/if}
						<span class="hc-small">Updating is done where homeCore runs, not from here.</span>
					</span>
					{#if coreNew}<a class="hc-btn small" href={coreNew.url} target="_blank" rel="noreferrer"
							>What’s new in homeCore</a
						>{/if}
					{#if appNew}<a class="hc-btn small" href={appNew.url} target="_blank" rel="noreferrer"
							>What’s new in the app</a
						>{/if}
				</div>
			{/if}

			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2>How much homeCore writes to its log</h2>
					<a class="hc-btn small quiet" href="/settings/logs?from=system">Open the live log</a>
				</div>
				<div class="hc-panel-body stack">
					{#if levelMissing}
						<p class="hc-small">This homeCore can’t change its log level while running.</p>
					{:else if reading}
						<div class="levels" role="radiogroup" aria-label="Log detail">
							{#each PRESETS as p (p.id)}
								<button
									type="button"
									class="hc-choice"
									class:on={reading.preset === p.id}
									role="radio"
									aria-checked={reading.preset === p.id}
									onclick={() => pick(p.id)}
								>
									<strong>{p.label}</strong>
									<span class="hc-small">{p.what}</span>
								</button>
							{/each}
							<button
								type="button"
								class="hc-choice"
								class:on={reading.preset === null}
								role="radio"
								aria-checked={reading.preset === null}
								onclick={() => ((editing = true), (text = level ?? ''))}
							>
								<strong>Custom</strong>
								<span class="hc-small"
									>{reading.preset === null
										? `Set by hand${reading.level ? `, at ${reading.level} for everything else` : ''}.`
										: 'Module by module, as a filter.'}</span
								>
							</button>
						</div>
						{#if reading.note}<p class="hc-small">{reading.note}</p>{/if}
						<label class="keep">
							<input type="checkbox" class="hc-switch" bind:checked={keep} />
							<span
								><strong>Keep it after a restart</strong>
								<span class="hc-small">Otherwise it goes back to what homecore.toml says.</span
								></span
							>
						</label>
						<p class="hc-small">
							Exactly: <code>{level}</code>
						</p>
						{#if editing}
							<form
								class="inline"
								onsubmit={(e) => {
									e.preventDefault();
									void choose(text.trim(), readLevel(text).preset ? readLevel(text).level : null);
								}}
							>
								<input
									class="hc-input"
									bind:value={text}
									aria-label="Log filter"
									spellcheck="false"
									autocomplete="off"
								/>
								<button class="hc-btn go" type="submit">Set</button>
								<button type="button" class="hc-btn quiet" onclick={() => (editing = false)}
									>Cancel</button
								>
							</form>
							<p class="hc-small">
								A filter like <code>info,hc_core=debug</code>. Keep
								<code>rumqttc::state=info,rumqttd=info</code> in it, or the broker says a lot.
							</p>
						{/if}
						{#if levelNote}<p class="hc-small" role="status">{levelNote}</p>{/if}
					{/if}
				</div>
			</section>

			<section class="hc-panel" id="units">
				<div class="hc-panel-head"><h2>Units and region</h2></div>
				<div class="choice-row">
					<div class="what">
						<strong>Temperature</strong>
						<span class="hc-small"
							>For everyone who hasn’t picked their own, and in notifications and alert messages.
							homeCore keeps every reading in °C either way.</span
						>
					</div>
					<div class="hc-seg" role="radiogroup" aria-label="The household's temperature unit">
						{#each houseChoices as c (c.label)}
							<button
								type="button"
								role="radio"
								aria-checked={houseUnits.temperature === c.value}
								onclick={() => void pickHouseUnit(c.value)}>{c.label}</button
							>
						{/each}
					</div>
					<span class="sample">{tempSample}</span>
				</div>
				{#if unitNote}<p class="hc-small pad" role="status">{unitNote}</p>{/if}
				<div class="choice-row">
					<div class="what">
						<strong>Clock</strong>
						<span class="hc-small"
							>How times are written for everyone who hasn’t picked their own.</span
						>
					</div>
					<div class="hc-seg" role="radiogroup" aria-label="The household's clock">
						{#each clockChoices as c (c.label)}
							<button
								type="button"
								role="radio"
								aria-checked={houseClock === c.value}
								disabled={!mayContent}
								title={mayContent ? undefined : contentWhy}
								onclick={() => void pickClock(c.value)}>{c.label}</button
							>
						{/each}
					</div>
					<span class="sample">{timeOf(new Date(clock.now))}</span>
				</div>
				<div class="choice-row">
					<div class="what">
						<strong>Weather on Home</strong>
						<span class="hc-small"
							>Where the temperature and humidity Home shows now come from. The forecast is always
							the weather service’s. Automatic is the house’s own weather station while it reports,
							else the service.</span
						>
					</div>
					{#if nowChoices.length <= 4}
						<div class="hc-seg" role="radiogroup" aria-label="Weather on Home">
							{#each nowChoices as c (c.value)}
								<button
									type="button"
									role="radio"
									aria-checked={nowSource === c.value}
									disabled={!mayContent}
									title={mayContent ? undefined : contentWhy}
									onclick={() => void pickNow(c.value as NowSource)}>{c.label}</button
								>
							{/each}
						</div>
					{:else}
						<select
							class="hc-select"
							aria-label="Weather on Home"
							value={nowSource}
							disabled={!mayContent}
							title={mayContent ? undefined : contentWhy}
							onchange={(e) => void pickNow(e.currentTarget.value as NowSource)}
						>
							{#each nowChoices as c (c.value)}<option value={c.value}>{c.label}</option>{/each}
						</select>
					{/if}
					<span class="sample"></span>
				</div>
				<div class="choice-row">
					<div class="what">
						<strong>Time zone</strong>
						<span class="hc-small">Set where homeCore runs.</span>
					</div>
					<span class="zone">{status.timezone}</span>
					<span class="sample"></span>
				</div>
			</section>

			{#if connections}
				{@const groups = sameAs(connections)}
				<section class="hc-panel">
					<div class="hc-panel-head">
						<h2>Connected now</h2>
						<span class="hc-small"
							>Screens following the house live, and anyone reading the log</span
						>
					</div>
					{#if groups.length === 0}
						<div class="hc-empty">
							<strong>Nobody</strong>
							No screen is following the house right now.
						</div>
					{:else}
						<!-- The same person, place and browser said once, with how many (#88). -->
						<table class="stacks hc-data">
							<thead>
								<tr><th>Who</th><th>What</th><th>From</th><th class="end">Since</th></tr>
							</thead>
							<tbody>
								{#each groups as g (g.key)}
									<tr>
										<td><span class="who"><Avatar name={g.user} size={22} />{g.user}</span></td>
										<td data-label="What"
											>{g.where === 'the log' ? 'Reading the log' : 'The house'}{g.count > 1
												? `, ${g.count} tabs`
												: ''}</td
										>
										<td data-label="From">{g.browser}</td>
										<td data-label="Since" class="end">{momentOf(g.since, Date.now(), true)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</section>
			{/if}

			{#if signIns}
				<section class="hc-panel">
					<div class="hc-panel-head">
						<h2>Signed in</h2>
						<span class="hc-small"
							>Every browser and app holding a sign-in, {signIns.length} in all</span
						>
					</div>
					{#if signInNote}<p class="hc-notice" role="status">
							<span class="hc-notice-text">{signInNote}</span>
						</p>{/if}
					{#if signIns.length === 0}
						<div class="hc-empty">
							<strong>Nobody</strong>
							No one is signed in with a password right now.
						</div>
					{:else}
						<table class="stacks hc-data">
							<thead>
								<tr
									><th>Who</th><th>On</th><th>Signed in</th><th>Last used</th><th class="end"
									></th></tr
								>
							</thead>
							<tbody>
								{#each shownSignIns as x (x.id)}
									<tr>
										<td
											><span class="who"
												><Avatar name={x.username} size={22} />{x.username}{#if x.current}
													<span class="hc-chip">This one</span>{/if}</span
											></td
										>
										<td data-label="On">{browserOf(x.user_agent)}</td>
										<td data-label="Signed in"
											>{x.started_at
												? momentOf(x.started_at, Date.now(), true)
												: 'Not recorded'}</td
										>
										<td data-label="Last used">{momentOf(x.last_active, Date.now(), true)}</td>
										<td class="end"
											><button type="button" class="hc-btn small quiet" onclick={() => signOut(x)}
												>Sign out</button
											></td
										>
									</tr>
								{/each}
							</tbody>
						</table>
						{#if signIns.length > shownSignIns.length}
							<div class="hc-panel-foot">
								<button type="button" class="hc-btn small quiet" onclick={() => (allSignIns = true)}
									>Show all {signIns.length}</button
								>
							</div>
						{/if}
					{/if}
				</section>
			{/if}

			{#if extra.length}
				<section class="hc-panel">
					<div class="hc-panel-head"><h2>Also running</h2></div>
					<dl class="hc-kv">
						{#each extra as [k, v] (k)}
							<dt>{k}</dt>
							<dd class="mono">{v}</dd>
						{/each}
					</dl>
				</section>
			{/if}

			{#if firmware.length}
				<section class="hc-panel">
					<div class="hc-panel-head"><h2>Device firmware</h2></div>
					<ul class="hc-list">
						{#each firmware as d (d.device_id)}
							{@const a = d.attributes}
							<li class="hc-item">
								<span class="hc-item-body">
									<a href={deviceHref(d.device_id, page.url)}>{displayName(d)}</a>
									<span class="hc-small mono"
										>{d.sw_version ?? 'unknown'} to {a.firmware_latest}{a.firmware_status ===
										'installing'
											? ' · installing…'
											: a.firmware_status === 'failed'
												? ' · the last try failed'
												: ''}</span
									>
								</span>
								<button
									class="hc-btn go small"
									disabled={a.firmware_status === 'installing'}
									onclick={() => installFirmware(d)}>Update</button
								>
								<button class="hc-btn small" onclick={() => skipFirmware(d)}
									>Skip {a.firmware_latest}</button
								>
							</li>
						{/each}
					</ul>
					{#if fwNote}<p class="hc-small pad" role="status">{fwNote}</p>{/if}
				</section>
			{/if}

			<div class="pair">
				<section class="hc-panel">
					<div class="hc-panel-head"><h2>Look into it</h2></div>
					<ul class="hc-list">
						{#each [{ href: '/settings/logs?from=system', label: 'Logs', what: 'Live, from homeCore and its plugins', icon: ScrollText, show: true }, { href: '/settings/events?from=system', label: 'Events', what: 'Everything the house reports', icon: Activity, show: true }, { href: '/settings/audit?from=system', label: 'Audit', what: 'Who changed what, and when', icon: ClipboardList, show: true }, { href: '/settings/system/diagnostics', label: 'Diagnostics', what: 'Plugins, the broker, commands and automations, in one place', icon: Stethoscope, show: diagnosable }].filter((l) => l.show) as l (l.href)}
							<li>
								<a class="hc-item look" href={l.href}>
									<span class="hc-item-icon"><l.icon size={17} aria-hidden="true" /></span>
									<span class="hc-item-body">{l.label}<span class="hc-small">{l.what}</span></span>
									<ChevronRight size={16} aria-hidden="true" />
								</a>
							</li>
						{/each}
					</ul>
				</section>

				<section class="hc-panel">
					<div class="hc-panel-head"><h2>Storage</h2></div>
					<div class="hc-panel-body stack">
						<span class="hc-stat-value">{size(stored)}</span>
						<div class="bar" aria-hidden="true">
							<span style:width={`${stored ? (status.history_db_bytes / stored) * 100 : 0}%`}
							></span>
						</div>
						<p class="hc-small">
							History {size(status.history_db_bytes)}{status.history_retention_days === undefined
								? ''
								: `, ${keptText(status.history_retention_days) ?? 'all of it'} kept`} · the rest {size(
								status.state_db_bytes
							)}
						</p>
						{#if status.history_retention_days !== undefined}
							<div class="keepfor">
								<strong>Keep history for</strong>
								<span class="hc-stepper">
									<button
										type="button"
										aria-label="Keep less history"
										disabled={historyDays === HISTORY_STEPS[0]}
										onclick={() => nudgeHistory(-1)}><Minus size={16} /></button
									>
									<span>{historyText(historyDays)}</span>
									<button
										type="button"
										aria-label="Keep more history"
										disabled={historyDays === 0}
										onclick={() => nudgeHistory(1)}><Plus size={16} /></button
									>
								</span>
								{#if historyPick !== null}
									<button
										type="button"
										class="hc-btn go small"
										disabled={historyBusy}
										onclick={saveHistory}>Save</button
									>
									<button
										type="button"
										class="hc-btn quiet small"
										onclick={() => (historyPick = null)}>Cancel</button
									>
								{/if}
							</div>
							{#if historyPick !== null && historyPick !== 0 && (historyNow === 0 || historyPick < historyNow)}
								<p class="hc-small">Older history is deleted once homeCore restarts.</p>
							{/if}
							{#if historyNote}<p class="hc-small" role="status">{historyNote}</p>{/if}
						{/if}
					</div>
				</section>
			</div>

			<section class="hc-panel">
				<div class="hc-panel-head"><h2>Upkeep</h2></div>
				<ul class="hc-list">
					<li class="hc-item">
						<span class="hc-item-body"
							>Restart homeCore<span class="hc-small"
								>Every screen disconnects and automations pause until it’s back.</span
							></span
						>
						<button
							class="hc-btn danger"
							onclick={restartNow}
							disabled={restarting === 'Restarting…'}>Restart</button
						>
					</li>
				</ul>
			</section>
		{/if}
	</SettingsPage>
{/if}

<style>
	.who {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
	}
	.mono {
		font-family: var(--font-mono);
		font-size: 0.92em;
	}
	a.hc-stat {
		color: inherit;
		text-decoration: none;
	}
	a.hc-stat:hover {
		border-color: var(--line-strong);
	}
	/* Tiles share each row evenly, so the last row is never one narrow tile beside a gap. */
	.hc-stats.even {
		display: flex;
		flex-wrap: wrap;
	}
	.hc-stats.even > .hc-stat {
		flex: 1 1 170px;
		min-width: 0;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.stack p {
		margin: 0;
	}
	.pad {
		margin: 0;
		padding: 0 var(--space-4) var(--space-3);
	}
	.levels {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
		gap: var(--space-3);
	}
	.levels .hc-choice {
		cursor: pointer;
	}
	.keep {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.keep > span {
		display: flex;
		flex-direction: column;
		font-size: var(--text-body);
	}
	.inline {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.inline input {
		flex: 1 1 240px;
		font-family: var(--font-mono);
	}
	.choice-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3) var(--space-4);
		padding: var(--space-3) var(--space-4);
		border-top: 1px solid var(--card-line);
	}
	.hc-panel-head + .choice-row {
		border-top: 0;
	}
	.what {
		display: flex;
		flex-direction: column;
		gap: 2px;
		flex: 1 1 260px;
		min-width: 0;
		font-size: var(--text-body);
	}
	.sample {
		flex: none;
		width: 84px;
		text-align: right;
		font-size: var(--text-row);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--ink-2);
	}
	.zone {
		font-size: var(--text-body);
		font-weight: 600;
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
		gap: var(--space-5);
		align-items: start;
	}
	.look {
		color: var(--ink);
		text-decoration: none;
		flex-wrap: nowrap;
	}
	.look:hover {
		background: var(--surface-2);
	}
	li:first-child > .look {
		border-top: 0;
	}
	.look > :global(svg) {
		flex: none;
		color: var(--ink-3);
	}
	.hc-item-body a {
		color: var(--ink);
	}
	.hc-item-body .hc-small {
		display: block;
	}
	.bar {
		height: 8px;
		border-radius: var(--r-pill);
		background: var(--state-good);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--state-info);
	}
	.keepfor {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		padding-top: var(--space-3);
		border-top: 1px solid var(--card-line);
		font-size: var(--text-body);
	}
	@media (max-width: 700px) {
		.sample {
			width: auto;
			text-align: left;
		}
		.sample:empty {
			display: none;
		}
	}
</style>
