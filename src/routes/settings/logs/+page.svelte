<!--
	Logs (A6): homeCore's and its plugins' log, live — by how serious, by
	where it came from or a module, searchable; a line opens to say where in
	the code and what else it carried. Pausing holds the page still and keeps
	what arrives meanwhile.

	Followed over homeCore's live log stream (the app's server adds the
	session's token); if that won't open, asked for every two seconds.
-->
<script lang="ts">
	import { page } from '$app/state';
	import Info from '@lucide/svelte/icons/info';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import Bug from '@lucide/svelte/icons/bug';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';
	import type { Component } from 'svelte';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import { clock } from '#lib/clock.svelte.js';
	import { notAdmin } from '#lib/refusals.js';
	import { timeOf } from '#lib/when.js';
	import { onMount } from 'svelte';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import {
		LOG_LEVELS,
		addLogEntries,
		atLeast,
		detailOf,
		isGap,
		readLogFrame,
		skippedText,
		sourceOf,
		type LogEntry,
		type LogLine
	} from '#lib/system.js';
	import { loadLogs } from '#lib/systemAdmin.js';

	// Back to System when opened from it; otherwise to Settings, which lists it too.
	$effect(() =>
		heading.show(
			null,
			page.url.searchParams.get('from') === 'system'
				? { href: '/settings/system', label: 'System' }
				: { href: '/settings', label: 'Settings' }
		)
	);

	const KEEP = 2000;
	/** What's held: lines, and a mark wherever homeCore skipped some. */
	let entries = $state.raw<LogEntry[]>([]);
	const lines = $derived(entries.filter((e): e is LogLine => !isGap(e)));
	let failed = $state<string | null>(null);
	let paused = $state(false);
	let min = $state<string>('info');
	let from = $state('');
	let query = $state('');
	let open = $state<number | null>(null);
	/** A module, matched from its start: `hc_core::engine`. */
	let module = $state('');

	// ---- following: the live stream, else asking every two seconds ----
	let streaming = $state(false);
	/** What arrived while paused, shown on resuming. */
	let held = $state.raw<LogEntry[]>([]);
	const heldLines = $derived(held.filter((e) => !isGap(e)).length);
	const add = (more: LogEntry[]) => {
		if (!more.length) return;
		if (paused) held = addLogEntries(held, more, KEEP);
		else entries = addLogEntries(entries, more, KEEP);
	};
	$effect(() => {
		if (!paused && held.length) {
			entries = addLogEntries(entries, held, KEEP);
			held = [];
		}
	});

	let last: string | undefined;
	async function poll() {
		if (paused) return;
		const r = await loadLogs({ since: last, limit: last ? 1000 : 500 });
		if (!r.ok) return void (failed = r.error);
		failed = null;
		if (!r.data.lines.length) return;
		last = r.data.lines[r.data.lines.length - 1]!.timestamp;
		add(r.data.lines);
	}
	onMount(() => {
		let socket: WebSocket | null = null;
		let every: ReturnType<typeof setInterval> | undefined;
		let retry: ReturnType<typeof setTimeout> | undefined;
		let gone = false;
		const fallBack = () => {
			if (every || gone) return;
			void poll();
			every = setInterval(poll, 2000);
		};
		const follow = (backlog: number) => {
			const url = new URL('/api/v1/logs/stream', location.href);
			url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
			// Everything homeCore logs; this page picks what to show.
			url.searchParams.set('level', 'trace');
			url.searchParams.set('history', String(backlog));
			// Say when lines were skipped because this page read too slowly. An
			// older homeCore ignores this and never says.
			url.searchParams.set('notices', 'true');
			const ws = new WebSocket(url);
			socket = ws;
			let opened = false;
			ws.onopen = () => {
				opened = true;
				streaming = true;
				failed = null;
				if (every) {
					clearInterval(every);
					every = undefined;
				}
			};
			ws.onmessage = (m) => {
				// A line, or the notice that some were skipped; anything else is passed over.
				const entry = readLogFrame(String(m.data));
				if (entry) add([entry]);
			};
			ws.onclose = () => {
				if (socket !== ws || gone) return;
				streaming = false;
				// Never opened: ask instead. Dropped: ask meanwhile, and follow again soon.
				fallBack();
				if (opened) retry = setTimeout(() => follow(0), 5000);
			};
		};
		follow(200);
		return () => {
			gone = true;
			socket?.close();
			clearInterval(every);
			clearTimeout(retry);
		};
	});

	const sources = $derived([...new Set(lines.map((l) => sourceOf(l)))].sort());
	const shown = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const rows = entries
			.map((l, i) => ({ l, i, src: isGap(l) ? '' : sourceOf(l) }))
			.filter(
				// A skipped mark stays whatever is chosen: any of its lines might have fit.
				({ l, src }) =>
					isGap(l) ||
					(atLeast(l.level, min) &&
						(!from || src === from) &&
						(!module.trim() || l.target.startsWith(module.trim())) &&
						(!q || `${l.message} ${src} ${l.target}`.toLowerCase().includes(q)))
			)
			.reverse()
			.slice(0, 400);
		// Marks alone are "nothing matches".
		return rows.some(({ l }) => !isGap(l)) ? rows : [];
	});
	const at = (ts: string) => timeOf(ts, true);
	const ICON: Record<string, Component> = {
		error: CircleX,
		warn: TriangleAlert,
		info: Info,
		debug: Bug,
		trace: Ellipsis
	};
	const WORD: Record<string, string> = {
		error: 'Error',
		warn: 'Warning',
		info: 'Info',
		debug: 'Detail',
		trace: 'Trace'
	};
	// How many lines each choice would show, of what's held.
	const tally = $derived.by(() => {
		const n: Record<string, number> = {};
		for (const l of LOG_LEVELS) n[l.id] = 0;
		for (const line of lines)
			for (const l of LOG_LEVELS) if (atLeast(line.level, l.id)) n[l.id] = (n[l.id] ?? 0) + 1;
		return n;
	});

	// ---- the last half hour, a bar a minute; only as far back as what's held ----
	const SPAN = 30;
	const chart = $derived.by(() => {
		const end = Math.floor(clock.now / 60000);
		const minuteOf = (l: LogLine) => Math.floor(Date.parse(l.timestamp) / 60000);
		const oldest = lines.length ? minuteOf(lines[0]!) : end;
		const n = Math.min(SPAN, Math.max(10, end - oldest + 1));
		const bars = Array.from({ length: n }, () => ({ all: 0, warn: 0, bad: 0 }));
		for (const l of lines) {
			const i = n - 1 - (end - minuteOf(l));
			if (i < 0 || i >= n) continue;
			const lv = l.level.toLowerCase();
			bars[i]!.all += 1;
			if (lv === 'warn') bars[i]!.warn += 1;
			if (lv === 'error') bars[i]!.bad += 1;
		}
		return {
			bars,
			n,
			top: Math.max(1, ...bars.map((b) => b.all)),
			total: bars.reduce((sum, b) => sum + b.all, 0),
			warn: bars.reduce((sum, b) => sum + b.warn, 0),
			bad: bars.reduce((sum, b) => sum + b.bad, 0),
			from: (end - n + 1) * 60000
		};
	});
	const facts = $derived(
		`From homeCore and its plugins, newest first · ${
			paused
				? `paused${heldLines ? `, ${heldLines} new` : ''}`
				: failed
					? 'not answering'
					: streaming
						? 'live'
						: 'asked every 2 s'
		}`
	);
