<!--
	One section of homecore.toml as rows (design 16): what a setting is on the
	left, its control on the right, and under the control what it was, its
	default with the way back to it, and anything wrong with it. The controls
	are the descriptor form's own (Control.svelte), as plugin settings use.
-->
<script lang="ts">
	import Control from '#lib/components/form/Control.svelte';
	import SourceTable from '#lib/components/form/SourceTable.svelte';
	import ImportField from '#lib/components/form/ImportField.svelte';
	import { describe, effective, fieldShown, linkTo, same, type Section } from '#lib/descriptor.js';
	import { fieldMatches, reach } from '#lib/config.js';
	import type { FormState } from '#lib/form.svelte.js';

	export interface PortNote {
		kind: 'good' | 'bad' | 'checking';
		text: string;
	}

	let {
		form,
		section,
		query = '',
		ports = {},
		address
	}: {
		form: FormState;
		section: Section;
		/** Only the settings that answer it, unless none in this section do. */
		query?: string;
		/** What homeCore says of a port setting, by key. */
		ports?: Record<string, PortNote>;
		/** Where the house is reached, shown under `server.port`. */
		address?: string;
	} = $props();

	const shown = $derived(section.fields.filter((f) => fieldShown(f, form.get)));
	const found = $derived(shown.filter((f) => fieldMatches(f, query)));
	// The section itself was what matched: show all of it.
	const fields = $derived(found.length > 0 ? found : shown);
	const hidden = $derived(
		section.fields.filter((f) => f.key !== undefined && !fieldShown(f, form.get)).length
	);
	const host = typeof location === 'undefined' ? '' : location.hostname;
	const idOf = (key: string) => `f-${key.replace(/[^a-z0-9_-]/gi, '-')}`;
	// Who can reach homeCore: three choices over the one listen address.
	const REACH = [
		{ id: 'local', name: 'This machine only', note: '127.0.0.1', value: '127.0.0.1' },
		{ id: 'all', name: 'The whole network', note: '0.0.0.0', value: '0.0.0.0' },
		{ id: 'one', name: 'One address', note: 'Choose which', value: null }
	] as const;
	// "One address" stays chosen while its box is still empty.
	let oneAddress = $state(false);
	const wideKind = (kind: string, render?: string) =>
		kind === 'table' ||
		kind === 'list' ||
		kind === 'map' ||
		render === 'choices' ||
		render === 'icons';
</script>

