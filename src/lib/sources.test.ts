import { describe, expect, it } from 'vitest';
import {
	ALL_SOURCES,
	addressProblem,
	asksMore,
	lastReadLine,
	asksOf,
	byline,
	canDo,
	contactLink,
	containmentMark,
	containmentOf,
	fromSource,
	hostOf,
	installedFrom,
	isWithdrawn,
	looksLikeAddress,
	originLine,
	pluginCount,
	repoLink,
	reviewLine,
	riskOf,
	runsLine,
	tooOldForSources,
	tooOldLine,
	licenseLine,
	sourceBadge,
	sourceInitial,
	sourceChips,
	sourceFix,
	sourceLine,
	sourceNotices,
	sourceStatus,
	troubled,
	updateFrom,
	ended,
	withdrawnLine,
	withdrawnOf,
	type CatalogSource,
	type Source
} from './sources.js';
import { pluginIconUrls } from './pluginIcon.js';
import type { RegistryPlugin } from './plugins.js';

const official = { id: 'homecore', name: 'homeCore', kind: 'official' };
const community = { id: 'community', name: 'homeCore community', kind: 'community' };
const sams = { id: 'sam', name: 'Sam’s plugins', kind: 'other' };

const plugin = (more: Partial<RegistryPlugin> = {}): RegistryPlugin => ({
	id: 'plugin.shelly',
	name: 'Shelly Dimmer',
	description: 'Shelly dimmers on your network.',
	versions: [
		{ version: '0.1.0', artifacts: [], asks: { devices: [], listen: [] } },
		{ version: '0.2.0', artifacts: [], asks: { devices: ['/dev/ttyUSB0'], listen: [8123] } }
	],
	source: community,
	reviewed: false,
	author: 'dana',
	repo: 'dana/hc-shelly',
	source_code: 'open',
	license: 'MIT',
	asks: { devices: ['/dev/ttyUSB0'], listen: [8123] },
	...more
});

const source = (more: Partial<Source> = {}): Source => ({
	id: 'sam',
	name: 'Sam’s plugins',
	kind: 'other',
	url: 'https://plugins.example.net/index.json',
	enabled: true,
	status: 'ok',
	plugins: 3,
	added_by: 'Alex',
	added_at: '2026-12-30T10:00:00Z',
	...more
});

