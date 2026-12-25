<!--
	The shared parts on one page (design 16): what every settings page and
	plugin screen is built from, in this theme. For checking a look and for
	anyone writing a plugin's screen; nothing here changes the house.
-->
<script lang="ts">
	import PageHead from '#lib/components/PageHead.svelte';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Plus from '@lucide/svelte/icons/plus';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';

	let tab = $state('overview');
	let chip = $state('all');
	let as = $state(false);
	const states = [
		['good', 'Running'],
		['on', 'On'],
		['off', 'Off'],
		['bad', 'Offline'],
		['info', 'Updating'],
		['media', 'Playing']
	] as const;
</script>

<div class="page">
	<PageHead
		path={[
			{ label: 'Settings', href: '/settings' },
			{ label: 'System', href: '/settings/system' }
		]}
		title="Parts"
		state={{ kind: 'good', word: 'Running' }}
		facts="What every settings page and plugin screen is built from"
		tabs={[
			{ id: 'overview', label: 'Overview' },
			{ id: 'devices', label: 'Devices', count: 52 },
			{ id: 'settings', label: 'Settings' },
			{ id: 'log', label: 'Log' },
			{ id: 'about', label: 'About' }
		]}
		{tab}
		ontab={(id) => (tab = id)}
	>
		{#snippet actions()}
			<button class="hc-btn quiet">Stop</button>
			<button class="hc-btn"><RefreshCw size={16} aria-hidden="true" />Restart</button>
			<button class="hc-btn go"><Plus size={16} aria-hidden="true" />Add a bridge</button>
		{/snippet}
	</PageHead>

	<div class="hc-stats">
		<div class="hc-stat">
			<p class="hc-eyebrow">Bridges</p>
			<span class="hc-stat-value">1</span>
			<p class="hc-small">Live</p>
		</div>
		<div class="hc-stat">
			<p class="hc-eyebrow">Lights</p>
			<span class="hc-stat-value">8</span>
			<p class="hc-small">All answering</p>
		</div>
		<div class="hc-stat bad">
			<p class="hc-eyebrow">Signal</p>
			<span class="hc-stat-value">4 poor</span>
			<p class="hc-small">Rebuilding routes may help</p>
		</div>
	</div>

	<div class="hc-notice">
		<TriangleAlert size={18} aria-hidden="true" />
		<div class="hc-notice-text">
			14 devices may be gone
			<p class="hc-small">Their plugins no longer report them.</p>
		</div>
		<button class="hc-btn">Review them</button>
	</div>

	<section class="hc-panel">
		<div class="hc-panel-head">
			<h2>Buttons</h2>
			<span class="hc-small">One main action a page</span>
		</div>
		<div class="hc-panel-body row">
			<button class="hc-btn go">Main</button>
			<button class="hc-btn">Secondary</button>
			<button class="hc-btn quiet">Quiet</button>
			<button class="hc-btn danger">Remove</button>
			<button class="hc-btn small">Small</button>
			<button class="hc-btn large go">Large, for touch</button>
			<button class="hc-btn" disabled>Not now</button>
			<button class="hc-btn icon quiet" aria-label="More"
				><Ellipsis size={18} aria-hidden="true" /></button
			>
		</div>
	</section>

	<section class="hc-panel">
		<div class="hc-panel-head"><h2>State and filters</h2></div>
		<div class="hc-panel-body row">
			{#each states as [kind, word] (kind)}<span class="hc-state tag {kind}">{word}</span>{/each}
		</div>
		<div class="hc-panel-body row">
			{#each states as [kind, word] (kind)}<span class="hc-state {kind}">{word}</span>{/each}
		</div>
		<div class="hc-panel-body hc-toolbar">
			<button class="hc-chip" class:on={chip === 'all'} onclick={() => (chip = 'all')}>
				All <span class="n">182</span>
			</button>
			<button class="hc-chip" class:on={chip === 'room'} onclick={() => (chip = 'room')}>
				No room <span class="n">106</span>
			</button>
			<button class="hc-chip" class:on={chip === 'off'} onclick={() => (chip = 'off')}>
				Offline <span class="n bad">21</span>
			</button>
			<span class="grow"></span>
			<label class="row"
				><span class="hc-small">As a device</span>
				<input type="checkbox" role="switch" class="hc-switch" bind:checked={as} /></label
			>
		</div>
	</section>

	<section class="hc-panel">
		<div class="hc-panel-head">
			<h2>A table</h2>
			<span class="hc-small">Stacks on a phone</span>
		</div>
		<table class="stacks hc-data">
			<thead>
				<tr><th>Device</th><th>Room</th><th>Now</th><th class="end">Last heard</th></tr>
			</thead>
			<tbody>
				<tr>
					<td>Attic Light<span class="hc-small">Light</span></td>
					<td data-label="Room">Attic</td>
					<td data-label="Now"><span class="hc-state off">Off</span></td>
					<td data-label="Last heard" class="end num">7 h ago</td>
				</tr>
				<tr>
					<td>Atom A<span class="hc-small">Sensor</span></td>
					<td data-label="Room">Garage</td>
					<td data-label="Now"><span class="hc-state bad">Offline</span></td>
					<td data-label="Last heard" class="end num">4 d ago</td>
				</tr>
			</tbody>
		</table>
	</section>

	<div class="two">
		<section class="hc-panel">
			<div class="hc-panel-head"><h2>A list</h2></div>
			<ul class="hc-list">
				<li class="hc-item">
					<span class="hc-item-icon"><RefreshCw size={18} aria-hidden="true" /></span>
					<div class="hc-item-body">
						Refresh devices
						<p class="hc-small">Read every bridge again.</p>
					</div>
					<button class="hc-btn small">Refresh</button>
				</li>
				<li class="hc-item">
					<span class="hc-item-icon"><Lightbulb size={18} aria-hidden="true" /></span>
					<div class="hc-item-body">
						Clean up stale devices
						<p class="hc-small">Remove what the bridge no longer has.</p>
					</div>
					<button class="hc-btn small danger">Clean up</button>
				</li>
			</ul>
		</section>
		<section class="hc-panel">
			<div class="hc-panel-head"><h2>Facts</h2></div>
			<dl class="hc-kv">
				<dt>Stick</dt>
				<dd>ZST39 LR</dd>
				<dt>Home ID</dt>
				<dd class="num">0xf78f267e</dd>
				<dt>Region</dt>
				<dd>USA (Long Range)</dd>
			</dl>
		</section>
	</div>

	<section class="hc-panel">
		<div class="hc-empty">
			<strong>Nothing yet</strong>
			Playlists saved in the Sonos app show here.
		</div>
	</section>
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		max-width: 1180px;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}
	.two {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
		gap: var(--space-4);
		align-items: start;
	}
</style>
