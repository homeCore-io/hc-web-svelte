import { describe, expect, it } from 'vitest';
import { automationName, causeOf, groupAlerts, pictureOf, worst } from './alertGroups.js';
import type { Alert } from './alerts.js';

const alert = (id: string, more: Partial<Alert> = {}): Alert => ({
	id,
	kind: 'offline',
	device_id: id,
	message: `${id} is offline`,
	reason: 'Offline',
	severity: 'warning',
	raised_at: '2026-12-27T12:00:00Z',
	...more
});
const off = (id: string, device: string) =>
	alert(`automation:${id}`, {
		kind: 'automation',
		device_id: device,
		key: id,
		message: `${id} is off: it used ${device}, which was removed`
	});

describe('causeOf', () => {
	it('ties automations to the device that was removed', () => {
		expect(causeOf(off('a', 'gone'))).toEqual({
			type: 'removed',
			cause: 'removed:gone',
			subject: 'gone'
		});
	});
	it('ties a quiet device to its plugin, and leaves the rest alone', () => {
		expect(causeOf(alert('x', { device_plugin_id: 'plugin.hue' }))?.cause).toBe(
			'offline:plugin.hue'
		);
		expect(causeOf(alert('x'))).toBeNull();
		expect(causeOf(alert('x', { kind: 'low_battery', device_plugin_id: 'plugin.hue' }))).toBeNull();
	});
});

describe('groupAlerts', () => {
	it('draws automations off for one device as one, where the first stood', () => {
		const list = [alert('wet', { kind: 'wet' }), off('a', 'gone'), alert('b1'), off('b', 'gone')];
		const out = groupAlerts(list);
		expect(out.map((s) => (s.group ? s.group.cause : s.one.map((a) => a.id)))).toEqual([
			['wet'],
			'removed:gone',
			['b1']
		]);
		expect(out[1]!.group!.members.map((a) => a.key)).toEqual(['a', 'b']);
	});
	it('leaves one automation, and two quiet devices of a plugin, on their own', () => {
		const list = [
			off('a', 'gone'),
			alert('h1', { device_plugin_id: 'plugin.hue' }),
			alert('h2', { device_plugin_id: 'plugin.hue' })
		];
		expect(groupAlerts(list)).toEqual([{ one: list }]);
	});
	it('groups three quiet devices of one plugin, not of different ones', () => {
		const hue = ['h1', 'h2', 'h3'].map((id) => alert(id, { device_plugin_id: 'plugin.hue' }));
		const out = groupAlerts([...hue, alert('z', { device_plugin_id: 'plugin.zwave' })]);
		expect(out[0]!.group?.members).toHaveLength(3);
		expect(out[1]!.one?.map((a) => a.id)).toEqual(['z']);
	});
	it('loses nothing and repeats nothing', () => {
		const list = [off('a', 'x'), off('b', 'y'), off('c', 'x'), alert('q'), off('d', 'y')];
		const ids = groupAlerts(list).flatMap((s) =>
			(s.group ? s.group.members : s.one).map((a) => a.id)
		);
		expect([...ids].sort()).toEqual(list.map((a) => a.id).sort());
	});
	it('is empty for no alerts', () => {
		expect(groupAlerts([])).toEqual([]);
	});
});

describe('automationName, worst', () => {
	it('reads the automation out of its alert', () => {
		expect(automationName(off('Porch light', 'gone'))).toBe('Porch light');
	});
	it('takes the most serious member', () => {
		expect(
			worst([alert('a'), alert('b', { severity: 'critical' }), alert('c', { severity: 'info' })])
		).toBe('critical');
	});
});

describe('pictureOf', () => {
	const now = Date.parse('2026-12-27T12:30:00Z');
	const list = [
		alert('a', { device_plugin_id: 'plugin.hue' }),
		alert('b', { device_plugin_id: 'plugin.hue', raised_at: '2026-12-25T12:00:00Z' }),
		alert('c', { kind: 'wet', severity: 'critical', acknowledged: { by: 'me', at: 'x' } }),
		off('d', 'gone')
	];
	const p = pictureOf(list, now, (id) => id.replace('plugin.', ''));
	it('counts what is open, serious and unseen', () => {
		expect([p.total, p.serious, p.unseen]).toEqual([4, 1, 3]);
	});
	it('counts by kind and by where it comes from, most first', () => {
		expect(p.kinds[0]).toEqual({ id: 'offline', label: 'Offline', count: 2 });
		expect(p.sources.map((s) => [s.label, s.count])).toEqual([
			['homeCore', 2],
			['hue', 2]
		]);
	});
	it('says how long they have been open, every bucket present', () => {
		expect(p.ages.map((s) => s.count)).toEqual([3, 0, 1, 0]);
	});
});
