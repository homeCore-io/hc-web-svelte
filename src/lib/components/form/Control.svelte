<!--
	One descriptor field's control, by kind (T4). Numbers are typed as text and
	parsed here; text that doesn't parse stays in the box and is reported up
	with `onfail`, so the value is never half-typed.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import X from '@lucide/svelte/icons/x';
	import Plus from '@lucide/svelte/icons/plus';
	import Toggle from '../Toggle.svelte';
	import Icon, { type Name } from '../Icon.svelte';
	import Self from './Control.svelte';
	import SensorField from './SensorField.svelte';
	import OrderList from './OrderList.svelte';
	import PictureField from './PictureField.svelte';
	import {
		MAP_NAME,
		effective,
		entry,
		holds,
		numeric,
		parse,
		problem,
		same,
		unitName,
		type Field
	} from '#lib/descriptor.js';
	import { devices } from '#lib/devices.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { sourceOptions } from '#lib/formSources.js';

	let {
		field,
		value,
		id,
		label = field.label ?? field.key ?? '',
		invalid = false,
		onchange,
		onfail = () => {},
		get = () => undefined
	}: {
		field: Field;
		value: unknown;
		id: string;
		label?: string;
		invalid?: boolean;
		onchange: (value: unknown) => void;
		onfail?: (problem: string | null) => void;
		/** The rest of the form's values, for a table column's `visible_when`. */
		get?: (key: string) => unknown;
	} = $props();

	const disabled = $derived(!!field.read_only);
	// What it chooses from: its own options, or the house's devices or rooms.
	const opts = $derived(
		field.options ?? sourceOptions(field.source, Object.values(devices.byId), rooms.list)
	);
	const fromHouse = $derived(!field.options && opts !== undefined);
	const isSecret = $derived(field.kind === 'secret' || !!field.secret);

	// ---- typed text (text, numbers, secrets) ----
	let text = $state(untrack(() => entry(value)));
	$effect(() => {
		const v = value;
		untrack(() => {
			const p = parse(field, text);
			if (!('value' in p) || !same(p.value, v)) text = entry(v);
		});
	});
	function typed(next: string) {
		text = next;
		const p = parse(field, next);
		if ('error' in p) return onfail(p.error);
		onfail(null);
		onchange(p.value);
	}
	const placeholder = $derived(
		field.placeholder ?? (field.default !== undefined ? entry(field.default) : '')
	);
	const width = $derived(
		numeric(field.kind)
			? '9ch'
			: field.kind === 'host' || field.kind === 'port'
				? '22ch'
				: field.render === 'time'
					? '14ch'
					: '100%'
	);

	// ---- secrets: never shown; replaced, not edited ----
	let replacing = $state(false);
	let before = $state<unknown>(undefined);
	// Typing a first one: the field stays open until it's left, or its first
	// letter would make it "set" and close it under the cursor.
	let typing = $state(false);
	function replace() {
		before = value;
		replacing = true;
	}
	function keep() {
		replacing = false;
		onfail(null);
		onchange(before);
	}
	// A replacement typed then emptied again keeps the old secret.
	function typedSecret(next: string) {
		if (replacing && next === '') return onchange(before);
		typed(next);
	}
	const secretSet = $derived(value !== undefined && value !== '');

	// ---- lists ----
	let adding = $state('');
	let addProblem = $state<string | null>(null);
	const items = $derived(Array.isArray(value) ? value : []);
	const itemField = $derived({
		kind: typeof field.item === 'string' ? field.item : 'text'
	} as Field);
	function add() {
		const p = parse(itemField, adding);
		if ('error' in p) return void (addProblem = p.error);
		if (p.value === undefined) return;
		const wrong = problem(itemField, p.value);
		if (wrong) return void (addProblem = wrong);
		addProblem = null;
		adding = '';
		onchange([...items, p.value]);
	}

	const labelOf = (x: unknown) => opts?.find((o) => same(o.value, x))?.label ?? entry(x);

	// ---- name → value tables ----
	const pairs = $derived(
		value !== null && typeof value === 'object' && !Array.isArray(value)
			? Object.entries(value as Record<string, unknown>)
			: []
	);
	let newName = $state('');
	let newValue = $state('');
	let mapProblem = $state<string | null>(null);
	const setPair = (k: string, v: unknown) =>
		onchange(Object.fromEntries(pairs.map(([n, x]) => [n, n === k ? v : x])));
	function addPair() {
		const k = newName.trim();
		if (!k) return;
		if (!MAP_NAME.test(k))
			return void (mapProblem = 'A name has no spaces, like hc_core or hc_core::engine.');
		if (pairs.some(([n]) => n === k)) return void (mapProblem = `${k} is there already.`);
		const v = opts ? (opts[0] && !newValue ? opts[0].value : newValue) : newValue;
		mapProblem = null;
		newName = '';
		newValue = '';
		onchange(Object.fromEntries([...pairs, [k, v]]));
	}

	// ---- tables ----
	const columns = $derived(Array.isArray(field.item) ? field.item : []);
	// A generated column is made when its row is, and never shown.
	const shownColumns = $derived(columns.filter((c) => c.key !== undefined && !c.generated));
	/** A column's condition reads its own row first, then the rest of the form. */
	const cellShown = (row: Record<string, unknown>, c: Field) =>
		holds(c.visible_when, (k) => {
			const col = columns.find((x) => x.key === k);
			return col ? effective(col, row[k]) : get(k);
		});
	const newRow = () => {
		const row: Record<string, unknown> = {};
		for (const c of columns)
			if (c.generated && c.key) row[c.key] = Math.random().toString(36).slice(2, 8);
		return row;
	};
	/** Row indexes by the `group_by` column's value — empty ones under "Unassigned". */
	const groups = $derived.by(() => {
		const by = field.group_by;
		const all = rows.map((_, i) => i);
		if (!by) return [{ title: '', at: all }];
		const map = new Map<string, number[]>();
		for (const i of all) {
			const v = rows[i]?.[by];
			const t = v === undefined || v === null || v === '' ? '' : String(v);
			map.set(t, [...(map.get(t) ?? []), i]);
		}
		const col = columns.find((c) => c.key === by);
		const colOpts =
			col?.options ?? sourceOptions(col?.source, Object.values(devices.byId), rooms.list);
		const named = (t: string) => colOpts?.find((o) => String(o.value) === t)?.label ?? t;
		return [...map.entries()]
			.sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : named(a).localeCompare(named(b))))
			.map(([t, at]) => ({ title: t === '' ? 'Unassigned' : named(t), at }));
	});
	const wants = (row: Record<string, unknown>, c: Field) =>
		!!c.prompt_when_empty &&
		(row[c.key!] === undefined || row[c.key!] === null || row[c.key!] === '');
	const rows = $derived(Array.isArray(value) ? (value as Record<string, unknown>[]) : []);
	const setCell = (i: number, key: string, v: unknown) => {
		const next = rows.map((r) => ({ ...r }));
		if (v === undefined) delete next[i]![key];
		else next[i]![key] = v;
		onchange(next);
	};
