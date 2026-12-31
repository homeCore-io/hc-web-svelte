import { describe, expect, test } from 'vitest';
import {
	anyTrouble,
	troubleCount,
	commandText,
	commandsByPlugin,
	connectionText,
	connectionsFor,
	denyBody,
	denyQuestion,
	denyText,
	diagnosticFacts,
	diagnosticGroups,
	durationLabel,
	extraCopies,
	hostOf,
	instanceFacts,
	peersOf,
	refuseLabel,
	remediationText,
	restartText,
	shortWarning,
	stepText,
	stepsByRule,
	type BrokerConnection,
	type BrokerConnections,
	type DenyEntry,
	type Diagnostics
} from './diagnostics.js';

const NOW = Date.parse('2026-12-05T10:05:00Z');

const conn = (c: Partial<BrokerConnection>): BrokerConnection => ({
	id: 1,
	client_id: 'plugin.hue',
	user: 'plugin.hue',
	peer: '127.0.0.1:53422',
	listener: 'homecore-tcp',
	connected_at: '2026-12-05T10:00:02Z',
	login: 'accepted',
	replaced: false,
	knock_offs: 0,
	...c
});

// As homeCore's example has it: the plugin live from loopback, a stale copy
// from a leftover container pushed off.
const BROKER: BrokerConnections = {
	live: [conn({ id: 41, knock_offs: 120 }), conn({ id: 7, client_id: 'internal.core' })],
	recent: [
		conn({
			id: 40,
			peer: '172.18.0.4:40112',
			connected_at: '2026-12-05T10:00:00Z',
			closed_at: '2026-12-05T10:00:02Z',
			replaced: true,
			knock_offs: 120,
			reason: 'knocked off: another connection came in with the same client id'
		}),
		conn({
			id: 38,
			peer: '172.18.0.4:40100',
			connected_at: '2026-12-05T09:59:56Z',
			closed_at: '2026-12-05T09:59:58Z',
			replaced: true
		})
	],
	knocked_off: [
		{
			client_id: 'plugin.hue',
			count: 120,
			first: '2026-12-05T09:56:00Z',
			last: '2026-12-05T10:00:02Z'
		}
	],
	knocked_off_window_secs: 1800,
	deny_enforced: true
};

