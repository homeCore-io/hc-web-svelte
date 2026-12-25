<!--
	Configuration (A0): homecore.toml, as the form homeCore describes
	(`/system/config/descriptor`) and as the file itself. The form writes only
	what changed, through homeCore's patch, so comments and everything the form
	doesn't know about stay exactly as written.
-->
<script lang="ts">
	import { notAdmin } from '#lib/refusals.js';
	import { onMount } from 'svelte';
	import LocationHelp from '#lib/components/admin/LocationHelp.svelte';
	import WhitelistHint from '#lib/components/admin/WhitelistHint.svelte';
	import { onReturn } from '#lib/refresh.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Search from '@lucide/svelte/icons/search';
	import Download from '@lucide/svelte/icons/download';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import ConfigRows, { type PortNote } from './ConfigRows.svelte';
	import { checkPort, loadStatus } from '#lib/systemAdmin.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { wide } from '#lib/wide.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { FormState } from '#lib/form.svelte.js';
	import {
		describe,
		fieldShown,
		holdsValue,
		same,
		valuesOf,
		writes,
		type Section
	} from '#lib/descriptor.js';
	import {
		fieldMatches,
		groupSections,
		houseAddress,
		isPort,
		loadConfig,
		maskSecrets,
		portClashes,
		portOf,
		putConfig,
		restart,
		sectionMatches,
		sectionName,
		type Config
	} from '#lib/config.js';
	import ListDetail from '#lib/components/admin/ListDetail.svelte';

	const form = new FormState();
	let config = $state<Config | null>(null);
	let trouble = $state<string | null>(null);
	let saving = $state(false);
	let saved = $state(false);

	async function load() {
		const got = await loadConfig();
		if (typeof got === 'string') return void (trouble = got);
		form.descriptor = got.descriptor;
		form.load(valuesOf(got.descriptor, got.config.parsed));
		config = got.config;
		trouble = null;
	}
	// The address the house is reached at (core 0.3.17; nothing before).
	let lan = $state<string | null>(null);
	onMount(() => {
		void load();
		void loadStatus().then((r) => {
			if (r.ok) lan = r.data.lan_address ?? null;
		});
		// Coming back reads the file again — unless there are edits here not saved.
		return onReturn(() => !form.dirty && load());
	});

	// ---- finding a setting ----
	let query = $state('');
	const all = $derived([...form.sections, ...form.tucked]);
	const answers = (sec: Section) =>
		sectionMatches(sec, query) ||
		sec.fields.some((f) => fieldShown(f, form.get) && fieldMatches(f, query));
	const listed = $derived(form.sections.filter(answers));
	const groups = $derived(groupSections(listed));
	const listedTucked = $derived(form.tucked.filter(answers));
	const settingsIn = (sec: Section) =>
		sec.fields.filter((f) => holdsValue(f) && fieldShown(f, form.get)).length;
	const foundIn = (sec: Section) =>
		sec.fields.filter((f) => holdsValue(f) && fieldShown(f, form.get) && fieldMatches(f, query))
			.length;

	// ---- which section ----
	const asked = $derived(page.url.searchParams.get('s'));
	const section = $derived.by(() => {
		const named = all.find((x) => x.id === asked);
		// A search that leaves the chosen section out shows the first that answers.
		if (query.trim() !== '' && wide.current && (!named || !answers(named)))
			return listed[0] ?? listedTucked[0];
		return named ?? (wide.current ? form.sections[0] : undefined);
	});
	const choose = (id: string) =>
		goto(`?s=${encodeURIComponent(id)}`, {
			replace: wide.current,
			reset: !wide.current
		});
	// ---- form or file ----
	let tab = $state<'form' | 'file'>('form');

	// On a phone a chosen section is its own page, titled by it.
	const sectionPage = $derived(!wide.current && asked !== null && tab === 'form');
	$effect(() =>
		sectionPage
			? heading.show(null, { href: '/settings/configuration', label: 'Configuration' })
			: undefined
	);
	const title = $derived(sectionPage && section ? sectionName(section) : 'Configuration');
	const count = $derived(all.length);
	const facts = $derived(
		sectionPage
			? section?.help
			: config
				? `${config.path} · ${count === 1 ? 'one section' : `${count} sections`} · most changes need a restart`
				: undefined
	);
	const unsaved = $derived(
		form.dirty
			? {
					kind: 'on' as const,
					word:
						form.changes.length === 1
							? 'One change not saved'
							: `${form.changes.length} changes not saved`
				}
			: undefined
	);
	// The file as homeCore holds it, secrets hidden, to keep or read elsewhere.
	const fileHref = $derived(
		config
			? `data:text/plain;charset=utf-8,${encodeURIComponent(maskSecrets(config.raw, form.descriptor))}`
			: undefined
	);
	const fileName = $derived(config?.path.split('/').pop() || 'homecore.toml');

	// ---- ports: free to listen on, and not asked for twice ----
	const fields = $derived(all.flatMap((x) => x.fields.filter((f) => fieldShown(f, form.get))));
	const clashes = $derived(portClashes(fields, (k) => form.draft[k]));
	// What homeCore said of a port, by number: true free, a string why not.
	let portSaid = $state<Record<number, true | string>>({});
	let checking = $state<Record<number, boolean>>({});
	const wanted = $derived(
		fields
			.filter((f) => isPort(f) && !same(form.original[f.key!], form.draft[f.key!]))
			.map((f) => portOf(form.draft[f.key!]))
			.filter((n): n is number => n !== undefined)
	);
	$effect(() => {
		const todo = wanted.filter((n) => !(n in portSaid) && !checking[n]);
		if (todo.length === 0) return;
		const timer = setTimeout(() => {
			for (const n of todo) {
				checking = { ...checking, [n]: true };
				void checkPort(n).then((r) => {
					const { [n]: _done, ...rest } = checking;
					checking = rest;
					// An older homeCore has no such call: say nothing, block nothing.
					if (!r.ok) return;
					portSaid = {
						...portSaid,
						[n]: r.data.free ? true : (r.data.reason ?? 'something else is listening on it')
					};
				});
			}
		}, 400);
		return () => clearTimeout(timer);
	});
	const ports = $derived.by(() => {
		const out: Record<string, PortNote> = {};
		for (const f of fields) {
			if (!isPort(f)) continue;
			if (clashes[f.key]) {
				out[f.key] = { kind: 'bad', text: clashes[f.key]! };
				continue;
			}
			if (same(form.original[f.key], form.draft[f.key])) continue;
			const n = portOf(form.draft[f.key]);
			if (n === undefined) continue;
			const said = portSaid[n];
			if (said === true) out[f.key] = { kind: 'good', text: `Port ${n} is free.` };
			else if (said !== undefined)
				out[f.key] = { kind: 'bad', text: `Port ${n} is taken: ${said}.` };
			else if (checking[n]) out[f.key] = { kind: 'checking', text: `Checking port ${n}…` };
		}
		return out;
	});
	const portTrouble = $derived(Object.values(ports).some((p) => p.kind === 'bad'));
	const wrongIn = (sec: Section) =>
		form.wrongIn(sec) ||
		sec.fields.some((f) => f.key !== undefined && ports[f.key]?.kind === 'bad');
	const address = $derived(
		houseAddress(
			lan,
			form.draft['server.port'] ??
				form.descriptor.sections.flatMap((x) => x.fields).find((f) => f.key === 'server.port')
					?.default
		)
	);

	let editingFile = $state(false);
	let fileText = $state('');

	// ---- saving ----
	const plan = $derived(writes(form.changes));
	const blocked = $derived(
		plan.cannot.length > 0
			? `${plan.cannot.map((c) => c.field.label ?? c.key).join(', ')} can’t be emptied here. Remove ${plan.cannot.length === 1 ? 'it' : 'them'} in homecore.toml.`
			: form.blocked || portTrouble
				? 'Fix the settings marked in red first.'
				: null
	);
	// Each change as its own chip: "Host: 127.0.0.1 to 0.0.0.0".
	const changeChips = $derived(
		form.changes.map((c) => ({
			key: c.key,
			name: c.field.label ?? c.key,
			was: describe(c.field, c.was),
			now: describe(c.field, c.now)
		}))
	);
	// A new host or port moves where this page reaches homeCore.
	const moves = $derived(
		form.changes.some((c) => c.key === 'server.host' || c.key === 'server.port')
	);

	async function saveAndRestart() {
		if (!(await save())) return;
		await restartNow();
	}
	async function save(): Promise<boolean> {
		saving = true;
		let err: string | null = null;
		if (plan.patch) err = await putConfig({ patch: plan.patch });
		for (const t of plan.tables) err ??= await putConfig({ array_of_tables: t });
		saving = false;
		if (err) {
			trouble = err;
			return false;
		}
		saved = true;
		portSaid = {};
		await load();
		return true;
	}

	async function editFile() {
		const yes = await ask({
			title: 'Edit homecore.toml itself?',
			body: 'You’ll see the whole file. Passwords and tokens stay hidden: leave “__redacted__” as it is to keep one. homeCore checks it is valid TOML before saving, but not that every setting makes sense.',
			go: 'Edit the file'
		});
		if (!yes || !config) return;
		fileText = config.raw;
		editingFile = true;
	}
	async function saveFile() {
		saving = true;
		// The file may have changed since it was opened — by the form in
		// another window, or by hand. Saving the whole file would undo that.
		const now = await loadConfig();
		if (typeof now !== 'string' && config && now.config.raw !== config.raw) {
			saving = false;
			trouble = 'homecore.toml changed since you opened it. Copy your edits, then reload the page.';
			return;
		}
		const err = await putConfig({ raw: fileText });
		saving = false;
		if (err) return void (trouble = err);
		editingFile = false;
		saved = true;
		await load();
	}

	async function restartNow() {
		const yes = await ask({
			title: 'Restart homeCore?',
			lost: [
				'Every screen in the house disconnects until it is back, usually under a minute.',
				'Plugins restart and reconnect to their devices.',
				'Automations don’t run while it is down.'
			],
			go: 'Restart',
			danger: true
		});
		if (!yes) return;
		const err = await restart();
		trouble = err;
		if (!err) saved = false;
	}
