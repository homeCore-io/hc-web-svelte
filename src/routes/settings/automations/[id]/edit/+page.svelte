<!--
	Changing a rule (A3): the editor on a draft of it. The draft is kept
	until saved or discarded; if someone else changes the rule meanwhile,
	this says so before anything is overwritten.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { session } from '#lib/me.svelte.js';
	import { heading } from '#lib/heading.svelte.js';
	import { live } from '#lib/live.svelte.js';
	import { ask } from '#lib/confirm.svelte.js';
	import type { Rule } from '#lib/ruleWords.js';
	import { createRule, loadRules, modeMade, saveRule } from '#lib/ruleAdmin.js';
	import { dropDraft, keepDraft, readDraft, same } from '#lib/ruleDraft.js';
	import RuleEditor from '#lib/components/rules/RuleEditor.svelte';
	import SettingsPage from '#lib/components/SettingsPage.svelte';
	import ReplaceDevice from '#lib/components/ReplaceDevice.svelte';
	import { removedIn, removedLabel } from '#lib/removedDevices.js';
	import { replaceRemoved } from '#lib/ruleList.js';
	import { devices } from '#lib/devices.svelte.js';
	import { displayName } from '#lib/devices.js';

	const id = $derived(page.params.id ?? '');
	const back = $derived(`/settings/automations/${encodeURIComponent(id)}`);

	let rules = $state<Rule[]>([]);
	let saved = $state<Rule | null>(null);
	let draft = $state<Rule | null>(null);
	let failed = $state<string | null>(null);
	let madeBy = $state<string | undefined>(undefined);
	let restored = $state(false);
	let theirs = $state<Rule | null>(null);
	let gone = $state(false);
	let busy = $state(false);
	let note = $state<string | null>(null);
	/** A draft left on an older version of the rule: offered, not dropped unseen. */
	let stale = $state<Rule | null>(null);
	/** Bumped when the draft is replaced from outside: the editor starts afresh on it. */
	let gen = $state(0);
	const replace = (r: Rule) => {
		draft = $state.snapshot(r) as Rule;
		gen++;
	};

	onMount(() => {
		void (async () => {
			const [res, made] = await Promise.all([loadRules(), modeMade()]);
			if (!res.ok) return void (failed = res.error);
			rules = res.data;
			saved = res.data.find((r) => r.id === id) ?? null;
			madeBy = made[id];
			if (!saved) return;
			const kept = readDraft(id);
			if (kept && same(kept.base, saved) && !same(kept.draft, saved)) {
				draft = kept.draft;
				restored = true;
			} else {
				if (kept && !same(kept.draft, kept.base) && !same(kept.draft, saved)) stale = kept.draft;
				draft = $state.snapshot(saved) as Rule;
			}
		})();
		return live.listen((frame) => {
			const f = frame as { type: string; rule?: Rule; rule_id?: string };
			if (f.type === 'rule_changed' && f.rule?.id === id && saved && !same(f.rule, saved))
				theirs = f.rule;
			if (f.type === 'rule_removed' && f.rule_id === id) gone = true;
		});
	});

	$effect(() =>
		// The back link already names the rule; saying it again wraps a phone's title (#58).
		heading.show(null, {
			href: back,
			label: saved?.name ?? 'Automation'
		})
	);

	// Keep the draft while it differs from what's saved.
	$effect(() => {
		if (!draft || !saved) return;
		const snap = $state.snapshot(draft) as Rule;
		// The older draft stays kept until it's used or dropped.
		if (same(snap, saved)) {
			if (!stale) dropDraft(id);
		} else keepDraft(id, { base: saved, draft: snap });
	});

	async function save() {
		if (!draft) return;
		if (theirs || gone) {
			const yes = await ask({
				title: gone ? 'Save it again?' : 'Replace their change?',
				body: gone
					? 'Someone deleted this rule while you were changing it. Saving puts it back as you have it.'
					: 'Someone else saved this rule while you were changing it. Saving replaces their version with yours.',
				go: gone ? 'Save it' : 'Replace theirs',
				danger: !gone
			});
			if (!yes) return;
		}
		busy = true;
		// Deleted meanwhile: homeCore makes it anew, with a new id.
		const res = gone
			? await createRule($state.snapshot(draft) as Rule)
			: await saveRule($state.snapshot(draft) as Rule);
		busy = false;
		if (!res.ok) return void (note = res.error);
		dropDraft(id);
		void goto(gone ? `/settings/automations/${encodeURIComponent(res.data.id)}` : back);
	}

	async function discard() {
		if (draft && saved && !same($state.snapshot(draft), saved)) {
			const yes = await ask({
				title: 'Discard your changes?',
				lost: ['Everything changed since it was last saved.'],
				go: 'Discard',
				danger: true
			});
			if (!yes) return;
		}
		dropDraft(id);
		void goto(back);
	}

	// ---- a device removed from under it: another in its place, in the draft ----
	const removed = $derived(draft ? removedIn(draft) : []);
	let replacing = $state<string | null>(null);
	function useInstead(id: string, to: string) {
		if (!draft) return;
		replace(replaceRemoved($state.snapshot(draft) as Rule, id, to));
		replacing = null;
		const d = devices.byId[to];
		note = `It uses ${d ? displayName(d) : to} now. Save to keep it.`;
	}

	function takeTheirs() {
		if (!theirs) return;
		saved = theirs;
		replace(theirs);
		theirs = null;
		restored = false;
	}
