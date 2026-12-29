import { describe, expect, it } from 'vitest';
import { installSteps, installWord, megabytes, timeLeft } from './installProgress.js';

const placed = {
	version: '0.1.2',
	interpreter: 'node 24.22.3',
	engines: ['zigbee2mqtt 2.14.4']
};

describe('installSteps', () => {
	it('waits on the runtime until it says something', () => {
		const rows = installSteps('Zigbee', 'Node runtime', placed);
		expect(rows.map((r) => r.label)).toEqual([
			'Sent to Node runtime',
			'Node.js 24.22.3',
			'Zigbee2MQTT 2.14.4',
			'Zigbee 0.1.2',
			'Setting it up',
			'Starting it'
		]);
		expect(rows[0]).toMatchObject({
			state: 'now',
			detail: 'Waiting for Node runtime to pick it up'
		});
		expect(rows.slice(1).every((r) => r.state === 'todo')).toBe(true);
	});

	it('shows the bytes and the time left of the engine it is fetching', () => {
		const rows = installSteps('Zigbee', 'Node runtime', {
			...placed,
			progress: {
				step: 'engine',
				kind: 'zigbee2mqtt',
				version: '2.14.4',
				done_bytes: 4_000_000,
				total_bytes: 12_000_000,
				download_ms: 10_000
			}
		});
		// The interpreter was already there: skipped, so done.
		expect(rows.map((r) => r.state)).toEqual(['done', 'done', 'now', 'todo', 'todo', 'todo']);
		expect(rows[2]?.detail).toBe('4.0 MB of 12.0 MB, about 20 seconds left');
		expect(rows[2]?.fraction).toBeCloseTo(1 / 3);
	});

	it('marks the step a try failed on', () => {
		const rows = installSteps('Zigbee', 'Node runtime', {
			...placed,
			progress: {
				step: 'engine',
				kind: 'zigbee2mqtt',
				version: '2.14.4',
				failed: true,
				error: 'no space left',
				done_bytes: 5,
				total_bytes: 10
			}
		});
		expect(rows.map((r) => r.state)).toEqual(['done', 'done', 'now', 'todo', 'todo', 'todo']);
		expect(rows[2]?.detail).toBe('It failed. It tries again in about half a minute');
		expect(rows[2]?.fraction).toBeUndefined();
	});

	it('starts at the top when a try failed before any step', () => {
		const rows = installSteps('Zigbee', 'Node runtime', {
			...placed,
			progress: { step: 'failed', error: 'no space left' }
		});
		expect(rows[0]?.state).toBe('now');
	});

	it('has no interpreter or engine rows for a plugin that names none', () => {
		const rows = installSteps('Matter', 'Node runtime', {
			version: '0.2.7',
			progress: { step: 'setup' }
		});
		expect(rows.map((r) => r.state)).toEqual(['done', 'done', 'now', 'todo']);
	});
});

describe('timeLeft', () => {
	it('says nothing before there is a rate', () => {
		expect(timeLeft(0, 100, 5000)).toBeUndefined();
		expect(timeLeft(50, 100, 500)).toBeUndefined();
	});
	it('rounds to what a person would say', () => {
		expect(timeLeft(10, 100, 20_000)).toBe('about 3 minutes left');
		expect(timeLeft(99, 100, 20_000)).toBe('a few seconds left');
	});
});

describe('megabytes', () => {
	it('uses kilobytes under a megabyte', () => {
		expect(megabytes(640_000)).toBe('640 KB');
		expect(megabytes(11_240_000)).toBe('11.2 MB');
	});
});

describe('installWord', () => {
	it('names the step and its bytes', () => {
		expect(
			installWord('Zigbee', 'Node runtime', {
				...placed,
				progress: {
					step: 'engine',
					kind: 'zigbee2mqtt',
					version: '2.14.4',
					done_bytes: 4_000_000,
					total_bytes: 12_000_000,
					download_ms: 10_000
				}
			})
		).toBe('Zigbee2MQTT 2.14.4, 4.0 MB of 12.0 MB');
		expect(installWord('Zigbee', 'Node runtime', { ...placed, progress: { step: 'setup' } })).toBe(
			'Setting it up'
		);
		expect(installWord('Zigbee', 'Node runtime', placed)).toBeUndefined();
	});
});
