<!--
	Data & backups (A6): back up the house — homeCore's file, and this app's
	own pages and Homes — and put a backup back, told first exactly what it
	brings; rules and scenes on their own; the calendars rules check.
-->
<script lang="ts">
	import { momentOf, timeOf } from '#lib/when.js';
	import { onMount } from 'svelte';
	import { onReturn } from '#lib/refresh.js';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Download from '@lucide/svelte/icons/download';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { backupWeek, diskShares, lowDisk } from '#lib/backupWeek.js';
	import ScenesTransfer from '#lib/components/admin/ScenesTransfer.svelte';
	import { session } from '#lib/me.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { backupDue, daysAgo, size } from '#lib/settings.js';
	import {
		addCalendar,
		calendarEvents,
		backUp,
		backUpApp,
		checkRestore,
		checkKept,
		stageKept,
		downloadKept,
		everySaid,
		loadKept,
		loadCalendars,
		loadStatus,
		removeCalendar,
		restartAndWait,
		restoreApp,
		stageRestore,
		uploadCalendar,
		type Calendar,
		type KeptBackups,
		type RestorePlan,
		type Status
	} from '#lib/systemAdmin.js';

	let status = $state<Status | null>(null);
	let calendars = $state<Calendar[] | null>(null);
	let kept = $state.raw<KeptBackups | null>(null);
	async function load() {
		const [s, c, k] = await Promise.all([
			loadStatus(),
			loadCalendars(),
			// An older homeCore hasn't this, and says 404: the card says what it used to.
			loadKept()
		]);
		if (s.ok) status = s.data;
		if (c.ok) calendars = c.data;
		if (k.ok) kept = k.data;
	}
	let keptNote = $state<string | null>(null);
	// More than a week kept: the older ones fold away.
	let older = $state(false);
	async function fetchKept(name: string) {
		const r = await downloadKept(name);
		keptNote = r.ok ? `Saved ${name} to your downloads.` : r.error;
	}
	onMount(() => {
		void load();
		return onReturn(load);
	});

	const due = $derived(status ? backupDue(status.last_backup_at, clock.now) : false);

	const lastSaid = $derived(
		!status
			? ''
			: status.last_backup_at
				? `Last backup ${daysAgo(status.last_backup_at, clock.now)}`
				: 'No backup is recorded'
	);

	// ---- the stats, the week and the disk ----
	const newest = $derived(kept?.backups[0]);
	const auto = $derived((kept?.every_hours ?? 0) > 0);
	const week = $derived(
		kept && auto && kept.backups.length > 0
			? backupWeek(kept.backups, kept.every_hours, clock.now, Math.min(7, Math.max(1, kept.keep)))
			: []
	);
	const missed = $derived(week.filter((d) => d.missed));
	// Bars a day, as tall as that day's backup beside the week's largest.
	const weekMax = $derived(Math.max(1, ...week.map((d) => d.backup?.bytes ?? 0)));
	const backedToday = $derived(
		session.isAdmin &&
			!!status?.last_backup_at &&
			new Date(status.last_backup_at).toDateString() === new Date(clock.now).toDateString()
	);
	const dayName = (t: number, long = false) =>
		new Date(t).toLocaleDateString(undefined, { weekday: long ? 'long' : 'short' });
	const missedSaid = $derived(
		missed.length === 0
			? ''
			: missed.length === 1
				? `No backup on ${dayName(missed[0]!.at, true)}`
				: `No backup on ${missed.length} days: ${missed.map((d) => dayName(d.at)).join(', ')}`
	);
	const disk = $derived(status?.disk ?? null);
	const shares = $derived(
		disk && status ? diskShares(disk, status.history_db_bytes, status.backups_bytes ?? 0) : null
	);
	const low = $derived(disk ? lowDisk(disk, newest?.bytes ?? 0) : null);
	const facts = $derived(
		!session.isAdmin
			? 'The calendars automations check'
			: !status
				? undefined
				: `${lastSaid}${kept?.every_hours ? ` · homeCore makes one ${everySaid(kept.every_hours)}` : ''}`
	);
	/** A fetched calendar not fetched for twice as long as it should be. */
	const stale = (c: Calendar) =>
		!!c.source_url &&
		!!c.refresh_hours &&
		(c.fetched_at === null ||
			clock.now - Date.parse(c.fetched_at) > c.refresh_hours * 2 * 3_600_000);
	// ---- back up ----
	let backing = $state<string | null>(null);
	async function backupNow() {
		backing = 'Making the backup. This can take a minute with a lot of history…';
		const r = await backUp();
		backing = r.ok
			? `Saved ${r.data.filename} (${size(r.data.bytes)}) to your downloads. Keep it somewhere other than this machine.`
			: r.error;
		await load();
	}
	let appBacking = $state<string | null>(null);
	async function backupApp() {
		const r = await backUpApp();
		appBacking = r.ok ? `Saved ${r.data.filename}.` : r.error;
	}

	// ---- restore ----
	// An uploaded file, or one of the backups kept on the house (by name).
	let file = $state<File | string | null>(null);
	let plan = $state<RestorePlan | null>(null);
	let restoreNote = $state<string | null>(null);
	let restoring = $state(false);
	async function chose(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0] ?? null;
		input.value = '';
		plan = null;
		restoreNote = null;
		file = f;
		if (!f) return;
		restoreNote = 'Reading the backup…';
		const r = await checkRestore(f);
		if (!r.ok) {
			file = null;
			return void (restoreNote = r.error);
		}
		plan = r.data;
		restoreNote = null;
	}
	/** A kept backup chosen: what it brings, as for an uploaded one. */
	async function choseKept(name: string) {
		plan = null;
		file = name;
		restoreNote = 'Reading the backup…';
		const r = await checkKept(name);
		if (!r.ok) {
			file = null;
			return void (restoreNote = r.error);
		}
		plan = r.data;
		restoreNote = null;
		document.getElementById('restore')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
	}
	const counts = $derived.by(() => {
		if (!plan) return [];
		const n = (pre: string) => plan!.restored.filter((x) => x.startsWith(pre)).length;
		return [
			'The house’s state: devices, rooms, scenes, people',
			plan.restored.includes('history.db') ? 'Its history' : '',
			n('rules/') ? `${n('rules/')} rules` : '',
			n('config/') ? 'homeCore’s settings and modes' : '',
			n('plugins/') ? `Settings for ${n('plugins/')} plugins` : '',
			n('calendars/') ? 'Its calendars' : ''
		].filter(Boolean);
	});
	async function putBack() {
		if (!file || !plan) return;
		const ok = await ask({
			title: 'Put the house back as this backup has it?',
			body: `Everything changed since ${plan.taken_at ? momentOf(plan.taken_at, Date.now(), true) : 'the backup was taken'} is lost. homeCore restarts to do it.`,
			lost: [
				'Devices, rooms, scenes, rules and people as they are now',
				'History since the backup',
				'Back up now first if you might want any of it'
			],
			go: 'Put it back and restart',
			danger: true,
			typed: 'restore'
		});
		if (!ok) return;
		restoring = true;
		restoreNote = 'Handing the backup to homeCore…';
		const staged = typeof file === 'string' ? await stageKept(file) : await stageRestore(file);
		if (!staged.ok) {
			restoring = false;
			return void (restoreNote = staged.error);
		}
		restoreNote = 'Restarting homeCore to put it in place…';
		const r = await restartAndWait((secs) => (restoreNote = `Waiting for homeCore… ${secs} s`));
		restoring = false;
		restoreNote = r.ok
			? `Done. homeCore is back after ${r.data.secs} seconds, as the backup has it.`
			: `${r.error} The backup is waiting and goes in place when homeCore next starts.`;
		file = null;
		plan = null;
		await load();
	}

	let appNote = $state<string | null>(null);
	async function choseApp(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		input.value = '';
		if (!f) return;
		const ok = await ask({
			title: 'Put this app’s pages and Homes back?',
			body: 'Each page, display and person’s Home in the backup replaces the one here now. Others are left alone. Pictures in it that aren’t here are added; those here are kept.',
			go: 'Put them back',
			danger: true
		});
		if (!ok) return;
		appNote = 'Putting it back…';
		const r = await restoreApp(f);
		appNote = r.ok
			? `Put back ${r.data.restored} documents${r.data.pictures ? ` and added ${r.data.pictures} pictures` : ''}.`
			: r.error;
	}

	// ---- calendars ----
	let url = $state('');
	let calName = $state('');
	let refresh = $state(24);
	let calNote = $state<string | null>(null);
	/** Adding under a name already used replaces that calendar — ask first. */
	async function replaces(name: string): Promise<boolean> {
		if (!calendars?.some((c) => c.id === name)) return true;
		return ask({
			title: `Replace the calendar “${name}”?`,
			body: 'There’s one by that name already. Its events are replaced by these; automations that check it check the new one.',
			go: 'Replace',
			danger: true
		});
	}
	async function add(e: SubmitEvent) {
		e.preventDefault();
		const name = calName.trim() || nameFromUrl(url);
		if (name && !(await replaces(name))) return;
		calNote = 'Fetching it…';
		const r = await addCalendar(url.trim(), calName.trim() || undefined, refresh || undefined);
		calNote = r.ok ? `Added “${r.data.calendar_id}”: ${r.data.event_count} events.` : r.error;
		if (r.ok) url = calName = '';
		await load();
	}
	async function uploadIcs(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		input.value = '';
		if (!f) return;
		// The Name box, if filled, names it; else the file's name does.
		const name = cleanName(calName.trim() || f.name.replace(/\.ics$/i, ''));
		if (!(await replaces(name))) return;
		const r = await uploadCalendar(await f.text(), name);
		if (r.ok) calName = '';
		calNote = r.ok ? `Added “${r.data.calendar_id}”: ${r.data.event_count} events.` : r.error;
		await load();
	}
	async function remove(c: Calendar) {
		const ok = await ask({
			title: `Delete the calendar “${c.id}”?`,
			body: 'Automations that check it find nothing in it from now on.',
			go: 'Delete',
			danger: true
		});
		if (!ok) return;
		const r = await removeCalendar(c.id);
		calNote = r.ok
			? r.data.referencing_rules.length
				? `Removed. These automations still check it: ${r.data.referencing_rules.map((x) => x.rule_name).join(', ')}.`
				: 'Removed.'
			: r.error;
		await load();
	}
	const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
	const ago = (iso: string | null) => (iso ? daysAgo(iso, clock.now) : 'never');
	/** A calendar's name as homeCore keeps it: letters, digits, `-` and `_`. */
	const cleanName = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '_');
	/** The name homeCore gives a fetched calendar with none: the file's, from its address. */
	function nameFromUrl(u: string): string {
		try {
			const last = new URL(u.trim()).pathname.split('/').pop() ?? '';
			return cleanName(last.replace(/\.ics$/i, ''));
		} catch {
			return '';
		}
	}

	// A fetched calendar: fetch it now, or change how often.
	let busyCal = $state<string | null>(null);
	let everyFor = $state<string | null>(null);
	let every = $state(24);
	async function refetch(c: Calendar, hours = c.refresh_hours ?? undefined) {
		if (!c.source_url) return;
		busyCal = c.id;
		const r = await addCalendar(c.source_url, c.id, hours);
		busyCal = null;
		calNote = r.ok ? `Fetched “${c.id}”: ${r.data.event_count} events.` : r.error;
		if (r.ok) {
			everyFor = null;
			delete coming[c.id];
			coming = { ...coming };
			if (showing === c.id) {
				showing = null;
				void toggleComing(c.id);
			}
		}
		await load();
	}
	const howOften = (c: Calendar) =>
		c.refresh_hours
			? `again every ${c.refresh_hours === 24 ? 'day' : `${c.refresh_hours} h`}`
			: 'not again';

	// What's coming up in a calendar, read when asked.
	type Coming = { uid: string; summary: string; start: string; is_all_day: boolean }[];
	let coming = $state<Record<string, Coming | string>>({});
	let showing = $state<string | null>(null);
	/** How many coming events each shows: 8, then more on asking. */
	let shown = $state<Record<string, number>>({});
	async function moreComing(id: string) {
		shown = { ...shown, [id]: (shown[id] ?? 8) + 25 };
		const r = await calendarEvents(id, shown[id]);
		coming = { ...coming, [id]: r.ok ? r.data.events : r.error };
	}
	async function toggleComing(id: string) {
		if (showing === id) return void (showing = null);
		showing = id;
		if (coming[id] && typeof coming[id] !== 'string') return;
		const r = await calendarEvents(id, shown[id] ?? 8);
		coming = { ...coming, [id]: r.ok ? r.data.events : r.error };
	}
	const when = (e: Coming[number]) => {
		const d = new Date(e.start);
		// An all-day event is a date. homeCore 0.1.79 and later send the house's
		// midnight; earlier ones sent midnight UTC — read that one in UTC, or a
		// house west of Greenwich would see the evening before.
		const utcMidnight = e.is_all_day && /T00:00:00(\.0+)?Z$/.test(e.start);
		const day = d.toLocaleDateString(undefined, {
			weekday: 'short',
			day: 'numeric',
			month: 'short',
			...(utcMidnight ? { timeZone: 'UTC' } : {})
		});
		return e.is_all_day ? day : `${day}, ${timeOf(d)}`;
	};
