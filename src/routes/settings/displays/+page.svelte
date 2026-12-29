<!--
	Displays (D7, M5): a kitchen panel, a hall tablet — each its own identity
	in homeCore, made here. A tablet is added by the short code it shows at
	/display (no key typed), or made of the very screen an admin is at; a key
	to paste is the other way. What it shows and how it behaves are kept by
	the UI server.
	Its name is homeCore's, and can be changed from homeCore 0.1.81.
-->
<script lang="ts">
	import { bare } from '#lib/bare.js';
	import TimeField from '#lib/components/pick/TimeField.svelte';
	import { listOf, notAdmin, refusal } from '#lib/refusals.js';
	import { agoOf } from '#lib/when.js';
	import { copyText } from '#lib/runtimes.js';
	import { onMount } from 'svelte';
	import { onReturn } from '#lib/refresh.js';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import X from '@lucide/svelte/icons/x';
	import Plus from '@lucide/svelte/icons/plus';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { session } from '#lib/me.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { lookOf, looksOf, nudgeFavourite } from '#lib/layers.js';
	import {
		FIXED_PAGES,
		inUseAt,
		restOf,
		tabsFor,
		type DisplayDoc,
		type Rest
	} from '#lib/display.js';
	import DisplayScreen from '#lib/components/admin/DisplayScreen.svelte';
	import { clock } from '#lib/clock.svelte.js';
	import { pictures } from '#lib/pictures.svelte.js';
	import { displayPages } from '#lib/built.js';
	import { household } from '#lib/household.svelte.js';
	import { pluginUis } from '#lib/pluginUi/uis.svelte.js';
	import { core } from '#lib/core.svelte.js';
	import { page } from '$app/state';
	import { browserOf } from '#lib/systemAdmin.js';
	import QrCode from '#lib/components/QrCode.svelte';
	import DisplayNew from '#lib/components/DisplayNew.svelte';
	import {
		askedAgo,
		becomeDisplay,
		codeFrom,
		inOrder,
		setupAddress,
		spoken,
		type WaitingScreen
	} from '#lib/pairing.js';

	interface Display {
		id: string;
		name: string;
		created_at: string;
		last_used_at: string | null;
		revoked: boolean;
	}

	let list = $state<Display[] | null>(null);
	let trouble = $state<string | null>(null);
	/** Why the list couldn't be read: while this and `list` are both null, it's loading. */
	let unlisted = $state<string | null>(null);
	async function reload() {
		const got = await listOf<Display[]>('/displays');
		if (!got.ok) {
			// A list already shown stays; a refusal or no answer is said, not left loading.
			if (list === null) unlisted = refusal(got.status, 'displays', '0.1.77');
			return;
		}
		list = got.value.filter((d) => !d.revoked);
		unlisted = null;
		void readDocs(list);
		// Settings of displays deleted before theirs went with them: only from a list
		// homeCore gave, never from none.
		if (list)
			void fetch('/ui/displays', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ keep: list.map((d) => d.id) })
			}).catch(() => null);
	}
	onMount(() => {
		void reload();
		return onReturn(reload);
	});

	// ---- screens waiting to be added (they show a code at /display) ----
	let waiting = $state<WaitingScreen[]>([]);
	/** Why the waiting screens couldn't be read; said once, not every few seconds. */
	let unheard = $state<string | null>(null);
	let heard = $state(false);
	let now = $state(Date.now());
	/** The screen a scanned link named (`?pair=CODE`): shown first. */
	const asked = $derived(codeFrom(page.url.searchParams.get('pair')));
	const queue = $derived(inOrder(waiting, asked));
	/** What is being typed for each waiting screen, by its code. */
	let drafts = $state<Record<string, { name: string; pages: string[] }>>({});
	let answering = $state<string | null>(null);
	async function hear() {
		const res = await fetch('/ui/display/pairs').catch(() => null);
		now = Date.now();
		if (!res?.ok) {
			const said = (await res?.json().catch(() => ({}))) as { error?: string };
			unheard = said.error ?? 'Couldn’t ask for the screens waiting to be added. Still trying.';
			return;
		}
		waiting = ((await res.json()) as { waiting: WaitingScreen[] }).waiting;
		for (const w of waiting) drafts[w.code] ??= { name: '', pages: ['home'] };
		unheard = null;
		heard = true;
	}
	onMount(() => {
		void hear();
		// Only while the page is in front: a hidden tab asks nothing.
		const t = setInterval(() => {
			if (document.visibilityState === 'visible') void hear();
		}, 3000);
		return () => clearInterval(t);
	});
	async function answer(w: WaitingScreen, add: boolean) {
		answering = w.code;
		const draft = drafts[w.code];
		const res = await fetch(`/ui/display/pairs/${w.code}/${add ? 'approve' : 'refuse'}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(add ? { name: draft?.name.trim(), pages: draft?.pages } : {})
		}).catch(() => null);
		const said = (await res?.json().catch(() => ({}))) as {
			error?: string;
			name?: string;
			pages_kept?: boolean;
		};
		answering = null;
		if (!res?.ok) trouble = said.error ?? 'The app’s server didn’t answer. Try again.';
		else {
			trouble =
				add && said.pages_kept === false
					? `${said.name} was added, but its pages could not be kept. Choose them under Set up.`
					: null;
			added = add ? (said.name ?? null) : null;
			delete drafts[w.code];
		}
		await Promise.all([hear(), reload()]);
	}
	/** The display just added from a waiting screen, to say so. */
	let added = $state<string | null>(null);

	// ---- this very screen, for an admin standing at the tablet ----
	let mine = $state({ name: '', pages: ['home'] });
	let becoming = $state(false);
	async function useThis() {
		const yes = await ask({
			title: `Make this screen ${mine.name.trim()}?`,
			body: `This signs ${session.me?.username ?? 'you'} out here. The screen then shows only the pages chosen, with no sign-in.`,
			go: 'Make it a display'
		});
		if (!yes) return;
		becoming = true;
		const done = await becomeDisplay(mine.name.trim(), mine.pages);
		becoming = false;
		if (done.ok) {
			location.href = '/';
			return;
		}
		trouble = done.error;
		await reload();
	}

	// ---- a new display ----
	let name = $state('');
	let adding = $state(false);
	let made = $state<{ name: string; token: string } | null>(null);
	// '' not tried, 'yes' copied, 'no' the browser wouldn't.
	let copied = $state<'' | 'yes' | 'no'>('');
	async function create(e: SubmitEvent) {
		e.preventDefault();
		const res = await fetch('/api/v1/displays', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ name })
		}).catch(() => null);
		const body = (await res?.json().catch(() => ({}))) as { token?: string; error?: string };
		if (!res?.ok || !body.token) {
			trouble = body.error ?? 'Couldn’t make the display.';
			return;
		}
		made = { name, token: body.token };
		name = '';
		adding = false;
		trouble = null;
		await reload();
	}

	async function remove(d: Display) {
		const yes = await ask({
			title: `Delete ${d.name}?`,
			body: 'The tablet stops working until it is set up again with a new key.',
			go: 'Delete',
			danger: true
		});
		if (!yes) return;
		const gone = await fetch(`/api/v1/displays/${d.id}`, { method: 'DELETE' }).catch(() => null);
		if (gone?.ok) await fetch(`/ui/displays/${d.id}`, bare('DELETE')).catch(() => null);
		if (open === d.id) open = null;
		await reload();
	}

	// ---- one display's settings ----
	let open = $state<string | null>(null);
	let doc = $state<DisplayDoc>({ version: 0 });
	let newName = $state('');
	async function rename(d: Display) {
		const name = newName.trim();
		if (name === '' || name === d.name) return;
		const res = await fetch(`/api/v1/displays/${d.id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ name })
		}).catch(() => null);
		if (res?.ok) await reload();
		else trouble = 'homeCore didn’t rename it.';
	}

	/** What each display carries, for its drawing: read once per display, kept as it is changed here. */
	let docs = $state<Record<string, DisplayDoc>>({});
	async function readDocs(all: Display[]) {
		await Promise.all(
			all
				.filter((d) => !(d.id in docs))
				.map(async (d) => {
					const res = await fetch(`/ui/displays/${d.id}`).catch(() => null);
					// One that can't be read is drawn without its pages, and is asked for again next time.
					if (res?.ok) docs[d.id] = (await res.json()) as DisplayDoc;
				})
		);
	}
	const tabsOf = (id: string) =>
		tabsFor(
			id === open ? doc : docs[id],
			rooms.list,
			displayPages(household.doc),
			pluginUis.everywhere()
		);
	const restWord = (id: string) => {
		const at = restOf(id === open ? doc : docs[id]);
		return at.after === 0
			? 'Stays on its page'
			: `After ${at.after} min: ${at.show === 'frame' ? 'a picture frame' : at.show === 'clock' ? 'a clock' : 'dark'}`;
	};
	async function edit(d: Display) {
		open = open === d.id ? null : d.id;
		newName = d.name;
		if (open === null) return;
		const res = await fetch(`/ui/displays/${d.id}`).catch(() => null);
		doc = res?.ok ? ((await res.json()) as DisplayDoc) : { version: 0 };
		if (res?.ok) docs[d.id] = doc;
	}
	async function save(next: DisplayDoc, tries = 0): Promise<void> {
		doc = next;
		const res = await fetch(`/ui/displays/${open}`, {
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(next)
		}).catch(() => null);
		if (res?.status === 409 && tries < 2) {
			const { current } = (await res.json()) as { current: DisplayDoc };
			return save({ ...next, version: current.version }, tries + 1);
		}
		if (res?.ok) {
			doc = (await res.json()) as DisplayDoc;
			if (open) docs[open] = doc;
		} else trouble = 'Couldn’t save that.';
	}

	const choices = $derived([
		...FIXED_PAGES.map(({ key, label }) => ({ key, label })),
		...pluginUis.everywhere().map((p) => ({ key: `everywhere:${p.id}`, label: p.label })),
		...rooms.list.map((r) => ({ key: `room:${r.id}`, label: r.name })),
		// The house's own pages, never a person's (G31).
		...displayPages(household.doc).map((p) => ({ key: `page:${p.id}`, label: p.name }))
	]);
	const chosen = $derived(
		tabsFor(doc, rooms.list, displayPages(household.doc), pluginUis.everywhere())
	);
	const setPages = (pages: string[]) => save({ ...doc, pages });
	// At rest (design 15): its picture frame comes from the household's albums.
	onMount(() => void pictures.load());
	const r = $derived(restOf(doc));
	const setRest = (to: Partial<Rest>) => save({ ...doc, rest: { ...doc.rest, ...to } });
	const setKiosk = (k: Partial<NonNullable<DisplayDoc['kiosk']>>) =>
		save({ ...doc, kiosk: { ...doc.kiosk, ...k } });
	// Its own look (13 §10), among the house's; none is the house's.
	const looks = $derived(looksOf(undefined, household.doc));
	const houseLook = $derived(lookOf(undefined, household.doc, looks));
	function setLook(id: string) {
		const { look: _drop, ...rest } = doc;
		void save(id ? { ...rest, look: id } : rest);
	}

	const inUse = (at: string | null) => inUseAt(at, clock.now);
	const ago = (at: string | null) =>
		!at ? 'Not set up yet' : inUse(at) ? 'In use now' : `Seen ${agoOf(at)}`;
	const facts = $derived(
		`Screens for the house that show only the pages you choose${
			list ? ` · ${list.length === 1 ? 'one display' : `${list.length} displays`}` : ''
		}${list?.some((d) => inUse(d.last_used_at)) ? ` · ${list.filter((d) => inUse(d.last_used_at)).length} in use now` : ''}${
			waiting.length > 0 ? ` · ${waiting.length === 1 ? 'one' : waiting.length} waiting` : ''
		}`
	);
	const REST: { value: Rest['show']; label: string }[] = [
		{ value: 'frame', label: 'A picture frame' },
		{ value: 'clock', label: 'A clock' },
		{ value: 'dark', label: 'Nothing: dark' }
	];
	const AFTER = [
		{ value: 0, label: 'Never' },
		...[2, 5, 15, 30].map((m) => ({ value: m, label: `${m} min` }))
	];
	const EVERY: [number, string][] = [
		[10, '10 seconds'],
		[30, '30 seconds'],
		[60, 'A minute'],
		[300, '5 minutes']
	];
