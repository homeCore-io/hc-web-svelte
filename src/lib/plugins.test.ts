import { describe, expect, it, test } from 'vitest';
import {
	incomingVersion,
	resultLines,
	startedAgain,
	buttonOf,
	dangerous,
	heldBy,
	withHeld,
	isRunning,
	compareVersions,
	versionAtLeast,
	latestOf,
	needsCore,
	paramDefaults,
	paramFields,
	rowsOf,
	isRuntimeHost,
	noticesOf,
	runAfter,
	startRun,
	stateOf,
	updateOf,
	nameOf,
	packageOf,
	type PluginRecord,
	type RegistryPlugin,
	type Run
} from './plugins.js';

const NOW = Date.parse('2026-10-16T15:00:00Z');
const rec = (p: Partial<PluginRecord>): PluginRecord => ({
	plugin_id: 'plugin.hue',
	status: 'active',
	enabled: true,
	managed: true,
	restart_count: 0,
	device_count: 49,
	supports_management: true,
	...p
});
const reg = (id: string, name: string, versions: string[]): RegistryPlugin => ({
	id,
	name,
	description: `${name} things`,
	versions: versions.map((version) => ({
		version,
		artifacts: [{ os: 'linux', arch: 'x86_64', size: 4_194_304 }]
	}))
});
const REGISTRY = [
	reg('plugin.hue', 'Hue', ['0.1.9', '0.1.17', '0.1.16']),
	reg('plugin.isy', 'Isy', ['0.1.11'])
];

describe('versions', () => {
	test('a version not known yet is neither new enough nor too old', () => {
		expect(versionAtLeast(null, '0.1.81')).toBeNull();
		expect(versionAtLeast('0.1.102', '0.1.81')).toBe(true);
		expect(versionAtLeast('0.1.81', '0.1.81')).toBe(true);
		expect(versionAtLeast('0.1.80', '0.1.81')).toBe(false);
	});
	test('by number, not by letter', () => {
		expect(compareVersions('0.1.10', '0.1.9')).toBeGreaterThan(0);
		expect(compareVersions('v1.2.0', '1.2')).toBe(0);
		expect(latestOf(REGISTRY[0])).toBe('0.1.17');
	});
	test('an update is a newer version in the registry', () => {
		expect(updateOf(rec({ version: '0.1.16' }), REGISTRY[0])).toBe('0.1.17');
		expect(updateOf(rec({ version: '0.1.17' }), REGISTRY[0])).toBeUndefined();
		expect(updateOf(rec({ installed_version: '0.1.9' }), REGISTRY[0])).toBe('0.1.17');
		expect(updateOf(rec({}), REGISTRY[0])).toBeUndefined();
		// A version that needs a newer homeCore isn't offered.
		const needy = {
			...REGISTRY[0]!,
			versions: REGISTRY[0]!.versions.map((v) =>
				v.version === '0.1.17' ? { ...v, min_core: '0.1.90' } : v
			)
		};
		expect(latestOf(needy, '0.1.81')).not.toBe('0.1.17');
		expect(latestOf(needy, '0.1.90')).toBe('0.1.17');
		expect(updateOf(rec({ version: '0.1.16' }), needy, '0.1.81')).toBeUndefined();
		expect(
			needsCore(
				needy.versions.find((v) => v.version === '0.1.17'),
				'0.1.81'
			)
		).toBe('0.1.90');
		expect(
			needsCore(
				needy.versions.find((v) => v.version === '0.1.17'),
				null
			)
		).toBeUndefined();
	});
});

