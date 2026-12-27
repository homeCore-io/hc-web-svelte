<!--
	An event's still (cameras.ts): the picture the plugin took as it began,
	from its files, 16:9. The plugin keeps only its newest few per camera, so
	an older event's may be gone: then it says so, without asking for it.

	The tile is never blank: until the still arrives, and when there is none,
	it draws what was seen (a person, a vehicle…) with a line that says which
	it is: loading, not taken, no longer kept, or couldn't be loaded.

	A still is a full-size picture, so it is asked for only once it comes
	near the screen, a few at a time for the whole page (queue.ts), and let
	go of if the page is left first.
-->
<script module lang="ts">
	import { Queue, isAbort } from './queue.js';

	/** Stills asked for at once, for every tile on the page together. */
	const loading = new Queue(3);
</script>

<script lang="ts">
	import { fileUrl } from './cameras.js';
	import { camEvents } from './camEvents.svelte.js';
	import User from '@lucide/svelte/icons/user';
	import Car from '@lucide/svelte/icons/car';
	import PawPrint from '@lucide/svelte/icons/paw-print';
	import Package from '@lucide/svelte/icons/package';
	import Activity from '@lucide/svelte/icons/activity';

	let {
		plugin,
		path,
		cam,
		kind = ''
	}: {
		plugin: string | undefined;
		path: string | undefined;
		cam: string;
		kind?: string;
	} = $props();

	const MARK = { person: User, vehicle: Car, animal: PawPrint, package: Package } as const;
	const Mark = $derived(MARK[kind as keyof typeof MARK] ?? Activity);

	const src = $derived(path ? fileUrl(plugin, path) : undefined);
	const kept = $derived(path ? camEvents.kept(cam, path) : false);
	let gone = $state<string | undefined>(undefined);
	// Why it is gone: the plugin no longer has it, or it could not be fetched or drawn.
	let failed = $state(false);
	let shown = $state<{ src: string; url: string } | undefined>(undefined);

	let box = $state<HTMLElement>();
	let near = $state(false);
	$effect(() => {
		if (!box) return;
		const io = new IntersectionObserver((es) => (near = !!es[es.length - 1]?.isIntersecting), {
			rootMargin: '200px'
		});
		io.observe(box);
		return () => io.disconnect();
	});

	$effect(() => {
		const want = src;
		const p = path;
		if (!want || !p || !kept || !near || gone === want || shown?.src === want) return;
		const stop = new AbortController();
		loading
			.run(async () => {
				const res = await fetch(want, { signal: stop.signal });
				if (!res.ok) {
					if (res.status === 404) camEvents.lost(cam, p);
					failed = res.status !== 404;
					gone = want;
					return;
				}
				const url = URL.createObjectURL(await res.blob());
				if (stop.signal.aborted) return URL.revokeObjectURL(url);
				if (shown) URL.revokeObjectURL(shown.url);
				shown = { src: want, url };
			}, stop.signal)
			.catch((e) => {
				if (isAbort(e)) return;
				failed = true;
				gone = want;
			});
		return () => stop.abort();
	});
	// The picture let go of with the tile.
	$effect(() => () => {
		if (shown) URL.revokeObjectURL(shown.url);
	});
</script>

<span class="shot" bind:this={box}>
	{#if src && kept && gone !== src && shown?.src === src}
		<!-- A picture that will not draw says so, like one that would not load. -->
		<img
			src={shown.url}
			alt=""
			decoding="async"
			onerror={() => {
				failed = true;
				gone = src;
			}}
		/>
	{:else}
		<span class="none" class:bad={!!src && gone === src && failed}>
			<Mark size={22} aria-hidden="true" />
			<small
				>{!src
					? 'No still taken'
					: gone === src && failed
						? 'Couldn’t load the still'
						: !kept || gone === src
							? 'Still no longer kept'
							: 'Loading the still'}</small
			>
		</span>
	{/if}
</span>

<style>
	.shot {
		position: relative;
		display: grid;
		place-items: center;
		width: 100%;
		aspect-ratio: 16 / 9;
		background: #05060a;
		overflow: hidden;
	}
	img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	/* style-guard: ok the tile is a dark frame in every look, like the picture it stands in for */
	.none {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-1);
		padding: var(--space-1);
		text-align: center;
		color: #9aa3b2;
	}
	.none.bad {
		color: var(--alert);
	}
	small {
		font-size: var(--text-small);
		line-height: 1.2;
	}
</style>
