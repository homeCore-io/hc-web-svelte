<!--
	The rule editor (A3, doc 09 §3): When · Only if · Do, each a list of
	sentences built with pickers that speak the house; More for what most
	rules never use (E7); the rule as JSON beside it, round-tripping (D13).
	Everything is a draft until Save (E6); Test asks the house as it is now
	without doing anything.
-->
<script lang="ts">
	import DateTimeField from '#lib/components/pick/DateTimeField.svelte';
	import { moreOf, sentence, tagOf, type Rule } from '#lib/ruleWords.js';
	import { tested, type Tested } from '#lib/ruleRuns.js';
	import {
		CHECK_KINDS,
		WHEN_KINDS,
		newCheck,
		newWhen,
		offered,
		problemsOf,
		whensOf,
		withWhens
	} from '#lib/ruleEdit.js';
	import { momentOf } from '#lib/when.js';
	import KindPicker from './KindPicker.svelte';
	import { testDraft, testRule } from '#lib/ruleAdmin.js';
	import { same } from '#lib/ruleDraft.js';
	import { provideHouse } from './house.svelte.js';
	import Words from './Words.svelte';
	import { untrack } from 'svelte';
	import { ask } from '#lib/confirm.svelte.js';
	import { Opened, rowsWhere } from './opened.svelte.js';
	import WhenEdit from './WhenEdit.svelte';
	import CheckEdit from './CheckEdit.svelte';
	import StepList from './StepList.svelte';
	import FieldInput from './FieldInput.svelte';

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	type Json = any;
	let {
		draft = $bindable(),
		saved,
		rules = [],
		busy = false,
		note = null,
		onsave,
		ondiscard,
		banner,
		whenMark,
		whenHint,
		starters
	}: {
		draft: Rule;
		/** The rule as homeCore has it; none for a new one. */
		saved: Rule | null;
		/** The house's other rules: channels they use, names for "do the steps of". */
		rules?: Rule[];
		busy?: boolean;
		note?: string | null;
		onsave: () => void;
		ondiscard: () => void;
		banner?: import('svelte').Snippet;
		/** A word beside a trigger: "from the alert". */
		whenMark?: (when: Json, i: number) => string | undefined;
		/** A line under When. */
		whenHint?: string;
		/** Shown in Do while it has no steps: a few to start from, each adding one. */
		starters?: import('svelte').Snippet<[(step: Json) => void]>;
	} = $props();

	// ---- what the parts read ----
	const ctx = provideHouse(() => rules);
	const house = $derived(ctx.house);
	const features = $derived(ctx.features);

	// ---- the draft ----
	const changed = $derived(!saved || !same($state.snapshot(draft), saved));
	const problems = $derived(problemsOf(draft, (id) => !!house.device(id)));
	// A new rule's to-do list waits for the first Save, not its first moment (#49);
	// "Saved." is said only after saving, never on a rule nobody touched (#51).
	let tried = $state(false);
	let pressed = $state(false);
	const showProblems = $derived(problems.length > 0 && changed && (tried || !!saved));
	let adding = $state<'when' | 'check' | null>(null);
	const whens = $derived(whensOf(draft));
	const setWhens = (list: Json[]) => (draft = withWhens(draft, list));
	// Open at first: the parts still waiting for their device. After that a
	// part opens when added or pressed, and only closing it closes it.
	const needsDevice = (x: Json) => !!x && tagOf(x)[1]?.device_id === '';
	const whenOpen = new Opened(untrack(() => rowsWhere(whens, needsDevice)));
	const checkOpen = new Opened(untrack(() => rowsWhere(draft.conditions ?? [], needsDevice)));
	const words = $derived(sentence(house, draft));
	const steps = $derived((draft.actions ?? []).map((a) => a.action));
	const enabled = $derived((draft.actions ?? []).map((a) => a.enabled !== false));
	let started = $state(false);
	const startWith = (step: Json) => {
		started = true;
		setSteps([step]);
	};
	function setSteps(list: Json[]) {
		const before = draft.actions ?? [];
		// A step keeps its on/off as it moves; a new one is on. A step is
		// found by itself (a step that is just a word, like "ExitRule", by
		// its place), else by its place when the list kept its length.
		const by = (action: Json, i: number) =>
			(typeof action === 'object' && action !== null
				? before.find((b) => b.action === action)
				: undefined) ?? (list.length === before.length ? before[i] : undefined);
		draft = {
			...draft,
			actions: list.map((action, i) => ({ enabled: by(action, i)?.enabled !== false, action }))
		};
	}
	const setEnabled = (i: number, on: boolean) =>
		(draft = {
			...draft,
			actions: (draft.actions ?? []).map((a, j) => (j === i ? { ...a, enabled: on } : a))
		});
	const setField = (name: string, v: unknown) => {
		const next = { ...draft } as Json;
		if (v === undefined || v === '' || v === null) delete next[name];
		else next[name] = v;
		draft = next;
	};

	// ---- tabs ----
	let tab = $state<'visual' | 'json'>('visual');
	let jsonText = $state('');
	let jsonError = $state<string | null>(null);
	function showJson() {
		const { id: _id, ...rest } = $state.snapshot(draft) as Json;
		jsonText = JSON.stringify(rest, null, 2);
		jsonError = null;
		tab = 'json';
	}
	/** The JSON as a rule, or what's wrong with it. */
	function parseJson(): Rule | string {
		let parsed: unknown;
		try {
			parsed = JSON.parse(jsonText);
		} catch (e) {
			return `That isn’t JSON yet: ${(e as Error).message}`;
		}
		if (
			!parsed ||
			typeof parsed !== 'object' ||
			Array.isArray(parsed) ||
			typeof (parsed as Json).name !== 'string' ||
			!('trigger' in parsed)
		)
			return 'A rule needs at least a name (in words) and a trigger.';
		return { ...(parsed as Rule), id: draft.id };
	}
	function readJson(): boolean {
		const r = parseJson();
		if (typeof r === 'string') return (void (jsonError = r), false);
		draft = r;
		jsonError = null;
		return true;
	}
	/** As it's typed: a draft that reads is the draft, so Save and Discard know of it. */
	function typed(text: string) {
		jsonText = text;
		const r = parseJson();
		if (typeof r !== 'string') {
			draft = r;
			jsonError = null;
		}
	}
	/** Typed text that doesn't read yet: unsaved, though the draft can't show it. */
	const unread = $derived(tab === 'json' && typeof parseJson() === 'string');
	function showVisual() {
		if (tab === 'visual' || !readJson()) return;
		// Rows were counted on the old draft: start them afresh on this one.
		whenOpen.reset(rowsWhere(whens, needsDevice));
		checkOpen.reset(rowsWhere(draft.conditions ?? [], needsDevice));
		visualGen++;
		tab = 'visual';
	}
	let visualGen = $state(0);
	async function discard() {
		if (
			unread &&
			!(await ask({
				title: 'Discard your changes?',
				lost: ['The JSON you typed, which doesn’t read as a rule yet.'],
				go: 'Discard',
				danger: true
			}))
		)
			return;
		ondiscard();
	}

	// ---- More (E7) ----
	// Open at first when the rule uses any of it; after that, as left.
	const usesMore = (r: Rule) => moreOf(r).length > 0 || !!r.priority || !!r.tags?.length;
	let moreOpen = $state(untrack(() => usesMore(draft)));
	const runMode = $derived(tagOf(draft.run_mode ?? 'Parallel'));

	// ---- test ----
	let test = $state<Tested | null>(null);
	let testNote = $state<string | null>(null);
	let testing = $state(false);
	/** A time to test at instead of now (homeCore with `test_at`): `datetime-local`. */
	let testAt = $state('');
	async function runTest() {
		if (tab === 'json' && !readJson()) return;
		testing = true;
		testNote = null;
		const snap = $state.snapshot(draft) as Rule;
		const at = features.testAt && testAt ? testAt : undefined;
		const res = features.testDraft
			? await testDraft(snap, at)
			: saved && !changed
				? await testRule(saved.id, at)
				: null;
		testing = false;
		if (res === null) {
			test = null;
			testNote =
				'This homeCore tests only saved rules: save first, or test the saved version from its page.';
		} else if (!res.ok) {
			test = null;
			testNote = res.error;
		} else
			test = tested(
				house,
				snap,
				res.data,
				at ? `at ${momentOf(new Date(at), Date.now(), true)}` : undefined
			);
	}
	function save() {
		if (tab === 'json' && !readJson()) return;
		if (problems.length > 0) return void (tried = true);
		pressed = true;
		onsave();
	}
