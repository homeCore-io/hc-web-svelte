import { describe, expect, it } from 'vitest';
import type { PluginRecord } from './plugins.js';
import {
	pluginHealth,
	pluginHealthLine,
	keptOf,
	auditMatches,
	auditRows,
	auditWords,
	directiveOf,
	eventRow,
	folded,
	onlyNoise,
	readLevel,
	sourceOf,
	type AuditEntry,
	type EventHouse,
	type EventRow,
	plainMessage,
	tidyLog,
	addLogEntries,
	isGap,
	readLogFrame,
	skippedText,
	type LogEntry
} from './system.js';

const text = (w: { t: string }[]) => w.map((x) => x.t).join('');

describe('the log level', () => {
	it('reads the house’s own string for what it is', () => {
		// As found on the house: two bare levels, and the last wins.
		const r = readLevel('warn,rumqttc::state=info,rumqttd=info,info');
		expect(r.preset).toBeNull();
		expect(r.level).toBe('info');
		expect(r.note).toMatch(/last one wins/);
	});

	it('knows its presets, and keeps the broker quiet in each', () => {
		expect(directiveOf('detailed')).toBe('debug,rumqttc::state=info,rumqttd=info');
		expect(readLevel(directiveOf('quiet')).preset).toBe('quiet');
		expect(readLevel('info').preset).toBe('normal');
		const set = readLevel('info,hc_core=debug');
		expect(set.preset).toBeNull();
		expect(set.note).toMatch(/hc_core=debug/);
		expect(readLevel('debug').note).toMatch(/broker/);
	});
});

describe('log lines', () => {
	it('says where a line came from', () => {
		const at = (target: string, fields?: Record<string, unknown>) =>
			sourceOf({ timestamp: '', level: 'INFO', target, message: '', fields });
		expect(at('hc_core::timer_manager')).toBe('homeCore');
		expect(at('rumqttd::router::routing')).toBe('the broker');
		expect(at('hc_yolink::bridge', { plugin_id: 'plugin.yolink' })).toBe('YoLink');
	});
});

describe('log lines, tidied', () => {
	const raw =
		'2026-12-25T13:35:19.580695Z  INFO hc_hue::hue::api: Connected to the bridge; changes are heard bridge=001788 failures_before=0';
	const line = (timestamp: string, message: string, level = 'INFO') => ({
		timestamp,
		level,
		message
	});

	it('takes the time, level and module off a message', () => {
		expect(plainMessage(raw)).toBe(
			'Connected to the bridge; changes are heard bridge=001788 failures_before=0'
		);
		expect(plainMessage('2026-12-25T13:35:19Z WARN Slow answer')).toBe('Slow answer');
		expect(plainMessage('Connected to the bridge')).toBe('Connected to the bridge');
		expect(plainMessage('At 2026-12-25T13:35:19Z INFO it said')).toBe(
			'At 2026-12-25T13:35:19Z INFO it said'
		);
	});

	it('says a line once when it came twice in a second', () => {
		const clean = line('2026-12-25T13:35:19.581Z', 'Connected to the bridge; changes are heard');
		const other = line('2026-12-25T13:35:19.300Z', 'Registered 1 bridge');
		const got = tidyLog([line('2026-12-25T13:35:19.580Z', raw), other, clean]);
		expect(got).toEqual([clean, other]);
	});

	it('keeps a line said again later, or at another level', () => {
		const a = line('2026-12-25T13:35:19Z', 'Reading the bridge');
		const b = line('2026-12-25T13:35:25Z', 'Reading the bridge');
		const c = line('2026-12-25T13:35:25Z', 'Reading the bridge', 'WARN');
		expect(tidyLog([a, b, c])).toEqual([a, b, c]);
	});

	it('makes a lone raw line plain', () => {
		expect(tidyLog([line('2026-12-25T13:35:19Z', raw)])[0]!.message).toBe(
			'Connected to the bridge; changes are heard bridge=001788 failures_before=0'
		);
	});
});

