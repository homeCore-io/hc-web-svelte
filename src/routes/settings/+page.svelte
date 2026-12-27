<!--
	Settings (A0, 08 §3): the house and the system that runs it, each item
	saying how it stands now, what needs attention first, and a search that
	reaches into homecore.toml's sections too.
-->
<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Search from '@lucide/svelte/icons/search';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Info from '@lucide/svelte/icons/info';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { SETTINGS_ICONS as ICONS } from '#lib/settingsIcons.js';
	import { session } from '#lib/me.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { scenes } from '#lib/scenes.svelte.js';
	import { rotations } from '#lib/rotations.svelte.js';
	import { alerts } from '#lib/alerts.svelte.js';
	import { houseDevices, pluginSceneCount } from '#lib/inventory.js';
	import { isRunning, nameOf, type PluginRecord } from '#lib/plugins.js';
	import StatDraw from '#lib/components/admin/StatDraw.svelte';
	import { alertPips, backupMeter, pluginPips, shareOf, type Draw } from '#lib/statDraw.js';
	import {
		mayOpen,
		SETTINGS,
		BACKUP_DUE_DAYS,
		backupDue,
		daysAgo,
		found,
		matches,
		size,
		uptime,
		type SettingsItem
	} from '#lib/settings.js';
	import { searchText, type Descriptor } from '#lib/descriptor.js';

	// ---- what each can see ----
	const allowed = (item: SettingsItem) => mayOpen(item, (s) => session.can(s), session.isAdmin);

	// ---- how things stand (admin only: these read homeCore's system API) ----
	interface Status {
		version: string;
		uptime_seconds: number;
		last_backup_at: string | null;
		plugins_active: number;
		rules_total: number;
		rules_enabled: number;
		history_db_bytes: number;
		state_db_bytes: number;
	}
	let status = $state<Status | null>(null);
	let people = $state<{ role: string }[] | null>(null);
	let running = $state<number | null>(null);
	let pluginsAll = $state<number | null>(null);
	let pluginList = $state.raw<PluginRecord[]>([]);
	let displays = $state<number | null>(null);
	let modes = $state<{ name: string; on: boolean }[] | null>(null);
	let descriptor = $state<Descriptor | null>(null);

	const get = async <T,>(path: string): Promise<T | null> => {
		const res = await fetch(`/api/v1${path}`).catch(() => null);
		return res?.ok ? ((await res.json()) as T) : null;
	};
	$effect(() => {
		if (session.can('automations:read')) void rotations.load();
	});
	$effect(() => {
		if (!session.isAdmin) return;
		void get<Status>('/system/status').then((s) => (status = s));
		void get<{ role: string }[]>('/auth/users').then((u) => (people = u));
		void get<PluginRecord[]>('/plugins').then((p) => {
			running = p ? p.filter(isRunning).length : null;
			pluginsAll = p ? p.length : null;
			pluginList = p ?? [];
		});
		void get<{ revoked: boolean }[]>('/displays').then(
			(d) => (displays = d ? d.filter((x) => !x.revoked).length : null)
		);
		void get<{ config: { name: string }; state: { attributes: { on?: boolean } } }[]>(
			'/modes'
		).then(
			(m) =>
				(modes = m ? m.map((x) => ({ name: x.config.name, on: !!x.state.attributes.on })) : null)
		);
	});

	// Counted as the Devices page counts them: plugin scenes go with scenes.
	const deviceList = $derived(houseDevices(devices.byId));
	const pluginScenes = $derived(pluginSceneCount(devices.byId));
	const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

	const live = $derived<Record<string, string | undefined>>({
		devices: devices.loaded
			? `${plural(deviceList.length, 'device')} · ${
					deviceList.filter((d) => !d.available).length || 'none'
				} offline`
			: undefined,
		rooms: rooms.list.length ? plural(rooms.list.length, 'room') : undefined,
		rotations: rotations.list.length ? plural(rotations.list.length, 'rotation') : undefined,
		scenes:
			scenes.list.length || pluginScenes
				? [
						scenes.list.length ? plural(scenes.list.length, 'scene') : '',
						pluginScenes ? `${pluginScenes} from plugins` : ''
					]
						.filter(Boolean)
						.join(' · ')
				: undefined,
		modes: modes?.length
			? modes.map((m) => `${m.name} ${m.on ? 'on' : 'off'}`).join(' · ')
			: undefined,
		automations: status
			? `${plural(status.rules_total, 'automation')} · ${status.rules_enabled} on`
			: undefined,
		alerts: alerts.loud.length ? `${plural(alerts.loud.length, 'alert')} now` : undefined,
		displays:
			displays === null ? undefined : displays === 0 ? 'None yet' : plural(displays, 'display'),
		plugins: running !== null ? `${running} running` : undefined,
		people: people
			? `${plural(people.length, 'person', 'people')} · ${plural(
					people.filter((p) => p.role === 'admin').length,
					'admin'
				)}`
			: undefined,
		configuration: descriptor
			? `homecore.toml · ${plural(descriptor.sections.length, 'section')}`
			: undefined,
		data: status
			? status.last_backup_at
				? `Last backup ${daysAgo(status.last_backup_at)}`
				: 'Never backed up'
			: undefined,
		system: status
			? `v${status.version} · up ${uptime(status.uptime_seconds)} · ${size(status.history_db_bytes)} of history`
			: undefined
	});
	const warn = $derived<Record<string, boolean>>({
		alerts: alerts.loud.length > 0,
		data: status !== null && backupDue(status.last_backup_at)
	});

	// ---- what needs attention ----
	const attention = $derived.by(() => {
		const out: { title: string; detail: string; href?: string; action?: string; bad: boolean }[] =
			[];
		if (status && backupDue(status.last_backup_at))
			out.push({
				title: status.last_backup_at
					? `The last backup was ${daysAgo(status.last_backup_at)}`
					: 'No backup is recorded',
				detail:
					'One file with the house’s state, automations, settings and calendars. Keep it somewhere else.',
				href: '/settings/data',
				action: 'Back up now',
				bad: true
			});
		if (people && people.length > 1 && people.every((p) => p.role === 'admin'))
			out.push({
				title: `All ${people.length} people are admins`,
				detail: 'Give family members “Household member”: they use the house, and can’t change it.',
				href: '/settings/people/add',
				action: 'Add a person',
				bad: false
			});
		return out;
	});

	// ---- what needs a look, as figures ----
	const offline = $derived(deviceList.filter((d) => !d.available).length);
	const counts = $derived<Record<string, number>>({
		devices: offline,
		alerts: alerts.loud.length
	});
	interface Stat {
		label: string;
		value: string;
		detail: string;
		href: string;
		bad?: boolean;
		/** The small drawing under the value. */
		draw?: Draw;
	}
	const stats = $derived.by((): Stat[] => {
		const out: Stat[] = [];
		const may = (slug: string) => {
			const item = SETTINGS.find((i) => i.slug === slug);
			return item !== undefined && allowed(item);
		};
		if (devices.loaded && may('devices'))
			out.push({
				label: 'Devices',
				value: String(deviceList.length),
				detail: offline ? `${offline} offline` : 'None offline',
				href: offline ? '/settings/devices?show=offline' : '/settings/devices',
				bad: offline > 0,
				draw: {
					kind: 'meter',
					share: shareOf(deviceList.length - offline, deviceList.length),
					bad: deviceList.length > 0 && offline === deviceList.length
				}
			});
		out.push({
			label: 'Alerts',
			value: String(alerts.loud.length),
			detail: alerts.loud.length ? 'Need a look' : 'None now',
			href: '/alerts',
			bad: alerts.loud.length > 0,
			draw: alertPips(alerts.loud)
		});
		if (status && may('automations')) {
			const off = status.rules_total - status.rules_enabled;
			out.push({
				label: 'Automations',
				value: String(status.rules_total),
				detail: off ? `${off} turned off` : 'All on',
				href: '/settings/automations',
				draw: { kind: 'meter', share: shareOf(status.rules_enabled, status.rules_total) }
			});
		}
		if (running !== null && may('plugins'))
			out.push({
				label: 'Plugins',
				value: pluginsAll !== null ? `${running} of ${pluginsAll}` : String(running),
				detail: 'running',
				href: '/settings/plugins',
				bad: pluginsAll !== null && running < pluginsAll,
				draw: pluginList.length ? pluginPips(pluginList, (p) => nameOf(p)) : undefined
			});
		if (status && may('data')) {
			const due = backupDue(status.last_backup_at);
			out.push({
				label: 'Last backup',
				value: status.last_backup_at ? daysAgo(status.last_backup_at) : 'None recorded',
				detail: due ? 'Back up now' : 'Up to date',
				href: '/settings/data',
				bad: due,
				draw: backupMeter(status.last_backup_at, BACKUP_DUE_DAYS)
			});
		}
		return out;
	});
	const facts = $derived(
		status
			? `homeCore ${status.version} · up ${uptime(status.uptime_seconds)}`
			: 'The house and the system that runs it'
	);

	// ---- search ----
	let query = $state('');
	const status_ = (item: SettingsItem) => live[item.slug] ?? item.detail;
	// Not built yet: what homeCore says now, if anything, and when it arrives.
	const shownStatus = (item: SettingsItem) => {
		if (!item.coming) return status_(item);
		const when = `arrives in ${item.coming.when.split(',')[0]}`;
		const now = live[item.slug];
		return now ? `${now} · ${when}` : when[0]!.toUpperCase() + when.slice(1);
	};
	const groups = $derived(
		(['house', 'system'] as const).map((g) => ({
			id: g,
			title: g === 'house' ? 'House' : 'System',
			items: SETTINGS.filter((i) => i.group === g && allowed(i) && matches(i, query, status_(i)))
		}))
	);
	// homecore.toml's sections, found by their settings (admin only).
	$effect(() => {
		if (!session.isAdmin || descriptor) return;
		void get<{ descriptor: Descriptor }>('/system/config/descriptor').then(
			(d) => (descriptor = d?.descriptor ?? null)
		);
	});
	const configHits = $derived.by(() => {
		const q = query.trim().toLowerCase();
		if (q.length < 2 || !descriptor) return [];
		return descriptor.sections.filter((s) => !s.hidden && found(searchText(s), q)).slice(0, 8);
	});
