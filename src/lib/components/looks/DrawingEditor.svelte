<script lang="ts" module>
	const DEFAULT_CODE = `// thing: name, on, level, color, room, state, …
// Return HTML. Its CSS goes in the box below.
return \`
  <div class="orb \${thing.on ? 'on' : ''}"
       style="--c: \${thing.color}; --l: \${(thing.level ?? 100) / 100}">
    <span class="ring"></span>
    <b>\${thing.name}</b>
    <small>\${thing.on ? (thing.level ?? 'On') + (thing.level == null ? '' : '%') : 'Off'}</small>
  </div>\`;`;

	const DEFAULT_CSS = `.orb { display: grid; justify-items: center; gap: 4px;
  padding: 14px; border-radius: var(--feel-card-radius);
  background: var(--surface); border: 1px solid var(--card-line); color: var(--ink); }
.ring { width: 54px; height: 54px; border-radius: 50%;
  background: var(--surface-2); transition: box-shadow .4s; }
.on .ring { background: var(--c);
  box-shadow: 0 0 calc(30px * var(--l)) var(--c); }
small { color: var(--ink-muted); }`;
</script>

<!--
	Making a drawing in the look editor (13 §6.4, D1, D2): its parts, any
	expressions, and, for an admin, code; beside them the drawing on the
	house's own things, at each size. It starts from the drawing the look
	used, so there is no blank one.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { cardFor } from '#lib/card.js';
	import { clock } from '#lib/clock.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { roomOf } from '#lib/summary.js';
	import type { Card } from '#lib/page.js';
	import { evaluate } from '#lib/looks/expr.js';
	import { drawWithCode } from '#lib/looks/codeRunner.js';
	import { sceneThing, thingOf, THING_NAMES } from '#lib/looks/thing.js';
	import { deviceScene } from '#lib/lit/room.js';
	import {
		DRAWING_SIZES,
		sizeOf,
		type Expressions,
		type Look,
		type MadeDrawing,
		type Parts
	} from '#lib/looks/model.js';
	import DrawingSample from './DrawingSample.svelte';

	let {
		start,
		look,
		samples,
		admin,
		keep,
		cancel
	}: {
		start: MadeDrawing;
		look: Look;
		/** The house's own things of this family, to draw it with. */
		samples: Card[];
		admin: boolean;
		keep: (m: MadeDrawing) => void;
		cancel: () => void;
	} = $props();

	// A copy to change, taken once as it opens.
	let m = $state<MadeDrawing>(
		untrack(() => structuredClone($state.snapshot(start) as MadeDrawing))
	);
	let tab = $state<'parts' | 'code'>('parts');
	// Code is kept while it's turned off, so turning it back on finds it.
	let code = $state(untrack(() => start.code ?? DEFAULT_CODE));
	let useCode = $state(untrack(() => !!start.code));
	const mayCode = $derived(admin);
	const codeLocked = $derived(!admin && !!start.code);

	// Its range (L4): an index into the editor's sizes at each end.
	const sizeAt = (end: 'min' | 'max') => {
		const [w, h] = sizeOf(m)[end];
		return Math.max(
			0,
			DRAWING_SIZES.findIndex(([x, y]) => x === w && y === h)
		);
	};
	function stepSize(end: 'min' | 'max', by: -1 | 1) {
		const lo = sizeAt('min');
		const hi = sizeAt('max');
		const next = { min: lo, max: hi };
		next[end] = Math.max(0, Math.min(DRAWING_SIZES.length - 1, next[end] + by));
		if (next.min > next.max) return;
		m.size = { min: DRAWING_SIZES[next.min]!, max: DRAWING_SIZES[next.max]! };
	}
	const inRange = $derived(DRAWING_SIZES.slice(sizeAt('min'), sizeAt('max') + 1));

	const DRAFT = 'draft-drawing';
	const drawn = $derived<MadeDrawing>({
		...m,
		id: DRAFT,
		...(useCode && (admin || start.code) ? { code } : { code: undefined })
	});
	const shown = $derived<Look>({
		...look,
		made: [...look.made.filter((x) => x.id !== m.id), drawn],
		drawings: { ...look.drawings, [m.family]: DRAFT }
	});

	// The first of the house's things, as the drawing reads it: for the errors under each field.
	const first = $derived.by(() => {
		const c = samples[0];
		if (!c || c.kind !== 'device') return null;
		const view = cardFor(c.device, clock.now);
		const room = roomOf(c.device, rooms.list)?.name ?? '';
		return c.scene
			? sceneThing(view.name, deviceScene(c, view.name).colours, false, room)
			: thingOf(c.device, view, view.name, room);
	});

	const SHAPES = [
		['card', 'Card'],
		['tile', 'Tile'],
		['disc', 'Disc'],
		['line', 'Line']
	] as const;
	const FILLS = [
		['none', 'None'],
		['level', 'Its level'],
		['color', 'Its own color']
	] as const;
	const SHOWS = [
		['icon', 'Icon'],
		['name', 'Name'],
		['state', 'State'],
		['level', 'Level'],
		['bar', 'Level bar']
	] as const;
	const TAPS = $derived([
		['switch', m.family === 'scenes' ? 'Run it' : 'Switch it'],
		['open', 'Open it'],
		['none', 'Nothing']
	] as const);
	const INKS = [
		['own', 'Its own color'],
		['theme', 'The theme’s']
	] as const;
	const set = <K extends keyof Parts>(k: K, v: Parts[K]) => (m.parts = { ...m.parts, [k]: v });

	const EXPRS: { key: keyof Expressions; label: string; plain: string; example: string }[] = [
		{
			key: 'label',
			label: 'State line',
			plain: 'Plain: its state in words',
			example: 'on ? (level > 60 ? "Bright" : "Low") : "Off"'
		},
		{
			key: 'color',
			label: 'Color',
			plain: 'Plain: its own color, or the theme’s',
			example: 'level > 60 ? "#ffb35a" : "#ffd59a"'
		},
		{
			key: 'icon',
			label: 'Icon',
			plain: 'Plain: its kind’s icon',
			example: 'on ? "light" : "moon"'
		}
	];
	const errorOf = (src: string | undefined) => {
		if (!src || !first) return '';
		const r = evaluate(src, first);
		return 'error' in r ? r.error : '';
	};
	const valueOf = (src: string | undefined) => {
		if (!src || !first) return '';
		const r = evaluate(src, first);
		return 'value' in r ? JSON.stringify(r.value) : '';
	};
	function toggleExpr(k: keyof Expressions, example: string) {
		const e = { ...m.expr };
		if (e[k] !== undefined) delete e[k];
		else e[k] = example;
		m.expr = e;
	}

	// Code's errors, from the first thing, as it's typed.
	let codeError = $state('');
	$effect(() => {
		if (!useCode || !first) return void (codeError = '');
		const t = $state.snapshot(first);
		const c = code;
		let gone = false;
		const timer = setTimeout(() => {
			void drawWithCode(c, t).then((d) => {
				if (!gone) codeError = 'error' in d ? d.error : '';
			});
		}, 250);
		return () => {
			gone = true;
			clearTimeout(timer);
		};
	});

	function done() {
		keep({
			...$state.snapshot(m),
			...(useCode && (admin || start.code) ? { code } : { code: undefined })
		} as MadeDrawing);
	}