describe('a source, in words', () => {
	it('badges every source', () => {
		expect(sourceBadge(official)).toEqual({ word: 'homeCore', kind: 'official', tone: 'good' });
		expect(sourceBadge(community)).toEqual({
			word: 'Community',
			kind: 'community',
			tone: 'info'
		});
		expect(sourceBadge(sams)).toEqual({ word: 'Other source', kind: 'other', tone: 'media' });
		// A kind this app has not heard of is still not homeCore's.
		expect(sourceBadge({ kind: 'partner' }).kind).toBe('other');
		// An older homeCore names no source: everything is its own.
		expect(sourceBadge(undefined).kind).toBe('official');
	});

	it('says what a source is and who added it', () => {
		expect(sourceLine(source({ kind: 'official' }))).toBe(
			'Built, signed and reviewed by homeCore. Always on.'
		);
		expect(sourceLine(source(), 'en-US')).toBe(
			'Run by someone else. Not reviewed by homeCore. Added by Alex on Dec 30.'
		);
		expect(sourceLine(source({ kind: 'community', added_by: '', added_at: '' }))).toBe(
			'Listed by their authors. Not reviewed by homeCore.'
		);
		expect(sourceLine(source({ declared: true }))).toContain('Written in homecore.toml.');
		expect(sourceLine(source({ added_at: 'soon' }), 'en-US')).toContain('Added by Alex.');
		expect(sourceLine(source({ added_by: 'whitelist' }), 'en-US')).toContain(
			'Added from a trusted address on Dec 30.'
		);
	});

	it('says how a source is doing', () => {
		expect(sourceStatus(source())).toEqual({ word: 'Up to date', tone: 'good' });
		expect(sourceStatus(source({ status: 'off' })).word).toBe('Off');
		expect(sourceStatus(source({ status: 'stale' }))).toEqual({ word: 'Out of date', tone: 'on' });
		expect(sourceStatus(source({ status: 'not_read' })).word).toBe('Not read yet');
		const changed = source({
			status: 'problem',
			problem: { code: 'key_changed', message: 'm', remedy: 'r' },
			new_key: { fingerprint: 'ab', fingerprint_short: 'ab' }
		});
		expect(sourceStatus(changed)).toEqual({ word: 'New key to confirm', tone: 'bad' });
		expect(sourceFix(changed)).toBe('key');
		const back = source({
			status: 'problem',
			problem: { code: 'rolled_back', message: 'm', remedy: 'r' }
		});
		expect(sourceStatus(back).word).toBe('Needs attention');
		expect(sourceFix(back)).toBe('accept');
		// One written in homecore.toml is put right there.
		expect(sourceFix({ ...back, declared: true })).toBeNull();
		expect(
			sourceFix(
				source({ status: 'problem', problem: { code: 'unreachable', message: '', remedy: '' } })
			)
		).toBeNull();
		expect(sourceFix(source())).toBeNull();
	});

	it('counts plugins and reads hosts', () => {
		expect(pluginCount(42)).toBe('42 plugins');
		expect(pluginCount(1)).toBe('1 plugin');
		expect(pluginCount(0)).toBe('0 plugins');
		expect(pluginCount(null)).toBe('');
		expect(hostOf('https://plugins.homecore.io/index.json')).toBe('plugins.homecore.io');
		expect(hostOf('not an address')).toBe('not an address');
		expect(hostOf(undefined)).toBe('');
	});

	it('tells a source address from anything else', () => {
		for (const ok of [
			'plugins.homecore.io',
			'https://plugins.example.net/index.json',
			' https://plugins.example.net/x/ ',
			'plugins.example.net:8443/source'
		])
			expect(looksLikeAddress(ok), ok).toBe(true);
		for (const bad of [
			'',
			'sam',
			'http://plugins.example.net',
			'ftp://x.example.net',
			'a b.example.net'
		])
			expect(looksLikeAddress(bad), bad).toBe(false);
		expect(addressProblem('')).toBeNull();
		expect(addressProblem('plugins.example.net')).toBeNull();
		expect(addressProblem('http://plugins.example.net')).toBe(
			'A source’s address starts with https://'
		);
		expect(addressProblem('sam')).toBe('That is not a source’s address.');
		// A trial source on homeCore's own machine: homeCore decides, not the app.
		expect(addressProblem('http://127.0.0.1:18191')).toBeNull();
		expect(looksLikeAddress('http://127.0.0.1:18191/index.json')).toBe(true);
		expect(addressProblem('http://127.0.0.1.example.net')).toBe(
			'A source’s address starts with https://'
		);
		expect(addressProblem('http://localhost:18191')).toBe(
			'A source’s address starts with https://'
		);
	});
});

