<!--
	One ecosystem's tabs (Devices over MQTT): its devices, the logins its
	devices use, and the profile itself.
-->
<script lang="ts">
	let {
		name,
		file,
		current
	}: { name: string; file: string | null; current: 'devices' | 'logins' | 'profile' } = $props();
	const base = $derived(`/settings/mqtt/${encodeURIComponent(name)}`);
	const tabs = $derived([
		{ id: 'devices', label: 'Devices', href: base },
		{ id: 'logins', label: 'Logins', href: `${base}/logins` },
		...(file
			? [
					{
						id: 'profile',
						label: 'Profile',
						href: `/settings/mqtt/files/${encodeURIComponent(file)}`
					}
				]
			: [])
	]);
</script>

<nav class="hc-tabs" data-scroll-x aria-label="Ecosystem">
	{#each tabs as t (t.id)}
		<a
			class="hc-tab"
			class:on={current === t.id}
			href={t.href}
			aria-current={current === t.id ? 'page' : undefined}>{t.label}</a
		>
	{/each}
</nav>
