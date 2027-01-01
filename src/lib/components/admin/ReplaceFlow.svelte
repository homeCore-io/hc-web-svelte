<!--
	Using another device in place of this one (homeCore 0.3.28), in three
	steps on the device's own page: choose the device (its own kind first),
	read what homeCore would change, then what it did. homeCore moves what it
	holds (`POST /devices/{id}/replace-with`); the app's own documents follow
	(`/ui/devices/replaced`). Nothing changes before "Use it instead".
-->
<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { devices } from '#lib/devices.svelte.js';
	import { displayName, type CoreDevice } from '#lib/devices.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { roomOf } from '#lib/summary.js';
	import { cardFor } from '#lib/card.js';
	import { clock } from '#lib/clock.svelte.js';
	import { kindLabel, pluginLabel } from '#lib/inventory.js';
	import { momentOf } from '#lib/when.js';
	import Icon from '#lib/components/Icon.svelte';
	import {
		REPLACE_HELP,
		candidatesFor,
		codeBits,
		changedGroups,
		coreDone,
		failedText,
		pluginChangeGroups,
		pluginPlaceCount,
		changedText,
		followReplaced,
		handText,
		placeCount,
		previewReplace,
		replaceWith,
		useGroups,
		whoName,
		type UseGroup,
		type Preview,
		type Problem,
		type Replaced
	} from '#lib/deviceReplace.js';

	let {
		id,
		ondone
	}: {
		/** The device being replaced. */
		id: string;
		/** homeCore changed something: read what uses the device again. */
		ondone?: () => void;
	} = $props();

	const from = $derived(devices.byId[id]);
	const roomName = (d: CoreDevice) => roomOf(d, rooms.list)?.name;

	let open = $state(false);
	let to = $state('');
	let find = $state('');
	let takeName = $state(true);
	let takeRoom = $state(true);
	let accept = $state(false);
	let preview = $state<Preview | null>(null);
	let result = $state<Replaced | null>(null);
	let busy = $state(false);
	let trouble = $state<string | null>(null);
	/** The app's own documents: null not tried, '' done, else what went wrong. */
	let followed = $state<string | null>(null);

	const groups = $derived.by(() => {
		const q = find.trim().toLowerCase();
		return candidatesFor(from, Object.values(devices.byId), roomName)
			.map((g) => ({
				...g,
				devices: q
					? g.devices.filter((d) =>
							`${displayName(d)} ${roomName(d) ?? ''} ${d.device_id}`.toLowerCase().includes(q)
						)
					: g.devices
			}))
			.filter((g) => g.devices.length > 0);
	});
	const step = $derived(result ? 'done' : to ? 'preview' : 'choose');
	const body = $derived({
		to,
		take_name: takeName,
		take_room: takeRoom,
		accept_missing: accept
	});

	function reset() {
		to = find = '';
		preview = result = null;
		trouble = followed = null;
		accept = false;
	}
	function close() {
		reset();
		open = false;
	}

	// The preview follows the device and the two choices.
	let asked = 0;
	$effect(() => {
		if (!to || result) return;
		const want = { to, take_name: takeName, take_room: takeRoom, accept_missing: false };
		const mine = ++asked;
		void previewReplace(id, want).then((res) => {
			if (mine !== asked) return;
			if (res.ok) {
				preview = res.data;
				trouble = null;
			} else {
				preview = null;
				trouble = res.error;
			}
		});
	});

	/** What the replacement changed: homeCore's places, then plugins' own. */
	const changed = $derived(
		result ? [...changedGroups(result), ...pluginChangeGroups(result.plugins, true)] : []
	);

	async function follow() {
		if (!result) return;
		followed = null;
		const err = await followReplaced(id, result.to.device_id);
		followed = err ?? '';
	}

	async function go() {
		busy = true;
		trouble = null;
		const res = await replaceWith(id, body);
		busy = false;
		if (!res.ok) {
			trouble = res.error;
			// What homeCore found lacking since the preview was read.
			const said = res.said as { compatibility?: Problem[] } | null;
			if (res.status === 409 && preview && Array.isArray(said?.compatibility))
				preview = { ...preview, compatibility: said.compatibility, blocked: true };
			return;
		}
		result = res.data;
		ondone?.();
		// The app's pages follow once everything homeCore holds has moved; a
		// plugin that kept the old device does not hold them back.
		if (coreDone(res.data)) await follow();
	}

	const roomCalled = (slug: string | null) =>
		slug ? (rooms.list.find((r) => r.slug === slug)?.name ?? slug) : 'no room';
	/** homeCore's sentence, with the names it put in backticks set as code. */
	const said = codeBits;
	const blocking = $derived(preview?.compatibility.filter((p) => p.blocks) ?? []);
	const warnings = $derived(preview?.compatibility.filter((p) => !p.blocks) ?? []);
	const day = (iso: string) => momentOf(iso);
	const fromName = $derived(preview ? whoName(preview.from) : from ? displayName(from) : id);
