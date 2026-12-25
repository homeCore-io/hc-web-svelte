<!--
	A plugin's settings (A4): its own description of them, as the A0 form —
	only what you change is written, in place, comments and all — or its
	file. homeCore reads a plugin's file when the plugin starts: saving
	offers the restart.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { wide } from '#lib/wide.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { FormState } from '#lib/form.svelte.js';
	import { describe, valuesOf, writes } from '#lib/descriptor.js';
	import { maskSecrets } from '#lib/config.js';
	import { descriptorFromSchema } from '#lib/configSchema.js';
	import {
		loadConfig,
		loadDescriptor,
		loadSchema,
		saveConfig,
		type PluginConfig
	} from '#lib/pluginAdmin.js';
	import ListDetail from '#lib/components/admin/ListDetail.svelte';
	import SaveBar from '#lib/components/admin/SaveBar.svelte';
	import SectionForm from '#lib/components/form/SectionForm.svelte';

	// `running`: turned on. homeCore restarts a plugin it runs when its
	// settings file changes, so saving applies them. `runtime`: the plugin
	// runtime it runs in instead, which sends it the settings; whether they
	// apply at once is up to the plugin.
	let {
		pluginId,
		name,
		running,
		runtime
	}: { pluginId: string; name: string; running: boolean; runtime?: string } = $props();

	const form = new FormState();
	let config = $state<PluginConfig | null>(null);
	let hasForm = $state(false);
	let fromSchema = $state(false);
	let trouble = $state<string | null>(null);
	let saving = $state(false);
	let saved = $state(false);

	async function load() {
		const [c, d] = await Promise.all([loadConfig(pluginId), loadDescriptor(pluginId)]);
		if (!c.ok)
			// homeCore reads an installed plugin's file itself; one that keeps its
			// settings to itself can only say them while it runs, and homeCore
			// answers that it has no file (404) or can't reach it (503, 504). A
			// refusal or no answer at all is said as it is.
			return void (trouble =
				!running && (c.status === 404 || c.status === 503 || c.status === 504)
					? `${name} is turned off. Turn it on to see its settings.`
					: c.error);
		config = c.data;
		// Its own descriptor; failing that, a form made from its schema.
		let described = d.ok && d.data.descriptor?.sections?.length ? d.data.descriptor : null;
		fromSchema = false;
		if (!described) {
			const s = await loadSchema(pluginId);
			described = s.ok ? descriptorFromSchema(s.data.schema, pluginId) : null;
			fromSchema = !!described;
		}
		hasForm = !!described && !!c.data.config;
		if (hasForm && described) {
			form.descriptor = described;
			form.load(valuesOf(described, c.data.config));
		}
		trouble = c.data.config_error ? `The file doesn’t read as TOML: ${c.data.config_error}` : null;
	}
	onMount(load);

	let tab = $state<'form' | 'file'>('form');
	const shownTab = $derived(hasForm ? tab : 'file');

	// ---- the form ----
	const asked = $derived(page.url.searchParams.get('s'));
	const section = $derived(
		[...form.sections, ...form.tucked].find((s) => s.id === asked) ??
			(wide.current ? form.sections[0] : undefined)
	);
	const choose = (id: string) => {
		const u = new URL(page.url.href);
		u.searchParams.set('s', id);
		void goto(`${u.pathname}${u.search}`, { replace: wide.current, reset: !wide.current });
	};
	const plan = $derived(writes(form.changes));
	const blocked = $derived(
		plan.cannot.length
			? `${plan.cannot.map((c) => c.field.label ?? c.key).join(', ')} can’t be emptied here. Edit the file instead.`
			: form.blocked
				? 'Fix the settings marked in red first.'
				: null
	);
	const summary = $derived(
		form.changes.map((c) => `${c.field.label ?? c.key}: ${describe(c.field, c.now)}`).join(' · ')
	);

	async function save() {
		saving = true;
		let err: string | null = null;
		if (plan.patch) {
			const r = await saveConfig(pluginId, { patch: plan.patch });
			if (!r.ok) err = r.error;
		}
		for (const t of plan.tables) {
			if (err) break;
			const r = await saveConfig(pluginId, { array_of_tables: t });
			if (!r.ok) err = r.error;
		}
		saving = false;
		if (err) return void (trouble = err);
		saved = true;
		await load();
	}

	// ---- the file ----
	let editing = $state(false);
	let text = $state('');
	async function editFile() {
		const yes = await ask({
			title: `Edit ${name}’s file itself?`,
			body: 'homeCore checks nothing in it but that it’s TOML. Passwords stay hidden. Leave “__redacted__” as it is to keep one.',
			go: 'Edit the file'
		});
		if (!yes || !config?.raw) return;
		text = config.raw;
		editing = true;
	}
	async function saveFile() {
		saving = true;
		const now = await loadConfig(pluginId);
		if (now.ok && config && now.data.raw !== config.raw) {
			saving = false;
			return void (trouble = 'The file changed since you opened it. Copy your edits, then reload.');
		}
		const r = await saveConfig(pluginId, { raw: text });
		saving = false;
		if (!r.ok) return void (trouble = r.error);
		editing = false;
		saved = true;
		await load();
	}
</script>

