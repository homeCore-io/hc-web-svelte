<!--
	Diagnostics (core 0.1.133): everything homeCore finds wrong, in one
	place, for whoever looks after the house — from afar, too. What it says
	first, then each part: plugins, the broker (with refusing a connection
	that pushes a plugin off), devices gone quiet, commands not seen to
	work, rule steps with trouble, restarts homeCore made, and the log.
-->
<script lang="ts">
	import { whileShown } from '#lib/refresh.js';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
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
		type Diagnostics,
		keepTrouble,
		troubleCount
	} from '#lib/diagnostics.js';

	$effect(() => heading.show(null, { href: '/settings/system', label: 'System' }));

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
		keepTrouble(troubleCount(d.data));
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
	// A broker client by a name people know; its id shows small beside it.
	const clientName = (id: string) =>
		id === CORE_CLIENT ? 'homeCore' : id.startsWith('plugin.') ? name(id) : id;
	const unwell = $derived(diag?.plugins.filter((p) => p.health && p.health.state !== 'ok') ?? []);
	const silent = $derived(diag?.silent_devices.filter((s) => s.devices.length) ?? []);
	const commands = $derived(diag ? commandsByPlugin(diag.commands) : []);
	const steps = $derived(diag ? stepsByRule(diag.rule_steps) : []);
	const live = $derived(broker?.live ?? []);
	const enforced = $derived(deny?.enforced ?? broker?.deny_enforced ?? false);
	const brokerHere = $derived(diag?.broker.available !== false);

	const trouble = $derived(!!diag && anyTrouble(diag));
	const headState = $derived(
		!diag
			? undefined
			: trouble
				? ({ kind: 'on', word: 'Needs a look' } as const)
				: ({ kind: 'good', word: 'Nothing is wrong' } as const)
	);
	const facts = $derived(
		diag
			? `homeCore ${diag.core.version}, up ${uptime(diag.core.uptime_secs)} · gathered ${timeOf(diag.generated_at, true)}`
			: 'Everything homeCore finds wrong, in one place'
	);
	const stats = $derived(
		diag
			? [
					{
						label: 'Plugins unwell',
						n: unwell.length,
						bad: unwell.some((p) => p.health?.state === 'failing')
					},
					{ label: 'Pushed off the broker', n: diag.broker.knocked_off.length, bad: false },
					{
						label: 'Devices gone quiet',
						n: silent.reduce((sum, s) => sum + s.devices.length, 0),
						bad: false
					},
					{
						label: 'Commands, last hour',
						n: diag.commands.unconfirmed.length + diag.commands.failed.length,
						bad: diag.commands.failed.length > 0
					},
					{
						label: 'Automation steps, last day',
						n: diag.rule_steps.length,
						bad: diag.rule_steps.some((x) => x.status === 'error')
					},
					{ label: 'Log errors', n: diag.logs.counts.error, bad: diag.logs.counts.error > 0 }
				]
			: []
	);
	let refreshing = $state(false);
	async function refresh() {
		refreshing = true;
		await load();
		refreshing = false;
	}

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

