<!--
	Devices over MQTT (screen 1): Tasmota, Shelly, Zigbee2MQTT and other
	devices that talk MQTT, taken in by homeCore's ecosystem profiles with no
	plugin. Whether the house is ready for them (the broker, the type catalog,
	devices with no controls), each ecosystem, and what the broker carries
	that no ecosystem takes in.
-->
<script lang="ts">
	import { whileShown } from '#lib/refresh.js';
	import { onMount } from 'svelte';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Plus from '@lucide/svelte/icons/plus';
	import RadioTower from '@lucide/svelte/icons/radio-tower';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { session } from '#lib/me.svelte.js';
	import { agoOf } from '#lib/when.js';
	import { loadBroker, type BrokerStatus } from '#lib/pluginAdmin.js';
	import TurnOn from '#lib/components/mqtt/TurnOn.svelte';
	import StatDraw from '#lib/components/admin/StatDraw.svelte';
	import { shareOf } from '#lib/statDraw.js';
	import { fitDots } from '#lib/pluginGlance.js';
	import { cardFor } from '#lib/card.js';
	import { devices } from '#lib/devices.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import AddEcosystem from '#lib/components/mqtt/AddEcosystem.svelte';
	import {
		addCatalog,
		ecosystemDots,
		ecosystemName,
		ecosystemPips,
		loadOverview,
		looksLike,
		reloadFolder,
		type Overview
	} from '#lib/mqttDevices.js';

	/** The ecosystem being turned on: its file, name and what it is. */
	let turning = $state<{ file: string; label: string; description: string | null } | null>(null);
	/** Adding one of your own, perhaps from a heard topic. */
	let adding = $state<{ topic: string | null } | null>(null);

	async function readAgain() {
		busy = true;
		const r = await reloadFolder();
		busy = false;
		note = r.ok ? 'Read the profiles folder again.' : r.error;
		await load();
	}

	/** The shipped profile a heard topic belongs to, by its name, as a file to turn on. */
	const shippedFile = (name: string) =>
		view?.shipped_off.find((s) => s.name === name)?.file ??
		view?.off.find((o) => o.name === name)?.file ??
		null;

	let view = $state<Overview | null>(null);
	let broker = $state<BrokerStatus | null>(null);
	let failed = $state<string | null>(null);
	let note = $state<string | null>(null);
	let busy = $state(false);

	/** Why the last refresh failed, while what came before stays shown. */
	let stale = $state<string | null>(null);
	async function load() {
		if (!session.isAdmin) return;
		const [o, b] = await Promise.all([loadOverview(), loadBroker()]);
		if (!o.ok) {
			// A failed refresh keeps the page; only a first load that fails replaces it.
			if (view) stale = o.error;
			else failed = o.error;
			return;
		}
		failed = stale = null;
		view = o.data;
		broker = b.ok ? b.data : null;
	}
	onMount(() => {
		void load();
		return whileShown(load, 15_000);
	});

	async function addTypes() {
		busy = true;
		const r = await addCatalog();
		busy = false;
		note = r.ok ? 'Device types added. Devices given a type now get their controls.' : r.error;
		await load();
	}

	const on = $derived((view?.profiles ?? []).filter((p) => p.name));
	const broken = $derived((view?.profiles ?? []).filter((p) => !p.name));
	const deviceCount = $derived(on.reduce((n, p) => n + (p.devices ?? 0), 0));
	// Each ecosystem's devices as they are now: a dot each, toned as their cards are.
	const DOTS = 24;
	const dots = $derived.by(() => {
		const all = Object.values(devices.byId);
		const out: Record<string, ReturnType<typeof fitDots>> = {};
		for (const p of on)
			out[p.file] = fitDots(
				ecosystemDots(all, p.instance, (d) => {
					const c = cardFor(d);
					return { name: c.name, tone: c.available ? c.tone : 'gone' };
				}),
				DOTS
			);
		return out;
	});
	const pips = $derived(ecosystemPips(view?.profiles ?? [], clock.now));
	const facts = $derived(
		view
			? [
					'Tasmota, Shelly, Zigbee2MQTT and other devices that already talk MQTT, taken in without a plugin',
					on.length === 1 ? 'one ecosystem on' : `${on.length} ecosystems on`,
					deviceCount === 1 ? 'one device' : `${deviceCount} devices`,
					view.untyped > 0
						? view.untyped === 1
							? 'one without controls'
							: `${view.untyped} without controls`
						: ''
				]
					.filter(Boolean)
					.join(' · ')
			: undefined
	);
	const brokerState = $derived(
		!broker
			? { kind: 'off' as const, word: 'Broker not known' }
			: broker.reachable_from_network
				? { kind: 'good' as const, word: 'Broker open to the network' }
				: { kind: 'on' as const, word: 'Broker on this machine only' }
	);
	const noEcosystems = $derived(
		!!view &&
			on.length === 0 &&
			broken.length === 0 &&
			view.shipped_off.length === 0 &&
			view.off.length === 0
	);