<div class="rows">
	{#each fields as f, i (f.key ?? `${f.kind}-${i}`)}
		{#if f.kind === 'note'}
			<p class="row note hc-small">{f.text ?? f.help}</p>
		{:else if f.kind === 'link'}
			<p class="row note">
				<a href={linkTo(f.href ?? '#', host, form.get)} target="_blank" rel="noreferrer"
					>{f.label ?? f.href}</a
				>
				{#if f.help}<span class="hc-small">{f.help}</span>{/if}
			</p>
		{:else if f.kind === 'import'}
			<div class="row wide">
				<div class="about">
					<span class="name">{f.label ?? 'Import'}</span>
					{#if f.help}<span class="hc-small">{f.help}</span>{/if}
				</div>
				<div class="control">
					<ImportField field={f} {form} pluginId={form.descriptor.plugin_id} />
				</div>
			</div>
		{:else if f.kind === 'table' && f.source?.kind === 'core_resource' && f.source.ref === 'devices'}
			<div class="row wide">
				<div class="about">
					<span class="name">{f.label ?? f.key}</span>
					{#if f.help}<span class="hc-small">{f.help}</span>{/if}
				</div>
				<div class="control">
					<SourceTable field={f} pluginId={form.descriptor.plugin_id} />
				</div>
			</div>
		{:else if f.key !== undefined}
			{@const key = f.key}
			{@const changed = !same(form.original[key], form.draft[key])}
			{@const problem = form.errors[key]}
			{@const port = ports[key]}
			{@const secret = f.secret || f.kind === 'secret'}
			{@const offDefault =
				f.default !== undefined && !same(effective(f, form.draft[key]), f.default)}
			<div
				class="row"
				class:wide={wideKind(f.kind, f.render) || (key === 'server.host' && !f.read_only)}
				class:changed
			>
				<div class="about">
					<label class="name" for={idOf(key)}>{f.label ?? key}</label>
					{#if f.help}<span class="hc-small">{f.help}</span>{/if}
					<code>{key}</code>
				</div>
				<div class="control">
					{#if key === 'server.host' && !f.read_only}
						{@const how = oneAddress ? 'one' : reach(effective(f, form.draft[key]))}
						<div class="reach" role="radiogroup" aria-label={f.label ?? 'Who can reach it'}>
							{#each REACH as r (r.id)}
								<button
									type="button"
									role="radio"
									aria-checked={how === r.id}
									class="hc-choice"
									class:on={how === r.id}
									onclick={() => {
										oneAddress = r.value === null;
										// One address: the box opens on what is set now, to type over.
										if (r.value !== null) form.set(key, r.value);
									}}
								>
									<strong>{r.name}</strong>
									<span class="hc-small">{r.note}</span>
								</button>
							{/each}
						</div>
					{/if}
					{#if key !== 'server.host' || f.read_only || oneAddress || reach(effective(f, form.draft[key])) === 'one'}
						<Control
							field={f}
							value={form.draft[key]}
							id={idOf(key)}
							invalid={problem !== undefined || port?.kind === 'bad'}
							onchange={(v) => form.set(key, v)}
							onfail={(p) => form.fail(key, p)}
							get={form.get}
						/>
					{/if}
					{#if problem}<span class="line bad" role="alert">{problem}</span>{/if}
					{#if port && !problem}
						<span class={`line ${port.kind}`} role={port.kind === 'bad' ? 'alert' : 'status'}
							>{port.text}</span
						>
					{/if}
					{#if key === 'server.port' && address}
						<span class="line"
							>Reached at <strong>{address}</strong>{changed
								? ' once homeCore has restarted.'
								: '.'}</span
						>
					{/if}
					{#if changed}
						<span class="line was">Was {describe(f, form.original[key])}</span>
					{/if}
					{#if f.default !== undefined && !secret && !f.read_only}
						<span class="line"
							>Default {describe(f, f.default)}
							{#if offDefault}
								<button
									type="button"
									class="back"
									onclick={() =>
										form.set(key, form.original[key] === undefined ? undefined : f.default)}
									>Put back</button
								>
							{/if}
						</span>
					{/if}
				</div>
			</div>
		{/if}
	{/each}
	{#if hidden > 0 && found.length === 0}
		<p class="row note hc-small">
			{hidden === 1 ? 'One more setting appears' : `${hidden} more settings appear`} when the ones above
			ask for {hidden === 1 ? 'it' : 'them'}.
		</p>
	{/if}
</div>

<style>
	.rows {
		display: flex;
		flex-direction: column;
		container-type: inline-size;
	}
	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		margin: 0;
		padding: var(--space-4);
		border-top: 1px solid var(--card-line);
	}
	.row:first-child {
		border-top: 0;
	}
	.row.changed {
		box-shadow: inset 3px 0 0 var(--accent);
	}
	@container (min-width: 620px) {
		.row:not(.wide):not(.note) {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			align-items: start;
			gap: var(--space-5);
		}
	}
	.about {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
	}
	.name {
		font-size: var(--text-row);
		font-weight: 600;
	}
	code {
		align-self: flex-start;
		font-family: var(--font-num);
		font-size: var(--text-label);
		color: var(--ink-3);
		overflow-wrap: anywhere;
	}
	.control {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
		min-width: 0;
	}
	.reach {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
		gap: var(--space-2);
		width: 100%;
	}
	.reach .hc-choice {
		cursor: pointer;
	}
	.line {
		font-size: var(--text-small);
		line-height: 16px;
		color: var(--ink-muted);
		overflow-wrap: anywhere;
	}
	.line strong {
		color: var(--ink);
		font-family: var(--font-num);
		font-weight: 500;
	}
	.line.bad {
		color: var(--state-bad-ink);
		font-weight: 600;
	}
	.line.good {
		color: var(--state-good-ink);
	}
	.line.was {
		color: var(--state-on-ink);
	}
	.back {
		margin-left: var(--space-2);
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
	.note {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.note a {
		color: var(--accent);
		font-weight: 600;
	}
</style>
