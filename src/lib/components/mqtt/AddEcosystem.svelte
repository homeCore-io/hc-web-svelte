<!--
	Add an ecosystem of your own (Devices over MQTT, screen 7): drafted from a
	topic the broker carries, from a commented template, or from a profile
	someone shared. It opens in the editor, and takes effect when saved there.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { draft } from '#lib/mqttDraft.svelte.js';
	import {
		deviceOf,
		draftProfile,
		guessPattern,
		instanceProblem,
		slug,
		type HeardTopic
	} from '#lib/mqttDevices.js';

	let {
		heard,
		topic: startTopic = null,
		close
	}: {
		/** Topics no ecosystem takes in, to draft from. */
		heard: HeardTopic[];
		/** One to start from. */
		topic?: string | null;
		close: () => void;
	} = $props();

	let dialog = $state<HTMLDialogElement>();
	onMount(() => dialog?.showModal());

	// Read once, when the dialog opens.
	const first = (() => startTopic ?? heard[0]?.topic ?? null)();
	let from = $state<'topic' | 'blank' | 'file'>((() => (first ? 'topic' : 'blank'))());
	let topic = $state(first ?? '');
	let name = $state(first ? slug(first.split('/')[0] ?? '') : '');
	let pattern = $state(first ? guessPattern(first) : '');
	let shared = $state<{ file: string; text: string } | null>(null);
	let error = $state<string | null>(null);
	/** Whether the click now ending began on the backdrop. */
	let downOnBackdrop = false;

	const heardOne = $derived(heard.find((h) => h.topic === topic) ?? null);
	const matches = $derived(
		pattern ? heard.map((h) => deviceOf(pattern, h.topic)).filter((d): d is string => !!d) : []
	);

	function pick(t: string) {
		topic = t;
		const root = slug(t.split('/')[0] ?? '');
		name = root;
		pattern = guessPattern(t);
	}

	async function readFile(e: Event) {
		const f = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!f) return;
		shared = { file: f.name.endsWith('.toml') ? f.name : `${f.name}.toml`, text: await f.text() };
	}

	function draftIt() {
		error = null;
		if (from === 'file') {
			if (!shared) return void (error = 'Choose a profile file first.');
			draft.file = slug(shared.file.replace(/\.toml$/, '')) + '.toml';
			draft.text = shared.text;
		} else {
			const n = slug(name);
			if (!n) return void (error = 'Give it a name.');
			const bad = instanceProblem(n);
			if (bad) return void (error = bad);
			if (!pattern.includes('{'))
				return void (error = 'Put {device} where the topic names the device.');
			draft.file = `${n}.toml`;
			draft.text = draftProfile({
				name: n,
				pattern: from === 'topic' ? pattern.trim() : pattern.trim() || `${n}/{device}/state`,
				payload: from === 'topic' ? heardOne?.last_payload : undefined
			});
		}
		dialog?.close();
		void goto('/settings/mqtt/files/new');
	}
</script>

<dialog
	bind:this={dialog}
	aria-labelledby="add-eco-title"
	onclose={close}
	onpointerdown={(e) => (downOnBackdrop = e.target === dialog)}
	onclick={(e) => {
		if (e.target === dialog && downOnBackdrop) dialog?.close();
	}}
