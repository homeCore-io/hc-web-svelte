<!--
	A date, typed or picked. Drops in for `<input type="date">`: its value is
	`YYYY-MM-DD` or empty, shown in the person's language.

	Typed: `today`, `tomorrow`, `2026-12-17`, or the language's own way with
	numbers (12/17 in the US, 17/12 elsewhere), read on leaving the field or
	on Enter; ↑ and ↓ move a day. Picked: the calendar button opens a month,
	moved with the arrows (a day, a week) and Page Up and Page Down (a month).
-->
<svelte:options css="injected" />

<script lang="ts">
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Popover from './Popover.svelte';
	import {
		dateOf,
		dateShown,
		monthGrid,
		monthTitle,
		parseDate,
		weekStart,
		weekdayNames,
		ymd
	} from '../../timepick.js';

	let {
		value = $bindable(''),
		onchange,
		label = 'Date',
		optional = false,
		disabled = false,
		min,
		max,
		id
	}: {
		value?: string;
		/** Called with the new `YYYY-MM-DD`, or `''` when an optional date is cleared. */
		onchange?: (value: string) => void;
		label?: string;
		optional?: boolean;
		disabled?: boolean;
		/** Earliest date that may be picked, `YYYY-MM-DD`. */
		min?: string;
		/** Latest date that may be picked, `YYYY-MM-DD`. */
		max?: string;
		id?: string;
	} = $props();

	const first = weekStart();
	const names = weekdayNames(first);
	let box = $state<HTMLElement>();
	let input = $state<HTMLInputElement>();
	let grid = $state<HTMLElement>();
	let open = $state(false);
	let draft = $state<string | undefined>(undefined);
	let bad = $state(false);
	/** The month shown, and the day the keyboard is on. */
	let shownYear = $state(new Date().getFullYear());
	let shownMonth = $state(new Date().getMonth());
	let focusDay = $state(ymd(new Date()));

	const text = $derived(draft ?? dateShown(value));
	const today = ymd(new Date());
	const days = $derived(monthGrid(shownYear, shownMonth, first));
	const allowed = (v: string) => (!min || v >= min) && (!max || v <= max);

	function set(next: string) {
		bad = false;
		if (next === value) return;
		value = next;
		onchange?.(next);
	}

	function commit() {
		if (draft === undefined) return;
		if (draft.trim() === '') {
			if (optional) set('');
			draft = undefined;
			bad = false;
			return;
		}
		const read = parseDate(draft, new Date());
		if (read && allowed(read)) {
			set(read);
			draft = undefined;
		} else bad = true;
	}

	function show(v: string) {
		const d = dateOf(v) ?? new Date();
		shownYear = d.getFullYear();
		shownMonth = d.getMonth();
		focusDay = ymd(d);
	}

	function toggle() {
		commit();
		if (!open) show(value || today);
		open = !open;
		if (open) queueMicrotask(focusGrid);
	}

	function focusGrid() {
		grid?.querySelector<HTMLElement>(`[data-day="${focusDay}"]`)?.focus();
	}

	function moveMonth(by: number) {
		const d = new Date(shownYear, shownMonth + by, 1);
		shownYear = d.getFullYear();
		shownMonth = d.getMonth();
	}

	function shift(by: number, months = 0) {
		const d = dateOf(focusDay) ?? new Date();
		const next = new Date(d.getFullYear(), d.getMonth() + months, d.getDate() + by);
		show(ymd(next));
		queueMicrotask(focusGrid);
	}

	function gridKey(e: KeyboardEvent) {
		const moves: Record<string, [number, number]> = {
			ArrowLeft: [-1, 0],
			ArrowRight: [1, 0],
			ArrowUp: [-7, 0],
			ArrowDown: [7, 0],
			PageUp: [0, -1],
			PageDown: [0, 1]
		};
		const m = moves[e.key];
		if (m) {
			e.preventDefault();
			shift(m[0], m[1]);
		}
	}

	function key(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' && e.altKey) {
			e.preventDefault();
			if (!open) toggle();
		} else if (e.key === 'Enter') {
			commit();
			open = false;
		} else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
			e.preventDefault();
			draft = undefined;
			const d = dateOf(value) ?? new Date();
			const next = ymd(
				new Date(d.getFullYear(), d.getMonth(), d.getDate() + (e.key === 'ArrowUp' ? 1 : -1))
			);
			if (allowed(next)) set(next);
		} else if (e.key === 'Escape' && draft !== undefined) {
			draft = undefined;
			bad = false;
		}
	}

	function pick(v: string) {
		if (!allowed(v)) return;
		set(v);
		open = false;
		input?.focus();
	}
</script>

