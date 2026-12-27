<!--
	Asking first (D2): whether a command asks "are you sure?" before it goes.
	By default the device decides — it asks where it declared a prompt, and
	unlocking doesn't ask (C4). An admin can say always or never for a kind of
	device, and for one device, which wins over its kind.
-->
<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { devices } from '#lib/devices.svelte.js';
	import { displayName, type CoreDevice } from '#lib/devices.js';
	import { cardFor, kindOf, type CardSymbol } from '#lib/card.js';
	import Icon from '#lib/components/Icon.svelte';
	import ShieldQuestion from '@lucide/svelte/icons/shield-question';
	import ShieldOff from '@lucide/svelte/icons/shield-off';
	import Cpu from '@lucide/svelte/icons/cpu';
	import { household } from '#lib/household.svelte.js';
	import { session } from '#lib/me.svelte.js';
	import { withAsk, type Ask } from '#lib/layers.js';
	import { kindLabel } from '#lib/inventory.js';
	import { rooms } from '#lib/rooms.svelte.js';
	import { roomOf } from '#lib/summary.js';
	import SettingsPage from '#lib/components/SettingsPage.svelte';

	const all = $derived(Object.values(devices.byId));
	const commandable = (d: CoreDevice) =>
		(d.schema?.actions?.length ?? 0) > 0 ||
		Object.values(d.schema?.attributes ?? {}).some((a) => a.writable);
	const kinds = $derived.by(() => {
		const n = new Map<string, number>();
		// Only kinds something can be asked of: sensors take no commands.
		for (const d of all.filter(commandable)) n.set(kindOf(d), (n.get(kindOf(d)) ?? 0) + 1);
		return [...n.entries()].sort((a, b) => a[0].localeCompare(b[0]));
	});
	// A kind's mark is the icon its devices' cards draw: the most common one among them.
	const kindIcon = $derived.by(() => {
		const tally = new Map<string, Map<CardSymbol, number>>();
		for (const d of all.filter(commandable)) {
			const t = tally.get(kindOf(d)) ?? new Map<CardSymbol, number>();
			const icon = iconOf(d);
			t.set(icon, (t.get(icon) ?? 0) + 1);
			tally.set(kindOf(d), t);
		}
		const out: Record<string, CardSymbol> = {};
		for (const [k, t] of tally) out[k] = [...t.entries()].sort((a, b) => b[1] - a[1])[0]![0];
		return out;
	});
	// The icon alone, as the device would draw it off: not its state now, so the row does not change as the house does.
	const iconOf = (d: CoreDevice) => cardFor({ ...d, attributes: {} }).icon;
	const byKind = $derived(household.doc.confirm?.kinds ?? {});
	const byDevice = $derived(household.doc.confirm?.devices ?? {});
	const overridden = $derived(
		Object.keys(byDevice)
			.map((id) => devices.byId[id])
			.filter((d) => d !== undefined)
			.sort((a, b) => displayName(a).localeCompare(displayName(b)))
	);
	const addable = $derived(
		all
			.filter((d) => commandable(d) && !(d.device_id in byDevice))
			.sort((a, b) => displayName(a).localeCompare(displayName(b)))
	);

	const set = (by: 'devices' | 'kinds', key: string, ask: Ask | undefined) =>
		household.change((d) => withAsk(d, by, key, ask));

	// A device that says no kind still takes commands: it is named, not left blank.
	const label = (k: string) => (k === '' ? 'Devices of no kind' : kindLabel(k));
	const where = (d: CoreDevice) =>
		`${kindLabel(kindOf(d))} · ${roomOf(d, rooms.list)?.name ?? 'no room'}`;
	const changed = $derived(
		kinds.filter(([k]) => byKind[k] !== undefined).length + overridden.length
	);
	const facts = $derived(
		`Whether a command asks “are you sure?” before it goes · ${
			changed === 0
				? 'every device decides for itself'
				: changed === 1
					? 'one choice of your own'
					: `${changed} choices of your own`
		}`
	);
	const CHOICES: { value: Ask | undefined; label: string; tone: string }[] = [
		{ value: undefined, label: 'Device decides', tone: '' },
		{ value: 'always', label: 'Always ask', tone: 'ask' },
		{ value: 'never', label: 'Never ask', tone: 'never' }
	];
</script>