</script>

{#if !session.isAdmin && !session.can('automations:write')}
	<p class="quiet">Backups are for the house’s admins.</p>
{:else}
	<SettingsPage
		title="Data and backups"
		{facts}
		state={backedToday ? { kind: 'good', word: 'Backed up today' } : undefined}
	>
		{#snippet actions()}
			{#if session.isAdmin}
				<button class="hc-btn go" onclick={backupNow} disabled={backing?.startsWith('Making')}
					>Back up now</button
				>
			{/if}
		{/snippet}

		<!-- Backups are admins'; the calendars automations check, anyone who makes them. -->
		{#if session.isAdmin}
			{#if backing}
				<div class="hc-notice" role="status"><span class="hc-notice-text">{backing}</span></div>
			{/if}

			<div class="hc-stats">
				<div class="hc-stat" class:bad={due}>
					<span class="hc-eyebrow">Last backup</span>
					<span class="hc-stat-value"
						>{!status
							? 'Reading'
							: status.last_backup_at
								? cap(daysAgo(status.last_backup_at, clock.now))
								: 'None recorded'}</span
					>
					<span class="hc-small"
						>{status?.last_backup_at
							? `${timeOf(new Date(status.last_backup_at))}${newest ? ` · ${size(newest.bytes)}` : ''}${due ? ' · back up now' : ''}`
							: status
								? 'Back up now'
								: ''}</span
					>
				</div>
				<div class="hc-stat" class:bad={missed.length > 0}>
					<span class="hc-eyebrow">Kept</span>
					<span class="hc-stat-value"
						>{kept
							? auto
								? `${kept.backups.length} of ${kept.keep}`
								: String(kept.backups.length)
							: 'None'}</span
					>
					<span class="hc-small"
						>{missedSaid ||
							(kept?.every_hours
								? `One ${everySaid(kept.every_hours)}`
								: 'No schedule; only when asked')}</span
					>
				</div>
				{#if kept?.dir}
					<div class="hc-stat">
						<span class="hc-eyebrow">Kept in</span>
						<span class="hc-stat-value path">{kept.dir}</span>
						<span class="hc-small">On the house only</span>
					</div>
				{/if}
				{#if disk && shares && status}
					<div class="hc-stat disk" class:bad={!!low}>
						<span class="hc-eyebrow">Disk</span>
						<span class="hc-stat-value"
							>{size(disk.free_bytes)} free
							<span class="of">of {size(disk.total_bytes)}</span></span
						>
						<div
							class="bar"
							role="img"
							aria-label={`History ${size(status.history_db_bytes)}, backups ${size(status.backups_bytes ?? 0)}, everything else ${size(shares.otherBytes)}, ${size(disk.free_bytes)} free`}
						>
							<span class="h" style:width={`${shares.history}%`}></span>
							<span class="b" style:width={`${shares.backups}%`}></span>
							<span class="o" style:width={`${shares.other}%`}></span>
						</div>
						{#if low}<span class="hc-state bad">{low}</span>{/if}
						<span class="legend"
							><span class="k h">History {size(status.history_db_bytes)}</span><span class="k b"
								>Backups {size(status.backups_bytes ?? 0)}</span
							><span class="k o">Everything else {size(shares.otherBytes)}</span></span
						>
					</div>
				{/if}
			</div>

			{#if auto && newest && kept}
				<div class="hc-notice">
					<TriangleAlert size={20} aria-hidden="true" />
					<div class="hc-notice-text">
						Automatic backups stay on the house
						<p class="hc-small why">
							If its disk fails, the house and {kept.backups.length === 1
								? 'its one backup'
								: `all ${kept.backups.length} backups`} go together. Only a backup you take by hand is
							downloaded. Download one now and then, or send copies somewhere else.
						</p>
					</div>
					<button class="hc-btn" onclick={() => fetchKept(newest.name)}
						><Download size={16} aria-hidden="true" />Download the latest</button
					>
				</div>
			{/if}

			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2>Backups on the house</h2>
					<a class="hc-btn small quiet" href="/settings/configuration?s=backup"
						>{kept?.every_hours ? 'Change the schedule' : 'Set a schedule'}</a
					>
				</div>
				{#if week.length > 0}
					<div class="hc-panel-body">
						<ol class="week" aria-label="The last days of backups">
							{#each week as d (d.at)}
								<li class:made={!!d.backup} class:missed={d.missed} class:today={d.today}>
									<span class="dv"
										>{d.backup
											? size(d.backup.bytes)
											: d.missed
												? 'Missed'
												: d.today
													? 'Not yet'
													: 'Not kept'}</span
									>
									<span class="col" aria-hidden="true"
										><span
											class="cell"
											style:height={d.backup
												? `${Math.max(12, Math.round((d.backup.bytes / weekMax) * 100))}%`
												: undefined}
										></span></span
									>
									<span class="dn">{d.today ? 'Today' : dayName(d.at)}</span>
								</li>
							{/each}
						</ol>
					</div>
				{/if}
				{#if kept?.backups.length}
					<ul class="hc-list">
						{#each older ? kept.backups : kept.backups.slice(0, 7) as b, i (b.name)}
							<li class="hc-item">
								<div class="hc-item-body">
									<strong>{momentOf(b.created_at)}</strong>
									<p class="hc-small name">{b.name}</p>
								</div>
								<span class="bytes">{size(b.bytes)}</span>
								{#if i === 0}<span class="hc-state tag good">Latest</span>{/if}
								<button class="hc-btn small" onclick={() => fetchKept(b.name)}>Download</button>
								<button class="hc-btn small" disabled={restoring} onclick={() => choseKept(b.name)}
									>Put back</button
								>
							</li>
						{/each}
					</ul>
					{#if kept.backups.length > 7}
						<p class="foot">
							<button
								type="button"
								class="hc-btn small quiet"
								aria-expanded={older}
								onclick={() => (older = !older)}
								>{older ? 'Show the newest 7' : `Show ${kept.backups.length - 7} older`}</button
							>
						</p>
					{/if}
				{:else}
					<div class="hc-empty">
						<strong>None kept on the house</strong>
						{kept?.every_hours
							? `homeCore makes one ${everySaid(kept.every_hours)} and keeps the newest ${kept.keep}. The first is still to come.`
							: 'homeCore doesn’t back itself up on a schedule. Back up now saves one to your downloads.'}
					</div>
				{/if}
				{#if keptNote}<p class="hc-small foot" role="status">{keptNote}</p>{/if}
				<p class="hc-small foot">
					Each is one file with the house’s state{status
						? ` (${size(status.state_db_bytes)})`
						: ''}, history{status ? ` (${size(status.history_db_bytes)})` : ''}, automations,
					settings and calendars.
				</p>
			</section>
		{/if}

		<section class="hc-panel">
			<div class="hc-panel-head">
				<h2>Calendars</h2>
				<span class="hc-small"
					>Holidays, trash days, school terms. Automations can check whether there’s an event now.</span
				>
			</div>
			{#if calendars?.length}
				<ul class="hc-list">
					{#each calendars as c (c.id)}
						<li class="hc-item cal">
							<div class="hc-item-body">
								{c.id}
								{#if stale(c)}<span class="hc-state bad stale">Not fetched lately</span>{/if}
								<p class="hc-small">
									{c.upcoming_count} coming up of {c.event_count} · {c.source_url
										? `fetched ${ago(c.fetched_at)}${'refresh_hours' in c ? `, ${howOften(c)}` : ''}`
										: 'uploaded'}
								</p>
							</div>
							<div class="acts">
								<button
									class="hc-btn small"
									aria-expanded={showing === c.id}
									onclick={() => toggleComing(c.id)}
									>{showing === c.id ? 'Hide' : 'What’s coming'}</button
								>
								{#if c.source_url && 'refresh_hours' in c}
									<button
										class="hc-btn small"
										disabled={busyCal === c.id}
										onclick={() => refetch(c)}>{busyCal === c.id ? 'Fetching' : 'Fetch now'}</button
									>
									<button
										class="hc-btn small"
										aria-expanded={everyFor === c.id}
										onclick={() => {
											everyFor = everyFor === c.id ? null : c.id;
											every = c.refresh_hours ?? 24;
										}}>How often</button
									>
								{/if}
								<button class="hc-btn small quiet danger" onclick={() => remove(c)}>Delete</button>
							</div>
						</li>
						{#if everyFor === c.id}
							<li class="hc-item coming">
								<form
									class="every"
									onsubmit={(e) => {
										e.preventDefault();
										void refetch(c, every > 0 ? every : undefined);
									}}
								>
									<label class="hc-small refresh"
										>Fetch it again every <input
											class="hc-input"
											type="number"
											min="0"
											bind:value={every}
											aria-label="Hours"
										/> hours (0 for never)</label
									>
									<button class="hc-btn go small" type="submit" disabled={busyCal === c.id}
										>Save</button
									>
								</form>
							</li>
						{/if}
						{#if showing === c.id}
							{@const list = coming[c.id]}
							<li class="hc-item coming">
								{#if list === undefined}
									<span class="hc-small">Reading it…</span>
								{:else if typeof list === 'string'}
									<span class="hc-state bad">{list}</span>
								{:else if list.length === 0}
									<span class="hc-small">Nothing coming up.</span>
								{:else}
									<ol>
										{#each list as e (e.uid + e.start)}
											<li><span class="day">{when(e)}</span> {e.summary || '(no title)'}</li>
										{/each}
									</ol>
									{#if list.length >= (shown[c.id] ?? 8) && list.length < c.upcoming_count}
										<button class="hc-btn small" onclick={() => moreComing(c.id)}>More</button>
									{/if}
								{/if}
							</li>
						{/if}
					{/each}
				</ul>
			{:else if calendars}
				<div class="hc-empty">
					<strong>No calendars yet</strong>
					Add one by its web address, or upload an .ics file.
				</div>
			{/if}
			<div class="hc-panel-body stack addcal">
				<form class="add" onsubmit={add}>
					<label class="hc-field url">
						<span class="hc-label">A calendar’s web address (.ics)</span>
						<input class="hc-input" type="url" bind:value={url} placeholder="https://" required />
					</label>
					<label class="hc-field">
						<span class="hc-label">Name (optional, for an upload too)</span>
						<input class="hc-input" bind:value={calName} />
					</label>
					<label class="hc-field hours">
						<span class="hc-label">Fetch again every (hours)</span>
						<input class="hc-input" type="number" min="0" bind:value={refresh} />
					</label>
					<button class="hc-btn go" type="submit">Add</button>
					<label class="hc-btn file"
						>Upload an .ics file<input
							type="file"
							accept=".ics,text/calendar"
							onchange={uploadIcs}
						/></label
					>
				</form>
				{#if calNote}<p class="hc-small" role="status">{calNote}</p>{/if}
			</div>
		</section>

		{#if session.isAdmin}
			<section class="hc-panel" id="restore">
				<div class="hc-panel-head">
					<h2>Restore</h2>
				</div>
				<div class="hc-panel-body stack">
					<p class="hc-small">
						Put the house back as a backup has it. You’re told what it brings before anything
						happens.
					</p>
					{#if !plan}
						<!-- Neutral: choosing a file risks nothing; the danger is asked at Restore (#68). -->
						<label class="hc-btn file"
							>Choose a backup file<input
								type="file"
								accept=".zip,application/zip"
								onchange={chose}
							/></label
						>
					{:else}
						<div class="plan">
							<strong
								>A backup from {plan.taken_at
									? momentOf(plan.taken_at, Date.now(), true)
									: 'an unknown time'}</strong
							>
							<ul>
								{#each counts as c (c)}<li>{c}</li>{/each}
							</ul>
							{#if plan.skipped.length}<span class="hc-small"
									>Left out: {plan.skipped.join(', ')} (not for this homeCore).</span
								>{/if}
						</div>
						<div class="acts">
							<button class="hc-btn" onclick={backupNow}>Back up now first</button>
							<button class="hc-btn danger" onclick={putBack} disabled={restoring}
								>Put it back</button
							>
							<button
								class="hc-btn quiet"
								onclick={() => ((plan = null), (file = null))}
								disabled={restoring}>Cancel</button
							>
						</div>
					{/if}
					{#if restoreNote}<p class="hc-small" role="status">{restoreNote}</p>{/if}
				</div>
			</section>

			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2>This app’s pages, Homes and pictures</h2>
				</div>
				<div class="hc-panel-body stack">
					<p class="hc-small">
						This app’s own pages, displays, everyone’s Home and the pictures library are kept apart
						from homeCore, so a backup of the house doesn’t hold them. Save them too.
					</p>
					<div class="acts">
						<button class="hc-btn" onclick={backupApp}
							><Download size={16} aria-hidden="true" />Save a copy</button
						>
						<label class="hc-btn file"
							>Put a saved copy back<input
								type="file"
								accept=".tar,application/x-tar,.json,application/json"
								onchange={choseApp}
							/></label
						>
					</div>
					{#if appBacking}<p class="hc-small" role="status">{appBacking}</p>{/if}
					{#if appNote}<p class="hc-small" role="status">{appNote}</p>{/if}
				</div>
			</section>

			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2>Automations and scenes, on their own</h2>
				</div>
				<div class="hc-panel-body stack">
					<p class="hc-small">
						As JSON, to keep a copy, move them to another homeCore, or look through them.
					</p>
					<ScenesTransfer>
						<a class="hc-btn" href="/settings/automations">Export or import automations</a>
					</ScenesTransfer>
				</div>
			</section>
		{/if}
	</SettingsPage>
{/if}

<style>
	.quiet {
		color: var(--ink-muted);
	}
	.path {
		font-family: var(--font-num);
		font-size: var(--text-small);
		line-height: 18px;
		font-weight: 500;
		overflow-wrap: anywhere;
	}
	.of {
		font-size: var(--text-small);
		font-weight: 500;
		color: var(--ink-muted);
	}
	/* The disk: history, backups and the rest in use; what's left is free. */
	.bar {
		display: flex;
		height: 8px;
		margin: var(--space-1) 0;
		border-radius: var(--r-pill);
		overflow: hidden;
		background: var(--surface-2);
	}
	.bar span {
		min-width: 4px;
	}
	.h {
		--c: var(--state-info);
	}
	.b {
		--c: var(--state-on);
	}
	.o {
		--c: var(--line-strong);
	}
	.bar span {
		background: var(--c);
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 2px var(--space-3);
		font-size: var(--text-small);
		color: var(--ink-muted);
	}
	.k::before {
		content: '';
		display: inline-block;
		width: 8px;
		height: 8px;
		margin-right: 6px;
		border-radius: 2px;
		background: var(--c);
	}
	.why {
		margin: 2px 0 0;
		font-weight: 500;
	}
	/* The week: a cell a day, filled when a backup made that day is kept. */
	.week {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.week li {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-1);
		min-width: 0;
		font-size: var(--text-small);
		color: var(--ink-muted);
	}
	.week .dn,
	.week .dv {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.col {
		display: flex;
		align-items: flex-end;
		justify-content: center;
		width: 100%;
		height: 56px;
	}
	.cell {
		width: 100%;
		max-width: 56px;
		height: 12px;
		border-radius: var(--r-s);
		border: 1px dashed var(--line-strong);
	}
	.week .dv,
	.bytes {
		font-family: var(--font-num);
	}
	.bytes {
		font-size: var(--text-small);
		color: var(--ink-muted);
		white-space: nowrap;
	}
	.name {
		overflow-wrap: anywhere;
	}
	.made .cell {
		border: 1px solid var(--state-good);
		background: var(--state-good-bg);
	}
	.missed .cell {
		border: 1px solid var(--state-bad);
		background: var(--state-bad-bg);
	}
	.missed .dv {
		color: var(--state-bad-ink);
		font-weight: 600;
	}
	.today .dn {
		color: var(--ink);
		font-weight: 600;
	}
	.foot {
		margin: 0;
		padding: var(--space-3) var(--space-4);
		border-top: 1px solid var(--card-line);
	}
	.stack {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
	}
	.stack > p {
		margin: 0;
	}
	.file {
		cursor: pointer;
	}
	.file input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}
	.file:focus-within {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.plan {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		align-self: stretch;
		padding: var(--space-3);
		border-radius: var(--r-m);
		background: var(--surface-2);
	}
	.plan ul {
		margin: 0;
		padding-left: 18px;
		font-size: var(--text-body);
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	/* A calendar: its facts keep their room; the buttons go under on a narrow page. */
	.cal .hc-item-body {
		flex: 1 1 260px;
	}
	.stale {
		margin-left: var(--space-2);
		font-size: var(--text-small);
		font-weight: 600;
	}
	.coming {
		background: var(--surface-2);
	}
	.coming ol {
		flex: 1 1 100%;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-body);
	}
	.coming ol li {
		padding: 2px 0;
	}
	.day {
		display: inline-block;
		min-width: 132px;
		color: var(--ink-muted);
		font-variant-numeric: tabular-nums;
	}
	.every {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}
	.refresh {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.refresh input {
		width: 84px;
	}
	.addcal {
		border-top: 1px solid var(--card-line);
	}
	.add {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-3);
		align-self: stretch;
	}
	.add .hc-field {
		flex: 1 1 200px;
	}
	.add .url {
		flex: 2 1 280px;
	}
	.add .hours {
		flex: 0 1 180px;
	}
	.hc-panel-head .hc-small {
		flex: 1 1 240px;
		text-align: right;
	}
	@media (max-width: 700px) {
		.hc-panel-head .hc-small {
			text-align: left;
		}
		.day {
			min-width: 0;
			margin-right: var(--space-2);
		}
	}
</style>
