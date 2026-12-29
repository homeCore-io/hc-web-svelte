<!--
	Make this screen a display (D7). Nothing is typed here: the screen shows a
	short code, an admin adds it from Settings → Displays on a device with a
	keyboard, and it becomes the display by itself. An admin signed in on this
	very screen can make it one directly. Pasting a key, the old way, is kept
	under "Other ways".
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import { session } from '#lib/me.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { household } from '#lib/household.svelte.js';
	import { displayPages } from '#lib/built.js';
	import { FIXED_PAGES } from '#lib/display.js';
	import { pluginUis } from '#lib/pluginUi/uis.svelte.js';
	import QrCode from '#lib/components/QrCode.svelte';
	import DisplayNew from '#lib/components/DisplayNew.svelte';
	import { becomeDisplay, leftOf, ranOut, spoken, type PairState } from '#lib/pairing.js';

	const person = $derived(session.me !== null && !session.isDisplay ? session.me : null);

	// ---- the code this screen shows, and how it stands ----
	let pair = $state<PairState>({ state: 'none' });
	/** Why no code could be had, or why asking how it stands failed. */
	let trouble = $state<string | null>(null);
	let starting = $state(true);
	let now = $state(Date.now());

	async function said(res: Response | null, fallback: string): Promise<PairState | null> {
		if (!res) {
			trouble = 'homeCore’s app is not answering. Still trying.';
			return null;
		}
		const body = (await res.json().catch(() => ({}))) as PairState;
		if (!res.ok) {
			trouble = body.error ?? fallback;
			return null;
		}
		trouble = null;
		return body;
	}

	/** A new code. */
	async function start() {
		starting = true;
		const got = await said(
			await fetch('/ui/display/pair', {
				method: 'POST',
				// Said as JSON: a POST with no type is taken for a form and refused.
				headers: { 'content-type': 'application/json' },
				body: '{}'
			}).catch(() => null),
			'Couldn’t get a code.'
		);
		starting = false;
		if (got) pair = got;
	}

	/** Take in an answer; approved means this screen is the display from now on. */
	function take(got: PairState) {
		pair = got.state === 'none' ? { state: 'expired' } : got;
		// A fresh start, as the display, once its name has been read.
		if (got.state === 'approved') setTimeout(() => (location.href = '/'), 1800);
	}
	async function check() {
		const got = await said(await fetch('/ui/display/pair').catch(() => null), 'Couldn’t check.');
		if (got) take(got);
	}

	onMount(() => {
		// A reload keeps the code it was showing, and hears an answer given
		// meanwhile; with neither, it asks for a code.
		void (async () => {
			const got = await said(await fetch('/ui/display/pair').catch(() => null), 'Couldn’t check.');
			if (got && got.state !== 'none' && got.state !== 'expired') {
				take(got);
				starting = false;
			} else await start();
		})();
		const tick = setInterval(() => {
			now = Date.now();
			if (pair.state === 'waiting' && ranOut(pair.expires_at, now)) pair = { state: 'expired' };
		}, 1000);
		const poll = setInterval(() => {
			if (pair.state === 'waiting') void check();
			// No code yet because the app didn't answer: keep trying, it is a wall tablet.
			else if (pair.state === 'none' && !starting) void start();
		}, 2500);
		return () => {
			clearInterval(tick);
			clearInterval(poll);
		};
	});

	const link = $derived(
		pair.code ? `${location.origin}/settings/displays?pair=${pair.code}` : undefined
	);

	// ---- an admin, signed in on this very screen ----
	let name = $state('');
	let pages = $state<string[]>(['home']);
	let making = $state(false);
	let makeTrouble = $state<string | null>(null);
	const choices = $derived([
		...FIXED_PAGES.map(({ key, label }) => ({ key, label })),
		...pluginUis.everywhere().map((p) => ({ key: `everywhere:${p.id}`, label: p.label })),
		...rooms.list.map((r) => ({ key: `room:${r.id}`, label: r.name })),
		...displayPages(household.doc).map((p) => ({ key: `page:${p.id}`, label: p.name }))
	]);
	async function useThis() {
		const yes = await ask({
			title: `Make this screen ${name.trim()}?`,
			body: `This signs ${person?.username ?? 'you'} out here. The screen then shows only the pages chosen, with no sign-in.`,
			go: 'Make it a display'
		});
		if (!yes) return;
		making = true;
		const done = await becomeDisplay(name.trim(), pages);
		making = false;
		if (done.ok) location.href = '/';
		else makeTrouble = done.error.replace(' Delete it below', ' Delete it in Settings, Displays');
	}

	// ---- other ways: the key an admin was shown ----
	let key = $state('');
	let keyTrouble = $state<string | null>(null);
	let busy = $state(false);
	async function enroll(e: SubmitEvent) {
		e.preventDefault();
		if (person) {
			const yes = await ask({
				title: 'Make this screen a display?',
				body: `This signs ${person.username} out here. The screen then shows only what the display is set to show.`,
				go: 'Make it a display'
			});
			if (!yes) return;
		}
		busy = true;
		const res = await fetch('/ui/display/enroll', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ key: key.trim() })
		}).catch(() => null);
		busy = false;
		if (res?.ok) {
			location.href = '/';
			return;
		}
		const body = (await res?.json().catch(() => ({}))) as { error?: string };
		keyTrouble = body.error ?? 'That didn’t work.';
	}
</script>

<svelte:head><title>Set up a display · homeCore</title></svelte:head>