describe('how it is, in words', () => {
	test('running, off, not answering', () => {
		expect(stateOf(rec({ uptime_started: '2026-10-16T13:07:00Z' }), NOW).word).toBe('Running');
		// Placed on a runtime, never heard from: its runtime is what starts it.
		const placed = { id: 'rt-1', name: 'Node upstairs', kind: 'node' };
		expect(stateOf(rec({ status: 'starting' }), NOW).word).toBe('Starting');
		expect(stateOf(rec({ status: 'starting', runtime: placed }), NOW)).toEqual({
			word: 'Not started yet',
			detail: 'waiting for Node upstairs',
			tone: 'quiet'
		});
		// Its runtime says it keeps exiting: said in place of whatever it was last.
		const exits = rec({
			status: 'offline',
			runtime: placed,
			notices: [{ level: 'error', code: 'crash_loop', message: 'plugin.x keeps exiting.' }]
		});
		expect(stateOf(exits, NOW)).toEqual({
			word: 'Keeps exiting',
			detail: 'each time its runtime starts it',
			tone: 'bad'
		});
		expect(stateOf({ ...exits, enabled: false }, NOW).word).toBe('Turned off');
		// Settings and System count "running" the way this list says it.
		for (const r of [rec({}), rec({ enabled: false }), rec({ status: 'offline' })])
			expect(isRunning(r)).toBe(stateOf(r, NOW).word === 'Running');
		expect(stateOf(rec({ enabled: false, status: 'stopped' }), NOW)).toEqual({
			word: 'Turned off',
			detail: '',
			tone: 'quiet'
		});
		// Turned off, but not yet stopped: it says it's still running.
		expect(stateOf(rec({ enabled: false }), NOW)).toEqual({
			word: 'Turned off',
			detail: 'but still running',
			tone: 'quiet'
		});
		expect(stateOf(rec({ enabled: false, status: 'starting' }), NOW).detail).toBe(
			'but still starting'
		);
		expect(
			stateOf(rec({ status: 'offline', last_heartbeat: '2026-10-16T12:00:00Z' }), NOW)
		).toEqual({
			word: 'Not answering',
			detail: 'last heard 3 h ago',
			tone: 'bad'
		});
		expect(stateOf(rec({ status: 'not_responding' }), NOW)).toEqual({
			word: 'Not responding',
			detail: 'restarting it',
			tone: 'bad'
		});
	});

	test('a runtime is not in the list of plugins', () => {
		const rows = rowsOf(
			[
				rec({ plugin_id: 'plugin.node-rt35154d31' }),
				rec({ plugin_id: 'plugin.python-rta83c4d9d' }),
				rec({ plugin_id: 'plugin.zigbee-2' }),
				rec({ plugin_id: 'plugin.smart' })
			],
			REGISTRY,
			NOW
		);
		expect(rows.map((r) => r.id).sort()).toEqual(['plugin.smart', 'plugin.zigbee-2']);
		expect(isRuntimeHost('plugin.dotnet-rt0a1b2c3d')).toBe(true);
		expect(isRuntimeHost('plugin.art')).toBe(false);
	});

	test('the list: names from the registry, worst notice, updates', () => {
		const rows = rowsOf(
			[
				rec({
					version: '0.1.16',
					notices: [
						{ level: 'info', code: 'a', message: 'fine' },
						{ level: 'error', code: 'b', message: 'Bridge unreachable' }
					]
				}),
				rec({ plugin_id: 'plugin.yolink', device_count: 28 })
			],
			REGISTRY,
			NOW
		);
		expect(rows.map((r) => [r.name, r.update, r.notice?.message])).toEqual([
			['Hue', '0.1.17', 'Bridge unreachable'],
			['YoLink', undefined, undefined]
		]);
	});

	test('what homeCore found about a plugin shows first, beside its own notices', () => {
		const p = rec({
			notices: [{ level: 'warning', code: 'no_rooms', message: 'No rooms' }],
			health: {
				state: 'failing',
				problems: [
					{
						code: 'knocked_off',
						state: 'failing',
						message: 'Keeps being knocked off homeCore',
						remedy: 'Stop the other copy.',
						source: 'homecore'
					},
					{ code: 'no_rooms', state: 'degraded', message: 'No rooms', source: 'plugin' }
				]
			}
		});
		expect(noticesOf(p).map((n) => [n.level, n.code])).toEqual([
			['error', 'homecore.knocked_off'],
			['warning', 'no_rooms']
		]);
		expect(rowsOf([p], REGISTRY, NOW)[0]?.notice?.message).toBe('Keeps being knocked off homeCore');
	});

	test('the list counts the devices homeCore holds, as a plugin’s page does', () => {
		const rows = rowsOf(
			[rec({ device_count: 59 }), rec({ plugin_id: 'plugin.yolink', device_count: 3 })],
			REGISTRY,
			NOW
		);
		// Until the devices are in, each plugin's own count.
		expect(withHeld(rows, null).map((r) => r.devices)).toEqual([59, 3]);
		const held = heldBy([
			...Array.from({ length: 60 }, (_, i) => ({ device_id: `h${i}`, plugin_id: 'plugin.hue' })),
			{ device_id: 'core', plugin_id: undefined }
		] as never[]);
		expect(held).toEqual({ 'plugin.hue': 60 });
		// A plugin homeCore holds none for has none.
		expect(withHeld(rows, held).map((r) => r.devices)).toEqual([60, 0]);
	});
});