</script>

{#if !session.can('automations:write')}
	<p class="quiet">Settings are for people who may change the house.</p>
{:else}
	<SettingsPage title="Change automation" facts={saved?.name}>
		{#if failed}
			<div class="hc-notice bad" role="alert"><span class="hc-notice-text">{failed}</span></div>
		{:else if saved === null && draft === null && rules.length > 0}
			<section class="hc-panel">
				<div class="hc-empty">
					<strong>There’s no such automation</strong>
					It may have been deleted.
					<a class="hc-btn" href="/settings/automations">All automations</a>
				</div>
			</section>
		{:else if madeBy}
			<div class="hc-notice">
				<span class="hc-notice-text"
					>{madeBy}’s definition made this automation and changes it. Change it in
					<a href="/settings/modes">Modes</a>.</span
				>
			</div>
		{:else if draft}
			{#key gen}<RuleEditor
					bind:draft
					{saved}
					{rules}
					{busy}
					{note}
					onsave={save}
					ondiscard={discard}
				>
					{#snippet banner()}
						{#if stale}
							<div class="hc-notice">
								<span class="hc-notice-text"
									>You left a draft of this automation before someone else changed it.</span
								>
								<button
									type="button"
									class="hc-btn small"
									onclick={() => {
										replace(stale!);
										stale = null;
									}}>Use your draft</button
								>
								<button
									type="button"
									class="hc-btn small quiet"
									onclick={() => {
										stale = null;
										dropDraft(id);
									}}>Drop it</button
								>
							</div>
						{/if}
						{#if restored}
							<div class="hc-notice">
								<span class="hc-notice-text">This is the draft you left.</span>
								<button
									type="button"
									class="hc-btn small"
									onclick={() => (replace(saved!), (restored = false))}
									>Start again from the saved automation</button
								>
							</div>
						{/if}
						{#if theirs}
							<div class="hc-notice bad" role="alert">
								<span class="hc-notice-text"
									>Someone else just saved a change to this automation. Saving yours replaces it.</span
								>
								<button type="button" class="hc-btn small" onclick={takeTheirs}
									>Take theirs instead</button
								>
							</div>
						{/if}
						{#if gone}
							<div class="hc-notice bad" role="alert">
								<span class="hc-notice-text"
									>Someone deleted this automation while you were changing it.</span
								>
							</div>
						{/if}
						{#each removed as r (r)}
							<div class="removed">
								<div class="hc-notice bad">
									<span class="hc-notice-text"
										>{removedLabel(r)}. The device was removed, so homeCore turned this automation
										off until it uses another device.</span
									>
									{#if replacing !== r}<button
											type="button"
											class="hc-btn small"
											onclick={() => (replacing = r)}>Choose another device</button
										>{/if}
								</div>
								{#if replacing === r}
									<ReplaceDevice
										removed={r}
										help="Every place this automation used it will use the device you choose, and it’s turned on again once no removed device is left. Nothing is kept until you save."
										onpick={(to) => useInstead(r, to)}
										oncancel={() => (replacing = null)}
									/>
								{/if}
							</div>
						{/each}
					{/snippet}
				</RuleEditor>{/key}
		{:else}
			<p class="quiet">Loading…</p>
		{/if}
	</SettingsPage>
{/if}

<style>
	.removed {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.hc-notice {
		/* A device id has no spaces: it breaks anywhere rather than widen the page. */
		overflow-wrap: anywhere;
	}
	.hc-notice a {
		color: var(--accent);
	}
	.quiet {
		margin: 0;
		color: var(--ink-muted);
	}
</style>
