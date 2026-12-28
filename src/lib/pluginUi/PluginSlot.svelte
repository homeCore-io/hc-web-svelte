<!--
	A plugin's own component, where it declared one: loads its module (once),
	creates its element, and hands it the `host` and, in a device panel, the
	device. If it can't be loaded, says so — the caller decides what shows
	instead.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { createHost } from './host.svelte.js';
	import {
		elementFor,
		isStale,
		loadModule,
		retryDelay,
		SLOW_AFTER,
		type PluginUi,
		type UiSlot
	} from './uis.svelte.js';
	import type { PluginElement } from './types.js';
	import { watchTables } from './tableLabels.js';

	let {
		pluginId,
		ui,
		slot,
		deviceId,
		element,
		form,
		config,
		props,
		on,
		quiet = false,
		onfail,
		onchange
	}: {
		pluginId: string;
		ui: PluginUi;
		slot: UiSlot;
		deviceId?: string;
		/** Another element of the same module than the slot's own (a card's settings). */
		element?: string;
		form?: 'compact' | 'standard' | 'large';
		config?: Record<string, unknown>;
		/** Other properties its slot gives it (a look's drawing: `thing`). */
		props?: Record<string, unknown>;
		/** Other events its slot listens for, by name (a look's drawing: `act`). */
		on?: Record<string, (detail: Record<string, unknown>) => void>;
		/** Say nothing if it fails or is stale: the caller shows something else (a symbol). */
		quiet?: boolean;
		onfail?: (why: string) => void;
		/** Its `change` event's detail. */
		onchange?: (detail: Record<string, unknown>) => void;
	} = $props();

	let box = $state<HTMLDivElement | undefined>(undefined);
	let el = $state<PluginElement | undefined>(undefined);
	let failed = $state('');
	// A plugin's page draws nothing until it has read its plugin: say so
	// in the meantime, so the tab is never just empty. Cards stay silent.
	let drawn = $state(false);
	// Never silent: a screen that has not shown after a few seconds says so,
	// and one that failed to load says why and that it is trying again.
	let slow = $state(false);
	let trying = $state('');
	const waiting = $derived(
		['plugin.page', 'plugin.devices', 'plugin.tab', 'plugin.settings'].includes(slot.slot) &&
			!drawn &&
			!failed
	);
	$effect(() => {
		drawn = false;
		if (!el) return;
		const seen = new ResizeObserver(() => {
			if ((el?.offsetHeight ?? 0) > 0) drawn = true;
		});
		seen.observe(el);
		return () => seen.disconnect();
	});
	$effect(() => {
		slow = false;
		if (!waiting) return;
		const t = setTimeout(() => (slow = true), SLOW_AFTER);
		return () => clearTimeout(t);
	});
	const waitingText = $derived(
		trying ||
			(!slow
				? 'Reading from the plugin'
				: el
					? 'Its screen has loaded but shows nothing yet. Still waiting.'
					: 'Its screens are taking a while to load. Still waiting.')
	);
	// The plugin was updated while the app was open: its old screens stay until a reload.
	const stale = $derived(isStale(element ?? slot.element, ui) && !!el);

	// Made again only for another plugin, element or build — not each time
	// the list of plugin screens is read again, which hands over equal but
	// new objects; anything else is told to the element below.
	const tag = $derived(element ?? slot.element);
	const build = $derived(ui.build);
	// A prop reads through to what the caller built it from (a whole device);
	// a derived only changes when the value does.
	const plugin = $derived(pluginId);

	$effect(() => {
		if (!box) return;
		void [plugin, tag, build];
		return untrack(() => mount(tag));
	});

	function mount(tag: string) {
		const listen = (e: Event) =>
			onchange?.((e as CustomEvent<Record<string, unknown>>).detail ?? {});
		let gone = false;
		let unwatch: (() => void) | undefined;
		let failures = 0;
		let again: ReturnType<typeof setTimeout> | undefined;
		failed = '';
		trying = '';
		const load = () =>
			loadModule(pluginId, ui, tag)
				.then(() => {
					if (gone || !box) return;
					trying = '';
					const made = document.createElement(elementFor(pluginId, tag)) as PluginElement;
					made.host = createHost(pluginId);
					if (deviceId !== undefined) made.deviceId = deviceId;
					if (form !== undefined) made.form = form;
					if (config !== undefined) made.config = config;
					for (const [k, v] of Object.entries(untrack(() => props) ?? {}))
						(made as unknown as Record<string, unknown>)[k] = v;
					for (const name of Object.keys(untrack(() => on) ?? {}))
						made.addEventListener(name, heard);
					made.addEventListener('change', listen);
					box.replaceChildren(made);
					el = made;
					// Its tables' cells carry their headings, for a phone (kit.css).
					unwatch = watchTables(made);
				})
				.catch((e: unknown) => {
					if (gone) return;
					const why = `Its screens didn’t load (${String((e as Error)?.message ?? e).slice(0, 160)}).`;
					// Tried again by itself: a few times where the caller has something
					// else to show instead, for as long as it is on screen where not.
					const wait = retryDelay(++failures, onfail !== undefined);
					if (wait === undefined) {
						trying = '';
						failed = why;
						onfail?.(failed);
						return;
					}
					console.warn(
						`${pluginId}: <${tag}> didn't load (${String((e as Error)?.message ?? e)}); trying again in ${wait / 1000} s`
					);
					trying = `${why} Trying again.`;
					again = setTimeout(() => void load(), wait);
				});
		void load();
		return () => {
			gone = true;
			clearTimeout(again);
			trying = '';
			unwatch?.();
			el?.removeEventListener('change', listen);
			for (const name of Object.keys(untrack(() => on) ?? {})) el?.removeEventListener(name, heard);
			box?.replaceChildren();
			el = undefined;
		};
	}
	// An event its slot listens for, passed on with its detail.
	function heard(e: Event) {
		on?.[e.type]?.((e as CustomEvent<Record<string, unknown>>).detail ?? {});
	}
	// A different device, size, settings or anything else given: told, not recreated.
	$effect(() => {
		if (!el || !props) return;
		const it = el as unknown as Record<string, unknown>;
		for (const [k, v] of Object.entries(props)) if (it[k] !== v) it[k] = v;
	});
	$effect(() => {
		if (!el) return;
		if (deviceId !== undefined && el.deviceId !== deviceId) el.deviceId = deviceId;
		if (form !== undefined && el.form !== form) el.form = form;
		if (config !== undefined && el.config !== config) el.config = config;
	});
</script>

{#if stale && !quiet}
	<p class="updated" role="status">
		This plugin was updated. <button type="button" onclick={() => location.reload()}
			>Reload to see its new screens</button
		>
	</p>
{/if}
{#if waiting}<p class="quiet" role="status">{waitingText}</p>{/if}
<div class="slot" bind:this={box}></div>
{#if failed && !quiet}<p class="quiet" role="status">{failed}</p>{/if}

<style>
	.slot {
		min-width: 0;
	}
	.updated {
		margin: 0 0 8px;
		padding: 8px 12px;
		border-radius: 10px;
		background: var(--lit-bg);
		color: var(--lit-ink);
		font-size: var(--text-note);
	}
	.updated button {
		padding: 0;
		border: none;
		background: none;
		color: var(--accent);
		font: inherit;
		font-weight: 600;
	}
	.quiet {
		margin: 0;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
</style>
