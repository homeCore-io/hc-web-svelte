<!--
	The Catalog's UI extensions tab (13 U7 to U9): what the registry's signed
	index offers, by category, each with its versions; installing one checks
	its signature and checksum (the app's server does that). An admin can also
	add one from a file: it's read first, so the page can say what it holds and
	that nothing vouches for it, and only installed once they say so.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { session } from '#lib/me.svelte.js';
	import { wide } from '#lib/wide.svelte.js';
	import { compareVersions } from '#lib/plugins.js';
	import Puzzle from '@lucide/svelte/icons/puzzle';
	import { extensions, type Extension } from '#lib/extensions.svelte.js';
	import ExtensionPreview from './ExtensionPreview.svelte';

	interface Release {
		version: string;
		values: number;
		size?: number;
		preview?: { url: string; sha256: string };
	}
	interface CatalogExtension {
		id: string;
		name: string;
		description: string;
		category: string;
		versions: Release[];
		/** When this app can use none of its versions: the oldest app that can. */
		needs?: string;
	}

	const may = $derived(session.isAdmin || session.can('plugins:write'));
	let list = $state<CatalogExtension[] | null>(null);
	let failed = $state<string | null>(null);
	onMount(async () => {
		void extensions.load();
		const r = await fetch('/ui/extensions/catalog').catch(() => null);
		const body = (await r?.json().catch(() => null)) as {
			extensions?: CatalogExtension[];
			error?: string;
		} | null;
		if (!r?.ok || !body?.extensions) failed = body?.error ?? 'The catalog couldn’t be reached.';
		else list = body.extensions.sort((a, b) => a.name.localeCompare(b.name));
	});

	const catOf = (x: CatalogExtension) => x.category?.trim() || 'Other';
	let cat = $state('All');
	const cats = $derived(
		list?.length ? ['All', ...[...new Set(list.map(catOf))].sort((a, b) => a.localeCompare(b))] : []
	);
	const shown = $derived(list?.filter((x) => cat === 'All' || catOf(x) === cat) ?? []);
	let chosenId = $state<string | null>(null);
	const chosen = $derived(list?.find((x) => x.id === chosenId));
	/** The newest version an extension has, for its card. */
	const newest = (x: { versions: { version: string }[] }) =>
		x.versions
			.map((v) => v.version)
			.sort(compareVersions)
			.pop();
	const versions = $derived(
		chosen
			? chosen.versions
					.map((v) => v.version)
					.sort(compareVersions)
					.reverse()
			: []
	);
	let version = $state('');
	$effect(() => {
		version = versions[0] ?? '';
	});
	const have = (id: string) => extensions.list.find((x) => x.id === id);
	const size = (n?: number) =>
		n
			? n < 1024 * 1024
				? `${Math.round(n / 1024)} KB`
				: `${(n / 1024 / 1024).toFixed(1)} MB`
			: 'Not known';

	let busy = $state(false);
	let note = $state<string | null>(null);
	async function send(url: string, init: RequestInit) {
		busy = true;
		note = null;
		const r = await fetch(url, init).catch(() => null);
		busy = false;
		const body = (await r?.json().catch(() => null)) as {
			extension?: Extension;
			error?: string;
		} | null;
		if (!r?.ok || !body?.extension) {
			note = body?.error ?? 'It couldn’t be installed.';
			return undefined;
		}
		return body.extension;
	}
	async function install() {
		if (!chosen) return;
		note = `Downloading ${chosen.name} and checking its signature`;
		const x = await send('/ui/extensions/catalog', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ id: chosen.id, version })
		});
		if (!x) return;
		await extensions.load();
		note = `${x.name} ${x.version} is installed. Choose it in a look’s Drawings.`;
	}

	// ---- from a file ----
	let file = $state<File | null>(null);
	let held = $state<Extension | null>(null);
	let picker = $state<HTMLInputElement>();
	async function read(e: Event) {
		const f = (e.currentTarget as HTMLInputElement).files?.[0];
		held = null;
		if (!f) return;
		file = f;
		held = (await send('/ui/extensions/upload?check', { method: 'POST', body: f })) ?? null;
	}
	async function installFile() {
		if (!file) return;
		const x = await send('/ui/extensions/upload', { method: 'POST', body: file });
		if (!x) return;
		await extensions.load();
		file = null;
		held = null;
		if (picker) picker.value = '';
		note = `${x.name} ${x.version} is installed from a file. Choose it in a look’s Drawings.`;
	}
	const FAMILY: Record<string, string> = {
		lights: 'Lights',
		switches: 'Switches',
		scenes: 'Scenes',
		doors: 'Doors and locks',
		readings: 'Readings',
		watching: 'Watching',
		media: 'Players',
		climate: 'Thermostats'
	};
	const hasCode = $derived(!!held?.elements.some((e) => e.kind === 'code'));