</script>

{#if !session.isAdmin}
	<p class="quiet">Devices over MQTT are for the house’s admins.</p>
{:else}
	<SettingsPage title="Devices over MQTT" state={view ? brokerState : undefined} {facts}>
		{#snippet actions()}
			{#if view}
				<button type="button" class="hc-btn go" onclick={() => (adding = { topic: null })}
					><Plus size={16} aria-hidden="true" />Add an ecosystem</button
				>
			{/if}
		{/snippet}
		{#if failed}
			<div class="hc-notice bad" role="alert">
				<CircleAlert size={18} aria-hidden="true" /><span class="hc-notice-text">{failed}</span>
			</div>
		{:else if !view}
			<p class="quiet" role="status">Loading…</p>
		{:else}
			{#if note}
				<div class="hc-notice" role="status"><span class="hc-notice-text">{note}</span></div>
			{/if}
			{#if stale}
				<div class="hc-notice" role="status">
					<TriangleAlert size={18} aria-hidden="true" /><span class="hc-notice-text"
						>Not up to date: {stale}</span
					>
				</div>
			{/if}
			{#if view.warnings?.length}
				<div class="hc-notice" role="status">
					<TriangleAlert size={18} aria-hidden="true" />
					<ul class="hc-notice-text warnings">
						{#each view.warnings as w (w)}<li>{w}</li>{/each}
					</ul>
				</div>
			{/if}
			{#if broker && !broker.reachable_from_network}
				<div class="hc-notice">
					<TriangleAlert size={18} aria-hidden="true" />
					<span class="hc-notice-text"
						>Devices can’t reach the broker yet
						<span class="hc-small"
							>It only answers on this machine ({broker.host}:{broker.port}). A device elsewhere on
							the network needs it to listen there.</span
						></span
					>
					<a class="hc-btn small" href="/settings/plugins/runtimes"
						>Open the broker to the network</a
					>
				</div>
			{/if}

			<section class="hc-stats" aria-label="Readiness">
				<div class="hc-stat">
					<p class="hc-eyebrow">Broker</p>
					<span class="hc-stat-value"
						>{#if broker}<span class="addr">{broker.host}:{broker.port}</span>{:else}Not known{/if}</span
					>
					<span
						class="hc-state"
						class:good={broker?.reachable_from_network}
						class:on={broker && !broker.reachable_from_network}
						>{!broker
							? 'homeCore didn’t say'
							: broker.reachable_from_network
								? 'Open to the network'
								: 'This machine only'}</span
					>
					<StatDraw draw={{ kind: 'pips', pips }} />
				</div>
				<div class="hc-stat" class:bad={!view.catalog.present}>
					<p class="hc-eyebrow">Device types</p>
					<span class="hc-stat-value">{view.catalog.present ? view.catalog.types : 'None'}</span>
					{#if view.catalog.present}
						<StatDraw draw={{ kind: 'meter', share: 1 }} />
						<span class="hc-state good">Devices given a type get controls</span>
					{:else if view.catalog.error}
						<span class="hc-small">It doesn’t load: {view.catalog.error}</span>
					{:else}
						<span class="hc-small">No device gets controls until they are added.</span>
						<button type="button" class="hc-btn small" disabled={busy} onclick={addTypes}
							>Add them</button
						>
					{/if}
				</div>
				<div class="hc-stat" class:bad={view.untyped > 0}>
					<p class="hc-eyebrow">Without controls</p>
					<span class="hc-stat-value">{view.untyped}</span>
					{#if deviceCount > 0}
						<StatDraw
							draw={{
								kind: 'meter',
								share: 1 - shareOf(view.untyped, deviceCount),
								bad: view.untyped > 0
							}}
						/>
					{/if}
					<span class="hc-small"
						>{view.untyped === 0
							? 'Every device says what it is.'
							: 'They report, but homeCore doesn’t know what they are. Open their ecosystem to say.'}</span
					>
				</div>
			</section>

			<section class="hc-panel" aria-labelledby="eco-h">
				<div class="hc-panel-head">
					<h2 id="eco-h" class="hc-eyebrow">Ecosystems</h2>
					<button type="button" class="hc-btn small quiet" disabled={busy} onclick={readAgain}
						>Read the folder again</button
					>
				</div>
				{#if noEcosystems}
					<div class="hc-empty">
						<strong>No ecosystems yet</strong>
						An ecosystem is a family of devices that speak MQTT the same way. Add one of your own.
						<button type="button" class="hc-btn go" onclick={() => (adding = { topic: null })}
							><Plus size={16} aria-hidden="true" />Add an ecosystem</button
						>
					</div>
				{:else}
					<ul class="hc-list">
						{#each on as p (p.file)}
							<li>
								<a class="hc-item" href={`/settings/mqtt/${encodeURIComponent(p.name!)}`}>
									<span class="hc-item-icon"><RadioTower size={16} aria-hidden="true" /></span>
									<span class="hc-item-body">
										{ecosystemName(p.name!)}
										<span class="hc-small"
											>{p.devices === 1 ? 'One device' : `${p.devices ?? 0} devices`}{p.last_heard
												? ` · heard ${agoOf(p.last_heard)}`
												: ''}{p.shipped ? '' : ' · yours'}</span
										>
										{#if dots[p.file]?.shown.length}
											<span class="dots" aria-hidden="true">
												{#each dots[p.file]!.shown as d (d.id)}<i class={d.tone} title={d.name}
													></i>{/each}
												{#if dots[p.file]!.more}<span class="more">+{dots[p.file]!.more}</span>{/if}
											</span>
										{/if}
									</span>
									{#if (p.untyped ?? 0) > 0}<span class="hc-state bad"
											>{p.untyped === 1 ? 'One needs a type' : `${p.untyped} need a type`}</span
										>{/if}
									{#if p.differs_from_shipped}<span
											class="hc-state on"
											title="Open its Profile tab to compare">Differs from homeCore’s</span
										>{/if}
									<span class="hc-state good">On</span>
									<ChevronRight size={18} aria-hidden="true" />
								</a>
							</li>
						{/each}
						{#each broken as p (p.file)}
							<li class="hc-item">
								<span class="hc-item-icon mark bad"
									><CircleAlert size={16} aria-hidden="true" /></span
								>
								<span class="hc-item-body">
									<span class="file">{p.file}</span>
									<span class="hc-small error">Not loaded: {p.error}</span>
								</span>
								<span class="hc-state bad">Not loaded</span>
								<a class="hc-btn small" href={`/settings/mqtt/files/${encodeURIComponent(p.file)}`}
									>Fix it</a
								>
							</li>
						{/each}
						{#each view.off as o (o.file)}
							<li class="hc-item">
								<span class="hc-item-icon"><RadioTower size={16} aria-hidden="true" /></span>
								<span class="hc-item-body">
									{ecosystemName(o.name ?? o.file)}
									<span class="hc-small">Kept as you left it</span>
								</span>
								<span class="hc-state off">Off</span>
								<a class="hc-btn small" href={`/settings/mqtt/files/${encodeURIComponent(o.file)}`}
									>Profile</a
								>
								<button
									type="button"
									class="hc-btn small"
									onclick={() =>
										(turning = {
											file: o.file,
											label: ecosystemName(o.name ?? o.file),
											description: o.description
										})}>Turn on</button
								>
							</li>
						{/each}
						{#each view.shipped_off.filter((s) => !view?.off.some((o) => o.file === s.file)) as s (s.file)}
							<li class="hc-item">
								<span class="hc-item-icon"><RadioTower size={16} aria-hidden="true" /></span>
								<span class="hc-item-body">
									{ecosystemName(s.name)}
									<span class="hc-small">Comes with homeCore</span>
								</span>
								<span class="hc-state off">Off</span>
								<button
									type="button"
									class="hc-btn small"
									onclick={() =>
										(turning = {
											file: s.file,
											label: ecosystemName(s.name),
											description: s.description
										})}>Turn on</button
								>
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			<section class="hc-panel" aria-labelledby="heard-h">
				<div class="hc-panel-head">
					<h2 id="heard-h" class="hc-eyebrow">Heard, but not taken in</h2>
					<span class="hc-small">Topics on the broker no ecosystem matched, in the last hour</span>
				</div>
				{#if view.heard.length === 0}
					<div class="hc-empty">
						<strong>Nothing left over</strong>
						Every topic the broker carried was taken in.
					</div>
				{:else}
					<table class="hc-data stacks">
						<thead>
							<tr
								><th scope="col">Topic</th><th scope="col">Messages</th><th scope="col"
									>Looks like</th
								><th scope="col" class="end"><span class="hidden">Action</span></th></tr
							>
						</thead>
						<tbody>
							{#each view.heard.slice(0, 50) as h (h.topic)}
								<tr>
									<td class="topic">{h.topic}</td>
									<td data-label="Messages">{h.count}</td>
									<td data-label="Looks like" class:muted={!h.looks_like}
										>{looksLike(h) ? `${looksLike(h)}, which is off` : 'Nothing homeCore has'}</td
									>
									<td class="end">
										{#if h.looks_like && shippedFile(h.looks_like)}
											<button
												type="button"
												class="hc-btn small"
												onclick={() =>
													(turning = {
														file: shippedFile(h.looks_like!)!,
														label: looksLike(h)!,
														description: null
													})}>Turn on</button
											>
										{:else}
											<button
												type="button"
												class="hc-btn small"
												onclick={() => (adding = { topic: h.topic })}>Write a profile</button
											>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
					{#if view.heard.length > 50}<p class="hc-small more">
							And {view.heard.length - 50} more.
						</p>{/if}
				{/if}
			</section>
		{/if}
	</SettingsPage>
{/if}

{#if turning && view}
	<TurnOn
		file={turning.file}
		label={turning.label}
		description={turning.description}
		brokerOpen={broker ? broker.reachable_from_network : null}
		catalog={view.catalog.present}
		kept={view.off.some((o) => o.file === turning?.file)}
		close={() => (turning = null)}
		done={(n) => {
			note = n;
			void load();
		}}
	/>
{/if}
{#if adding && view}
	<AddEcosystem heard={view.heard} topic={adding.topic} close={() => (adding = null)} />
{/if}

<style>
	.quiet {
		margin: 0;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.warnings {
		margin: 0;
		padding-left: var(--space-4);
		font-weight: 500;
	}
	.hc-notice-text .hc-small {
		display: block;
		font-weight: 500;
	}
	.addr {
		font-family: var(--font-num);
		font-size: var(--text-row);
		overflow-wrap: anywhere;
	}
	.dots {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		margin-top: 4px;
	}
	.dots i {
		width: 10px;
		height: 10px;
		border-radius: var(--r-pill);
		background: var(--track-off);
	}
	.dots i.on {
		background: var(--state-on);
	}
	.dots i.neutral {
		background: var(--ink-muted);
		opacity: 0.55;
	}
	.dots i.alert {
		background: var(--state-bad);
	}
	.dots i.gone {
		background: none;
		box-shadow: inset 0 0 0 1.5px var(--state-bad);
	}
	.more {
		font-size: var(--text-small);
		color: var(--ink-muted);
	}
	/* A tile is half a phone wide: its line wraps instead of pushing the tile off the screen. */
	.hc-stat {
		min-width: 0;
	}
	.hc-stat .hc-state {
		white-space: normal;
	}
	.hc-stat .hc-btn {
		align-self: flex-start;
	}
	a.hc-item {
		color: var(--ink);
		text-decoration: none;
	}
	a.hc-item:hover {
		background: var(--surface-2);
	}
	.hc-list li + li > a.hc-item {
		border-top: 1px solid var(--card-line);
	}
	.hc-item-body {
		display: flex;
		flex-direction: column;
	}
	.mark.bad {
		background: var(--state-bad-bg);
		color: var(--state-bad-ink);
	}
	.file {
		font-family: var(--font-num);
		font-size: var(--text-note);
		overflow-wrap: anywhere;
	}
	.error {
		color: var(--state-bad-ink);
		overflow-wrap: anywhere;
	}
	.topic {
		font-family: var(--font-num);
		font-size: var(--text-note);
		overflow-wrap: anywhere;
	}
	.muted {
		color: var(--ink-muted);
	}
	.hidden {
		position: absolute;
		left: -9999px;
	}
	.more {
		margin: 0;
		padding: var(--space-3) var(--space-4);
	}
	@media (max-width: 640px) {
		table {
			margin: var(--space-2) var(--space-4);
			width: auto;
		}
	}
</style>
