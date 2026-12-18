<!--
	Diagnostics (core 0.1.133): everything homeCore finds wrong, in one
	place, for whoever looks after the house — from afar, too. What it says
	first, then each part: plugins, the broker (with refusing a connection
	that pushes a plugin off), devices gone quiet, commands not seen to
	work, rule steps with trouble, restarts homeCore made, and the log.
-->
<script lang="ts">
	import { whileShown } from '#lib/refresh.js';
	import { untrack } from 'svelte';
	import { notAdmin } from '#lib/refusals.js';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { clock } from '#lib/clock.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import { knownPluginName, pluginLabel } from '#lib/inventory.js';
	import { uptime } from '#lib/settings.js';
	import { fieldsOf } from '#lib/system.js';
	import { momentOf, timeOf } from '#lib/when.js';
	import { DOCS } from '#lib/docs.js';
	import {
		addDeny,
		loadBrokerConnections,
		loadDeny,
		loadDiagnostics,
		removeDeny
	} from '#lib/systemAdmin.js';
	import {
		CORE_CLIENT,
		DENY_DURATIONS,
		anyTrouble,
		commandText,
		commandsByPlugin,
		connectionText,
		denyQuestion,
		denyText,
		peersOf,
		refuseLabel,
		remediationText,
		restartText,
		stepText,
		stepsByRule,
		type BrokerConnections,
		type DenyEntry,
		type DenyTarget,
		type Diagnostics
	} from '#lib/diagnostics.js';

	$effect(() => heading.show('Diagnostics', { href: '/settings/system', label: 'System' }));

	let diag = $state<Diagnostics | null>(null);
	let failed = $state<string | null>(null);
	let tooOld = $state(false);
	let broker = $state<BrokerConnections | null>(null);
	let deny = $state<{ enforced: boolean; entries: DenyEntry[] } | null>(null);
	let note = $state<string | null>(null);
	let secs = $state<number>(DENY_DURATIONS[0].secs);
	/** A later poll that didn't go through: the page keeps what it had. */
	let stale = $state<string | null>(null);
	/** A refusal or "Let it in" on its way: the buttons wait for it. */
	let busy = $state(false);

	async function load() {
		const [d, b, l] = await Promise.all([loadDiagnostics(), loadBrokerConnections(), loadDeny()]);
		if (!d.ok) {
			tooOld = d.status === 404;
			// Once something is showing, keep it and say it couldn't be refreshed.
			if (diag && !tooOld) stale = d.error;
			else failed = d.error;
			return;
		}
		failed = null;
		stale = null;
		tooOld = false;
		diag = d.data;
		broker = b.ok ? b.data : null;
		deny = l.ok ? l.data : d.data.broker.deny;
	}
	// Admins only: anyone else is told so, and nothing is asked for.
	$effect(() => {
		if (!session.isAdmin) return;
		untrack(() => void load());
		return whileShown(load, 30_000);
	});

	const name = (id: string) => knownPluginName(id) ?? pluginLabel(id);
	const unwell = $derived(diag?.plugins.filter((p) => p.health && p.health.state !== 'ok') ?? []);
	const silent = $derived(diag?.silent_devices.filter((s) => s.devices.length) ?? []);
	const commands = $derived(diag ? commandsByPlugin(diag.commands) : []);
	const steps = $derived(diag ? stepsByRule(diag.rule_steps) : []);
	const live = $derived(broker?.live ?? []);
	const enforced = $derived(deny?.enforced ?? broker?.deny_enforced ?? false);
	const brokerHere = $derived(diag?.broker.available !== false);

	/**
	 * `mayBePlugin`: the target is connected now, or is the only address seen
	 * using the id — refusing it may lock out the real plugin.
	 */
	async function refuse(t: DenyTarget, mayBePlugin = false) {
		if (busy) return;
		// The duration asked about is the one sent, whatever the picker says by then.
		const howLong = secs;
		if (!(await ask(denyQuestion(t, howLong, mayBePlugin)))) return;
		busy = true;
		try {
			const r = await addDeny(t, howLong, 'refused from Diagnostics');
			note = r.ok
				? `Refused ${r.data.label}. It takes effect the next time it reconnects.`
				: r.error;
			await load();
		} finally {
			busy = false;
		}
	}
	async function unrefuse(e: DenyEntry) {
		if (busy) return;
		busy = true;
		try {
			const r = await removeDeny(e.id);
			note = r.ok || r.status === 404 ? `${e.label} can connect again.` : r.error;
			await load();
		} finally {
			busy = false;
		}
	}