{#snippet choice(
	current: Ask | undefined,
	name: string,
	pick: (a: Ask | undefined) => void,
	options = CHOICES
)}
	<div class="hc-seg pick" role="group" aria-label={name}>
		{#each options as c (c.label)}
			<button
				type="button"
				class={c.tone}
				aria-pressed={current === c.value}
				onclick={() => pick(c.value)}
				>{#if c.value === 'always'}<ShieldQuestion
						size={14}
						aria-hidden="true"
					/>{:else if c.value === 'never'}<ShieldOff
						size={14}
						aria-hidden="true"
					/>{/if}{c.label}</button
			>
		{/each}
	</div>
{/snippet}

{#if !session.can('content:write')}
	<p class="quiet">Settings are for people who may change the house.</p>
{:else}
	<SettingsPage title="Asking first" {facts}>
		{#if household.trouble}
			<div class="hc-notice bad" role="alert">
				<span class="hc-notice-text">{household.trouble}</span>
			</div>
		{/if}
		<div class="cols">
			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-section-title">By kind</h2>
					<span class="hc-small"
						>Left alone, a device asks where it says it should, and unlocking doesn't ask</span
					>
				</div>
				{#if kinds.length === 0}
					<div class="hc-empty">
						<strong>Nothing takes commands yet</strong>
						Kinds show here once the house has devices that can be switched or set.
					</div>
				{:else}
					<ul class="hc-list">
						{#each kinds as [k, n] (k)}
							<li class="hc-item" class:mine={byKind[k] !== undefined}>
								<span class="hc-item-icon" aria-hidden="true"
									>{#if kindIcon[k]}<Icon name={kindIcon[k]} size={18} />{:else}<Cpu
											size={18}
										/>{/if}</span
								>
								<span class="hc-item-body">
									{label(k)}
									<span class="hc-small">{n === 1 ? 'One device' : `${n} devices`}</span>
								</span>
								{@render choice(byKind[k], `Asking for ${label(k)}`, (a) => set('kinds', k, a))}
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-section-title">For one device</h2>
					<span class="hc-small">Wins over its kind</span>
				</div>
				{#if overridden.length === 0}
					<div class="hc-empty">
						<strong>No device has its own choice</strong>
						Add one to always ask before unlocking the front door, say.
					</div>
				{:else}
					<ul class="hc-list">
						{#each overridden as d (d.device_id)}
							<li class="hc-item mine">
								<span class="hc-item-icon" aria-hidden="true"
									><Icon name={iconOf(d)} size={18} /></span
								>
								<span class="hc-item-body">
									{displayName(d)}
									<span class="hc-small">{where(d)}</span>
								</span>
								{@render choice(
									byDevice[d.device_id],
									`Asking for ${displayName(d)}`,
									(a) => set('devices', d.device_id, a),
									CHOICES.slice(1)
								)}
								<button
									type="button"
									class="hc-btn icon quiet"
									title="Back to its kind"
									aria-label={`${displayName(d)}: back to its kind`}
									onclick={() => set('devices', d.device_id, undefined)}><X size={16} /></button
								>
							</li>
						{/each}
					</ul>
				{/if}
				<div class="add">
					<select
						class="hc-select"
						aria-label="Add a device"
						value=""
						onchange={(e) => {
							const v = e.currentTarget.value;
							if (v) void set('devices', v, 'always');
							e.currentTarget.value = '';
						}}
					>
						<option value="" disabled>Add a device…</option>
						{#each addable as d (d.device_id)}<option value={d.device_id}
								>{displayName(d)} · {roomOf(d, rooms.list)?.name ?? 'no room'}</option
							>{/each}
					</select>
				</div>
			</section>
		</div>
	</SettingsPage>
{/if}

<style>
	.cols {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
		gap: var(--space-4);
		align-items: start;
	}
	.hc-item-body {
		display: flex;
		flex-direction: column;
	}
	.pick button {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	/* On a phone the three choices share one line under the name, a third each. */
	@media (max-width: 520px) {
		.pick {
			display: flex;
			flex-wrap: nowrap;
			width: 100%;
		}
		.pick button {
			flex: 1 1 0;
			justify-content: center;
			min-height: 40px;
			padding: 0 var(--space-1);
		}
	}
	/* A choice of your own stands out from the rows left alone. */
	.pick button.ask[aria-pressed='true'] {
		background: var(--state-on-bg);
		color: var(--state-on-ink);
		box-shadow: inset 0 0 0 1px var(--state-on);
	}
	.pick button.never[aria-pressed='true'] {
		background: var(--state-bad-bg, var(--surface-2));
		color: var(--state-bad-ink);
		box-shadow: inset 0 0 0 1px var(--state-bad);
	}
	.mine .hc-item-icon {
		color: var(--state-on);
	}
	.add {
		padding: var(--space-3) var(--space-4);
		border-top: 1px solid var(--card-line);
	}
	.add .hc-select {
		width: 100%;
		max-width: 360px;
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
</style>
