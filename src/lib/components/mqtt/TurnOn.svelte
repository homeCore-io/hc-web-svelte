<!--
	Turn an ecosystem on (Devices over MQTT, screen 4): what's ready, and the
	devices it would take in from what the broker carries now, before
	anything changes.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import { loadPreview, turnOn, typeLabel, type PreviewDevice } from '#lib/mqttDevices.js';

	let {
		file,
		label,
		description,
		brokerOpen,
		catalog,
		kept = false,
		close,
		done
	}: {
		file: string;
		label: string;
		description: string | null;
		/** Whether devices elsewhere can reach the broker. */
		brokerOpen: boolean | null;
		/** Whether the type catalog is there (it comes with the ecosystem if not). */
		catalog: boolean;
		/** One of yours, turned off: it comes back as it was, not copied. */
		kept?: boolean;
		close: () => void;
		done: (note: string) => void;
	} = $props();

	let dialog = $state<HTMLDialogElement>();
	let devices = $state<PreviewDevice[] | null>(null);
	let error = $state<string | null>(null);
	let busy = $state(false);
	/** Whether the click now ending began on the backdrop. */
	let downOnBackdrop = false;

	onMount(() => {
		dialog?.showModal();
		void loadPreview(file).then((r) => {
			if (r.ok) devices = r.data.devices;
			else error = r.error;
		});
	});

	async function go() {
		busy = true;
		const r = await turnOn(file);
		busy = false;
		if (!r.ok) return void (error = r.error);
		done(`${label} is on.`);
		dialog?.close();
	}
</script>

<dialog
	bind:this={dialog}
	aria-labelledby="turn-on-title"
	onclose={close}
	onpointerdown={(e) => (downOnBackdrop = e.target === dialog)}
	onclick={(e) => {
		if (e.target === dialog && downOnBackdrop && !busy) dialog?.close();
	}}
>
	<div class="box">
		<header>
			<h2 class="hc-section-title" id="turn-on-title">Turn on {label}?</h2>
			<p class="hc-small">
				{description ?? 'Its devices, taken in from MQTT.'}
				{kept
					? 'Its profile comes back as you left it.'
					: 'homeCore copies its profile into your profiles folder, where you can change it.'}
			</p>
		</header>

		<ul class="ready">
			<li class:bad={brokerOpen === false}>
				{#if brokerOpen === true}<Check size={18} aria-hidden="true" />{:else}<CircleAlert
						size={18}
						aria-hidden="true"
					/>{/if}
				{brokerOpen === true
					? 'The broker is open to the network'
					: brokerOpen === false
						? 'The broker is only on this machine: devices elsewhere can’t reach it yet'
						: 'Whether devices elsewhere can reach the broker isn’t known just now'}
			</li>
			<li>
				<Check size={18} aria-hidden="true" />
				{catalog ? 'The device types are there' : 'The device types come with it'}
			</li>
			<li><Check size={18} aria-hidden="true" /> It starts at once. Nothing restarts.</li>
		</ul>

		<section>
			<h3 class="hc-eyebrow">It will take in what the broker carries now</h3>
			{#if devices === null && !error}
				<p class="hc-small quiet">Looking</p>
			{:else if devices && devices.length === 0}
				<p class="hc-small quiet">
					Nothing yet: none of its devices has reported on the broker in the last 15 minutes. They
					appear when they do.
				</p>
			{:else if devices}
				<ul class="hc-list list">
					{#each devices as d (d.device_id)}
						<li class="hc-item">
							<span class="hc-item-body"
								><strong>{d.name ?? d.device_id}</strong><br /><code class="hc-small id"
									>{d.device_id}</code
								></span
							>
							{#if d.device_type}<span class="hc-state tag">{typeLabel(d.device_type)}</span
								>{:else}<span class="hc-state tag bad">Needs a type</span>{/if}
						</li>
					{/each}
				</ul>
				<p class="hc-small quiet">Rename them, and put them in rooms, afterwards.</p>
			{/if}
		</section>

		{#if error}<div class="hc-notice bad" role="alert">
				<span class="hc-notice-text">{error}</span>
			</div>{/if}

		<div class="actions">
			<button type="button" class="hc-btn" onclick={() => dialog?.close()}>Cancel</button>
			<button type="button" class="hc-btn go" disabled={busy} onclick={go}
				>{busy ? 'Turning on' : 'Turn on'}</button
			>
		</div>
	</div>
</dialog>

<style>
	dialog {
		width: min(560px, calc(100vw - 32px));
		max-height: calc(100dvh - 64px);
		padding: 0;
		border: 1px solid var(--line);
		border-radius: var(--r-l);
		background: var(--sheet);
		color: var(--ink);
	}
	dialog::backdrop {
		background: var(
			--scrim,
			rgb(0 0 0 / 0.45)
		); /* style-guard: ok ::backdrop has no tokens before Safari 17.4 */
	}
	.box {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: var(--space-5);
	}
	header p {
		margin: var(--space-2) 0 0;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-3);
	}
	.ready {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		font-size: var(--text-body);
	}
	.ready li {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.ready li :global(svg) {
		flex: none;
		color: var(--state-good-ink);
	}
	.ready li.bad,
	.ready li.bad :global(svg) {
		color: var(--state-bad-ink);
	}
	section {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	section h3 {
		margin: 0;
	}
	.list {
		border-radius: var(--r-m);
		background: var(--surface);
		border: 1px solid var(--line);
		overflow: hidden;
	}
	.id {
		font-family: var(--font-num);
		overflow-wrap: anywhere;
	}
	.quiet {
		margin: 0;
	}
</style>