</script>

{#if !session.isAdmin}
	<p class="quiet">{notAdmin('Diagnostics are for the house’s admins.', 'read diagnostics')}</p>
{:else if tooOld}
	<p class="lit" role="status">
		This homeCore can’t gather diagnostics yet: it came in version 0.1.133. Update homeCore from
		<a href="/settings/system">System</a> to see this page.
	</p>
{:else if failed}
	<p class="note bad" role="alert">{failed}</p>
{:else if !diag}
	<p class="quiet">Loading…</p>
{:else}
	<div class="page">
		<p class="sub">
			homeCore {diag.core.version}, up {uptime(diag.core.uptime_secs)} · gathered {timeOf(
				diag.generated_at,
				true
			)} ·
			<a href={`${DOCS}/administration/troubleshooting`} target="_blank" rel="noreferrer"
				>What this page shows</a
			>
		</p>
		{#if stale}<p class="sub" role="status">
				Couldn’t refresh ({stale}); showing what was gathered.
			</p>{/if}
		{#if note}<p class="lit" role="status">{note}</p>{/if}

		<section class="card" class:calm={!anyTrouble(diag)}>
			<h2>What homeCore finds</h2>
			{#if diag.summary.length}
				<ul class="summary">
					{#each diag.summary as s, i (i)}<li>{s}</li>{/each}
				</ul>
			{:else}
				<p>Nothing looks wrong.</p>
			{/if}
		</section>

		{#if unwell.length}
			<section class="card">
				<h2>Plugins</h2>
				{#each unwell as p (p.plugin_id)}
					<div class="item">
						<a class="title" href={`/settings/plugins/${encodeURIComponent(p.plugin_id)}`}
							>{p.name ?? name(p.plugin_id)}</a
						>
						<span class="tag {p.health?.state}"
							>{p.health?.state === 'failing' ? 'Not working' : 'Needs a look'}</span
						>
						<ul>
							{#each p.health?.problems ?? [] as x (x.code)}
								<li class={x.state}>
									<strong>{x.message}</strong>{#if x.remedy}{' '}{x.remedy}{/if}
								</li>
							{/each}
						</ul>
						{#if p.health?.remediation}
							<p class="sub">{remediationText(p.health.remediation, clock.now)}</p>
						{/if}
					</div>
				{/each}
			</section>
		{/if}

		<section class="card">
			<div class="head">
				<h2>The broker</h2>
				<a
					href={`${DOCS}/administration/troubleshooting#who-is-connected-to-the-broker`}
					target="_blank"
					rel="noreferrer">How it works</a
				>
			</div>
			{#if !brokerHere}
				<p class="sub">homeCore uses an external broker, so it can’t see who connects to it.</p>
			{:else}
				{#if enforced}
					<label class="sub dur"
						>A refusal lasts
						<select bind:value={secs}>
							{#each DENY_DURATIONS as d (d.secs)}<option value={d.secs}>{d.label}</option>{/each}
						</select>
					</label>
				{:else}
					<p class="sub">
						The broker asks for no logins (no clients are set in homeCore’s configuration), so it
						can’t refuse anything.
					</p>
				{/if}

				{#if diag.broker.knocked_off.length}
					<h3>Pushed off by another connection under the same id</h3>
					{#each diag.broker.knocked_off as k (k.client_id)}
						{@const peers = peersOf(broker, k.client_id)}
						<div class="item">
							<span class="title mono">{k.client_id}</span>
							<span class="sub"
								>{k.count === 1 ? 'once' : `${k.count} times`} between {timeOf(k.first)} and
								{timeOf(k.last)}</span
							>
							{#if peers.length}
								<ul>
									{#each peers as p (p.host)}
										<li class="row">
											<span
												>From <b class="mono">{p.host}</b>{p.live
													? ', connected now'
													: `, last seen ${timeOf(p.last, true)}`}{p.pushedOff
													? ' · pushed off'
													: ''}</span
											>
											{#if enforced && k.client_id !== CORE_CLIENT}
												<button
													type="button"
													class="plain danger"
													disabled={busy}
													aria-label={`${refuseLabel({ client_id: k.client_id, peer: p.host })}…`}
													onclick={() =>
														refuse(
															{ client_id: k.client_id, peer: p.host },
															p.live || peers.length === 1
														)}>Refuse from this address…</button
												>
											{/if}
										</li>
									{/each}
								</ul>
								<p class="sub">
									Refuse the address that shouldn’t be there: the plugin itself keeps connecting
									from its own.
								</p>
							{:else if enforced && k.client_id !== CORE_CLIENT}
								<p class="sub">
									{broker
										? 'The broker didn’t log where these connections came from.'
										: 'Where these connections come from can’t be read.'}
								</p>
								<button
									type="button"
									class="plain danger"
									disabled={busy}
									aria-label={`${refuseLabel({ client_id: k.client_id })}…`}
									onclick={() => refuse({ client_id: k.client_id })}
									>Refuse this id everywhere…</button
								>
							{/if}
						</div>
					{/each}
				{/if}

				{#if !broker}
					<p class="sub">Who is connected now can’t be read.</p>
				{:else}
					<h3>Connected now · {live.length}</h3>
					{#if live.length === 0}
						<p class="sub">Nothing is connected.</p>
					{:else}
						<ul class="list">
							{#each live as c (c.id)}
								<li class="row">
									<span
										><b class="mono">{c.client_id ?? 'not yet named'}</b>
										<span class="sub">{connectionText(c, clock.now)}</span></span
									>
									{#if enforced && c.client_id && c.client_id !== CORE_CLIENT}
										{@const t = { client_id: c.client_id, peer: c.peer ?? undefined }}
										<button
											type="button"
											class="plain danger"
											disabled={busy}
											aria-label={`${refuseLabel(t)}…`}
											onclick={() => refuse(t, true)}
											>{t.peer ? 'Refuse from this address…' : 'Refuse this id everywhere…'}</button
										>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
				{/if}

				{#if deny?.entries.length}
					<h3>Refused for now</h3>
					<ul class="list">
						{#each deny.entries as e (e.id)}
							<li class="row">
								<span
									><b class="mono">{e.label}</b>
									<span class="sub">{denyText(e, clock.now)}{e.reason ? ` · ${e.reason}` : ''}</span
									></span
								>
								<button
									type="button"
									class="plain"
									disabled={busy}
									aria-label={`Let ${e.label} in`}
									onclick={() => unrefuse(e)}>Let it in</button
								>
							</li>
						{/each}
					</ul>
				{/if}
			{/if}
		</section>

		{#if silent.length}
			<section class="card">
				<h2>Devices gone quiet</h2>
				{#each silent as s (s.plugin_id)}
					<div class="item">
						<a class="title" href={`/settings/plugins/${encodeURIComponent(s.plugin_id)}`}
							>{name(s.plugin_id)}</a
						>
						<ul>
							{#each s.devices as d (d.device_id)}
								<li>
									<a href={`/settings/devices/${encodeURIComponent(d.device_id)}`}
										>{d.name ?? d.device_id}</a
									>
									<span class="sub"
										>{d.last_seen
											? `last heard ${momentOf(d.last_seen, clock.now, true)}`
											: 'never heard from'}</span
									>
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</section>
		{/if}

		{#if commands.length}
			<section class="card">
				<h2>Commands not seen to work, last hour</h2>
				{#each commands as g (g.plugin_id)}
					<div class="item">
						<span class="title">{g.plugin_id ? name(g.plugin_id) : 'Other'}</span>
						<ul>
							{#each g.list as c, i (i)}
								<li class={c.status === 'failed' ? 'failing' : 'degraded'}>
									<span class="t">{timeOf(c.sent_at, true)}</span>
									{commandText(c)}
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</section>
		{/if}

		{#if steps.length}
			<section class="card">
				<h2>Rule steps with trouble, last 24 hours</h2>
				{#each steps as g (g.rule_id)}
					<div class="item">
						<a class="title" href={`/settings/automations/${encodeURIComponent(g.rule_id)}`}
							>{g.name}</a
						>
						<ul>
							{#each g.steps as s, i (i)}
								<li class={s.status === 'error' ? 'failing' : 'degraded'}>
									<span class="t">{momentOf(s.run_at, clock.now)}</span>
									{stepText(s)}
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</section>
		{/if}

		{#if diag.restarts.length}
			<section class="card">
				<h2>Restarts homeCore made</h2>
				<ul class="list">
					{#each diag.restarts as r, i (i)}
						<li>
							<a href={`/settings/plugins/${encodeURIComponent(r.plugin_id)}`}
								>{name(r.plugin_id)}</a
							>
							<span class="sub">{restartText(r, clock.now)}</span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<section class="card">
			<div class="head">
				<h2>The log</h2>
				<a href="/settings/logs?from=system">Open the live log</a>
			</div>
			<p class="sub">
				{diag.logs.counts.error} errors and {diag.logs.counts.warn} warnings lately.
			</p>
			{#if diag.logs.recent.length}
				<ol class="log">
					{#each diag.logs.recent as l, i (i)}
						<li class={l.level.toLowerCase()}>
							<span class="t">{timeOf(l.timestamp, true)}</span
							>{l.message}{#each fieldsOf(l) as f (f)}<span class="field">{f}</span>{/each}
						</li>
					{/each}
				</ol>
			{/if}
		</section>
	</div>
{/if}

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		max-width: 1100px;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-4);
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--card-line);
	}
	.card p {
		margin: 0;
	}
	.head {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.head h2 {
		flex: 1;
	}
	h2 {
		margin: 0;
		font-size: 16px;
	}
	h3 {
		margin: var(--space-2) 0 0;
		font-size: 14px;
	}
	a {
		color: var(--accent);
		font-weight: 600;
	}
	.summary {
		margin: 0;
		padding-left: 1.2em;
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-weight: 600;
	}
	.calm p {
		color: light-dark(#2f6b3a, #8fd19e);
		font-weight: 600;
	}
	.item {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding-top: var(--space-2);
		border-top: 1px solid var(--line);
	}
	.item ul,
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		line-height: 1.45;
		overflow-wrap: anywhere;
	}
	.title {
		font-weight: 700;
	}
	.tag {
		align-self: flex-start;
		padding: 1px 8px;
		border-radius: 10px;
		font-size: 12px;
		font-weight: 700;
		background: var(--lit-bg);
		color: var(--lit-ink);
	}
	.tag.failing {
		background: var(--alert-bg);
		color: var(--alert);
	}
	li.failing strong,
	li.failing {
		color: var(--alert);
	}
	li.degraded strong {
		color: var(--lit-ink);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--space-3);
	}
	.row > span {
		flex: 1 1 260px;
		min-width: 0;
	}
	.row .sub {
		display: block;
	}
	.sub {
		font-size: 13px;
		color: var(--ink-muted);
		line-height: 1.45;
	}
	.dur {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	select {
		height: 34px;
		padding: 0 8px;
		border-radius: 10px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
	}
	.mono {
		font-family: var(--font-num);
		font-size: 13px;
	}
	.t {
		color: var(--ink-muted);
		margin-right: 8px;
		font-family: var(--font-num);
		font-size: 12.5px;
	}
	.plain {
		min-height: 36px;
		padding: 0 14px;
		border-radius: 18px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-weight: 700;
		font-size: 13px;
		white-space: nowrap;
	}
	.danger {
		color: var(--alert);
	}
	.log {
		list-style: none;
		margin: 0;
		padding: var(--space-3);
		border-radius: 10px;
		background: var(--sheet);
		font-family: var(--font-num);
		font-size: 12.5px;
		line-height: 1.6;
		max-height: 50vh;
		overflow: auto;
	}
	.log li {
		overflow-wrap: anywhere;
	}
	.log .error {
		color: var(--alert);
	}
	.log .warn {
		color: var(--lit-ink);
	}
	.field {
		margin-left: 10px;
		color: var(--ink-muted);
	}
	.lit {
		margin: 0;
		padding: 10px 14px;
		border-radius: var(--radius);
		background: var(--lit-bg);
		color: var(--lit-ink);
	}
	.note {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: 10px;
		background: var(--alert-bg);
		font-weight: 600;
	}
	.bad {
		color: var(--alert);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: 13px;
	}
</style>