</script>

{#snippet newForm()}
	<form class="new" onsubmit={create}>
		<input
			class="hc-input"
			bind:value={name}
			placeholder="A name, like Hall tablet"
			aria-label="New display's name"
		/>
		<button type="submit" class="hc-btn" disabled={name.trim() === ''}>Make a key</button>
	</form>
{/snippet}

{#if !session.isAdmin}
	<p class="quiet">{notAdmin('Displays are for admins.', 'manage displays')}</p>
{:else}
	<SettingsPage title="Displays" {facts}>
		{#snippet actions()}
			<!-- Not offered when homeCore wouldn't list them: it would refuse a new one too. -->
			{#if !unlisted}
				<button type="button" class="hc-btn go" onclick={() => (adding = true)}
					><Plus size={16} aria-hidden="true" />Add a display</button
				>
			{/if}
		{/snippet}

		{#if trouble}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{trouble}</span></div>
		{/if}

		{#if unheard}
			<div class="hc-notice" role="alert"><span class="hc-notice-text">{unheard}</span></div>
		{/if}

		{#if asked && heard && !waiting.some((w) => w.code === asked) && added === null}
			<div class="hc-notice" role="status">
				<span class="hc-notice-text"
					>No screen is waiting with the code <span class="mono">{spoken(asked)}</span>. It may have
					run out: on the tablet, choose Get a new code.</span
				>
			</div>
		{/if}

		{#if added}
			<div class="hc-notice" role="status">
				<span class="hc-notice-text"
					>{added} is added. The tablet opens its pages by itself in a few seconds.</span
				>
				<button type="button" class="hc-btn quiet" onclick={() => (added = null)}>OK</button>
			</div>
		{/if}

		{#each queue as w (w.code)}
			{@const draft = drafts[w.code]}
			<section class="hc-panel waiting" aria-label={`Screen waiting with code ${spoken(w.code)}`}>
				<div class="hc-panel-head">
					<h2 class="hc-section-title">A screen is waiting</h2>
					<span class="hc-state tag on">Asked {askedAgo(w.asked_at, now)}</span>
				</div>
				<div class="hc-panel-body pair">
					<div class="who">
						<span class="code">{spoken(w.code)}</span>
						<span class="hc-small">Check it matches the code on the screen</span>
						<span class="hc-small"
							>{browserOf(w.agent)} · <span class="mono">{w.address}</span></span
						>
					</div>
					{#if draft}
						<div class="what">
							<DisplayNew
								bind:name={draft.name}
								bind:pages={draft.pages}
								{choices}
								busy={answering === w.code}
								go="Add this display"
								onsubmit={() => answer(w, true)}
							>
								<button
									type="button"
									class="hc-btn quiet"
									disabled={answering === w.code}
									onclick={() => answer(w, false)}>Not mine</button
								>
							</DisplayNew>
						</div>
					{/if}
				</div>
			</section>
		{/each}

		{#if adding && !unlisted}
			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-section-title">Add a display</h2>
					<button type="button" class="hc-btn quiet small" onclick={() => (adding = false)}
						>Close</button
					>
				</div>
				<div class="hc-panel-body how">
					<ol class="steps">
						<li>
							On the tablet, open <code>{setupAddress(location.origin)}</code>, or scan this with
							it. The sign-in page links there too.
						</li>
						<li>It shows a short code and appears on this page.</li>
						<li>Name it, choose its pages, and add it. Nothing is typed on the tablet.</li>
					</ol>
					<QrCode
						text={setupAddress(location.origin)}
						label="The address to open on the tablet"
						size={132}
					/>
				</div>
				<div class="hc-panel-body mine">
					<div>
						<h3>Use this screen</h3>
						<p class="hc-small">
							If this is the screen you are mounting, make it the display now. You are signed out
							here, and it shows only the pages chosen.
						</p>
					</div>
					<DisplayNew
						bind:name={mine.name}
						bind:pages={mine.pages}
						{choices}
						busy={becoming}
						go="Make this screen a display"
						onsubmit={useThis}
					/>
				</div>
				<details class="hc-panel-body other">
					<summary>Other ways</summary>
					<p class="hc-small">
						Make a key and paste it on the tablet, under Other ways. It is shown once.
					</p>
					{@render newForm()}
				</details>
			</section>
		{/if}

		{#if made}
			<section class="hc-panel key" role="status">
				<div class="hc-panel-head">
					<h2 class="hc-section-title">{made.name} is ready</h2>
					<span class="hc-state tag good">Made</span>
				</div>
				<div class="hc-panel-body steps">
					<p>On the tablet, open</p>
					<code>{location.origin}/display</code>
					<p>choose Other ways, and enter this key. It is shown only now.</p>
					<code class="token">{made.token}</code>
					<div class="row">
						<button
							type="button"
							class="hc-btn"
							onclick={async () => (copied = (await copyText(made!.token)) ? 'yes' : 'no')}
							>{copied === 'yes' ? 'Copied' : 'Copy the key'}</button
						>
						<button
							type="button"
							class="hc-btn quiet"
							onclick={() => ((made = null), (copied = ''))}>Done</button
						>
					</div>
					{#if copied === 'no'}<p role="alert">
							The browser wouldn’t copy it. Select the key above and copy it by hand.
						</p>{/if}
				</div>
			</section>
		{/if}

		{#if list === null}
			{#if unlisted}
				<div class="hc-notice" role="alert"><span class="hc-notice-text">{unlisted}</span></div>
			{:else}
				<p class="quiet" role="status">Loading displays…</p>
			{/if}
		{:else if list.length === 0}
			<section class="hc-panel">
				<div class="hc-empty">
					<strong>No displays yet</strong>
					A display is a screen for the house, like a kitchen panel or a hall tablet. It isn't anybody's
					account and can never change settings.
					{#if !adding}
						<button type="button" class="hc-btn go" onclick={() => (adding = true)}
							><Plus size={16} aria-hidden="true" />Add a display</button
						>
					{/if}
				</div>
			</section>
		{:else}
			<ul class="cards">
				{#each list as d (d.id)}
					{@const tabs = tabsOf(d.id)}
					{@const known = d.id === open || d.id in docs}
					<li class="hc-panel display" class:lit={inUse(d.last_used_at)}>
						<div class="card">
							<DisplayScreen {tabs} {known} lit={inUse(d.last_used_at)} />
							<div class="about">
								<button
									type="button"
									class="name"
									aria-expanded={open === d.id}
									onclick={() => edit(d)}
								>
									{d.name}
								</button>
								<span
									class="hc-state"
									class:good={inUse(d.last_used_at)}
									class:off={!inUse(d.last_used_at)}>{ago(d.last_used_at)}</span
								>
								{#if known}
									<span class="hc-small"
										>{tabs.length === 1 ? 'One page' : `${tabs.length} pages`}: {tabs
											.map((t) => t.label)
											.join(', ')}</span
									>
									<span class="hc-small">{restWord(d.id)}</span>
								{:else}
									<span class="hc-small">Its pages, look and what it shows at rest</span>
								{/if}
								<span class="acts">
									<button type="button" class="hc-btn small" onclick={() => edit(d)}
										>{#if open === d.id}<ChevronDown
												size={15}
												aria-hidden="true"
											/>Close{:else}<ChevronRight size={15} aria-hidden="true" />Set up{/if}</button
									>
									<button type="button" class="hc-btn small danger" onclick={() => remove(d)}
										>Delete</button
									>
								</span>
							</div>
						</div>
						{#if open === d.id}
							<div class="edit">
								{#if core.since('0.1.81')}
									<form
										class="rename"
										onsubmit={(e) => {
											e.preventDefault();
											void rename(d);
										}}
									>
										<label class="hc-field">
											<span class="hc-label">Name</span>
											<input
												class="hc-input"
												bind:value={newName}
												aria-label={`${d.name}'s name`}
											/>
										</label>
										<button
											type="submit"
											class="hc-btn"
											disabled={newName.trim() === '' || newName.trim() === d.name}>Rename</button
										>
									</form>
								{/if}

								<div class="part">
									<p class="hc-eyebrow">Its pages, in order</p>
									<ol class="pages">
										{#each chosen as t, i (t.key)}
											<li>
												<span class="pg"
													>{t.label}{#if i === 0}<span class="hc-state tag info">First</span
														>{/if}</span
												>
												<button
													type="button"
													class="hc-btn icon quiet"
													aria-label={`Move ${t.label} up`}
													disabled={i === 0}
													onclick={() =>
														setPages(
															nudgeFavourite(
																chosen.map((c) => c.key),
																t.key,
																-1
															)
														)}><ArrowUp size={16} /></button
												>
												<button
													type="button"
													class="hc-btn icon quiet"
													aria-label={`Move ${t.label} down`}
													disabled={i === chosen.length - 1}
													onclick={() =>
														setPages(
															nudgeFavourite(
																chosen.map((c) => c.key),
																t.key,
																1
															)
														)}><ArrowDown size={16} /></button
												>
												<button
													type="button"
													class="hc-btn icon quiet"
													aria-label={`Take ${t.label} off`}
													disabled={chosen.length === 1}
													onclick={() =>
														setPages(chosen.map((c) => c.key).filter((k) => k !== t.key))}
													><X size={16} /></button
												>
											</li>
										{/each}
									</ol>
									<select
										class="hc-select"
										aria-label="Add a page"
										value=""
										onchange={(e) => {
											const v = e.currentTarget.value;
											if (v) void setPages([...chosen.map((c) => c.key), v]);
											e.currentTarget.value = '';
										}}
									>
										<option value="" disabled>Add a page…</option>
										{#each choices.filter((c) => !chosen.some((t) => t.key === c.key)) as c (c.key)}
											<option value={c.key}>{c.label}</option>
										{/each}
									</select>
								</div>

								<div class="part">
									<p class="hc-eyebrow">As a kiosk</p>
									<label class="hc-field">
										<span class="hc-label">Look</span>
										<select
											class="hc-select"
											value={doc.look ?? ''}
											onchange={(e) => setLook(e.currentTarget.value)}
										>
											<option value="">The house’s ({houseLook.name})</option>
											{#each looks as l (l.id)}
												<option value={l.id}>{l.name}</option>
											{/each}
										</select>
									</label>
									<label class="check"
										><input
											type="checkbox"
											class="hc-switch"
											checked={doc.kiosk?.awake !== false}
											onchange={(e) => setKiosk({ awake: e.currentTarget.checked })}
										/> Keep the screen on</label
									>
									<label class="check"
										><input
											type="checkbox"
											class="hc-switch"
											checked={doc.kiosk?.night === true}
											onchange={(e) => setKiosk({ night: e.currentTarget.checked })}
										/> Dark while Night Mode is on</label
									>
									<div class="check">
										<label class="check"
											><input
												type="checkbox"
												class="hc-switch"
												checked={!!doc.kiosk?.reload}
												onchange={(e) =>
													setKiosk({ reload: e.currentTarget.checked ? '04:00' : null })}
											/> Reload every day at</label
										>
										{#if doc.kiosk?.reload}
											<TimeField
												value={doc.kiosk.reload}
												label="Reload at"
												optional
												onchange={(v) => setKiosk({ reload: v || null })}
											/>
										{/if}
									</div>
								</div>

								<div class="part">
									<p class="hc-eyebrow">At rest</p>
									<div class="hc-field">
										<span class="hc-label">When nobody’s touched it for</span>
										<div class="hc-seg" role="group" aria-label="When nobody’s touched it for">
											{#each AFTER as o (o.value)}
												<button
													type="button"
													aria-pressed={r.after === o.value}
													onclick={() => setRest({ after: o.value })}>{o.label}</button
												>
											{/each}
										</div>
										{#if r.after === 0}<span class="hc-small">It stays on its page.</span>{/if}
									</div>
									{#if r.after > 0}
										<div class="hc-field">
											<span class="hc-label">It shows</span>
											<div class="hc-seg" role="group" aria-label="It shows">
												{#each REST as o (o.value)}
													<button
														type="button"
														aria-pressed={r.show === o.value}
														onclick={() => setRest({ show: o.value })}>{o.label}</button
													>
												{/each}
											</div>
										</div>
										{#if r.show === 'frame'}
											<label class="hc-field">
												<span class="hc-label">Pictures from</span>
												<select
													class="hc-select"
													value={r.album}
													onchange={(e) => setRest({ album: e.currentTarget.value })}
												>
													<option value="">All the household’s</option>
													{#each [...new Set( [...pictures.albums, ...(r.album ? [r.album] : [])] )] as a (a)}
														<option value={a}>The {a} album</option>
													{/each}
												</select>
											</label>
											<div class="hc-field">
												<span class="hc-label">Each picture for</span>
												<div class="hc-seg" role="group" aria-label="Each picture for">
													{#each EVERY as [secs, l] (secs)}
														<button
															type="button"
															aria-pressed={r.every === secs}
															onclick={() => setRest({ every: secs })}>{l}</button
														>
													{/each}
												</div>
											</div>
											<label class="check"
												><input
													type="checkbox"
													class="hc-switch"
													checked={r.time}
													onchange={(e) => setRest({ time: e.currentTarget.checked })}
												/> The time over it</label
											>
											<p class="hc-small">
												Only everyone’s pictures: anyone walking by sees it. A video plays once,
												silent, then it moves on. <a href="/settings/pictures">Pictures</a> puts pictures
												in albums.
											</p>
										{/if}
									{/if}
								</div>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
			<p class="hc-small foot">
				Anyone with a PIN can unlock a display for a few minutes (set a PIN on Me).
			</p>
		{/if}
	</SettingsPage>
{/if}

<style>
	.new,
	.rename {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-2);
	}
	.new .hc-input {
		flex: 1 1 220px;
		max-width: 360px;
	}
	.steps {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
	}
	.steps p {
		margin: 0;
	}
	ol.steps {
		flex: 1 1 300px;
		margin: 0;
		padding-left: var(--space-5);
		font-size: var(--text-body);
		line-height: 22px;
	}
	.waiting {
		border-color: var(--state-on-ink);
	}
	.pair,
	.how {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-6);
	}
	.how {
		align-items: center;
	}
	.who {
		flex: 0 1 240px;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.what {
		flex: 1 1 320px;
		min-width: 0;
	}
	.code {
		font-family: var(--font-num);
		font-size: var(--text-title);
		line-height: 34px;
		font-weight: 600;
		letter-spacing: 0.06em;
		white-space: nowrap;
	}
	.mono {
		font-family: var(--font-num);
	}
	.mine {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		border-top: 1px solid var(--card-line);
	}
	.mine h3 {
		margin: 0;
		font-size: var(--text-row);
		font-weight: 600;
	}
	.mine p {
		margin: 2px 0 0;
		max-width: 520px;
	}
	.other {
		border-top: 1px solid var(--card-line);
	}
	.other summary {
		color: var(--accent);
		font-size: var(--text-note);
		font-weight: 600;
		cursor: pointer;
	}
	.other p {
		margin: var(--space-2) 0;
	}
	code {
		padding: 6px var(--space-3);
		border-radius: var(--r-s);
		background: var(--surface-2);
		font-family: var(--font-num);
		font-size: var(--text-note);
		overflow-wrap: anywhere;
	}
	.token {
		font-size: var(--text-row);
		font-weight: 600;
	}
	.row {
		display: flex;
		gap: var(--space-2);
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 460px), 1fr));
		gap: var(--space-3);
		align-items: start;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	/* One being set up takes the row, so its form has room. */
	.display:has(.edit) {
		grid-column: 1 / -1;
	}
	.display.lit {
		border-color: var(--state-on);
	}
	.card {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-4);
		padding: var(--space-4);
	}
	.about {
		flex: 1 1 200px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-2);
	}
	.name {
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		font-size: var(--text-row);
		font-weight: 700;
		text-align: left;
		cursor: pointer;
	}
	.name:hover {
		text-decoration: underline;
	}
	.edit {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
		gap: var(--space-5);
		padding: var(--space-4);
		border-top: 1px solid var(--card-line);
		background: color-mix(in srgb, var(--surface-2) 40%, transparent);
	}
	.rename {
		grid-column: 1 / -1;
	}
	.part {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		min-width: 0;
	}
	.part .hc-select {
		max-width: 100%;
	}
	.pages {
		align-self: stretch;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.pages li {
		display: flex;
		align-items: center;
		gap: 2px;
		min-height: var(--row);
		border-top: 1px solid var(--card-line);
	}
	.pages li:first-child {
		border-top: 0;
	}
	.pg {
		flex: 1;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
		font-size: var(--text-body);
		font-weight: 600;
	}
	.check {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-body);
	}
	.foot,
	.quiet {
		margin: 0;
	}
	.quiet {
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
</style>