describe('a plugin’s running copy', () => {
	test('only what it sends, in words', () => {
		expect(instanceFacts(undefined)).toEqual([]);
		expect(instanceFacts({})).toEqual([]);
		expect(
			instanceFacts(
				{
					instance_id: 'a1b2',
					pid: 4242,
					connects: 1,
					replaced: 0,
					dropped_commands: 0,
					last_heartbeat_at: '2026-12-05T10:04:48Z'
				},
				NOW
			)
		).toEqual([
			{ label: 'Process id', value: '4242' },
			{ label: 'Connections made', value: '1 (never reconnected)' },
			{ label: 'Pushed off', value: 'never' },
			{ label: 'Commands dropped', value: 'none' },
			{ label: 'Last heartbeat', value: '12 s ago' },
			{ label: 'Copy id', value: 'a1b2' }
		]);
		// Its first heartbeat says 0, written before the connection it came over.
		expect(instanceFacts({ connects: 0 }, NOW)).toEqual([
			{ label: 'Connections made', value: '1 (never reconnected)' }
		]);
		const fighting = instanceFacts({ connects: 61, replaced: 60, dropped_commands: 3 }, NOW);
		expect(fighting.map((f) => f.value)).toEqual([
			'61 since it started',
			'60 times, by another connection under its id',
			'3'
		]);
	});

	test('copies are listed only when there are two or more', () => {
		const one = { instance_id: 'a', first_seen: '', last_seen: '' };
		expect(extraCopies({ copies: [one] })).toEqual([]);
		expect(extraCopies(undefined)).toEqual([]);
		expect(extraCopies({ copies: [one, { ...one, instance_id: 'b' }] })).toHaveLength(2);
	});

	test('a restart is not two copies running', () => {
		const one = { instance_id: 'a', first_seen: '', last_seen: '' };
		const two = [one, { ...one, instance_id: 'b' }];
		expect(extraCopies({ copies: two, together: [] })).toEqual([]);
		expect(extraCopies({ copies: two, together: [one.instance_id, 'b'] })).toHaveLength(2);
	});

	test('its diagnostics as key and value, never raw JSON', () => {
		const now = Date.parse('2026-12-05T10:05:00Z');
		expect(diagnosticFacts(undefined)).toEqual([]);
		const facts = diagnosticFacts(
			{
				last_good_refresh: '2026-12-05T10:00:00Z',
				event_stream_up: false,
				last_error: null,
				bridges: { b1: 'ok' },
				hosts: []
			},
			now
		);
		expect(facts.map((f) => f.label)).toEqual([
			'Last good refresh',
			'Event stream up',
			'Last error',
			'Bridges, b1',
			'Hosts'
		]);
		expect(facts[1]!.value).toBe('No');
		expect(facts[2]!.value).toBe('None');
		expect(facts[3]!.value).toBe('ok');
		expect(facts[4]!.value).toBe('None');
		expect(facts.some((f) => /[{}"]/.test(f.value))).toBe(false);
		expect(facts[0]!.value).not.toContain('T10:00');
	});

	test('its diagnostics in groups, one for each named thing', () => {
		const groups = diagnosticGroups({
			version: 3,
			bridges: {
				'001788': { event_stream: 'up', host: '10.0.0.2', last_error: null, reachable: true }
			}
		});
		expect(groups.map((g) => g.title)).toEqual(['', 'Bridges: 001788']);
		expect(groups[0]!.facts).toEqual([{ label: 'Version', value: '3' }]);
		expect(groups[1]!.facts).toEqual([
			{ label: 'Event stream', value: 'up' },
			{ label: 'Host', value: '10.0.0.2' },
			{ label: 'Last error', value: 'None' },
			{ label: 'Reachable', value: 'Yes' }
		]);
		expect(diagnosticGroups(undefined)).toEqual([]);
	});
});

describe('what homeCore did by itself', () => {
	const r = {
		last_restart_at: '2026-12-05T09:58:00Z',
		reason: 'kept being knocked off the broker by another connection under its id'
	};
	test('each result in plain words', () => {
		expect(remediationText({ ...r, result: 'checking' }, NOW)).toMatch(/too soon to say/);
		expect(remediationText({ ...r, result: 'knock_offs_stopped' }, NOW)).toMatch(
			/that fixed it.*old copy of itself/
		);
		expect(remediationText({ ...r, result: 'knock_offs_continued' }, NOW)).toMatch(
			/still pushes it off.*somewhere else/
		);
		expect(remediationText({ ...r, result: 'restart_failed' }, NOW)).toMatch(/didn’t go through/);
		expect(remediationText({ ...r, result: 'checking' }, NOW)).toContain(
			'(kept being knocked off the broker by another connection under its id)'
		);
	});
	test('a restart in the list', () => {
		expect(
			restartText(
				{ plugin_id: 'plugin.hue', at: r.last_restart_at, ...r, result: 'knock_offs_stopped' },
				NOW
			)
		).toMatch(/: kept being knocked off .* · that fixed it$/);
	});
});

describe('broker connections', () => {
	test('an address without its port', () => {
		expect(hostOf('172.18.0.4:40112')).toBe('172.18.0.4');
		expect(hostOf('[::1]:1883')).toBe('::1');
		expect(hostOf('10.0.0.5')).toBe('10.0.0.5');
		expect(hostOf(null)).toBeNull();
	});

	test('a plugin’s own, live and closed', () => {
		const c = connectionsFor(BROKER, 'plugin.hue');
		expect(c.live.map((x) => x.id)).toEqual([41]);
		expect(c.recent.map((x) => x.id)).toEqual([40, 38]);
		expect(c.knocked?.count).toBe(120);
		expect(connectionsFor(null, 'plugin.hue')).toEqual({
			live: [],
			recent: [],
			knocked: undefined
		});
	});

	test('a connection in a line', () => {
		expect(connectionText(BROKER.live[0]!, NOW)).toMatch(
			/^from 127\.0\.0\.1:53422 · connected since today, .* · its id was pushed off 120 times in 30 min$/
		);
		const closed = connectionText(BROKER.recent[0]!, NOW);
		expect(closed).toContain('knocked off: another connection came in with the same client id');
		expect(connectionText(conn({ peer: null }), NOW)).toMatch(
			/^from an address the broker didn’t log/
		);
		expect(connectionText(conn({ login: 'denied' }), NOW)).toContain('refused by the deny list');
	});

	test('the addresses a client id came from, each once, newest first', () => {
		expect(peersOf(BROKER, 'plugin.hue')).toEqual([
			{ host: '127.0.0.1', live: true, last: '2026-12-05T10:00:02Z', pushedOff: false },
			{ host: '172.18.0.4', live: false, last: '2026-12-05T10:00:02Z', pushedOff: true }
		]);
		expect(peersOf(BROKER, 'plugin.none')).toEqual([]);
	});
});

describe('refusing', () => {
	test('the body sent, the port dropped', () => {
		expect(denyBody({ client_id: 'plugin.hue', peer: '172.18.0.4:40112' }, 3600)).toEqual({
			client_id: 'plugin.hue',
			peer: '172.18.0.4',
			duration_secs: 3600
		});
		expect(denyBody({ client_id: 'x' }, 600, 'old copy')).toEqual({
			client_id: 'x',
			duration_secs: 600,
			reason: 'old copy'
		});
	});

	test('the question says when it takes effect and for how long', () => {
		const q = denyQuestion({ client_id: 'plugin.hue', peer: '172.18.0.4:40112' }, 6 * 3600);
		expect(q.title).toBe('Refuse plugin.hue from 172.18.0.4?');
		expect(q.lost[0]).toBe(
			'The broker refuses plugin.hue from 172.18.0.4 for 6 hours, then lets it in again.'
		);
		expect(q.lost.join(' ')).toMatch(/already up stays up until it next reconnects/);
		expect(q.lost.join(' ')).not.toMatch(/the plugin itself included/);
		// A whole client id refuses the plugin too: said so.
		const all = denyQuestion({ client_id: 'plugin.hue' }, 3600);
		expect(all.lost.join(' ')).toMatch(/the plugin itself included/);
		// The list is kept on disk: a restart doesn't clear it.
		expect(q.lost.join(' ')).not.toMatch(/clears the list/);
		expect(q.lost.at(-1)).toBe(
			'The refusal stays in force across a restart of homeCore; lift it sooner with “Let it in”.'
		);
		// A live connection, or the only address seen, may be the plugin itself.
		expect(q.lost.join(' ')).not.toMatch(/may be the plugin itself/);
		const mine = denyQuestion({ client_id: 'plugin.hue', peer: '172.18.0.4' }, 3600, true);
		expect(mine.lost).toContain(
			'This may be the plugin itself; it will be refused when it next reconnects.'
		);
	});

	// The accessible name starts with the visible label (WCAG 2.5.3).
	test('each Refuse button says what it refuses', () => {
		expect(refuseLabel({ client_id: 'plugin.hue', peer: '172.18.0.4:40112' })).toBe(
			'Refuse from this address: plugin.hue from 172.18.0.4'
		);
		expect(refuseLabel({ client_id: 'plugin.hue' })).toBe('Refuse this id everywhere: plugin.hue');
	});

	test('durations in words', () => {
		expect(durationLabel(3600)).toBe('1 hour');
		expect(durationLabel(7200)).toBe('2 hours');
		expect(durationLabel(600)).toBe('10 minutes');
	});

	test('an entry in a line', () => {
		const e: DenyEntry = {
			id: 'deny-1',
			client_id: 'plugin.hue',
			peer: '172.18.0.4',
			label: 'plugin.hue from 172.18.0.4',
			reason: null,
			created_at: '2026-12-05T10:01:00Z',
			expires_at: '2026-12-05T11:01:00Z',
			created_by: 'admin',
			refused: 0,
			last_refused_at: null
		};
		// Who added it is an id: the audit log says who, not this line.
		expect(denyText(e, NOW)).toMatch(/^nothing refused yet · until today, [^·]*$/);
		expect(denyText({ ...e, created_by: '5f0c…-uuid' }, NOW)).not.toMatch(/by /);
		expect(denyText({ ...e, refused: 2, last_refused_at: '2026-12-05T10:02:00Z' }, NOW)).toMatch(
			/^refused twice, last at /
		);
	});
});

describe('the diagnostics page', () => {
	const empty: Diagnostics = {
		generated_at: '2026-12-05T10:05:00Z',
		core: { version: '0.1.133', started_at: '2026-12-05T08:00:00Z', uptime_secs: 7500 },
		summary: [],
		plugins: [{ plugin_id: 'plugin.hue', health: { state: 'ok', problems: [] } }],
		broker: { available: true, knocked_off: [], deny: { enforced: true, entries: [] } },
		logs: { counts: { warn: 0, error: 0 }, recent: [] },
		silent_devices: [{ plugin_id: 'plugin.hue', devices: [] }],
		commands: { unconfirmed: [], failed: [] },
		rule_steps: [],
		restarts: []
	};

	test('nothing to look at, until something is', () => {
		expect(anyTrouble(empty)).toBe(false);
		expect(troubleCount(empty)).toBe(0);
		expect(
			troubleCount({ ...empty, broker: { ...empty.broker, knocked_off: BROKER.knocked_off } })
		).toBe(BROKER.knocked_off.length);
		expect(anyTrouble({ ...empty, summary: ['Hue is being knocked off'] })).toBe(true);
		expect(
			anyTrouble({ ...empty, broker: { ...empty.broker, knocked_off: BROKER.knocked_off } })
		).toBe(true);
	});

	test('commands grouped by plugin, the most first, newest first within', () => {
		const c = (plugin_id: string, sent_at: string, status = 'unconfirmed') => ({
			device_id: `${plugin_id}_lamp`,
			device_name: 'Den Lamp',
			plugin_id,
			status,
			sent_at
		});
		const g = commandsByPlugin({
			unconfirmed: [
				c('plugin.hue', '2026-12-05T10:00:00Z'),
				c('plugin.wled', '2026-12-05T10:01:00Z')
			],
			failed: [c('plugin.hue', '2026-12-05T10:02:00Z', 'failed')]
		});
		expect(g.map((x) => [x.plugin_id, x.list.map((y) => y.sent_at)])).toEqual([
			['plugin.hue', ['2026-12-05T10:02:00Z', '2026-12-05T10:00:00Z']],
			['plugin.wled', ['2026-12-05T10:01:00Z']]
		]);
	});

	test('a command in words', () => {
		const base = { device_id: 'd', device_name: 'Den Lamp', sent_at: '' };
		expect(commandText({ ...base, status: 'unconfirmed', source: 'rule' })).toBe(
			'Den Lamp no word back within 5 s · from a rule'
		);
		expect(commandText({ ...base, status: 'failed', message: 'bridge unreachable' })).toBe(
			'Den Lamp failed: bridge unreachable'
		);
	});

	test('rule steps grouped by rule', () => {
		const s = (rule_id: string, run_at: string) => ({
			rule_id,
			rule_name: rule_id.toUpperCase(),
			run_at,
			step: 'Turn on Den Lamp',
			step_index: 1,
			action_type: 'SetDeviceState',
			status: 'warning',
			message: 'no state change followed within 5 s'
		});
		const g = stepsByRule([s('a', '1'), s('b', '1'), s('b', '2')]);
		expect(g.map((x) => [x.name, x.steps.map((y) => y.run_at)])).toEqual([
			['B', ['2', '1']],
			['A', ['1']]
		]);
		// `step` is the step in words; its place is `step_index`, from 0.
		expect(stepText(s('a', '1'))).toBe(
			'Step 2: Turn on Den Lamp: no state change followed within 5 s'
		);
		expect(stepText({ ...s('a', '1'), status: 'error', message: '' })).toBe(
			'Step 2: Turn on Den Lamp: failed'
		);
	});
});

test('a command’s warning, short for a card', () => {
	expect(shortWarning('sent, but Hue can’t act on it: knocked off')).toBe(
		'Sent, but it can’t act on it'
	);
	expect(shortWarning('sent, but Hue may not act on it: slow')).toBe('Sent, but it may not work');
});