</script>

<div class="editor">
	<div class="bar">
		<div class="tabs" role="tablist" aria-label="Show the rule">
			<button type="button" role="tab" aria-selected={tab === 'visual'} onclick={showVisual}
				>Visual</button
			>
			<button
				type="button"
				role="tab"
				class="mono"
				aria-selected={tab === 'json'}
				onclick={showJson}>JSON</button
			>
		</div>
		<span class="state">{changed ? 'Draft, not saved yet.' : pressed ? 'Saved.' : ''}</span>
		{#if features.testAt}
			<label class="at-label"
				>Test as if at
				<DateTimeField
					bind:value={testAt}
					label="Test as if at"
					optional
					title="Empty is now"
				/></label
			>
		{/if}
		<button type="button" class="plain" disabled={testing} onclick={runTest}
			>{testing ? 'Testing…' : 'Test'}</button
		>
		<button type="button" class="plain" disabled={busy} onclick={discard}
			>{changed || unread ? 'Discard' : 'Close'}</button
		>
		<button type="button" class="go" disabled={busy || !(changed || unread)} onclick={save}
			>{busy ? 'Saving…' : 'Save'}</button
		>
	</div>

	{#if banner}{@render banner()}{/if}
	{#if note}<p class="note bad" role="alert">{note}</p>{/if}
	{#if showProblems}
		<ul class="problems">
			{#each problems as p (p)}<li>{p}</li>{/each}
		</ul>
	{/if}

	{#if test || testNote}
		<div class="result" class:yes={test?.yes} role="status">
			{#if test}
				<strong>{test.headline}</strong>
				<ol>
					{#each test.lines as l, j (j)}
						<li>
							<span><Words words={l.words} /></span>{#if l.mark}<span class="mark {l.tone}"
									>{l.mark}</span
								>{/if}
						</li>
					{/each}
				</ol>
			{:else}<span>{testNote}</span>{/if}
			<button type="button" class="link" onclick={() => ((test = null), (testNote = null))}
				>Close</button
			>
		</div>
	{/if}

	{#if tab === 'json'}
		<label class="json">
			<span
				>The rule as homeCore stores it. Anything the visual editor can’t draw is kept as written.</span
			>
			<textarea
				rows="24"
				spellcheck="false"
				value={jsonText}
				oninput={(e) => typed(e.currentTarget.value)}></textarea>
			{#if jsonError}<em class="bad">{jsonError}</em>{/if}
		</label>
	{:else}{#key visualGen}
			<label class="name">
				<span>Name</span>
				<input
					value={draft.name}
					placeholder="What it’s for"
					oninput={(e) => (draft = { ...draft, name: e.currentTarget.value })}
				/>
			</label>
			<p class="sentence"><Words {words} /></p>

			<section class="part">
				<h2>When</h2>
				{#each whens as w, i (i)}
					<WhenEdit
						value={w}
						badge={whenMark?.(w, i)}
						bind:open={() => whenOpen.has(i), (on) => whenOpen.set(i, on)}
						onchange={(v) => setWhens(whens.map((x, j) => (j === i ? v : x)))}
						onremove={whens.length > 1
							? () => {
									whenOpen.removed(i);
									setWhens(whens.filter((_, j) => j !== i));
								}
							: undefined}
					/>
				{/each}
				{#if features.triggers}
					{#if adding === 'when'}
						<KindPicker
							kinds={offered(WHEN_KINDS, features)}
							label="What starts it"
							onpick={(k) => {
								whenOpen.set(whens.length, true);
								setWhens([...whens, newWhen(k)]);
								adding = null;
							}}
							oncancel={() => (adding = null)}
						/>
					{:else}
						<button type="button" class="add" onclick={() => (adding = 'when')}>+ Or when…</button>
					{/if}
				{/if}
				{#if whenHint}<p class="hint">{whenHint}</p>{/if}
			</section>

			<section class="part">
				<h2>Only if <span>(checked at that moment)</span></h2>
				{#each draft.conditions ?? [] as c, i (i)}
					<CheckEdit
						value={c}
						bind:open={() => checkOpen.has(i), (on) => checkOpen.set(i, on)}
						onchange={(v) =>
							(draft = {
								...draft,
								conditions: (draft.conditions ?? []).map((x, j) => (j === i ? v : x))
							})}
						onremove={() => {
							checkOpen.removed(i);
							draft = { ...draft, conditions: (draft.conditions ?? []).filter((_, j) => j !== i) };
						}}
					/>
				{/each}
				{#if adding === 'check'}
					<KindPicker
						kinds={offered(CHECK_KINDS, features)}
						label="What to check"
						onpick={(k) => {
							checkOpen.set((draft.conditions ?? []).length, true);
							draft = { ...draft, conditions: [...(draft.conditions ?? []), newCheck(k)] };
							adding = null;
						}}
						oncancel={() => (adding = null)}
					/>
				{:else}
					<button type="button" class="add" onclick={() => (adding = 'check')}>+ Add a check</button
					>
				{/if}
			</section>

			<section class="part">
				<h2>Do</h2>
				{#if starters && steps.length === 0}
					{@render starters(startWith)}
				{:else}
					<StepList
						{steps}
						{enabled}
						openFirst={started}
						onchange={setSteps}
						onenabled={setEnabled}
					/>
				{/if}
			</section>

			<details class="more" bind:open={moreOpen}>
				<summary
					>More: if it runs again while running, rests, priority, logging, expressions</summary
				>
				{#if !usesMore(draft)}<p class="quiet">
						None set. A rule that uses any of these opens with this section open.
					</p>{/if}
				<div class="fields">
					<FieldInput
						field={{
							kind: 'choice',
							name: 'run',
							label: 'If it starts again while running',
							options: [
								{ value: 'Parallel', label: 'run both' },
								{ value: 'Single', label: 'skip the new one' },
								{ value: 'Restart', label: 'start over' },
								{ value: 'Queued', label: 'queue it' }
							]
						}}
						value={runMode[0]}
						onchange={(v) =>
							setField(
								'run_mode',
								v === 'Parallel' ? undefined : v === 'Queued' ? { Queued: { max_queue: 10 } } : v
							)}
					/>
					{#if runMode[0] === 'Queued'}
						<FieldInput
							field={{ kind: 'number', name: 'q', label: 'Queue at most', min: 1 }}
							value={runMode[1].max_queue ?? 10}
							onchange={(v) => setField('run_mode', { Queued: { max_queue: Number(v) } })}
						/>
					{/if}
					<FieldInput
						field={{
							kind: 'duration',
							name: 'cooldown_secs',
							label: 'Rest after running',
							optional: true
						}}
						value={draft.cooldown_secs}
						onchange={(v) => setField('cooldown_secs', v || undefined)}
					/>
					<FieldInput
						field={{
							kind: 'number',
							name: 'priority',
							label: 'Priority (higher first)',
							min: -1000,
							max: 1000
						}}
						value={draft.priority ?? 0}
						onchange={(v) => setField('priority', Number(v) || 0)}
					/>
					<FieldInput
						field={{ kind: 'text', name: 'tags', label: 'Tags, with commas', optional: true }}
						value={(draft.tags ?? []).join(', ')}
						onchange={(v) =>
							(draft = {
								...draft,
								tags: String(v ?? '')
									.split(',')
									.map((t) => t.trim().toLowerCase())
									.filter(Boolean)
							})}
					/>
					<FieldInput
						field={{ kind: 'bool', name: 'log_events', label: 'Log when its moment comes' }}
						value={draft.log_events}
						onchange={(v) => setField('log_events', v || undefined)}
					/>
					<FieldInput
						field={{ kind: 'bool', name: 'log_triggers', label: 'Log each time it starts' }}
						value={draft.log_triggers}
						onchange={(v) => setField('log_triggers', v || undefined)}
					/>
					<FieldInput
						field={{ kind: 'bool', name: 'log_actions', label: 'Log what it does' }}
						value={draft.log_actions}
						onchange={(v) => setField('log_actions', v || undefined)}
					/>
					<FieldInput
						field={{
							kind: 'text',
							name: 'required_expression',
							label: 'Only while (a script)',
							optional: true,
							long: true
						}}
						value={draft.required_expression}
						onchange={(v) => setField('required_expression', v)}
					/>
					{#if draft.required_expression}
						<FieldInput
							field={{
								kind: 'bool',
								name: 'cancel_on_false',
								label: 'Stop what it’s doing when that stops being true'
							}}
							value={draft.cancel_on_false}
							onchange={(v) => setField('cancel_on_false', v || undefined)}
						/>
					{/if}
					<FieldInput
						field={{
							kind: 'text',
							name: 'trigger_condition',
							label: 'Only when its moment also has (a script)',
							optional: true,
							long: true
						}}
						value={draft.trigger_condition}
						onchange={(v) => setField('trigger_condition', v)}
					/>
					<FieldInput
						field={{
							kind: 'text',
							name: 'trigger_label',
							label: 'Name for its moment, read by scripts as trigger_label()',
							optional: true
						}}
						value={draft.trigger_label}
						onchange={(v) => setField('trigger_label', v)}
					/>
					<FieldInput
						field={{
							kind: 'json',
							name: 'variables',
							label: 'Its own values (JSON)',
							optional: true
						}}
						value={draft.variables && Object.keys(draft.variables).length
							? draft.variables
							: undefined}
						onchange={(v) => setField('variables', v)}
					/>
				</div>
			</details>
		{/key}{/if}
</div>

<style>
	.editor {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		max-width: 980px;
	}
	.bar {
		position: sticky;
		/* Just under the app's header, as the Customise and Edit bars sit. */
		top: var(--header-h, 64px);
		z-index: 3;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		padding: var(--space-2) 0;
		background: var(--bg);
	}
	.tabs {
		display: flex;
		gap: 2px;
		padding: 3px;
		border-radius: 19px;
		background: var(--surface-2);
	}
	.tabs button {
		height: 32px;
		padding: 0 14px;
		border: none;
		border-radius: 16px;
		background: none;
		color: var(--ink-muted);
		font: inherit;
		font-weight: 600;
		font-size: 14px;
	}
	.tabs button[aria-selected='true'] {
		background: var(--surface);
		color: var(--ink);
		box-shadow: var(--shadow);
	}
	.mono {
		font-family: var(--font-num) !important;
		font-size: 13px !important;
	}
	.state {
		flex: 1;
		color: var(--ink-muted);
		font-size: 13px;
	}
	.at-label {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		color: var(--ink-muted);
	}
	.at {
		height: 34px;
		padding: 0 8px;
		border-radius: 10px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-size: 13px;
	}
	@media (max-width: 499px) {
		.state {
			font-size: 0;
		}
		/* A phone keeps the date box; its label would wrap the bar. */
		.at-label {
			font-size: 0;
			gap: 0;
		}
		.plain,
		.go {
			padding: 0 12px;
		}
	}
	.plain,
	.go {
		height: 38px;
		padding: 0 16px;
		border-radius: 19px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-weight: 700;
	}
	.go {
		border: none;
		background: var(--accent);
		color: var(--accent-ink);
	}
	button:disabled {
		opacity: 0.5;
	}
	.note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: 10px;
		background: var(--alert-bg);
		color: var(--alert);
		font-weight: 600;
	}
	.problems {
		margin: 0;
		padding: var(--space-2) var(--space-3) var(--space-2) 30px;
		border-radius: 10px;
		background: var(--lit-bg);
		color: var(--lit-ink);
		font-size: 13.5px;
		font-weight: 600;
	}
	.result {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: var(--space-3) var(--space-4);
		border-radius: 12px;
		background: var(--surface-2);
	}
	.result ol {
		margin: 0;
		padding-left: 18px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 14px;
	}
	.result li span + span {
		margin-left: 8px;
	}
	.mark {
		font-weight: 700;
	}
	.mark.good {
		color: light-dark(#2f6b3a, #8fd19e);
	}
	.mark.bad {
		color: var(--alert);
	}
	.link {
		align-self: flex-start;
		border: none;
		background: none;
		padding: 0;
		color: var(--accent);
		font: inherit;
		font-weight: 700;
		font-size: 13px;
	}
	.name {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		font-weight: 600;
		color: var(--ink-muted);
	}
	.name input {
		height: 44px;
		padding: 0 12px;
		border-radius: 12px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-size: 17px;
		font-weight: 600;
	}
	.sentence {
		margin: 0;
		font-size: 16px;
		line-height: 1.5;
		color: var(--ink);
	}
	.part {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	h2 {
		margin: 0 0 2px;
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--ink-muted);
	}
	h2 span {
		text-transform: none;
		letter-spacing: 0;
		font-weight: 500;
	}
	.hint {
		margin: 0;
		font-size: 13px;
		color: var(--ink-muted);
	}
	.add {
		align-self: flex-start;
		height: 34px;
		padding: 0 12px;
		border-radius: 17px;
		border: 1px dashed var(--line);
		background: none;
		color: var(--ink-muted);
		font: inherit;
		font-weight: 600;
		font-size: 13px;
	}
	.more {
		padding: var(--space-3) var(--space-4);
		border-radius: 12px;
		background: var(--surface);
		border: 1px solid var(--card-line);
	}
	/* The app's own disclosure (#52): a chevron that turns, not the browser's ▶. */
	summary {
		cursor: pointer;
		font-weight: 600;
		list-style: none;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary::before {
		content: '›';
		font-size: 20px;
		line-height: 1;
		color: var(--ink-muted);
		transition: transform 0.15s;
	}
	details[open] > summary::before {
		transform: rotate(90deg);
	}
	.fields {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-3);
		margin-top: var(--space-3);
	}
	.quiet {
		margin: var(--space-2) 0 0;
		color: var(--ink-muted);
		font-size: 13px;
	}
	.json {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 13px;
		color: var(--ink-muted);
	}
	.json textarea {
		min-height: 420px;
		padding: var(--space-3);
		border-radius: 12px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		font-family: var(--font-num);
		font-size: 12.5px;
		line-height: 1.5;
		tab-size: 2;
	}
	em.bad {
		font-style: normal;
		color: var(--alert);
		font-weight: 600;
	}
</style>