describe('events, in words', () => {
	const house: EventHouse = {
		name: (id) => ({ fan: 'Exhaust Fan', plug: 'Office AC' })[id],
		schema: () => ({ attributes: { on: { type: 'boolean' } } }) as never,
		room: (id) => (id === 'fan' ? 'Bathroom' : undefined)
	};

	it('says what changed, and who changed it', () => {
		const r = eventRow(
			{
				type: 'device_state_changed',
				timestamp: '2026-10-17T16:19:00Z',
				device_id: 'fan',
				changed: ['on'],
				current: { on: true },
				change: { kind: 'homecore', source: 'rule', actor_name: 'Exhaust On at Close' }
			},
			house
		)!;
		expect(text(r.words)).toBe('Exhaust Fan: on · by Exhaust On at Close');
		expect(r.readings).toEqual([{ value: 'on', dir: 'none' }]);
		expect(r.by).toBe('by Exhaust On at Close');
		const warmer = eventRow(
			{
				type: 'device_state_changed',
				device_id: 'plug',
				changed: ['power'],
				previous: { power: 20 },
				current: { power: 30 }
			},
			house
		)!;
		expect(warmer.readings?.[0]).toMatchObject({ label: 'Power', dir: 'up' });
		const cooler = eventRow(
			{
				type: 'device_state_changed',
				device_id: 'plug',
				changed: ['power'],
				previous: { power: 40 },
				current: { power: 30 }
			},
			house
		)!;
		expect(cooler.readings?.[0]?.dir).toBe('down');
		expect(r.room).toBe('Bathroom');
		expect(
			text(eventRow({ type: 'rule_fired', rule_id: 'x', rule_name: 'Door Opened' }, house)!.words)
		).toBe('Rule Door Opened ran');
		expect(eventRow({ type: 'plugin_heartbeat' }, house)).toBeUndefined();
	});

	it('says when a command was not seen to work, and when it failed', () => {
		const nothing = eventRow(
			{
				type: 'device_command_unconfirmed',
				device_id: 'fan',
				status: 'unconfirmed',
				message: 'no state change followed within 5 s'
			},
			house
		)!;
		expect(text(nothing.words)).toBe(
			'Nothing happened after a command to Exhaust Fan (no state change followed within 5 s)'
		);
		expect(nothing.kind).toBe('warn');
		expect(nothing.href).toBe('/settings/devices/fan');
		const failed = eventRow(
			{
				type: 'device_command_unconfirmed',
				device_id: 'plug',
				status: 'failed',
				message: 'bridge unreachable'
			},
			house
		)!;
		expect(text(failed.words)).toBe('Command to Office AC failed: bridge unreachable');
	});

	it('says what was added, renamed, removed or put right — and anything new by its name', () => {
		const say = (e: Record<string, unknown>) => text(eventRow(e, house)!.words);
		expect(
			say({
				type: 'device_name_changed',
				device_id: 'fan',
				previous_name: 'Fan',
				current_name: 'Exhaust'
			})
		).toBe('Fan is now called Exhaust');
		expect(say({ type: 'device_removed', device_id: 'gone_one' })).toBe('gone_one was removed');
		expect(say({ type: 'alert_cleared', alert_id: 'wet:fan', device_id: 'fan' })).toBe(
			'Exhaust Fan no longer needs attention'
		);
		expect(say({ type: 'plugin_offline', plugin_id: 'plugin.sonos' })).toMatch(/went offline$/);
		expect(
			say({
				type: 'rule_evaluation_failed',
				rule_id: 'r',
				rule_name: 'Night',
				reason: 'script error'
			})
		).toBe('Rule Night couldn’t check whether to run: script error');
		expect(say({ type: 'something_new' })).toBe('something new');
		expect(eventRow({ type: 'custom', event_type: 'scheduler_tick' }, house)).toBeUndefined();
	});

	it('folds readings that change all the time, and repeated re-declarations', () => {
		const power = {
			type: 'device_state_changed',
			device_id: 'plug',
			changed: ['power'],
			current: { power: 30 }
		};
		expect(onlyNoise(power)).toBe(true);
		expect(onlyNoise({ ...power, changed: ['on', 'power'] })).toBe(false);
		const rows: EventRow[] = [
			...[1, 2, 3].map(() => eventRow({ ...power, timestamp: 't' }, house)!),
			...[1, 2].map(() => eventRow({ type: 'device_schema_changed', device_id: 'fan' }, house)!),
			eventRow({ type: 'rule_fired', rule_id: 'r', rule_name: 'R' }, house)!
		];
		const out = folded(rows, (r) => r.key.startsWith('d:plug'));
		expect(out).toHaveLength(3);
		expect(out[0]!.count).toBe(3);
		expect(text(out[0]!.words)).toBe('Office AC: Power changed 3 times');
		expect(text(out[1]!.words)).toBe('Exhaust Fan re-declared its controls 2 times');
		expect(out[1]!.kind).toBe('warn');
		// "Media position updated at changed 66 times" said the position moved.
		const pos = {
			type: 'device_state_changed',
			device_id: 'plug',
			changed: ['media_position', 'media_position_updated_at'],
			current: { media_position: 12, media_position_updated_at: '2026-10-28T12:00:00Z' }
		};
		const moved = folded(
			[1, 2].map(() => eventRow({ ...pos, timestamp: 't' }, house)!),
			() => true
		);
		expect(text(moved[0]!.words)).toBe('Office AC: Media position changed 2 times');
	});
});