<main>
	<div class="card">
		{#if pair.state === 'approved'}
			<div class="done" role="status">
				<span class="tick"><Check size={28} aria-hidden="true" /></span>
				<h1>This is now {pair.name || 'a display'}</h1>
				<p class="lead">Opening its pages</p>
			</div>
		{:else}
			<div class="pairing">
				<div class="words">
					<h1>Set up this display</h1>
					{#if session.isDisplay}
						<p class="hc-small">
							This screen is already a display. Adding it again replaces what it was.
							<a href="/">Back to its pages</a>
						</p>
					{/if}
					{#if pair.state === 'waiting' && pair.code}
						<p class="lead">
							On your phone or computer, open <strong>Settings</strong>, then
							<strong>Displays</strong>, in homeCore. This screen shows up there with this code.
						</p>
						<p class="code" aria-label={`Code ${pair.code.split('').join(' ')}`}>
							{spoken(pair.code)}
						</p>
						<p class="standing" role="status">
							<span class="hc-state tag on">Waiting for an admin</span>
							<span class="left">Good for {leftOf(pair.expires_at, now)}</span>
						</p>
					{:else if pair.state === 'refused'}
						<p class="lead" role="status">An admin said this screen isn’t theirs.</p>
						<button type="button" class="hc-btn go" onclick={start}>Get a new code</button>
					{:else if pair.state === 'expired'}
						<p class="lead" role="status">That code ran out. Codes are good for ten minutes.</p>
						<button type="button" class="hc-btn go" onclick={start}>Get a new code</button>
					{:else if starting}
						<p class="lead" role="status">Getting a code…</p>
					{:else}
						<button type="button" class="hc-btn go" onclick={start}>Get a code</button>
					{/if}
					{#if trouble}
						<div class="hc-notice bad" role="alert">
							<span class="hc-notice-text">{trouble}</span>
						</div>
					{/if}
				</div>
				{#if pair.state === 'waiting' && link}
					<div class="scan">
						<QrCode text={link} label="Scan to add this screen in Settings, Displays" />
						<span class="hc-small">Or scan with your phone</span>
					</div>
				{/if}
			</div>

			{#if session.isAdmin && person}
				<section class="own">
					<h2 class="hc-section-title">Or make it a display now</h2>
					<p class="hc-small">
						You are signed in here as {person.username}, an admin. Name it and choose its pages; you
						are signed out on this screen.
					</p>
					{#if makeTrouble}
						<div class="hc-notice bad" role="alert">
							<span class="hc-notice-text">{makeTrouble}</span>
						</div>
					{/if}
					<DisplayNew
						bind:name
						bind:pages
						{choices}
						busy={making}
						go="Make this screen a display"
						onsubmit={useThis}
					/>
				</section>
			{/if}

			<details class="other">
				<summary>Other ways</summary>
				<form onsubmit={enroll}>
					<p class="hc-small">
						An admin can make a key instead: Settings, Displays, Add a display, Other ways. Paste it
						here.
					</p>
					<label class="hc-field">
						<span class="hc-label">Display key</span>
						<input
							class="hc-input"
							bind:value={key}
							autocomplete="off"
							autocapitalize="none"
							spellcheck="false"
							placeholder="hc_sk_…"
							required
						/>
					</label>
					{#if keyTrouble !== null}
						<div class="hc-notice bad" role="alert">
							<span class="hc-notice-text">{keyTrouble}</span>
						</div>
					{/if}
					<button type="submit" class="hc-btn" disabled={busy}
						>{busy ? 'Checking' : 'Use this key'}</button
					>
				</form>
			</details>

			{#if person}
				<a class="away" href="/">Back to homeCore</a>
			{:else if !session.isDisplay}
				<a class="away" href="/login">Sign in as a person instead</a>
			{/if}
		{/if}
	</div>
</main>

<style>
	main {
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: var(--space-4);
	}
	.card {
		width: 100%;
		max-width: 760px;
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-8);
		border-radius: var(--r-l);
		background: var(--surface);
		border: 1px solid var(--card-line);
		box-shadow: var(--shadow);
	}
	h1 {
		margin: 0;
		font-size: var(--text-title);
		line-height: 34px;
		font-weight: 700;
	}
	.pairing {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: var(--space-8);
	}
	.words {
		flex: 1 1 300px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
	}
	.lead {
		margin: 0;
		color: var(--ink);
		font-size: var(--text-row);
		line-height: 22px;
	}
	.code {
		margin: 0;
		font-family: var(--font-num);
		/* style-guard: ok the one thing on the page read from across a room */
		font-size: clamp(40px, 12vw, 64px);
		line-height: 1.1;
		font-weight: 600;
		letter-spacing: 0.06em;
		white-space: nowrap;
	}
	.standing {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		margin: 0;
	}
	.left {
		color: var(--ink-muted);
		font-family: var(--font-num);
		font-size: var(--text-small);
	}
	.scan {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-2);
	}
	.done {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-6) 0;
		text-align: center;
	}
	.tick {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 56px;
		height: 56px;
		border-radius: 50%;
		background: var(--state-good-bg);
		color: var(--state-good-ink);
	}
	.own {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding-top: var(--space-5);
		border-top: 1px solid var(--card-line);
	}
	.own p {
		margin: 0;
	}
	.other {
		padding-top: var(--space-4);
		border-top: 1px solid var(--card-line);
	}
	.other summary {
		color: var(--accent);
		font-size: var(--text-note);
		font-weight: 600;
		cursor: pointer;
	}
	.other form {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		padding-top: var(--space-3);
	}
	.other .hc-field {
		align-self: stretch;
		max-width: 420px;
	}
	.other p {
		margin: 0;
	}
	.away {
		align-self: center;
		color: var(--accent);
		font-size: var(--text-note);
		font-weight: 600;
	}
	@media (max-width: 520px) {
		.card {
			padding: var(--space-5);
		}
	}
</style>
