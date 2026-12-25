<!--
	A time, typed or picked. Drops in for `<input type="time">`: its value is
	`HH:MM` (24-hour) or empty, whatever the person's clock shows.

	Typed: what people write (6, 630, 6:30pm, noon) is read when they leave
	the field or press Enter; ↑ and ↓ step it. Picked: the clock button opens
	columns of hours, minutes and, on a 12-hour clock, AM and PM.
-->
<svelte:options css="injected" />

<script lang="ts">
	import Clock3 from '@lucide/svelte/icons/clock-3';
	import Popover from './Popover.svelte';
	import { units, type Clock } from '../../units.js';
	import {
		hhmm,
		hourFrom,
		hoursOf,
		minutesOf,
		parseTime,
		parts,
		stepTime,
		timeShown
	} from '../../timepick.js';

	let {
		value = $bindable(''),
		onchange,
		step = 5,
		label = 'Time',
		optional = false,
		disabled = false,
		clock,
		id
	}: {
		value?: string;
		/** Called with the new `HH:MM`, or `''` when an optional time is cleared. */
		onchange?: (value: string) => void;
		/** Minutes between the listed minutes, and what ↑ and ↓ move by. */
		step?: number;
		/** Says what the time is for, to a screen reader. */
		label?: string;
		/** May be left empty. */
		optional?: boolean;
		disabled?: boolean;
		/** 12- or 24-hour; the person's own when not given. */
		clock?: Clock;
		id?: string;
	} = $props();

	const shownClock = $derived(clock ?? units().clock);
	let box = $state<HTMLElement>();
	let input = $state<HTMLInputElement>();
	let open = $state(false);
	/** What is being typed, while the field has focus. */
	let draft = $state<string | undefined>(undefined);
	let bad = $state(false);

	const current = $derived(parts(value));
	const text = $derived(draft ?? timeShown(value, shownClock));
	const pm = $derived((current?.h ?? 0) >= 12);
	const listedHour = $derived(
		current === undefined
			? undefined
			: shownClock === '24h'
				? current.h
				: current.h % 12 === 0
					? 12
					: current.h % 12
	);

	function set(next: string) {
		bad = false;
		if (next === value) return;
		value = next;
		onchange?.(next);
	}

	function commit() {
		if (draft === undefined) return;
		const typed = draft;
		if (typed.trim() === '') {
			if (optional) set('');
			draft = undefined;
			bad = false;
			return;
		}
		const read = parseTime(typed);
		if (read) {
			set(read);
			draft = undefined;
		} else bad = true;
	}

	function key(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' && e.altKey) {
			e.preventDefault();
			commit();
			open = true;
		} else if (e.key === 'Enter') {
			commit();
			open = false;
		} else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
			e.preventDefault();
			draft = undefined;
			const d = new Date();
			set(
				stepTime(value || hhmm(d.getHours(), d.getMinutes()), e.key === 'ArrowUp' ? step : -step)
			);
		} else if (e.key === 'Escape' && draft !== undefined) {
			draft = undefined;
			bad = false;
		}
	}

	function pickHour(listed: number) {
		set(hhmm(hourFrom(listed, pm, shownClock), current?.m ?? 0));
	}
	function pickMinute(m: number) {
		set(hhmm(current?.h ?? 9, m));
	}
	function pickHalf(isPm: boolean) {
		const h = current?.h ?? 9;
		set(hhmm((h % 12) + (isPm ? 12 : 0), current?.m ?? 0));
	}
	function now() {
		const d = new Date();
		set(hhmm(d.getHours(), d.getMinutes()));
	}

	/** Scroll each column's chosen item into the middle when the panel opens. */
	function centred(node: HTMLElement) {
		queueMicrotask(() => {
			const on = node.querySelector<HTMLElement>('[aria-selected="true"]');
			if (on) node.scrollTop = on.offsetTop - node.clientHeight / 2 + on.offsetHeight / 2;
		});
	}

	/** ↑ and ↓ move between a column's items; Home and End to its ends. */
	function columnKey(e: KeyboardEvent) {
		const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('button')];
		const at = items.indexOf(e.target as HTMLElement);
		let next = -1;
		if (e.key === 'ArrowDown') next = Math.min(items.length - 1, at + 1);
		else if (e.key === 'ArrowUp') next = Math.max(0, at - 1);
		else if (e.key === 'Home') next = 0;
		else if (e.key === 'End') next = items.length - 1;
		if (next >= 0) {
			e.preventDefault();
			items[next]?.focus();
		}
	}
</script>

