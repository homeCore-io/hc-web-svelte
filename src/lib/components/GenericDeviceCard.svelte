<!--
	A device's card, in one of three forms (03 — C1): Compact (one row),
	Standard (icon, name, state line, one control) and Large (Standard plus the
	next most-used controls). What it shows comes from `cardFor`; this only
	draws it, overlays a command still waiting for the house (C8), and sends
	what a control asks for.

	Only visible controls act (D2); tapping anywhere else on the card opens the
	device's details (D3), in the address (N5). A card set to (G24) works its
	control from anywhere on it instead: then a small arrow, and the long-press
	menu's "Open details", open its page — and the arrow is the named details
	link for keyboards and screen readers.
-->
<script lang="ts" module>
	import type { Component } from 'svelte';
	// A thermostat's dial, loaded with the first thermostat's card and kept.
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let thermoBody: Component<any> | undefined;
</script>

<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import { session } from '#lib/me.svelte.js';
	import Pause from '@lucide/svelte/icons/pause';
	import SkipBack from '@lucide/svelte/icons/skip-back';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import { cardFor, kindOf, type Control, type Extra } from '#lib/card.js';
	import { withPending } from '#lib/pending.js';
	import { fromShown } from '#lib/units.js';
	import { commands } from '#lib/commands.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import type { CoreDevice } from '#lib/devices.js';
	import { page } from '$app/state';
	import { deviceHref, openDevice } from '#lib/popup.js';
	import { ref, toggleFavourite } from '#lib/layers.js';
	import { personal } from '#lib/personal.svelte.js';
	import { goAhead } from '#lib/ask.js';
	import { alerts } from '#lib/alerts.svelte.js';
	import Star from '@lucide/svelte/icons/star';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ExternalLink from '@lucide/svelte/icons/square-arrow-out-up-right';
	import Icon from './Icon.svelte';
	import Art from './Art.svelte';
	import Toggle from './Toggle.svelte';

	type Form = 'compact' | 'standard' | 'large';
	let {
		device,
		form = 'standard',
		page: layerPage,
		label,
		options,
		layer
	}: {
		device: CoreDevice;
		form?: Form;
		page?: string;
		/** The name this page gives the card, if it was renamed there (M2). */
		label?: string;
		/** Its settings on this page (G23–G25). */
		options?: Record<string, unknown>;
		/** Where its own settings are kept, for what a card changes on itself (a thermostat's hold). */
		layer?: { page: string; ref: string };
	} = $props();

	// Long-press (or right-click): the personalise shortcut — star or hide (N6).
	const HOLD_MS = 500;
	let menu = $state(false);
	let hold: ReturnType<typeof setTimeout> | undefined;
	let held = false;
	const deviceRef = $derived(ref.device(device.device_id));
	const fav = $derived(personal.isFavourite(deviceRef));
	function press(e: PointerEvent) {
		held = false;
		if (e.pointerType === 'mouse') return;
		hold = setTimeout(() => {
			held = true;
			menu = true;
		}, HOLD_MS);
	}
	const letGo = () => clearTimeout(hold);

	const card = $derived(
		withPending(
			// A timer counts in seconds (clock.seconds); everything else by the half minute.
			cardFor(device, kindOf(device) === 'timer' ? clock.seconds : clock.now, options),
			commands.pending[device.device_id]
		)
	);
	const name = $derived(label ?? card.name);
	// A running timer counts down in seconds: the seconds move while it shows.
	$effect(() => {
		if (device.attributes?.state === 'running' && kindOf(device) === 'timer') return clock.hold();
	});
	// An alert homeCore raised for this device (H4) — a time rule's says why.
	const raised = $derived(alerts.byDevice.get(device.device_id));
	const note = $derived(
		commands.notes[device.device_id] ?? (raised?.kind === 'rule' ? raised.reason : undefined)
	);
	const off = $derived(!card.available);
	// A thermostat draws its dial (ThermostatBody), loaded with the first one.
	const thermo = $derived(card.kind === 'thermostat' && !off);
	// Loaded in the browser only, so a page drawn on the server picks it up.
	let Thermo = $state(thermoBody);
	$effect(() => {
		if (!thermo || Thermo) return;
		void import('./ThermostatBody.svelte').then((m) => (Thermo = thermoBody = m.default));
	});
	// Someone who may only look sees the card as it is, with nothing to press.
	const locked = $derived(off || !session.mayUse);

	function set(want: Record<string, unknown>) {
		void commands.set(device.device_id, card.kind, want, device.attributes);
	}

	async function run(control: Control) {
		switch (control.kind) {
			case 'lock':
				// Unlocking asks where someone said it should (C4); locking never does.
				if (control.locked && !(await goAhead(device.device_id, card.kind, `Unlock ${name}?`)))
					return;
				return set({ locked: !control.locked });
			case 'play':
				return void commands.act(device.device_id, control.action);
			case 'timer':
				if (
					!(await goAhead(
						device.device_id,
						card.kind,
						`${control.running ? 'Cancel' : 'Start'} ${name}?`
					))
				)
					return;
				return void commands.timer(
					device.device_id,
					control.running
						? { command: 'cancel' }
						: { command: 'start', duration_secs: control.durationSecs }
				);
			case 'button':
				if (
					!(await goAhead(
						device.device_id,
						card.kind,
						`${control.label}: ${name}?`,
						control.confirm
					))
				)
					return;
				return void commands.act(device.device_id, control.action);
		}
	}

	// The whole card works its control (G24), where it has one and may be pressed.
	const whole = $derived(!!card.tapControls && !locked && card.control !== null);
	const wholeLabel = $derived.by(() => {
		const c = card.control;
		if (c?.kind === 'switch') return `Turn ${name} ${c.on ? 'off' : 'on'}`;
		if (c?.kind === 'lock') return `${c.locked ? 'Unlock' : 'Lock'} ${name}`;
		if (c?.kind === 'play') return `${c.playing ? 'Pause' : 'Play'} ${name}`;
		return name;
	});
	async function actWhole() {
		const c = card.control;
		if (c?.kind === 'switch') {
			if (await goAhead(device.device_id, card.kind, `Turn ${name} ${c.on ? 'off' : 'on'}?`))
				set({ [c.attr]: !c.on });
		} else if (c) await run(c);
	}
	const details = () => openDevice(device.device_id, page.url);

	// A slider follows the finger, and sends once, when it is let go.
	let dragging = $state<Record<string, number>>({});
	function slide(e: Extra & { kind: 'slider' }, value: number) {
		dragging = { ...dragging, [e.attr]: value };
	}
	function release(e: Extra & { kind: 'slider' }, value: number) {
		const rest = { ...dragging };
		delete rest[e.attr];
		dragging = rest;
		// Shown in the person's unit, sent in the schema's: 70 °F as 21.111 °C.
		const sent = e.from ? fromShown(value, e.from) : value;
		set({ [e.attr]: sent, ...(e.attr === 'brightness_pct' ? { on: true } : {}) });
	}