>
	<div class="box">
		<header>
			<h2 class="hc-section-title" id="add-eco-title">Add an ecosystem</h2>
			<p class="hc-small">Devices that talk MQTT in a way homeCore doesn’t know yet.</p>
		</header>

		<fieldset class="from">
			<legend class="hc-label">Start from</legend>
			<label class="hc-choice" class:on={from === 'topic'}>
				<input type="radio" bind:group={from} value="topic" disabled={heard.length === 0} />
				<strong>A topic it heard</strong><span class="hc-small"
					>homeCore drafts it from a real message</span
				>
			</label>
			<label class="hc-choice" class:on={from === 'blank'}>
				<input type="radio" bind:group={from} value="blank" />
				<strong>Blank</strong><span class="hc-small">A commented template</span>
			</label>
			<label class="hc-choice" class:on={from === 'file'}>
				<input type="radio" bind:group={from} value="file" />
				<strong>A file</strong><span class="hc-small">A profile someone shared</span>
			</label>
		</fieldset>

		{#if from === 'topic'}
			<div class="hc-panel heard">
				<h3 class="hc-eyebrow">Heard on the broker</h3>
				{#each heard.slice(0, 8) as h (h.topic)}
					<label
						><input
							type="radio"
							name="topic"
							checked={topic === h.topic}
							onchange={() => pick(h.topic)}
						/><span class="mono">{h.topic}</span><span class="hc-small">{h.count}</span></label
					>
				{/each}
				{#if heardOne}<p class="mono last">last message: {heardOne.last_payload}</p>{/if}
			</div>
		{/if}

		{#if from === 'file'}
			<label class="hc-field"
				><span class="hc-label">Profile file</span>
				<input type="file" accept=".toml,text/plain" onchange={readFile} />
				{#if shared}<span class="hc-small">{shared.file}, ready to open in the editor</span>{/if}
			</label>
		{:else}
			<div class="grid">
				<label class="hc-field"
					><span class="hc-label">Name</span><input
						class="hc-input mono"
						type="text"
						bind:value={name}
					/><span class="hc-small"
						>One word; also the file’s name. Its devices:
						<span class="mono"
							>{slug(name) || 'name'}.{(matches[0] ?? 'kitchen').toLowerCase()}</span
						></span
					></label
				>
				<label class="hc-field wide"
					><span class="hc-label">Topic pattern</span><input
						class="hc-input mono"
						type="text"
						bind:value={pattern}
						placeholder="myfw/{'{device}'}/status"
					/><span class="hc-small"
						>The part in braces names the device.{#if from === 'topic'}
							{matches.length === 1
								? `1 device matches now: ${matches[0]}`
								: `${matches.length} devices match now`}{/if}</span
					></label
				>
			</div>
		{/if}

		{#if error}<div class="hc-notice bad" role="alert">
				<span class="hc-notice-text">{error}</span>
			</div>{/if}

		<div class="actions">
			<span class="hc-small note">Opens in the editor; it takes effect when you save it.</span>
			<button type="button" class="hc-btn" onclick={() => dialog?.close()}>Cancel</button>
			<button type="button" class="hc-btn go" onclick={draftIt}>Draft it</button>
		</div>
	</div>
</dialog>

<style>
	dialog {
		width: min(640px, calc(100vw - 32px));
		max-height: calc(100dvh - 64px);
		padding: 0;
		border: 1px solid var(--line);
		border-radius: var(--r-l);
		background: var(--sheet);
		color: var(--ink);
	}
	dialog::backdrop {
		background: var(
			--scrim,
			rgb(0 0 0 / 0.45)
		); /* style-guard: ok ::backdrop has no tokens before Safari 17.4 */
	}
	.box {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: var(--space-5);
	}
	header p {
		margin: var(--space-2) 0 0;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-3);
	}
	.from {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		border: none;
	}
	.from legend {
		margin-bottom: var(--space-2);
	}
	.from .hc-choice {
		position: relative;
		cursor: pointer;
	}
	/* The card is the control: the radio itself stays for the keyboard. */
	.from input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.from .hc-choice:focus-within {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.from .hc-choice:has(input:disabled) {
		opacity: 0.5;
		cursor: default;
	}
	.heard {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: var(--space-3) var(--space-4);
	}
	.heard h3 {
		margin: 0;
	}
	.heard label {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-s);
	}
	.heard input {
		accent-color: var(--accent);
	}
	.mono {
		font-family: var(--font-num);
		font-size: var(--text-note);
		overflow-wrap: anywhere;
	}
	.last {
		margin: var(--space-1) 0 0;
		padding: 6px var(--space-2);
		border-radius: var(--r-s);
		background: var(--bg);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: var(--space-4);
	}
	.wide {
		grid-column: 1 / -1;
	}
	.note {
		flex: 1 1 200px;
	}
</style>