</script>

{#if !session.isAdmin}
	<p class="quiet">{notAdmin('Logs are for the house’s admins.', 'read the logs')}</p>
{:else}
	<SettingsPage title="Logs" {facts}>
		{#snippet actions()}
			<button type="button" class="hc-btn" onclick={() => (paused = !paused)}>
				{#if paused}<Play size={15} aria-hidden="true" />Resume{heldLines
						? ` · ${heldLines} new`
						: ''}{:else}<Pause size={15} aria-hidden="true" />Pause{/if}
			</button>
		{/snippet}

		<section class="hc-panel">
			<div class="hc-panel-head">
				<h2 class="hc-eyebrow">The last {chart.n} minutes</h2>
				<span class="hc-small"
					>{chart.total === 1 ? 'One line' : `${chart.total} lines`}{chart.bad > 0
						? ` · ${chart.bad === 1 ? 'one error' : `${chart.bad} errors`}`
						: ''}{chart.warn > 0
						? ` · ${chart.warn === 1 ? 'one warning' : `${chart.warn} warnings`}`
						: ''}</span
				>
			</div>
			<div class="hc-panel-body">
				<div
					class="chart"
					role="img"
					aria-label={`${chart.total} lines in the last ${chart.n} minutes`}
				>
					{#each chart.bars as b, i (i)}
						<span
							class:warn={b.warn > 0}
							class:bad={b.bad > 0}
							class:none={b.all === 0}
							style:height={`${b.all === 0 ? 2 : Math.max(8, (b.all / chart.top) * 100)}%`}
							title={`${timeOf(new Date(chart.from + i * 60000).toISOString())}: ${b.all}`}
						></span>
					{/each}
				</div>
				<div class="hc-day-ticks">
					<span>{timeOf(new Date(chart.from).toISOString())}</span>
					<span>Now</span>
				</div>
			</div>
		</section>

		<div class="hc-toolbar">
			<div class="chips" role="radiogroup" aria-label="How serious">
				{#each LOG_LEVELS as l (l.id)}
					<button
						type="button"
						class="hc-chip"
						class:on={min === l.id}
						role="radio"
						aria-checked={min === l.id}
						onclick={() => (min = l.id)}>{l.label} <span class="n">{tally[l.id] ?? 0}</span></button
					>
				{/each}
			</div>
			<span class="grow"></span>
			<label class="pick"
				>From
				<select class="hc-select" bind:value={from}>
					<option value="">Everything</option>
					{#each sources as src (src)}<option value={src}>{src}</option>{/each}
				</select>
			</label>
			<input
				class="hc-input module"
				type="search"
				placeholder="Module, e.g. hc_core::engine"
				aria-label="Module"
				list="log-modules"
				bind:value={module}
			/>
			<datalist id="log-modules">
				{#each [...new Set(lines.map((l) => l.target))].sort() as t (t)}<option value={t}
					></option>{/each}
			</datalist>
			<input
				class="hc-input find"
				type="search"
				placeholder="Search the log"
				aria-label="Search the log"
				bind:value={query}
			/>
		</div>
		{#if failed}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{failed}</span></div>
		{/if}

		<section class="hc-panel">
			{#if shown.length === 0}
				<div class="hc-empty">
					<strong>{lines.length ? 'Nothing matches' : 'Nothing logged yet'}</strong>
					{lines.length
						? 'No held line fits this choice. Try a wider one, such as Everything.'
						: 'Lines show here as homeCore and its plugins write them.'}
				</div>
			{:else}
				<ol class="hc-list feed">
					{#each shown as { l, i, src } (i)}
						{#if isGap(l)}
							<li class="row gap">
								<span class="at">{at(l.timestamp)}</span>
								<span class="skipped">{skippedText(l.skipped)}</span>
							</li>
						{:else}
							{@const lv = l.level.toLowerCase()}
							{@const Icon = ICON[lv] ?? Info}
							<li class={`row ${lv}`}>
								<button
									type="button"
									class="hc-item"
									aria-expanded={open === i}
									onclick={() => (open = open === i ? null : i)}
								>
									<span class="at">{at(l.timestamp)}</span>
									<span class="hc-item-icon" title={WORD[lv] ?? lv}
										><Icon size={16} strokeWidth={1.9} aria-hidden="true" /><span class="sr"
											>{WORD[lv] ?? lv}</span
										></span
									>
									<span class="msg">{l.message}</span>
									<span class="hc-small src">{src}</span>
								</button>
								{#if open === i}<div class="detail">{detailOf(l)}</div>{/if}
							</li>
						{/if}
					{/each}
				</ol>
			{/if}
		</section>
		<p class="hc-small foot">
			homeCore keeps its last few hundred lines here; older ones are in its log files.
		</p>
	</SettingsPage>
{/if}

<style>
	.chart {
		display: flex;
		align-items: flex-end;
		gap: 2px;
		height: 72px;
		margin-bottom: 6px;
	}
	.chart span {
		flex: 1;
		min-width: 0;
		border-radius: 2px 2px 0 0;
		background: var(--state-info);
	}
	.chart span.none {
		background: var(--line);
	}
	.chart span.warn {
		background: var(--state-on);
	}
	.chart span.bad {
		background: var(--state-bad);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.n {
		opacity: 0.7;
		font-variant-numeric: tabular-nums;
	}
	.pick {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	.module,
	.find {
		flex: 1 1 180px;
		max-width: 260px;
	}
	.feed {
		list-style: none;
	}
	.row + .row {
		border-top: 1px solid var(--card-line);
	}
	.row > .hc-item {
		width: 100%;
		flex-wrap: nowrap;
		align-items: flex-start;
		min-height: var(--row);
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.row > .hc-item:hover,
	.row > .hc-item[aria-expanded='true'] {
		background: var(--surface-2);
	}
	.at {
		flex: none;
		width: 84px;
		padding-top: 6px;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
		font-size: var(--text-small);
		color: var(--ink-muted);
	}
	.msg {
		flex: 1;
		min-width: 0;
		padding-top: 5px;
		font-family: var(--font-num);
		font-size: var(--text-note);
		line-height: 20px;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.src {
		flex: none;
		max-width: 160px;
		padding-top: 6px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.warn :global(.hc-item-icon) {
		background: var(--state-on-bg);
		color: var(--state-on-ink);
	}
	.error :global(.hc-item-icon) {
		background: var(--state-bad-bg);
		color: var(--state-bad-ink);
	}
	.debug .msg,
	.trace .msg {
		color: var(--ink-muted);
	}
	/* Where lines were skipped: a quiet mark between rows, not a row to open. */
	.gap {
		display: flex;
		align-items: baseline;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-4);
		background: var(--surface-2);
	}
	.gap .at {
		padding-top: 0;
	}
	.skipped {
		flex: 1;
		min-width: 0;
		font-size: var(--text-small);
		font-style: italic;
		color: var(--ink-muted);
		overflow-wrap: anywhere;
	}
	.detail {
		padding: 0 var(--space-4) var(--space-3);
		font-family: var(--font-num);
		font-size: 12px;
		line-height: 18px;
		color: var(--ink-muted);
		overflow-wrap: anywhere;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.foot {
		margin: 0;
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	@media (max-width: 700px) {
		.src {
			display: none;
		}
		.at {
			width: 72px;
		}
		.row > .hc-item,
		.gap {
			gap: var(--space-2);
		}
		.module,
		.find {
			max-width: none;
		}
	}
</style>