</script>

{#snippet open()}
	<a
		class="open"
		href={deviceHref(device.device_id, page.url)}
		aria-label={`${name}: details`}
		onclick={(e) => {
			if (e.metaKey || e.ctrlKey || e.shiftKey) return;
			e.preventDefault();
			details();
		}}><span><ChevronRight size={16} /></span></a
	>
{/snippet}

{#snippet control(c: Control | null)}
	{#if c?.kind === 'switch'}
		<Toggle
			on={c.on}
			label={name}
			disabled={locked}
			onchange={async (on) => {
				if (await goAhead(device.device_id, card.kind, `Turn ${name} ${on ? 'on' : 'off'}?`))
					set({ [c.attr]: on });
			}}
		/>
	{:else if c?.kind === 'play'}
		<button
			class="round"
			aria-label={c.playing ? `Pause ${name}` : `Play ${name}`}
			disabled={locked}
			onclick={() => run(c)}
		>
			{#if c.playing}<Pause size={18} fill="currentColor" />{:else}<Play
					size={18}
					fill="currentColor"
				/>{/if}
		</button>
	{:else if c}
		<button class="pill" disabled={locked} onclick={() => run(c)}>
			{c.kind === 'lock'
				? c.locked
					? 'Unlock'
					: 'Lock'
				: c.kind === 'timer'
					? c.running
						? 'Cancel'
						: 'Start'
					: c.label}
		</button>
	{/if}
{/snippet}

<article
	class="card {form}"
	class:thermo
	class:lit={card.tone === 'on'}
	class:alert={card.tone === 'alert' || raised !== undefined}
	class:offline={off}
	aria-label={name}
>
	{#if whole}
		<button
			class="cover"
			aria-label={wholeLabel}
			onclick={() => {
				if (held) {
					held = false;
					return;
				}
				void actWhole();
			}}
			onpointerdown={press}
			onpointerup={letGo}
			onpointerleave={letGo}
			onpointercancel={letGo}
			oncontextmenu={(e) => {
				e.preventDefault();
				letGo();
				menu = true;
			}}
		></button>
	{:else}
		<a
			class="cover"
			href={deviceHref(device.device_id, page.url)}
			aria-label={`${name}: details`}
			onclick={(e) => {
				if (e.metaKey || e.ctrlKey || e.shiftKey) return;
				e.preventDefault();
				if (held) {
					held = false;
					return;
				}
				details();
			}}
			onpointerdown={press}
			onpointerup={letGo}
			onpointerleave={letGo}
			onpointercancel={letGo}
			oncontextmenu={(e) => {
				e.preventDefault();
				letGo();
				menu = true;
			}}
		></a>
	{/if}
	{#if menu}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="menu"
			role="menu"
			aria-label={`${name}: for me`}
			tabindex="-1"
			onkeydown={(e) => e.key === 'Escape' && (menu = false)}
		>
			{#if whole}
				<button
					role="menuitem"
					onclick={() => {
						menu = false;
						details();
					}}
				>
					<ExternalLink size={16} />
					Open details
				</button>
			{/if}
			<button
				role="menuitem"
				onclick={() => {
					menu = false;
					void personal.change((d) => ({
						...d,
						favourites: toggleFavourite(d.favourites, deviceRef)
					}));
				}}
			>
				<Star size={16} fill={fav ? 'currentColor' : 'none'} />
				{fav ? 'Remove from favorites' : 'Add to favorites'}
			</button>
			{#if layerPage}
				<button
					role="menuitem"
					onclick={() => {
						menu = false;
						void personal.changePage(layerPage, { op: 'hide', ref: deviceRef });
					}}
				>
					<EyeOff size={16} />
					Hide for me
				</button>
			{/if}
			<button role="menuitem" class="cancel" onclick={() => (menu = false)}>Cancel</button>
		</div>
	{/if}
	{#if thermo}
		{#if Thermo}
			<Thermo {device} {card} {form} {name} {locked} {options} {layer} />
		{:else}
			<span class="name">{name}</span>
		{/if}
	{:else}
		<div class="top">
			<span class="icon" class:art={!!card.art}
				><Art
					src={card.art}
					logo={card.artLogo}
					icon={card.icon}
					size={form === 'compact' ? 18 : 20}
				/></span
			>
			{#if form === 'compact'}
				<span class="text">
					<span class="name">{name}</span>
					<span class="state">{note ?? card.stateLine}</span>
				</span>
				{#if whole}{@render open()}{/if}
			{/if}
			<!-- Offline: its last state is no longer true, so nothing to read or press. -->
			{#if card.channels.length === 0 && !off}{@render control(card.control)}{/if}
		</div>

		{#if form !== 'compact'}
			<div class="textrow">
				<div class="text">
					<span class="name">{name}</span>
					<span class="state" class:note>
						{#if card.waiting}<span class="working" aria-label="Waiting for the house"></span>{/if}
						{note ?? card.stateLine}
					</span>
					{#if card.last}<span class="last">{card.last}</span>{/if}
				</div>
				{#if whole}{@render open()}{/if}
			</div>
		{/if}

		{#if card.channels.length > 0 && !off}
			<ul class="channels">
				{#each card.channels as ch (ch.attr)}
					<li>
						<span>{ch.label}</span>
						<Toggle
							on={ch.on}
							label={`${name} ${ch.label}`}
							disabled={locked}
							onchange={(on) => set({ [ch.attr]: on })}
						/>
					</li>
				{/each}
			</ul>
		{/if}

		{#if form === 'large' && card.extras.length > 0}
			<div class="extras">
				{#each card.extras as e (e.kind + ('attr' in e ? e.attr : ''))}
					{#if e.kind === 'slider'}
						<label class="slider">
							<span>{e.label}</span>
							<input
								type="range"
								min={e.min}
								max={e.max}
								step={e.step}
								value={dragging[e.attr] ?? e.value}
								disabled={locked}
								oninput={(ev) => slide(e, Number(ev.currentTarget.value))}
								onchange={(ev) => release(e, Number(ev.currentTarget.value))}
							/>
							<span class="num"
								>{Math.round(dragging[e.attr] ?? e.value)}{e.unit === '%'
									? '%'
									: e.unit?.startsWith('°')
										? e.unit
										: ''}</span
							>
						</label>
					{:else if e.kind === 'steps'}
						<div class="steps" role="radiogroup" aria-label={e.label}>
							{#each e.options as o (o)}
								<button
									role="radio"
									aria-checked={e.value === o}
									disabled={locked}
									onclick={() => set({ [e.attr]: o })}>{o.replace(/[-_]/g, ' ')}</button
								>
							{/each}
						</div>
					{:else if e.kind === 'transport'}
						<div class="transport">
							{#if e.previous}
								<button
									class="round quiet"
									aria-label="Previous"
									disabled={locked}
									onclick={() => commands.act(device.device_id, e.previous!)}
									><SkipBack size={18} /></button
								>
							{/if}
							{#if e.next}
								<button
									class="round quiet"
									aria-label="Next"
									disabled={locked}
									onclick={() => commands.act(device.device_id, e.next!)}
									><SkipForward size={18} /></button
								>
							{/if}
						</div>
					{:else}
						<p class="reading"><span>{e.label}</span><span class="num">{e.value}</span></p>
					{/if}
				{/each}
			</div>
		{/if}
	{/if}
</article>

<style>
	.card {
		position: relative;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-height: 116px;
		padding: var(--space-3) var(--space-3) 14px 14px;
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--card-line);
		box-shadow: var(--shadow);
		min-width: 0;
	}
	.menu {
		position: absolute;
		inset: 6px;
		z-index: 6;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: var(--space-1);
		padding: 6px;
		border-radius: calc(var(--radius) - 4px);
		background: var(--sheet);
		border: 1px solid var(--line);
		box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
	}
	.menu button {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 36px;
		padding: 0 10px;
		border: none;
		border-radius: 8px;
		background: var(--surface-2);
		font-size: var(--text-note);
		font-weight: 600;
		text-align: left;
	}
	.menu .cancel {
		background: none;
		color: var(--ink-muted);
		justify-content: center;
	}
	.cover {
		-webkit-touch-callout: none;
		position: absolute;
		inset: 0;
		border-radius: var(--radius);
		z-index: 1;
	}
	button.cover {
		border: none;
		background: none;
		padding: 0;
		cursor: pointer;
	}
	/* The whole card switches it (G24): its page opens from here. A 44px target
	   beside its name, drawn smaller. */
	.textrow {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 6px;
		min-width: 0;
	}
	.open {
		position: relative;
		z-index: 2;
		flex: none;
		margin: -10px -10px -10px 0;
		width: 44px;
		height: 44px;
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--ink-muted);
	}
	.open span {
		width: 26px;
		height: 26px;
		border-radius: 13px;
		border: 1px solid var(--line);
		background: var(--surface);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.last {
		font-size: var(--text-small);
		color: var(--ink-muted);
	}
	.channels,
	.extras {
		position: relative;
		z-index: 2;
	}
	.card.compact {
		min-height: 56px;
		padding: var(--space-2) 10px var(--space-2) 10px;
		justify-content: center;
	}
	.card.large {
		grid-column: span 2;
	}
	/* A thermostat's dial needs room: in a grid its standard card takes two
	   cells, and its large one three where the screen is wide enough to have
	   them, so the dial sits beside its controls. */
	:global(.grid) > .card.thermo.standard,
	:global(.grid > .arrange:has(> .quiet > .card.thermo.standard)) {
		grid-column: span 2;
	}
	@media (min-width: 1100px) {
		:global(.grid) > .card.thermo.large,
		:global(.grid > .arrange:has(> .quiet > .card.thermo.large)) {
			grid-column: span 3;
		}
	}
	.top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
	}
	.compact .top {
		align-items: center;
	}
	.compact :global(.toggle),
	.compact .pill,
	.compact .round {
		margin: 0;
	}
	.icon {
		width: 38px;
		height: 38px;
		flex: none;
		border-radius: var(--radius-chip);
		background: var(--surface-2);
		color: var(--ink-muted);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.icon.art {
		overflow: hidden;
	}
	.compact .icon {
		width: 34px;
		height: 34px;
	}
	.lit {
		background: var(--lit-bg);
		border-color: var(--lit-card-line);
	}
	.lit .icon {
		background: var(--fill);
		color: var(--lit-ink);
	}
	.alert {
		background: var(--alert-bg);
		border-color: var(--alert-line);
	}
	.alert .icon {
		background: var(--alert);
		color: var(--alert-ink);
	}
	.alert .state {
		color: var(--alert);
		font-weight: 600;
	}
	.offline .icon,
	.offline .name {
		opacity: 0.55;
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.compact .text {
		flex: 1;
	}
	.name {
		font-size: var(--text-row);
		font-weight: 600;
		line-height: 1.25;
		overflow: hidden;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow-wrap: anywhere;
	}
	.compact .name {
		-webkit-line-clamp: 1;
		line-clamp: 1;
	}
	/* Two cells wide on a free page (14 §7): its name before its icon, a little smaller. */
	@container slot (max-width: 220px) {
		.compact .icon {
			display: none;
		}
		.compact .name {
			font-size: var(--text-body);
		}
	}
	.state {
		font-size: var(--text-note);
		color: var(--ink-muted);
		display: flex;
		align-items: center;
		gap: 6px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.lit .state {
		color: var(--lit-ink);
	}
	.state.note {
		color: var(--alert);
		font-weight: 600;
	}
	.working {
		width: 7px;
		height: 7px;
		flex: none;
		border-radius: 50%;
		background: var(--accent);
		animation: pulse 1s ease-in-out infinite;
	}
	@keyframes pulse {
		50% {
			opacity: 0.25;
		}
	}
	.pill {
		position: relative;
		z-index: 2;
		height: var(--target);
		margin: -8px -4px 0 0;
		padding: 0 14px;
		border-radius: 22px;
		border: 1px solid var(--line);
		background: var(--surface-2);
		font-size: var(--text-note);
		font-weight: 600;
		flex: none;
	}
	.round {
		position: relative;
		z-index: 2;
		width: var(--target);
		height: var(--target);
		margin: -6px -4px 0 0;
		border-radius: 50%;
		border: none;
		background: var(--accent);
		color: var(--accent-ink);
		display: flex;
		align-items: center;
		justify-content: center;
		flex: none;
	}
	.round.quiet {
		margin: 0;
		background: var(--surface-2);
		color: var(--ink);
	}
	button:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.channels {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}
	.channels li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: var(--text-body);
		min-height: var(--target);
	}
	.channels :global(.toggle) {
		margin: 0;
	}
	.extras {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding-top: 2px;
	}
	.slider {
		display: grid;
		grid-template-columns: 76px 1fr 44px;
		align-items: center;
		gap: 10px;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.slider input {
		width: 100%;
		accent-color: var(--track-on);
		height: var(--target);
		margin: 0;
	}
	.slider .num {
		text-align: right;
		color: var(--ink);
	}
	.steps {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.steps button {
		height: 36px;
		padding: 0 var(--space-3);
		border-radius: 18px;
		border: 1px solid var(--line);
		background: var(--surface);
		font-size: var(--text-note);
		font-weight: 600;
		text-transform: capitalize;
	}
	.steps button[aria-checked='true'] {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-ink);
	}
	.transport {
		display: flex;
		gap: var(--space-2);
	}
	.reading {
		margin: 0;
		display: flex;
		justify-content: space-between;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
</style>
