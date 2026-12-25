<!--
	Looks of one's own (13 §11, §12.3): the house's on Settings › Look, a
	person's on Me. Make a copy of a look to start one, save a look to a file
	to share it, add one from a file (made in another homeCore, or offline in
	code), remove one. Changing what a look chooses is the look editor's
	(step 4); until then a copy draws as the look it was made from.
-->
<script lang="ts">
	import { copyOf, fromFile, hasCode, lookFile, newLookId, type Look } from '#lib/looks/model.js';

	let {
		label,
		own,
		all,
		chosen,
		save,
		pick,
		editHref,
		admin
	}: {
		label: string;
		/** The looks kept here (the house's, or the person's own). */
		own: readonly Look[];
		/** Every look there is, so a copy's id and an added look's are new. */
		all: readonly Look[];
		/** The look chosen now: what "Make a copy" and "Save to a file" start from. */
		chosen: Look;
		/** Keep these as the looks here. */
		save: (looks: Look[]) => void;
		/** Choose a look just made or added. */
		pick: (id: string) => void;
		/** Where a look kept here is changed (the look editor). */
		editHref: (id: string) => string;
		/** Whether this person may add code (13 §6.4): someone who may install plugins. */
		admin: boolean;
	} = $props();

	let name = $state('');
	let said = $state('');
	let trouble = $state('');

	function copy() {
		const from = chosen;
		const l = copyOf(from, name.trim() || `${from.name} copy`, all);
		save([...own, l]);
		pick(l.id);
		said = `${l.name} made from ${from.name}, and chosen. Change it to make it your own.`;
		name = '';
	}

	function download(l: Look) {
		const url = URL.createObjectURL(new Blob([lookFile(l)], { type: 'application/json' }));
		const a = Object.assign(document.createElement('a'), {
			href: url,
			download: `${l.id}.homecore-look.json`
		});
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	async function add(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!file) return;
		trouble = said = '';
		const got = fromFile(await file.text(), all);
		if (typeof got === 'string') {
			trouble = got;
			return;
		}
		if (hasCode(got) && !admin) {
			trouble = `${got.name} has drawings with code, so only someone who may install plugins can add it.`;
			return;
		}
		// Another of the same id here already: kept beside it under a new one.
		const l = all.some((x) => x.id === got.id) ? { ...got, id: newLookId(got.name, all) } : got;
		save([...own, l]);
		said = `${l.name} added.`;
	}

	function remove(l: Look) {
		save(own.filter((x) => x.id !== l.id));
		said = `${l.name} removed.`;
	}
</script>

<div class="shelf" role="group" aria-label={label}>
	<div class="make">
		<label class="hc-field">
			<span class="hc-label">Make a copy of {chosen.name}</span>
			<input class="hc-input" bind:value={name} placeholder="{chosen.name} copy" maxlength="60" />
		</label>
		<button class="hc-btn" onclick={copy}>Make a copy</button>
	</div>

	{#if own.length}
		<ul class="hc-list own">
			{#each own as l (l.id)}
				<li class="hc-item">
					<span class="hc-item-body">
						<strong>{l.name}</strong>
						{#if l.from}<span class="hc-small"
								>Made from {all.find((x) => x.id === l.from)?.name ?? l.from}</span
							>{/if}
					</span>
					<span class="acts">
						<a class="hc-btn small go" href={editHref(l.id)}>Change</a>
						<button class="hc-btn small" onclick={() => download(l)}>Save to a file</button>
						<button class="hc-btn small quiet danger" onclick={() => remove(l)}>Remove</button>
					</span>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="files">
		{#if !own.some((l) => l.id === chosen.id)}
			<button class="hc-btn" onclick={() => download(chosen)}>Save {chosen.name} to a file</button>
		{/if}
		<label class="hc-btn file">
			Add a look from a file
			<input type="file" accept=".json,application/json" onchange={add} />
		</label>
	</div>
	{#if said}<p class="hc-small said" role="status">{said}</p>{/if}
	{#if trouble}<div class="hc-notice bad" role="alert">
			<span class="hc-notice-text">{trouble}</span>
		</div>{/if}
</div>

<style>
	.shelf {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		margin-top: var(--space-3);
	}
	.make {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-2);
	}
	.make .hc-field {
		flex: 1 1 200px;
	}
	.own {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: var(--r-m);
	}
	.own .hc-item {
		flex-wrap: wrap;
	}
	.acts,
	.files {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.file {
		position: relative;
		cursor: pointer;
	}
	.file input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
	}
	.file:focus-within {
		outline: 2px solid var(--accent);
	}
	.said {
		margin: 0;
	}
</style>
