<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { session } from '#lib/me.svelte.js';
	import Mark from '#lib/components/Mark.svelte';

	let username = $state('');
	let password = $state('');
	let error = $state<string | null>(null);
	let busy = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = await session.signIn(username, password);
		busy = false;
		if (error === null) void goto('/');
	}
	// Someone already signed in (not a display) is told so, with the way home.
	const signedIn = $derived(session.me !== null && !session.isDisplay ? session.me : null);
	async function signOut() {
		busy = true;
		await session.signOut();
		busy = false;
	}
</script>

<svelte:head><title>Sign in · homeCore</title></svelte:head>

<main>
	<form onsubmit={submit}>
		<h1><Mark size={36} />homeCore</h1>
		{#if signedIn}
			{#if page.url.searchParams.get('signout') === 'failed'}
				<div class="hc-notice bad" role="alert">
					<span class="hc-notice-text"
						>Signing out didn’t work, so you are still signed in. Try again; if it keeps failing,
						the app’s server log says why.</span
					>
				</div>
			{/if}
			<p class="said" role="status">You’re signed in as <strong>{signedIn.username}</strong>.</p>
			<a class="hc-btn go large" href="/">Go to homeCore</a>
			<button type="button" class="hc-btn quiet" disabled={busy} onclick={signOut}
				>Sign out to sign in as someone else</button
			>
		{:else}
			{#if page.url.searchParams.get('changed')}
				<p class="said" role="status">Your password is changed. Sign in with the new one.</p>
			{/if}
			<label class="hc-field">
				<span class="hc-label">Username</span>
				<input
					class="hc-input"
					bind:value={username}
					autocomplete="username"
					autocapitalize="none"
					required
				/>
			</label>
			<label class="hc-field">
				<span class="hc-label">Password</span>
				<input
					class="hc-input"
					type="password"
					bind:value={password}
					autocomplete="current-password"
					required
				/>
			</label>
			{#if error !== null}<div class="hc-notice bad" role="alert">
					<span class="hc-notice-text">{error}</span>
				</div>{/if}
			<button type="submit" class="hc-btn go large" disabled={busy}
				>{busy ? 'Signing in' : 'Sign in'}</button
			>
			<a class="display" href="/display">Set this screen up as a display</a>
		{/if}
	</form>
</main>

<style>
	.said {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-body);
	}
	main {
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: var(--space-4);
	}
	form {
		width: 100%;
		max-width: 340px;
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: var(--space-6);
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--card-line);
		box-shadow: var(--shadow);
	}
	h1 {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin: 0 0 var(--space-2);
		font-size: 24px;
		font-weight: 700;
	}
	/* The sign-in fields are finger-sized everywhere, and 16 px so iOS doesn't zoom. */
	.hc-input {
		height: var(--target);
		font-size: 16px;
	}
	.display {
		text-align: center;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
</style>