</script>

{#snippet who(d: CoreDevice | undefined, name: string, note: string | null | undefined)}
	<span class="who">
		<span class="hc-item-icon" aria-hidden="true"
			><Icon name={d ? cardFor(d, clock.now).icon : 'device'} size={17} /></span
		>
		<span class="who-text">
			<strong>{name}</strong>
			{#if note}<span class="hc-small">{note}</span>{/if}
		</span>
	</span>
{/snippet}

{#snippet places(groups: UseGroup[])}
	{#each groups as g (g.heading)}
		<div class="group">
			<h3 class="hc-eyebrow">{g.heading} <span class="n">{g.rows.length}</span></h3>
			<ul class="hc-list">
				{#each g.rows as r (r.key)}
					<li class="hc-item">
						<span class="hc-item-body" class:muted={r.muted}>
							{#if r.href}<a href={r.href}>{r.name}</a>{:else}{r.name}{/if}
							{#if r.note}<span class="hc-small line"
									>{#each said(r.note) as bit, i (i)}{#if bit.code}<code>{bit.text}</code
											>{:else}{bit.text}{/if}{/each}</span
								>{/if}
						</span>
					</li>
				{/each}
			</ul>
		</div>
	{/each}
{/snippet}

<section class="hc-panel wide" aria-label="Use another device instead">
	<div class="hc-panel-head">
		<h2 class="hc-eyebrow">Replaced it?</h2>
		{#if open && step !== 'done'}
			<button type="button" class="hc-btn small quiet" onclick={close}>Cancel</button>
		{/if}
	</div>

	{#if !open}
		<div class="hc-panel-body start">
			<p class="hc-small">
				When another device takes over from this one, homeCore can use it everywhere this one is
				used: automations, scenes, alert rules, helpers and rotations, and your pages and favorites.
				You see every change first.
				<a href={REPLACE_HELP} target="_blank" rel="noreferrer">How replacing works</a>
			</p>
			<button type="button" class="hc-btn" onclick={() => (open = true)}
				>Use another device instead</button
			>
		</div>
	{:else if step === 'choose'}
		<div class="hc-panel-body flow">
			<label class="hc-field">
				<span class="hc-label">The device that takes over from {fromName}</span>
				<input
					class="hc-input"
					type="search"
					placeholder="Find a device by name or room"
					bind:value={find}
				/>
			</label>
			{#each groups as g (g.heading)}
				<div class="group">
					<h3 class="hc-eyebrow">{g.heading} <span class="n">{g.devices.length}</span></h3>
					<div class="cards">
						{#each g.devices.slice(0, find ? 60 : 24) as d (d.device_id)}
							<button type="button" class="hc-choice pickable" onclick={() => (to = d.device_id)}>
								{@render who(
									d,
									displayName(d),
									[
										roomName(d) ?? 'No room',
										kindLabel(cardFor(d, clock.now).kind),
										pluginLabel(d.plugin_id)
									]
										.filter(Boolean)
										.join(' · ')
								)}
							</button>
						{/each}
					</div>
					{#if g.devices.length > (find ? 60 : 24)}
						<p class="hc-small">
							{g.devices.length - (find ? 60 : 24)} more. Type a name or room to find one.
						</p>
					{/if}
				</div>
			{:else}
				<p class="hc-small">No device matches.</p>
			{/each}
		</div>
	{:else if step === 'preview'}
		<div class="hc-panel-body flow">
			{#if trouble}
				<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{trouble}</span></div>
			{/if}
			{#if !preview}
				{#if !trouble}<p class="hc-small" role="status">Asking homeCore what would change…</p>{/if}
				<div class="buttons">
					<button type="button" class="hc-btn" onclick={reset}>Choose another device</button>
				</div>
			{:else}
				<div class="swap">
					<div class="hc-choice">
						<span class="hc-eyebrow">Now used</span>
						{@render who(
							from,
							preview.names.from.before ?? fromName,
							preview.from.exists ? (from ? (roomName(from) ?? 'No room') : null) : 'Removed'
						)}
						{#if preview.names.from.after !== preview.names.from.before}
							<span class="hc-small">Becomes “{preview.names.from.after}”</span>
						{/if}
						{#if preview.room.from && preview.room.from_after === null}
							<span class="hc-small">Leaves {roomCalled(preview.room.from)}</span>
						{/if}
					</div>
					<span class="arrow across" aria-hidden="true"><ArrowRight size={20} /></span>
					<span class="arrow down" aria-hidden="true"><ArrowDown size={20} /></span>
					<div class="hc-choice on">
						<span class="hc-eyebrow">Used instead</span>
						{@render who(
							devices.byId[to],
							preview.names.to.before ?? preview.to.name,
							preview.room.to_after !== preview.room.to_before
								? `Moves to ${roomCalled(preview.room.to_after)}`
								: devices.byId[to]
									? (roomName(devices.byId[to]!) ?? 'No room')
									: null
						)}
						{#if preview.names.to.after !== preview.names.to.before}
							<span class="hc-small">Becomes “{preview.names.to.after}”</span>
						{/if}
					</div>
				</div>

				<div class="choices">
					<label class="opt">
						<input type="checkbox" class="hc-switch" bind:checked={takeName} />
						<span>
							<strong>Take its name</strong>
							<span class="hc-small line"
								>{preview.names.note ??
									'The new device gets this name, in automations too. The old one is marked as replaced.'}</span
							>
						</span>
					</label>
					<label class="opt">
						<input type="checkbox" class="hc-switch" bind:checked={takeRoom} />
						<span>
							<strong>Take its room</strong>
							<span class="hc-small line"
								>{preview.room.note ??
									`The new device moves to its room and takes what was chosen for it: security, symbol and kind.${preview.room.from && preview.room.from_after === null ? ' The old one leaves the room.' : ''}`}</span
							>
						</span>
					</label>
				</div>

				{#each blocking as p (p.what + p.name + p.problem)}
					<div class="hc-notice bad">
						<span class="hc-notice-text"
							>{#each said(p.message) as bit, i (i)}{#if bit.code}<code>{bit.text}</code
									>{:else}{bit.text}{/if}{/each}
							<span class="hc-small line">Used by {p.used_by.map((u) => u.name).join(', ')}</span>
						</span>
					</div>
				{/each}
				{#each warnings as p (p.what + p.name + p.problem)}
					<div class="hc-notice">
						<span class="hc-notice-text"
							>{#each said(p.message) as bit, i (i)}{#if bit.code}<code>{bit.text}</code
									>{:else}{bit.text}{/if}{/each}
							<span class="hc-small line">Used by {p.used_by.map((u) => u.name).join(', ')}</span>
						</span>
					</div>
				{/each}
				{#if preview.blocked}
					<label class="opt">
						<input type="checkbox" bind:checked={accept} />
						<span>
							<strong>Use it anyway</strong>
							<span class="hc-small line"
								>What needs {blocking.length === 1 ? 'that' : 'those'} will do nothing until it is changed.</span
							>
						</span>
					</label>
				{/if}

				{@const inPlugins = pluginChangeGroups(preview.plugins, false)}
				{@const moving = preview.count + pluginPlaceCount(preview.plugins, false)}
				{#if placeCount(preview.changes) > 0 || inPlugins.length > 0}
					<p class="lead">
						{moving === 1 ? 'One place' : `${moving} places`} will use {preview.names.to.after ??
							preview.to.name}
					</p>
					<div class="groups">
						{@render places([...useGroups(preview.changes, day), ...inPlugins])}
					</div>
				{:else}
					<p class="hc-small">Nothing homeCore holds names {fromName}.</p>
				{/if}

				{#if preview.by_hand.length}
					<div class="group">
						<h3 class="hc-eyebrow">
							To change by hand <span class="n">{preview.by_hand.length}</span>
						</h3>
						<p class="hc-small">
							These name {fromName} in text that homeCore does not rewrite. Open each and change it yourself.
						</p>
						<ul class="hc-list">
							{#each preview.by_hand as h, i (i)}
								<li class="hc-item">
									<span class="hc-item-body">
										<a href={`/settings/automations/${encodeURIComponent(h.automation.id)}`}
											>{h.automation.name}</a
										>
										<span class="hc-small line">{handText(h)}</span>
									</span>
								</li>
							{/each}
						</ul>
					</div>
				{/if}

				<p class="hc-small">
					{fromName} keeps its recorded history and is not deleted. A plugin's own settings change only
					where they are listed above. This cannot be undone in one step.
				</p>
				<div class="buttons">
					<button type="button" class="hc-btn" onclick={reset} disabled={busy}
						>Choose another device</button
					>
					<button
						type="button"
						class="hc-btn go"
						disabled={busy || (preview.blocked && !accept)}
						aria-busy={busy}
						onclick={go}
						>{#if busy}<span class="hc-spin working" aria-hidden="true"
								><LoaderCircle size={14} /></span
							>Changing{:else}Use it instead{/if}</button
					>
				</div>
			{/if}
		</div>
	{:else if result}
		<div class="hc-panel-body flow">
			<div class="hc-notice" class:bad={!result.complete} role="status">
				<span class="hc-notice-text">
					{result.complete
						? `${result.names.to.after ?? result.to.name} is used instead. ${changedText(result)}`
						: coreDone(result)
							? `${result.names.to.after ?? result.to.name} is used instead, except in the plugin settings below. ${changedText(result)}`
							: `Not everything changed. ${changedText(result)}`}
				</span>
				{#if !result.complete}
					<button type="button" class="hc-btn small" disabled={busy} onclick={go}
						>{#if busy}<span class="hc-spin working" aria-hidden="true"
								><LoaderCircle size={14} /></span
							>Trying{:else}Try again{/if}</button
					>
				{/if}
			</div>
			{#if trouble}
				<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{trouble}</span></div>
			{/if}
			{#if result.failed.length}
				<div class="group">
					<h3 class="hc-eyebrow">Not changed <span class="n">{result.failed.length}</span></h3>
					<ul class="hc-list">
						{#each result.failed as f, i (i)}
							{@const not = failedText(f)}
							<li class="hc-item">
								<span class="hc-item-body">
									{not.name}
									<span class="hc-small line"
										>{#each said(not.why) as bit, i (i)}{#if bit.code}<code>{bit.text}</code
												>{:else}{bit.text}{/if}{/each}</span
									>
								</span>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
			{#if coreDone(result) && followed === null}
				<p class="hc-small" role="status">Updating your pages and favorites…</p>
			{:else if followed}
				<div class="hc-notice bad" role="alert">
					<span class="hc-notice-text"
						>Pages and favorites still show the old device: {followed}</span
					>
					<button type="button" class="hc-btn small" onclick={follow}>Try again</button>
				</div>
			{/if}
			{#if changed.length > 0}
				<div class="groups">{@render places(changed)}</div>
			{/if}
			{#if result.by_hand.length}
				<div class="group">
					<h3 class="hc-eyebrow">
						To change by hand <span class="n">{result.by_hand.length}</span>
					</h3>
					<ul class="hc-list">
						{#each result.by_hand as h, i (i)}
							<li class="hc-item">
								<span class="hc-item-body">
									<a href={`/settings/automations/${encodeURIComponent(h.automation.id)}`}
										>{h.automation.name}</a
									>
									<span class="hc-small line">{handText(h)}</span>
								</span>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
			<div class="buttons">
				<button type="button" class="hc-btn" onclick={close}>Done</button>
				<a class="hc-btn go" href={`/settings/devices/${encodeURIComponent(result.to.device_id)}`}
					>Open {result.names.to.after ?? result.to.name}</a
				>
			</div>
		</div>
	{/if}
</section>

<style>
	.working {
		color: inherit;
		margin-right: var(--space-2);
		vertical-align: -2px;
	}
	.wide {
		grid-column: 1 / -1;
	}
	.start,
	.flow {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.start {
		align-items: flex-start;
		gap: var(--space-3);
	}
	p {
		margin: 0;
	}
	a {
		color: var(--accent);
	}
	.hc-item-body a {
		color: var(--ink);
		text-decoration: none;
	}
	.hc-item-body a:hover {
		text-decoration: underline;
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
	}
	.group .hc-item {
		padding-left: 0;
		padding-right: 0;
	}
	.groups {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
		gap: var(--space-4) var(--space-5);
		align-items: start;
	}
	.n {
		font-family: var(--font-num);
		color: var(--ink-muted);
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
		gap: var(--space-2);
	}
	.pickable {
		padding: var(--space-3);
		cursor: pointer;
	}
	.pickable:hover {
		border-color: var(--line-strong);
	}
	.who {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-width: 0;
	}
	.who-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.line {
		display: block;
	}
	.muted > a,
	.muted {
		color: var(--ink-muted);
	}
	.swap {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		align-items: center;
	}
	.arrow {
		display: flex;
		justify-content: center;
		color: var(--ink-muted);
	}
	.arrow.across {
		display: none;
	}
	@media (min-width: 700px) {
		.swap {
			grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
			gap: var(--space-3);
		}
		.arrow.across {
			display: flex;
		}
		.arrow.down {
			display: none;
		}
	}
	.choices {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
		gap: var(--space-3);
	}
	.opt {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		min-height: var(--target);
		cursor: pointer;
	}
	.opt .hc-switch,
	.opt input {
		margin-top: 2px;
		flex: none;
	}
	.lead {
		font-weight: 700;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: var(--space-2);
	}
</style>