</script>

{#if !session.can('content:write') && !session.isAdmin}
	<p class="quiet">Settings are for people who may change the house.</p>
{:else}
	<SettingsPage title="Settings" {facts}>
		<label class="search">
			<Search size={18} aria-hidden="true" />
			<input
				type="search"
				bind:value={query}
				placeholder="Find a setting: “backup”, “port”, “pushover”"
				aria-label="Find a setting"
			/>
		</label>

		{#if query === ''}
			{#if stats.length > 1}
				<div class="hc-stats even">
					{#each stats as t (t.label)}
						<a class="hc-stat" class:bad={t.bad} href={t.href}>
							<span class="hc-eyebrow">{t.label}</span>
							<span class="hc-stat-value">{t.value}</span>
							{#if t.draw}<StatDraw draw={t.draw} />{/if}
							<span class="hc-small">{t.detail}</span>
						</a>
					{/each}
				</div>
			{/if}
			{#each attention as a (a.title)}
				<div class="hc-notice" class:bad={a.bad}>
					{#if a.bad}<TriangleAlert size={18} aria-hidden="true" />{:else}<Info
							size={18}
							aria-hidden="true"
						/>{/if}
					<span class="hc-notice-text">
						{a.title}
						<span class="hc-small">{a.detail}</span>
					</span>
					{#if a.href}<a class="hc-btn small" href={a.href}>{a.action}</a>{/if}
				</div>
			{/each}
		{/if}

		<div class="groups">
			{#each groups as g (g.id)}
				{#if g.items.length > 0}
					<section class="hc-panel">
						<div class="hc-panel-head"><h2 class="hc-eyebrow">{g.title}</h2></div>
						<ul class="hc-list">
							{#each g.items as item (item.slug)}
								{@const Icon = ICONS[item.slug]}
								{@const n = counts[item.slug] ?? 0}
								<li>
									<a class="hc-item" href={`/settings/${item.slug}`}>
										<span class="hc-item-icon"
											>{#if Icon}<Icon size={17} strokeWidth={1.9} aria-hidden="true" />{/if}</span
										>
										<span class="hc-item-body">
											{item.label}
											<span class="hc-small" class:warn={warn[item.slug]}>
												{shownStatus(item)}
											</span>
										</span>
										{#if n > 0}<span class="hc-state bad">{n}</span>{/if}
										<ChevronRight size={18} aria-hidden="true" />
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			{/each}
		</div>
		{#if query !== '' && groups.every((g) => g.items.length === 0) && configHits.length === 0}
			<!-- Said once, not under each group. -->
			<section class="hc-panel">
				<div class="hc-empty">
					<strong>Nothing in Settings matches “{query}”</strong>
					Try a shorter word, or the name of what you want to change.
				</div>
			</section>
		{/if}

		{#if configHits.length > 0}
			<section class="hc-panel">
				<div class="hc-panel-head"><h2 class="hc-eyebrow">In Configuration</h2></div>
				<ul class="hc-list">
					{#each configHits as s (s.id)}
						<li>
							<a class="hc-item" href={`/settings/configuration?s=${encodeURIComponent(s.id)}`}>
								<span class="hc-item-icon"
									><SlidersHorizontal size={17} strokeWidth={1.9} aria-hidden="true" /></span
								>
								<span class="hc-item-body">
									{s.title}
									<span class="hc-small">{s.help ?? 'Configuration'}</span>
								</span>
								<ChevronRight size={18} aria-hidden="true" />
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</SettingsPage>
{/if}

<style>
	.search {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		max-width: 520px;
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
		font-size: var(--text-body);
	}
	.groups {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
		gap: var(--space-4);
		align-items: start;
	}
	.hc-list li {
		border-top: 1px solid var(--card-line);
	}
	.hc-list li:first-child {
		border-top: 0;
	}
	a.hc-item {
		flex-wrap: nowrap;
		border-top: 0;
		color: var(--ink);
		text-decoration: none;
	}
	a.hc-item:hover {
		background: color-mix(in srgb, var(--ink) 4%, transparent);
	}
	a.hc-item > :global(svg:last-child) {
		flex: none;
		color: var(--ink-3);
	}
	.hc-item-body {
		display: flex;
		flex-direction: column;
	}
	.hc-item-body .hc-small {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.warn {
		color: var(--state-bad-ink);
	}
	a.hc-stat {
		color: var(--ink);
		text-decoration: none;
	}
	.quiet {
		color: var(--ink-muted);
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
</style>
