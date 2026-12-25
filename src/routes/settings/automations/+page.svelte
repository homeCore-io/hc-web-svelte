<!--
	Automations (A2, doc 09): the house's rules, each in a sentence with the
	house's names, grouped by tag (E9) with families kept together (E4). What
	needs looking at first; search by device as well as by name; several at
	once — on, off, tag, export, delete; import and export.
-->
<script lang="ts">
	import { alertKinds } from '#lib/alertKinds.svelte.js';
	import Bell from '@lucide/svelte/icons/bell';
	import { alertLinks } from '#lib/alertLinks.svelte.js';
	import { houseNames } from '#lib/alertNames.svelte.js';
	import { cardLine } from '#lib/alertStarts.js';
	import { alertRules } from '#lib/admin.js';
	import type { AlertRule } from '#lib/alerts.js';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Plus from '@lucide/svelte/icons/plus';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import Words from '#lib/components/rules/Words.svelte';
	import { automationNeeds } from '#lib/automationNeeds.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { scenes } from '#lib/scenes.svelte.js';
	import { rotations } from '#lib/rotations.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { core } from '#lib/core.svelte.js';
	import { wide } from '#lib/wide.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { live } from '#lib/live.svelte.js';
	import type { Rule } from '#lib/ruleWords.js';
	import {
		counts,
		groupsOf,
		houseOf,
		rowsOf,
		shows,
		whenText,
		type Item,
		type LastRuns,
		type Row,
		type Show
	} from '#lib/ruleList.js';
	import { describeStep } from '#lib/pluginUi/describe.js';
	import { lastRuns } from '#lib/ruleRuns.js';
	import { featuresOf } from '#lib/ruleEdit.js';
	import {
		deleteRules,
		download,
		exportAll,
		history,
		importRules,
		changeGroup,
		createGroup,
		deleteGroup,
		loadGroups,
		loadRules,
		loadVocabulary,
		modeMade,
		retag,
		setEnabled,
		setGroupEnabled,
		setManyEnabled,
		withMembers,
		type Imported,
		type RuleGroup,
		loadPaused,
		loadHouseValues
	} from '#lib/ruleAdmin.js';

	// Someone who may read rules but not change them sees them, and nothing to press.
	const canWrite = $derived(session.can('automations:write'));

	// The filter lives in the address, so Back returns to the same list.
	const show = $derived((page.url.searchParams.get('show') as Show | null) ?? 'all');
	let query = $state(page.url.searchParams.get('q') ?? '');
	function set(key: string, value: string | null) {
		const next = new URL(page.url.href);
		if (value === null || value === '') next.searchParams.delete(key);
		else next.searchParams.set(key, value);
		void goto(`${next.pathname}${next.search}`, { replace: true, reset: false });
	}

	// ---- the rules, and what homeCore remembers of their runs ----
	let rules = $state<Rule[] | null>(null);
	let failed = $state<string | null>(null);
	let runs = $state<Record<string, LastRuns>>({});
	let byMode = $state<Record<string, string>>({});
	let groups = $state<RuleGroup[]>([]);
	// Rules a rule has paused, and the house values rules keep (homeCore 0.1.84).
	let paused = $state.raw<Set<string>>(new Set());
	let values = $state.raw<[string, unknown][]>([]);
	async function loadAside() {
		const [p, v] = await Promise.all([loadPaused(), loadHouseValues()]);
		paused = new Set(p.ok ? p.data.paused : []);
		values = v.ok ? Object.entries(v.data.hub ?? {}) : [];
	}

	/** Runs for each of the last 14 days (homeCore 0.3.18); null where it can't say. */
	let perDay = $state<{ day: string; total: number; failed: number }[] | null>(null);
	async function loadPerDay() {
		const res = await fetch('/api/v1/automations/runs-per-day').catch(() => null);
		const said = res?.ok ? ((await res.json()) as { days?: typeof perDay }) : null;
		perDay = said?.days ?? null;
	}
	// Asked once homeCore's version is known; each reload of the list refreshes it after.
	$effect(() => {
		if (core.since('0.3.18')) void loadPerDay();
	});
	const runChart = $derived.by(() => {
		if (!perDay?.length) return null;
		const top = Math.max(1, ...perDay.map((d) => d.total));
		const total = perDay.reduce((n, d) => n + d.total, 0);
		const failed = perDay.reduce((n, d) => n + d.failed, 0);
		const dayOf = (iso: string, long = false) =>
			new Date(`${iso}T12:00:00`).toLocaleDateString(
				undefined,
				long ? { weekday: 'short', month: 'short', day: 'numeric' } : { weekday: 'narrow' }
			);
		return { top, total, failed, dayOf, days: perDay };
	});

	async function load() {
		const res = await loadRules();
		void loadAside();
		if (core.since('0.3.18')) void loadPerDay();
		if (!res.ok) {
			failed = res.error;
			return;
		}
		failed = null;
		rules = res.data;
		void readRuns(res.data.map((r) => r.id));
	}

	/** Each rule's history, a few at a time; the list fills in as they come. */
	async function readRuns(ids: string[]) {
		const queue = [...ids];
		const next: Record<string, LastRuns> = {};
		await Promise.all(
			Array.from({ length: 6 }, async () => {
				for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
					const res = await history(id);
					if (res.ok) next[id] = lastRuns(res.data);
				}
			})
		);
		runs = next;
	}

	// Combining needs several moments per rule and checks in if/otherwise (E2, E3).
	let canCombine = $state(false);

	let rulesOfAlerts = $state<AlertRule[]>([]);
	onMount(() => {
		void load();
		void alertLinks.load();
		void alertRules().then((r) => (rulesOfAlerts = r ?? []));
		void loadVocabulary().then((v) => {
			const f = featuresOf(v);
			canCombine = f.triggers && f.ifChecks;
		});
		void modeMade().then((m) => (byMode = m));
		void loadGroups().then((g) => (groups = g.ok ? g.data : []));
		// homeCore says when a rule fires, not when one changes.
		const stop = live.listen((frame) => {
			const f = frame as { type: string; rule_id?: string; timestamp?: string; rule?: Rule };
			// A rule that ran may have paused or resumed one, or set a value.
			if (f.type === 'rule_fired' || f.type === 'rule_changed') void loadAside();
			if (f.type === 'rule_fired' && f.rule_id)
				runs = {
					...runs,
					[f.rule_id]: { ...runs[f.rule_id], ran: f.timestamp, tried: f.timestamp }
				};
			// Its moment came, but it couldn't settle its checks: tried, not ran.
			if (f.type === 'rule_evaluation_failed' && f.rule_id)
				runs = { ...runs, [f.rule_id]: { ...runs[f.rule_id], tried: f.timestamp } };
			// A homeCore with rule events says when one changes, by anyone.
			if (f.type === 'rule_changed' && f.rule && rules) {
				const changed = f.rule;
				rules = rules.some((r) => r.id === changed.id)
					? rules.map((r) => (r.id === changed.id ? changed : r))
					: [...rules, changed];
			}
			if (f.type === 'rule_removed' && rules) rules = rules.filter((r) => r.id !== f.rule_id);
		});
		const back = () => document.visibilityState === 'visible' && void load();
		document.addEventListener('visibilitychange', back);
		return () => {
			stop();
			document.removeEventListener('visibilitychange', back);
		};
	});

	const house = $derived(
		houseOf(
			devices.byId,
			scenes.list,
			rules ?? [],
			alertKinds.list,
			describeStep,
			rulesOfAlerts,
			rooms.list,
			rotations.list
		)
	);
	$effect(() => alertKinds.ensure());
	$effect(() => {
		if (session.can('automations:read')) void rotations.load();
	});
	const linksById = $derived(Object.fromEntries(alertLinks.list.map((x) => [x.id, x])));
	const alertNames = $derived(houseNames(rulesOfAlerts));
	const rows = $derived(rules ? rowsOf(rules, house, runs, byMode, linksById) : []);
	// A set chosen to look at narrows the list to its rules.
	const setId = $derived(page.url.searchParams.get('set'));
	const lookingAt = $derived(groups.find((g) => g.id === setId));
	const shown = $derived(
		rows.filter(
			(r) => shows(r, query, show) && (!lookingAt || lookingAt.rule_ids.includes(r.rule.id))
		)
	);
	const tally = $derived(counts(rows, query));
	// The sidebar's figure beside Automations: every one that needs a look, whatever is searched.
	$effect(() => {
		if (rules) automationNeeds.set(counts(rows, '').attention);
	});
	const grouped = $derived(
		groupsOf(
			shown,
			rooms.list.map((r) => r.name)
		)
	);
	const onCount = $derived(rows.filter((r) => r.rule.enabled).length);

	const CHIPS: { id: Show; label: string }[] = [
		{ id: 'all', label: 'All' },
		{ id: 'attention', label: 'Needs attention' },
		{ id: 'off', label: 'Off' },
		{ id: 'families', label: 'Families' },
		{ id: 'alerts', label: 'Started by alerts' }
	];

	// Families start folded, unless searching found something in one.
	let unfolded = $state<Record<string, boolean>>({});
	const isOpen = (key: string) => unfolded[key] ?? (query.trim() !== '' || show !== 'all');

	// ---- one at a time ----
	let note = $state<string | null>(null);
	let busy = $state(false);

	async function turn(rule: Rule, on: boolean) {
		const res = await setEnabled(rule.id, on);
		if (!res.ok) note = res.error;
		else rules = (rules ?? []).map((r) => (r.id === rule.id ? res.data : r));
	}

	async function turnTag(tag: string, title: string, on: boolean) {
		const n = rows.filter((r) => r.rule.tags?.includes(tag) && r.rule.enabled !== on).length;
		if (n === 0) return;
		const yes = await ask({
			title: `Turn ${on ? 'on' : 'off'} ${n === 1 ? 'one automation' : `${n} automations`} tagged “${title}”?`,
			go: on ? 'Turn on' : 'Turn off'
		});
		if (!yes) return;
		const ids = rows.filter((r) => r.rule.tags?.includes(tag)).map((r) => r.rule.id);
		const res = await setManyEnabled(ids, on);
		note = res.ok
			? `${title}: ${n === 1 ? 'one automation' : `${n} automations`} turned ${on ? 'on' : 'off'}.`
			: res.error;
		await load();
	}

	async function turnGroup(g: RuleGroup, on: boolean) {
		const res = await setGroupEnabled(g.id, on);
		note = res.ok ? `${g.name}: turned ${on ? 'on' : 'off'}.` : res.error;
		await load();
	}

	// ---- sets: made, renamed, filled, removed ----
	const reloadGroups = async () => {
		const g = await loadGroups();
		if (g.ok) groups = g.data;
	};
	/** The set being changed ('new' for one being made), and its form. */
	let editing = $state<string | null>(null);
	let setName = $state('');
	let setAbout = $state('');
	function editSet(g: RuleGroup | null) {
		editing = g ? g.id : 'new';
		setName = g?.name ?? '';
		setAbout = g?.description ?? '';
	}
	const nameTaken = (name: string, except?: string) =>
		groups.some((g) => g.id !== except && g.name.trim().toLowerCase() === name.toLowerCase());
	const setProblem = $derived.by(() => {
		const name = setName.trim();
		if (name === '') return 'A set needs a name.';
		if (nameTaken(name, editing ?? undefined)) return `There is already a set called “${name}”.`;
		return null;
	});

	async function saveSet() {
		if (setProblem || !editing) return;
		busy = true;
		const name = setName.trim();
		const about = setAbout.trim();
		const was = groups.find((g) => g.id === editing);
		const res = was
			? await changeGroup(was.id, {
					name,
					...(about !== (was.description ?? '') ? { description: about } : {})
				})
			: await createGroup(
					name,
					selected.filter((r) => !byMode[r.id]).map((r) => r.id),
					about || undefined
				);
		busy = false;
		if (!res.ok) {
			note = res.error;
			return;
		}
		note = was
			? `Set “${name}” saved.`
			: `Set “${name}” made${res.data.rule_ids.length ? ` with ${count(res.data.rule_ids.length).toLowerCase()}` : ''}.`;
		if (!was) picked = {};
		editing = null;
		await reloadGroups();
	}

	async function removeSet(g: RuleGroup) {
		const yes = await ask({
			title: `Delete the set “${g.name}”?`,
			body: 'Its automations stay as they are, on or off. Only the set goes.',
			go: 'Delete',
			danger: true
		});
		if (!yes) return;
		const res = await deleteGroup(g.id);
		note = res.ok ? `Set “${g.name}” deleted.` : res.error;
		if (res.ok) {
			editing = null;
			if (setId === g.id) set('set', null);
		}
		await reloadGroups();
	}

	/** Ids a set still holds for rules that have since been deleted. */
	const goneFrom = (g: RuleGroup) =>
		rules ? g.rule_ids.filter((id) => !rules!.some((r) => r.id === id)) : [];
	async function forgetGone(g: RuleGroup) {
		const gone = goneFrom(g);
		const res = await changeGroup(g.id, { rule_ids: withMembers(g, gone, false) });
		note = res.ok
			? `${g.name}: forgot ${gone.length === 1 ? 'one deleted automation' : `${gone.length} deleted automations`}.`
			: res.error;
		await reloadGroups();
	}

	let intoSet = $state('');
	async function bulkSet(add: boolean) {
		const g = groups.find((x) => x.id === intoSet);
		if (!g) return;
		const ids = selected.filter((r) => !add || !byMode[r.id]).map((r) => r.id);
		const next = withMembers(g, ids, add);
		const moved = Math.abs(next.length - g.rule_ids.length);
		busy = true;
		const res = await changeGroup(g.id, { rule_ids: next });
		busy = false;
		note = res.ok
			? moved === 0
				? `${add ? 'They were all in' : 'None of them was in'} “${g.name}” already.`
				: `${count(moved)} ${add ? 'added to' : 'taken out of'} “${g.name}”.`
			: res.error;
		if (res.ok) picked = {};
		await reloadGroups();
	}

	// ---- several at once ----
	let picked = $state<Record<string, boolean>>({});
	const selected = $derived(rows.filter((r) => picked[r.rule.id]).map((r) => r.rule));
	const pick = (id: string) => (picked = { ...picked, [id]: !picked[id] });
	const pickAll = (list: Row[]) => {
		const all = list.every((r) => picked[r.rule.id]);
		const next = { ...picked };
		for (const r of list) next[r.rule.id] = !all;
		picked = next;
	};
	let tagText = $state('');

	async function bulkTurn(on: boolean) {
		busy = true;
		const res = await setManyEnabled(
			selected.map((r) => r.id),
			on
		);
		busy = false;
		note = res.ok
			? `${count(selected.length)} turned ${on ? 'on' : 'off'}.${selected.some((r) => byMode[r.id]) ? ' Automations a mode made are left as they are.' : ''}`
			: res.error;
		if (res.ok) picked = {};
		await load();
	}

	async function bulkTag(add: boolean) {
		const tag = tagText.trim().toLowerCase();
		if (tag === '') return;
		busy = true;
		const res = await retag(
			selected.filter((r) => !byMode[r.id]),
			tag,
			add
		);
		busy = false;
		note = res.error ?? `${count(res.done)} ${add ? 'tagged' : 'untagged'} “${tag}”.`;
		if (!res.error) {
			picked = {};
			tagText = '';
		}
		await load();
	}

	async function bulkDelete() {
		const list = selected.filter((r) => !byMode[r.id]);
		const yes = await ask({
			title: `Delete ${list.length === 1 ? `“${list[0]!.name}”` : `${list.length} automations`}?`,
			body:
				list.length > 1
					? list
							.slice(0, 8)
							.map((r) => r.name)
							.join(', ') + (list.length > 8 ? `, and ${list.length - 8} more` : '')
					: undefined,
			lost: [
				'They stop running, and their files go.',
				'Export them first to keep a copy you can import again.'
			],
			go: 'Delete',
			danger: true,
			typed: list.length > 5 ? 'delete' : undefined
		});
		if (!yes) return;
		busy = true;
		const res = await deleteRules(list.map((r) => r.id));
		busy = false;
		note = res.error
			? `${count(res.done)} deleted, then: ${res.error}`
			: `${count(res.done)} deleted.`;
		picked = {};
		await load();
	}

	const count = (n: number) => (n === 1 ? 'One automation' : `${n} automations`);
	const stamp = () => new Date().toISOString().slice(0, 10);

	// ---- import and export ----
	async function exportEvery() {
		const res = await exportAll();
		if (res.ok) download(res.data, `homecore-rules-${stamp()}.json`);
		else note = res.error;
	}

	let file = $state<HTMLInputElement | null>(null);
	let imported = $state<Imported | null>(null);
	async function importFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		if (!f) return;
		const text = await f.text();
		input.value = '';
		let n = 0;
		try {
			const list = JSON.parse(text);
			n = Array.isArray(list) ? list.length : 1;
		} catch {
			// importRules says so.
		}
		if (n > 0) {
			const yes = await ask({
				title: `Add ${n === 1 ? 'one automation' : `${n} automations`} from ${f.name}?`,
				body: 'Each is added as a new automation, as it is in the file, on or off. Automations already here that are the same aren’t replaced: you’ll have both.',
				go: 'Add'
			});
			if (!yes) return;
		}
		imported = await importRules(text);
		if (imported.imported > 0) {
			note = `${count(imported.imported)} added.`;
			imported = null;
			await load();
		}
	}

	// ---- the page's own line: how many, how many on, how many need a look ----
	const failing = $derived(rows.filter((r) => runs[r.rule.id]?.failed).length);
	const facts = $derived(
		rules === null
			? undefined
			: [
					count(rows.length).toLowerCase(),
					`${onCount} on`,
					tally.attention > 0
						? `${tally.attention} ${tally.attention === 1 ? 'needs' : 'need'} a look`
						: '',
					failing > 0 ? `${failing} failed lately` : ''
				]
					.filter(Boolean)
					.join(' · ')
	);
