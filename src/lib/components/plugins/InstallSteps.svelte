<!--
	A plugin being installed on a runtime, step by step: what is done, what is
	downloading (with its bytes and the time left) and what is still to come.
	Fed from the placements list, which the page reads again every second.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { installSteps, type Placed } from '#lib/installProgress.js';

	let { name, runtime, placed }: { name: string; runtime: string; placed: Placed } = $props();
	const rows = $derived(installSteps(name, runtime, placed));
	const error = $derived(placed.progress?.error ?? undefined);
	const at = $derived(rows.findIndex((r) => r.state === 'now'));
</script>

<div class="steps" role="status" aria-live="polite" aria-label={`Installing ${name}`}>
	<div
		class="whole"
		role="progressbar"
		aria-label="Steps done"
		aria-valuemin="0"
		aria-valuemax={rows.length}
		aria-valuenow={Math.max(at, 0)}
	>
		<i style:width={`${((Math.max(at, 0) + (rows[at]?.fraction ?? 0.5)) / rows.length) * 100}%`}
		></i>
	</div>
	<ol>
		{#each rows as r (r.key)}
			<li class={r.state} aria-current={r.state === 'now' ? 'step' : undefined}>
				<span class="mark" aria-hidden="true">
					{#if r.state === 'done'}<Check
							size={14}
							strokeWidth={3}
						/>{:else if r.state === 'now'}<span class="spin"><LoaderCircle size={16} /></span>{/if}
				</span>
				<span class="text">
					<span class="label">{r.label}</span>
					{#if r.detail}<span class="detail">{r.detail}</span>{/if}
					{#if r.fraction !== undefined}
						<span
							class="bar"
							role="progressbar"
							aria-label={`${r.label} downloaded`}
							aria-valuemin="0"
							aria-valuemax="100"
							aria-valuenow={Math.round(r.fraction * 100)}
							><i style:width={`${r.fraction * 100}%`}></i></span
						>
					{/if}
				</span>
				<span class="said">{r.state === 'done' ? 'Done' : r.state === 'now' ? 'Now' : ''}</span>
			</li>
		{/each}
	</ol>
	{#if error}
		<p class="failed">
			<TriangleAlert size={18} aria-hidden="true" />
			<span><strong>The last try failed.</strong> {error}</span>
		</p>
	{/if}
</div>

<style>
	.steps {
		align-self: stretch;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--line);
		border-radius: 14px;
		background: var(--surface);
	}
	.whole,
	.bar {
		display: block;
		height: 6px;
		border-radius: 999px;
		background: var(--surface-2);
		overflow: hidden;
	}
	.whole i,
	.bar i {
		display: block;
		height: 100%;
		border-radius: 999px;
		background: var(--accent);
		transition: width 0.6s ease;
	}
	.bar {
		margin-top: 6px;
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}
	li {
		display: grid;
		grid-template-columns: 24px 1fr auto;
		gap: var(--space-2);
		align-items: start;
		padding: 7px 0;
		color: var(--muted);
	}
	li + li {
		border-top: 1px solid var(--line);
	}
	.mark {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		border: 2px solid var(--line-strong);
	}
	li.done .mark {
		border-color: var(--state-good);
		background: var(--state-good);
		color: var(--surface);
	}
	li.now .mark {
		border-color: transparent;
		color: var(--accent);
	}
	li.done,
	li.now {
		color: var(--ink);
	}
	.text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	li.now .label {
		font-weight: 700;
	}
	.detail {
		font-size: 13px;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.said {
		font-size: 12px;
		font-weight: 700;
		color: var(--muted);
	}
	li.now .said {
		color: var(--accent);
	}
	.spin {
		display: grid;
		animation: turn 1.1s linear infinite;
	}
	@keyframes turn {
		to {
			transform: rotate(360deg);
		}
	}
	.failed :global(svg) {
		flex: none;
	}
	.failed {
		display: flex;
		gap: var(--space-2);
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: 10px;
		background: var(--state-bad-bg);
		color: var(--state-bad-ink);
		overflow-wrap: anywhere;
	}
	@media (prefers-reduced-motion: reduce) {
		.spin {
			animation: none;
		}
		.whole i,
		.bar i {
			transition: none;
		}
	}
</style>