</script>

<div class="maker">
	<div class="hc-panel hc-panel-body bar">
		<button class="hc-btn quiet small" onclick={cancel}>‹ Back to the look</button>
		<input
			class="hc-input name"
			aria-label="The drawing's name"
			bind:value={m.name}
			maxlength="60"
		/>
		<span class="hc-small"
			>for {m.family}, started from {m.from === 'lit' ? 'Lit’s' : 'Classic’s'} drawing</span
		>
		{#if useCode}<span class="hc-state tag info">Has code · admin</span>{/if}
		<span class="grow"></span>
		<button class="hc-btn go" onclick={done}>Use in {look.name}</button>
	</div>

	<div class="split">
		<div class="choices">
			<div class="hc-tabs" role="tablist">
				<button
					class="hc-tab"
					class:on={tab === 'parts'}
					role="tab"
					aria-selected={tab === 'parts'}
					onclick={() => (tab = 'parts')}>Parts</button
				>
				<button
					class="hc-tab"
					class:on={tab === 'code'}
					role="tab"
					aria-selected={tab === 'code'}
					onclick={() => (tab = 'code')}>Code</button
				>
			</div>
			<div class="hc-panel hc-panel-body panel">
				{#if tab === 'parts'}
					{#if useCode}<p class="hc-small quiet">
							Drawn with code now; parts are used again if code is turned off.
						</p>{/if}
					<fieldset>
						<legend class="hc-label">Shape</legend>
						<div class="hc-seg">
							{#each SHAPES as [id, name] (id)}<button
									aria-pressed={m.parts.shape === id}
									onclick={() => set('shape', id)}>{name}</button
								>{/each}
						</div>
					</fieldset>
					<fieldset>
						<legend class="hc-label">Fill</legend>
						<div class="hc-seg">
							{#each FILLS as [id, name] (id)}<button
									aria-pressed={m.parts.fill === id}
									onclick={() => set('fill', id)}>{name}</button
								>{/each}
						</div>
					</fieldset>
					<fieldset>
						<legend class="hc-label">Shows</legend>
						<div class="hc-seg">
							{#each SHOWS as [id, name] (id)}
								<button
									aria-pressed={m.parts.shows[id]}
									onclick={() => set('shows', { ...m.parts.shows, [id]: !m.parts.shows[id] })}
									>{name}</button
								>
							{/each}
						</div>
					</fieldset>
					<fieldset>
						<legend class="hc-label">A tap</legend>
						<div class="hc-seg">
							{#each TAPS as [id, name] (id)}<button
									aria-pressed={m.parts.tap === id}
									onclick={() => set('tap', id)}>{name}</button
								>{/each}
						</div>
					</fieldset>
					<!-- 14 §7, L4: how small and large it can be placed on a page. -->
					<fieldset class="sizes">
						<legend class="hc-label">Its size on a page</legend>
						{#each [['min', 'Smallest'], ['max', 'Largest']] as const as [end, name] (end)}
							{@const at = sizeAt(end)}
							<div class="size-row">
								<span>{name}</span>
								<span class="hc-stepper">
									<button
										aria-label={`${name}: smaller`}
										disabled={end === 'min' ? at === 0 : at <= sizeAt('min')}
										onclick={() => stepSize(end, -1)}>−</button
									>
									<span>{DRAWING_SIZES[at]![0]} × {DRAWING_SIZES[at]![1]}</span>
									<button
										aria-label={`${name}: larger`}
										disabled={end === 'max' ? at === DRAWING_SIZES.length - 1 : at >= sizeAt('max')}
										onclick={() => stepSize(end, 1)}>+</button
									>
								</span>
							</div>
						{/each}
					</fieldset>
					<fieldset>
						<legend class="hc-label">When on</legend>
						<div class="hc-seg">
							{#each INKS as [id, name] (id)}<button
									aria-pressed={m.parts.onInk === id}
									onclick={() => set('onInk', id)}>{name}</button
								>{/each}
						</div>
					</fieldset>

					<div class="exprs">
						<span class="hc-eyebrow">Expressions</span>
						<p class="hc-small quiet">
							Any of these can follow the thing. A small language made for this, reading only:
							{Object.keys(THING_NAMES).join(', ')}.
						</p>
						{#each EXPRS as x (x.key)}
							{@const src = m.expr[x.key]}
							<div class="expr">
								<span class="expr-top"
									><span>{x.label}</span><button
										class="hc-btn small fx"
										aria-pressed={src !== undefined}
										onclick={() => toggleExpr(x.key, x.example)}
										>ƒ {src !== undefined ? 'expression' : 'fixed'}</button
									></span
								>
								{#if src !== undefined}
									<input
										class="hc-input code-line"
										class:bad={!!errorOf(src)}
										spellcheck="false"
										aria-label={`${x.label} expression`}
										value={src}
										oninput={(e) => (m.expr = { ...m.expr, [x.key]: e.currentTarget.value })}
									/>
									{#if errorOf(src)}<span class="hc-small error">{errorOf(src)}</span>
									{:else if first}<span class="hc-small">For {first.name}: {valueOf(src)}</span
										>{/if}
								{:else}
									<span class="hc-small">{x.plain}</span>
								{/if}
							</div>
						{/each}
					</div>
				{:else}
					{#if !mayCode}
						<div class="hc-notice locked">
							<span class="hc-notice-text"
								><b>Code is for admins.</b>
								Code runs in the browser of everyone who sees this look, signed in as them. Parts, expressions
								and CSS are yours to use; an admin can add code.</span
							>
						</div>
					{/if}
					<label class="check" class:off={!mayCode}
						><input
							type="checkbox"
							class="hc-switch"
							checked={useCode}
							onchange={(e) => {
								useCode = e.currentTarget.checked;
								// Code's own starting style, if there's none yet.
								if (useCode && !m.css && code === DEFAULT_CODE) m.css = DEFAULT_CSS;
							}}
							disabled={!mayCode && !codeLocked}
						/> Draw it with code instead of its parts</label
					>
					<label class="hc-field"
						><span
							>JavaScript: the body of <code>draw(thing)</code>, returning HTML.
							<span class="quiet small"
								>It runs apart from the page, and is stopped after 300 ms.</span
							></span
						>
						<textarea
							class="hc-input code"
							rows="12"
							spellcheck="false"
							bind:value={code}
							disabled={!mayCode}></textarea>
					</label>
					<label class="hc-field"
						><span>CSS <span class="hc-small">(anyone; url() and @import are taken out)</span></span
						>
						<textarea
							class="hc-input code"
							rows="8"
							spellcheck="false"
							value={m.css ?? ''}
							oninput={(e) => (m.css = e.currentTarget.value || undefined)}></textarea>
					</label>
					{#if codeError}<p class="hc-notice bad error-box" role="alert">
							draw(): {codeError}
						</p>{/if}
					<p class="hc-small quiet">
						If it throws or takes too long, the card is drawn as Classic draws it, and this says
						why.
					</p>
				{/if}
			</div>
		</div>

		<div class="preview-side">
			<span class="hc-eyebrow">On this house's own {m.family}</span>
			<div class="preview">
				{#each samples as c (c.ref)}
					<div class="sample"><DrawingSample look={shown} card={c} /></div>
				{:else}
					<p class="hc-small quiet">The house has none of these to draw yet.</p>
				{/each}
			</div>
			<p class="hc-small quiet">
				Not responding, turning on, and needing someone are drawn for it, whatever the drawing.
			</p>
			{#if samples[0]}
				<span class="hc-eyebrow">At each size it can be placed</span>
				<div class="at-sizes">
					{#each inRange as [w, h] (`${w}x${h}`)}
						<figure>
							<div
								class="cellbox"
								style:width={`${w * 44 + (w - 1) * 8}px`}
								style:height={`${h * 44 + (h - 1) * 8}px`}
							>
								<DrawingSample look={shown} card={samples[0]} />
							</div>
							<figcaption>{w} × {h}</figcaption>
						</figure>
					{/each}
				</div>
			{/if}
		</div>
	</div>
</div>

<style>
	.maker {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.bar {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-3);
	}
	.name {
		width: 200px;
		font-weight: 700;
	}
	.grow {
		flex: 1;
	}
	.split {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-5);
		align-items: flex-start;
	}
	.choices {
		flex: 1 1 380px;
		max-width: 520px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	fieldset {
		border: none;
		margin: 0;
		padding: 0;
	}
	legend {
		margin-bottom: var(--space-2);
	}
	.size-row {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin-bottom: var(--space-2);
	}
	.size-row > span:first-child {
		width: 72px;
		font-size: var(--text-body);
	}
	.at-sizes {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-4);
	}
	.at-sizes figure {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		margin: 0;
	}
	/* Its place's size, outlined; the drawing fills it, as on a page (14 §7). */
	.cellbox {
		display: grid;
		overflow: hidden;
		outline: 1px dashed var(--line);
		outline-offset: 3px;
		border-radius: var(--radius);
	}
	.cellbox > :global(*),
	.cellbox :global(.sample > *) {
		min-width: 0;
		min-height: 0;
		height: 100%;
		box-sizing: border-box;
	}
	.at-sizes figcaption {
		color: var(--ink-muted);
		font-size: var(--text-small);
		font-variant-numeric: tabular-nums;
	}
	.preview-side {
		flex: 999 1 420px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.preview {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--r-l);
		border: 1px solid var(--line);
		background: var(--bg);
	}
	.sample {
		min-width: 0;
	}
	.exprs,
	.expr {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.exprs {
		padding-top: var(--space-3);
		border-top: 1px solid var(--line);
	}
	.expr-top {
		display: flex;
		justify-content: space-between;
		align-items: center;
		font-size: var(--text-body);
	}
	.fx,
	.code-line,
	.code,
	.error-box {
		font-family: var(--font-num);
	}
	.code {
		height: auto;
		padding: var(--space-3);
		font-size: var(--text-small);
		resize: vertical;
	}
	.code-line.bad {
		border-color: var(--alert-line);
	}
	.error {
		color: var(--alert);
	}
	.check {
		display: flex;
		gap: var(--space-3);
		align-items: center;
		font-size: var(--text-body);
	}
	.off {
		opacity: 0.5;
	}
	.quiet {
		margin: 0;
	}

	/* On a phone, the preview is above, and the choices scroll under it (13 §11). */
	@media (max-width: 899px) {
		.preview-side {
			order: -1;
			position: sticky;
			top: var(--header-h, 64px);
			z-index: 2;
			max-height: 42dvh;
			overflow: auto;
			padding-bottom: var(--space-2);
			background: var(--bg);
		}
		.choices {
			max-width: none;
		}
	}
</style>
