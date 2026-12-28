<!--
	Rooms (D10, A1): the house's rooms, one at a time — its name as typed, its
	icon and place on Home, the devices in it, and merging or deleting it.
	Names, merges and deletes are homeCore's (H1); order and icons are the
	household's presentation, kept by the UI server (M1).
-->
<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import Plus from '@lucide/svelte/icons/plus';
	import { rooms } from '#lib/rooms.svelte.js';
	import { devices } from '#lib/devices.svelte.js';
	import { displayName } from '#lib/devices.js';
	import { household } from '#lib/household.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { wide } from '#lib/wide.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { byRoom } from '#lib/summary.js';
	import { kindLabel } from '#lib/inventory.js';
	import { kindOf } from '#lib/card.js';
	import { addChange, homeRoomOrder, nudge, ref } from '#lib/layers.js';
	import { createRoom, deleteRoom, mergeRoom, renameRoom } from '#lib/admin.js';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import ListDetail from '#lib/components/admin/ListDetail.svelte';
	import RoomIcon, { ROOM_ICONS, type RoomIconName } from '#lib/components/RoomIcon.svelte';
	import PicturePicker from '#lib/components/PicturePicker.svelte';
	import RoomThumb from '#lib/components/admin/RoomThumb.svelte';
	import { isVideo, sized, type Picked } from '#lib/pictures.svelte.js';
	import {
		choiceLabel,
		degrees,
		roomChoice,
		roomReadings,
		temperatureChoices,
		withRoomTemperature
	} from '#lib/roomBox.js';

	const members = $derived(byRoom(devices.byId, rooms.list));
	const countOf = (id: string) => members.get(id)?.length ?? 0;
	const sorted = $derived([...rooms.list].sort((a, b) => a.name.localeCompare(b.name)));

	// ---- which room ----
	const asked = $derived(page.url.searchParams.get('r'));
	const room = $derived(
		rooms.list.find((r) => r.id === asked) ?? (wide.current ? sorted[0] : undefined)
	);
	const open = (id: string | null) =>
		goto(id ? `?r=${encodeURIComponent(id)}` : '/settings/rooms', {
			replace: wide.current,
			reset: !wide.current
		});
	// On a phone the chosen room is the page: its name is the title, Rooms the way back.
	const alone = $derived(!wide.current && asked !== null && room !== undefined);
	$effect(() =>
		alone ? heading.show(null, { href: '/settings/rooms', label: 'Rooms' }) : undefined
	);
	const title = $derived(alone ? (room?.name ?? 'Room') : 'Rooms');
	const empty = $derived(rooms.list.filter((r) => countOf(r.id) === 0).length);
	const facts = $derived(
		alone
			? undefined
			: `The house's rooms: names, icons, photos and their place on Home · ${
					rooms.list.length === 1 ? 'one room' : `${rooms.list.length} rooms`
				}${empty > 0 ? ` · ${empty} with nothing in ${empty === 1 ? 'it' : 'them'}` : ''}`
	);
	let adding = $state(false);
	let nameInput = $state<HTMLInputElement>();
	$effect(() => {
		if (adding) nameInput?.focus();
	});
	$effect(() => {
		// Fresh state for each room.
		void room?.id;
		merging = false;
		draft = null;
		note = null;
		picking = false;
	});

	// ---- Home's order (only rooms with something in them are on Home) ----
	const onHome = $derived(
		homeRoomOrder(
			rooms.list.filter((r) => countOf(r.id) > 0),
			(r) => ref.room(r.id),
			household.changes('home')
		)
	);
	const refs = $derived(onHome.shown.map((r) => ref.room(r.id)));
	const place = $derived(room ? refs.indexOf(ref.room(room.id)) : -1);
	function move(by: -1 | 1) {
		if (!room) return;
		const change = nudge(refs, ref.room(room.id), by);
		if (!change) return;
		void household.change((d) => ({
			...d,
			pages: { ...d.pages, home: addChange(d.pages?.home, change) }
		}));
	}

	// ---- name and icon ----
	let draft = $state<string | null>(null);
	let note = $state<string | null>(null);
	let picking = $state(false);
	async function rename() {
		if (!room || draft === null) return;
		const next = draft.trim();
		if (next === '' || next === room.name) return void (draft = null);
		const err = await renameRoom(room.id, next);
		note = err ?? 'Renamed.';
		if (!err) draft = null;
	}
	function setIcon(icon: RoomIconName) {
		if (!room) return;
		const id = room.id;
		void household.change((d) => ({ ...d, icons: { ...d.icons, [id]: icon } }));
		picking = false;
	}

	// ---- its photo (design 15): behind its header and its box on Home ----
	let choosingPhoto = $state(false);
	const photo = $derived(room ? household.photoOf(room.id) : undefined);
	function setPhoto(p: Picked | null) {
		if (!room) return;
		const id = room.id;
		void household.change((d) => {
			const { [id]: _gone, ...rest } = d.photos ?? {};
			return {
				...d,
				photos: p ? { ...rest, [id]: { src: p.url, focus: p.focus, dim: p.dim } } : rest
			};
		});
	}

	// ---- new room ----
	let newName = $state('');
	let newNote = $state<string | null>(null);
	async function add(e: SubmitEvent) {
		e.preventDefault();
		const name = newName.trim();
		if (name === '') return;
		const err = await createRoom(name);
		newNote = err ?? `${name} is ready. Put devices in it from Devices.`;
		if (err === null) {
			adding = false;
			newName = '';
			const made = rooms.list.find((r) => r.name === name);
			if (made) void open(made.id);
		}
	}

	// ---- merge ----
	let merging = $state(false);
	let into = $state('');
	const target = $derived(rooms.list.find((r) => r.id === into));
	async function merge() {
		if (!room || !target) return;
		const from = room;
		const err = await mergeRoom(from.id, target.id);
		note = err;
		if (!err || err.startsWith('Merged')) void open(target.id);
	}

	// ---- delete ----
	// ---- what's in it, at a glance ----
	const inRoom = $derived(room ? (members.get(room.id) ?? []) : []);
	const offline = $derived(inRoom.filter((d) => !d.available).length);

	// ---- where its temperature comes from: its thermostat, its sensors, or one chosen ----
	const thermometers = $derived(temperatureChoices(inRoom));
	const tempFrom = $derived(
		room ? roomChoice(household.doc.roomTemperature?.[room.id], inRoom) : 'auto'
	);
	const tempNow = $derived(
		room
			? degrees(
					roomReadings(inRoom, devices.byId, {}, household.doc.roomTemperature?.[room.id])
						.temperature
				)
			: undefined
	);
	function temperatureFrom(v: string) {
		if (!room) return;
		const id = room.id;
		void household.change((d) => withRoomTemperature(d, id, v));
	}
	const kinds = $derived.by(() => {
		const by = new Map<string, number>();
		for (const d of inRoom) {
			const k = kindLabel(kindOf(d));
			by.set(k, (by.get(k) ?? 0) + 1);
		}
		return [...by.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
	});

	async function remove() {
		if (!room) return;
		const n = countOf(room.id);
		const yes = await ask({
			title: `Delete ${room.name}?`,
			lost: [
				n === 0
					? 'It has no devices.'
					: `Its ${n === 1 ? 'device ends' : `${n} devices end`} up in no room.`,
				...(room.namedBy === 'bridge'
					? [
							'A plugin named this room, and will make it again on its next report. Merging it into another room stops that.'
						]
					: [])
			],
			go: 'Delete',
			danger: true
		});
		if (!yes) return;
		const err = await deleteRoom(room.id);
		if (err) return void (note = err);
		void open(null);
	}
</script>

{#if !session.can('areas:write') && !session.can('content:write')}
	<p class="quiet">Settings are for people who may change the house.</p>
{:else}
	<SettingsPage {title} {facts}>
		{#snippet actions()}
			{#if !alone}
				<button type="button" class="hc-btn go" onclick={() => (adding = true)}
					><Plus size={16} aria-hidden="true" />New room</button
				>
			{/if}
		{/snippet}
		<ListDetail chosen={asked !== null && room !== undefined} label="Rooms">
			{#snippet list()}
				{#if adding}
					<form class="new" onsubmit={add}>
						<input
							class="hc-input"
							bind:this={nameInput}
							bind:value={newName}
							placeholder="New room, as you’d say it"
							aria-label="New room"
						/>
						<button type="submit" class="hc-btn go small" disabled={newName.trim() === ''}
							>Add</button
						>
						<button type="button" class="hc-btn quiet small" onclick={() => (adding = false)}
							>Cancel</button
						>
					</form>
				{/if}
				{#if newNote}<p class="hc-small note" role="status">{newNote}</p>{/if}
				{#if sorted.length === 0}
					<div class="hc-panel">
						<div class="hc-empty">
							<strong>No rooms yet</strong>
							Rooms group devices the way the house is laid out. Plugins bring their own; add yours here.
							<button type="button" class="hc-btn go" onclick={() => (adding = true)}
								><Plus size={16} aria-hidden="true" />New room</button
							>
						</div>
					</div>
				{/if}
				<ul class="rooms">
					{#each sorted as r (r.id)}
						{@const n = countOf(r.id)}
						<li>
							<a
								class="hc-pick"
								href={`?r=${encodeURIComponent(r.id)}`}
								aria-current={room?.id === r.id ? 'page' : undefined}
								onclick={(e) => {
									e.preventDefault();
									void open(r.id);
								}}
							>
								<RoomThumb room={r} />
								<span class="text"
									><strong>{r.name}</strong><span class="hc-small"
										>{n === 0 ? 'Nothing in it' : n === 1 ? 'One device' : `${n} devices`}</span
									></span
								>
							</a>
						</li>
					{/each}
				</ul>
			{/snippet}
			{#snippet detail()}
				{#if room}
					<section class="hc-panel">
						<div class="view"><RoomThumb {room} big /></div>
						<div class="hc-panel-head head">
							<button
								type="button"
								class="hc-btn icon"
								aria-label={`Icon for ${room.name}`}
								aria-expanded={picking}
								onclick={() => (picking = !picking)}
								><RoomIcon name={household.iconOf(room.id)} size={20} /></button
							>
							<div class="who">
								<input
									class="title"
									value={draft ?? room.name}
									aria-label="Room name"
									oninput={(e) => (draft = e.currentTarget.value)}
									onblur={rename}
									onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
								/>
								<p class="hc-small">
									{room.namedBy === 'bridge'
										? 'Named by a plugin'
										: room.namedBy === 'guessed'
											? 'Named by homeCore from a plugin’s short name'
											: 'Named by a person'}
								</p>
							</div>
							<span class="hc-state tag" class:good={place >= 0} class:off={place < 0}
								>{place >= 0 ? 'On Home' : 'Not on Home'}</span
							>
						</div>
						<div class="hc-panel-body body">
							{#if note}<p class="hc-small" role="status">{note}</p>{/if}
							{#if picking}
								<div class="icons" role="radiogroup" aria-label={`Icon for ${room.name}`}>
									{#each Object.entries(ROOM_ICONS) as [key, v] (key)}
										<button
											type="button"
											role="radio"
											aria-checked={(household.iconOf(room.id) ?? 'house') === key}
											aria-label={v.label}
											title={v.label}
											onclick={() => setIcon(key as RoomIconName)}><RoomIcon name={key} /></button
										>
									{/each}
								</div>
							{/if}

							<div class="hc-stats">
								<div class="hc-stat">
									<span class="hc-eyebrow">Devices</span>
									<span class="hc-stat-value">{inRoom.length}</span>
									<span class="hc-small"
										>{kinds.length === 0
											? 'Nothing in it yet'
											: kinds
													.slice(0, 3)
													.map(([k, n]) => `${n} ${k.toLowerCase()}`)
													.join(', ')}</span
									>
								</div>
								<div class="hc-stat">
									<span class="hc-eyebrow">Offline</span>
									<span class="hc-stat-value">{offline}</span>
									<span class="hc-state" class:good={offline === 0} class:bad={offline > 0}
										>{offline === 0 ? 'All answering' : 'Need a look'}</span
									>
								</div>
								<div class="hc-stat">
									<span class="hc-eyebrow">Place on Home</span>
									{#if place >= 0}
										<span class="hc-stat-value">{place + 1} of {refs.length}</span>
										<span class="order">
											<button
												type="button"
												class="hc-btn icon small"
												aria-label="Earlier on Home"
												disabled={place === 0}
												onclick={() => move(-1)}><ArrowUp size={16} /></button
											>
											<button
												type="button"
												class="hc-btn icon small"
												aria-label="Later on Home"
												disabled={place === refs.length - 1}
												onclick={() => move(1)}><ArrowDown size={16} /></button
											>
										</span>
									{:else}
										<span class="hc-stat-value">None</span>
										<span class="hc-small"
											>{inRoom.length === 0
												? 'Nothing is in it yet.'
												: 'Hidden. Show it again from Home’s Edit.'}</span
										>
									{/if}
								</div>
							</div>

							<div class="photo-row">
								{#if photo}<img
										src={sized(photo.src, isVideo(photo.src) ? 'poster' : 'tile')}
										alt=""
									/>{/if}
								<div class="photo-words">
									<strong>Photo</strong>
									<span class="hc-small"
										>{photo
											? 'Behind its header and its box on Home, for everyone.'
											: 'None: the look draws it. A photo goes behind its header and its box on Home.'}</span
									>
								</div>
								<button type="button" class="hc-btn" onclick={() => (choosingPhoto = true)}
									>{photo ? 'Change' : 'Choose a photo'}</button
								>
							</div>
							{#if choosingPhoto}
								<PicturePicker
									title={`A photo for ${room.name}`}
									value={photo ? { url: photo.src, focus: photo.focus, dim: photo.dim } : undefined}
									shared
									over
									pick={(p) => setPhoto(p)}
									clear={() => setPhoto(null)}
									close={() => (choosingPhoto = false)}
								/>
							{/if}

							{#if thermometers.length > 0}
								<div class="photo-row">
									<span class="temp-now" aria-hidden="true">{tempNow ?? '··'}</span>
									<div class="photo-words">
										<strong>Temperature</strong>
										<span class="hc-small"
											>{tempFrom === 'auto'
												? 'Automatic: its thermostat if it has one, else its temperature sensors.'
												: tempFrom === 'none'
													? 'This room shows no temperature.'
													: 'Home and the room’s header show this reading, for everyone.'}</span
										>
									</div>
									<select
										class="hc-select temp-from"
										aria-label={`Where ${room.name}’s temperature comes from`}
										value={tempFrom}
										onchange={(e) => temperatureFrom(e.currentTarget.value)}
									>
										<option value="auto">Automatic</option>
										{#each thermometers as d (d.device_id)}
											<option value={d.device_id}>{choiceLabel(d)}</option>
										{/each}
										<option value="none">Don’t show</option>
									</select>
								</div>
							{/if}

							<dl class="hc-kv">
								<dt>Short name</dt>
								<dd><code>{room.slug}</code></dd>
								<dt>Also known as</dt>
								<dd>{room.aliases.length ? room.aliases.join(', ') : 'Nothing else'}</dd>
							</dl>

							{#if merging}
								<div class="merge" role="group" aria-label="Merge">
									<label class="hc-field">
										<span class="hc-label">Merge {room.name} into</span>
										<select class="hc-select" bind:value={into}>
											<option value="" disabled>Choose a room…</option>
											{#each sorted.filter((r) => r.id !== room.id) as r (r.id)}
												<option value={r.id}>{r.name}</option>
											{/each}
										</select>
									</label>
									{#if target}
										<ul>
											<li>
												Its {countOf(room.id) === 1
													? 'device moves'
													: `${countOf(room.id)} devices move`} to
												{target.name}, which then has {countOf(room.id) + countOf(target.id)}.
											</li>
											<li>
												A plugin that still says “{room.slug}” puts its devices in {target.name} from
												now on, instead of making {room.name} again.
											</li>
											<li>
												Anything that pointed at {room.name} (its place on Home, a display’s page, someone’s
												phone bar) points at {target.name} instead.
											</li>
										</ul>
									{/if}
									<div class="buttons">
										<button type="button" class="hc-btn quiet" onclick={() => (merging = false)}
											>Cancel</button
										>
										<button type="button" class="hc-btn go" disabled={!target} onclick={merge}
											>{target ? `Merge into ${target.name}` : 'Merge'}</button
										>
									</div>
								</div>
							{/if}
						</div>

						<div class="hc-panel-head">
							<p class="hc-eyebrow uses">
								{inRoom.length === 0
									? 'No devices'
									: inRoom.length === 1
										? 'One device'
										: `${inRoom.length} devices`}
							</p>
						</div>
						{#if inRoom.length === 0}
							<p class="hc-small pad">Put devices in it from Devices.</p>
						{:else}
							<ul class="hc-list">
								{#each inRoom.toSorted( (a, b) => displayName(a).localeCompare(displayName(b)) ) as d (d.device_id)}
									<li class="hc-item">
										<a
											class="hc-item-body"
											href={`/settings/devices/${encodeURIComponent(d.device_id)}?from=${encodeURIComponent(`room:${room.id}`)}`}
											>{displayName(d)}</a
										>
										<span class="hc-small">{kindLabel(kindOf(d))}</span>
										{#if !d.available}<span class="hc-state bad">Offline</span>{/if}
									</li>
								{/each}
							</ul>
						{/if}
						<div class="foot">
							<button type="button" class="hc-btn" onclick={() => ((merging = true), (into = ''))}
								>Merge into another room</button
							>
							<button type="button" class="hc-btn danger" onclick={remove}>Delete</button>
						</div>
					</section>
				{/if}
			{/snippet}
		</ListDetail>
	</SettingsPage>
{/if}

<style>
	.new {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-bottom: var(--space-2);
	}
	.new input {
		flex: 1 1 140px;
	}
	.note {
		margin: 0 0 var(--space-2);
	}
	.rooms {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.text {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}
	.view {
		padding: var(--space-3) var(--space-3) 0;
	}
	.head {
		flex-wrap: wrap;
		gap: var(--space-3);
	}
	.who {
		flex: 1 1 200px;
		min-width: 0;
	}
	.who p,
	.pad,
	.uses {
		margin: 0;
	}
	.pad {
		padding: 0 var(--space-4) var(--space-4);
	}
	.title {
		width: 100%;
		min-width: 0;
		padding: 2px 6px;
		margin-left: -6px;
		border: 1px solid transparent;
		border-radius: var(--r-s);
		background: none;
		color: var(--ink);
		font: inherit;
		font-size: var(--text-section);
		font-weight: 700;
	}
	.title:hover,
	.title:focus {
		border-color: var(--line-strong);
		background: var(--surface);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.icons {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.icons button {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 40px;
		height: 40px;
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		cursor: pointer;
	}
	.icons button[aria-checked='true'] {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.order {
		display: flex;
		gap: var(--space-2);
	}
	.photo-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		padding-top: var(--space-4);
		border-top: 1px solid var(--card-line);
	}
	.photo-row img {
		width: 96px;
		height: 60px;
		border-radius: var(--r-s);
		object-fit: cover;
	}
	.temp-now {
		width: 96px;
		flex: none;
		font-family: var(--font-num);
		font-size: 28px;
		font-weight: 600;
		line-height: 60px;
		text-align: center;
		border-radius: var(--r-s);
		background: var(--surface-2);
	}
	.temp-from {
		flex: 0 1 240px;
		min-width: 0;
	}
	.photo-words {
		display: flex;
		flex-direction: column;
		flex: 1 1 200px;
		min-width: 0;
	}
	.merge {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--r-m);
		background: var(--surface-2);
	}
	.merge ul {
		margin: 0;
		padding-left: 18px;
		font-size: var(--text-note);
		color: var(--ink-2);
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: var(--space-2);
	}
	.hc-item a {
		color: var(--ink);
		text-decoration: none;
	}
	.hc-item a:hover {
		text-decoration: underline;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border-top: 1px solid var(--card-line);
	}
	.quiet {
		color: var(--ink-muted);
	}
</style>
