import { expect, test } from 'vitest';
import { DEVICES, RULES } from './fixtures/rules.js';
import { houseOf } from './ruleList.js';
import { plain } from './ruleWords.js';
import {
	actualText,
	lastRuns,
	runOf,
	runsOf,
	stepMark,
	stillPending,
	tested,
	worthWatching,
	type Record_
} from './ruleRuns.js';

const h = houseOf(Object.fromEntries(DEVICES.map((d) => [d.device_id, d])));
const rule = (id: string) => RULES.find((r) => r.id === id)!;

// As homeCore records them (`GET /automations/{id}/history`).
const skipped: Record_ = {
	timestamp: '2026-10-16T09:04:00Z',
	trigger_type: 'DeviceStateChanged',
	trigger_context: { device_id: 'zz_door_2', attribute: 'open', value: false, prev_value: true },
	outcome: {
		type: 'condition_failed',
		at_index: 0,
		reason: 'now 05:04:00 within [06:00:00, 12:00:00] → FAIL'
	},
	conditions: [{ condition_type: 'time_window', passed: false, actual: '05:04:00', reason: '…' }],
	actions: [],
	eval_ms: 0
};
const fired: Record_ = {
	timestamp: '2026-10-16T10:49:00Z',
	trigger_type: 'DeviceStateChanged',
	trigger_context: { device_id: 'zz_door_2', attribute: 'open', value: false, prev_value: true },
	outcome: { type: 'fired' },
	conditions: [{ condition_type: 'time_window', passed: true, actual: '08:49:12.5', reason: '…' }],
	actions: [
		{
			index: 0,
			action_type: 'SetDeviceState',
			description: '…',
			outcome: { status: 'ok' },
			duration_ms: 1
		},
		{
			index: 1,
			action_type: 'SetDeviceState',
			description: 'den ← play',
			outcome: { status: 'error', message: 'no reply' },
			duration_ms: 5000
		}
	],
	eval_ms: 0
};

test('a skipped run says which check said no, and what it found', () => {
	const run = runOf(h, rule('r-music-am'), skipped);
	expect(run.outcome).toBe('Skipped');
	expect(plain(run.summary)).toBe(
		'Porch Door closed (was open), but a check said no: it’s between 6:00 AM and 12:00 PM'
	);
	expect(run.lines.map((l) => [l.label, plain(l.words), l.mark])).toEqual([
		['When', 'Porch Door closed (was open)', ''],
		['Check', 'it’s between 6:00 AM and 12:00 PM', 'no, it was 05:04'],
		['', 'Nothing done.', '']
	]);
});

test('a run with a failed step says so', () => {
	const run = runOf(h, rule('r-music-am'), fired);
	expect(run.outcome).toBe('Ran, with a failure');
	expect(run.lines.slice(2).map((l) => [plain(l.words), l.mark, l.tone])).toEqual([
		['set the volume of Den to 15 %', 'done', 'good'],
		['play the favourite “Morning Piano” on Den', 'failed: no reply', 'bad']
	]);
});

test('newest first; the list’s view of it', () => {
	expect(runsOf(h, rule('r-music-am'), [skipped, fired]).map((r) => r.at)).toEqual([
		fired.timestamp,
		skipped.timestamp
	]);
	expect(lastRuns([skipped, fired])).toEqual({
		tried: fired.timestamp,
		ran: fired.timestamp,
		failed: 'no reply'
	});
	expect(lastRuns([fired, skipped])).toEqual({
		tried: skipped.timestamp,
		ran: fired.timestamp,
		failed: 'no reply'
	});
});

test('a moment with no device reads as the rule says it', () => {
	const run = runOf(h, rule('r-start-1'), {
		...skipped,
		trigger_type: 'SystemStarted',
		trigger_context: {},
		outcome: { type: 'cooldown', remaining_secs: 40 },
		conditions: []
	});
	expect(plain(run.summary)).toBe('homeCore starts: resting after its last run (40 s left).');
});

test('a test against the house as it is now', () => {
	const no = tested(h, rule('r-music-am'), {
		conditions_pass: false,
		would_fire: false,
		conditions: [{ passed: false, actual: '20:14:08.08' }]
	});
	expect(no.headline).toBe('It wouldn’t run now: a check says no.');
	expect(no.lines.map((l) => l.mark)).toEqual(['no, it’s 20:14']);
	const yes = tested(h, rule('r-door'), {
		conditions_pass: true,
		would_fire: true,
		conditions: []
	});
	expect(yes.headline).toBe('It has no checks, so it would run.');
	expect(yes.lines.map((l) => plain(l.words))).toEqual([
		'turn Reading Lamp on',
		'start Den Fan Timer for 5 min'
	]);
});

