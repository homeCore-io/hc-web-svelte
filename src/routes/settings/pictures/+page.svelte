<!--
	Pictures (design 15, P2): every picture and video this person may see,
	everyone's and their own. Add them, name them, share them or keep them
	theirs, put them in albums, see where each is used, and delete them (P4).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { onReturn } from '#lib/refresh.js';
	import Upload from '@lucide/svelte/icons/upload';
	import Play from '@lucide/svelte/icons/play';
	import Check from '@lucide/svelte/icons/check';
	import Plus from '@lucide/svelte/icons/plus';
	import Images from '@lucide/svelte/icons/images';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { session } from '#lib/me.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { household } from '#lib/household.svelte.js';
	import { personal } from '#lib/personal.svelte.js';
	import { ACCEPT, pictures, sized, type Picture } from '#lib/pictures.svelte.js';
	import { usesSaid, type Names } from '#lib/pictureUses.js';

	onMount(() => {
		void pictures.load();
		return onReturn(() => void pictures.load());
	});

	// ---- what's shown ----
	type Filter = 'all' | 'shared' | 'mine' | 'video' | 'unused';
	let filter = $state<Filter>('all');
	let album = $state<string | null>(null);
	const FILTERS: [Filter, string][] = [
		['all', 'All'],
		['shared', 'Everyone’s'],
		['mine', 'Just mine'],
		['video', 'Videos'],
		['unused', 'Not used anywhere']
	];
	const used = (p: Picture) => p.uses.length + p.elsewhere > 0;
	const shown = $derived(
		pictures.items.filter((p) => {
			if (going.has(p.id)) return false;
			if (album) return p.albums.includes(album);
			if (filter === 'shared') return p.shared;
			if (filter === 'mine') return !p.shared;
			if (filter === 'video') return p.kind === 'video';
			if (filter === 'unused') return !used(p);
			return true;
		})
	);
	const count = $derived.by(() => {
		const v = pictures.items.filter((p) => p.kind === 'video').length;
		const n = pictures.items.length - v;
		const mine = pictures.items.filter((p) => !p.shared).length;
		const bytes = pictures.items.reduce((sum, p) => sum + p.bytes, 0);
		return `${n} ${n === 1 ? 'picture' : 'pictures'}, ${v} ${v === 1 ? 'video' : 'videos'} · ${mine} just yours${bytes > 0 ? ` · ${mb(bytes)} in all` : ''}`;
	});
	const tally = $derived<Record<Filter, number>>({
		all: pictures.items.filter((p) => !going.has(p.id)).length,
		shared: pictures.items.filter((p) => !going.has(p.id) && p.shared).length,
		mine: pictures.items.filter((p) => !going.has(p.id) && !p.shared).length,
		video: pictures.items.filter((p) => !going.has(p.id) && p.kind === 'video').length,
		unused: pictures.items.filter((p) => !going.has(p.id) && !used(p)).length
	});
	const inAlbum = (a: string) =>
		pictures.items.filter((p) => !going.has(p.id) && p.albums.includes(a)).length;

	// ---- what's chosen ----
	let sel = $state<string | null>(null);
	const picked = $derived(pictures.items.find((p) => p.id === sel && !going.has(p.id)));
	const names: Names = {
		room: (id) => rooms.list.find((r) => r.id === id)?.name,
		page: (id) =>
			[...(household.doc.built ?? []), ...(personal.doc.built ?? [])].find((p) => p.id === id)
				?.name,
		display: () => undefined
	};
	const uses = $derived(picked ? usesSaid(picked, names) : []);
	let problem = $state('');
	let confirming = $state(false);

	// ---- adding ----
	let input = $state<HTMLInputElement>();
	let over = $state(false);
	async function add(files: FileList | File[] | null | undefined) {
		problem = '';
		for (const f of files ?? []) {
			const sent = await pictures.upload(f);
			if (!sent.ok) problem = `${f.name}: ${sent.error}`;
			else sel = sent.picture.id;
		}
	}

	// ---- changing ----
	async function change(to: { name?: string; shared?: boolean; albums?: string[] }) {
		if (!picked) return;
		problem = (await pictures.change(picked, to)) ?? '';
	}
	let newAlbum = $state('');
	function addAlbum(e: SubmitEvent) {
		e.preventDefault();
		const a = newAlbum.trim();
		if (!a || !picked) return;
		void change({ albums: [...picked.albums, a] });
		newAlbum = '';
	}

	// ---- deleting: one used nowhere goes after a moment, with Undo ----
	let going = $state(new Set<string>());
	let toast = $state<{ id: string; text: string; timer: ReturnType<typeof setTimeout> } | null>(
		null
	);
	async function gone(p: Picture) {
		const why = await pictures.remove(p);
		if (why) problem = why;
		going = new Set([...going].filter((x) => x !== p.id));
	}
	function remove() {
		if (!picked) return;
		if (used(picked) && !confirming) {
			confirming = true;
			return;
		}
		const p = picked;
		confirming = false;
		sel = null;
		if (used(p)) {
			void gone(p);
			return;
		}
		if (toast) {
			clearTimeout(toast.timer);
			const was = pictures.items.find((x) => x.id === toast!.id);
			if (was) void gone(was);
		}
		going = new Set([...going, p.id]);
		toast = {
			id: p.id,
			text: `“${p.name}” deleted.`,
			timer: setTimeout(() => {
				toast = null;
				void gone(p);
			}, 6000)
		};
	}
	function undo() {
		if (!toast) return;
		clearTimeout(toast.timer);
		going = new Set([...going].filter((x) => x !== toast!.id));
		sel = toast.id;
		toast = null;
	}
	const ago = (iso: string) =>
		new Date(iso).toLocaleDateString(undefined, {
			month: 'short',
			day: 'numeric',
			year: 'numeric'
		});
	function mb(b: number): string {
		return b >= 1024 * 1024 * 1024 ? `${(b / 1024 / 1024 / 1024).toFixed(1)} GB` : mbOf(b);
	}
	const mbOf = (b: number) =>
		b >= 1024 * 1024
			? `${(b / 1024 / 1024).toFixed(1)} MB`
			: `${Math.max(1, Math.round(b / 1024))} KB`;