describe('a Catalog plugin from a source', () => {
	it('says who made it and that homeCore has not looked', () => {
		expect(byline(plugin())).toBe('by dana');
		expect(byline(plugin({ source: official }))).toBe('homeCore');
		expect(byline(plugin({ source: undefined }))).toBe('homeCore');
		expect(byline(plugin({ author: '', source: sams }))).toBe('from Sam’s plugins');
		expect(reviewLine(plugin())).toBe(
			'Listed by its author, not reviewed, tested or vouched for by homeCore.'
		);
		expect(reviewLine(plugin({ source: sams }))).toBe(
			'Listed by Sam’s plugins, not reviewed, tested or vouched for by homeCore.'
		);
		expect(reviewLine(plugin({ source: official }))).toBeNull();
		expect(reviewLine(plugin({ source: undefined }))).toBeNull();
	});

	it('says where it comes from', () => {
		expect(licenseLine(plugin())).toBe('Open source, MIT');
		expect(licenseLine(plugin({ license: '' }))).toBe('Open source');
		expect(licenseLine(plugin({ source_code: 'closed' }))).toBe('Closed source');
		expect(licenseLine(plugin({ source_code: undefined }))).toBe('Closed source');
		expect(originLine(plugin(), '0.1.0')).toBe('Built from github.com/dana/hc-shelly at v0.1.0');
		expect(originLine(plugin({ repo: '', source: sams }))).toBe('Listed by Sam’s plugins');
		// Closed source: released there, and nobody can read what it was built from.
		expect(originLine(plugin({ source_code: 'closed' }), '0.1.0')).toBe(
			'Released at github.com/dana/hc-shelly as v0.1.0'
		);
		expect(repoLink(plugin())).toBe('https://github.com/dana/hc-shelly');
		// Closed source has no source to link to; a repo that is not one is not a link.
		expect(repoLink(plugin({ source_code: 'closed' }))).toBeNull();
		expect(repoLink(plugin({ repo: 'javascript:alert(1)' }))).toBeNull();
		expect(contactLink('https://github.com/dana/hc-shelly/issues')).toBe(
			'https://github.com/dana/hc-shelly/issues'
		);
		expect(contactLink('dana@example.net')).toBe('mailto:dana@example.net');
		expect(contactLink('javascript:alert(1)')).toBeNull();
		expect(contactLink('http://example.net')).toBeNull();
		// A trial source on this machine: its link is plain http, and not shown.
		expect(contactLink('http://127.0.0.1:18191/who.html')).toBeNull();
		expect(contactLink('https://fernbank.example/who')).toBe('https://fernbank.example/who');
		expect(contactLink(undefined)).toBeNull();
	});

	it('lists what it can do, the network always', () => {
		const nothing = canDo({ devices: [], listen: [] });
		expect(nothing.map((c) => c.title)).toEqual([
			'Kept to its own folder',
			'Can reach your network and the internet',
			'Asks for nothing else'
		]);
		const asks = canDo(asksOf(plugin(), '0.2.0'));
		expect(asks.map((c) => c.title)).toEqual([
			'Kept to its own folder',
			'Can reach your network and the internet',
			'Listens on port 8123',
			'Uses /dev/ttyUSB0'
		]);
		expect(asks.filter((c) => c.tone === 'asks')).toHaveLength(2);
		expect(canDo({ listen: [80, 443] })[2]!.title).toBe('Listens on ports 80, 443');
		const open = canDo({}, false);
		expect(open[0]!.title).toBe('Not kept to its own folder');
		expect(open[1]!.title).toBe('Can reach your network and the internet');
	});

	it('reads what a version asks for, and what an update adds', () => {
		expect(asksOf(plugin(), '0.1.0')).toEqual({ devices: [], listen: [] });
		expect(asksOf(plugin())).toEqual({ devices: ['/dev/ttyUSB0'], listen: [8123] });
		// A version with no listing asks for nothing.
		expect(asksOf(plugin({ versions: [{ version: '1.0.0', artifacts: [] }] }), '1.0.0')).toEqual(
			{}
		);
		expect(asksMore(plugin(), '0.1.0', '0.2.0')).toEqual(['port 8123', '/dev/ttyUSB0']);
		expect(asksMore(plugin(), '0.2.0', '0.2.0')).toEqual([]);
		expect(asksMore(plugin(), '0.2.0', '0.1.0')).toEqual([]);
		// The version it runs is gone from the list: what it was installed with counts.
		expect(asksMore(plugin(), '0.0.9', '0.2.0')).toEqual([]);
		expect(asksMore(plugin(), '0.0.9', '0.2.0', { listen: [], devices: [] })).toEqual([
			'port 8123',
			'/dev/ttyUSB0'
		]);
		expect(asksMore(plugin(), '0.0.9', '0.2.0', { listen: [8123] })).toEqual(['/dev/ttyUSB0']);
		// And it counts over the list when both are there.
		expect(
			asksMore(plugin(), '0.1.0', '0.2.0', { listen: [8123], devices: ['/dev/ttyUSB0'] })
		).toEqual([]);
		// What it runs is not listed (withdrawn, or older than the list): nothing to compare.
		expect(asksMore(plugin(), '0.0.1', '0.2.0')).toEqual([]);
		expect(asksMore(plugin(), undefined, '0.2.0')).toEqual([]);
	});

	it('says when its source withdrew it', () => {
		expect(withdrawnOf(plugin())).toBeNull();
		expect(withdrawnLine(plugin())).toBeNull();
		const whole = plugin({ withdrawn: { reason: 'Its author asked.', date: '2027-01-04' } });
		expect(withdrawnOf(whole, '0.1.0')).toEqual({
			whole: true,
			reason: 'Its author asked.',
			date: '2027-01-04'
		});
		expect(withdrawnLine(whole)).toBe(
			'Withdrawn by homeCore community on 2027-01-04: Its author asked.'
		);
		const one = plugin({
			withdrawn_versions: { '0.1.0': { reason: 'It bricks dimmers.', date: '' } }
		});
		expect(withdrawnOf(one, '0.2.0')).toBeNull();
		expect(withdrawnLine(one, '0.1.0')).toBe(
			'Version 0.1.0 was withdrawn by homeCore community: It bricks dimmers.'
		);
		expect(withdrawnLine(plugin({ withdrawn: {} }))).toBe('Withdrawn by homeCore community.');
	});

	it('ends a remedy like a sentence', () => {
		expect(ended('Check the address')).toBe('Check the address.');
		expect(ended('Check the address. ')).toBe('Check the address.');
		expect(ended(undefined)).toBe('');
	});

	it('reads the risk homeCore asks to be accepted', () => {
		const refused = {
			ok: false,
			status: 409,
			body: {
				code: 'risk_not_accepted',
				risk: { statement: 'It is not made or reviewed by homeCore.', asks: { listen: [8123] } }
			}
		};
		expect(riskOf(refused)).toEqual({
			statement: 'It is not made or reviewed by homeCore.',
			asks: { listen: [8123] }
		});
		expect(riskOf({ ok: false, status: 409, body: { code: 'withdrawn' } })).toBeNull();
		expect(riskOf({ ok: false, status: 502, body: refused.body })).toBeNull();
		expect(riskOf({ ok: true })).toBeNull();
		expect(riskOf({ ok: false, status: 409, body: 'no' })).toBeNull();
	});

	it('asks a source for its own icon', () => {
		const listed = { id: 'plugin.shelly', has_icon: true, icon: { sha256: 'abcdef0123456789' } };
		expect(pluginIconUrls(null, { ...listed, source: community })?.light).toBe(
			'/api/v1/plugins/catalog/plugin.shelly/icon?theme=light&source=community&v=abcdef012345'
		);
		expect(pluginIconUrls(null, { ...listed, source: official })?.light).toBe(
			'/api/v1/plugins/catalog/plugin.shelly/icon?theme=light&v=abcdef012345'
		);
	});

	it('sends a source plugin’s update back to its source', () => {
		expect(updateFrom(plugin())).toEqual({ source: 'community', acceptRisk: true });
		expect(updateFrom(plugin({ source: official }))).toBeUndefined();
		expect(updateFrom(plugin({ source: undefined }))).toBeUndefined();
		expect(updateFrom(null)).toBeUndefined();
	});
});

