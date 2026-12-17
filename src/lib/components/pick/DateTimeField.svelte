<!--
	A date and a time together. Drops in for `<input type="datetime-local">`:
	its value is `YYYY-MM-DDTHH:MM` or empty. Picking a time with no date yet
	takes today; picking a date with no time yet takes the time now.
-->
<svelte:options css="injected" />

<script lang="ts">
	import DateField from './DateField.svelte';
	import TimeField from './TimeField.svelte';
	import { hhmm, ymd } from '../../timepick.js';

	let {
		value = $bindable(''),
		onchange,
		label = 'Date and time',
		optional = false,
		disabled = false,
		step = 5,
		title
	}: {
		value?: string;
		onchange?: (value: string) => void;
		label?: string;
		optional?: boolean;
		disabled?: boolean;
		step?: number;
		title?: string;
	} = $props();

	const date = $derived(value ? value.slice(0, 10) : '');
	const time = $derived(value ? value.slice(11, 16) : '');

	function set(d: string, t: string) {
		const next = d && t ? `${d}T${t}` : '';
		if (next === value) return;
		value = next;
		onchange?.(next);
	}
</script>

<span class="both" {title}>
	<DateField
		value={date}
		label="{label}: date"
		{optional}
		{disabled}
		onchange={(d) => {
			const now = new Date();
			set(d, d ? time || hhmm(now.getHours(), now.getMinutes()) : '');
		}}
	/>
	<TimeField
		value={time}
		label="{label}: time"
		{optional}
		{disabled}
		{step}
		onchange={(t) => set(t ? date || ymd(new Date()) : '', t)}
	/>
</span>

<style>
	.both {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
	}
</style>