describe('the audit, in words', () => {
	const entry = (over: Partial<AuditEntry>): AuditEntry => ({
		id: 1,
		ts: '2026-10-17T15:07:00Z',
		actor_type: 'user',
		actor_id: 'u',
		actor_label: 'user:admin',
		event_type: 'auth.login',
		target_kind: null,
		target_id: null,
		ip: null,
		user_agent: null,
		result: 'success',
		detail: {},
		...over
	});

	it('says who refused a connection at the broker, and who let it back', () => {
		const deny = (event_type: string, name?: string) =>
			text(
				auditWords(entry({ event_type, target_kind: 'broker_deny', detail: name ? { name } : {} }))
			);
		expect(deny('broker.deny_added', 'plugin.hue from 10.0.0.5')).toBe(
			'admin refused plugin.hue from 10.0.0.5 at the broker'
		);
		expect(deny('broker.deny_removed', 'plugin.hue')).toBe(
			'admin let plugin.hue connect to the broker again'
		);
		expect(deny('broker.deny_added')).toBe('admin refused a connection at the broker');
	});

	it('says whose containment was turned off or on, and which runtime was added', () => {
		const said = (event_type: string, target_kind: string, target_id: string) =>
			text(auditWords(entry({ event_type, target_kind, target_id })));
		expect(said('plugin.uncontained', 'plugin', 'plugin.example-node')).toBe(
			'admin turned containment off for the plugin plugin.example-node'
		);
		expect(said('plugin.contained', 'plugin', 'plugin.example-node')).toBe(
			'admin turned containment on for the plugin plugin.example-node'
		);
		expect(said('plugin_runtime.added', 'plugin_runtime', 'rt-80f9df6b')).toBe(
			'admin added the plugin runtime rt-80f9df6b'
		);
	});

	it('says what was installed, and from where', () => {
		const installed = (detail: Record<string, unknown>) =>
			text(auditWords(entry({ event_type: 'plugin.installed', target_kind: 'plugin', detail })));
		expect(
			installed({
				name: 'Example plugin',
				version: '0.1.0',
				source: 'community',
				source_name: 'homeCore community plugins'
			})
		).toBe('admin installed the plugin Example plugin 0.1.0 from homeCore community plugins');
		expect(
			installed({
				name: 'Example plugin',
				version: '0.1.1',
				replaced: '0.1.0',
				source_name: 'homeCore community plugins'
			})
		).toBe('admin updated the plugin Example plugin to 0.1.1 from homeCore community plugins');
		expect(installed({ name: 'Hue', version: '0.3.13', source_name: 'homeCore’s registry' })).toBe(
			'admin installed the plugin Hue 0.3.13 from homeCore’s registry'
		);
		// From a core before 0.3.26: as it always read.
		expect(installed({ name: 'Hue' })).toBe('admin installed the plugin Hue');
	});

	it('says what was done to a plugin source', () => {
		const did = (event_type: string) =>
			text(auditWords(entry({ event_type, target_kind: 'source', target_id: 'community' })));
		expect(did('source.added')).toBe('admin added the plugin source community');
		expect(did('source.refreshed')).toBe('admin read the plugin source community again');
		expect(did('source.key_confirmed')).toBe(
			'admin accepted the new signing key of the plugin source community'
		);
	});

	it('puts who did what to what as a sentence', () => {
		expect(text(auditWords(entry({})))).toBe('admin signed in');
		expect(
			text(
				auditWords(
					entry({
						event_type: 'automation.updated',
						target_kind: 'automation',
						detail: { name: 'Porch at sunset', fields: ['enabled'], enabled: false }
					})
				)
			)
		).toBe('admin turned off the rule Porch at sunset');
		expect(
			text(
				auditWords(
					entry({
						event_type: 'area.updated',
						target_kind: 'area',
						detail: { name: 'Den', renamed_to: 'Snug', fields: ['name'] }
					})
				)
			)
		).toBe('admin renamed the room Den to Snug');
		expect(
			text(
				auditWords(
					entry({ event_type: 'area.deleted', target_kind: 'area', detail: { name: 'Den' } })
				)
			)
		).toBe('admin removed the room Den');
		expect(
			text(
				auditWords(
					entry({
						result: 'denied',
						actor_type: 'anonymous',
						actor_label: 'attempted_username:bob'
					})
				)
			)
		).toBe('someone as “bob” couldn’t sign in: wrong password');
		expect(
			text(
				auditWords(entry({ event_type: 'api_key.revoked', actor_label: 'api_key:nas', detail: {} }))
			)
		).toBe('the key “nas” revoked the API key');
	});

	it('groups a day’s sign-ins, never changes', () => {
		const rows = auditRows(
			[
				entry({ id: 5, ts: '2026-10-17T16:00:00Z' }),
				entry({ id: 4, ts: '2026-10-17T15:00:00Z' }),
				entry({ id: 3, event_type: 'area.created', target_kind: 'area' }),
				entry({ id: 2, event_type: 'area.created', target_kind: 'area' }),
				entry({ id: 1, ts: '2026-10-16T12:00:00Z' })
			],
			'UTC'
		);
		expect(rows.map((r) => r.all.length)).toEqual([2, 1, 1, 1]);
	});

	it('filters by kind', () => {
		expect(auditMatches(entry({}), 'signins')).toBe(true);
		expect(auditMatches(entry({}), 'changes')).toBe(false);
		expect(auditMatches(entry({ result: 'denied' }), 'refused')).toBe(true);
		expect(auditMatches(entry({ event_type: 'scene.deleted' }), 'changes')).toBe(true);
	});
});

