<!--
	One rule (A2, doc 09 §3): what it does in a sentence, what's wrong with
	it, why it did or didn't run lately (its history, newest first), a test
	against the house as it is now, the rules it's a family with, and its text.
	On and off, tags, a copy, export and delete. Changing what it does is the
	editor's (A3).
-->
<script lang="ts">
	import DateTimeField from '#lib/components/pick/DateTimeField.svelte';
	import { timeOf } from '#lib/when.js';
	import { alertKinds } from '#lib/alertKinds.svelte.js';
	import { onMount } from 'svelte';
	import { alertRules } from '#lib/admin.js';
	import { core } from '#lib/core.svelte.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import X from '@lucide/svelte/icons/x';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Zap from '@lucide/svelte/icons/zap';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import Play from '@lucide/svelte/icons/play';
	import Info from '@lucide/svelte/icons/info';
	import Check from '@lucide/svelte/icons/check';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Minus from '@lucide/svelte/icons/minus';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { whenText as agoText, whyNot } from '#lib/ruleList.js';
	import Words from '#lib/components/rules/Words.svelte';
	import ReplaceDevice from '#lib/components/ReplaceDevice.svelte';
	import { removedId, removedLabel } from '#lib/removedDevices.js';
	import { devices } from '#lib/devices.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { displayName } from '#lib/devices.js';
	import { scenes } from '#lib/scenes.svelte.js';
	import { rotations } from '#lib/rotations.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { live } from '#lib/live.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { capitalised, readRule, sentence, type Rule, type Step } from '#lib/ruleWords.js';
	import {
		dayOf,
		familiesOf,
		houseOf,
		likelyFor,
		onlyTells,
		repoint,
		rowsOf
	} from '#lib/ruleList.js';
	import { describeStep } from '#lib/pluginUi/describe.js';
	import { runsOf, tested, worthWatching, type Record_, type Tested } from '#lib/ruleRuns.js';
	import {
		cloneRule,
		deleteRule,
		download,
		history,
		loadRules,
		modeMade,
		ronOf,
		saveRule,
		loadVocabulary,
		repointAll,
		rulesNaming,
		runRule,
		setEnabled,
		testRule,
		loadPaused,
		resumeRule
	} from '#lib/ruleAdmin.js';
	import { featuresOf, type Features } from '#lib/ruleEdit.js';

	const id = $derived(page.params.id ?? '');
	// Someone who may read rules but not change them sees it, and nothing to press.
	const canWrite = $derived(session.can('automations:write'));

	let all = $state<Rule[] | null>(null);
	let records = $state<Record_[]>([]);
	let byMode = $state<Record<string, string>>({});
	let failed = $state<string | null>(null);

	async function load() {
		const res = await loadRules();
		if (!res.ok) failed = res.error;
		else {
			failed = null;
			all = res.data;
		}
	}
	/** The rules, then this one's history: none is asked for a rule that isn't there. */
	async function loadBoth() {
		await load();
		if (all?.some((r) => r.id === id)) await loadHistory();
	}
	async function loadHistory() {
		const res = await history(id);
		records = res.ok ? res.data : [];
		void loadPause();
	}
	// Paused by another rule (homeCore 0.1.84): its moment doesn't run it.
	let paused = $state(false);
	async function loadPause() {
		const p = await loadPaused();
		paused = p.ok && p.data.paused.includes(id);
	}
	async function resume() {
		const r = await resumeRule(id);
		if (r.ok) paused = false;
		else note = r.error;
	}

	let features = $state<Features | null>(null);
	onMount(() => {
		void modeMade().then((m) => (byMode = m));
		void loadVocabulary().then((v) => (features = featuresOf(v)));
		const stop = live.listen((frame) => {
			const f = frame as { type: string; rule_id?: string; rule?: Rule };
			// A run, one its checks couldn't settle, or a step that failed: all history.
			if (
				(f.type === 'rule_fired' ||
					f.type === 'rule_evaluation_failed' ||
					f.type === 'action_failed') &&
				f.rule_id === id
			)
				void loadHistory();
			// A step's command not seen to work (core 0.1.133): its run is updated.
			else if (
				f.type === 'device_command_unconfirmed' &&
				(f as { source?: string; source_id?: string }).source === 'rule' &&
				(f as { source_id?: string }).source_id === id
			)
				void loadHistory();
			// Any rule running may pause or resume this one.
			else if (f.type === 'rule_fired' || (f.type === 'rule_changed' && f.rule?.id === id))
				void loadPause();
			if (f.type === 'rule_changed' && f.rule && all) {
				const changed = f.rule;
				all = all.some((r) => r.id === changed.id)
					? all.map((r) => (r.id === changed.id ? changed : r))
					: [...all, changed];
			}
			if (f.type === 'rule_removed' && all) all = all.filter((r) => r.id !== f.rule_id);
		});
		const back = () => {
			if (document.visibilityState === 'visible') void loadBoth();
		};
		document.addEventListener('visibilitychange', back);
		return () => {
			stop();
			document.removeEventListener('visibilitychange', back);
		};
	});

	const rule = $derived(all?.find((r) => r.id === id));
	// Alert rules by name, so a trigger on one reads as “Freezer warming up”.
	let alertRuleNames = $state<{ id: string; name: string }[]>([]);
	onMount(() => void alertRules().then((r) => (alertRuleNames = r ?? [])));
	const house = $derived(
		houseOf(
			devices.byId,
			scenes.list,
			all ?? [],
			alertKinds.list,
			describeStep,
			alertRuleNames,
			rooms.list,
			rotations.list
		)
	);
	$effect(() => alertKinds.ensure());
	$effect(() => {
		if (session.can('automations:read')) void rotations.load();
	});
	const row = $derived(rule ? rowsOf([rule], house, {}, byMode)[0] : undefined);
	const reading = $derived(rule ? readRule(house, rule) : null);
	const words = $derived(rule ? sentence(house, rule) : []);
	const runs = $derived(rule ? runsOf(house, rule, records) : []);
	// A run still waiting to hear from its devices settles within 5 s; a
	// confirmed one sends no event, so look again once it should have — for a
	// recent run only, so one left `pending` isn't asked about forever — and
	// a few times at most in a row, in case this browser's clock runs behind.
	let looks = 0;
	$effect(() => {
		if (!worthWatching(records)) {
			looks = 0;
			return;
		}
		if (looks >= 5) return;
		const t = setTimeout(() => {
			looks++;
			void loadHistory();
		}, 6000);
		return () => clearTimeout(t);
	});
	const family = $derived(rule && all ? familiesOf(all).get(rule.id) : undefined);
	const kin = $derived(
		family ? (all ?? []).filter((r) => family.ids.includes(r.id) && r.id !== id) : []
	);
	const madeBy = $derived(rule ? byMode[rule.id] : undefined);

	$effect(() =>
		heading.show(null, {
			href: '/settings/automations',
			label: 'Automations'
		})
	);

	let note = $state<string | null>(null);
	let busy = $state(false);

	async function replace(next: Rule, done: string) {
		busy = true;
		const res = await saveRule($state.snapshot(next) as Rule);
		busy = false;
		if (!res.ok) note = res.error;
		else {
			all = (all ?? []).map((r) => (r.id === id ? res.data : r));
			note = done;
		}
	}

	async function turn(on: boolean) {
		const res = await setEnabled(id, on);
		if (!res.ok) note = res.error;
		else all = (all ?? []).map((r) => (r.id === id ? res.data : r));
	}

	// ---- a device it names that the house doesn't have ----
	const fixes = $derived(
		row && rule ? row.missing.map((m) => ({ id: m, to: likelyFor(m, devices.byId) })) : []
	);
	async function sendTo(from: string, to: string) {
		if (!rule) return;
		const toName = displayName(devices.byId[to]!);
		// Other rules naming the same missing device are fixed with it, at once.
		const others = core.since('0.1.82')
			? rulesNaming(all ?? [], from).filter((r) => r.id !== rule.id)
			: [];
		if (others.length > 0) {
			const yes = await ask({
				title: `Send ${others.length + 1} rules to ${toName} instead?`,
				body: `This rule and ${others.length === 1 ? `“${others[0]!.name}”` : `${others.length} others`} name “${from}”. Every place they do will name ${toName} (${to}), and any turned off because it was deleted are turned on again.`,
				go: 'Change them'
			});
			if (!yes) return;
			const res = await repointAll(from, to);
			note = res.ok ? `${res.data.changed.length} rules now name ${toName}.` : res.error;
			if (res.ok) await load();
			return;
		}
		const yes = await ask({
			title: `Send it to ${toName} instead?`,
			body: `Every place this rule names “${from}” will name ${toName} (${to}). Nothing else changes.`,
			go: 'Change it'
		});
		if (yes) await replace(repoint(rule, from, to), `It now names ${toName}.`);
	}

	// A device removed from under it (homeCore left `DELETED:<id>`): homeCore
	// re-points every automation that used it and turns them back on.
	let choosing = $state<string | null>(null);
	async function replaceGone(gone: string, to: string) {
		if (!rule) return;
		const d = devices.byId[to];
		const toName = d ? displayName(d) : to;
		const others = rulesNaming(all ?? [], gone).filter((r) => r.id !== rule.id);
		const yes = await ask({
			title: `Use ${toName} instead?`,
			body: `${others.length ? `This automation and ${others.length === 1 ? `“${others[0]!.name}”` : `${others.length} others`} used` : 'It used'} the removed device ${gone}. ${others.length ? 'They' : 'It'} will use ${toName} (${to}), and any turned off because it was removed are turned on again.`,
			go: 'Use it'
		});
		if (!yes) return;
		busy = true;
		const res = await repointAll(gone, to);
		busy = false;
		note = res.ok
			? `${res.data.changed.length === 1 ? 'It uses' : `${res.data.changed.length} automations use`} ${toName} now.`
			: res.error;
		if (res.ok) {
			choosing = null;
			await load();
		}
	}

	// ---- tags (E9) ----
	let newTag = $state('');
	async function addTag() {
		const tag = newTag.trim().toLowerCase();
		if (!rule || tag === '' || rule.tags?.includes(tag)) return;
		newTag = '';
		await replace({ ...rule, tags: [...(rule.tags ?? []), tag] }, `Tagged “${tag}”.`);
	}
	async function dropTag(tag: string) {
		if (!rule) return;
		await replace(
			{ ...rule, tags: (rule.tags ?? []).filter((t) => t !== tag) },
			`No longer tagged “${tag}”.`
		);
	}
	const knownTags = $derived([...new Set((all ?? []).flatMap((r) => r.tags ?? []))].sort());

	// ---- copy, export, delete ----
	async function copy() {
		busy = true;
		const res = await cloneRule(id);
		busy = false;
		if (!res.ok) note = res.error;
		else void goto(`/settings/automations/${encodeURIComponent(res.data.id)}`);
	}
	async function remove() {
		if (!rule) return;
		const yes = await ask({
			title: `Delete “${rule.name}”?`,
			lost: [
				'It stops running, and its file goes.',
				'Export it first to keep a copy you can import again.'
			],
			go: 'Delete',
			danger: true
		});
		if (!yes) return;
		const res = await deleteRule(id);
		if (!res.ok) note = res.error;
		else void goto('/settings/automations', { replace: true });
	}
	const fileName = (r: Rule) =>
		`${
			r.name
				.replace(/[^\p{L}\p{N}]+/gu, '-')
				.replace(/^-|-$/g, '')
				.toLowerCase() || 'rule'
		}.json`;

	// ---- test: now, or as if it were another time ----
	let test = $state<Tested | null>(null);
	let testing = $state(false);
	let atTime = $state(false);
	/** `datetime-local`'s value: the house's own time, as homeCore reads it. */
	let at = $state('');
	async function runTest() {
		if (!rule) return;
		const then = atTime && at ? at : undefined;
		testing = true;
		const res = await testRule(id, then);
		testing = false;
		if (!res.ok) note = res.error;
		else test = tested(house, rule, res.data, then ? whenText(then) : undefined);
	}
	/** "at 22:30 on Sun 19 Oct". */
	function whenText(local: string): string {
		const [d, t] = local.split('T');
		const day = new Date(`${d}T12:00:00`).toLocaleDateString(undefined, {
			weekday: 'short',
			day: 'numeric',
			month: 'short'
		});
		return `at ${t ? timeOf(new Date(local)) : ''} on ${day}`;
	}
	function chooseTime(on: boolean) {
		atTime = on;
		test = null;
		if (on && !at) {
			const n = new Date(clock.now);
			const pad = (x: number) => String(x).padStart(2, '0');
			at = `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}T${pad(n.getHours())}:${pad(n.getMinutes())}`;
		}
	}

	// ---- run it now ----
	let running = $state(false);
	async function runNow(checks: boolean) {
		if (!rule) return;
		const yes = await ask({
			title: checks ? `Run “${rule.name}” now?` : `Do the steps of “${rule.name}” now?`,
			body: checks
				? 'As if its moment came: its checks still decide, and if they pass it does its steps on the house, for real.'
				: 'Its steps are done on the house, for real, whatever its checks say.',
			go: checks ? 'Run it' : 'Do the steps'
		});
		if (!yes) return;
		running = true;
		const res = await runRule(id, checks);
		running = false;
		note = res.ok
			? checks
				? 'Asked. What it did shows under Recent runs in a moment.'
				: 'Asked. Its steps are being done; they show under Recent runs in a moment.'
			: res.error;
		// A run its checks stop isn't announced; look anyway.
		if (res.ok) setTimeout(() => void loadHistory(), 1500);
	}

	// A different rule (a family member, a copy) is a different page.
	$effect(() => {
		void id;
		test = null;
		text = null;
		showText = false;
		note = null;
		void loadBoth();
	});

	// ---- runs, folded open one at a time ----
	let open = $state<string | null>(null);
	/** A run's or a step's tone as the shared state colors. */
	const STATE: Record<string, string> = {
		good: 'good',
		bad: 'bad',
		warn: 'on',
		pending: 'info',
		muted: 'off',
		quiet: 'off'
	};
	const stateOf = (tone: string) => STATE[tone] ?? 'off';
	const failing = $derived(!!rule?.error || fixes.length > 0 || runs[0]?.tone === 'bad');
	const pageState = $derived(
		!rule
			? undefined
			: failing
				? {
						kind: 'bad' as const,
						word: !rule.enabled ? 'Off, needs a look' : rule.error ? 'Not running' : 'Failing'
					}
				: rule.enabled
					? { kind: 'on' as const, word: 'On' }
					: { kind: 'off' as const, word: 'Off' }
	);
	const today = $derived(
		runs.filter((r) => new Date(r.at).toDateString() === new Date(clock.now).toDateString()).length
	);
	const facts = $derived(
		[
			runs[0]
				? `Its moment last came ${agoText(runs[0].at, clock.now)}`
				: 'Its moment has not come lately',
			today > 0 ? `${today === 1 ? 'once' : `${today} times`} today` : '',
			madeBy ? `made by ${madeBy}` : ''
		]
			.filter(Boolean)
			.join(' · ')
	);
	const time = (iso: string) => timeOf(iso);

	// ---- as text ----
	let text = $state<string | null>(null);
	let showText = $state(false);
	async function readText() {
		showText = !showText;
		if (!showText || text !== null || !rule) return;
		const res = await ronOf(id);
		text =
			res.ok && typeof res.data === 'string'
				? res.data
				: JSON.stringify($state.snapshot(rule), null, 2);
	}
