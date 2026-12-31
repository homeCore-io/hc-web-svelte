<!--
	Plugin runtimes: containers you run yourself that host plugins written in
	other languages. Add one here; homeCore makes its login and shows its key
	once, to paste into the runtime's own page (or set as HC_RUNTIME_KEY).
	Mockups: the "Plugin runtime setup" canvas (Main, Key, Joined; Python
	updates are screens 6 and 7).
-->
<script lang="ts">
	import { whileShown } from '#lib/refresh.js';
	import { onMount } from 'svelte';
	import Download from '@lucide/svelte/icons/download';
	import Info from '@lucide/svelte/icons/info';
	import Plus from '@lucide/svelte/icons/plus';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { ask } from '#lib/confirm.svelte.js';
	import { restart } from '#lib/config.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { ago } from '#lib/card.js';
	import { pluginLabel as labelFromId } from '#lib/inventory.js';
	import {
		addRuntime,
		loadBroker,
		loadEngines,
		loadInterpreters,
		loadKinds,
		loadPlacements,
		loadRegistry,
		loadRuntimes,
		loadStatus,
		openBroker,
		removeRuntime,
		resetRuntime,
		updateEngine,
		updateInterpreter,
		updateRuntime,
		type BrokerStatus,
		type EngineUse,
		type InterpreterUse,
		type IssuedKey,
		type Placement,
		type Runtime
	} from '#lib/pluginAdmin.js';
	import {
		copyText,
		homecoreUrlFrom,
		interpreterName,
		kindName,
		nextName,
		platformOf,
		runtimePage,
		runtimeState,
		seriesName
	} from '#lib/runtimes.js';
	import {
		compareVersions,
		keepsExiting,
		latestOf,
		type PluginRecord,
		type RegistryPlugin
	} from '#lib/plugins.js';
	import { ended } from '#lib/sources.js';
	import { core } from '#lib/core.svelte.js';

	$effect(() => heading.show(null, { href: '/settings/plugins', label: 'Plugins' }));

	let runtimes = $state<Runtime[] | null>(null);
	let placements = $state<Placement[]>([]);
	let interpreters = $state<InterpreterUse[]>([]);
	let engines = $state<EngineUse[]>([]);
	let broker = $state<BrokerStatus | null>(null);
	let note = $state<string | null>(null);
	let unlisted = $state(false);
	/** A key just made: shown once, then gone with Done. */
	let issued = $state<IssuedKey | null>(null);
	let detailsOpen = $state(false);
	let showSecret = $state(false);
	let copied = $state<string | null>(null);
	/** Which runtimes in the list have Show details open. */
	let shown = $state<Record<string, boolean>>({});

	async function load() {
		const [r, p, b, s] = await Promise.all([
			loadRuntimes(),
			loadPlacements(),
			loadBroker(),
			loadStatus()
		]);
		// What each runtime says of its plugins. Not read: the rows still show.
		if (s.ok) statuses = s.data;
		if (!r.ok) {
			unlisted = runtimes === null;
			return void (note = r.error);
		}
		unlisted = false;
		runtimes = r.data.runtimes;
		if (p.ok) placements = p.data;
		if (b.ok) broker = b.data;
	}
	/** Read from the registry, so less often than the rest. */
	async function loadInterpreterUses() {
		const [r, g, e] = await Promise.all([loadInterpreters(), loadRegistry(), loadEngines()]);
		if (r.ok) interpreters = r.data;
		if (e.ok) engines = e.data;
		if (g.ok) registry = g.data.plugins;
	}
	let registry = $state<RegistryPlugin[]>([]);
	let statuses = $state<PluginRecord[]>([]);
	/** A placed plugin its runtime says keeps exiting, with its last output. */
	const exits = (id: string) => {
		const p = statuses.find((x) => x.plugin_id === id);
		return p ? keepsExiting(p) : undefined;
	};
	/** A plugin by the name its listing gives it, or by its id until that is read. */
	const pluginLabel = (id: string) => registry.find((x) => x.id === id)?.name ?? labelFromId(id);
	/** A newer version of a plugin placed here, that runs on this homeCore. */
	const newerOf = (p: Placement) => {
		const latest = latestOf(
			registry.find((x) => x.id === p.plugin_id),
			core.version
		);
		return latest && compareVersions(latest, p.version) > 0 ? latest : undefined;
	};
	onMount(() => {
		void load();
		void loadInterpreterUses();
		const t = whileShown(load, 5_000);
		const u = whileShown(loadInterpreterUses, 60_000);
		return () => {
			t();
			u();
		};
	});
	const hosted = (id: string) => placements.filter((p) => p.runtime_id === id);
	const usesOn = (id: string) => interpreters.filter((u) => u.runtime_id === id);
	const enginesOn = (id: string) => engines.filter((e) => e.runtime_id === id);
	const engineOf = (p: Placement) =>
		engines.filter((e) => e.runtime_id === p.runtime_id && e.plugin_id === p.plugin_id);
	const names = (ids: string[]) => {
		const n = ids.map(pluginLabel);
		return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`;
	};
	/** What a runtime's Language says: its kind, and the platform its packages need. */
	const language = (kind: string, abi: string) =>
		`${kindName(kind)}, the version each plugin was built for (${platformOf(abi)})`;
	const when = (iso?: string) => (iso ? `${ago(clock.now - Date.parse(iso))} ago` : '');
	/** The issued runtime as the list has it now, for its live status. */
	const issuedNow = $derived(
		issued
			? (runtimes?.find((r) => r.runtime_id === issued!.runtime.runtime_id) ?? issued.runtime)
			: null
	);

	// ---- Add a runtime ----
	let dialog = $state<HTMLDialogElement | null>(null);
	let name = $state('');
	/** The languages on offer, and the one chosen. */
	let kinds = $state<string[]>([]);
	let kind = $state('');
	let url = $state('');
	/** Blank: no limit. */
	let limit = $state<number | null>(null);
	let adding = $state(false);
	let addError = $state<string | null>(null);
	async function openAdd() {
		const k = await loadKinds();
		kinds = k.ok ? k.data : [];
		kind = kinds.includes('python') ? 'python' : (kinds[0] ?? '');
		name = nextName(runtimes ?? [], kind || 'python');
		url = homecoreUrlFrom(location);
		limit = null;
		addError = k.ok ? null : k.error;
		dialog?.showModal();
	}
	/** Choosing another language renames a runtime whose name was only the suggestion. */
	function choose(k: string) {
		if (name === nextName(runtimes ?? [], kind || 'python')) name = nextName(runtimes ?? [], k);
		kind = k;
	}
	async function add() {
		adding = true;
		addError = null;
		const r = await addRuntime({
			name,
			kind: kind.trim().toLowerCase(),
			homecore_url: url,
			max_plugins: limit ?? undefined
		});
		adding = false;
		if (!r.ok) return void (addError = r.error);
		dialog?.close();
		show(r.data);
		await load();
	}
	function show(k: IssuedKey) {
		issued = k;
		detailsOpen = false;
		showSecret = false;
		copied = null;
		window.scrollTo({ top: 0 });
	}
	async function copy(what: string, text: string) {
		copied = (await copyText(text)) ? what : null;
		if (!copied) note = 'This browser would not copy it. Select it and copy it by hand.';
	}

	// ---- The plugin limit ----
	let editingLimit = $state<string | null>(null);
	let limitDraft = $state<number | null>(null);
	function setLimit(r: Runtime) {
		editingLimit = r.runtime_id;
		limitDraft = r.max_plugins ?? null;
	}
	async function saveLimit(r: Runtime) {
		const res = await updateRuntime(r.runtime_id, { max_plugins: limitDraft || null });
		if (!res.ok) note = res.error;
		else
			note = res.data.max_plugins
				? `${r.name} may hold ${res.data.max_plugins} plugins.`
				: `${r.name} has no limit.`;
		editingLimit = null;
		await load();
	}

	// ---- Reset, remove, open the broker ----
	async function reset(r: Runtime) {
		const yes = await ask({
			title: `A new key for ${r.name}?`,
			body: 'The old key stops working now. The runtime disconnects until the new key is pasted in. Its plugins keep their own logins and come back when it does.',
			go: 'Reset login',
			danger: true
		});
		if (!yes) return;
		const res = await resetRuntime(r.runtime_id);
		if (!res.ok) return void (note = res.error);
		show(res.data);
		await load();
	}
	async function remove(r: Runtime) {
		const mine = hosted(r.runtime_id);
		const yes = await ask({
			title: `Remove ${r.name}?`,
			body: 'Its key stops working. The container is yours to stop.',
			lost: mine.length
				? mine.map((p) => `${pluginLabel(p.plugin_id)}, its devices and its settings`)
				: undefined,
			go: 'Remove',
			danger: true
		});
		if (!yes) return;
		const res = await removeRuntime(r.runtime_id);
		note = res.ok ? `${r.name} was removed.` : res.error;
		if (issued?.runtime.runtime_id === r.runtime_id) issued = null;
		await load();
	}
	// ---- A newer interpreter ----
	let updating = $state<string | null>(null);
	async function updateUse(r: Runtime, u: InterpreterUse) {
		const at = (id: string) =>
			placements.find((p) => p.runtime_id === r.runtime_id && p.plugin_id === id)?.interpreter;
		const yes = await ask({
			title: `Update ${kindName(u.kind)} to ${u.update}?`,
			body: `${r.name} gets the new ${kindName(u.kind)}, then restarts these plugins on it. Their settings and devices stay as they are. They're back within a minute, and the runtime keeps the old one until the update has worked.`,
			lost: u.plugins.map((id) => {
				const from = at(id)?.split(' ')[1];
				return `${pluginLabel(id)}${from ? `, ${from} to ${u.update}` : ''}`;
			}),
			go: 'Update and restart',
			stay: 'Not now'
		});
		if (!yes) return;
		updating = `${r.runtime_id}/${u.series}`;
		const res = await updateInterpreter(r.runtime_id, u.kind, u.series);
		updating = null;
		const moved = res.ok ? res.data.plugins.map((p) => p.plugin_id) : [];
		note = !res.ok
			? res.error
			: moved.length
				? `${r.name} is moving ${names(moved)} to ${kindName(u.kind)} ${res.data.version}.`
				: `Everything on ${r.name} already runs on ${kindName(u.kind)} ${res.data.version}.`;
		await Promise.all([load(), loadInterpreterUses()]);
	}
	// ---- A newer engine (the program a plugin runs beside itself) ----
	async function updateEngineUse(r: Runtime, e: EngineUse) {
		const yes = await ask({
			title: `Update ${kindName(e.kind)} to ${e.update}?`,
			body: `${r.name} gets ${kindName(e.kind)} ${e.update}, then restarts ${pluginLabel(e.plugin_id)} on it. Settings and devices stay as they are. It's back within a minute or two, and the runtime keeps ${e.version} until the update has worked.`,
			go: 'Update and restart',
			stay: 'Not now'
		});
		if (!yes) return;
		updating = `${r.runtime_id}/${e.plugin_id}/${e.kind}`;
		const res = await updateEngine(r.runtime_id, e.plugin_id, e.kind);
		updating = null;
		note = res.ok
			? `${r.name} is moving ${pluginLabel(e.plugin_id)} to ${kindName(e.kind)} ${res.data.version}.`
			: res.error;
		await Promise.all([load(), loadInterpreterUses()]);
	}

	async function open() {
		const yes = await ask({
			title: 'Open the broker to the network?',
			body: 'homeCore restarts to make the change. Devices and plugins reconnect by themselves a few seconds later. The broker asks every connection for a login.',
			go: 'Open and restart'
		});
		if (!yes) return;
		const res = await openBroker();
		if (!res.ok) return void (note = res.error);
		const failed = await restart();
		note = failed ?? 'homeCore is restarting with the broker open to the network.';
	}

	const stateWords = {
		waiting: 'Waiting for it to connect',
		connected: 'Connected',
		quiet: 'Not heard from'
	};
	const stateKind = { waiting: 'info', connected: 'good', quiet: 'bad' } as const;
	const keyFor = $derived(issued && issuedNow ? issuedNow : null);
	const title = $derived(keyFor ? (keyFor.name ?? 'Runtime') : 'Plugin runtimes');
	const headState = $derived.by(() => {
		if (!keyFor) return undefined;
		const st = runtimeState(keyFor, clock.now);
		return {
			kind: stateKind[st],
			word: st === 'quiet' ? `Not heard from since ${when(keyFor.last_seen_at)}` : stateWords[st]
		};
	});
	const facts = $derived(
		keyFor
			? undefined
			: [
					'Containers you run yourself that hold plugins written in other languages, such as Python',
					runtimes
						? `${runtimes.length === 1 ? 'one runtime' : `${runtimes.length} runtimes`}, ${runtimes.filter((r) => runtimeState(r, clock.now) === 'connected').length} connected`
						: ''
				]
					.filter(Boolean)
					.join(' · ')
	);
