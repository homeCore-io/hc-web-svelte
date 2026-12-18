<!--
	Steps in order (A3): a rule's Do, or the steps inside an if/otherwise or
	"at the same time". Add one by what it does.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import StepEdit from './StepEdit.svelte';
	import KindPicker from './KindPicker.svelte';
	import { STEP_KINDS, newStep, offered, type StepKind } from '#lib/ruleEdit.js';
	import { editor } from './context.js';
	import { Opened } from './opened.svelte.js';

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	type Json = any;
	let {
		steps,
		onchange,
		enabled,
		onenabled,
		addLabel = '+ Add a step',
		openFirst = false
	}: {
		steps: Json[];
		onchange: (steps: Json[]) => void;
		/** Top-level steps can each be turned off. */
		enabled?: boolean[];
		onenabled?: (i: number, on: boolean) => void;
		addLabel?: string;
		/** Open the first step's form at once: one just chosen to start from. */
		openFirst?: boolean;
	} = $props();

	const ctx = editor();
	let adding = $state(false);
	// Each step stays open or closed as it was left; a new one opens.
	const opened = new Opened(untrack(() => openFirst) ? [0] : []);
	// Each row's own key, so what's open inside a step (its checks, its
	// steps) goes with it when it moves. A list changed from outside (the
	// JSON tab) gets new keys.
	let made = 0;
	let ids = $state<number[]>(untrack(() => steps.map(() => made++)));
	const keys = $derived(ids.length === steps.length ? ids : steps.map(() => made++));
	$effect.pre(() => {
		if (keys !== ids) ids = keys;
	});

	const move = (i: number, by: number) => {
		const next = [...steps];
		const [x] = next.splice(i, 1);
		next.splice(i + by, 0, x);
		opened.moved(i, by);
		const k = [...keys];
		[k[i], k[i + by]] = [k[i + by]!, k[i]!];
		ids = k;
		onchange(next);
	};
	function add(kind: StepKind) {
		opened.set(steps.length, true);
		ids = [...keys, made++];
		onchange([...steps, newStep(kind, ctx.scenes[0]?.id ?? '')]);
		adding = false;
	}
</script>

<div class="list">
	{#each steps as s, i (keys[i])}
		<StepEdit
			value={s}
			number={i + 1}
			bind:open={() => opened.has(i), (on) => opened.set(i, on)}
			off={enabled ? enabled[i] === false : false}
			ontoggle={onenabled ? (on) => onenabled(i, on) : undefined}
			onchange={(v) => onchange(steps.map((x, j) => (j === i ? v : x)))}
			onremove={() => {
				opened.removed(i);
				ids = keys.filter((_, j) => j !== i);
				onchange(steps.filter((_, j) => j !== i));
			}}
			onup={i > 0 ? () => move(i, -1) : undefined}
			ondown={i < steps.length - 1 ? () => move(i, 1) : undefined}
		/>
	{/each}
	{#if adding}
		<KindPicker
			kinds={offered(STEP_KINDS, ctx.features)}
			label="What the step does"
			onpick={add}
			oncancel={() => (adding = false)}
		/>
	{:else}
		<button type="button" class="add" onclick={() => (adding = true)}>{addLabel}</button>
	{/if}
</div>

<style>
	.list {
		display: flex;
		flex-direction: column;
		gap: 6px;
		flex-basis: 100%;
		min-width: 0;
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
</style>