</script>

{#snippet stepsOf(steps: Step[], top: boolean)}
	<ol class="steps" class:top>
		{#each steps as s, i (i)}
			<li class:off={s.off}>
				<span
					><Words words={s.words} />{#if s.off}<em> (turned off)</em>{/if}</span
				>
				{#if s.branches}
					{#each s.branches as b, j (j)}
						{#if b.steps.length > 0}
							<div class="branch">
								{#if b.label}<span class="hc-eyebrow">{b.label}</span>{/if}
								{@render stepsOf(b.steps, false)}
							</div>
						{/if}
					{/each}
				{/if}
			</li>
		{/each}
	</ol>
{/snippet}

{#if !session.can('automations:read')}
	<p class="quiet">Settings are for people who may change the house.</p>
{:else if failed}
	<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{failed}</span></div>
{:else if all === null}
	<p class="quiet">Loading…</p>
{:else if !rule || !reading || !row}
	<SettingsPage title="Automation">
		<section class="hc-panel">
			<div class="hc-empty">
				<strong>There’s no such automation</strong>
				It may have been deleted.
				<a class="hc-btn" href="/settings/automations">All automations</a>
			</div>
		</section>
	</SettingsPage>
{:else}
	<SettingsPage title={rule.name} state={pageState} {facts}>
		{#snippet actions()}
			<button
				type="button"
				class="hc-btn"
				onclick={() => download([$state.snapshot(rule) as Rule], fileName(rule))}>Export</button
			>
			{#if canWrite}<button type="button" class="hc-btn" disabled={busy} onclick={copy}
					>Make a copy</button
				>{/if}
			{#if !madeBy && canWrite}<a
					class="hc-btn go"
					href={`/settings/automations/${encodeURIComponent(id)}/edit`}
					><Pencil size={15} aria-hidden="true" />Edit</a
				>{/if}
		{/snippet}

		<div class="bar">
			<label class="onoff">
				<input
					type="checkbox"
					class="hc-switch"
					checked={rule.enabled}
					disabled={!!madeBy || !canWrite}
					onchange={(e) => void turn(e.currentTarget.checked)}
				/>
				{rule.enabled ? 'On' : 'Off'}
			</label>
			<ul class="tags" aria-label="Tags">
				{#each rule.tags ?? [] as t (t)}
					<li class="hc-chip">
						{t}
						{#if !madeBy && canWrite}<button
								type="button"
								aria-label={`Remove the tag ${t}`}
								disabled={busy}
								onclick={() => dropTag(t)}><X size={14} aria-hidden="true" /></button
							>{/if}
					</li>
				{/each}
				{#if !madeBy && canWrite}
					<li>
						<input
							class="hc-input addtag"
							bind:value={newTag}
							placeholder="Add a tag"
							aria-label="Add a tag"
							list="tags-known"
							onkeydown={(e) => e.key === 'Enter' && void addTag()}
							onblur={() => void addTag()}
						/>
						<datalist id="tags-known"
							>{#each knownTags as t (t)}<option value={t}></option>{/each}</datalist
						>
					</li>
				{/if}
			</ul>
		</div>

		{#if note}<p class="note" role="status">{note}</p>{/if}
		{#if madeBy}
			<div class="hc-notice">
				<Info size={18} aria-hidden="true" />
				<span class="hc-notice-text"
					>{madeBy}’s definition made this automation, and changes it. Change it in
					<a href="/settings/modes">Modes</a>.</span
				>
			</div>
		{/if}
		{#if rule.error}
			<div class="hc-notice bad" role="alert">
				<TriangleAlert size={18} aria-hidden="true" />
				<span class="hc-notice-text">homeCore can’t run it: {whyNot(rule.error)}</span>
			</div>
		{/if}
		{#if paused}
			<div class="hc-notice">
				<Info size={18} aria-hidden="true" />
				<span class="hc-notice-text"
					><strong>Another automation paused it.</strong> Its moment doesn’t run it until an automation
					resumes it, or you do.</span
				>
				{#if canWrite}<button type="button" class="hc-btn small" onclick={resume}>Resume it</button
					>{/if}
			</div>
		{/if}
		{#each fixes as f (f.id)}
			{@const gone = removedId(f.id)}
			<div class="fix">
				<div class="hc-notice bad">
					<TriangleAlert size={18} aria-hidden="true" />
					<span class="hc-notice-text">
						{#if gone}
							<strong>{removedLabel(gone)}.</strong> The device was removed, so homeCore turned this automation
							off until it uses another device.
						{:else}
							<strong>It names a device homeCore doesn’t have</strong> (<code>{f.id}</code>).
							homeCore reports its steps as done, but nothing receives them.
						{/if}
					</span>
					{#if f.to && !madeBy && canWrite}
						<button
							type="button"
							class="hc-btn small"
							disabled={busy}
							onclick={() =>
								gone ? replaceGone(gone, f.to!.device_id) : sendTo(f.id, f.to!.device_id)}
							>Send it to {displayName(f.to)}</button
						>
					{/if}
					{#if gone && !madeBy && canWrite && choosing !== gone}
						<button
							type="button"
							class="hc-btn small"
							disabled={busy}
							onclick={() => (choosing = gone)}>Choose another device</button
						>
					{/if}
				</div>
				{#if gone && choosing === gone}
					<ReplaceDevice
						removed={gone}
						{busy}
						onpick={(to) => replaceGone(gone, to)}
						oncancel={() => (choosing = null)}
					/>
				{/if}
			</div>
		{/each}
		{#if onlyTells(rule)}
			<div class="hc-notice">
				<Info size={18} aria-hidden="true" />
				<span class="hc-notice-text"
					>It only sends a message. If that’s about something staying open or on, an
					<a href="/settings/alerts">alert</a> says so without an automation, and clears itself.</span
				>
			</div>
		{/if}

		<div class="grid">
			<div class="main">
				<section class="hc-panel" aria-label="The automation in full">
					<ul class="hc-list">
						<li class="hc-item part">
							<span class="hc-item-icon"><Zap size={16} aria-hidden="true" /></span>
							<div class="hc-item-body">
								<p class="hc-eyebrow">When</p>
								<p class="said"><Words words={capitalised(reading.when)} /></p>
							</div>
						</li>
						{#if reading.checks.length > 0}
							<li class="hc-item part">
								<span class="hc-item-icon"><ListChecks size={16} aria-hidden="true" /></span>
								<div class="hc-item-body">
									<p class="hc-eyebrow">Only if</p>
									<ul class="checks">
										{#each reading.checks as c, i (i)}<li><Words words={c} /></li>{/each}
									</ul>
								</div>
							</li>
						{/if}
						<li class="hc-item part">
							<span class="hc-item-icon"><Play size={16} aria-hidden="true" /></span>
							<div class="hc-item-body">
								<p class="hc-eyebrow">Do</p>
								{#if reading.steps.length > 0}{@render stepsOf(reading.steps, true)}{:else}<p
										class="hc-small"
									>
										Nothing.
									</p>{/if}
							</div>
						</li>
						{#if reading.more.length > 0}
							<li class="hc-item part">
								<span class="hc-item-icon"><Info size={16} aria-hidden="true" /></span>
								<div class="hc-item-body">
									<p class="hc-eyebrow">More</p>
									<ul class="checks">
										{#each reading.more as m (m)}<li>{m}</li>{/each}
									</ul>
								</div>
							</li>
						{/if}
					</ul>
				</section>

				<section class="hc-panel" aria-label="Recent runs">
					<div class="hc-panel-head">
						<h2 class="hc-eyebrow">Recent runs</h2>
						{#if runs.length > 0}<span class="hc-small"
								>{runs.length === 1
									? 'The one time its moment came'
									: `The last ${runs.length} times its moment came`}</span
							>{/if}
					</div>
					{#if runs.length === 0}
						<div class="hc-empty">
							<strong>Nothing yet</strong>
							homeCore keeps the last 20 times each automation’s moment came, including across restarts.
						</div>
					{:else}
						<ol class="hc-list runs">
							{#each runs as r, i (r.at + i)}
								{@const day = dayOf(r.at, clock.now)}
								{@const isOpen = open === r.at}
								{#if i === 0 || dayOf(runs[i - 1]!.at, clock.now) !== day}<li
										class="day hc-eyebrow"
									>
										{day}
									</li>{/if}
								<li class="hc-item run" class:open={isOpen}>
									<button
										type="button"
										class="runline"
										aria-expanded={isOpen}
										onclick={() => (open = isOpen ? null : r.at)}
									>
										<span class="time">{time(r.at)}</span>
										<span class={`hc-item-icon tone ${stateOf(r.tone)}`} aria-hidden="true"
											>{#if r.tone === 'good'}<Check
													size={16}
												/>{:else if r.tone === 'bad' || r.tone === 'warn'}<TriangleAlert
													size={16}
												/>{:else}<Minus size={16} />{/if}</span
										>
										<span class="sum"
											><span class={`hc-state ${stateOf(r.tone)}`}>{r.outcome}</span>
											<span class="hc-small"><Words words={r.summary} /></span></span
										>
										{#if isOpen}<ChevronUp size={16} aria-hidden="true" />{:else}<ChevronDown
												size={16}
												aria-hidden="true"
											/>{/if}
									</button>
									{#if isOpen}
										<ol class="lines">
											{#each r.lines as l, j (j)}
												<li>
													<span class="k">{l.label}</span>
													<span class="v"><Words words={l.words} /></span>
													{#if l.mark}<span class={`hc-state ${stateOf(l.tone)}`}>{l.mark}</span
														>{/if}
												</li>
											{/each}
										</ol>
									{/if}
								</li>
							{/each}
						</ol>
					{/if}
				</section>
			</div>

			<aside>
				<section class="hc-panel">
					<div class="hc-panel-head"><h2 class="hc-eyebrow">Test it</h2></div>
					<div class="hc-panel-body side">
						<span class="hc-small"
							>Asks its checks about the house as it is {atTime ? 'then' : 'now'}. Nothing is done.</span
						>
						{#if features?.testAt}
							<div class="hc-seg" role="radiogroup" aria-label="When">
								<button
									type="button"
									role="radio"
									aria-checked={!atTime}
									onclick={() => chooseTime(false)}>Now</button
								>
								<button
									type="button"
									role="radio"
									aria-checked={atTime}
									onclick={() => chooseTime(true)}>At a time</button
								>
							</div>
							{#if atTime}
								<DateTimeField
									bind:value={at}
									label="The time to test at"
									onchange={() => (test = null)}
								/>
								<span class="hc-small"
									>Times of day and how long things have lasted move to then; devices and modes stay
									as they are now.</span
								>
							{/if}
						{/if}
						<button
							type="button"
							class="hc-btn"
							disabled={testing || (atTime && !at)}
							onclick={runTest}>{testing ? 'Testing…' : 'Test'}</button
						>
						{#if test}
							<div class="result" class:yes={test.yes} role="status">
								<strong>{test.headline}</strong>
								{#if test.lines.length > 0}
									<ol class="lines">
										{#each test.lines as l, j (j)}
											<li>
												<span class="v"><Words words={l.words} /></span>{#if l.mark}<span
														class={`hc-state ${stateOf(l.tone)}`}>{l.mark}</span
													>{/if}
											</li>
										{/each}
									</ol>
								{/if}
							</div>
						{/if}
					</div>
				</section>

				{#if features?.runNow && canWrite}
					<section class="hc-panel">
						<div class="hc-panel-head"><h2 class="hc-eyebrow">Run it now</h2></div>
						<div class="hc-panel-body side">
							<span class="hc-small"
								>As if its moment came, even while it’s off. Its steps are done on the house.</span
							>
							<button type="button" class="hc-btn" disabled={running} onclick={() => runNow(true)}
								><Play size={15} aria-hidden="true" />Run it</button
							>
							{#if rule.conditions?.length || rule.required_expression || rule.trigger_condition}
								<button
									type="button"
									class="hc-btn quiet"
									disabled={running}
									onclick={() => runNow(false)}>Do its steps, skipping its checks</button
								>
							{/if}
						</div>
					</section>
				{/if}

				{#if kin.length > 0 && family}
					<section class="hc-panel">
						<div class="hc-panel-head">
							<h2 class="hc-eyebrow">{family.label}</h2>
						</div>
						<p class="hc-small pad">
							{kin.length === 1
								? 'Another automation looks'
								: `${kin.length} other automations look`} like part of the same thing.
						</p>
						<ul class="hc-list">
							{#each kin as k (k.id)}
								<li class="hc-item">
									<a class="hc-item-body" href={`/settings/automations/${encodeURIComponent(k.id)}`}
										>{k.name}</a
									>
									<span class="hc-state" class:on={k.enabled} class:off={!k.enabled}
										>{k.enabled ? 'On' : 'Off'}</span
									>
								</li>
							{/each}
						</ul>
					</section>
				{/if}

				<section class="hc-panel">
					<button type="button" class="disclose" aria-expanded={showText} onclick={readText}>
						<span class="hc-eyebrow">As text</span>
						{#if showText}<ChevronUp size={16} aria-hidden="true" />{:else}<ChevronDown
								size={16}
								aria-hidden="true"
							/>{/if}
					</button>
					{#if showText}
						<pre>{text ?? 'Reading it…'}</pre>
					{/if}
				</section>

				{#if session.can('audit:read')}
					<a
						class="hc-btn quiet"
						href={`/settings/audit?about=automation:${encodeURIComponent(id)}&name=${encodeURIComponent(rule.name)}`}
						>Who has changed it, in the audit</a
					>
				{/if}
			</aside>
		</div>

		{#if !madeBy && canWrite}
			<div class="foot">
				<button type="button" class="hc-btn danger" onclick={remove}>Delete</button>
				<span class="hc-small">It stops running, and its file goes.</span>
			</div>
		{/if}
	</SettingsPage>
{/if}

<style>
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}
	.onoff {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-weight: 600;
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.tags button {
		display: flex;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink-muted);
		cursor: pointer;
	}
	.addtag {
		width: 14ch;
		height: var(--control-s);
	}
	.note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface);
		font-size: var(--text-note);
	}
	.fix {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.hc-notice a {
		color: var(--accent);
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-5);
	}
	@media (min-width: 1000px) {
		.grid {
			grid-template-columns: minmax(0, 1fr) 320px;
			align-items: start;
		}
	}
	.main,
	aside {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		min-width: 0;
	}
	.part {
		align-items: flex-start;
		flex-wrap: nowrap;
		padding-top: var(--space-3);
		padding-bottom: var(--space-3);
	}
	.part .hc-item-body {
		font-weight: 500;
	}
	.part p {
		margin: 0;
	}
	.said {
		margin-top: 4px;
		font-size: var(--text-row);
		line-height: 22px;
	}
	.checks,
	.steps {
		margin: 4px 0 0;
		padding-left: 20px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: var(--text-row);
		line-height: 22px;
	}
	.steps:not(.top) {
		margin-top: 4px;
		font-size: var(--text-body);
	}
	.steps li.off {
		color: var(--ink-muted);
	}
	.branch {
		margin: 6px 0;
		padding-left: var(--space-3);
		border-left: 2px solid var(--line-strong);
	}
	em {
		font-style: normal;
		color: var(--ink-muted);
	}
	.runs .day {
		padding: var(--space-3) var(--space-4) var(--space-1);
		border-top: 1px solid var(--card-line);
	}
	.runs .day:first-child {
		border-top: 0;
	}
	.run {
		display: block;
		padding: 0;
	}
	.runline {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		width: 100%;
		min-height: var(--row-2);
		padding: var(--space-2) var(--space-4);
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.runline > :global(svg) {
		flex: none;
		color: var(--ink-muted);
	}
	.time {
		flex: none;
		width: 68px;
		font-size: var(--text-small);
		font-variant-numeric: tabular-nums;
		color: var(--ink-muted);
	}
	.tone.good {
		background: var(--state-good-bg);
		color: var(--state-good-ink);
	}
	.tone.bad {
		background: var(--state-bad-bg);
		color: var(--state-bad-ink);
	}
	.tone.on {
		background: var(--state-on-bg);
		color: var(--state-on-ink);
	}
	.tone.info {
		background: var(--state-info-bg);
		color: var(--state-info-ink);
	}
	.sum {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.lines {
		margin: 0;
		padding: 0 var(--space-4) var(--space-3);
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.result .lines {
		padding: 0;
	}
	.lines li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2);
		font-size: var(--text-note);
	}
	.k {
		flex: none;
		width: 68px;
		font-size: var(--text-label);
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--ink-muted);
	}
	.v {
		flex: 1 1 200px;
		min-width: 0;
	}
	.side {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
	}
	.result {
		align-self: stretch;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface-2);
	}
	.result.yes {
		border-color: var(--state-good);
	}
	.pad {
		margin: 0;
		padding: 0 var(--space-4) var(--space-3);
	}
	.hc-list a.hc-item-body {
		color: var(--ink);
		text-decoration: none;
	}
	.hc-list a.hc-item-body:hover {
		text-decoration: underline;
	}
	.disclose {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		padding: var(--space-3) var(--space-4);
		border: 0;
		background: none;
		color: var(--ink-muted);
		cursor: pointer;
	}
	pre {
		margin: 0;
		padding: 0 var(--space-4) var(--space-4);
		font-family: var(--font-num);
		font-size: 12px;
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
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
		font-size: var(--text-note);
	}
	@media (max-width: 699px) {
		.time {
			width: 56px;
		}
		.runline {
			gap: var(--space-2);
		}
	}
</style>