</script>

<SettingsPage {title} state={headState} {facts}>
	{#snippet actions()}
		{#if session.can('plugins:write')}
			{#if keyFor}
				<button type="button" class="hc-btn" onclick={() => (issued = null)}>Done</button>
			{:else}
				<button type="button" class="hc-btn go" onclick={openAdd}
					><Plus size={16} aria-hidden="true" />Add runtime</button
				>
			{/if}
		{/if}
	{/snippet}
	{#if !session.can('plugins:write')}
		<p class="quiet">Plugin runtimes are for people who may change plugins.</p>
	{:else if issued && issuedNow}
		{@const k = issued.details}
		<div class="page">
			<button type="button" class="back" onclick={() => (issued = null)}>‹ Plugin runtimes</button>

			<section class="hc-panel card" aria-label="Connection key">
				<div class="head">
					<h3>Connection key</h3>
					<p class="quiet">
						Everything the runtime needs, in one line. It's shown only now; if it's lost, make a new
						one with Reset login.
					</p>
				</div>
				<div class="keyrow">
					<code class="key">{issued.key}</code>
					<button type="button" class="hc-btn go" onclick={() => copy('key', issued!.key)}
						>{copied === 'key' ? 'Copied' : 'Copy'}</button
					>
				</div>
				<div class="ways">
					<div class="way">
						<b>Paste it into the runtime's page</b>
						<span class="quiet"
							>Open the runtime in a browser, on port 8790 of wherever it runs.</span
						>
						<code>http://[runtime host]:8790</code>
					</div>
					<div class="way">
						<b>Or set it when you start the container</b>
						<span class="quiet">For compose files and scripts.</span>
						<code>HC_RUNTIME_KEY={issued.key.slice(0, 10)}…</code>
					</div>
				</div>
			</section>

			<section class="hc-panel card details" aria-label="Details">
				<button
					type="button"
					class="toggle"
					aria-expanded={detailsOpen}
					onclick={() => (detailsOpen = !detailsOpen)}
				>
					<span class="chev" class:open={detailsOpen} aria-hidden="true">›</span>
					{detailsOpen ? 'Hide details' : 'Show details'}
					<span class="quiet">What's inside the key, for setting a runtime up by hand</span>
				</button>
				{#if detailsOpen}
					<dl class="fields">
						{#each [{ label: 'homeCore address', value: k.url }, { label: 'Broker', value: `${k.broker_host}:${k.broker_port}` }, { label: 'Runtime id (username)', value: k.username }] as f (f.label)}
							<dt>{f.label}</dt>
							<dd class="mono">{f.value}</dd>
							<dd>
								<button type="button" class="hc-btn small" onclick={() => copy(f.label, f.value)}
									>{copied === f.label ? 'Copied' : 'Copy'}</button
								>
							</dd>
						{/each}
						<dt>Password</dt>
						<dd class="mono">{showSecret ? k.secret : '••••••••••••••••••••••••'}</dd>
						<dd class="two">
							<button type="button" class="hc-btn small" onclick={() => (showSecret = !showSecret)}
								>{showSecret ? 'Hide' : 'Show'}</button
							>
							<button type="button" class="hc-btn small" onclick={() => copy('Password', k.secret)}
								>{copied === 'Password' ? 'Copied' : 'Copy'}</button
							>
						</dd>
						<dt>Language</dt>
						<dd>{language(k.kind, k.abi)}</dd>
						<dd></dd>
					</dl>
					<p class="quiet">
						The password logs the runtime in to both the broker and homeCore. Each plugin you place
						on it gets its own login from homeCore.
					</p>
				{/if}
			</section>
			{#if note}<p class="note" role="status">{note}</p>{/if}
		</div>
	{:else}
		<div class="page">
			{#if broker && !broker.reachable_from_network}
				<section class="hc-notice" aria-label="Broker check">
					<TriangleAlert size={18} aria-hidden="true" />
					<span class="hc-notice-text"
						>Runtimes can't reach the broker yet
						<span class="hc-small"
							>homeCore's broker only answers on this machine. A runtime in another container or on
							another computer needs it to listen on the network.{broker.can_open
								? ' homeCore restarts to make the change.'
								: ' Set [broker] host = "0.0.0.0" in homecore.toml, with a [[broker.clients]] login, and restart.'}</span
						>
					</span>
					{#if broker.can_open}
						<button type="button" class="hc-btn" onclick={open}
							>Open the broker to the network</button
						>
					{/if}
				</section>
			{/if}
			{#if note}<p class="note" role="status">{note}</p>{/if}

			{#if runtimes === null}
				{#if !unlisted}<p class="quiet">Loading…</p>{/if}
			{:else if runtimes.length === 0}
				<section class="hc-panel">
					<div class="hc-empty">
						<strong>No runtimes yet</strong>
						Catalog plugins that run in a runtime need one. Add one here, then paste its key into the
						runtime.
						<button type="button" class="hc-btn go" onclick={openAdd}
							><Plus size={16} aria-hidden="true" />Add runtime</button
						>
					</div>
				</section>
			{:else}
				{#each runtimes as r (r.runtime_id)}
					{@const st = runtimeState(r, clock.now)}
					{@const mine = hosted(r.runtime_id)}
					{@const its = runtimePage(r, location.hostname)}
					<section class="hc-panel card rt" aria-label={r.name}>
						<div class="rthead">
							<div class="who">
								<div class="title">
									<h2 class="hc-section-title">{r.name}</h2>
									<span class="hc-state tag {stateKind[st]}"
										>{st === 'quiet'
											? `Not heard from since ${when(r.last_seen_at)}`
											: stateWords[st]}</span
									>
								</div>
								<span class="hc-small"
									>{[
										kindName(r.kind),
										r.arch,
										r.host_version ? `host ${r.host_version}` : '',
										its ? its.label : r.source_ip ? `from ${r.source_ip}` : '',
										r.last_seen_at ? `seen ${when(r.last_seen_at)}` : ''
									]
										.filter(Boolean)
										.join(' · ')}</span
								>
							</div>
							<div class="acts">
								{#if its}<a
										class="hc-btn small"
										href={its.href}
										target="_blank"
										rel="noopener noreferrer"
										aria-label={`Open ${r.name}'s page, in a new tab`}>Open its page</a
									>{/if}
								<button
									type="button"
									class="hc-btn small"
									aria-expanded={!!shown[r.runtime_id]}
									onclick={() => (shown[r.runtime_id] = !shown[r.runtime_id])}
									>{shown[r.runtime_id] ? 'Hide details' : 'Show details'}</button
								>
								<button type="button" class="hc-btn small" onclick={() => reset(r)}
									>Reset login</button
								>
								<button type="button" class="hc-btn small danger" onclick={() => remove(r)}
									>Remove</button
								>
							</div>
						</div>
						{#if r.outdated}
							<p class="note" role="status">
								This runtime is version {r.host_version}, and homeCore expects {r.min_host_version} or
								later. Pull the newer image and restart its container; its plugins come back by themselves.
							</p>
						{/if}
						{#each usesOn(r.runtime_id) as u (u.series)}
							{#if u.update}
								<div class="py update" role="status">
									<Download size={22} aria-hidden="true" />
									<div>
										<b>{kindName(u.kind)} {u.update} is available</b>
										<span class="quiet"
											>{names(u.plugins)}
											{u.plugins.length === 1 ? 'runs' : 'run'} on {u.versions.join(' and ')}.
											Updating restarts {u.plugins.length === 1 ? 'it' : 'them'}; {u.plugins
												.length === 1
												? "it's"
												: "they're"} back within a minute.</span
										>
									</div>
									<button
										type="button"
										class="hc-btn go"
										disabled={updating === `${r.runtime_id}/${u.series}`}
										onclick={() => updateUse(r, u)}>Update {kindName(u.kind)}</button
									>
								</div>
							{/if}
							{#if u.eol}
								<div class="py" role="status">
									<Info size={22} aria-hidden="true" />
									<span
										><b>{kindName(u.kind)} {seriesName(u.series)} no longer gets fixes.</b>
										{names(u.plugins)}
										{u.plugins.length === 1 ? 'keeps' : 'keep'} running on it, and
										{u.plugins.length === 1 ? 'moves' : 'move'} to a newer {kindName(u.kind)} when
										{u.plugins.length === 1 ? 'its' : 'their'} next version is built for one.</span
									>
								</div>
							{/if}
						{/each}
						{#each enginesOn(r.runtime_id) as e (`${e.plugin_id}/${e.kind}`)}
							{#if e.update}
								<div class="py update" role="status">
									<Download size={22} aria-hidden="true" />
									<div>
										<b>{kindName(e.kind)} {e.update} is available</b>
										<span class="quiet"
											>{pluginLabel(e.plugin_id)} runs {e.version}. Updating restarts it; it's back
											within a minute or two.</span
										>
									</div>
									<button
										type="button"
										class="hc-btn go"
										disabled={updating === `${r.runtime_id}/${e.plugin_id}/${e.kind}`}
										onclick={() => updateEngineUse(r, e)}>Update {kindName(e.kind)}</button
									>
								</div>
							{/if}
						{/each}
						{#if shown[r.runtime_id]}
							<dl class="fields two-col">
								<dt>homeCore address</dt>
								<dd class="mono">{r.homecore_url}</dd>
								<dt>Runtime id (username)</dt>
								<dd class="mono">{r.plugin_id}</dd>
								<dt>Password</dt>
								<dd>Shown only when the key is made. Reset login makes a new one.</dd>
								<dt>Language</dt>
								<dd>{language(r.kind, r.abi)}</dd>
								<dt>Its page</dt>
								<dd>
									{#if its}<a class="mono" href={its.href} target="_blank" rel="noopener noreferrer"
											>{its.label}</a
										>{:else if r.last_seen_at}Not reported. Runtimes before host 0.2.1 don't say;
										pull the newer image.{:else}Shown once it connects.{/if}
								</dd>
								{#if r.hostname}<dt>Container</dt>
									<dd class="mono">
										{r.hostname}{r.network_mode ? ` · ${r.network_mode} network` : ''}
									</dd>{/if}
							</dl>
						{/if}
						<div class="plugins">
							<div class="phead">
								<b class="hc-eyebrow"
									>Plugins in it <span class="quiet count"
										>{r.max_plugins ? `${mine.length} of ${r.max_plugins}` : 'no limit'}</span
									></b
								>
								{#if editingLimit === r.runtime_id}
									<span class="limit">
										<input
											type="number"
											min="1"
											inputmode="numeric"
											aria-label="Most plugins it may hold"
											placeholder="No limit"
											bind:value={limitDraft}
										/>
										<button type="button" class="hc-btn small go" onclick={() => saveLimit(r)}
											>Save</button
										>
										<button type="button" class="hc-btn small" onclick={() => (editingLimit = null)}
											>Cancel</button
										>
									</span>
								{:else}
									<button type="button" class="hc-btn small" onclick={() => setLimit(r)}
										>Change limit</button
									>
								{/if}
								<a href="/settings/plugins/add">Add from the Catalog</a>
							</div>
							{#if mine.length}
								<ul class="hc-list">
									{#each mine as p (p.plugin_id)}
										{@const newer = newerOf(p)}
										{@const exiting = exits(p.plugin_id)}
										<li class="hc-item" class:exits={!!exiting}>
											<a
												class="hc-item-body"
												href={`/settings/plugins/${encodeURIComponent(p.plugin_id)}`}
												>{pluginLabel(p.plugin_id)}</a
											>
											{#if newer}<a
													class="hc-state on upd"
													href={`/settings/plugins/${encodeURIComponent(p.plugin_id)}`}
													aria-label={`${pluginLabel(p.plugin_id)}: update to ${newer}`}
													>Update to {newer}</a
												>{/if}
											{#if exiting}<span class="hc-state bad">Keeps exiting</span>{/if}
											<span class="mono hc-small">{p.version}</span>
											{#if p.interpreter}<span class="hc-small py-ver"
													>{interpreterName(p.interpreter)}</span
												>{/if}
											{#each engineOf(p) as e (e.kind)}<span class="hc-small py-ver"
													>{kindName(e.kind)} {e.version}</span
												>{/each}
											{#if exiting}
												<p class="why" role="alert">
													{ended(exiting.message)}{#if exiting.remedy}{' '}{ended(
															exiting.remedy
														)}{/if}
												</p>
											{/if}
										</li>
									{/each}
								</ul>
							{:else}
								<p class="quiet">
									{st === 'waiting'
										? `Once it connects, install a ${kindName(r.kind)} plugin from the Catalog and choose this runtime.`
										: `Nothing yet. Install a ${kindName(r.kind)} plugin from the Catalog and it goes here.`}
								</p>
							{/if}
						</div>
					</section>
				{/each}
			{/if}
		</div>
	{/if}
</SettingsPage>

<dialog bind:this={dialog} aria-label="Add a runtime" class="sheet">
	<form
		method="dialog"
		onsubmit={(e) => {
			e.preventDefault();
			void add();
		}}
	>
		<h3 class="hc-section-title">Add a runtime</h3>
		<p class="hc-small">
			homeCore makes its login now. You'll get one key to paste into the runtime.
		</p>
		<label class="hc-field"
			><span class="hc-label">Name</span>
			<input class="hc-input" type="text" bind:value={name} required /></label
		>
		{#if kinds.length > 1}
			<fieldset>
				<legend class="hc-label">Language</legend>
				<div class="chips">
					{#each kinds as k (k)}
						<button
							type="button"
							class="hc-chip"
							class:on={kind === k}
							aria-pressed={kind === k}
							onclick={() => choose(k)}>{kindName(k)}</button
						>
					{/each}
				</div>
			</fieldset>
		{:else if kinds.length === 0}
			<label class="hc-field"
				><span class="hc-label">Language</span>
				<input type="text" class="hc-input mono" bind:value={kind} required placeholder="python" />
				<span class="hc-small"
					>The kind its image hosts, as the image's documentation names it.</span
				>
			</label>
		{:else}
			<p class="hc-small">Language: {kindName(kind)}</p>
		{/if}
		<label class="hc-field"
			><span class="hc-label">How it reaches homeCore</span>
			<input type="text" class="hc-input mono" bind:value={url} required spellcheck="false" />
			<span class="hc-small"
				>Filled in from the address you're using now. Change it if the runtime reaches homeCore
				another way.</span
			>
		</label>
		<label class="hc-field"
			><span class="hc-label">Most plugins it may hold</span>
			<input
				class="hc-input"
				type="number"
				min="1"
				inputmode="numeric"
				bind:value={limit}
				placeholder="No limit"
			/>
			<span class="hc-small"
				>A few suit a Raspberry Pi; a large server takes many. Leave it blank for no limit. You can
				change it later.</span
			>
		</label>
		{#if addError}<div class="hc-notice bad" role="alert">
				<span class="hc-notice-text">{addError}</span>
			</div>{/if}
		<div class="buttons">
			<button type="button" class="hc-btn" onclick={() => dialog?.close()}>Cancel</button>
			<button type="submit" class="hc-btn go" disabled={adding}
				>{adding ? 'Adding' : 'Add and make key'}</button
			>
		</div>
	</form>
</dialog>

<style>
	.hc-item.exits {
		flex-wrap: wrap;
	}
	.why {
		flex-basis: 100%;
		margin: 0;
		color: var(--alert);
		font-size: var(--text-note);
		overflow-wrap: anywhere;
	}
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.title {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		flex-wrap: wrap;
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	.mono {
		font-family: var(--font-num);
		overflow-wrap: anywhere;
	}
	.back {
		align-self: flex-start;
		border: none;
		background: none;
		padding: 0;
		font: inherit;
		font-weight: 600;
		color: var(--accent);
		cursor: pointer;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
	}
	.hc-list .hc-item {
		padding-inline: 0;
	}
	.hc-list a.hc-item-body {
		color: var(--ink);
		text-decoration: none;
	}
	a.upd {
		text-decoration: none;
	}
	.hc-notice-text .hc-small {
		display: block;
		font-weight: 500;
	}
	.card h3 {
		margin: 0;
		font-size: 17px;
	}
	.head {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.keyrow {
		display: flex;
		gap: var(--space-2);
		align-items: stretch;
		flex-wrap: wrap;
	}
	.key {
		flex: 1 1 320px;
		min-width: 0;
		font-family: var(--font-num);
		font-size: 14px;
		line-height: 1.5;
		padding: 12px 14px;
		border-radius: 11px;
		background: var(--surface-2);
		overflow-wrap: anywhere;
	}
	.ways {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: var(--space-3);
	}
	.way {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 14px;
		border-radius: 12px;
		background: var(--sheet);
		border: 1px solid var(--card-line);
	}
	.way code {
		font-family: var(--font-num);
		font-size: var(--text-note);
		overflow-wrap: anywhere;
	}
	.toggle {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex-wrap: wrap;
		min-height: 44px;
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		font-weight: 800;
		color: var(--ink);
		text-align: left;
		cursor: pointer;
	}
	.toggle .quiet {
		font-weight: 500;
	}
	.chev {
		display: inline-block;
		transition: transform 0.15s;
	}
	.chev.open {
		transform: rotate(90deg);
	}
	.fields {
		margin: 0;
		display: grid;
		grid-template-columns: 200px minmax(0, 1fr) auto;
		font-size: 14px;
	}
	.fields.two-col {
		grid-template-columns: 200px minmax(0, 1fr);
	}
	.fields dt,
	.fields dd {
		margin: 0;
		padding: 10px var(--space-3) 10px 0;
		border-top: 1px solid var(--line);
	}
	.fields dt {
		color: var(--ink-muted);
		font-weight: 600;
	}
	.fields dd.two {
		display: flex;
		gap: 6px;
	}
	@media (max-width: 640px) {
		.fields,
		.fields.two-col {
			grid-template-columns: 1fr;
		}
		.fields dd {
			border-top: none;
			padding-top: 2px;
		}
	}
	.rthead {
		display: flex;
		gap: var(--space-3);
		align-items: flex-start;
		flex-wrap: wrap;
	}
	.who {
		flex: 1 1 320px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.acts {
		display: flex;
		gap: var(--space-2);
		flex-wrap: wrap;
	}
	.plugins {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		border-top: 1px solid var(--line);
		padding-top: var(--space-3);
	}
	.phead {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.phead b {
		flex: 1;
	}
	.count {
		font-weight: 500;
		margin-left: 6px;
	}
	.limit {
		display: flex;
		gap: 6px;
		align-items: center;
	}
	.limit input {
		width: 96px;
		height: 32px;
		padding: 0 10px;
		border-radius: var(--radius-chip);
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
	}
	/* A Python update waiting, or a Python that no longer gets fixes. */
	.py {
		display: flex;
		gap: var(--space-3);
		align-items: center;
		flex-wrap: wrap;
		padding: 12px 16px;
		border-radius: 12px;
		background: var(--surface-2);
		border: 1px solid var(--line);
	}
	.py.update {
		background: var(--lit-bg);
		color: var(--lit-ink);
		border-color: transparent;
	}
	.py > div,
	.py > span {
		flex: 1 1 320px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.py > span {
		display: block;
	}
	.py-ver {
		width: 120px;
		font-size: var(--text-note);
	}
	.note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: 10px;
		background: var(--lit-bg);
		color: var(--lit-ink);
		font-weight: 600;
	}
	.sheet {
		width: min(520px, calc(100vw - 32px));
		border: 1px solid var(--line);
		border-radius: var(--r-l);
		background: var(--sheet);
		color: var(--ink);
		padding: var(--space-5);
		box-sizing: border-box;
	}
	.sheet::backdrop {
		/* style-guard: ok ::backdrop has no tokens before Safari 17.4 */
		background: var(--scrim, rgb(0 0 0 / 0.45));
	}
	.sheet form {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.sheet h3,
	.sheet p {
		margin: 0;
	}
	.sheet input.mono {
		font-family: var(--font-num);
	}
	fieldset {
		border: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	legend {
		padding: 0 0 6px;
	}
	.chips {
		display: flex;
		gap: var(--space-2);
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
	}
</style>