<SettingsPage title="Diagnostics" state={headState} {facts}>
	{#snippet actions()}
		{#if session.isAdmin && diag}
			<a
				class="hc-btn quiet"
				href={`${DOCS}/administration/troubleshooting`}
				target="_blank"
				rel="noreferrer">What this page shows</a
			>
			<button type="button" class="hc-btn" disabled={refreshing} onclick={refresh}
				><RefreshCw size={15} aria-hidden="true" />Refresh</button
			>
		{/if}
	{/snippet}
	{#if !session.isAdmin}
		<p class="quiet">{notAdmin('Diagnostics are for the house’s admins.', 'read diagnostics')}</p>
	{:else if tooOld}
		<div class="hc-notice" role="status">
			<span class="hc-notice-text"
				>This homeCore can’t gather diagnostics yet: it came in version 0.1.133. Update homeCore
				from
				<a href="/settings/system">System</a> to see this page.</span
			>
		</div>
	{:else if failed}
		<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{failed}</span></div>
	{:else if !diag}
		<p class="quiet">Loading…</p>
	{:else}
		<div class="page">
			{#if stale}
				<div class="hc-notice" role="status">
					<span class="hc-notice-text">Couldn’t refresh ({stale}); showing what was gathered.</span>
				</div>
			{/if}
			{#if note}
				<div class="hc-notice" role="status"><span class="hc-notice-text">{note}</span></div>
			{/if}

			<div class="hc-stats">
				{#each stats as st (st.label)}
					<div class="hc-stat">
						<span class="hc-eyebrow">{st.label}</span>
						<span class="hc-stat-value" class:bad={st.bad && st.n > 0} class:calm={st.n === 0}
							>{st.n}</span
						>
					</div>
				{/each}
			</div>

			<section class="hc-panel">
				<div class="hc-panel-head"><h2 class="hc-eyebrow">What homeCore finds</h2></div>
				{#if diag.summary.length}
					<ul class="hc-list">
						{#each diag.summary as sm, i (i)}
							<li class="hc-item">
								<span class="hc-item-icon warnicon" aria-hidden="true"
									><TriangleAlert size={16} /></span
								>
								<span class="hc-item-body">{sm}</span>
							</li>
						{/each}
					</ul>
				{:else}
					<div class="hc-empty">
						<span class="hc-item-icon goodicon" aria-hidden="true"><CircleCheck size={16} /></span>
						<strong>Nothing is wrong</strong>
						Plugins, the broker, commands and automations all look well.
					</div>
				{/if}
			</section>

			{#if unwell.length}
				<section class="hc-panel">
					<div class="hc-panel-head">
						<h2 class="hc-section-title">Plugins</h2>
					</div>
					<div class="hc-panel-body body">
						{#each unwell as p (p.plugin_id)}
							<div class="item">
								<a class="title" href={`/settings/plugins/${encodeURIComponent(p.plugin_id)}`}
									>{p.name ?? name(p.plugin_id)}</a
								>
								<span class="hc-state tag {p.health?.state === 'failing' ? 'bad' : 'on'}"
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
									<p class="hc-small">{remediationText(p.health.remediation, clock.now)}</p>
								{/if}
							</div>
						{/each}
					</div>
				</section>
			{/if}

			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-section-title">The broker</h2>
					<a
						class="hc-btn small quiet"
						href={`${DOCS}/administration/troubleshooting#who-is-connected-to-the-broker`}
						target="_blank"
						rel="noreferrer">How it works</a
					>
				</div>
				<div class="hc-panel-body body">
					{#if !brokerHere}
						<p class="hc-small">
							homeCore uses an external broker, so it can’t see who connects to it.
						</p>
					{:else}
						{#if enforced}
							<label class="hc-small dur"
								>A refusal lasts
								<select class="hc-select" bind:value={secs}>
									{#each DENY_DURATIONS as d (d.secs)}<option value={d.secs}>{d.label}</option
										>{/each}
								</select>
							</label>
						{:else}
							<p class="hc-small">
								The broker asks for no logins (no clients are set in homeCore’s configuration), so
								it can’t refuse anything.
							</p>
						{/if}

						{#if diag.broker.knocked_off.length}
							<h3 class="hc-eyebrow">Pushed off by another connection under the same id</h3>
							{#each diag.broker.knocked_off as k (k.client_id)}
								{@const peers = peersOf(broker, k.client_id)}
								<div class="item">
									<span class="title"
										>{clientName(k.client_id)}{#if clientName(k.client_id) !== k.client_id}
											<code class="hc-small">{k.client_id}</code>{/if}</span
									>
									<span class="hc-small"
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
															class="hc-btn small danger"
															disabled={busy}
															aria-label={`${refuseLabel({ client_id: k.client_id, peer: p.host })}`}
															onclick={() =>
																refuse(
																	{ client_id: k.client_id, peer: p.host },
																	p.live || peers.length === 1
																)}>Refuse from this address</button
														>
													{/if}
												</li>
											{/each}
										</ul>
										<p class="hc-small">
											Refuse the address that shouldn’t be there: the plugin itself keeps connecting
											from its own.
										</p>
									{:else if enforced && k.client_id !== CORE_CLIENT}
										<p class="hc-small">
											{broker
												? 'The broker didn’t log where these connections came from.'
												: 'Where these connections come from can’t be read.'}
										</p>
										<button
											type="button"
											class="hc-btn small danger"
											disabled={busy}
											aria-label={`${refuseLabel({ client_id: k.client_id })}`}
											onclick={() => refuse({ client_id: k.client_id })}
											>Refuse this id everywhere</button
										>
									{/if}
								</div>
							{/each}
						{/if}

						{#if !broker}
							<p class="hc-small">Who is connected now can’t be read.</p>
						{:else}
							<h3 class="hc-eyebrow">Connected now <span class="n">{live.length}</span></h3>
							{#if live.length === 0}
								<p class="hc-small">Nothing is connected.</p>
							{:else}
								<ul class="list rows">
									{#each live as c (c.id)}
										<li class="row">
											<span
												><strong>{c.client_id ? clientName(c.client_id) : 'Not yet named'}</strong
												>{#if c.client_id && clientName(c.client_id) !== c.client_id}
													<code class="hc-small">{c.client_id}</code>{/if}
												<span class="hc-small line">{connectionText(c, clock.now)}</span></span
											>
											{#if enforced && c.client_id && c.client_id !== CORE_CLIENT}
												{@const t = { client_id: c.client_id, peer: c.peer ?? undefined }}
												<button
													type="button"
													class="hc-btn small danger"
													disabled={busy}
													aria-label={`${refuseLabel(t)}`}
													onclick={() => refuse(t, true)}
													>{t.peer
														? 'Refuse from this address'
														: 'Refuse this id everywhere'}</button
												>
											{/if}
										</li>
									{/each}
								</ul>
							{/if}
						{/if}

						{#if deny?.entries.length}
							<h3 class="hc-eyebrow">Refused for now</h3>
							<ul class="list rows">
								{#each deny.entries as e (e.id)}
									<li class="row">
										<span
											><strong class="mono">{e.label}</strong>
											<span class="hc-small line"
												>{denyText(e, clock.now)}{e.reason ? ` · ${e.reason}` : ''}</span
											></span
										>
										<button
											type="button"
											class="hc-btn small"
											disabled={busy}
											aria-label={`Let ${e.label} in`}
											onclick={() => unrefuse(e)}>Let it in</button
										>
									</li>
								{/each}
							</ul>
						{/if}
					{/if}
				</div>
			</section>

			{#if silent.length}
				<section class="hc-panel">
					<div class="hc-panel-head">
						<h2 class="hc-section-title">Devices gone quiet</h2>
					</div>
					<div class="hc-panel-body body">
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
											<span class="hc-small"
												>{d.last_seen
													? `last heard ${momentOf(d.last_seen, clock.now, true)}`
													: 'never heard from'}</span
											>
										</li>
									{/each}
								</ul>
							</div>
						{/each}
					</div>
				</section>
			{/if}

			{#if commands.length}
				<section class="hc-panel">
					<div class="hc-panel-head">
						<h2 class="hc-section-title">Commands not seen to work</h2>
						<span class="hc-small">The last hour</span>
					</div>
					<div class="hc-panel-body body">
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
					</div>
				</section>
			{/if}

			{#if steps.length}
				<section class="hc-panel">
					<div class="hc-panel-head">
						<h2 class="hc-section-title">Automation steps with trouble</h2>
						<span class="hc-small">The last 24 hours</span>
					</div>
					<div class="hc-panel-body body">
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
					</div>
				</section>
			{/if}

			{#if diag.restarts.length}
				<section class="hc-panel">
					<div class="hc-panel-head">
						<h2 class="hc-section-title">Restarts homeCore made</h2>
					</div>
					<div class="hc-panel-body body">
						<ul class="list rows">
							{#each diag.restarts as r, i (i)}
								<li>
									<a href={`/settings/plugins/${encodeURIComponent(r.plugin_id)}`}
										>{name(r.plugin_id)}</a
									>
									<span class="hc-small line">{restartText(r, clock.now)}</span>
								</li>
							{/each}
						</ul>
					</div>
				</section>
			{/if}

			<section class="hc-panel">
				<div class="hc-panel-head">
					<h2 class="hc-section-title">The log</h2>
					<span class="hc-small"
						>{diag.logs.counts.error} errors and {diag.logs.counts.warn} warnings lately</span
					>
					<a class="hc-btn small quiet" href="/settings/logs?from=system">Open the live log</a>
				</div>
				<div class="hc-panel-body body">
					{#if diag.logs.recent.length}
						<ol class="log">
							{#each diag.logs.recent as l, i (i)}
								<li class={l.level.toLowerCase()}>
									<span class="t">{timeOf(l.timestamp, true)}</span
									>{l.message}{#each fieldsOf(l) as f (f)}<span class="field">{f}</span>{/each}
								</li>
							{/each}
						</ol>
					{:else}
						<p class="hc-small">Nothing logged at warning or above lately.</p>
					{/if}
				</div>
			</section>
		</div>
	{/if}
</SettingsPage>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.hc-panel-head .hc-small {
		flex: 1;
	}
	.hc-stat-value.bad {
		color: var(--state-bad-ink);
	}
	.hc-stat-value.calm {
		color: var(--ink-muted);
	}
	.warnicon {
		background: var(--state-on-bg);
		color: var(--state-on-ink);
	}
	.goodicon {
		background: var(--state-good-bg);
		color: var(--state-good-ink);
	}
	.hc-state.tag {
		align-self: flex-start;
	}
	.body p,
	.body h3 {
		margin: 0;
	}
	.body h3 {
		margin-top: var(--space-2);
	}
	.body h3 .n {
		font-family: var(--font-num);
		color: var(--ink-2);
	}
	.body a:not(.hc-btn) {
		color: var(--accent);
		font-weight: 600;
	}
	.item {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding-top: var(--space-3);
		border-top: 1px solid var(--card-line);
	}
	.item:first-child {
		padding-top: 0;
		border-top: 0;
	}
	.item ul,
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--text-body);
		line-height: 1.45;
		overflow-wrap: anywhere;
	}
	.rows {
		gap: 0;
		border: 1px solid var(--line);
		border-radius: var(--r-m);
	}
	.rows > li {
		padding: var(--space-2) var(--space-3);
		border-top: 1px solid var(--card-line);
	}
	.rows > li:first-child {
		border-top: 0;
	}
	.title {
		font-weight: 700;
	}
	code {
		font-family: var(--font-num);
		margin-left: 6px;
	}
	li.failing strong,
	li.failing {
		color: var(--state-bad-ink);
	}
	li.degraded strong {
		color: var(--state-on-ink);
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
	.line {
		display: block;
	}
	.dur {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.mono {
		font-family: var(--font-num);
		font-size: var(--text-note);
	}
	.t {
		color: var(--ink-muted);
		margin-right: var(--space-2);
		font-family: var(--font-num);
		font-size: 12.5px;
	}
	.log {
		list-style: none;
		margin: 0;
		padding: var(--space-3);
		border-radius: var(--r-m);
		border: 1px solid var(--line);
		background: var(--bg);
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
		color: var(--state-bad-ink);
	}
	.log .warn {
		color: var(--state-on-ink);
	}
	.field {
		margin-left: var(--space-3);
		color: var(--ink-muted);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
</style>
