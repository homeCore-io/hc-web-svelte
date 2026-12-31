<!--
	The in-page confirmation (08 §3), shown for whatever `ask` is asking. A
	modal <dialog>: focus stays in it, Escape is "no", and the page behind is
	still the page — no browser dialog.
-->
<script lang="ts">
	import { asking } from '#lib/confirm.svelte.js';
	import PluginIcon from '#lib/components/plugins/PluginIcon.svelte';

	let dialog = $state<HTMLDialogElement | null>(null);
	let typed = $state('');
	const q = $derived(asking.current);
	const ready = $derived(
		q?.typed === undefined || typed.trim().toLowerCase() === q.typed.toLowerCase()
	);

	$effect(() => {
		if (!dialog) return;
		if (q && !dialog.open) {
			typed = '';
			dialog.showModal();
		} else if (!q && dialog.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	role="alertdialog"
	aria-labelledby="confirm-title"
	oncancel={(e) => {
		e.preventDefault();
		asking.answer(false);
	}}
>
	{#if q}
		<form
			method="dialog"
			onsubmit={(e) => {
				e.preventDefault();
				if (ready) asking.answer(true);
			}}
		>
			{#if q.icon}
				<div class="about">
					<PluginIcon icon={q.icon} size={40} />
					<h2 id="confirm-title">{q.title}</h2>
				</div>
			{:else}
				<h2 id="confirm-title">{q.title}</h2>
			{/if}
			{#if q.body}<p>{q.body}</p>{/if}
			{#if q.lost?.length}
				<ul>
					{#each q.lost as line, i (i)}<li>{line}</li>{/each}
				</ul>
			{/if}
			{#each q.lists ?? [] as l, i (i)}
				<section class="list" aria-label={l.heading}>
					<h3>{l.heading}</h3>
					<ul>
						{#each l.items as item, j (j)}<li>{item}</li>{/each}
					</ul>
				</section>
			{/each}
			{#if q.typed !== undefined}
				<label class="typed">
					<span>Type <code>{q.typed}</code> to confirm</span>
					<input bind:value={typed} autocomplete="off" spellcheck="false" />
				</label>
			{/if}
			<div class="buttons">
				<button type="button" class="hc-btn large" onclick={() => asking.answer(false)}
					>{q.stay ?? 'Cancel'}</button
				>
				<!-- svelte-ignore a11y_autofocus -->
				<button
					type="submit"
					class="hc-btn go large"
					class:sure={q.danger}
					disabled={!ready}
					autofocus={q.typed === undefined && !q.danger}>{q.go}</button
				>
			</div>
		</form>
	{/if}
</dialog>

<style>
	dialog {
		width: min(480px, calc(100vw - 32px));
		margin: auto;
		padding: 0;
		border: 1px solid var(--card-line);
		border-radius: var(--radius-sheet);
		background: var(--sheet);
		color: var(--ink);
		box-shadow: var(--shadow);
	}
	dialog::backdrop {
		/* style-guard: ok ::backdrop has no tokens before Safari 17.4 */
		background: var(--scrim, rgb(0 0 0 / 0.45));
	}
	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-5);
	}
	h2 {
		margin: 0;
		font-size: var(--text-section);
		line-height: 1.3;
	}
	p,
	ul {
		margin: 0;
		line-height: 1.5;
	}
	ul {
		padding-left: 1.2em;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	h3 {
		margin: 0;
		font-size: var(--text-body);
		font-weight: 700;
	}
	/* A long list scrolls in its own box, so the buttons stay in view. */
	.list ul {
		max-height: 9.5em;
		overflow-y: auto;
		padding: 6px 10px 6px 1.6em;
		border: 1px solid var(--line);
		border-radius: var(--r-m);
		background: var(--bg);
		gap: 2px;
		font-size: var(--text-body);
	}
	.typed {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	code {
		font-family: var(--font-num);
	}
	input {
		height: 44px;
		padding: 0 var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--bg);
		color: var(--ink);
		font: inherit;
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
		margin-top: var(--space-1);
	}
	/* A destructive yes is filled red: it is the one button to think about. */
	.hc-btn.go.sure {
		border-color: var(--state-bad);
		background: var(--state-bad);
		color: var(--alert-ink);
	}
	.about {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.about h2 {
		min-width: 0;
	}
</style>