</script>

{#if field.kind === 'toggle'}
	<Toggle on={!!(value ?? field.default)} {label} {disabled} onchange={(on) => onchange(on)} />
{:else if field.kind === 'sensor'}
	<SensorField {field} {value} {label} {onchange} />
{:else if field.kind === 'text' && field.render === 'picture'}
	<PictureField {value} {id} {disabled} {onchange} />
{:else if field.kind === 'list' && field.render === 'order'}
	<OrderList {field} {value} {label} {onchange} />
{:else if field.kind === 'enum' && field.render === 'choices'}
	<!-- This app's own: a list of choices, each with its second line (a reading now). -->
	<div class="choices" role="radiogroup" aria-label={label}>
		{#each field.options ?? [] as o (String(o.value))}
			{@const on = same(value ?? field.default, o.value)}
			<button
				type="button"
				role="radio"
				aria-checked={on}
				{disabled}
				onclick={() => onchange(o.value)}
			>
				<span class="dot" aria-hidden="true"></span>
				<span class="what">{o.label}</span>
				{#if o.sub}<span class="sub">{o.sub}</span>{/if}
			</button>
		{/each}
	</div>
{:else if field.kind === 'enum' && field.render === 'icons'}
	<!-- This app's own: a choice of the app's symbols and plugins', each drawn
	     (G25, 13 §12). A value that isn't a symbol ("auto") is a word. -->
	<div class="icons" role="radiogroup" aria-label={label}>
		{#each field.options ?? [] as o (String(o.value))}
			<button
				type="button"
				role="radio"
				class:word={o.value === 'auto'}
				aria-checked={same(value ?? field.default, o.value)}
				aria-label={o.label}
				title={o.label}
				{disabled}
				onclick={() => onchange(o.value)}
				>{#if o.value === 'auto'}{o.label}{:else}<Icon
						name={o.value as Name}
						size={18}
					/>{/if}</button
			>
		{/each}
	</div>
{:else if field.kind === 'enum' && (field.render === 'segmented' || field.render === 'pills' || field.render === 'radio')}
	<div class="segmented" role="radiogroup" aria-label={label}>
		{#each field.options ?? [] as o (String(o.value))}
			<button
				type="button"
				role="radio"
				aria-checked={same(value ?? field.default, o.value)}
				{disabled}
				onclick={() => onchange(o.value)}>{o.label}</button
			>
		{/each}
	</div>
{:else if fromHouse && field.allow_create && field.kind !== 'list' && field.kind !== 'table'}
	<!-- A choice from the house that may also name something new: a room not made yet. -->
	<input
		{id}
		{disabled}
		class:invalid
		list={`${id}-opts`}
		placeholder={placeholder || 'Choose or type a new one'}
		value={opts?.find((o) => same(o.value, value))?.label ??
			(value === undefined || value === null ? '' : entry(value))}
		onchange={(e) => {
			const t = e.currentTarget.value.trim();
			const known = opts?.find((o) => o.label === t || String(o.value) === t);
			onchange(
				known
					? known.value
					: t === ''
						? undefined
						: t
								.toLowerCase()
								.replace(/[^a-z0-9]+/g, '_')
								.replace(/^_|_$/g, '')
			);
		}}
	/>
	<datalist id={`${id}-opts`}>
		{#each opts ?? [] as o (String(o.value))}<option value={o.label}></option>{/each}
	</datalist>
{:else if field.kind === 'enum' || (field.kind === 'select' && field.options && !field.allow_create) || (fromHouse && field.kind !== 'list' && field.kind !== 'table')}
	<select
		{id}
		{disabled}
		class:invalid
		value={JSON.stringify(value ?? field.default ?? null)}
		onchange={(e) => onchange(JSON.parse(e.currentTarget.value))}
	>
		{#if value === undefined && field.default === undefined}
			<option value="null" disabled>Choose…</option>
		{:else if value !== undefined && !(opts ?? []).some((o) => same(o.value, value))}
			<option value={JSON.stringify(value)}
				>{entry(value)}{fromHouse ? ' (not in the house)' : ''}</option
			>
		{/if}
		{#each opts ?? [] as o (String(o.value))}
			<option value={JSON.stringify(o.value)}>{o.label}</option>
		{/each}
	</select>
{:else if isSecret}
	{#if secretSet && !replacing && !typing}
		<div class="secret">
			<span class="dots">•••••••• set</span>
			{#if !disabled}<button type="button" class="small" onclick={replace}>Replace</button>{/if}
		</div>
	{:else}
		<div class="secret">
			<input
				{id}
				type="password"
				autocomplete="new-password"
				class:invalid
				{disabled}
				placeholder={secretSet ? 'The new one' : placeholder}
				value={replacing && same(value, before) ? '' : text}
				oninput={(e) => {
					typing = true;
					typedSecret(e.currentTarget.value);
				}}
				onblur={() => (typing = false)}
			/>
			{#if replacing}
				<button type="button" class="small" onclick={keep}>Keep the old one</button>
			{/if}
		</div>
	{/if}
{:else if field.kind === 'list'}
	<div class="list">
		{#each items as x, i (i)}
			<span class="chip"
				>{labelOf(x)}{#if !disabled}<button
						type="button"
						aria-label={`Remove ${entry(x)}`}
						onclick={() => onchange(items.filter((_, j) => j !== i))}
						><X size={14} aria-hidden="true" /></button
					>{/if}</span
			>
		{/each}
		{#if !disabled && opts}
			<select
				class="pick"
				aria-label={`Add to ${label}`}
				value=""
				onchange={(e) => {
					const v = e.currentTarget.value;
					e.currentTarget.value = '';
					if (v !== '') onchange([...items, JSON.parse(v)]);
				}}
			>
				<option value="">Add…</option>
				{#each opts.filter((o) => !items.some((x) => same(x, o.value))) as o (String(o.value))}
					<option value={JSON.stringify(o.value)}>{o.label}</option>
				{/each}
			</select>
		{:else if !disabled}
			<div class="add">
				<input
					{id}
					bind:value={adding}
					class:invalid={addProblem !== null}
					placeholder={field.placeholder ?? 'Add…'}
					aria-label={`Add to ${label}`}
					oninput={() => (addProblem = null)}
					onkeydown={(e) => {
						if (e.key !== 'Enter') return;
						e.preventDefault();
						add();
					}}
				/>
				<button type="button" class="small" disabled={adding.trim() === ''} onclick={add}
					><Plus size={14} aria-hidden="true" />Add</button
				>
			</div>
			{#if addProblem}<span class="problem" role="alert">{addProblem}</span>{/if}
		{/if}
	</div>
{:else if field.kind === 'map'}
	<div class="map">
		{#each pairs as [k, x] (k)}
			<div class="pair">
				<span class="mono name">{k}</span>
				{#if opts}
					<select
						aria-label={`${k}, ${label}`}
						value={JSON.stringify(x)}
						{disabled}
						onchange={(e) => setPair(k, JSON.parse(e.currentTarget.value))}
					>
						{#if !opts.some((o) => same(o.value, x))}<option value={JSON.stringify(x)}
								>{entry(x)}</option
							>{/if}
						{#each opts as o (String(o.value))}<option value={JSON.stringify(o.value)}
								>{o.label}</option
							>{/each}
					</select>
				{:else}
					<input
						aria-label={`${k}, ${label}`}
						value={entry(x)}
						{disabled}
						oninput={(e) => setPair(k, e.currentTarget.value)}
					/>
				{/if}
				{#if !disabled}<button
						type="button"
						class="small remove"
						aria-label={`Remove ${k}`}
						onclick={() => onchange(Object.fromEntries(pairs.filter(([n]) => n !== k)))}
						><X size={14} aria-hidden="true" /></button
					>{/if}
			</div>
		{/each}
		{#if !disabled}
			<div class="pair">
				<input
					{id}
					class="mono name"
					bind:value={newName}
					placeholder={field.placeholder ?? 'name'}
					aria-label={`New name for ${label}`}
					spellcheck="false"
					oninput={() => (mapProblem = null)}
					onkeydown={(e) => {
						if (e.key !== 'Enter') return;
						e.preventDefault();
						addPair();
					}}
				/>
				{#if opts}
					<select bind:value={newValue} aria-label={`Its value`}>
						{#each opts as o (String(o.value))}<option value={o.value}>{o.label}</option>{/each}
					</select>
				{:else}
					<input bind:value={newValue} aria-label="Its value" />
				{/if}
				<button type="button" class="small" disabled={newName.trim() === ''} onclick={addPair}
					><Plus size={14} aria-hidden="true" />Add</button
				>
			</div>
			{#if mapProblem}<span class="problem" role="alert">{mapProblem}</span>{/if}
		{/if}
	</div>
{:else if field.kind === 'table'}
	<div class="table">
		{#each groups as g (g.title)}
			{#if g.title}<h4 class="group">{g.title} <span class="n">{g.at.length}</span></h4>{/if}
			{#each g.at as i (i)}
				{@const row = rows[i]!}
				<fieldset class="row" class:wants={shownColumns.some((c) => wants(row, c))}>
					<legend
						>{entry(row[field.key_by ?? shownColumns[0]?.key ?? ''] ?? '') ||
							`Row ${i + 1}`}</legend
					>
					{#each shownColumns.filter((c) => cellShown(row, c)) as c (c.key)}
						<!-- A list, a map or long text takes the row's width: chips need room. -->
						<label
							class="cell"
							class:wide={c.kind === 'list' ||
								c.kind === 'map' ||
								c.kind === 'table' ||
								(c.kind === 'text' && c.render === 'multiline')}
						>
							<span
								>{c.label ?? c.key}{#if wants(row, c)}<em class="ask"> (wants one)</em>{/if}</span
							>
							<Self
								field={c}
								value={row[c.key!]}
								id={`${id}-${i}-${c.key}`}
								label={c.label ?? c.key}
								onchange={(v) => setCell(i, c.key!, v)}
							/>
							{#if c.help}<small class="cell-help">{c.help}</small>{/if}
						</label>
					{/each}
					{#if !disabled}
						<button
							type="button"
							class="small remove"
							onclick={() => onchange(rows.filter((_, j) => j !== i))}>Remove</button
						>
					{/if}
				</fieldset>
			{/each}
		{/each}
		{#if !disabled}
			<button type="button" class="small" onclick={() => onchange([...rows, newRow()])}
				><Plus size={14} aria-hidden="true" />Add</button
			>
		{/if}
	</div>
{:else if field.kind === 'text' && field.render === 'multiline'}
	<!-- This app's own (G-c): a note's words, over several lines. -->
	<textarea
		{id}
		class="multiline"
		class:invalid
		{disabled}
		{placeholder}
		rows="4"
		value={text}
		oninput={(e) => typed(e.currentTarget.value)}></textarea>
{:else}
	<div class="typed">
		<input
			{id}
			class:invalid
			class:mono={numeric(field.kind) ||
				field.kind === 'host' ||
				field.kind === 'url' ||
				field.render === 'path'}
			style:width
			{disabled}
			{placeholder}
			inputmode={numeric(field.kind)
				? field.kind === 'number'
					? 'decimal'
					: 'numeric'
				: undefined}
			type={field.kind === 'url' ? 'url' : field.render === 'time' ? 'time' : 'text'}
			autocomplete="off"
			spellcheck="false"
			value={text}
			oninput={(e) => typed(e.currentTarget.value)}
		/>
		{#if field.unit}<span class="unit">{unitName(field.unit)}</span>{/if}
		{#if value === undefined && field.default !== undefined}<span class="default">default</span
			>{/if}
	</div>
{/if}

<style>
	.multiline {
		width: 100%;
		box-sizing: border-box;
		min-height: 96px;
		padding: 10px 12px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-m);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		resize: vertical;
	}
	.multiline.invalid {
		border-color: var(--state-bad);
	}
	.map {
		display: flex;
		flex-direction: column;
		gap: 6px;
		width: 100%;
	}
	.pair {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}
	.pair .name {
		flex: 1 1 auto;
		min-width: 0;
	}
	.pair span.name {
		overflow-wrap: anywhere;
	}
	input,
	select {
		height: var(--control);
		box-sizing: border-box;
		max-width: 100%;
		padding: 0 var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line-strong);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-size: var(--text-body);
		outline: none;
	}
	select {
		appearance: none;
		padding-right: 30px;
		background-image:
			linear-gradient(45deg, transparent 50%, currentColor 50%),
			linear-gradient(135deg, currentColor 50%, transparent 50%);
		background-position:
			calc(100% - 16px) 50%,
			calc(100% - 11px) 50%;
		background-size:
			5px 5px,
			5px 5px;
		background-repeat: no-repeat;
	}
	input:focus-visible,
	select:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	input.invalid,
	select.invalid {
		border-color: var(--state-bad);
	}
	input:disabled,
	select:disabled {
		opacity: 0.6;
	}
	.mono {
		font-family: var(--font-num);
	}
	.typed,
	.secret {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex-wrap: wrap;
		min-width: 0;
	}
	.typed input {
		flex: 0 1 auto;
	}
	.unit,
	.default {
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	.default {
		padding: 2px 8px;
		border-radius: var(--r-s);
		background: var(--surface-2);
	}
	.dots {
		font-family: var(--font-num);
		color: var(--ink-muted);
	}
	.small {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		height: var(--control-s);
		padding: 0 var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line-strong);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-weight: 600;
		font-size: var(--text-note);
	}
	.small:disabled {
		opacity: 0.5;
	}
	.choices {
		display: flex;
		flex-direction: column;
		gap: 4px;
		width: 100%;
	}
	.choices button {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--row);
		padding: 6px 12px;
		border: 1px solid transparent;
		border-radius: var(--r-m);
		background: transparent;
		color: var(--ink);
		font: inherit;
		text-align: left;
	}
	.choices button[aria-checked='true'] {
		border-color: var(--accent);
		background: var(--surface);
	}
	.choices .dot {
		flex: none;
		width: 16px;
		height: 16px;
		box-sizing: border-box;
		border-radius: 50%;
		border: 2px solid var(--line);
		background: var(--surface);
	}
	.choices button[aria-checked='true'] .dot {
		border: 5px solid var(--accent);
	}
	.choices .what {
		flex: 1;
		min-width: 0;
		font-size: 14px;
		font-weight: 600;
	}
	.choices .sub {
		flex: none;
		max-width: 50%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-family: var(--font-num);
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.icons {
		width: 100%;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(44px, 1fr));
		gap: 6px;
	}
	.icons button {
		height: 44px;
		border: 1px solid var(--card-line);
		border-radius: var(--r-m);
		background: var(--surface);
		color: var(--ink);
		display: flex;
		align-items: center;
		justify-content: center;
		font: inherit;
		font-size: var(--text-note);
		font-weight: 600;
	}
	.icons button.word {
		grid-column: span 2;
	}
	.icons button[aria-checked='true'] {
		border: 2px solid var(--accent);
	}
	.segmented {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 2px;
		padding: 3px;
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface-2);
	}
	.segmented button {
		min-height: calc(var(--control-s) - 4px);
		padding: 0 var(--space-3);
		border: none;
		border-radius: var(--r-s);
		background: transparent;
		color: var(--ink-2);
		font: inherit;
		font-size: var(--text-note);
		font-weight: 600;
	}
	.segmented button[aria-checked='true'] {
		background: var(--surface);
		color: var(--ink);
		box-shadow: 0 0 0 1px var(--line-strong);
	}
	.list {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		height: var(--control-s);
		padding: 0 4px 0 12px;
		border-radius: var(--r-pill);
		border: 1px solid var(--line);
		background: var(--surface-2);
		font-family: var(--font-num);
		font-size: var(--text-note);
	}
	.chip button {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border: none;
		border-radius: 13px;
		background: none;
		color: var(--ink-muted);
	}
	.add {
		display: flex;
		gap: 6px;
	}
	.pick {
		height: var(--control-s);
		width: auto;
	}
	.add input {
		height: var(--control-s);
		width: 18ch;
	}
	.problem {
		flex-basis: 100%;
		color: var(--state-bad-ink);
		font-size: var(--text-note);
	}
	.table {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		width: 100%;
	}
	.row {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: var(--space-2) var(--space-3);
		width: 100%;
		box-sizing: border-box;
		margin: 0;
		padding: var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--r-m);
	}
	legend {
		padding: 0 6px;
		font-weight: 700;
		font-family: var(--font-num);
	}
	.cell {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.cell.wide {
		grid-column: 1 / -1;
	}
	.cell-help {
		font-size: 12px;
		line-height: 1.4;
		color: var(--ink-muted);
	}
	.row > .remove {
		grid-column: 1 / -1;
		justify-self: end;
		color: var(--state-bad-ink);
	}
	.group {
		margin: 8px 0 2px;
		font-size: var(--text-label);
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--ink-muted);
	}
	.group .n {
		font-weight: 400;
	}
	.row.wants {
		border-color: var(--lit-card-line);
	}
	.ask {
		font-style: normal;
		color: var(--lit-ink);
	}
</style>