describe('actions', () => {
	const pair = {
		id: 'pair_bridge',
		label: 'Pair Hue bridge',
		stream: true,
		params: {
			host: { type: 'string', title: 'Address' },
			timeout: { type: 'integer', default: 30, minimum: 5 },
			mode: { type: 'string', enum: ['auto', 'manual'], default: 'auto' }
		}
	};
	test('parameters as fields, with their defaults', () => {
		expect(paramFields(pair).map((f) => [f.kind, f.label])).toEqual([
			['text', 'Address'],
			['number', 'Timeout'],
			['choice', 'Mode']
		]);
		expect(paramDefaults(pair)).toEqual({ timeout: 30, mode: 'auto' });
		expect(buttonOf(pair)).toBe('Start');
		expect(buttonOf({ id: 'remove_bridge', label: 'Remove bridge' })).toBe('Remove');
		expect(buttonOf({ id: 'refresh', label: 'Refresh' })).toBe('Run');
		// A plugin that says an action is dangerous is asked first, whatever its name.
		expect(dangerous({ id: 'recalibrate', label: 'Recalibrate', danger: true })).toBe(true);
		expect(dangerous({ id: 'reboot', label: 'Reboot devices' })).toBe(true);
		expect(dangerous({ id: 'refresh', label: 'Refresh' })).toBe(false);
		expect(buttonOf({ id: 'recalibrate', label: 'Recalibrate', danger: true })).toBe('Run');
	});
});

describe('an action talking back', () => {
	const after = (...events: Parameters<typeof runAfter>[1][]) =>
		events.reduce((r: Run, e) => runAfter(r, e), startRun());

	test('progress, findings, and the end', () => {
		const r = after(
			{ stage: 'progress', percent: 10, message: 'Listening' },
			{ stage: 'progress', percent: 20, message: 'Listening' },
			{ stage: 'item', op: 'add', data: { id: 'n12', name: 'Door sensor' } },
			{ stage: 'item', op: 'update', data: { id: 'n12', status: 'secure' } },
			{ stage: 'complete', data: { added: 1 } }
		);
		expect(r.state).toBe('done');
		expect(r.lines.map((l) => l.text)).toEqual(['Listening', 'Found Door sensor.', 'Done.']);
		expect(r.items).toEqual({ n12: { id: 'n12', name: 'Door sensor', status: 'secure' } });
	});

	test('a question, in either shape homeCore’s plugins send', () => {
		const flat = after({
			stage: 'awaiting_user',
			prompt: 'Proceed?',
			response_schema: { proceed: { type: 'boolean', required: true } }
		});
		expect(flat.state).toBe('waiting');
		expect(flat.prompt?.fields.map((f) => f.kind)).toEqual(['bool']);
		expect(flat.prompt?.required).toEqual(['proceed']);
		const schema = after({
			stage: 'awaiting_user',
			prompt: 'Which bridge?',
			response_schema: {
				properties: { bridge: { type: 'string', enum: ['a', 'b'] } },
				required: ['bridge']
			}
		});
		expect(schema.prompt?.required).toEqual(['bridge']);
		const advisory = after({ stage: 'awaiting_user', prompt: 'Press the link button.' });
		expect(advisory.state).toBe('running');
		expect(advisory.prompt).toBeUndefined();
	});

	test('how it can end badly', () => {
		expect(
			after(
				{ stage: 'warning', message: 'retrying' },
				{ stage: 'error', message: 'gave up' }
			).lines.map((l) => [l.text, l.tone])
		).toEqual([
			['retrying', 'warn'],
			['gave up', 'bad']
		]);
		expect(
			after({ stage: 'error', message: 'x', data: { reason: 'plugin_offline' } }).lines[0]!.text
		).toBe('The plugin stopped answering.');
		expect(after({ stage: 'timeout' }).state).toBe('timed out');
		expect(after({ stage: 'canceled' }).state).toBe('canceled');
	});
});

test('what an action hands back reads as lines', () => {
	expect(
		resultLines({
			host: '10.0.0.5',
			devices_removed: 3,
			raw_response: { ok: true },
			ids: ['a', 'b']
		})
	).toEqual([
		{ label: 'Host', value: '10.0.0.5' },
		{ label: 'Devices removed', value: '3' },
		{ label: 'Raw response', value: 'ok: yes' },
		{ label: 'Ids', value: 'a, b' }
	]);
	expect(resultLines(undefined)).toEqual([]);
	// WLED's per-device lists, counted rather than dumped.
	expect(
		resultLines({
			devices: {
				wled_desk: { host: '192.168.1.74', effects: ['Solid', 'Blink'], palettes: ['Default'] }
			}
		})
	).toEqual([{ label: 'Devices', value: 'wled_desk: host 192.168.1.74, 2 effects, 1 palette' }]);
});

