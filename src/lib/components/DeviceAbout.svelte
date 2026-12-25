<!--
	About this device, for troubleshooting (plugin identity, "Display"): its
	id, with a copy button; the plugin instance it belongs to, linked to the
	plugin's page for those who may see plugins; the plugin's package and
	who published it; and the hub it came through. Names stay everywhere
	else; this is where the id is.
-->
<script lang="ts">
	import Copy from '@lucide/svelte/icons/copy';
	import Check from '@lucide/svelte/icons/check';
	import { aboutDevice } from '#lib/deviceId.js';
	import { devices } from '#lib/devices.svelte.js';
	import type { CoreDevice } from '#lib/devices.js';
	import { pluginLabel } from '#lib/inventory.js';
	import { loadPlugins } from '#lib/pluginAdmin.js';
	import type { PluginRecord } from '#lib/plugins.js';
	import { session } from '#lib/me.svelte.js';
	import { copyText } from '#lib/runtimes.js';

	let {
		device,
		hubHref
	}: {
		device: CoreDevice;
		/** Where the hub's name leads: its details, or its settings page. */
		hubHref: (id: string) => string;
	} = $props();

	const about = $derived(aboutDevice(device, devices.byId));
	const mayReadPlugins = $derived(session.isAdmin || session.can('plugins:read'));

	// Its plugin, for the package and publisher: read once per plugin, for those
	// who may, not on each report the device makes (`about` is new with each).
	const pluginId = $derived(about.pluginId);
	let plugin = $state<PluginRecord | null>(null);
	$effect(() => {
		plugin = null;
		const pid = pluginId;
		if (!pid || !mayReadPlugins) return;
		let gone = false;
		// The list, not the one plugin: only the list says who published it.
		void loadPlugins().then((r) => {
			if (r.ok && !gone) plugin = r.data.find((p) => p.plugin_id === pid) ?? null;
		});
		return () => (gone = true);
	});

	let copied = $state(false);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;
	async function copy() {
		copied = await copyText(about.id);
		clearTimeout(copyTimer);
		copyTimer = setTimeout(() => (copied = false), 2000);
	}
</script>

<dl class="about">
	<div>
		<dt>Device id</dt>
		<dd class="id">
			<code>{about.id}</code>
			<button
				type="button"
				class="copy"
				onclick={copy}
				aria-label={copied ? 'Copied' : 'Copy the device id'}
				title={copied ? 'Copied' : 'Copy'}
			>
				{#if copied}<Check size={16} aria-hidden="true" />{:else}<Copy
						size={16}
						aria-hidden="true"
					/>{/if}
			</button>
		</dd>
	</div>
	{#if about.instance}
		<div>
			<dt>Instance</dt>
			<dd>
				{#if about.pluginId && mayReadPlugins}<a
						href={`/settings/plugins/${encodeURIComponent(about.pluginId)}`}
						><code>{about.instance}</code></a
					>{:else}<code>{about.instance}</code>{/if}
			</dd>
		</div>
	{:else}
		<div>
			<dt>From</dt>
			<dd>{pluginLabel(device.plugin_id)}</dd>
		</div>
	{/if}
	{#if plugin}
		<div>
			<dt>Package</dt>
			<dd>
				{pluginLabel(plugin.plugin_id)}{#if plugin.version}&nbsp;<code>{plugin.version}</code>{/if}
			</dd>
		</div>
		{#if plugin.publisher_label}
			<div>
				<dt>Publisher</dt>
				<dd>{plugin.publisher_label}</dd>
			</div>
		{/if}
	{/if}
	{#if about.hub}
		<div>
			<dt>Hub</dt>
			<dd>
				{#if about.hub.name}<a href={hubHref(about.hub.id)}>{about.hub.name}</a><br />{/if}<code
					>{about.hub.id}</code
				>
			</dd>
		</div>
	{/if}
</dl>

<style>
	dl {
		margin: 0;
		display: flex;
		flex-direction: column;
	}
	dl div {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--line);
		font-size: var(--text-body);
	}
	dl div:last-child {
		border-bottom: none;
	}
	dt {
		flex: none;
		color: var(--ink-muted);
	}
	dd {
		margin: 0;
		min-width: 0;
		text-align: right;
		overflow-wrap: anywhere;
	}
	dd.id {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 6px;
	}
	code {
		font-family: var(--font-num);
		font-size: var(--text-note);
	}
	a {
		color: var(--accent);
		font-weight: 600;
	}
	.copy {
		flex: none;
		width: 32px;
		height: 32px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink-muted);
		cursor: pointer;
	}
	.copy:hover {
		color: var(--ink);
	}
</style>