<span class="field" class:bad class:disabled bind:this={box}>
	<input
		bind:this={input}
		{id}
		type="text"
		inputmode="text"
		autocomplete="off"
		spellcheck="false"
		aria-label={label}
		aria-invalid={bad}
		placeholder={shownClock === '12h' ? '6:00 PM' : '18:00'}
		{disabled}
		value={text}
		oninput={(e) => {
			draft = e.currentTarget.value;
			bad = false;
		}}
		onblur={commit}
		onkeydown={key}
		size={shownClock === '12h' ? 8 : 5}
	/>
	<button
		type="button"
		class="open"
		aria-label="Pick {label.toLowerCase()}"
		aria-expanded={open}
		aria-haspopup="dialog"
		{disabled}
		onclick={() => {
			commit();
			open = !open;
		}}
	>
		<Clock3 size={16} strokeWidth={1.9} aria-hidden="true" />
	</button>
</span>

<Popover anchor={box} bind:open {label}>
	<div class="cols">
		<div
			class="col"
			role="listbox"
			aria-label="Hour"
			tabindex="-1"
			use:centred
			onkeydown={columnKey}
		>
			{#each hoursOf(shownClock) as h (h)}
				<button
					type="button"
					role="option"
					aria-selected={listedHour === h}
					class="num"
					onclick={() => pickHour(h)}
					>{shownClock === '24h' ? String(h).padStart(2, '0') : h}</button
				>
			{/each}
		</div>
		<div
			class="col"
			role="listbox"
			aria-label="Minute"
			tabindex="-1"
			use:centred
			onkeydown={columnKey}
		>
			{#each minutesOf(step, current?.m) as m (m)}
				<button
					type="button"
					role="option"
					aria-selected={current?.m === m}
					class="num"
					onclick={() => pickMinute(m)}>{String(m).padStart(2, '0')}</button
				>
			{/each}
		</div>
		{#if shownClock === '12h'}
			<div
				class="col half"
				role="listbox"
				aria-label="AM or PM"
				tabindex="-1"
				onkeydown={columnKey}
			>
				<button
					type="button"
					role="option"
					aria-selected={current !== undefined && !pm}
					onclick={() => pickHalf(false)}>AM</button
				>
				<button
					type="button"
					role="option"
					aria-selected={current !== undefined && pm}
					onclick={() => pickHalf(true)}>PM</button
				>
			</div>
		{/if}
	</div>
	<div class="foot">
		<button type="button" class="link" onclick={now}>Now</button>
		{#if optional && value}
			<button type="button" class="link" onclick={() => set('')}>Clear</button>
		{/if}
		<button
			type="button"
			class="done"
			onclick={() => {
				open = false;
				input?.focus();
			}}>Done</button
		>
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
		font-variant-numeric: tabular-nums;
		padding: 0;
		min-width: 0;
		outline: none;
		width: auto;
	}
	input::placeholder {
		color: var(--ink-muted);
		opacity: 0.7;
	}
	.open {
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
	.open[aria-expanded='true'] {
		color: var(--accent);
		background: color-mix(in srgb, var(--accent) 10%, transparent);
	}
	.cols {
		display: flex;
		gap: 6px;
	}
	.col {
		display: flex;
		flex-direction: column;
		gap: 2px;
		max-height: 220px;
		overflow-y: auto;
		scrollbar-width: thin;
		padding: 2px;
		scroll-behavior: smooth;
	}
	.col.half {
		justify-content: flex-start;
	}
	.col button {
		min-width: 52px;
		min-height: 34px;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--ink);
		cursor: pointer;
		font-family: var(--font-num, ui-monospace, monospace);
		font-variant-numeric: tabular-nums;
	}
	.col.half button {
		font-family: inherit;
		font-weight: 600;
	}
	.col button:hover {
		background: color-mix(in srgb, var(--ink) 8%, transparent);
	}
	.col button[aria-selected='true'] {
		background: var(--accent);
		color: var(--accent-ink);
		font-weight: 600;
	}
	.foot {
		display: flex;
		align-items: center;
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
	.done {
		margin-left: auto;
		border: 0;
		border-radius: 8px;
		background: var(--accent);
		color: var(--accent-ink);
		padding: 7px 14px;
		font-weight: 600;
		cursor: pointer;
	}

	/* In a plugin screen this field is its own shadow root, out of reach of the
	   app's rule: under 16 px, iOS zooms the page when the field is tapped. */
	@media (pointer: coarse) {
		input {
			font-size: max(16px, 1em);
		}
	}
</style>