describe('a log level, kept', () => {
	it('is everything’s level and each module’s', () => {
		expect(keptOf('info')).toEqual({ level: 'info', targets: {} });
		expect(keptOf('debug,rumqttd=warn,hc_core::engine=trace')).toEqual({
			level: 'debug',
			targets: { rumqttd: 'warn', 'hc_core::engine': 'trace' }
		});
		expect(keptOf('hc_core=debug')).toBeNull();
	});
});

describe('the plugins at a glance', () => {
	const p = (id: string, enabled: boolean, status: string, levels: string[] = []) =>
		({
			plugin_id: id,
			enabled,
			status,
			managed: true,
			restart_count: 0,
			notices: levels.map((level) => ({ level, text: 'x' }))
		}) as unknown as PluginRecord;
	it('isn’t all well while a running plugin reports an error or a warning', () => {
		const h = pluginHealth([
			p('plugin.ecowitt', true, 'active', ['error']),
			p('plugin.weather', true, 'active', ['warning', 'warning']),
			p('plugin.reolink', true, 'active', ['info']),
			// Running though turned off: what it says still counts.
			p('plugin.lutron', false, 'active', ['error']),
			// Off and stopped: what it said last doesn't.
			p('plugin.hue', false, 'stopped', ['error'])
		]);
		expect(h).toEqual({ running: 3, all: 3, off: 2, trouble: 3 });
		expect(pluginHealthLine(h)).toBe('3 need a look · 2 turned off');
	});
	it('all well only when none needs a look', () => {
		expect(pluginHealthLine({ running: 2, all: 2, off: 0, trouble: 0 })).toBe('All well');
		expect(pluginHealthLine({ running: 1, all: 2, off: 1, trouble: 1 })).toBe(
			'Some aren’t running · 1 needs a look · 1 turned off'
		);
	});
});