<span class="field" class:bad class:disabled bind:this={box}>
	<input
		bind:this={input}
		{id}
		type="text"
		autocomplete="off"
		spellcheck="false"
		aria-label={label}
		aria-invalid={bad}
		placeholder="Pick a date"
		{disabled}
		value={text}
		oninput={(e) => {
			draft = e.currentTarget.value;
			bad = false;
		}}
		onblur={commit}
		onkeydown={key}
	/>
	<button
		type="button"
		class="open"
		aria-label="Pick {label.toLowerCase()}"
		aria-expanded={open}
		aria-haspopup="dialog"
		{disabled}
		onclick={toggle}
	>
		<CalendarDays size={16} strokeWidth={1.9} aria-hidden="true" />
	</button>
</span>

<Popover anchor={box} bind:open {label}>
	<div class="head">
		<button type="button" class="nav" aria-label="Month before" onclick={() => moveMonth(-1)}>
			<ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />
		</button>
		<span class="title" aria-live="polite">{monthTitle(shownYear, shownMonth)}</span>
		<button type="button" class="nav" aria-label="Month after" onclick={() => moveMonth(1)}>
			<ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
		</button>
	</div>
	<div class="week" aria-hidden="true">
		{#each names as n (n)}<span>{n}</span>{/each}
	</div>
	<!-- svelte-ignore a11y_interactive_supports_focus -->
	<div
		class="grid"
		role="grid"
		aria-label={monthTitle(shownYear, shownMonth)}
		bind:this={grid}
		onkeydown={gridKey}
	>
		{#each days as d (d.value)}
			<button
				type="button"
				role="gridcell"
				data-day={d.value}
				class="num"
				class:out={!d.inMonth}
				class:today={d.value === today}
				aria-selected={d.value === value}
				aria-label={dateShown(d.value)}
				disabled={!allowed(d.value)}
				tabindex={d.value === focusDay ? 0 : -1}
				onclick={() => pick(d.value)}>{d.day}</button
			>
		{/each}
	</div>
	<div class="foot">
		<button type="button" class="link" disabled={!allowed(today)} onclick={() => pick(today)}
			>Today</button
		>
		{#if optional && value}
			<button
				type="button"
				class="link"
				onclick={() => {
					set('');
					open = false;
				}}>Clear</button
			>
		{/if}
	</div>
</Popover>

<style>
	.field {
		display: inline-flex;
		align-items: center;
		min-height: 38px;
		border: 1px solid var(--line);
		border-radius: var(--r-m);
		background: var(--surface);
		color: var(--ink);
		padding: 0 2px 0 10px;
		gap: 2px;
		transition: border-color var(--quick, 150ms);
	}
	.field:focus-within {
		border-color: var(--accent);
	}
	.field.bad {
		border-color: var(--alert);
	}
	.field.disabled {
		opacity: 0.55;
	}
	input {
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		padding: 0;
		min-width: 0;
		width: 15ch;
		outline: none;
	}
	input::placeholder {
		color: var(--ink-muted);
		opacity: 0.7;
	}
	.open,
	.nav {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border: 0;
		border-radius: 7px;
		background: none;
		color: var(--ink-muted);
		cursor: pointer;
	}
	.open:hover,
	.open[aria-expanded='true'],
	.nav:hover {
		color: var(--accent);
		background: color-mix(in srgb, var(--accent) 10%, transparent);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		margin-bottom: 6px;
	}
	.title {
		font-weight: 650;
	}
	.week,
	.grid {
		display: grid;
		grid-template-columns: repeat(7, 36px);
		gap: 2px;
	}
	.week span {
		text-align: center;
		font-size: var(--text-small);
		color: var(--ink-muted);
		padding: 2px 0 var(--space-1);
	}
	.grid button {
		height: 34px;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--ink);
		cursor: pointer;
		font-family: var(--font-num, ui-monospace, monospace);
		font-variant-numeric: tabular-nums;
		font-size: var(--text-note);
	}
	.grid button.out {
		color: var(--ink-muted);
		opacity: 0.55;
	}
	.grid button.today {
		box-shadow: inset 0 0 0 1.5px var(--accent);
	}
	.grid button:hover:not(:disabled) {
		background: color-mix(in srgb, var(--ink) 8%, transparent);
	}
	.grid button[aria-selected='true'] {
		background: var(--accent);
		color: var(--accent-ink);
		font-weight: 600;
		opacity: 1;
	}
	.grid button:disabled {
		opacity: 0.25;
		cursor: default;
	}
	.foot {
		display: flex;
		gap: var(--space-1);
		margin-top: var(--space-2);
		padding-top: var(--space-2);
		border-top: 1px solid var(--line);
	}
	.link {
		border: 0;
		background: none;
		color: var(--accent);
		padding: 6px var(--space-2);
		border-radius: 7px;
		cursor: pointer;
		font-weight: 600;
	}
	.link:disabled {
		opacity: 0.4;
		cursor: default;
	}

	/* In a plugin screen this field is its own shadow root, out of reach of the
	   app's rule: under 16 px, iOS zooms the page when the field is tapped. */
	@media (pointer: coarse) {
		input {
			font-size: max(16px, 1em);
		}
	}
</style>
