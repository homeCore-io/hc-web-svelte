<!--
	Naming a new display and choosing its pages: shared by a waiting screen in
	Settings → Displays, "Use this screen", and the tablet's own page. The
	order and the rest (look, rest, kiosk) are set afterwards, under Set up.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		name = $bindable(''),
		pages = $bindable<string[]>(['home']),
		choices,
		busy = false,
		go,
		onsubmit,
		children
	}: {
		name?: string;
		pages?: string[];
		choices: { key: string; label: string }[];
		busy?: boolean;
		/** The button's words. */
		go: string;
		onsubmit: () => void;
		/** More buttons, beside the first. */
		children?: Snippet;
	} = $props();

	function toggle(key: string) {
		pages = pages.includes(key) ? pages.filter((p) => p !== key) : [...pages, key];
	}
</script>

<form
	class="new"
	onsubmit={(e) => {
		e.preventDefault();
		onsubmit();
	}}
>
	<label class="hc-field">
		<span class="hc-label">Name</span>
		<input
			class="hc-input"
			bind:value={name}
			placeholder="Like Kitchen panel"
			maxlength="80"
			autocomplete="off"
		/>
	</label>
	<div class="hc-field">
		<span class="hc-label">Pages it shows</span>
		<div class="chips" role="group" aria-label="Pages it shows">
			{#each choices as c (c.key)}
				<button
					type="button"
					class="hc-chip"
					class:on={pages.includes(c.key)}
					aria-pressed={pages.includes(c.key)}
					onclick={() => toggle(c.key)}>{c.label}</button
				>
			{/each}
		</div>
		<span class="hc-small">Their order, its look and what it shows at rest are set afterwards.</span
		>
	</div>
	<div class="row">
		<button
			type="submit"
			class="hc-btn go"
			disabled={busy || name.trim() === '' || pages.length === 0}>{go}</button
		>
		{@render children?.()}
	</div>
</form>

<style>
	.new {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}
	.hc-input {
		max-width: 360px;
	}
	.chips,
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
</style>