</script>

{#snippet rowOf(row: Row, inFamily = false)}
	{@const r = row.rule}
	{@const last = runs[r.id]}
	{@const href = `/settings/automations/${encodeURIComponent(r.id)}`}
	{@const trouble = row.byAlert?.alert_deleted
		? row.trouble.filter((t) => !t.startsWith('Its alert was deleted'))
		: row.trouble}
	<li class="hc-item row" class:kin={inFamily} class:picked={picked[r.id]}>
		{#if wide.current && canWrite}
			<input
				type="checkbox"
				aria-label={`Select ${r.name}`}
				checked={!!picked[r.id]}
				onchange={() => pick(r.id)}
			/>
			<input
				type="checkbox"
				class="hc-switch"
				checked={r.enabled}
				disabled={!!row.byMode}
				aria-label={`${r.name} on`}
				onchange={(e) => void turn(r, e.currentTarget.checked)}
			/>
		{/if}
		<a class="hc-item-body say" class:off={!r.enabled} {href}>
			<span class="words"><Words words={row.words} /></span>
			<span class="hc-small meta">
				<span class="name">{r.name}</span>
				{#if !wide.current && !r.enabled}<span>· off</span>{/if}
				{#if row.byAlert?.waiting}<span>· waiting</span>{/if}
				{#if row.byMode}<span>· made by {row.byMode}</span>{/if}
				{#if paused.has(r.id)}<span>· paused by an automation</span>{/if}
			</span>
		</a>
		<span
			class="hc-state last"
			class:bad={!!last?.failed}
			class:good={!last?.failed && !!last?.ran}
			class:off={!last?.ran && !last?.failed}
			title={last?.tried && last.tried !== last.ran
				? `Last checked ${whenText(last.tried, clock.now)}`
				: undefined}
			>{last?.failed
				? `Failed ${last.ran ? whenText(last.ran, clock.now) : 'last time'}`
				: last?.ran
					? `Ran ${whenText(last.ran, clock.now)}`
					: 'Not run lately'}</span
		>
		{#if !wide.current}<ChevronRight size={18} aria-hidden="true" />{/if}
		{#if row.byAlert}
			{@const said = cardLine(row.byAlert, alertNames)}
			<a class="under by {said.tone}" {href}
				><Bell size={14} aria-hidden="true" /><span>{said.text}</span></a
			>
		{/if}
		{#if trouble.length > 0}
			<a class="under hc-state bad" {href}>{trouble.join(' · ')}</a>
		{:else if row.alertish && !row.byAlert && r.enabled !== false && show !== 'off'}
			<p class="under hc-small">
				It only sends a message. If it’s about something staying open or on, an
				<a href="/settings/alerts">alert</a> does that without an automation.
			</p>
		{/if}
	</li>
{/snippet}

{#snippet setForm(g: RuleGroup | null)}
	<form
		class="set-form"
		onsubmit={(e) => {
			e.preventDefault();
			void saveSet();
		}}
	>
		<label class="hc-field"
			><span class="hc-label">Name</span><input
				class="hc-input"
				bind:value={setName}
				required
			/></label
		>
		<label class="hc-field"
			><span class="hc-label">What it’s for</span><input
				class="hc-input"
				bind:value={setAbout}
				placeholder="Optional"
			/></label
		>
		{#if setProblem && setName.trim() !== ''}<p class="problem" role="alert">{setProblem}</p>{/if}
		{#if !g && selected.length}
			<p class="hc-small wide-line">
				It starts with the {selected.length === 1
					? 'selected automation'
					: `${selected.length} selected automations`}{selected.some((r) => byMode[r.id])
					? ', leaving out automations a mode made'
					: ''}.
			</p>
		{/if}
		<div class="buttons">
			<button type="submit" class="hc-btn go" disabled={busy || !!setProblem}
				>{g ? 'Save' : 'Make the set'}</button
			>
			<button type="button" class="hc-btn quiet" onclick={() => (editing = null)}>Cancel</button>
			{#if g && goneFrom(g).length}
				<button type="button" class="hc-btn" onclick={() => forgetGone(g)}
					>Forget the deleted automations</button
				>
			{/if}
			{#if g}
				<span class="grow"></span>
				<button type="button" class="hc-btn danger" onclick={() => removeSet(g)}>Delete set</button>
			{/if}
		</div>
	</form>
{/snippet}

{#snippet itemOf(item: Item)}
	{#if 'row' in item}
		{@render rowOf(item.row)}
	{:else}
		{@const open = isOpen(item.family.key)}
		{@const on = item.rows.filter((r) => r.rule.enabled).length}
		<li class="hc-item family" class:open>
			{#if wide.current && canWrite}
				<input
					type="checkbox"
					aria-label={`Select the ${item.rows.length} automations of ${item.family.label}`}
					checked={item.rows.every((r) => picked[r.rule.id])}
					onchange={() => pickAll(item.rows)}
				/>
			{/if}
			<button
				type="button"
				class="fold"
				aria-expanded={open}
				onclick={() => (unfolded = { ...unfolded, [item.family.key]: !open })}
			>
				{#if open}<ChevronDown size={18} aria-hidden="true" />{:else}<ChevronRight
						size={18}
						aria-hidden="true"
					/>{/if}
				<strong>{item.family.label}</strong>
				<span class="hc-small"
					>{item.rows.length} automations{on < item.rows.length
						? `, ${item.rows.length - on} off`
						: ''}</span
				>
				{#if item.rows.some((r) => r.trouble.length)}<span class="hc-state bad">Needs a look</span
					>{/if}
			</button>
			{#if canCombine}
				<a
					class="hc-btn small quiet"
					href={`/settings/automations/new?combine=${item.rows.map((r) => r.rule.id).join(',')}`}
					>Combine</a
				>
			{/if}
		</li>
		{#if open}
			{#each item.rows as row (row.rule.id)}{@render rowOf(row, true)}{/each}
		{/if}
	{/if}
{/snippet}

{#if !session.can('automations:read')}
	<p class="quiet">Settings are for people who may change the house.</p>
{:else}
	<SettingsPage title="Automations" {facts}>
		{#snippet actions()}
			<button type="button" class="hc-btn" onclick={exportEvery}>Export all</button>
			{#if canWrite}
				<button type="button" class="hc-btn" onclick={() => file?.click()}>Import</button>
				<a class="hc-btn go" href="/settings/automations/new"
					><Plus size={16} aria-hidden="true" />New automation</a
				>
			{/if}
			<input
				bind:this={file}
				type="file"
				accept="application/json,.json"
				hidden
				onchange={importFile}
			/>
		{/snippet}

		<div class="hc-toolbar">
			<label class="search">
				<Search size={18} aria-hidden="true" />
				<input
					type="search"
					bind:value={query}
					onchange={() => set('q', query.trim())}
					placeholder="A device, a room or an automation"
					aria-label="Find automations"
				/>
			</label>
			<div class="chips" role="group" aria-label="Show">
				{#each CHIPS.filter((c) => c.id !== 'alerts' || alertLinks.known) as c (c.id)}
					<button
						type="button"
						class="hc-chip"
						class:on={show === c.id}
						aria-pressed={show === c.id}
						onclick={() => set('show', c.id === 'all' ? null : c.id)}
						>{c.label}
						<span class="n" class:bad={c.id === 'attention' && tally.attention > 0 && show !== c.id}
							>{tally[c.id]}</span
						></button
					>
				{/each}
			</div>
		</div>

		{#if note}<p class="note" role="status">{note}</p>{/if}

		{#if imported?.error}
			<div class="hc-notice bad failures" role="alert">
				<div class="hc-notice-text">
					<strong>Nothing was added. {imported.error}</strong>
					{#if imported.failures?.length}
						<ul>
							{#each imported.failures as f (f.index)}<li>
									<b>{f.name || `Automation ${f.index + 1}`}</b>: {f.error}
								</li>{/each}
						</ul>
						<span
							>homeCore adds all of a file or none of it. Change those, or take them out of the
							file, and try again.</span
						>
					{/if}
				</div>
				<button type="button" class="hc-btn small" onclick={() => (imported = null)}>Close</button>
			</div>
		{/if}

		{#if runChart}
			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">Runs, last {runChart.days.length} days</h2>
					<span class="hc-small"
						>{runChart.total}
						{runChart.total === 1 ? 'run' : 'runs'}{runChart.failed
							? ` · ${runChart.failed} with a step that failed`
							: ''}</span
					>
				</div>
				<div class="hc-panel-body">
					<div
						class="runs"
						role="img"
						aria-label={`${runChart.total} automation runs in the last ${runChart.days.length} days, ${runChart.failed} with a failed step`}
					>
						{#each runChart.days as d, i (d.day)}
							<span
								class="day"
								title={`${runChart.dayOf(d.day, true)}: ${d.total} ${d.total === 1 ? 'run' : 'runs'}${d.failed ? `, ${d.failed} failed` : ''}`}
							>
								<span class="n hc-small">{d.total || ''}</span>
								<span class="col" class:none={d.total === 0}>
									{#if d.failed}<span
											class="bad"
											style:height={`${Math.max(3, (d.failed / runChart.top) * 100)}%`}
										></span>{/if}
									<span
										class="ok"
										style:height={`${d.total === 0 ? 0 : Math.max(3, ((d.total - d.failed) / runChart.top) * 100)}%`}
									></span>
								</span>
								<span class="hc-small"
									>{i === runChart.days.length - 1 ? 'Today' : runChart.dayOf(d.day)}</span
								>
							</span>
						{/each}
					</div>
				</div>
			</section>
		{/if}

		{#if rules && rows.length > 0}
			<section class="hc-panel" aria-label="Sets of automations">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">Sets</h2>
					{#if editing !== 'new' && canWrite}
						<button type="button" class="hc-btn small" onclick={() => editSet(null)}
							>{selected.length ? `New set of the ${selected.length} selected` : 'New set'}</button
						>
					{/if}
				</div>
				{#if groups.length === 0 && editing !== 'new'}
					<p class="hc-small pad">
						A set is automations you turn on and off together, for when you’re away, say. Select
						some and make one, or make it empty and add to it later.
					</p>
				{/if}
				<ul class="hc-list">
					{#each groups as g (g.id)}
						{@const inSet = rows.filter((r) => g.rule_ids.includes(r.rule.id))}
						{@const gone = goneFrom(g)}
						<li class="hc-item" class:looking={setId === g.id}>
							<span class="hc-item-body set-body">
								<span>{g.name}</span>
								<span class="hc-small"
									>{inSet.filter((r) => r.rule.enabled).length} of {inSet.length} on{g.description
										? ` · ${g.description}`
										: ''}</span
								>
							</span>
							{#if gone.length}<span class="hc-state bad"
									>{gone.length === 1
										? 'One deleted automation'
										: `${gone.length} deleted automations`}</span
								>{/if}
							<button
								type="button"
								class="hc-btn small"
								aria-pressed={setId === g.id}
								onclick={() => set('set', setId === g.id ? null : g.id)}
								>{setId === g.id ? 'Show all' : 'Show'}</button
							>
							{#if canWrite}
								<button
									type="button"
									class="hc-btn small"
									disabled={inSet.length === 0}
									onclick={() => turnGroup(g, true)}>All on</button
								>
								<button
									type="button"
									class="hc-btn small"
									disabled={inSet.length === 0}
									onclick={() => turnGroup(g, false)}>All off</button
								>
								<button
									type="button"
									class="hc-btn small quiet"
									aria-expanded={editing === g.id}
									onclick={() => (editing === g.id ? (editing = null) : editSet(g))}>Change</button
								>
							{/if}
							{#if editing === g.id}{@render setForm(g)}{/if}
						</li>
					{/each}
					{#if editing === 'new'}<li class="hc-item">{@render setForm(null)}</li>{/if}
				</ul>
			</section>
		{/if}

		{#if lookingAt}
			<p class="note" role="status">
				Showing the set “{lookingAt.name}”.
				<button type="button" class="hc-btn small quiet" onclick={() => set('set', null)}
					>Show all automations</button
				>
			</p>
		{/if}

		{#if failed}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{failed}</span></div>
		{:else if rules === null}
			<p class="quiet">Loading automations…</p>
		{:else if shown.length === 0}
			<section class="hc-panel">
				<div class="hc-empty">
					{#if rows.length === 0}
						<strong>No automations yet</strong>
						An automation does something when something happens: lights on at sunset, a message when a
						door stays open.
						{#if canWrite}<a class="hc-btn go" href="/settings/automations/new"
								><Plus size={16} aria-hidden="true" />New automation</a
							>{/if}
					{:else}
						<strong>Nothing matches</strong>
						No automation matches{query.trim() ? ` “${query.trim()}”` : ' this filter'}.
						<button
							type="button"
							class="hc-btn"
							onclick={() => {
								query = '';
								set('q', null);
								set('show', null);
							}}>Show them all</button
						>
					{/if}
				</div>
			</section>
		{:else}
			{#each grouped as g (g.tag)}
				<section class="hc-panel group">
					<div class="hc-panel-head">
						<h2 class="hc-section-title">{g.title}</h2>
						{#if g.tag !== '' && g.tag !== g.title}<code class="tag">{g.tag}</code>{/if}
						<span class="hc-small">{g.count}</span>
						<span class="grow"></span>
						{#if g.tag !== '' && wide.current && canWrite}
							<button
								type="button"
								class="hc-btn small quiet"
								onclick={() => turnTag(g.tag, g.title, true)}>All on</button
							>
							<button
								type="button"
								class="hc-btn small quiet"
								onclick={() => turnTag(g.tag, g.title, false)}>All off</button
							>
						{/if}
					</div>
					<ul class="hc-list">
						{#each g.items as item ('row' in item ? item.row.rule.id : item.family.key)}
							{@render itemOf(item)}
						{/each}
					</ul>
				</section>
			{/each}
		{/if}
		{#if rules && shown.length > 0}
			<p class="hc-small">An automation with two tags is under both.</p>
		{/if}
		{#if values.length}
			<details class="hc-panel values">
				<summary>House values automations keep <span class="n">{values.length}</span></summary>
				<dl class="hc-kv">
					{#each values as [name, v] (name)}
						<dt><code>{name}</code></dt>
						<dd>{typeof v === 'string' ? v : JSON.stringify(v)}</dd>
					{/each}
				</dl>
				<p class="hc-small">As they are now. homeCore forgets them when it restarts.</p>
			</details>
		{/if}
	</SettingsPage>

	{#if selected.length > 0}
		<div class="bulk" role="region" aria-label="Selected automations">
			<strong>{selected.length} selected</strong>
			<button type="button" class="hc-btn small" disabled={busy} onclick={() => bulkTurn(true)}
				>Turn on</button
			>
			<button type="button" class="hc-btn small" disabled={busy} onclick={() => bulkTurn(false)}
				>Turn off</button
			>
			<span class="tagset">
				<input
					class="hc-input"
					bind:value={tagText}
					placeholder="A tag"
					aria-label="Tag"
					list="known-tags"
				/>
				<button
					type="button"
					class="hc-btn small"
					disabled={busy || tagText.trim() === ''}
					onclick={() => bulkTag(true)}>Tag</button
				>
				<button
					type="button"
					class="hc-btn small"
					disabled={busy || tagText.trim() === ''}
					onclick={() => bulkTag(false)}>Untag</button
				>
			</span>
			{#if groups.length}
				<span class="tagset">
					<select class="hc-select" bind:value={intoSet} aria-label="Set">
						<option value="">A set</option>
						{#each groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
					</select>
					<button
						type="button"
						class="hc-btn small"
						disabled={busy || !intoSet}
						onclick={() => bulkSet(true)}>Add to set</button
					>
					<button
						type="button"
						class="hc-btn small"
						disabled={busy || !intoSet}
						onclick={() => bulkSet(false)}>Take out</button
					>
				</span>
			{/if}
			<datalist id="known-tags">
				{#each [...new Set(rows.flatMap((r) => r.rule.tags ?? []))].sort() as t (t)}<option
						value={t}
					></option>{/each}
			</datalist>
			<button
				type="button"
				class="hc-btn small"
				disabled={busy}
				onclick={() => download($state.snapshot(selected), `homecore-rules-${stamp()}.json`)}
				>Export</button
			>
			<button type="button" class="hc-btn small danger" disabled={busy} onclick={bulkDelete}
				>Delete</button
			>
			<button
				type="button"
				class="hc-btn icon quiet"
				aria-label="Clear selection"
				onclick={() => (picked = {})}><X size={18} aria-hidden="true" /></button
			>
		</div>
	{/if}
{/if}

<style>
	.search {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex: 1 1 260px;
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
	.n {
		opacity: 0.7;
		font-variant-numeric: tabular-nums;
	}
	.n.bad {
		opacity: 1;
		color: var(--state-bad-ink);
	}
	.grow {
		flex: 1;
	}
	.group .hc-panel-head {
		gap: var(--space-2);
	}
	.tag {
		padding: 1px 6px;
		border-radius: var(--r-s);
		background: var(--surface-2);
		font-family: var(--font-num);
		font-size: var(--text-label);
		color: var(--ink-muted);
	}
	.row {
		flex-wrap: wrap;
	}
	.row.kin {
		padding-left: calc(var(--space-4) + 26px);
		background: color-mix(in srgb, var(--ink) 3%, transparent);
	}
	.row.picked {
		background: var(--nav-on);
	}
	.row > :global(svg) {
		flex: none;
		color: var(--ink-muted);
	}
	.say {
		display: flex;
		flex-direction: column;
		gap: 2px;
		color: var(--ink);
		font-weight: 500;
		text-decoration: none;
	}
	.say.off .words {
		color: var(--ink-muted);
	}
	.say:hover .words {
		text-decoration: underline;
		text-decoration-color: var(--line-strong);
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.last {
		flex: none;
		white-space: nowrap;
	}
	.under {
		flex: 1 1 100%;
		min-width: 0;
		margin: 0;
		white-space: normal;
		overflow-wrap: anywhere;
		text-decoration: none;
	}
	.under.by {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.under.by.wait {
		color: var(--state-on-ink);
	}
	.under.by.bad {
		color: var(--state-bad-ink);
	}
	.under a {
		color: var(--accent);
	}
	.family {
		background: color-mix(in srgb, var(--ink) 3%, transparent);
	}
	.fold {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--row);
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.fold :global(svg) {
		flex: none;
		color: var(--ink-muted);
	}
	.set-body {
		display: flex;
		flex-direction: column;
	}
	.looking {
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.pad {
		margin: 0;
		padding: var(--space-3) var(--space-4);
	}
	.set-form {
		flex: 1 1 100%;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: var(--space-3);
		padding: var(--space-2) 0;
	}
	.set-form .buttons,
	.set-form .problem,
	.set-form .wide-line {
		grid-column: 1 / -1;
		margin: 0;
	}
	.set-form .buttons {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.problem {
		font-size: var(--text-note);
		color: var(--state-bad-ink);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	.note {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface);
		font-size: var(--text-note);
	}
	.failures ul {
		margin: var(--space-2) 0;
		padding-left: 18px;
	}
	.failures span {
		display: block;
	}
	.values {
		padding: var(--space-3) var(--space-4);
	}
	.values summary {
		font-weight: 600;
		cursor: pointer;
	}
	.values dl {
		margin: var(--space-3) 0;
	}
	.values dd {
		overflow-wrap: anywhere;
	}
	.bulk {
		position: sticky;
		bottom: calc(72px + env(safe-area-inset-bottom));
		z-index: 3;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		margin-top: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--r-l);
		border: 1px solid var(--line-strong);
		background: var(--surface-2);
		box-shadow: var(--shadow);
	}
	@media (min-width: 700px) and (orientation: landscape), (min-width: 1100px) {
		.bulk {
			bottom: var(--space-4);
		}
	}
	.bulk strong {
		flex: 1 1 auto;
	}
	.tagset {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.tagset .hc-input {
		width: 12ch;
		height: var(--control-s);
	}
	.tagset .hc-select {
		height: var(--control-s);
	}
	@media (max-width: 699px) {
		.last {
			flex: 1 1 100%;
			order: 5;
		}
		.chips {
			width: 100%;
		}
	}
	/* Runs per day: one column a day, failed runs stacked on top in the problem color. */
	.runs {
		display: flex;
		align-items: flex-end;
		gap: var(--space-2);
	}
	.runs .day {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-1);
	}
	.runs .n {
		min-height: 16px;
		font-family: var(--font-num);
	}
	.runs .col {
		width: 100%;
		max-width: 44px;
		height: 64px;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		border-bottom: 1px solid var(--line);
	}
	.runs .col.none {
		border-bottom-style: dashed;
	}
	.runs .ok {
		background: var(--state-info);
	}
	.runs .bad {
		background: var(--state-bad);
		border-radius: 2px 2px 0 0; /* style-guard: data */
	}
	.runs .ok:first-child {
		border-radius: 2px 2px 0 0; /* style-guard: data */
	}
</style>