</script>

{#if !may}
	<p class="quiet">Extensions are installed by those who may install plugins.</p>
{:else}
	<p class="quiet top">
		Drawings and cards the looks can choose. They never command anything. The app installs them;
		homeCore never sees them. <a href="/settings/extensions">Installed extensions</a>
	</p>

	{#if note}<div class="hc-notice note" role="status">
			<span class="hc-notice-text">{note}</span>
		</div>{/if}

	{#if failed}
		<div class="hc-notice bad" role="alert">
			<span class="hc-notice-text">The catalog: {failed}</span>
		</div>
	{:else if list === null}
		<p class="hc-small quiet" role="status">Reading the catalog</p>
	{:else if list.length === 0}
		<div class="hc-panel">
			<div class="hc-empty"><strong>No extensions yet</strong>The catalog has none to offer.</div>
		</div>
	{:else}
		{#if cats.length > 2}
			<div class="hc-toolbar cats">
				{#each cats as c (c)}
					<button
						type="button"
						class="hc-chip"
						class:on={cat === c}
						aria-pressed={cat === c}
						onclick={() => (cat = c)}>{c}</button
					>
				{/each}
			</div>
		{/if}
		{#if !chosen}
			<!-- Nothing chosen: the catalog as cards. Choosing one opens it beside the list. -->
			<ul class="grid">
				{#each shown as x (x.id)}
					{@const mine = have(x.id)}
					<li>
						<button type="button" class="hc-panel tile" onclick={() => (chosenId = x.id)}>
							<span class="top">
								<span class="hc-item-icon" aria-hidden="true"><Puzzle size={16} /></span>
								<strong>{x.name}</strong>
							</span>
							<span class="hc-small line">{x.description || catOf(x)}</span>
							<span class="foot">
								<span class="hc-small hc-num">{newest(x) ?? ''}</span>
								<span class="hc-small">{catOf(x)}</span>
								<span class="grow"></span>
								{#if mine}<span class="hc-state tag good">Installed</span>{:else if x.needs}<span
										class="hc-state tag">Needs app v{x.needs}</span
									>{:else}<span class="hc-btn small go">Install</span>{/if}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="backrow">
				<button type="button" class="hc-btn small quiet" onclick={() => (chosenId = null)}
					>All extensions</button
				>
			</p>
		{/if}
		<div class="split" class:one={!wide.current} hidden={!chosen}>
			{#if wide.current || !chosen}
				<ul class="hc-panel hc-list list">
					{#each shown as x (x.id)}
						{@const mine = have(x.id)}
						<li>
							<button
								type="button"
								class="hc-item"
								aria-current={chosen?.id === x.id ? 'true' : undefined}
								onclick={() => (chosenId = x.id)}
							>
								<span class="hc-item-body">
									{x.name}
									<span class="hc-small">{x.description || catOf(x)}</span>
								</span>
								{#if mine}<span class="hc-state tag good">Installed {mine.version}</span
									>{:else if x.needs}<span class="hc-state tag">Needs app v{x.needs}</span>{/if}
							</button>
						</li>
					{/each}
				</ul>
			{/if}
			{#if chosen}
				{@const mine = have(chosen.id)}
				{@const rel = chosen.versions.find((v) => v.version === version)}
				<section class="hc-panel card">
					<h2 class="hc-section-title">{chosen.name}</h2>
					{#if rel?.preview}
						{#key `${chosen.id}/${rel.version}`}
							<ExtensionPreview
								src={`/ui/extensions/catalog/preview/${encodeURIComponent(chosen.id)}/${encodeURIComponent(rel.version)}`}
								name={new URL(rel.preview.url).pathname}
								label={chosen.name}
							/>
						{/key}
					{/if}
					{#if chosen.description}<p>{chosen.description}</p>{/if}
					<dl class="hc-kv">
						<dt>Id</dt>
						<dd><code>{chosen.id}</code></dd>
						<dt>Category</dt>
						<dd>{catOf(chosen)}</dd>
						<dt>Size</dt>
						<dd>{size(rel?.size)}</dd>
					</dl>
					{#if versions.length}
						<label class="hc-field">
							<span class="hc-label">Version</span>
							<select class="hc-select" bind:value={version}
								>{#each versions as v, i (v)}<option value={v}
										>{v}{i === 0 ? ' (the latest)' : ''}</option
									>{/each}</select
							>
						</label>
					{:else}
						<p class="hc-small quiet">
							It needs app {chosen.needs ? `v${chosen.needs}` : 'a newer version'} or later; this is v{__APP_VERSION__}.
							Update the app first.
						</p>
					{/if}
					<p class="hc-small quiet">
						Downloads it from the hc-extensions releases, checks its signature and checksum, and
						adds its drawings to every look’s choices.
					</p>
					{#if mine && mine.version !== version}<p class="hc-small quiet">
							<strong>Installed: {mine.version}.</strong> Installing {version} replaces it.
						</p>{/if}
					<button
						type="button"
						class="hc-btn go"
						disabled={busy || !version || mine?.version === version}
						onclick={install}
						>{busy
							? 'Installing'
							: mine?.version === version
								? 'Installed'
								: mine
									? `Install ${version}`
									: `Install ${chosen.name}`}</button
					>
					{#if !wide.current}<button type="button" class="hc-btn" onclick={() => (chosenId = null)}
							>All extensions</button
						>{/if}
				</section>
			{/if}
		</div>
	{/if}

	<section class="hc-panel card file" aria-label="Add from a file">
		<h2 class="hc-section-title">Add from a file</h2>
		<p class="hc-small quiet">
			For one you made yourself, or one not in the catalog: a <code>.tar.zst</code>,
			<code>.tar.gz</code> or <code>.zip</code> with its <code>extension.json</code>.
		</p>
		<input
			type="file"
			id="extension-file"
			bind:this={picker}
			accept=".zst,.gz,.zip,application/zip"
			aria-label="An extension’s file"
			onchange={read}
		/>
		{#if held}
			<p><strong>{held.name}</strong> <span class="hc-small">version {held.version}</span></p>
			<ul class="holds">
				{#each held.elements as e (e.id)}
					<li>
						{e.label}, a drawing for {FAMILY[e.draws] ?? e.draws} ({e.kind === 'code'
							? 'code'
							: 'Rive'})
					</li>
				{/each}
			</ul>
			<p class="hc-notice warn">
				It isn’t from the homeCore catalog, so nothing vouches for it. Its drawings are shown to
				everyone who sees a look that uses them.{#if hasCode}
					Some of them are code: it runs in the browser of everyone who sees a look that uses it,
					with the same reach as the app itself.{/if}
			</p>
			<button type="button" class="hc-btn go" disabled={busy} onclick={installFile}
				>{have(held.id) ? `Replace ${held.name}` : 'Install anyway'}</button
			>
		{/if}
	</section>
{/if}

<style>
	.top {
		margin-bottom: var(--space-3);
	}
	.cats,
	.note {
		margin-bottom: var(--space-3);
	}
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
		gap: var(--space-4);
	}
	.tile {
		width: 100%;
		height: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-4);
		color: var(--ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.tile:hover {
		border-color: var(--line-strong);
	}
	.tile:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.tile .top {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-width: 0;
		font-size: var(--text-row);
	}
	.tile .line {
		flex: 1;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.tile .foot {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		margin-top: var(--space-1);
	}
	.tile .grow {
		flex: 1;
	}
	.backrow {
		margin: 0;
	}
	.split[hidden] {
		display: none;
	}
	.split {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
		gap: var(--space-4);
		align-items: start;
	}
	.split.one {
		grid-template-columns: minmax(0, 1fr);
	}
	.list {
		overflow: hidden;
	}
	.list li + li > .hc-item {
		border-top: 1px solid var(--card-line);
	}
	.list .hc-item {
		width: 100%;
		border-left: 0;
		border-right: 0;
		border-bottom: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.list .hc-item-body {
		display: flex;
		flex-direction: column;
	}
	.list .hc-item[aria-current='true'] {
		background: var(--nav-on);
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
	}
	.card .hc-btn {
		align-self: flex-start;
	}
	.card .hc-field {
		max-width: 320px;
	}
	.file {
		margin-top: var(--space-4);
	}
	.card > p,
	.quiet {
		margin: 0;
	}
	.holds {
		margin: 0;
		padding-left: var(--space-4);
		font-size: var(--text-body);
	}
	.warn {
		display: block;
	}
</style>