describe('what a plugin says about its fields', () => {
	it('names choices as the plugin does, keeps its help, and hides passwords', () => {
		const [bridge, server, password] = paramFields({
			id: 'x',
			label: 'x',
			params: {
				bridge_id: {
					type: 'string',
					title: 'Bridge',
					description: 'Pick which bridge to pair against',
					enum: ['001788fffe1', '001788fffe2'],
					'x-options': [
						{ value: '001788fffe1', label: 'Hue Bridge (192.168.1.20)' },
						{ value: '001788fffe2', label: 'Upstairs (192.168.1.21)' }
					]
				},
				server: { type: 'string', description: 'Leave blank to auto-detect (recommended)' },
				password: { type: 'string' }
			}
		});
		expect(bridge).toMatchObject({
			kind: 'choice',
			help: 'Pick which bridge to pair against',
			options: [
				{ value: '001788fffe1', label: 'Hue Bridge (192.168.1.20)' },
				{ value: '001788fffe2', label: 'Upstairs (192.168.1.21)' }
			]
		});
		expect(server).toMatchObject({ help: 'Leave blank to auto-detect (recommended)' });
		expect(password).toMatchObject({ kind: 'text', secret: true });
	});
});

describe('startedAgain', () => {
	it('ignores the second or so a heartbeat moves it, and sees a restart', () => {
		const t = '2026-11-09T15:01:00.400Z';
		expect(startedAgain(t, t)).toBe(false);
		expect(startedAgain(t, '2026-11-09T15:00:59.700Z')).toBe(false);
		expect(startedAgain(t, '2026-11-09T15:01:01.300Z')).toBe(false);
		expect(startedAgain(t, '2026-11-09T15:07:12.000Z')).toBe(true);
		expect(startedAgain(undefined, t)).toBe(true);
	});
});

describe('incomingVersion', () => {
	const placed = [{ plugin_id: 'plugin.mcp', version: '0.1.2' }];
	test('is the placed version while the plugin still reports another', () => {
		expect(incomingVersion(placed, rec({ plugin_id: 'plugin.mcp', version: '0.1.1' }))).toBe(
			'0.1.2'
		);
	});
	test('is nothing once it runs that version, or when it is not on a runtime', () => {
		expect(incomingVersion(placed, rec({ plugin_id: 'plugin.mcp', version: '0.1.2' }))).toBe(
			undefined
		);
		expect(incomingVersion(placed, rec({ plugin_id: 'plugin.hue', version: '0.2.9' }))).toBe(
			undefined
		);
	});
});

describe('copies of a plugin (core 0.3.2)', () => {
	const zwave = reg('plugin.zwave', 'Z-Wave', ['0.1.2', '0.1.3']);
	const first = rec({ plugin_id: 'plugin.zwave', version: '0.1.2' });
	const second = rec({ plugin_id: 'plugin.zwave-2', package: 'plugin.zwave', version: '0.1.2' });

	it('matches the registry on the package, so a copy is offered its updates', () => {
		expect(packageOf(second)).toBe('plugin.zwave');
		expect(packageOf(first)).toBe('plugin.zwave');
		const [a, b] = rowsOf([first, second], [zwave], NOW);
		expect([a!.update, b!.update]).toEqual(['0.1.3', '0.1.3']);
		expect(b!.what).toBe('Z-Wave things');
	});

	it('names a copy by its own name, else the package and its number', () => {
		expect(nameOf(second, zwave)).toBe('Z-Wave 2');
		expect(nameOf({ ...second, display_name: 'Z-Wave garage' }, zwave)).toBe('Z-Wave garage');
		expect(nameOf(first, zwave)).toBe('Z-Wave');
	});

	it('keeps the name a package was installed under when no Catalog lists it', () => {
		const gone = rec({ plugin_id: 'plugin.tidepool', package_name: 'Tidepool Pumps' });
		expect(nameOf(gone)).toBe('Tidepool Pumps');
		// The Catalog's name wins while there is one.
		expect(nameOf(gone, reg('plugin.tidepool', 'Tidepool Pumps 2', ['0.1.0']))).toBe(
			'Tidepool Pumps 2'
		);
	});

	it('offers no registry update to an uploaded package', () => {
		expect(updateOf({ ...first, publisher: 'local' }, zwave)).toBeUndefined();
	});
});
