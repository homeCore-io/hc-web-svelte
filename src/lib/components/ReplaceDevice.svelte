<!--
	Choosing another device for one that was removed from under automations:
	the house's devices by room. The caller does the change (`POST
	/automations/repoint`, or the draft in the editor) once one is chosen.
-->
<script lang="ts">
	import { devices } from '#lib/devices.svelte.js';
	import { displayName } from '#lib/devices.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { roomOf } from '#lib/summary.js';
	import { choicesFor } from '#lib/removedDevices.js';

	let {
		removed,
		busy = false,
		help = 'Every automation that used it will use the device you choose, and those turned off because it was removed are turned on again.',
		onpick,
		oncancel
	}: {
		/** The removed device's own id, without `DELETED:`. */
		removed: string;
		busy?: boolean;
		help?: string;
		onpick: (to: string) => void;
		oncancel: () => void;
	} = $props();

	let to = $state('');
	const groups = $derived(
		choicesFor(Object.values(devices.byId), (d) => roomOf(d, rooms.list)?.name, removed)
	);
</script>

<form
	class="replace"
	onsubmit={(e) => {
		e.preventDefault();
		if (to) onpick(to);
	}}
>
	<label>
		<span>Instead of the removed device <code>{removed}</code></span>
		<select bind:value={to}>
			<option value="" disabled>Choose a device…</option>
			{#each groups as g (g.room)}
				<optgroup label={g.room}>
					{#each g.devices as d (d.device_id)}<option value={d.device_id}>{displayName(d)}</option
						>{/each}
				</optgroup>
			{/each}
		</select>
	</label>
	{#if help}<p class="quiet">{help}</p>{/if}
	<div class="buttons">
		<button type="submit" class="go" disabled={!to || busy}>Use this device</button>
		<button type="button" onclick={oncancel}>Cancel</button>
	</div>
</form>

<style>
	.replace {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-3);
		border-top: 1px solid var(--card-line);
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--text-body);
	}
	code {
		font-family: var(--font-num);
		font-size: 0.92em;
		overflow-wrap: anywhere;
	}
	select {
		height: 40px;
		max-width: 100%;
		padding: 0 var(--space-2);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--bg);
		color: var(--ink);
		font: inherit;
	}
	.quiet {
		margin: 0;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.buttons {
		display: flex;
		gap: 6px;
	}
	button {
		height: 34px;
		padding: 0 14px;
		border-radius: 17px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-size: var(--text-note);
		font-weight: 600;
	}
	.go {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-ink);
	}
	.go:disabled {
		opacity: 0.4;
	}
</style>