describe('the Catalog’s source filter', () => {
	const sources: CatalogSource[] = [
		{ ...official, enabled: true, status: 'ok' },
		{ ...community, enabled: true, status: 'ok' },
		{
			...sams,
			enabled: true,
			status: 'problem',
			problem: { code: 'unreachable', message: 'm', remedy: 'r' }
		},
		{ id: 'off', name: 'Off', kind: 'other', enabled: false, status: 'off' }
	];
	const list = [
		plugin({ id: 'plugin.hue', source: official }),
		plugin({ id: 'plugin.old', source: undefined }),
		plugin({ id: 'plugin.shelly' }),
		plugin({ id: 'plugin.pool', source: sams })
	];

	it('offers a chip per source that lists something', () => {
		expect(sourceChips(list, sources)).toEqual([
			{ id: ALL_SOURCES, label: 'All sources', count: 4 },
			{ id: 'homecore', label: 'homeCore', count: 2 },
			{ id: 'community', label: 'homeCore community', count: 1 },
			{ id: 'sam', label: 'Sam’s plugins', count: 1 }
		]);
		// One source: nothing to filter by.
		expect(sourceChips(list.slice(0, 2), sources)).toEqual([]);
		expect(sourceChips([], sources)).toEqual([]);
		// A source the list names and `sources` does not is still a chip.
		expect(sourceChips(list, []).map((c) => c.label)).toEqual([
			'All sources',
			'homeCore',
			'homeCore community',
			'Sam’s plugins'
		]);
	});

	it('filters by source', () => {
		expect(fromSource(list, ALL_SOURCES)).toHaveLength(4);
		expect(fromSource(list, 'homecore').map((p) => p.id)).toEqual(['plugin.hue', 'plugin.old']);
		expect(fromSource(list, 'sam').map((p) => p.id)).toEqual(['plugin.pool']);
		expect(fromSource(list, 'gone')).toEqual([]);
	});

	it('names the sources that could not be read', () => {
		expect(troubled(sources).map((s) => s.id)).toEqual(['sam']);
	});
});