</script>

{#if session.isDisplay}
	<p class="plain">A display shows pictures; it doesn’t keep them.</p>
{:else}
	<SettingsPage title="Pictures" facts={pictures.loaded ? count : undefined}>
		{#snippet actions()}
			<input
				bind:this={input}
				type="file"
				accept={ACCEPT}
				multiple
				hidden
				onchange={(e) => {
					void add([...(e.currentTarget.files ?? [])]);
					e.currentTarget.value = '';
				}}
			/>
			<button type="button" class="hc-btn go" onclick={() => input?.click()}
				><Upload size={16} aria-hidden="true" />Add pictures</button
			>
		{/snippet}

		<div class="hc-toolbar">
			<div class="chips" role="group" aria-label="Show">
				{#each FILTERS as [f, label] (f)}
					<button
						type="button"
						class="hc-chip"
						class:on={!album && filter === f}
						aria-pressed={!album && filter === f}
						onclick={() => {
							filter = f;
							album = null;
						}}>{label} <span class="n">{tally[f]}</span></button
					>
				{/each}
			</div>
			{#if pictures.albums.length}
				<div class="chips" role="group" aria-label="Albums">
					<span class="hc-eyebrow">Albums</span>
					{#each pictures.albums as a (a)}
						<button
							type="button"
							class="hc-chip"
							class:on={album === a}
							aria-pressed={album === a}
							onclick={() => (album = album === a ? null : a)}
							>{a} <span class="n">{inAlbum(a)}</span></button
						>
					{/each}
				</div>
			{/if}
		</div>

		{#if problem}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{problem}</span></div>
		{/if}
		{#if pictures.trouble}
			<div class="hc-notice bad" role="alert">
				<span class="hc-notice-text">{pictures.trouble}</span>
			</div>
		{/if}

		<div class="lib">
			<div class="main">
				<div
					class="drop"
					class:over
					role="region"
					aria-label="Drop pictures or videos here"
					ondragover={(e) => {
						e.preventDefault();
						over = true;
					}}
					ondragleave={() => (over = false)}
					ondrop={(e) => {
						e.preventDefault();
						over = false;
						void add([...(e.dataTransfer?.files ?? [])]);
					}}
				>
					Drop pictures or videos here, or use Add pictures. Pictures: PNG, JPEG, WebP or GIF up to
					20 MB. Videos: MP4 or WebM up to 200 MB, played silent.
				</div>
				{#if pictures.loaded && shown.length === 0 && pictures.sending.length === 0}
					<section class="hc-panel">
						<div class="hc-empty">
							{#if pictures.items.length === 0}
								<strong>No pictures yet</strong>
								Pictures go behind rooms, on people and on Picture cards; videos play silent on displays.
								<button type="button" class="hc-btn go" onclick={() => input?.click()}
									><Upload size={16} aria-hidden="true" />Add pictures</button
								>
							{:else}
								<strong>None of these</strong>
								No picture matches this choice.
								<button
									type="button"
									class="hc-btn"
									onclick={() => {
										filter = 'all';
										album = null;
									}}>Show them all</button
								>
							{/if}
						</div>
					</section>
				{:else}
					<div class="grid">
						{#each pictures.sending as sd (sd.id)}
							<div class="tile sending">
								<div class="img">
									<span>Sending, {sd.pct}%</span><span class="bar"
										><span style:width={`${sd.pct}%`}></span></span
									>
								</div>
								<span class="name">{sd.name}</span>
							</div>
						{/each}
						{#each shown as p (p.id)}
							{@const n = p.uses.length + p.elsewhere}
							<button
								type="button"
								class="tile"
								aria-pressed={sel === p.id}
								onclick={() => {
									sel = p.id;
									confirming = false;
								}}
							>
								<div class="img">
									<img src={sized(p.url, 'tile')} alt="" loading="lazy" />
									{#if p.kind === 'video'}<span class="badge"
											><Play size={11} aria-hidden="true" /></span
										>{/if}
								</div>
								<span class="name">{p.name}</span>
								<span class="meta">
									<span class="hc-state" class:info={p.shared} class:off={!p.shared}
										>{p.shared ? 'Everyone' : 'Just me'}</span
									>
									<span class="hc-small"
										>{n === 0 ? 'Not used' : n === 1 ? 'Used once' : `Used in ${n} places`}</span
									>
								</span>
							</button>
						{/each}
					</div>
				{/if}
				{#if toast}
					<div class="toast" role="status">
						{toast.text}<button type="button" class="hc-btn small" onclick={undo}>Undo</button>
					</div>
				{/if}
			</div>

			<aside class="hc-panel side" aria-label="The chosen picture">
				{#if picked}
					<div class="preview">
						{#if picked.kind === 'video'}
							<!-- svelte-ignore a11y_media_has_caption -->
							<video
								src={picked.url}
								poster={sized(picked.url, 'poster')}
								muted
								loop
								controls
								playsinline
							></video>
						{:else}
							<img src={sized(picked.url, 'screen')} alt="" />
						{/if}
					</div>
					<div class="hc-panel-body detail">
						{#if picked.mayChange}
							<label class="hc-field"
								><span class="hc-label">Name</span><input
									class="hc-input"
									value={picked.name}
									onchange={(e) => change({ name: e.currentTarget.value })}
								/></label
							>
						{:else}
							<strong>{picked.name}</strong>
						{/if}
						<span class="hc-small"
							>{picked.kind === 'video' ? 'Video' : 'Picture'} · {mb(picked.bytes)}{picked.by
								? ` · added by ${picked.mine ? 'you' : picked.by}, ${ago(picked.at)}`
								: ''}</span
						>
						<div class="group">
							<span class="hc-label">Who sees it</span>
							<div class="hc-seg" role="group" aria-label="Who sees it">
								<button
									type="button"
									aria-pressed={picked.shared}
									disabled={!picked.mayChange && !picked.mine}
									onclick={() => change({ shared: true })}>Everyone in the house</button
								>
								<button
									type="button"
									aria-pressed={!picked.shared}
									disabled={!picked.mine}
									onclick={() => change({ shared: false })}>Just me</button
								>
							</div>
							<span class="hc-small"
								>{picked.shared
									? picked.uses.some((u) => u.in !== 'person')
										? 'It’s on a room, a display or a shared page, so it stays everyone’s while it’s used there.'
										: 'Everyone in the house can use it.'
									: 'Only you see it, in your pictures and on your own pages.'}</span
							>
						</div>
						<div class="group">
							<span class="hc-label">Albums</span>
							<div class="chips">
								{#each [...new Set([...pictures.albums, ...picked.albums])] as a (a)}
									{@const inIt = picked.albums.includes(a)}
									<button
										type="button"
										class="hc-chip"
										class:on={inIt}
										aria-pressed={inIt}
										disabled={!picked.mayChange}
										onclick={() =>
											change({
												albums: inIt ? picked.albums.filter((x) => x !== a) : [...picked.albums, a]
											})}
										>{#if inIt}<Check size={13} aria-hidden="true" />{:else}<Plus
												size={13}
												aria-hidden="true"
											/>{/if}{a}</button
									>
								{/each}
							</div>
							{#if picked.mayChange}
								<form class="album" onsubmit={addAlbum}>
									<input
										class="hc-input"
										bind:value={newAlbum}
										placeholder="A new album"
										aria-label="A new album"
									/>
									<button type="submit" class="hc-btn" disabled={!newAlbum.trim()}>Add</button>
								</form>
							{/if}
						</div>
						<div class="group">
							<span class="hc-label">Used in</span>
							{#if uses.length === 0}
								<span class="hc-small">Nowhere yet.</span>
							{:else}
								<div class="chips">
									{#each uses as u (u)}<span class="hc-chip">{u}</span>{/each}
								</div>
							{/if}
						</div>
						{#if confirming}
							<div class="hc-notice bad" role="alert">
								<span class="hc-notice-text"
									>It’s used in {uses.length === 1 ? 'one place' : `${uses.length} places`}: {uses.join(
										'; '
									)}. Deleting it takes it off them: a room goes back to its look’s drawing, a
									person to their initial, a Picture card asks for another.</span
								>
								<div class="acts">
									<button type="button" class="hc-btn danger" onclick={remove}
										>Take it off and delete</button
									>
									<button type="button" class="hc-btn" onclick={() => (confirming = false)}
										>Keep it</button
									>
								</div>
							</div>
						{/if}
						{#if picked.mayChange && !confirming}
							<button type="button" class="hc-btn danger delete" onclick={remove}>Delete</button>
						{/if}
					</div>
				{:else}
					<div class="hc-empty">
						<span class="hc-item-icon" aria-hidden="true"><Images size={16} /></span>
						<strong>Choose a picture</strong>
						Name it, share it, put it in an album, see where it’s used, or delete it.
					</div>
				{/if}
			</aside>
		</div>
	</SettingsPage>
{/if}

<style>
	.lib {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 340px;
		gap: var(--space-5);
		align-items: start;
	}
	@media (max-width: 900px) {
		.lib {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.main,
	.detail {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.side {
		position: sticky;
		top: 16px;
		overflow: hidden;
	}
	@media (max-width: 900px) {
		.side {
			position: static;
		}
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.chips .hc-chip :global(svg) {
		flex: none;
	}
	.n {
		opacity: 0.7;
		font-variant-numeric: tabular-nums;
	}
	.drop {
		padding: var(--space-3) var(--space-4);
		border-radius: var(--r-m);
		border: 1px dashed var(--line-strong);
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	.drop.over {
		border-color: var(--accent);
		background: var(--surface);
		color: var(--ink);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: var(--space-3);
	}
	.tile {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
		padding: 6px 6px var(--space-2);
		border-radius: var(--r-m);
		border: 1px solid var(--card-line);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.tile[aria-pressed='true'] {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.tile.sending {
		cursor: default;
	}
	.img {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 6px;
		aspect-ratio: 4 / 3;
		border-radius: var(--r-s);
		background: var(--surface-2);
		overflow: hidden;
		font-size: var(--text-small);
		color: var(--ink-muted);
	}
	.img img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.badge {
		position: absolute;
		top: 6px;
		left: 6px;
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: var(--state-media-bg);
		color: var(--state-media-ink);
	}
	.bar {
		width: 70%;
		height: 4px;
		border-radius: var(--r-pill);
		background: var(--line);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--accent);
	}
	.name {
		padding: 0 2px;
		font-size: var(--text-note);
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		padding: 0 2px;
	}
	.preview {
		display: flex;
		background: var(--surface-2);
	}
	.preview img,
	.preview video {
		width: 100%;
		max-height: 260px;
		object-fit: contain;
	}
	.album {
		display: flex;
		gap: var(--space-2);
	}
	.album input {
		flex: 1;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		flex: 1 1 100%;
	}
	.delete {
		align-self: flex-start;
	}
	.toast {
		position: sticky;
		bottom: var(--space-4);
		align-self: center;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-3) var(--space-2) var(--space-4);
		border-radius: var(--r-m);
		border: 1px solid var(--line-strong);
		background: var(--surface);
		box-shadow: var(--shadow);
		font-size: var(--text-note);
	}
	.plain {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
</style>
