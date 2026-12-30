<!--
	A new automation (A3, E5): start from what you want to happen — one of
	the patterns drawn from the house's own rules — or from nothing; or
	combine a family of rules into one (E4). Then the editor.

	From an alert's "Do something…" (`?alert=`), the automation starts with
	its trigger filled in from the alert, marked so, and a few things to do.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { alertRules } from '#lib/admin.js';
	import Bell from '@lucide/svelte/icons/bell';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { ask } from '#lib/confirm.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { scenes } from '#lib/scenes.svelte.js';
	import { rotations } from '#lib/rotations.svelte.js';
	import { plain, sentence, tagOf, type Rule } from '#lib/ruleWords.js';
	import { familiesOf, houseOf } from '#lib/ruleList.js';
	import { describeStep } from '#lib/pluginUi/describe.js';
	import { ALERT_WHENS, blankRule, featuresOf, newStep, type Features } from '#lib/ruleEdit.js';
	import { PATTERNS, combine } from '#lib/ruleCombine.js';
	import { createRule, loadRules, loadVocabulary, setManyEnabled } from '#lib/ruleAdmin.js';
	import { dropDraft, keepDraft, readDraft } from '#lib/ruleDraft.js';
	import RuleEditor from '#lib/components/rules/RuleEditor.svelte';
	import { draftOf, readStart, tieWords } from '#lib/alertStarts.js';

	const params = $derived(page.url.searchParams);
	const pattern = $derived(params.get('pattern'));
	const combineIds = $derived(params.get('combine')?.split(',').filter(Boolean) ?? []);
	const start = $derived(readStart(params.get('alert')));
	const keepKey = $derived(
		combineIds.length
			? `combine:${combineIds.join(',')}`
			: start
				? `alert:${params.get('alert')}`
				: 'new'
	);

	let rules = $state<Rule[]>([]);
	let features = $state<Features | null>(null);
	let draft = $state<Rule | null>(null);
	let members = $state<Rule[]>([]);
	let why = $state<string | null>(null);
	let busy = $state(false);
	let note = $state<string | null>(null);

	onMount(async () => {
		const [res, vocab] = await Promise.all([loadRules(), loadVocabulary()]);
		if (res.ok) rules = res.data;
		features = featuresOf(vocab);
	});

	// What to start from, once the rules and homeCore's features are known.
	$effect(() => {
		if (!features || draft) return;
		const kept = readDraft(keepKey);
		if (combineIds.length) {
			const chosen = rules.filter((r) => combineIds.includes(r.id));
			if (chosen.length < 2) return;
			const family = familiesOf(rules).get(chosen[0]!.id);
			const done = combine(chosen, family?.label ?? chosen[0]!.name, features);
			if ('reason' in done) return void (why = done.reason);
			members = done.members;
			draft = kept?.draft ?? done.rule;
		} else if (start) {
			draft = kept?.draft ?? draftOf(start, blankRule());
		} else if (pattern !== null) {
			draft = kept?.draft ?? PATTERNS.find((p) => p.id === pattern)?.draft() ?? blankRule();
		}
	});

	$effect(() => {
		if (draft) keepDraft(keepKey, { base: null, draft: $state.snapshot(draft) as Rule });
	});

	$effect(() =>
		heading.show(null, {
			href: '/settings/automations',
			label: 'Automations'
		})
	);

	// Alert rules by name, so a trigger on one reads as “Freezer warming up”.
	let alertRuleNames = $state<{ id: string; name: string }[]>([]);
	onMount(() => void alertRules().then((r) => (alertRuleNames = r ?? [])));
	const house = $derived(
		houseOf(
			devices.byId,
			scenes.list,
			rules,
			[],
			describeStep,
			alertRuleNames,
			rooms.list,
			rotations.list
		)
	);
	$effect(() => {
		if (session.can('automations:read')) void rotations.load();
	});
	const kept = $derived(readDraft('new'));

	async function save() {
		if (!draft) return;
		busy = true;
		const res = await createRule($state.snapshot(draft) as Rule);
		if (!res.ok) {
			busy = false;
			return void (note = res.error);
		}
		if (members.length) {
			const off = await setManyEnabled(
				members.map((m) => m.id),
				false
			);
			if (off.error) note = `Saved, but the rules it replaces are still on: ${off.error}`;
		}
		busy = false;
		dropDraft(keepKey);
		void goto(`/settings/automations/${encodeURIComponent(res.data.id)}`);
	}

	async function discard() {
		const yes = await ask({
			title: 'Discard this automation?',
			lost: ['Everything in it. It was never saved.'],
			go: 'Discard',
			danger: true
		});
		if (!yes) return;
		dropDraft(keepKey);
		void goto(combineIds.length ? '/settings/automations?show=families' : '/settings/automations');
	}
</script>