{#if trouble}
	<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{trouble}</span></div>
{/if}
{#if saved}
	<div class="hc-notice" role="status">
		<span class="hc-notice-text"
			><strong>Saved.</strong>
			{#if runtime}Sent to {name} in {runtime}.{:else if running}homeCore restarts {name} to use them.{:else}{name}
				uses them when it's turned on.{/if}</span
		>
	</div>
{/if}

{#if config === null && !trouble}
	<p class="hc-small">Loading…</p>
{:else if config}
	{#if hasForm}
		<div class="hc-toolbar">
			<div class="hc-seg" role="group" aria-label="How to change the settings">
				<button type="button" aria-pressed={shownTab === 'form'} onclick={() => (tab = 'form')}
					>Form</button
				>
				<button type="button" aria-pressed={shownTab === 'file'} onclick={() => (tab = 'file')}
					>As a file</button
				>
			</div>
			<code class="path">{pluginId}.toml</code>
		</div>
	{/if}
	{#if shownTab === 'file'}
		<section class="hc-panel">
			<div class="hc-panel-head">
				<h2 class="hc-eyebrow">The file</h2>
				<span class="hc-small">Comments included. Passwords are hidden.</span>
			</div>
			<div class="hc-panel-body file">
				{#if config.format === 'remote'}
					<p class="hc-small">
						{name} runs elsewhere and keeps its own settings; it has no file here.
					</p>
				{:else if editing}
					<textarea
						class="hc-input"
						bind:value={text}
						spellcheck="false"
						aria-label={`${pluginId}.toml`}></textarea>
					<div class="buttons">
						<button type="button" class="hc-btn" onclick={() => (editing = false)}>Cancel</button>
						<button
							type="button"
							class="hc-btn go"
							disabled={saving || text === config.raw}
							onclick={saveFile}>{saving ? 'Saving' : 'Save the file'}</button
						>
					</div>
				{:else}
					<pre>{form.descriptor ? maskSecrets(config.raw ?? '', form.descriptor) : config.raw}</pre>
					{#if form.dirty}<p class="hc-small">
							Save or discard the form’s changes before editing the file.
						</p>
					{:else}<button type="button" class="hc-btn" onclick={editFile}>Edit the file</button>{/if}
				{/if}
			</div>
		</section>
	{:else}
		<ListDetail chosen={section !== undefined && asked !== null} label="Sections">
			{#snippet list()}
				{#if fromSchema}<p class="hc-small basic">
						{name} describes its settings only roughly, so this form is a plain one made from that. Anything
						it can’t show is in the file.
					</p>{/if}
				{@render sectionList(form.sections)}
				{#if form.tucked.length}
					<p class="hc-label also">Also</p>
					{@render sectionList(form.tucked)}
				{/if}
			{/snippet}
			{#snippet detail()}
				{#if section}
					<section class="hc-panel">
						<div class="hc-panel-head">
							<h2 class="hc-section-title">{section.title}</h2>
						</div>
						<div class="hc-panel-body">
							{#if section.help}<p class="hc-small help">{section.help}</p>{/if}
							<SectionForm {form} {section} />
						</div>
					</section>
				{/if}
			{/snippet}
		</ListDetail>
		{#if form.dirty}
			<SaveBar
				count={form.changes.length}
				{summary}
				{saving}
				{blocked}
				{save}
				discard={() => form.discard()}
				saveLabel="Save"
			/>
		{/if}
	{/if}
{/if}

{#snippet sectionList(list: typeof form.sections)}
	<ul class="hc-list sections">
		{#each list as s (s.id)}
			<li>
				<a
					class="hc-item"
					href={`?tab=settings&s=${encodeURIComponent(s.id)}`}
					aria-current={section?.id === s.id ? 'page' : undefined}
					onclick={(e) => {
						e.preventDefault();
						choose(s.id);
					}}
				>
					<span class="hc-item-body">{s.title}</span>
					{#if form.wrongIn(s)}<span class="hc-state bad">Problem</span>
					{:else if form.changedIn(s)}<span class="hc-state on">Changed</span>{/if}
					<ChevronRight size={16} aria-hidden="true" />
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

<style>
	.basic {
		margin: 0 0 var(--space-2);
	}
	.help {
		margin: 0 0 var(--space-3);
	}
	.path {
		font-family: var(--font-num);
		font-size: var(--text-small);
		color: var(--ink-muted);
		overflow-wrap: anywhere;
	}
	.sections {
		border: 1px solid var(--card-line);
		border-radius: var(--r-m);
		background: var(--surface);
		overflow: hidden;
	}
	.sections li + li {
		border-top: 1px solid var(--card-line);
	}
	.sections a {
		color: var(--ink);
		text-decoration: none;
	}
	.sections a:hover {
		background: var(--surface-2);
	}
	.sections a[aria-current='page'] {
		background: var(--nav-on);
		font-weight: 700;
	}
	.sections :global(svg) {
		flex: none;
		color: var(--ink-muted);
	}
	.also {
		display: block;
		margin: var(--space-4) 0 var(--space-2);
	}
	.file {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		align-items: flex-start;
	}
	pre,
	textarea {
		width: 100%;
		box-sizing: border-box;
		margin: 0;
		font-family: var(--font-num);
		font-size: var(--text-small);
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		color: var(--ink);
	}
	pre {
		padding: var(--space-3);
		border-radius: var(--r-m);
		background: var(--surface-2);
		border: 1px solid var(--card-line);
	}
	textarea {
		min-height: 420px;
		height: auto;
		padding: var(--space-3);
	}
	.buttons {
		display: flex;
		gap: var(--space-2);
	}
</style>