describe('an installed plugin', () => {
	const cannot = {
		level: 'error' as const,
		code: 'cannot_contain',
		message: 'This computer’s system is too old to contain plugins, so homeCore has not started it.'
	};

	it('says whether it is contained', () => {
		const on = containmentOf({
			contained: true,
			containment: { files: true, listening: true },
			status: 'active'
		});
		expect([on.state, on.word, on.tone]).toEqual(['contained', 'Contained', 'good']);
		expect(on.action).toBe('Run without containment');
		const partial = containmentOf({
			contained: true,
			containment: { files: true, listening: false },
			status: 'active'
		});
		expect(partial.line).toContain('too old to limit the ports');
		const pending = containmentOf({ contained: true, containment: null, status: 'starting' });
		expect([pending.state, pending.word]).toEqual(['pending', 'Contained when it starts']);
		const open = containmentOf({ contained: false, status: 'active' });
		expect([open.state, open.word, open.tone, open.action]).toEqual([
			'open',
			'Not contained',
			'on',
			'Contain it'
		]);
		// Who let it out stands with it for as long as it runs that way.
		expect(
			containmentOf({
				contained: false,
				status: 'active',
				uncontained_by: 'user:Alex',
				uncontained_at: '2026-12-30T10:00:00Z'
			}).line
		).toMatch(/other plugins’ files\. Alex turned containment off on \w+ 30\.$/);
		const stuck = containmentOf({ contained: true, notices: [cannot], status: 'stopped' });
		expect([stuck.state, stuck.word, stuck.tone]).toEqual(['cannot', 'Not started', 'bad']);
		expect(stuck.line).toBe(cannot.message);
		// Let out, the notice no longer holds.
		expect(containmentOf({ contained: false, notices: [cannot], status: 'active' }).state).toBe(
			'open'
		);
	});

	it('marks the list only where a person should notice', () => {
		const contained = {
			contained: true,
			containment: { files: true, listening: true },
			status: 'active'
		};
		expect(containmentMark({ ...contained, source: 'community' })).toBeNull();
		expect(containmentMark({ contained: false, source: 'community', status: 'active' })).toEqual({
			word: 'Not contained',
			tone: 'on'
		});
		// homeCore's own plugins are not contained, and that is not news.
		expect(containmentMark({ contained: false, status: 'active' })).toBeNull();
		expect(containmentMark({ contained: true, notices: [cannot], status: 'stopped' })).toEqual({
			word: 'Not started',
			tone: 'bad'
		});
	});

	it('finds what its source says about it', () => {
		const notices = [
			{ level: 'warning' as const, code: 'withdrawn', message: 'Withdrawn.' },
			{ level: 'info' as const, code: 'source_gone', message: 'Gone.' },
			{ level: 'warning' as const, code: 'receiver_unreachable', message: 'Other.' }
		];
		expect(sourceNotices({ notices }).map((n) => n.code)).toEqual(['withdrawn', 'source_gone']);
		expect(isWithdrawn({ notices })).toBe(true);
		expect(isWithdrawn({ notices: notices.slice(1) })).toBe(false);
		expect(isWithdrawn({})).toBe(false);
	});

	it('says where it was installed from', () => {
		const sources = [
			{ ...community, enabled: true },
			{ ...sams, enabled: false }
		];
		expect(installedFrom({ source: null }, sources)).toBeNull();
		// Not read yet is not removed: nothing is said until the sources are known.
		expect(installedFrom({ source: 'community' }, null)).toBeNull();
		expect(installedFrom({}, sources)).toBeNull();
		expect(installedFrom({ source: 'community' }, sources)).toEqual({
			word: 'Community',
			kind: 'community',
			tone: 'info',
			gone: false
		});
		expect(installedFrom({ source: 'sam' }, sources)).toEqual({
			word: 'Other source',
			kind: 'other',
			tone: 'off',
			gone: true
		});
		expect(installedFrom({ source: 'removed' }, sources)).toEqual({
			word: 'Source removed',
			kind: 'other',
			tone: 'off',
			gone: true
		});
	});
});

