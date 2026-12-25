<!--
	A profile itself (Devices over MQTT, screen 6): its text, checked as it is
	typed (a profile that doesn't load says where), tried on a message before
	it is saved, and saved only when it loads. `new` opens a draft from Add an
	ecosystem. Saving applies at once.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { beforeNavigate, goto } from '$app/navigation';
	import Download from '@lucide/svelte/icons/download';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { draft } from '#lib/mqttDraft.svelte.js';
	import EcoTabs from '#lib/components/mqtt/EcoTabs.svelte';
	import {
		deleteFile,
		takeShipped,
		ecosystemName,
		loadFile,
		loadOverview,
		saveFile,
		slug,
		tryMessage,
		type HeardTopic,
		type ProfileStatus,
		type TryResult
	} from '#lib/mqttDevices.js';

	const param = $derived(page.params.file ?? '');
	const isNew = $derived(param === 'new');

	let file = $state('');
	/** Whether the file (or the draft) is in: an empty text is still one. */
	let loaded = $state(false);
	let text = $state('');
	let saved = $state('');
	let on = $state(false);
	let status = $state<ProfileStatus | null>(null);
	let failed = $state<string | null>(null);
	let note = $state<string | null>(null);
	let busy = $state(false);
	let heard = $state<HeardTopic[]>([]);
	/** homeCore's profile of this name, to compare a copy with. */
	let shippedText = $state<string | null>(null);
	let comparing = $state(false);

	let topic = $state('');
	let payload = $state('');
	/** Why the text doesn't load; null when it does, or isn't known yet. */
	let problem = $state<string | null>(null);
	/** Why it couldn't be checked: homeCore didn't answer, and so on. */
	let unchecked = $state<string | null>(null);
	let result = $state<TryResult | null>(null);

	const name = $derived(status?.name ?? null);
	$effect(() => heading.show(null, { href: '/settings/mqtt', label: 'Devices over MQTT' }));
	const title = $derived(
		isNew
			? 'New ecosystem'
			: name && on
				? ecosystemName(name)
				: name
					? `${ecosystemName(name)} profile`
					: file || 'Profile'
	);
	const pageState = $derived(
		!loaded || isNew
			? undefined
			: problem
				? { kind: 'bad' as const, word: 'Doesn’t load' }
				: on
					? { kind: 'good' as const, word: 'On' }
					: { kind: 'off' as const, word: 'Off' }
	);
	onMount(() => {
		void (async () => {
			if (isNew) {
				if (!draft.text) return void goto('/settings/mqtt');
				file = draft.file;
				text = draft.text;
				saved = '';
				loaded = true;
			} else {
				const r = await loadFile(param);
				if (!r.ok) return void (failed = r.error);
				file = r.data.file;
				text = r.data.text;
				saved = r.data.text;
				on = r.data.on;
				status = r.data.status;
				shippedText = r.data.shipped_text ?? null;
				loaded = true;
			}
			const o = await loadOverview();
			if (o.ok) {
				heard = o.data.heard;
				if (heard[0] && !topic) {
					topic = heard[0].topic;
					payload = heard[0].last_payload;
				}
			}
		})();
	});

	// Check the text, and try it on the message, a moment after each change.
	// Only the latest check's answer counts: an earlier one can come back
	// after it. Only a 400 says the text doesn't load; homeCore not answering
	// says nothing about the text, and doesn't stop it being saved.
	let checks = 0;
	$effect(() => {
		const t = text;
		const tp = topic;
		const pl = payload;
		const n = ++checks;
		if (!t.trim()) {
			problem = loaded ? 'It is empty.' : null;
			unchecked = null;
			result = null;
			return;
		}
		const timer = setTimeout(async () => {
			const r = await tryMessage(t, tp, pl);
			if (n !== checks) return;
			if (r.ok) {
				problem = unchecked = null;
				result = r.data;
			} else if (r.status === 400) {
				problem = r.error;
				unchecked = null;
				result = null;
			} else {
				problem = null;
				unchecked = r.error;
				result = null;
			}
		}, 500);
		return () => clearTimeout(timer);
	});

	const changed = $derived(text !== saved);
	const lines = $derived(text.split('\n').length);
	const facts = $derived(
		!loaded
			? undefined
			: isNew
				? 'A profile says which topics are devices and how to read them. It is saved only when it loads.'
				: `${status?.shipped ? 'Comes with homeCore, your copy' : 'Yours'} · ${file}${changed ? ' · changes not saved' : ''}`
	);

	// Leaving with changes not saved asks first. Closing the tab: the browser
	// asks; a page can't word it.
	let leaving = false;
	beforeNavigate((nav) => {
		if (leaving || !loaded || !changed || nav.to === null) return;
		nav.cancel();
		if (nav.type === 'leave') return;
		const to = nav.to.url;
		void ask({
			title: 'Leave without saving?',
			body: isNew
				? 'This ecosystem isn’t saved yet; leaving drops it.'
				: 'Your changes to this profile aren’t saved; leaving drops them.',
			go: 'Leave',
			danger: true
		}).then((yes) => {
			if (!yes) return;
			leaving = true;
			void goto(`${to.pathname}${to.search}${to.hash}`);
		});
	});

	async function save() {
		const target = isNew ? `${slug(file.replace(/\.toml$/, ''))}.toml` : file;
		// A new ecosystem never takes the place of a file already there, on or
		// off: saving would replace it, with the devices it names.
		if (isNew) {
			const there = await loadFile(target);
			if (there.ok)
				return void (note = `There is already a ${target}${there.data.on ? '' : ' (off)'}. Give this one another file name, or open that one.`);
		}
		// What was sent is what is saved: typing goes on while it saves.
		const sent = text;
		busy = true;
		const r = await saveFile(target, sent);
		busy = false;
		if (!r.ok) return void (note = r.error);
		saved = sent;
		note = isNew
			? 'Saved and on.'
			: on
				? 'Saved. It applies now.'
				: 'Saved. It’s off; turn it on to use it.';
		// What it is now: on, its name, as homeCore read it back.
		const back = await loadFile(target);
		if (back.ok) {
			file = back.data.file;
			on = back.data.on;
			shippedText = back.data.shipped_text ?? null;
			status = back.data.status;
		}
		if (isNew) {
			draft.text = '';
			leaving = true;
			void goto(`/settings/mqtt/files/${encodeURIComponent(target)}`, { replace: true });
		}
	}

	async function takeTheirs() {
		const yes = await ask({
			title: `Take homeCore's ${file}?`,
			body: 'Your copy is replaced with the one this homeCore ships. The devices it names keep their types and names; any other change made to it goes.',
			go: 'Take homeCore\u2019s'
		});
		if (!yes) return;
		busy = true;
		const r = await takeShipped(file);
		busy = false;
		if (!r.ok) return void (note = r.error);
		const back = await loadFile(file);
		if (back.ok) {
			text = back.data.text;
			saved = back.data.text;
			status = back.data.status;
			shippedText = back.data.shipped_text ?? null;
		}
		comparing = false;
		note = 'Now homeCore\u2019s, with your devices. It applies now.';
	}

	async function remove() {
		const yes = await ask({
			title: `Delete ${file}?`,
			body: 'Its devices stay, and stop being updated. A shipped profile can be turned on again from the list; one of your own is gone.',
			go: 'Delete',
			danger: true,
			typed: status?.shipped ? undefined : 'delete'
		});
		if (!yes) return;
		const r = await deleteFile(file);
		if (!r.ok) return void (note = r.error);
		void goto('/settings/mqtt');
	}

	function download() {
		const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
		const a = document.createElement('a');
		a.href = url;
		a.download = isNew ? `${slug(file.replace(/\.toml$/, ''))}.toml` : file;
		document.body.append(a);
		a.click();
		a.remove();
		// Safari starts a download a moment after the click: a link revoked now saves nothing.
		setTimeout(() => URL.revokeObjectURL(url), 10_000);
	}

	function useHeard(t: string) {
		const h = heard.find((x) => x.topic === t);
		topic = t;
		payload = h?.last_payload ?? '';
	}
</script>

{#if !session.isAdmin}
	<p class="quiet">Devices over MQTT are for the house’s admins.</p>
{:else}
	<SettingsPage {title} state={pageState} {facts}>
		{#snippet actions()}
			{#if loaded}
				<button type="button" class="hc-btn" onclick={download}
					><Download size={15} aria-hidden="true" />Download</button
				>
				{#if !isNew}<button
						type="button"
						class="hc-btn"
						disabled={!changed}
						onclick={() => (text = saved)}>Discard changes</button
					>{/if}
				<button
					type="button"
					class="hc-btn go"
					disabled={busy || !!problem || (!changed && !isNew)}
					onclick={save}>{busy ? 'Saving' : 'Save'}</button
				>
			{/if}
		{/snippet}
		{#if failed}
			<div class="hc-notice bad" role="alert">
				<CircleAlert size={18} aria-hidden="true" /><span class="hc-notice-text">{failed}</span>
				<a class="hc-btn small" href="/settings/mqtt">All ecosystems</a>
			</div>
		{:else if !loaded}
			<p class="quiet" role="status">Loading…</p>
		{:else}
			{#if name && on}<EcoTabs {name} {file} current="profile" />{/if}
			{#if isNew}
				<label class="hc-field filename"
					><span class="hc-label">File, in the profiles folder</span>
					<input type="text" class="hc-input mono" bind:value={file} /></label
				>
			{/if}

			{#if status?.differs_from_shipped && shippedText && !isNew}
				<div class="hc-notice">
					<TriangleAlert size={18} aria-hidden="true" />
					<span class="hc-notice-text"
						>Your copy differs from the one this homeCore ships
						<span class="hc-small"
							>Apart from the devices it names: homeCore’s may have been fixed since it was copied,
							or it was changed here.</span
						></span
					>
					<button type="button" class="hc-btn small" onclick={() => (comparing = !comparing)}
						>{comparing ? 'Try it' : 'Compare'}</button
					>
					<button type="button" class="hc-btn small" disabled={busy} onclick={takeTheirs}
						>Take homeCore’s, keeping your devices</button
					>
				</div>
			{/if}
			{#if problem}
				<div class="hc-notice bad" role="alert">
					<CircleAlert size={18} aria-hidden="true" />
					<span class="hc-notice-text"
						>It doesn’t load
						<span class="mono why">{problem}</span></span
					>
				</div>
			{/if}
			{#if unchecked}
				<div class="hc-notice" role="status">
					<TriangleAlert size={18} aria-hidden="true" /><span class="hc-notice-text"
						>It couldn’t be checked just now: {unchecked}</span
					>
				</div>
			{/if}
			{#if note}
				<div class="hc-notice" role="status"><span class="hc-notice-text">{note}</span></div>
			{/if}

			<div class="work">
				<div class="editor">
					<pre class="gutter" aria-hidden="true">{Array.from(
							{ length: lines },
							(_, i) => i + 1
						).join('\n')}</pre>
					<textarea
						bind:value={text}
						spellcheck="false"
						aria-label="The profile"
						rows={Math.max(18, lines + 1)}></textarea>
				</div>

				{#if comparing && shippedText}
					<section class="hc-panel side" aria-labelledby="theirs-h">
						<div class="hc-panel-head"><h2 id="theirs-h" class="hc-eyebrow">homeCore’s</h2></div>
						<pre class="hc-panel-body mono theirs">{shippedText}</pre>
					</section>
				{:else}
					<section class="hc-panel side" aria-labelledby="try-h">
						<div class="hc-panel-head">
							<h2 id="try-h" class="hc-eyebrow">Try it on a message</h2>
						</div>
						<div class="hc-panel-body try">
							{#if heard.length > 0}
								<label class="hc-field"
									><span class="hc-label">A topic it heard</span>
									<select
										class="hc-select"
										value={topic}
										onchange={(e) => useHeard(e.currentTarget.value)}
									>
										{#each heard as h (h.topic)}<option value={h.topic}>{h.topic}</option>{/each}
										{#if !heard.some((h) => h.topic === topic)}<option value={topic}
												>{topic || 'One of your own'}</option
											>{/if}
									</select>
								</label>
							{/if}
							<label class="hc-field"
								><span class="hc-label">A topic</span><input
									type="text"
									class="hc-input mono"
									bind:value={topic}
								/></label
							>
							<label class="hc-field"
								><span class="hc-label">Its message</span><textarea
									class="mono message"
									rows="3"
									bind:value={payload}></textarea></label
							>
							<div class="out" aria-live="polite">
								<p class="hc-eyebrow">homeCore would make</p>
								{#if problem}
									<p class="quiet">Nothing until the profile loads.</p>
								{:else if !result}
									<p class="quiet">Checking…</p>
								{:else if result.kind === 'state'}
									<p>
										<span class="mono">{result.device_id}</span>{#if result.device_type}, a {result.device_type.replace(
												/_/g,
												' '
											)}{:else}, with no type (no controls){/if}{#if result.name}
											called “{result.name}”{/if}
									</p>
									<pre class="mono state">{JSON.stringify(result.state, null, 1)}</pre>
									{#if result.partial}<p class="quiet">Merged into what it already reports.</p>{/if}
								{:else if result.kind === 'availability'}
									<p>
										<span class="mono">{result.device_id}</span>
										<span
											class="hc-state"
											class:good={result.available}
											class:bad={!result.available}>{result.available ? 'Online' : 'Offline'}</span
										>
									</p>
								{:else if result.kind === 'no_match'}
									<p class="quiet">Nothing: no topic in the profile matches this one.</p>
								{:else}
									<div class="hc-notice bad" role="alert">
										<span class="hc-notice-text">{result.error}</span>
									</div>
								{/if}
							</div>
						</div>
					</section>
				{/if}
			</div>

			<div class="foot">
				<span class="hc-small"
					>Saving checks it first, and applies it at once. Nothing restarts.</span
				>
				{#if !isNew}<button type="button" class="hc-btn danger" onclick={remove}>Delete</button
					>{/if}
			</div>
		{/if}
	</SettingsPage>
{/if}

<style>
	.quiet {
		margin: 0;
		font-size: var(--text-note);
		color: var(--ink-muted);
	}
	.hc-notice-text .hc-small,
	.why {
		display: block;
		font-weight: 500;
	}
	.why {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		color: var(--ink);
	}
	.filename {
		max-width: 420px;
	}
	.mono {
		font-family: var(--font-num);
		font-size: var(--text-note);
	}
	.work {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
		align-items: flex-start;
	}
	.editor {
		flex: 999 1 480px;
		min-width: 0;
		display: flex;
		border-radius: var(--r-l);
		border: 1px solid var(--line);
		background: var(--surface-2);
		overflow: auto;
	}
	.editor:focus-within {
		border-color: var(--accent);
	}
	.gutter {
		margin: 0;
		padding: 14px 10px 14px 14px;
		color: var(--ink-3);
		text-align: right;
		user-select: none;
		font-family: var(--font-num);
		font-size: var(--text-note);
		line-height: 20px;
	}
	.editor textarea {
		flex: 1;
		min-width: 0;
		padding: 14px 14px 14px 4px;
		border: none;
		outline: none;
		resize: none;
		background: transparent;
		color: var(--ink);
		font-family: var(--font-num);
		font-size: var(--text-note);
		line-height: 20px;
		white-space: pre;
		overflow-x: auto;
		overflow-y: hidden;
	}
	.side {
		flex: 1 1 300px;
		min-width: 0;
	}
	.theirs {
		margin: 0;
		max-height: 640px;
		overflow: auto;
		white-space: pre;
		line-height: 20px;
	}
	.try {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.message {
		box-sizing: border-box;
		width: 100%;
		padding: 8px var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line-strong);
		background: var(--surface);
		color: var(--ink);
		resize: vertical;
	}
	.out {
		border-top: 1px solid var(--card-line);
		padding-top: var(--space-3);
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--text-body);
	}
	.out p {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.state {
		margin: 0;
		padding: 8px 10px;
		border-radius: var(--r-s);
		background: var(--surface-2);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}
</style>
