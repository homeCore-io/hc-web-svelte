<!--
	An install or update homeCore refused (409) because the package comes from
	another publisher than the plugin installed under its id: both named, and
	replacing the publisher offered as a step of its own, with what it keeps
	said first. Never done in passing. Or installed beside it, as a plugin of
	its own (`plugin.hue-2`), which takes nothing from the one there.
-->
<script lang="ts">
	import { ask } from '#lib/confirm.svelte.js';
	import { DOCS } from '#lib/docs.js';
	import { conflictText, replaceWarning, type PublisherConflict } from '#lib/pluginAdmin.js';

	let {
		conflict,
		name,
		busy = false,
		onreplace,
		onbeside,
		ondismiss
	}: {
		conflict: PublisherConflict;
		name: string;
		busy?: boolean;
		/** Repeat the install with `replace_publisher`. */
		onreplace: () => void;
		/**
		 * Install it as another plugin beside this one, with its own devices
		 * (core 0.3.2). Not offered where it can only run once.
		 */
		onbeside?: () => void;
		ondismiss: () => void;
	} = $props();

	async function replace() {
		const yes = await ask({
			title: `Replace ${name}’s publisher?`,
			body: replaceWarning(conflict, name),
			go: 'Replace publisher',
			danger: true
		});
		if (yes) onreplace();
	}
</script>

<div class="refused" role="alert">
	<p><strong>Not installed: it’s from another publisher.</strong> {conflictText(conflict, name)}</p>
	<p class="help">
		<a href={`${DOCS}/plugins/overview#who-published-it`} target="_blank" rel="noreferrer"
			>About publishers</a
		>
	</p>
	<div class="buttons">
		{#if onbeside}
			<button type="button" disabled={busy} onclick={onbeside}>Install beside it</button>
		{/if}
		<button type="button" class="danger" disabled={busy} onclick={replace}
			>Replace publisher…</button
		>
		<button type="button" disabled={busy} onclick={ondismiss}>Keep it as it is</button>
	</div>
</div>

<style>
	.refused {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: 12px 14px;
		border-radius: 12px;
		background: var(--alert-bg);
		border: 1px solid var(--alert-line);
		color: var(--ink);
	}
	p {
		margin: 0;
		line-height: 1.45;
	}
	strong {
		color: var(--alert);
	}
	.help {
		font-size: var(--text-note);
	}
	.help a {
		color: var(--accent);
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	button {
		height: 36px;
		padding: 0 14px;
		border-radius: 18px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-size: 14px;
		font-weight: 600;
	}
	.danger {
		border-color: var(--alert);
		color: var(--alert);
	}
</style>
