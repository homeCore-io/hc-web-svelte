<!--
	A panel that opens under (or, near the bottom of the window, over) the
	field it belongs to: placed fixed, so a scrolling list or a card's
	overflow can't clip it, and moved when the page scrolls. Closes on a press
	outside the field and the panel, or on Escape. Works in a plugin's shadow
	root too: "outside" is judged on the event's composed path.
-->
<svelte:options css="injected" />

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		anchor,
		open = $bindable(false),
		label,
		onclose,
		children
	}: {
		/** The field: the panel lines up with it, and a press on it isn't "outside". */
		anchor: HTMLElement | undefined;
		open?: boolean;
		label: string;
		onclose?: () => void;
		children: Snippet;
	} = $props();

	let panel = $state<HTMLDivElement>();
	let top = $state(0);
	let left = $state(0);
	let above = $state(false);

	function place() {
		if (!anchor || !panel) return;
		const a = anchor.getBoundingClientRect();
		const h = panel.offsetHeight;
		const w = panel.offsetWidth;
		const room = window.innerHeight - a.bottom;
		above = room < h + 12 && a.top > room;
		top = above ? Math.max(8, a.top - h - 6) : a.bottom + 6;
		left = Math.min(Math.max(8, a.left), Math.max(8, window.innerWidth - w - 8));
	}

	function close() {
		open = false;
		onclose?.();
	}

	$effect(() => {
		if (!open) return;
		queueMicrotask(place);
		const outside = (e: PointerEvent) => {
			const path = e.composedPath();
			if (panel && path.includes(panel)) return;
			if (anchor && path.includes(anchor)) return;
			close();
		};
		const key = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.stopPropagation();
				close();
			}
		};
		const again = () => place();
		document.addEventListener('pointerdown', outside, true);
		document.addEventListener('keydown', key, true);
		window.addEventListener('scroll', again, true);
		window.addEventListener('resize', again);
		return () => {
			document.removeEventListener('pointerdown', outside, true);
			document.removeEventListener('keydown', key, true);
			window.removeEventListener('scroll', again, true);
			window.removeEventListener('resize', again);
		};
	});
</script>

{#if open}
	<div
		class="pop"
		class:above
		role="dialog"
		aria-label={label}
		bind:this={panel}
		style:top="{top}px"
		style:left="{left}px"
	>
		{@render children()}
	</div>
{/if}

<style>
	.pop {
		position: fixed;
		z-index: 1000;
		background: var(--surface);
		color: var(--ink);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		box-shadow:
			0 12px 32px rgb(0 0 0 / 0.22),
			0 2px 6px rgb(0 0 0 / 0.12);
		padding: 10px;
		font-family: var(--font, system-ui, sans-serif);
		font-size: var(--text-body);
		animation: in var(--quick, 150ms) ease-out;
	}
	.pop.above {
		animation-name: in-above;
	}
	@keyframes in {
		from {
			opacity: 0;
			transform: translateY(-4px);
		}
	}
	@keyframes in-above {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.pop {
			animation: none;
		}
	}
</style>
