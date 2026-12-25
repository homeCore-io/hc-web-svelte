import { describe, expect, it } from 'vitest';
import {
	fieldMatches,
	houseAddress,
	isPort,
	portClashes,
	portOf,
	sectionMatches
} from './config.js';
import type { Field } from './descriptor.js';

const api: Field = { kind: 'port', key: 'server.port', label: 'Port', default: 8080 };
const broker: Field = { kind: 'port', key: 'broker.port', label: 'Broker port', default: 1883 };
const v5: Field = { kind: 'int', key: 'broker.v5_port', label: 'MQTT 5 port', default: 1884 };
const host: Field = { kind: 'host', key: 'server.host', label: 'Listen on', help: 'An address' };

describe('port settings', () => {
	it('are known by kind or by key', () => {
		expect(isPort(api)).toBe(true);
		expect(isPort(v5)).toBe(true);
		expect(isPort(host)).toBe(false);
		expect(isPort({ kind: 'text', key: 'notify.transport' })).toBe(false);
		expect(isPort({ kind: 'note' })).toBe(false);
	});

	it('read a whole number in range and nothing else', () => {
		expect(portOf(8080)).toBe(8080);
		expect(portOf('8090')).toBe(8090);
		expect(portOf(0)).toBeUndefined();
		expect(portOf(70000)).toBeUndefined();
		expect(portOf('80a')).toBeUndefined();
		expect(portOf('')).toBeUndefined();
		expect(portOf(undefined)).toBeUndefined();
	});

	it('clash when two ask for the same number, defaults counted', () => {
		const set: Record<string, unknown> = { 'server.port': 1883 };
		expect(portClashes([api, broker, v5, host], (k) => set[k])).toEqual({
			'server.port': 'Port 1883 is also Broker port.',
			'broker.port': 'Port 1883 is also Port.'
		});
		expect(portClashes([api, broker, v5], () => undefined)).toEqual({});
	});
});

describe('finding a setting', () => {
	it('matches every word in the label, key or help', () => {
		expect(fieldMatches(host, 'listen')).toBe(true);
		expect(fieldMatches(host, 'server.host')).toBe(true);
		expect(fieldMatches(host, 'address listen')).toBe(true);
		expect(fieldMatches(host, 'broker')).toBe(false);
		expect(fieldMatches(host, '  ')).toBe(true);
	});
	it('matches a section by its name', () => {
		expect(sectionMatches({ title: 'Web server', help: 'Where the app is served' }, 'served')).toBe(
			true
		);
		expect(sectionMatches({ title: 'Web server' }, 'broker')).toBe(false);
	});
});

describe('the address the house is reached at', () => {
	it('joins the address and the port', () => {
		expect(houseAddress('192.168.1.20', 8080)).toBe('http://192.168.1.20:8080');
		expect(houseAddress('fd00::1', '8090')).toBe('http://[fd00::1]:8090');
	});
	it('is nothing without either', () => {
		expect(houseAddress(null, 8080)).toBeUndefined();
		expect(houseAddress(undefined, 8080)).toBeUndefined();
		expect(houseAddress('192.168.1.20', '')).toBeUndefined();
	});
});

import { groupSections, reach, sectionName } from './config.js';

describe('the configuration list', () => {
	it('groups sections, keeps the groups in order and puts strangers under More', () => {
		const got = groupSections(
			['logging.file', 'server', 'auth.admin_uds', 'new_thing', 'logging', 'backup'].map((id) => ({
				id
			}))
		);
		expect(got.map((g) => [g.name, g.sections.map((s) => s.id)])).toEqual([
			['Reaching homeCore', ['server', 'auth.admin_uds']],
			['Keeping things', ['backup']],
			['Logging', ['logging', 'logging.file']],
			['More', ['new_thing']]
		]);
	});
	it('names a section without dashes or ampersands', () => {
		expect(sectionName({ id: 'x', title: 'Startup & shutdown' })).toBe('Startup and shutdown');
		expect(sectionName({ id: 'logging.stderr', title: 'Logging — console' })).toBe(
			'Logging: console'
		);
		expect(sectionName({ id: 'logging.stderr', title: 'Logging — console' }, true)).toBe('Console');
	});
	it('reads who can reach homeCore from the listen address', () => {
		expect(reach('127.0.0.1')).toBe('local');
		expect(reach('0.0.0.0')).toBe('all');
		expect(reach(undefined)).toBe('all');
		expect(reach('10.0.0.5')).toBe('one');
	});
});