describe('a source’s plugin on a plugin runtime', () => {
	const rt = { id: 'rt-1', name: 'Node upstairs', kind: 'node' };
	const kind = (k: string) => (k === 'node' ? 'Node.js' : k);

	it('says on the install screen where it will run', () => {
		expect(runsLine({ state: 'here' }, undefined, kind)).toEqual({
			line: 'It runs on homeCore’s own computer, kept to its own folder.'
		});
		const none = runsLine({ state: 'none', kind: 'node' }, undefined, kind);
		expect(none.on).toBeUndefined();
		expect(none.line).toBe('It runs on a Node.js runtime, kept to its own folder there.');
		const one = runsLine(
			{ state: 'ready', kind: 'node', on: [{ runtime_id: 'rt-1', name: 'Node upstairs' }] },
			undefined,
			kind
		);
		expect(one.on).toBe('Node upstairs');
		expect(one.line).toContain(
			'It runs on Node upstairs, a Node.js runtime, kept to its own folder there.'
		);
		expect(one.line).toContain('checks it against the source’s signed list');
		const two = {
			state: 'ready',
			kind: 'node',
			on: [
				{ runtime_id: 'rt-1', name: 'Node upstairs' },
				{ runtime_id: 'rt-2', name: 'Node in the shed' }
			]
		};
		expect(runsLine(two, undefined, kind).on).toBeUndefined();
		expect(runsLine(two, undefined, kind).line).toContain('which you choose');
		expect(runsLine(two, 'rt-2', kind).on).toBe('Node in the shed');
	});

	it('promises no containment from a runtime too old to give it', () => {
		const one = {
			state: 'ready',
			kind: 'node',
			on: [{ runtime_id: 'rt-1', name: 'Node upstairs' }]
		};
		const old = runsLine(one, undefined, kind, () => true);
		expect(old.on).toBeUndefined();
		expect(old.waitsFor).toBe('Node upstairs');
		expect(old.line).toBe(
			'It would run on Node upstairs, a Node.js runtime, which is too old to keep a plugin to its own folder. Nothing is installed until Node upstairs is updated.'
		);
		expect(old.line).not.toContain('kept to its own folder there');
		const two = {
			state: 'ready',
			kind: 'node',
			on: [
				{ runtime_id: 'rt-1', name: 'Node upstairs' },
				{ runtime_id: 'rt-2', name: 'Node in the shed' }
			]
		};
		// Every one too old, none chosen.
		expect(runsLine(two, undefined, kind, () => true).waitsFor).toBe(
			'one of your Node.js runtimes'
		);
		// One new enough: that one is what it runs on.
		const mixed = runsLine(two, 'rt-2', kind, (r) => r.runtime_id === 'rt-1');
		expect(mixed.on).toBe('Node in the shed');
		expect(mixed.waitsFor).toBeUndefined();
		// And what it can do says it waits, not that it is kept.
		const can = canDo({}, true, undefined, 'Node upstairs');
		expect(can[0]!.title).toBe('Not installed until Node upstairs is updated');
		expect(can.map((c) => c.title).join(' ')).not.toContain('Kept to its own folder on');
	});

	it('says before the install that a runtime is too old for a source’s plugin', () => {
		expect(tooOldForSources({ host_version: '0.2.12' })).toBe(true);
		expect(tooOldForSources({ host_version: '0.2.13' })).toBe(false);
		expect(tooOldForSources({ host_version: '0.10.0' })).toBe(false);
		expect(tooOldForSources({})).toBe(true);
		expect(tooOldLine({ name: 'Node upstairs', host_version: '0.2.12' })).toBe(
			'Node upstairs is version 0.2.12. Plugins from a source need version 0.2.13 or later, which keeps them to their own folder. Update it first: pull the newer image and restart its container.'
		);
		expect(tooOldLine({ name: 'Node upstairs' })).toContain('has not said which version it is');
	});

	it('says what it can do there, contained or not', () => {
		const kept = canDo({ devices: ['/dev/ttyUSB0'] }, true, 'Node upstairs');
		expect(kept[0]!.title).toBe('Kept to its own folder on Node upstairs');
		expect(kept[0]!.detail).toContain('the runtime’s key to homeCore');
		expect(kept[2]!.detail).toContain('the computer that runtime is on');
		const open = canDo({}, false, 'Node upstairs');
		expect(open[0]!.title).toBe('Not kept to its own folder on Node upstairs');
		expect(open[0]!.tone).toBe('open');
	});

	it('shows what the runtime says is in force, and nothing before it says', () => {
		const pending = containmentOf({
			contained: true,
			containment: null,
			status: 'active',
			runtime: rt
		});
		expect([pending.state, pending.tone]).toEqual(['pending', 'off']);
		expect(pending.line).toContain('Node upstairs keeps it to its own folder from its next start');
		expect(pending.line).toContain('has not said yet');
		const on = containmentOf({
			contained: true,
			containment: { files: true, listening: true },
			status: 'active',
			runtime: rt
		});
		expect([on.state, on.word]).toEqual(['contained', 'Contained']);
		expect(on.line).toContain('Kept to its own folder on Node upstairs');
		const partial = containmentOf({
			contained: true,
			containment: { files: true, listening: false },
			status: 'active',
			runtime: rt
		});
		expect(partial.line).toContain('too old to limit the ports');
		const open = containmentOf({
			contained: false,
			status: 'active',
			runtime: rt,
			source: 'community'
		});
		expect(open.line).toContain('everything Node upstairs can');
		// Who let it out and when is said for a plugin on a runtime too.
		const letOut = containmentOf({
			contained: false,
			status: 'active',
			runtime: rt,
			source: 'community',
			uncontained_by: 'ip_whitelist',
			uncontained_at: '2026-12-30T10:00:00Z'
		});
		expect(letOut.line).toContain('Someone at a trusted address turned containment off on');
		expect(
			containmentMark({ contained: false, status: 'active', runtime: rt, source: 'community' })
		).toEqual({
			word: 'Not contained',
			tone: 'on'
		});
		// homeCore's own plugin on a runtime, not contained: not news.
		expect(containmentMark({ contained: false, status: 'active', runtime: rt })).toBeNull();
		const stuck = containmentOf({
			contained: true,
			status: 'offline',
			runtime: rt,
			notices: [
				{
					level: 'error',
					code: 'cannot_contain',
					message: 'This plugin was not started. Its runtime has no Landlock.'
				}
			]
		});
		expect([stuck.state, stuck.word, stuck.tone]).toEqual(['cannot', 'Not started', 'bad']);
		expect(stuck.line).toContain('no Landlock');
	});
});

