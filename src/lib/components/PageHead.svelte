<!--
	The page frame (design 16): where you are, what this is and how it is, what
	to do, and its tabs — the same on every settings page and every plugin's
	page. The classes are the shared parts (parts.css), so a plugin's own
	screen can draw the same frame.
-->
<script lang="ts" module>
	export type StateKind = 'good' | 'on' | 'off' | 'bad' | 'info' | 'media';
	export interface PageTab {
		id: string;
		label: string;
		count?: number;
		/** A link's address; without one the tab calls `ontab`. */
		href?: string;
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		path = [],
		title,
		mark,
		state,
		facts,
		actions,
		tabs = [],
		tab,
		ontab
	}: {
		/** The pages above this one, nearest last. */
		path?: { label: string; href: string }[];
		title: string;
		/** A picture before the title: a plugin's icon. */
		mark?: Snippet;
		state?: { kind: StateKind; word: string };
		/** One line of facts under the title. */
		facts?: string;
		/** The buttons: one `go`, the rest plain or quiet. */
		actions?: Snippet;
		tabs?: PageTab[];
		tab?: string;
		ontab?: (id: string) => void;
	} = $props();
</script>

<header class="frame">
	<div class="hc-page-head">
		<div class="what">
			{#if path.length}
				<nav class="hc-small path" aria-label="Where this is">
					{#each path as step, i (step.href)}
						{#if i}<span aria-hidden="true">/</span>{/if}
						<a href={step.href}>{step.label}</a>
					{/each}
				</nav>
			{/if}
			<div class="hc-page-head-title">
				{#if mark}{@render mark()}{/if}
				<h1 class="hc-title">{title}</h1>
				{#if state}<span class="hc-state tag {state.kind}">{state.word}</span>{/if}
			</div>
			{#if facts}<p class="hc-page-head-facts">{facts}</p>{/if}
		</div>
		{#if actions}
			<div class="hc-page-head-actions">{@render actions()}</div>
		{/if}
	</div>
	{#if tabs.length}
		<div class="hc-tabs" data-scroll-x role="tablist">
			{#each tabs as t (t.id)}
				{#if t.href}
					<a
						class="hc-tab"
						class:on={t.id === tab}
						href={t.href}
						aria-current={t.id === tab ? 'page' : undefined}
					>
						{t.label}{#if t.count !== undefined}<span class="n">{t.count}</span>{/if}
					</a>
				{:else}
					<button
						class="hc-tab"
						class:on={t.id === tab}
						role="tab"
						aria-selected={t.id === tab}
						onclick={() => ontab?.(t.id)}
					>
						{t.label}{#if t.count !== undefined}<span class="n">{t.count}</span>{/if}
					</button>
				{/if}
			{/each}
		</div>
	{/if}
</header>

<style>
	.frame {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.what {
		min-width: 0;
	}
	.path {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-bottom: var(--space-1);
	}
	.path a {
		text-decoration: none;
	}
	.path a:hover {
		color: var(--ink);
	}
</style>