{#snippet startFrom(add: (step: unknown) => void)}
	<div class="starters">
		<span>What should happen? A few to start from:</span>
		<div class="row">
			<button type="button" class="hc-btn" onclick={() => add(newStep('device'))}
				>Set a device</button
			>
			<button
				type="button"
				class="hc-btn"
				onclick={() => add(newStep('scene', scenes.list[0]?.id ?? ''))}>Run a scene</button
			>
			<button
				type="button"
				class="hc-btn"
				onclick={() => add({ Notify: { channel: 'all', message: '{alert.message}', title: null } })}
				>Send to another channel</button
			>
		</div>
		<p class="hc-small">
			The alert’s words are there to use in any message: <code>{'{alert.message}'}</code>
		</p>
	</div>
{/snippet}

{#if !session.can('automations:write')}
	<p class="quiet">Settings are for people who may change the house.</p>
{:else}
	<SettingsPage
		title={combineIds.length ? 'Combine automations' : 'New automation'}
		facts={draft
			? draft.name || undefined
			: 'Start from what you want to happen. Each fills in an automation you can change.'}
	>
		{#if why}
			<div class="hc-notice bad" role="alert">
				<span class="hc-notice-text">{why}</span>
				<a class="hc-btn small" href="/settings/automations?show=families">Back to the families</a>
			</div>
		{:else if draft}
			<RuleEditor
				bind:draft
				saved={null}
				{rules}
				{busy}
				{note}
				onsave={save}
				ondiscard={discard}
				whenMark={start
					? (w, i) => (i === 0 && ALERT_WHENS.has(tagOf(w)[0]) ? 'from the alert' : undefined)
					: undefined}
				starters={start ? startFrom : undefined}
				whenHint={start
					? 'Editable like any trigger. Widen it, or change “happens” to “ends”.'
					: undefined}
			>
				{#snippet banner()}
					{#if start}
						<div class="hc-notice">
							<Bell size={18} aria-hidden="true" />
							<span class="hc-notice-text"
								><strong>Started by an alert:</strong>
								{start.banner}. {tieWords(start.tie)}</span
							>
							<a class="hc-btn small" href={start.href}>The alert</a>
						</div>
					{/if}
					{#if members.length}
						<div class="hc-notice">
							<div class="hc-notice-text">
								<strong>Combines {members.length} automations into one.</strong>
								They keep running until you save. Saving turns them off and keeps them, so you can go
								back.
								<ul>
									{#each members as m (m.id)}<li>
											<a href={`/settings/automations/${encodeURIComponent(m.id)}`}>{m.name}</a>: {plain(
												sentence(house, m)
											)}
										</li>{/each}
								</ul>
							</div>
						</div>
					{/if}
				{/snippet}
			</RuleEditor>
		{:else if combineIds.length || pattern !== null || start}
			<p class="quiet">Loading…</p>
		{:else if params.get('alert') !== null}
			<div class="hc-notice">
				<span class="hc-notice-text"
					>That link doesn’t say which alert. Start from Alert rules, Do something.</span
				>
				<a class="hc-btn small" href="/settings/alerts">Alert rules</a>
			</div>
		{:else}
			{#if kept}
				<a class="hc-btn resume" href="/settings/automations/new?pattern="
					>Carry on with “{kept.draft.name || 'the automation you started'}”</a
				>
			{/if}
			<div class="patterns">
				{#each PATTERNS as p (p.id)}
					{@const like = rules.filter((r) => p.like.test(r.name)).length}
					<a
						class="hc-choice"
						href={`/settings/automations/new?pattern=${p.id}`}
						onclick={() => dropDraft('new')}
					>
						<strong>{p.name}</strong>
						<span class="what">{p.what}</span>
						<span class="hc-small">{p.example}</span>
						{#if like > 1}<span class="hc-state on">Like {like} of your automations</span>{/if}
					</a>
				{/each}
				<a
					href="/settings/automations/new?pattern=blank"
					class="hc-choice blank"
					onclick={() => dropDraft('new')}
				>
					<strong>Start from nothing</strong>
					<span class="what">When, only if, do: built step by step</span>
				</a>
			</div>
		{/if}
	</SettingsPage>
{/if}

<style>
	.quiet {
		margin: 0;
		color: var(--ink-muted);
	}
	.resume {
		align-self: flex-start;
	}
	.patterns {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: var(--space-3);
	}
	.patterns a {
		text-decoration: none;
	}
	.patterns a:hover {
		border-color: var(--accent);
	}
	.what {
		color: var(--ink-2);
		font-size: var(--text-body);
		line-height: 20px;
	}
	.patterns .blank {
		border-style: dashed;
		background: none;
	}
	.hc-notice ul {
		margin: var(--space-2) 0 0;
		padding-left: 18px;
	}
	.hc-notice a:not(.hc-btn) {
		color: var(--accent);
	}
	.starters {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--r-m);
		border: 1px dashed var(--line-strong);
		background: var(--surface);
	}
	.starters .row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.starters p {
		margin: 0;
	}
	.starters code {
		font-family: var(--font-num);
		font-size: 12px;
		background: var(--surface-2);
		padding: 2px 6px;
		border-radius: var(--r-s);
	}
</style>