describe('when a source was last read', () => {
	const NOW = Date.parse('2026-12-31T12:00:00Z');
	const at = (min: number) => new Date(NOW - min * 60_000).toISOString();
	it('says it once when the list was accepted at that reading', () => {
		expect(lastReadLine({ checked_at: at(3), accepted_at: at(3) }, NOW)).toBe('3 min ago');
		// Seconds apart reads as the same time: "just now; ... just now" said nothing.
		expect(lastReadLine({ checked_at: at(0), accepted_at: at(0.4) }, NOW)).toBe('just now');
	});
	it('says which list is in use when a later reading was not accepted', () => {
		expect(lastReadLine({ checked_at: at(0), accepted_at: at(125) }, NOW)).toBe(
			'just now. The list in use was read 2 h ago'
		);
		expect(lastReadLine({ checked_at: at(4) }, NOW)).toBe(
			'4 min ago. No list from it has been accepted'
		);
		expect(lastReadLine({}, NOW)).toBeNull();
	});
});

describe('a source’s mark', () => {
	it('is C for homeCore’s community list, else the name’s first letter', () => {
		expect(sourceInitial({ name: 'homeCore community plugins', kind: 'community' })).toBe('C');
		expect(sourceInitial({ name: 'sam’s plugins', kind: 'other' })).toBe('S');
		expect(sourceInitial({ name: ' ' })).toBe('?');
	});
});