</script>

{#snippet pick(sec: Section)}
	{@const n = settingsIn(sec)}
	{@const hits = query.trim() === '' ? 0 : foundIn(sec)}
	<li>
		<a
			class="hc-pick"
			href={`?s=${encodeURIComponent(sec.id)}`}
			aria-current={section?.id === sec.id ? 'page' : undefined}
			onclick={(e) => {
				e.preventDefault();
				void choose(sec.id);
			}}
		>
			<strong class="text">{sectionName(sec, true)}</strong>
			{#if wrongIn(sec)}<span class="hc-state bad">Problem</span>
			{:else if form.changedIn(sec)}<span class="dot" role="img" aria-label="Changed"></span>{/if}
			<span
				class="n"
				aria-label={hits > 0 ? `${hits} of ${n} match` : n === 1 ? 'One setting' : `${n} settings`}
				>{hits > 0 ? `${hits} of ${n}` : n}</span
			>
		</a>
	</li>
{/snippet}

{#if !session.isAdmin}
	<p class="quiet">
		{notAdmin('Configuration is for admins.', 'change the configuration')}
	</p>
{:else}
	<SettingsPage {title} {facts} state={sectionPage ? undefined : unsaved}>
		{#snippet actions()}
			{#if !sectionPage && config}
				<div class="hc-seg" role="group" aria-label="How to edit">
					<button
						type="button"
						aria-pressed={tab === 'form'}
						onclick={() => {
							tab = 'form';
							editingFile = false;
						}}>Form</button
					>
					<button type="button" aria-pressed={tab === 'file'} onclick={() => (tab = 'file')}
						>As a file</button
					>
				</div>
				<a class="hc-btn" href={fileHref} download={fileName}
					><Download size={15} aria-hidden="true" />Download</a
				>
			{/if}
		{/snippet}

		{#if trouble}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{trouble}</span></div>
		{/if}
		{#if saved}
			<div class="hc-notice" role="status">
				<span class="hc-notice-text"
					><strong>Saved.</strong> homeCore reads these when it starts: restart it for them to take effect.</span
				>
				<button type="button" class="hc-btn small" onclick={restartNow}>Restart homeCore</button>
			</div>
		{/if}

		{#if config === null && trouble === null}
			<p class="quiet">Loading homecore.toml…</p>
		{:else if config && tab === 'file'}
			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-eyebrow">homecore.toml</h2>
					{#if !editingFile && !form.dirty}
						<button type="button" class="hc-btn small" onclick={editFile}>Edit the file</button>
					{/if}
				</div>
				<div class="hc-panel-body file">
					{#if editingFile}
						<textarea bind:value={fileText} spellcheck="false" aria-label="homecore.toml"
						></textarea>
						<div class="file-buttons">
							<button type="button" class="hc-btn quiet" onclick={() => (editingFile = false)}
								>Cancel</button
							>
							<button
								type="button"
								class="hc-btn go"
								disabled={saving || fileText === config.raw}
								onclick={saveFile}>{saving ? 'Saving…' : 'Save homecore.toml'}</button
							>
						</div>
					{:else}
						<p class="hc-small">
							The file itself. Anything the form doesn’t know about is kept exactly as written,
							comments included. Secrets are hidden here.
						</p>
						<pre>{maskSecrets(config.raw, form.descriptor)}</pre>
						{#if form.dirty}
							<p class="hc-small">Save or discard the form’s changes before editing the file.</p>
						{/if}
					{/if}
				</div>
			</section>
		{:else if config}
			<div class="form" class:with-bar={form.dirty}>
				<ListDetail chosen={section !== undefined && asked !== null} label="Sections">
					{#snippet list()}
						<label class="find">
							<Search size={16} aria-hidden="true" />
							<input
								type="search"
								bind:value={query}
								placeholder="port, backup, syslog"
								aria-label="Find a setting"
							/>
						</label>
						{#each groups as g (g.name)}
							<p class="hc-eyebrow group">{g.name}</p>
							<ul class="sections">
								{#each g.sections as sec (sec.id)}{@render pick(sec)}{/each}
							</ul>
						{/each}
						{#if listedTucked.length > 0}
							<p class="hc-eyebrow group">Also</p>
							<ul class="sections">
								{#each listedTucked as sec (sec.id)}{@render pick(sec)}{/each}
							</ul>
						{/if}
						{#if listed.length === 0 && listedTucked.length === 0}
							<p class="hc-small none">No setting by that name.</p>
						{/if}
					{/snippet}
					{#snippet detail()}
						{#if section}
							<section class="hc-panel">
								{#if wide.current}
									<div class="hc-panel-head">
										<div>
											<h2 class="hc-section-title">{sectionName(section)}</h2>
											{#if section.help}<p class="hc-small">{section.help}</p>{/if}
										</div>
									</div>
								{/if}
								<ConfigRows {form} {section} {query} {ports} {address} />
								{#if section.id === 'location' || section.id === 'auth'}
									<div class="hc-panel-body extra">
										{#if section.id === 'location'}<LocationHelp {form} />{/if}
										{#if section.id === 'auth'}<WhitelistHint />{/if}
									</div>
								{/if}
							</section>
						{/if}
					{/snippet}
				</ListDetail>
			</div>
			{#if form.dirty}
				<div class="bar" role="region" aria-label="Unsaved changes">
					<span class="what">
						<strong
							>{form.changes.length === 1 ? 'One change' : `${form.changes.length} changes`} · takes effect
							after a restart</strong
						>
						{#if blocked !== null}
							<span class="summary bad">{blocked}</span>
						{:else}
							<span class="chips">
								{#each changeChips.slice(0, 4) as c (c.key)}
									<span class="hc-chip chg"
										>{c.name}: <span class="was">{c.was}</span> to
										<span class="now">{c.now}</span></span
									>
								{/each}
								{#if changeChips.length > 4}<span class="hc-small"
										>and {changeChips.length - 4} more</span
									>{/if}
							</span>
							{#if moves}<span class="hc-small">This page will reconnect at the new address</span
								>{/if}
						{/if}
					</span>
					<button
						type="button"
						class="hc-btn quiet"
						disabled={saving}
						onclick={() => form.discard()}>Discard</button
					>
					<button
						type="button"
						class="hc-btn"
						disabled={saving || blocked !== null}
						onclick={() => void save()}>{saving ? 'Saving…' : 'Save'}</button
					>
					<button
						type="button"
						class="hc-btn go"
						disabled={saving || blocked !== null}
						onclick={saveAndRestart}>Save and restart</button
					>
				</div>
			{/if}
		{/if}
	</SettingsPage>
{/if}

<style>
	.find {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		height: var(--control);
		margin-bottom: var(--space-2);
		padding: 0 var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink-muted);
	}
	.find:focus-within {
		border-color: var(--accent);
	}
	.find input {
		flex: 1;
		min-width: 0;
		border: 0;
		outline: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		font-size: var(--text-note);
	}
	.sections {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.sections .hc-pick {
		min-height: var(--control);
	}
	.text {
		flex: 1;
		min-width: 0;
		font-size: var(--text-body);
		font-weight: 500;
	}
	.n {
		color: var(--ink-3);
		font-family: var(--font-num);
		font-size: var(--text-small);
	}
	.dot {
		width: 7px;
		height: 7px;
		border-radius: var(--r-pill);
		background: var(--state-on);
	}
	.group {
		margin: var(--space-4) 0 var(--space-1);
		padding: 0 var(--space-3);
	}
	.group:first-of-type {
		margin-top: var(--space-2);
	}
	.none {
		padding: var(--space-3);
	}
	.extra {
		border-top: 1px solid var(--card-line);
	}
	.file {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
		line-height: 1.5;
	}
	/* On a phone a long line wraps rather than scroll sideways. */
	@media (max-width: 640px) {
		pre {
			white-space: pre-wrap;
			overflow-wrap: anywhere;
		}
	}
	pre,
	textarea {
		width: 100%;
		box-sizing: border-box;
		margin: 0;
		padding: var(--space-3);
		border-radius: var(--r-m);
		background: var(--bg);
		border: 1px solid var(--line);
		font-family: var(--font-num);
		font-size: 12.5px;
		line-height: 1.55;
		color: var(--ink);
		overflow: auto;
		max-height: 70dvh;
	}
	textarea {
		min-height: 60dvh;
		resize: vertical;
	}
	.file-buttons {
		display: flex;
		gap: var(--space-2);
		align-self: flex-end;
	}

	/* While the changes bar is up, the section list ends above it. */
	.form.with-bar :global(.ld > .list) {
		max-height: calc(100dvh - 120px - 96px);
	}

	/* ---- the one changes bar ---- */
	.bar {
		position: sticky;
		bottom: calc(72px + env(safe-area-inset-bottom));
		z-index: 3;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--r-l);
		border: 1px solid var(--line-strong);
		background: var(--surface-2);
		box-shadow: var(--shadow);
	}
	@media (min-width: 700px) and (orientation: landscape), (min-width: 1100px) {
		.bar {
			bottom: var(--space-4);
		}
	}
	.what {
		flex: 1 1 220px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-top: var(--space-1);
	}
	.chg {
		cursor: default;
		white-space: normal;
		overflow-wrap: anywhere;
		font-weight: 500;
		gap: var(--space-1);
	}
	.chg .was {
		color: var(--ink-muted);
	}
	.chg .now {
		font-weight: 600;
	}
	.summary {
		font-size: var(--text-note);
	}
	.summary.bad {
		color: var(--state-bad-ink);
		font-weight: 600;
	}
</style>