test('times found by a check read as times', () => {
	expect([
		actualText('05:04:00'),
		actualText('20:14:08.083937598'),
		actualText(true),
		actualText(35)
	]).toEqual(['05:04', '20:14', 'on', '35']);
});

test('a test at another time says when, and that a script reads the clock now', () => {
	const later = tested(
		h,
		rule('r-music-am'),
		{
			conditions_pass: true,
			would_fire: true,
			at: '2026-10-19T12:00:00Z',
			conditions: [
				{
					passed: true,
					actual: '08:00:00',
					reason: 'a script is judged now, not at the time asked'
				}
			]
		},
		'at 08:00 tomorrow'
	);
	expect(later.headline).toBe('Every check passes at 08:00 tomorrow, so it would run.');
	expect(later.lines[0]!.mark).toBe('yes (a script reads the clock now)');
});

test('a run someone asked for says so, and who', () => {
	const r: Record_ = {
		timestamp: '2026-10-18T14:00:00Z',
		trigger_type: 'ManualRun',
		trigger_context: { change_actor_name: 'sam' },
		outcome: { type: 'fired' },
		conditions: [],
		actions: []
	} as unknown as Record_;
	expect(plain(runOf(h, rule('r-door'), r).summary)).toMatch(/^run now by sam/);
	expect(runOf(h, rule('r-door'), r).summary).toContainEqual({ t: 'sam', person: '' });
});

test('a step sent to a plugin that can’t act on it says so, not “done”', () => {
	const unsure: Record_ = {
		...fired,
		actions: [
			{
				...fired.actions[0]!,
				outcome: {
					status: 'warning',
					message: 'sent, but Hue can’t act on it: Keeps being knocked off homeCore.'
				}
			}
		]
	};
	const run = runOf(h, rule('r-music-am'), unsure);
	expect(run.outcome).toBe('Ran, but a command may not arrive');
	expect(run.tone).toBe('warn');
	expect(run.lines.at(-1)?.mark).toBe(
		'sent, but Hue can’t act on it: Keeps being knocked off homeCore.'
	);
});

test('a step waiting to hear from its device says so, then how it settled', () => {
	const sent = (over: Partial<Record_['actions'][number]>): Record_ => ({
		...fired,
		actions: [{ ...fired.actions[0]!, ...over }]
	});
	const waiting = sent({ confirmation: 'pending' });
	expect(stillPending(waiting)).toBe(true);
	const w = runOf(h, rule('r-music-am'), waiting);
	expect(w.outcome).toBe('Ran, waiting for devices');
	expect(w.tone).toBe('pending');
	expect(w.lines.at(-1)).toMatchObject({ mark: 'sent, waiting for the device', tone: 'pending' });

	const quiet = sent({
		confirmation: 'unconfirmed',
		outcome: { status: 'warning', message: 'no state change followed within 5 s: Den Lamp' }
	});
	expect(stillPending(quiet)).toBe(false);

	// Looked at again only while the run is recent: not forever.
	const at = Date.parse(waiting.timestamp);
	expect(worthWatching([waiting], at + 6_000)).toBe(true);
	expect(worthWatching([waiting], at + 31_000)).toBe(false);
	expect(worthWatching([quiet], at + 6_000)).toBe(false);
	expect(worthWatching([], at)).toBe(false);
	const q = runOf(h, rule('r-music-am'), quiet);
	expect(q.outcome).toBe('Ran, but a device didn’t answer');
	expect(q.tone).toBe('warn');
	expect(q.lines.at(-1)).toMatchObject({
		mark: 'no state change followed within 5 s: Den Lamp',
		tone: 'warn'
	});

	const no = sent({
		confirmation: 'failed',
		outcome: { status: 'error', message: 'Den Lamp: bridge unreachable' }
	});
	const n = runOf(h, rule('r-music-am'), no);
	expect(n.outcome).toBe('Ran, but a device’s plugin says it failed');
	expect(n.tone).toBe('bad');
	expect(n.lines.at(-1)?.mark).toBe(
		'the device’s plugin says it failed: Den Lamp: bridge unreachable'
	);

	const yes = sent({ confirmation: 'confirmed' });
	expect(runOf(h, rule('r-music-am'), yes).outcome).toBe('Ran');
});

test('a step’s mark without a message still says what happened', () => {
	const a = fired.actions[0]!;
	expect(stepMark({ ...a, outcome: { status: 'warning' }, confirmation: 'unconfirmed' })).toEqual({
		mark: 'sent, but the device didn’t answer within 5 s',
		tone: 'warn'
	});
	expect(stepMark({ ...a, outcome: { status: 'warning' } }).mark).toBe(
		'sent, but it may not arrive'
	);
	expect(stepMark(a)).toEqual({ mark: 'done', tone: 'good' });
	expect(stepMark(a, true)).toEqual({ mark: 'sent to no such device', tone: 'bad' });
});
