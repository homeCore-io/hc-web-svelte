<!--
	Every camera in the house on the phone (the PhonePlan board): the
	console's camera wall laid out for one hand (CamPhone).
-->
<script lang="ts">
	import { devices } from '#lib/devices.svelte.js';
	import { camerasOf, camerasWord } from '../cameras.js';
	import CamPhone from './CamPhone.svelte';
	import PhoneTop from './PhoneTop.svelte';

	const all = $derived(Object.values(devices.byId));
	const n = $derived(camerasOf(all, devices.byId).length);
</script>

<PhoneTop title="Cameras">
	<p class="sub">
		{camerasWord(n, devices.loaded)}{devices.loaded ? ' · live plays while it’s on screen' : ''}
	</p>
</PhoneTop>
<div class="pad"><CamPhone list={all} /></div>

<style>
	.sub {
		margin: 2px 0 0;
		color: var(--ink-muted);
		font-size: var(--text-note);
	}
	.pad {
		padding: 14px var(--space-4) var(--space-5);
	}
</style>