describe('memory over the day', () => {
	const at = (h: number) => new Date(Date.UTC(2026, 0, 1, h)).toISOString();
	it('says steady under five percent, else up or down by how much', async () => {
		const { memoryTrend } = await import('./system.js');
		expect(memoryTrend(undefined)).toBe('Trend shows after a few minutes');
		expect(memoryTrend([{ at: at(0), bytes: 80_000_000 }])).toBe('Trend shows after a few minutes');
		expect(
			memoryTrend([
				{ at: at(0), bytes: 80_000_000 },
				{ at: at(9), bytes: 82_000_000 }
			])
		).toBe('Steady over 9 h');
		expect(
			memoryTrend([
				{ at: at(0), bytes: 80_000_000 },
				{ at: at(9), bytes: 92_000_000 }
			])
		).toBe('Up 12 MB over 9 h');
		expect(
			memoryTrend([
				{ at: at(0), bytes: 80_000_000 },
				{ at: new Date(Date.UTC(2026, 0, 1, 0, 30)).toISOString(), bytes: 60_000_000 }
			])
		).toBe('Down 20 MB over 30 min');
	});
	it('draws the notes as points, a flat line in the middle', async () => {
		const { sparkPoints } = await import('./system.js');
		expect(sparkPoints([1], 10, 10)).toBe('');
		expect(sparkPoints([5, 5], 10, 10)).toBe('0.0,5.0 10.0,5.0');
		expect(sparkPoints([0, 10], 10, 10)).toBe('0.0,9.0 10.0,1.0');
	});
	it('steps the history length through the list, all of it last', async () => {
		const { historyStep } = await import('./system.js');
		expect(historyStep(30, 1)).toBe(60);
		expect(historyStep(30, -1)).toBe(14);
		expect(historyStep(7, -1)).toBe(7);
		expect(historyStep(365, 1)).toBe(0);
		expect(historyStep(0, 1)).toBe(0);
		expect(historyStep(0, -1)).toBe(365);
		expect(historyStep(45, 1)).toBe(60);
		expect(historyStep(45, -1)).toBe(30);
	});
});

describe('a frame of the log stream', () => {
	const now = new Date('2026-12-30T10:00:00.000Z');
	const line = {
		timestamp: '2026-12-30T09:59:59.120Z',
		level: 'INFO',
		target: 'hc_core::engine',
		message: 'Rule fired'
	};

	it('is a log line', () => {
		expect(readLogFrame(JSON.stringify(line), now)).toEqual(line);
	});
	it('is the notice that lines were skipped', () => {
		expect(readLogFrame('{"type":"lagged","dropped":312}', now)).toEqual({
			skipped: 312,
			timestamp: '2026-12-30T10:00:00.000Z'
		});
	});
	it('is a line when only its fields say lagged', () => {
		const l = { ...line, fields: { type: 'lagged', dropped: 3 } };
		const got = readLogFrame(JSON.stringify(l), now)!;
		expect(isGap(got)).toBe(false);
		expect(got).toEqual(l);
	});
	it('is nothing when it is neither', () => {
		for (const data of [
			'ping',
			'null',
			'[]',
			'"lagged"',
			'{"type":"lagged"}',
			'{"type":"lagged","dropped":0}',
			'{"type":"lagged","dropped":"many"}',
			'{"type":"later","message":"x"}',
			'{"message":"no time, level or module"}'
		])
			expect(readLogFrame(data, now), data).toBeNull();
	});
});

describe('the log, added to', () => {
	const line = (message: string): LogEntry => ({
		timestamp: '2026-12-30T09:59:59Z',
		level: 'INFO',
		target: 't',
		message
	});
	const gap = (skipped: number, timestamp = '2026-12-30T10:00:00Z'): LogEntry => ({
		skipped,
		timestamp
	});

	it('keeps the newest rows, the mark in its place', () => {
		expect(addLogEntries([line('a'), line('b')], [gap(5), line('c')], 3)).toEqual([
			line('b'),
			gap(5),
			line('c')
		]);
	});
	it('makes one mark of marks side by side', () => {
		const got = addLogEntries([line('a'), gap(5)], [gap(7, '2026-12-30T10:00:02Z'), gap(1)], 10);
		expect(got).toEqual([line('a'), gap(13)]);
		expect(addLogEntries(got, [line('b'), gap(2)], 10)).toHaveLength(4);
	});
	it('leaves what it was given as it was', () => {
		const held = [gap(5)];
		addLogEntries(held, [gap(7)], 10);
		expect(held).toEqual([gap(5)]);
	});
});

describe('a skipped mark', () => {
	it('says how many, without a dash', () => {
		expect(skippedText(312)).toBe('312 lines skipped: the page fell behind');
		expect(skippedText(1)).toBe('One line skipped: the page fell behind');
		expect(skippedText(12345)).toBe('12,345 lines skipped: the page fell behind');
	});
});
