<!--
	Time rules for alerts (C9): "the garage door open after 22:00", "the front
	door unlocked for 30 minutes". homeCore checks them whether or not any
	screen is open, and raises and clears the alert (M6, H4). The built-in
	ones — wet, smoke, offline, jammed, low battery — need no rule.

	One form adds a rule or changes one (tap its row): several devices that
	share the state, and a name of your own or one made from what it watches.

	From homeCore 0.1.81 a rule can watch a reading go over or under a line
	and tell a notification channel, and what's been ignored (from Alerts)
	is listed here to show again.

	Under each rule, each of homeCore's own kinds and each plugin's kind of
	alert, "When it happens:" names the automations it starts — worked out
	by homeCore from their triggers, so ones made by hand are there too — and
	"+ Do something…" makes another. Deleting a rule that starts some asks
	what becomes of them.
-->
<script lang="ts">
	import TimeField from '#lib/components/pick/TimeField.svelte';
	import { momentOf } from '#lib/when.js';
	import { alertKinds, pluginName } from '#lib/alertKinds.svelte.js';
	$effect(() => alertKinds.ensure());
	import { readingText, shownUnit } from '#lib/units.js';
	import { onMount, tick } from 'svelte';
	import { onReturn } from '#lib/refresh.js';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import Bell from '@lucide/svelte/icons/bell';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import OctagonAlert from '@lucide/svelte/icons/octagon-alert';
	import Info from '@lucide/svelte/icons/info';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Droplet from '@lucide/svelte/icons/droplet';
	import AlarmSmoke from '@lucide/svelte/icons/alarm-smoke';
	import CloudAlert from '@lucide/svelte/icons/cloud-alert';
	import WifiOff from '@lucide/svelte/icons/wifi-off';
	import Lock from '@lucide/svelte/icons/lock';
	import BatteryLow from '@lucide/svelte/icons/battery-low';
	import { groupKinds } from '#lib/alertKindGroups.js';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { alerts } from '#lib/alerts.svelte.js';
	import { minutes, spans } from '#lib/modes.js';
	import { minutesOf } from '#lib/when.js';
	import { devices } from '#lib/devices.svelte.js';
	import { displayName } from '#lib/devices.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { placeName } from '#lib/summary.js';
	import { session } from '#lib/me.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import {
		describeIgnore,
		describeRule,
		devicesFor,
		levelChoices,
		levelLabel,
		fromLevel,
		toLevel,
		alertRuleTrouble,
		ranOut,
		ruleName,
		sameState,
		stateChoices,
		tryWords,
		type AlertIgnore,
		type AlertRule,
		type StateChoice
	} from '#lib/alerts.js';
	import { removedId, removedLabel } from '#lib/removedDevices.js';
	import {
		alertIgnores,
		createAlertRule,
		deleteAlertRule,
		saveAlertRule,
		tryAlertRule,
		unignore
	} from '#lib/admin.js';
	import { core } from '#lib/core.svelte.js';
	import { listOf, refusal } from '#lib/refusals.js';
	import { clock } from '#lib/clock.svelte.js';
	import { loadConfig } from '#lib/config.js';
	import { channelsOf } from '#lib/notify.js';
	import { alertLinks } from '#lib/alertLinks.svelte.js';
	import { houseNames } from '#lib/alertNames.svelte.js';
	import {
		OWN,
		OWN_KINDS,
		bySource,
		kindSource,
		linkName,
		pluginKey,
		pluginSource,
		ruleSource,
		scopesForKind,
		scopesForPluginKind,
		scopesForRule,
		type AutomationAlerts,
		type Scope,
		type Start
	} from '#lib/alertStarts.js';
	import { alertRuleStarts, deleteAlertRuleWith, type RuleStarts } from '#lib/admin.js';
	import DoSomething from '#lib/components/DoSomething.svelte';

	let rules = $state<AlertRule[] | null>(null);
	let ignores = $state<AlertIgnore[] | null>(null);
	let trouble = $state<string | null>(null);
	/** Why the rules couldn't be read; while this and `rules` are both null, they're loading. */
	let rulesTrouble = $state<string | null>(null);
	const reload = async () => {
		const [got, ig] = await Promise.all([listOf<AlertRule[]>('/alert-rules'), alertIgnores()]);
		ignores = ig;
		if (got.ok) {
			rules = got.value;
			rulesTrouble = null;
		} else if (rules === null) {
			// A homeCore before 0.1.76 has no rules at all; say so only when it's known.
			rulesTrouble =
				got.status === 404 || core.older('0.1.76')
					? 'This homeCore doesn’t check alert rules yet. It needs v0.1.76 or later.'
					: refusal(got.status, 'alert rules');
		}
	};
	// Levels and channels are homeCore 0.1.81's; channel names are in its
	// settings, which only an admin reads.
	const newer = $derived(core.since('0.1.81'));
	/** Trying a rule, a rule in a mode, and quiet kinds (homeCore 0.3.18). */
	const has318 = $derived(core.since('0.3.18'));
	let channels = $state<string[]>([]);
	onMount(() => {
		void reload();
		void alertLinks.load();
		const stop = onReturn(() => {
			void alertLinks.load();
			return reload();
		});
		if (session.isAdmin)
			void loadConfig().then((got) => {
				if (typeof got !== 'string') channels = channelsOf(got.config.parsed).map((c) => c.name);
			});
		return stop;
	});

	const all = $derived(
		Object.values(devices.byId)
			.filter((d) => stateChoices(d).length > 0 || (newer && levelChoices(d).length > 0))
			.sort((a, b) => displayName(a).localeCompare(displayName(b)))
	);
	const label = (d: (typeof all)[number]) =>
		`${displayName(d)} · ${placeName(d, rooms.list, 'no room')}`;
	// A device deleted from under a rule is left as `DELETED:<id>` (homeCore 0.3.28).
	const nameOf = (id: string) => {
		const gone = removedId(id);
		return gone ? removedLabel(gone) : devices.byId[id] ? displayName(devices.byId[id]) : id;
	};

	/** A rule's state, in the device's words. */
	function stateOf(r: AlertRule): string {
		// Saved wording, tidied: "14 °F" from before degrees sat against the number.
		if (r.state_label) return r.state_label.replace(/(\d) °([CF])\b/g, '$1°$2');
		if (r.op === 'above' || r.op === 'below') return `${r.attribute} ${r.op} ${String(r.value)}`;
		if (r.op === 'ne') return `${r.attribute} isn’t ${String(r.value)}`;
		const d = devices.byId[r.device_ids[0] ?? ''];
		const c = d && stateChoices(d).find((c) => sameState(c, r));
		return c?.label ?? `${r.attribute} is ${String(r.value)}`;
	}
	const devicesOf = (r: AlertRule) => r.device_ids.map(nameOf).join(', ');

	// ---- the form: a new rule, or one being changed ----
	let editing = $state<AlertRule | null>(null);
	let name = $state('');
	let ids = $state<string[]>(['']);
	let stateKey = $state('');
	let after = $state('');
	let until = $state('');
	let forMinutes = $state<number | null>(null);
	let critical = $state(false);
	let level = $state<number | null>(null);
	let notify = $state('');
	/** Only between two times, or any time: the times show when it is. */
	let between = $state(false);
	/** Only while a mode is on (or off): the mode's device id, and which. */
	let inMode = $state(false);
	let modeId = $state('');
	let modeOn = $state(true);
	const modeList = $derived(
		Object.values(devices.byId)
			.filter((d) => d.device_id.startsWith('core.mode_'))
			.map((d) => ({ id: d.device_id, name: displayName(d) }))
			.sort((a, b) => a.name.localeCompare(b.name))
	);
	const modeNameOf = (id: string | null | undefined) =>
		id ? (modeList.find((m) => m.id === id)?.name ?? id) : undefined;
	/** What trying a rule said: the form's, or a saved rule's by id. */
	let tried = $state<{ id: string; text: string; raises: boolean; failed?: boolean } | null>(null);
	let trying = $state('');
	async function tryIt(id: string, rule: Omit<AlertRule, 'id'>) {
		trying = id;
		const got = await tryAlertRule(rule);
		trying = '';
		tried =
			typeof got === 'string'
				? { id, text: got, raises: false, failed: true }
				: { id, text: tryWords(got.devices, nameOf), raises: got.would_raise };
	}
	let saving = $state(false);
	let form = $state<HTMLElement | undefined>(undefined);

	const keyOf = (c: Pick<StateChoice, 'attribute' | 'value'> & { op?: string }) =>
		c.op === 'above' || c.op === 'below'
			? `${c.attribute}~${c.op}`
			: `${c.attribute}=${JSON.stringify(c.value)}`;
	const first = $derived(devices.byId[ids[0] ?? '']);
	// The first device's states — and, when changing a rule, its own state even
	// if the device no longer reports it, so a save never quietly changes it.
	const choices = $derived.by(() => {
		const out = first ? [...stateChoices(first), ...(newer ? levelChoices(first) : [])] : [];
		const r = editing;
		if (r && !out.some((c) => sameState(c, r)))
			out.push({
				attribute: r.attribute,
				value: r.value,
				label: stateOf(r),
				...(r.op === 'above' || r.op === 'below' ? { op: r.op } : {})
			});
		return out;
	});
	const chosen = $derived(choices.find((c) => keyOf(c) === stateKey));
	// More devices: those with the same state that aren't in the rule yet.
	const others = $derived(
		chosen ? devicesFor(all, chosen).filter((d) => !ids.includes(d.device_id)) : []
	);
	/** The chosen state in words: a level's with its number. */
	const stateWords = $derived(
		!chosen ? '' : chosen.op ? (level === null ? '' : levelLabel(chosen, level)) : chosen.label
	);
	const said = $derived(
		stateWords
			? describeRule(
					{
						after: (between && after) || null,
						until: (between && until) || null,
						for_minutes: forMinutes,
						mode_on: modeOn
					},
					stateWords,
					inMode ? modeNameOf(modeId) : undefined
				)
			: ''
	);
	const picked = $derived(ids.filter((id) => id !== ''));
	const autoName = $derived(said ? ruleName(picked.map(nameOf), said) : '');

	// ---- the form's own pieces ----
	const hours = $derived.by(() => {
		const a = minutes(after);
		const u = minutes(until);
		return between && a !== null && u !== null && a !== u ? spans(a, u) : [];
	});
	const STEPS = [1, 2, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1440];
	function stepFor(by: 1 | -1) {
		const now = forMinutes ?? 0;
		const next = by > 0 ? STEPS.find((n) => n > now) : [...STEPS].reverse().find((n) => n < now);
		forMinutes = next ?? (by > 0 ? 1440 : null);
	}
	const forText = $derived(
		!forMinutes
			? 'right away'
			: forMinutes < 60
				? `${forMinutes} min`
				: forMinutes % 60 === 0
					? `${forMinutes / 60} h`
					: `${Math.floor(forMinutes / 60)} h ${forMinutes % 60} min`
	);
	const tellChoices = $derived([
		{ id: '', label: 'No one' },
		{ id: 'all', label: 'Every channel' },
		...channels.map((c) => ({ id: c, label: c })),
		...(notify && notify !== 'all' && !channels.includes(notify)
			? [{ id: notify, label: notify }]
			: [])
	]);
	const shownName = $derived(name.trim() || autoName);
	const missing = $derived(
		!chosen
			? 'Choose what to watch.'
			: picked.length === 0
				? 'Pick at least one device.'
				: chosen.op && level === null
					? 'Give it a level.'
					: ''
	);

	// ---- plugins' kinds, one plugin at a time ----
	let fromPlugin = $state('');
	const pluginTally = $derived.by(() => {
		const by = new Map<string, number>();
		for (const k of alertKinds.list) by.set(k.plugin_id, (by.get(k.plugin_id) ?? 0) + 1);
		return [...by.entries()]
			.map(([id, n]) => ({ id, label: pluginName(id), n }))
			.sort((a, b) => a.label.localeCompare(b.label));
	});
	const shownKinds = $derived(
		alertKinds.list.filter((k) => !fromPlugin || k.plugin_id === fromPlugin)
	);
	// A header per plugin, with how its kinds are set; folded ones stay folded as settings change.
	const kindGroups = $derived(groupKinds(shownKinds, pluginName));
	let folded = $state<Record<string, boolean>>({});
	const SEVERITY = {
		error: { word: 'Error', mark: OctagonAlert },
		warning: { word: 'Warning', mark: TriangleAlert },
		info: { word: 'Information', mark: Info }
	} as const;
	// homeCore's own kinds, each with its mark.
	const OWN_MARK = {
		wet: Droplet,
		smoke: AlarmSmoke,
		carbon_monoxide: CloudAlert,
		offline: WifiOff,
		jammed: Lock,
		low_battery: BatteryLow
	} as const;
	const facts = $derived(
		[
			'What becomes an alert, who is told, and what happens next',
			rules
				? rules.length === 1
					? 'one rule of your own'
					: rules.length === 0
						? 'no rules of your own'
						: `${rules.length} rules of your own`
				: '',
			`${OWN_KINDS.length} built in`,
			alertKinds.list.length ? `${alertKinds.list.length} from plugins` : ''
		]
			.filter(Boolean)
			.join(' · ')
	);

	function reset() {
		between = false;
		inMode = false;
		modeId = '';
		modeOn = true;
		tried = null;
		editing = null;
		name = '';
		ids = [''];
		stateKey = '';
		after = until = '';
		forMinutes = null;
		critical = false;
		level = null;
		notify = '';
	}
	async function change(r: AlertRule) {
		editing = r;
		// A removed device isn't one to keep: the form starts with those still there.
		const there = r.device_ids.filter((x) => !removedId(x));
		ids = there.length ? there : [''];
		stateKey = keyOf(r);
		after = r.after ?? '';
		until = r.until ?? '';
		forMinutes = r.for_minutes ?? null;
		between = !!(r.after || r.until);
		inMode = !!r.mode;
		modeId = r.mode ?? '';
		modeOn = r.mode_on !== false;
		critical = r.severity === 'critical';
		// The line in the person's units: a rule kept at 30 °C is changed as 86 °F.
		const unit = devices.byId[r.device_ids[0] ?? '']?.schema?.attributes?.[r.attribute]?.unit;
		level = r.op === 'above' || r.op === 'below' ? fromLevel({ unit }, Number(r.value)) : null;
		notify = r.notify ?? '';
		// A name its maker typed stays theirs; one the app made follows the rule.
		const made = [
			ruleName(r.device_ids.map(nameOf), describeRule(r, stateOf(r))),
			`${nameOf(r.device_ids[0] ?? '')}: ${describeRule(r, stateOf(r))}`
		];
		name = made.includes(r.name) ? '' : r.name;
		trouble = null;
		await tick();
		form?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
	function firstDevice(id: string) {
		// Another device with the same state keeps the rule; otherwise choose the state again.
		const keep = chosen !== undefined && devicesFor(all, chosen).some((d) => d.device_id === id);
		ids = keep ? [id, ...ids.slice(1).filter((x) => x !== id)] : [id];
		if (!keep) stateKey = '';
	}

	/** The form as a rule, or null while it can't be one yet. */
	function draft() {
		if (!chosen || picked.length === 0 || (chosen.op && level === null)) return null;
		return {
			name: name.trim() || autoName,
			enabled: editing?.enabled ?? true,
			device_ids: picked,
			attribute: chosen.attribute,
			value: chosen.op && level !== null ? toLevel(chosen, level) : chosen.value,
			// Only a level says how it compares: an older homeCore never sees `op`.
			...(chosen.op ? { op: chosen.op } : {}),
			...(newer ? { notify: notify || null } : {}),
			state_label: stateWords,
			after: (between && after) || null,
			until: (between && until) || null,
			for_minutes: forMinutes || null,
			// Only when chosen: an older homeCore never sees `mode`.
			...(inMode && modeId
				? { mode: modeId, mode_on: modeOn }
				: editing?.mode
					? { mode: null }
					: {}),
			severity: critical ? ('critical' as const) : ('warning' as const)
		};
	}
	async function submit(e: SubmitEvent) {
		e.preventDefault();
		const body = draft();
		if (!body) return;
		saving = true;
		trouble = editing ? await saveAlertRule({ ...editing, ...body }) : await createAlertRule(body);
		saving = false;
		if (trouble === null) {
			reset();
			await reload();
		}
	}

	async function toggle(r: AlertRule) {
		trouble = await saveAlertRule({ ...r, enabled: !r.enabled });
		await reload();
	}
	async function show(i: AlertIgnore) {
		trouble = await unignore(i.id);
		await reload();
	}
	const ruleNameOf = (id: string) => rules?.find((r) => r.id === id)?.name;
	const day = (iso: string) => momentOf(iso);

	// ---- what each alert starts ----
	const names = $derived(houseNames(rules ?? []));
	const starts = $derived(bySource(alertLinks.list));
	const startsOf = (key: string) => starts.get(key) ?? [];
	const automationHref = (x: AutomationAlerts) =>
		`/settings/automations/${encodeURIComponent(x.id)}`;
	let doing = $state<{
		title: string;
		scopes: Scope[];
		tie: Start['tie'];
		href: string;
	} | null>(null);

	// ---- deleting a rule that starts automations ----
	let deleting = $state<{ rule: AlertRule; list: (RuleStarts & { also: string })[] } | null>(null);
	let deleteDialog = $state<HTMLDialogElement>();
	let done = $state<{ title: string; text: string } | null>(null);
	$effect(() => {
		if (deleting && deleteDialog && !deleteDialog.open) deleteDialog.showModal();
	});
	/** What else starts an automation besides this rule: "also starts on “Power cut”". */
	function alsoOf(id: string, ruleId: string): string {
		const x = alertLinks.byId(id);
		if (!x) return 'it has another trigger';
		const others = x.links
			.filter((l) => l.filter.rule_id !== ruleId)
			.map((l) => linkName(l, names));
		if (x.other_triggers > 0) others.push('something else');
		return others.length ? `also starts on ${[...new Set(others)].join(', or ')}` : '';
	}

	async function remove(r: AlertRule) {
		const list = await alertRuleStarts(r.id);
		if (list && list.length) {
			done = null;
			deleting = {
				rule: r,
				list: list.map((x) => ({ ...x, also: x.keeps_running ? alsoOf(x.id, r.id) : '' }))
			};
			return;
		}
		if (!(await ask({ title: `Delete “${r.name}”?`, go: 'Delete', danger: true }))) return;
		trouble = await deleteAlertRule(r.id);
		if (editing?.id === r.id) reset();
		await reload();
	}

	async function deleteWith(mode: 'delete' | 'disable') {
		if (!deleting) return;
		const { rule, list } = deleting;
		const got = await deleteAlertRuleWith(rule.id, mode);
		deleteDialog?.close();
		deleting = null;
		if (typeof got === 'string') {
			trouble = got;
			return;
		}
		const q = (xs: { name: string }[]) => xs.map((x) => `“${x.name}”`).join(', ');
		const stays = got.kept
			.map((k) => {
				const also = list.find((x) => x.id === k.id)?.also ?? '';
				return `“${k.name}” stays: it ${also || 'has another trigger'}, so only its “${rule.name}” trigger was removed.`;
			})
			.join(' ');
		done =
			mode === 'delete'
				? {
						title: got.deleted.length
							? `Deleted the rule and ${q(got.deleted)}`
							: 'Deleted the rule',
						text: stays
					}
				: {
						title: got.disabled.length
							? 'Deleted the rule; kept its automations, turned off'
							: 'Deleted the rule',
						text: [
							got.disabled.length
								? 'They keep their steps, so a new trigger brings them back.'
								: '',
							stays
						]
							.filter(Boolean)
							.join(' ')
					};
		if (editing?.id === rule.id) reset();
		await Promise.all([reload(), alertLinks.load()]);
	}
</script>

{#snippet strip(
	linked: AutomationAlerts[],
	start: { title: string; scopes: Scope[]; tie: Start['tie']; href: string } | null,
	waiting: string
)}
	{#if linked.length || start}
		<div class="strip">
			<span class="hc-small">{linked.length ? 'Starts' : 'Starts nothing'}</span>
			{#each linked as x (x.id)}
				<a class="hc-chip" class:muted={!x.enabled || !!waiting} href={automationHref(x)}
					>{x.name}</a
				>
			{/each}
			{#if waiting && linked.length}<span class="hc-small">{waiting}</span>{/if}
			{#if start}
				<button type="button" class="hc-btn small" onclick={() => (doing = start)}
					>Do something</button
				>
			{/if}
		</div>
	{/if}
{/snippet}

{#if doing}
	<DoSomething
		title={doing.title}
		scopes={doing.scopes}
		tie={doing.tie}
		href={doing.href}
		onclose={() => (doing = null)}
	/>
{/if}

{#if deleting}
	<dialog
		class="ask"
		bind:this={deleteDialog}
		aria-labelledby="del-title"
		oncancel={(e) => {
			e.preventDefault();
			deleteDialog?.close();
		}}
		onclose={() => (deleting = null)}
	>
		<div class="ask-body">
			<h2 id="del-title">Delete “{deleting.rule.name}”?</h2>
			<p>
				It starts {deleting.list.length === 1
					? 'an automation'
					: `${deleting.list.length} automations`}. Without the rule {deleting.list.length === 1
					? 'it'
					: 'they'} can never run.
			</p>
			<ul class="starts">
				{#each deleting.list as x (x.id)}
					<li>
						<span>{x.name}</span>{#if x.also}<small>{x.also}</small>{/if}
					</li>
				{/each}
			</ul>
			{#if deleting.list.some((x) => x.keeps_running)}
				<p class="quiet">
					An automation with another trigger keeps running on that one; only its “{deleting.rule
						.name}” trigger goes.
				</p>
			{/if}
			<div class="choices">
				<button type="button" class="danger" onclick={() => deleteWith('delete')}
					>Delete the rule and its automations</button
				>
				<button type="button" class="ghost" onclick={() => deleteWith('disable')}
					>Delete the rule, keep the automations turned off</button
				>
				<button type="button" class="cancel" onclick={() => deleteDialog?.close()}>Cancel</button>
			</div>
		</div>
	</dialog>
{/if}

{#if !session.can('automations:write')}
	<p class="quiet">Settings are for people who may change the house.</p>
{:else}
	<SettingsPage title="Alert rules" {facts}>
		{#snippet actions()}
			<a class="hc-btn" href="/alerts"
				><Bell size={15} aria-hidden="true" />See alerts now{#if alerts.loud.length}<span
						class="hc-state bad">{alerts.loud.length}</span
					>{/if}</a
			>
		{/snippet}

		{#if trouble}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{trouble}</span></div>
		{/if}

		{#if rules === null}
			{#if rulesTrouble}
				<div class="hc-notice" role="alert"><span class="hc-notice-text">{rulesTrouble}</span></div>
			{:else}
				<p class="quiet" role="status">Loading…</p>
			{/if}
		{:else}
			<section class="hc-panel" bind:this={form}>
				<div class="hc-panel-head">
					<h2 class="hc-section-title">{editing ? 'Change the rule' : 'New rule'}</h2>
					<span class="hc-small">Reads as a sentence; each piece is a choice</span>
				</div>
				<form class="hc-panel-body maker" onsubmit={submit}>
					<div class="pieces">
						<div class="piece">
							<span class="key">When</span>
							<div class="vals">
								<select
									class="hc-select"
									aria-label="Device"
									value={ids[0]}
									onchange={(e) => firstDevice(e.currentTarget.value)}
								>
									<option value="" disabled>Choose a device…</option>
									{#if ids[0] && !devices.byId[ids[0]]}<option value={ids[0]}
											>A device that is gone</option
										>{/if}
									{#each all as d (d.device_id)}<option value={d.device_id}>{label(d)}</option
										>{/each}
								</select>
								{#each ids.slice(1) as id, i (id)}
									<span class="hc-chip also"
										>or {nameOf(id)}<button
											type="button"
											aria-label={`Not ${nameOf(id)}`}
											onclick={() => (ids = ids.filter((_, j) => j !== i + 1))}
											><Trash size={14} /></button
										></span
									>
								{/each}
								{#if chosen && others.length}
									<select
										class="hc-select more"
										value=""
										aria-label="Another device"
										onchange={(e) => {
											ids = [...ids, e.currentTarget.value];
											e.currentTarget.value = '';
										}}
									>
										<option value="" disabled>Add another device…</option>
										{#each others as d (d.device_id)}<option value={d.device_id}>{label(d)}</option
											>{/each}
									</select>
								{/if}
							</div>
						</div>
						<div class="piece">
							<span class="key">is</span>
							<div class="vals">
								<select
									class="hc-select"
									aria-label="State"
									bind:value={stateKey}
									disabled={choices.length === 0}
								>
									<option value="" disabled>Choose a state…</option>
									{#each choices as c (keyOf(c))}<option value={keyOf(c)}>{c.label}</option>{/each}
								</select>
								{#if chosen?.op}
									<span class="hc-small">{chosen.op === 'above' ? 'over' : 'under'}</span>
									<input
										class="hc-input level"
										type="number"
										step="any"
										bind:value={level}
										placeholder={shownUnit(chosen.unit) ?? 'a number'}
										aria-label="The line"
									/>
								{/if}
							</div>
						</div>
						<div class="piece">
							<span class="key">for at least</span>
							<div class="vals">
								<span class="hc-stepper">
									<button type="button" aria-label="Shorter" onclick={() => stepFor(-1)}
										><Minus size={16} /></button
									>
									<span>{forText}</span>
									<button type="button" aria-label="Longer" onclick={() => stepFor(1)}
										><Plus size={16} /></button
									>
								</span>
							</div>
						</div>
						<div class="piece">
							<span class="key">Only</span>
							<div class="vals">
								<div class="hc-seg" role="group" aria-label="When it counts">
									<button
										type="button"
										aria-pressed={!between && !inMode}
										onclick={() => (between = inMode = false)}>Any time</button
									>
									<button
										type="button"
										aria-pressed={between}
										onclick={() => ((between = true), (inMode = false))}>Between</button
									>
									{#if has318}
										<button
											type="button"
											aria-pressed={inMode}
											onclick={() => (
												(inMode = true),
												(between = false),
												(modeId ||= modeList[0]?.id ?? '')
											)}>In a mode</button
										>
									{/if}
								</div>
								{#if inMode}
									{#if modeList.length === 0}
										<span class="hc-small"
											>The house has no modes yet. <a href="/settings/modes">Make one</a></span
										>
									{:else}
										<select class="hc-select" aria-label="Which mode" bind:value={modeId}>
											{#each modeList as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
											{#if modeId && !modeList.some((m) => m.id === modeId)}<option value={modeId}
													>{modeId} (gone)</option
												>{/if}
										</select>
										<div class="hc-seg" role="group" aria-label="While the mode is">
											<button type="button" aria-pressed={modeOn} onclick={() => (modeOn = true)}
												>is on</button
											>
											<button type="button" aria-pressed={!modeOn} onclick={() => (modeOn = false)}
												>is off</button
											>
										</div>
									{/if}
								{/if}
								{#if between}
									<TimeField bind:value={after} label="After" optional />
									<span class="hc-small">and</span>
									<TimeField bind:value={until} label="Until" optional />
								{/if}
							</div>
						</div>
						{#if between}
							<div class="piece">
								<span class="key"></span>
								<div class="hc-day hours">
									<div class="hc-day-bar">
										{#each hours as sp (sp.from)}
											<span
												style:left={`${(sp.from / 1440) * 100}%`}
												style:width={`${((sp.to - sp.from) / 1440) * 100}%`}
											></span>
										{/each}
									</div>
									<div class="hc-day-ticks">
										{#each [0, 360, 720, 1080, 1440] as m (m)}<span
												>{minutesOf(m % 1440, true)}</span
											>{/each}
									</div>
								</div>
							</div>
						{/if}
						<div class="piece">
							<span class="key">Show it</span>
							<div class="vals cards">
								<button
									type="button"
									class="hc-choice"
									class:on={!critical}
									aria-pressed={!critical}
									onclick={() => (critical = false)}
								>
									<strong>As an alert</strong>
									<span class="hc-small">In the bell and on Home</span>
								</button>
								<button
									type="button"
									class="hc-choice"
									class:on={critical}
									aria-pressed={critical}
									onclick={() => (critical = true)}
								>
									<strong>Urgent</strong>
									<span class="hc-small">First in the list, in red</span>
								</button>
							</div>
						</div>
						{#if newer}
							<div class="piece">
								<span class="key">Tell</span>
								<div class="vals" role="group" aria-label="Tell">
									{#each tellChoices as c (c.id)}
										<button
											type="button"
											class="hc-chip"
											class:on={notify === c.id}
											aria-pressed={notify === c.id}
											onclick={() => (notify = c.id)}>{c.label}</button
										>
									{/each}
									{#if session.isAdmin}<a class="hc-small" href="/settings/notifications"
											>Add a channel</a
										>{/if}
								</div>
							</div>
						{/if}
						<div class="piece">
							<span class="key">Name</span>
							<div class="vals">
								<input
									class="hc-input name"
									type="text"
									bind:value={name}
									placeholder={autoName || 'Made from what it watches'}
									aria-label="Name"
								/>
							</div>
						</div>
						<div class="piece">
							<span class="key"></span>
							<div class="vals">
								<button type="submit" class="hc-btn go" disabled={!!missing || saving}
									>{saving ? 'Saving…' : editing ? 'Save' : 'Add rule'}</button
								>
								{#if editing || chosen}<button type="button" class="hc-btn quiet" onclick={reset}
										>{editing ? 'Cancel' : 'Clear'}</button
									>{/if}
								{#if has318}
									<button
										type="button"
										class="hc-btn"
										disabled={!chosen || picked.length === 0 || trying === 'form'}
										onclick={() => {
											const b = draft();
											if (b) void tryIt('form', b);
										}}>{trying === 'form' ? 'Trying' : 'Try it now'}</button
									>
								{/if}
								<!-- Says what's missing instead of a faded button with no reason (#83). -->
								{#if !saving && missing}<span class="hc-small">{missing}</span>{/if}
							</div>
						</div>
						{#if tried?.id === 'form'}
							<div class="piece">
								<span class="key"></span>
								<p class="hc-notice tried" class:bad={tried.failed} role="status">
									<span class="hc-state {tried.failed ? 'bad' : tried.raises ? 'on' : 'off'}"
									></span>
									<span class="hc-notice-text">{tried.text}</span>
								</p>
							</div>
						{/if}
					</div>
					<aside class="look" aria-label="How it will look">
						<p class="hc-eyebrow">How it will look</p>
						<div class="sample" class:urgent={critical}>
							<span class="hc-item-icon"><TriangleAlert size={16} aria-hidden="true" /></span>
							<div>
								<strong>{shownName || 'Your alert'}</strong>
								<p class="hc-small">
									{#if said}
										Shows when {picked.length > 1 ? 'any of them is' : 'it is'}
										{said.toLowerCase()}.
									{:else}
										Choose a device and a state to see it.
									{/if}
								</p>
							</div>
						</div>
						{#if said}
							<p class="hc-small">
								{critical ? 'Urgent: first in the list, in red.' : 'In the bell and on Home.'}
								{notify
									? `Also sent to ${notify === 'all' ? 'every channel' : notify}.`
									: 'Sent to no one.'}
							</p>
						{/if}
					</aside>
				</form>
			</section>

			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">Your rules</h2>
					<span class="hc-small">{rules.length}</span>
				</div>
				{#if done}
					<div class="hc-notice done" role="status">
						<span class="hc-notice-text"
							><strong>{done.title}</strong>{#if done.text}
								{done.text}{/if}</span
						>
						<button type="button" class="hc-btn small" onclick={() => (done = null)}>OK</button>
					</div>
				{/if}
				{#if rules.length === 0}
					<div class="hc-empty">
						<strong>No rules of your own yet</strong>
						Rules add the alerts that depend on the time or a reading: a door open at night, a lock left
						open{newer
							? `, a freezer warmer than ${readingText(-10, '°C').replace('-', '−')}`
							: ''}.
					</div>
				{:else}
					<ul class="hc-list">
						{#each rules as r (r.id)}
							{@const linked = startsOf(ruleSource(r.id))}
							<li id={`rule-${r.id}`} class="hc-item rule" class:now={editing?.id === r.id}>
								<button type="button" class="hc-item-body text" onclick={() => change(r)}>
									<span class:off={!r.enabled}>{r.name}</span>
									<span class="hc-small"
										>{devicesOf(r)} · {describeRule(
											r,
											stateOf(r),
											modeNameOf(r.mode)
										)}{r.severity === 'critical' ? ' · urgent' : ''}{r.notify
											? ` · tells ${r.notify === 'all' ? 'every channel' : r.notify}`
											: ''}</span
									>
									{#if r.error}
										<span class="hc-small bad"
											>Turned off: {alertRuleTrouble(r.error)} Choose another device to turn it on.</span
										>
									{/if}
								</button>
								{#if has318}
									<button
										type="button"
										class="hc-btn small"
										disabled={trying === r.id}
										onclick={() => tryIt(r.id, r)}
										>{trying === r.id ? 'Trying' : 'Try it now'}</button
									>
								{/if}
								<input
									type="checkbox"
									class="hc-switch"
									checked={r.enabled}
									aria-label={`${r.name} on`}
									onchange={() => toggle(r)}
								/>
								<button
									type="button"
									class="hc-btn icon quiet"
									aria-label={`Delete ${r.name}`}
									onclick={() => remove(r)}><Trash size={16} /></button
								>
								{#if tried?.id === r.id}
									<p class="hc-notice tried" class:bad={tried.failed} role="status">
										<span class="hc-state {tried.failed ? 'bad' : tried.raises ? 'on' : 'off'}"
										></span>
										<span class="hc-notice-text">{tried.text}</span>
										<button type="button" class="hc-btn small quiet" onclick={() => (tried = null)}
											>OK</button
										>
									</p>
								{/if}
								{#if alertLinks.known}
									{@render strip(
										linked,
										r.enabled
											? {
													title: r.name,
													scopes: scopesForRule(r, names),
													tie: 'rule',
													href: `/settings/alerts#rule-${r.id}`
												}
											: null,
										r.enabled ? '' : 'waiting while the rule is off'
									)}
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			{#if alertLinks.known}
				<section class="hc-panel">
					<div class="hc-panel-head">
						<h2 class="hc-eyebrow">Always an alert</h2>
						<span class="hc-small">These need no rule</span>
					</div>
					<ul class="hc-panel-body own">
						{#each OWN_KINDS as k (k)}
							{@const linked = startsOf(kindSource(k))}
							{@const Mark = OWN_MARK[k]}
							<li id={`kind-${k}`} class="hc-choice">
								<span
									class="own-mark"
									class:urgent={k === 'wet' || k === 'smoke' || k === 'carbon_monoxide'}
									><Mark size={20} aria-hidden="true" /></span
								>
								<strong>{OWN[k].label}</strong>
								{#if linked.length === 0}
									<span class="hc-small">Starts nothing</span>
								{:else}
									<span class="hc-small"
										>Starts {linked.length === 1
											? 'one automation'
											: `${linked.length} automations`}</span
									>
									{#each linked as x (x.id)}
										<a class="hc-chip" class:muted={!x.enabled} href={automationHref(x)}>{x.name}</a
										>
									{/each}
								{/if}
								<button
									type="button"
									class="hc-btn small"
									onclick={() =>
										(doing = {
											title: `${OWN[k].label} (homeCore’s own)`,
											scopes: scopesForKind(k, names),
											tie: 'own',
											href: `/settings/alerts#kind-${k}`
										})}>Do something</button
								>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if alertKinds.list.length}
				<section class="hc-panel">
					<div class="hc-panel-head plugins">
						<h2 class="hc-eyebrow">From plugins</h2>
						<div class="chips" role="group" aria-label="Plugin">
							<button
								type="button"
								class="hc-chip"
								class:on={fromPlugin === ''}
								aria-pressed={fromPlugin === ''}
								onclick={() => (fromPlugin = '')}
								>All <span class="n">{alertKinds.list.length}</span></button
							>
							{#each pluginTally as p (p.id)}
								<button
									type="button"
									class="hc-chip"
									class:on={fromPlugin === p.id}
									aria-pressed={fromPlugin === p.id}
									onclick={() => (fromPlugin = p.id)}>{p.label} <span class="n">{p.n}</span></button
								>
							{/each}
						</div>
					</div>
					{#each kindGroups as g (g.id)}
						<details
							class="from"
							open={!folded[g.id]}
							ontoggle={(e) => (folded[g.id] = !e.currentTarget.open)}
						>
							<summary>
								<ChevronDown size={16} aria-hidden="true" />
								<strong>{g.label}</strong>
								<span class="tally">
									{#if g.alert}<span class="hc-chip t-alert">{g.alert} alert</span>{/if}
									{#if g.quiet}<span class="hc-chip">{g.quiet} quiet</span>{/if}
									{#if g.off}<span class="hc-chip t-off">{g.off} off</span>{/if}
								</span>
							</summary>
							<ul class="hc-list">
								{#each g.kinds as k (k.plugin_id + k.topic)}
									{@const linked = startsOf(pluginSource(k.plugin_id, k.topic))}
									{@const sev =
										SEVERITY[
											k.severity === 'info' || k.severity === 'error' ? k.severity : 'warning'
										]}
									<li class="hc-item kind" id={pluginKey(k.plugin_id, k.topic)}>
										<span class="sev {k.severity}" class:off={!k.enabled} title={sev.word}
											><sev.mark size={18} aria-hidden="true" /><span class="sr">{sev.word}</span
											></span
										>
										<span class="hc-item-body">
											<span class:off={!k.enabled}>{k.label}</span>
											{#if k.description}<span class="hc-small">{k.description}</span>{/if}
										</span>
										<div class="hc-seg" role="group" aria-label={`Show ${k.label}`}>
											{#each [{ on: true, quiet: false, label: 'Alert' }, ...(has318 ? [{ on: true, quiet: true, label: 'Quiet' }] : []), { on: false, quiet: false, label: 'Off' }] as c (c.label)}
												<button
													type="button"
													title={c.quiet
														? 'Listed with the alerts, but not counted, not on Home and not sent'
														: undefined}
													aria-pressed={k.enabled === c.on && (!c.on || !!k.quiet === c.quiet)}
													onclick={async () =>
														(trouble =
															(await alertKinds.put(k.plugin_id, k.topic, {
																enabled: c.on,
																notify: k.notify ?? null,
																...(has318 ? { quiet: c.quiet } : {})
															})) ?? '')}>{c.label}</button
												>
											{/each}
										</div>
										<select
											class="hc-select send"
											aria-label={`Also send ${k.label} to`}
											value={k.notify ?? ''}
											onchange={async (e) =>
												(trouble =
													(await alertKinds.put(k.plugin_id, k.topic, {
														enabled: k.enabled,
														...(k.quiet ? { quiet: true } : {}),
														// For a kind sent by default, "No channel" has
														// to be said; null would mean the default again.
														notify: e.currentTarget.value || (k.notify_by_default ? 'none' : null)
													})) ?? '')}
										>
											<option value="">No channel</option>
											<option value="all">Every channel</option>
											{#each channels as c (c)}<option value={c}>{c}</option>{/each}
											{#if k.notify && k.notify !== 'all' && !channels.includes(k.notify)}<option
													value={k.notify}>{k.notify}</option
												>{/if}
										</select>
										{#if alertLinks.known && k.enabled}
											<button
												type="button"
												class="hc-btn small"
												onclick={() =>
													(doing = {
														title: `${pluginName(k.plugin_id)} · ${k.label}`,
														scopes: scopesForPluginKind(k.plugin_id, k.topic, names),
														tie: 'plugin',
														href: `/settings/alerts#${pluginKey(k.plugin_id, k.topic)}`
													})}>Do something</button
											>
										{/if}
										{#if alertLinks.known}
											{@render strip(linked, null, k.enabled ? '' : 'waiting while it is off')}
										{/if}
									</li>
								{/each}
							</ul>
						</details>
					{/each}
				</section>
				{#if alertLinks.known}
					<p class="hc-small">
						A plugin never raises an alert as urgent. Automations made by hand that start from an
						alert are found and shown too; ones that watch a device directly aren’t listed.
					</p>
				{/if}
			{/if}

			{#if ignores !== null}
				<section class="hc-panel">
					<div class="hc-panel-head">
						<h2 class="hc-eyebrow">Ignored</h2>
						<span class="hc-small">{ignores.length}</span>
					</div>
					{#if ignores.length === 0}
						<div class="hc-empty">
							<strong>Nothing is ignored</strong>
							On Alerts, “Ignore” stops showing an alert (just that one, every one like it, or a device’s)
							for good or a while.
						</div>
					{:else}
						<ul class="hc-list">
							{#each ignores as i (i.id)}
								{@const out = ranOut(i, clock.now)}
								<li class="hc-item">
									<span class="hc-item-body">
										<span class:off={out}
											>{describeIgnore(i, nameOf, ruleNameOf, day, (p, t) =>
												alertKinds.label(p, t)
											)}{out ? ' (ran out)' : ''}</span
										>
										<span class="hc-small"
											>{[i.note, i.by ? `by ${i.by}` : '', i.created_at ? day(i.created_at) : '']
												.filter(Boolean)
												.join(' · ')}</span
										>
									</span>
									<button type="button" class="hc-btn small" onclick={() => show(i)}
										>{out ? 'Remove' : 'Show again'}</button
									>
								</li>
							{/each}
						</ul>
					{/if}
				</section>
				<p class="hc-small">
					Where wet, smoke, jammed and offline alerts are sent is in
					<a href="/settings/configuration?s=alerts">Configuration, Alerts</a>; low batteries in its
					Battery alerts.
				</p>
			{/if}
		{/if}
	</SettingsPage>
{/if}

<style>
	.maker {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(240px, 320px);
		gap: var(--space-5);
		align-items: start;
	}
	.pieces {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}
	.piece {
		display: grid;
		grid-template-columns: 96px minmax(0, 1fr);
		gap: var(--space-3);
		align-items: center;
	}
	.key {
		font-size: var(--text-note);
		font-weight: 600;
		color: var(--ink-2);
	}
	.vals {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
	}
	.vals .hc-select {
		max-width: 100%;
	}
	.level {
		width: 110px;
	}
	.name {
		flex: 1 1 260px;
		max-width: 420px;
	}
	.also button {
		display: flex;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink-muted);
		cursor: pointer;
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 220px));
	}
	.cards .hc-choice {
		cursor: pointer;
	}
	.hours {
		max-width: 520px;
	}
	.look {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--r-m);
		background: var(--surface-2);
	}
	.look p {
		margin: 0;
	}
	.sample {
		display: flex;
		gap: var(--space-3);
		padding: var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface);
	}
	.sample :global(.hc-item-icon) {
		background: var(--state-on-bg);
		color: var(--state-on-ink);
	}
	.sample.urgent {
		border-color: var(--state-bad);
	}
	.sample.urgent :global(.hc-item-icon) {
		background: var(--state-bad-bg);
		color: var(--state-bad-ink);
	}
	.text {
		display: flex;
		flex-direction: column;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		font-weight: 600;
		text-align: left;
		cursor: pointer;
	}
	.hc-item-body {
		display: flex;
		flex-direction: column;
	}
	.off {
		color: var(--ink-muted);
	}
	/* What a try found: its own line under the rule or the form's buttons. */
	.tried {
		flex: 1 1 100%;
		margin: 0;
	}
	.rule.now {
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.strip {
		flex: 1 1 100%;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.hc-chip.muted {
		opacity: 0.6;
	}
	a.hc-chip {
		text-decoration: none;
		color: var(--ink);
	}
	.own {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
		gap: var(--space-3);
		margin: 0;
		list-style: none;
	}
	.own .hc-btn {
		align-self: flex-start;
		margin-top: auto;
	}
	.plugins {
		flex-wrap: wrap;
		gap: var(--space-3);
	}
	/* homeCore's own kinds: each tile carries its mark. */
	.own-mark {
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
		border-radius: var(--r-m);
		background: var(--surface-2);
		color: var(--ink-muted);
	}
	.own-mark.urgent {
		background: var(--alert-bg);
		color: var(--alert);
	}
	/* A plugin's kinds under its own header, which folds them away. */
	.from + .from {
		border-top: 1px solid var(--line);
	}
	.from summary {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2);
		min-height: 44px;
		padding: var(--space-2) var(--space-4);
		cursor: pointer;
		list-style: none;
		background: var(--surface-2);
	}
	.from summary::-webkit-details-marker {
		display: none;
	}
	.from summary :global(svg) {
		flex: none;
		color: var(--ink-muted);
		transition: transform 0.15s;
	}
	.from:not([open]) summary :global(svg) {
		transform: rotate(-90deg);
	}
	.tally {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
		margin-left: auto;
	}
	.t-alert {
		color: var(--lit-ink);
		border-color: var(--line-strong);
	}
	.t-off {
		color: var(--ink-muted);
	}
	/* How serious the plugin says it is, drawn: red for an error, amber for a warning, plain for news. */
	.sev {
		flex: none;
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: var(--r-pill);
		background: var(--lit-bg);
		color: var(--lit-ink);
	}
	.sev.error {
		background: var(--alert-bg);
		color: var(--alert);
	}
	.sev.info {
		background: var(--state-info-bg);
		color: var(--state-info-ink);
	}
	.sev.off {
		opacity: 0.45;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	@media (prefers-reduced-motion: reduce) {
		.from summary :global(svg) {
			transition: none;
		}
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.n {
		opacity: 0.7;
		font-variant-numeric: tabular-nums;
	}
	.send {
		width: 170px;
	}
	.done {
		margin: var(--space-3) var(--space-4) 0;
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	@media (max-width: 900px) {
		.maker {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 600px) {
		.piece {
			grid-template-columns: minmax(0, 1fr);
			gap: 6px;
		}
		.cards {
			grid-template-columns: minmax(0, 1fr);
		}
		.send {
			width: 100%;
		}
	}
	dialog.ask {
		width: min(480px, calc(100vw - 32px));
		margin: auto;
		padding: 0;
		border: 1px solid var(--card-line);
		border-radius: var(--radius-sheet);
		background: var(--sheet);
		color: var(--ink);
		box-shadow: var(--shadow);
	}
	dialog.ask::backdrop {
		/* style-guard: ok ::backdrop has no tokens before Safari 17.4 */
		background: var(--scrim, rgb(0 0 0 / 0.45));
	}
	.ask-body {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: var(--space-5);
	}
	.ask-body h2 {
		margin: 0;
		font-size: 18px;
		font-weight: 600;
	}
	.ask-body p {
		margin: 0;
		font-size: 15px;
		color: var(--ink-muted);
	}
	.ask-body p.quiet {
		font-size: var(--text-note);
	}
	ul.starts {
		gap: 0;
		border-radius: 12px;
		border: 1px solid var(--card-line);
		background: var(--surface);
	}
	ul.starts li {
		justify-content: space-between;
		min-height: 44px;
		padding: 0 14px;
		border: none;
		border-radius: 0;
		border-top: 1px solid var(--card-line);
		background: none;
		font-size: 15px;
	}
	ul.starts li:first-child {
		border-top: none;
	}
	ul.starts small {
		font-size: 12px;
		color: var(--ink-muted);
		text-align: right;
	}
	.choices {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.choices button {
		min-height: 44px;
		border-radius: 11px;
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
	.choices .danger {
		border: none;
		background: var(--alert);
		color: var(--alert-ink);
	}
	.choices .ghost {
		height: auto;
		font-weight: 400;
		color: var(--ink);
	}
	.choices .cancel {
		border: none;
		background: transparent;
		color: var(--ink-muted);
		font-weight: 400;
	}
	.hc-small.bad {
		color: var(--state-bad-ink);
	}
</style>
