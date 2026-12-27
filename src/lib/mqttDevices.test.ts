import { describe, expect, it } from 'vitest';
import {
	ecosystemDots,
	ecosystemPips,
	deviceOf,
	draftProfile,
	instanceProblem,
	ecosystemName,
	givesOf,
	guessPattern,
	slug,
	likelyTypes,
	readingsLine,
	suggestionChanges,
	typeLabel,
	untypedOf,
	type ProfileDevice
} from './mqttDevices.js';

const device = (over: Partial<ProfileDevice>): ProfileDevice => ({
	device_id: 'zigbee_x',
	name: 'X',
	device_type: null,
	configured: null,
	suggestion: null,
	available: true,
	last_seen: '2026-11-26T20:00:00Z',
	readings: {},
	...over
});

describe('the words for devices over MQTT', () => {
	it('names the shipped ecosystems as people know them, and others as they are', () => {
		expect(ecosystemName('zigbee2mqtt')).toBe('Zigbee2MQTT');
		expect(ecosystemName('shelly-gen1')).toBe('Shelly (original firmware)');
		expect(ecosystemName('my-firmware')).toBe('my-firmware');
	});

	it('says a type in words', () => {
		expect(typeLabel('dimmer_light')).toBe('Dimmer light');
		expect(typeLabel('switch')).toBe('Switch');
	});

	it('says what a type gives: its controls, else what it reports', () => {
		expect(
			givesOf({
				name: 'light',
				description: null,
				attributes: [
					{ name: 'on', writable: true },
					{ name: 'brightness_pct', writable: true },
					{ name: 'color_temp', writable: true }
				]
			})
		).toBe('On and off, brightness and warmth');
		expect(
			givesOf({
				name: 'switch',
				description: null,
				attributes: [{ name: 'on', writable: true }]
			})
		).toBe('On and off');
		expect(
			givesOf({
				name: 'motion_sensor',
				description: null,
				attributes: [
					{ name: 'occupied', writable: false },
					{ name: 'battery_pct', writable: false }
				]
			})
		).toBe('Reports occupied and battery');
	});

	it('shows a few plain readings', () => {
		expect(readingsLine({ on: true, brightness_pct: 54, color: { x: 1 }, a: 1, b: 2, c: 3 })).toBe(
			'on: true · brightness_pct: 54 · a: 1 · b: 2'
		);
	});

	it('uses suggestions only for devices with no type, keeping a name already given', () => {
		const ds = [
			device({ device_id: 'a', suggestion: 'light', suggested_name: 'Lamp' }),
			device({ device_id: 'b', suggestion: 'switch', device_type: 'switch' }),
			device({ device_id: 'c' }),
			device({
				device_id: 'd',
				suggestion: 'contact_sensor',
				configured: { device_type: null, name: 'Back door' }
			})
		];
		expect(untypedOf(ds).untyped.map((d) => d.device_id)).toEqual(['a', 'c', 'd']);
		expect(suggestionChanges(ds)).toEqual([
			{ device_id: 'a', device_type: 'light', name: 'Lamp' },
			{ device_id: 'd', device_type: 'contact_sensor', name: 'Back door' }
		]);
	});
});

describe('likely types', () => {
	const known = ['light', 'dimmer_light', 'switch', 'motion_sensor', 'temperature_sensor'];
	it('points from readings to types the catalog has, likeliest first', () => {
		expect(likelyTypes({ on: true, brightness_pct: 54 }, known)).toEqual([
			'light',
			'dimmer_light',
			'switch'
		]);
		expect(likelyTypes({ occupied: false, temperature: 20 }, known)).toEqual([
			'motion_sensor',
			'temperature_sensor'
		]);
		expect(likelyTypes({ linkquality: 112 }, known)).toEqual([]);
	});
});

describe('drafting a profile from a heard topic', () => {
	it('guesses the device from the second level, and reads a topic back by it', () => {
		const p = guessPattern('esphome/garage-door/sensor/state');
		expect(p).toBe('esphome/{device}/sensor/state');
		expect(deviceOf(p, 'esphome/garage-door/sensor/state')).toBe('garage-door');
		expect(deviceOf(p, 'esphome/porch/sensor/state')).toBe('porch');
		expect(deviceOf(p, 'esphome/porch/light/state')).toBeNull();
		expect(deviceOf(p, 'esphome/porch')).toBeNull();
		expect(guessPattern('lonely')).toBe('lonely');
	});

	it('makes plain words for names', () => {
		expect(slug('My Firmware!')).toBe('my-firmware');
	});

	it('drafts a profile, wrapping a plain message under a reading', () => {
		const plain = draftProfile({
			name: 'esphome',
			pattern: 'esphome/{device}/sensor/state',
			payload: 'closed'
		});
		expect(plain).toContain('name   = "esphome"');
		expect(plain).toContain('pattern = "esphome/{device}/sensor/state"');
		expect(plain).toContain('attribute     = "state"');
		expect(plain).not.toContain('prefix');
		expect(plain).toContain('# source    = "homecore/devices/esphome/{device}/cmd"');
		const json = draftProfile({
			name: 'esphome',
			pattern: 'esphome/{device}/state',
			payload: '{"state":"closed"}'
		});
		expect(json).not.toContain('attribute     =');
	});

	it('says when a name cannot be an instance', () => {
		expect(instanceProblem('esphome')).toBeNull();
		expect(instanceProblem('shelly-gen2')).toBeNull();
		expect(instanceProblem('core')).not.toBeNull();
		expect(instanceProblem('2go')).not.toBeNull();
		expect(instanceProblem('')).not.toBeNull();
		expect(instanceProblem('a'.repeat(33))).not.toBeNull();
	});
});

describe('ecosystemDots', () => {
	const see = (d: { device_id: string; tone: 'on' | 'off' | 'gone' }) => ({
		name: d.device_id,
		tone: d.tone
	});
	it('takes only the devices of that instance, trouble first', () => {
		const list = [
			{ device_id: 'tasmota.b', tone: 'off' as const },
			{ device_id: 'tasmota.a', tone: 'on' as const },
			{ device_id: 'tasmota2.x', tone: 'on' as const },
			{ device_id: 'tasmota.c', tone: 'gone' as const }
		];
		expect(ecosystemDots(list, 'tasmota', see).map((d) => d.id)).toEqual([
			'tasmota.c',
			'tasmota.a',
			'tasmota.b'
		]);
	});
	it('leaves out a device a plugin owns under the same instance', () => {
		const list = [
			{ device_id: 'esphome.a', plugin_id: 'plugin.esphome', tone: 'on' as const },
			{ device_id: 'esphome.b', plugin_id: 'esphome', tone: 'on' as const }
		];
		expect(ecosystemDots(list, 'esphome', see).map((d) => d.id)).toEqual(['esphome.b']);
	});
	it('draws nothing for an ecosystem with no instance', () => {
		expect(ecosystemDots([{ device_id: 'a.b', tone: 'on' as const }], null, see)).toEqual([]);
	});
});

describe('ecosystemPips', () => {
	const now = Date.parse('2026-12-27T12:00:00Z');
	const p = (over: Record<string, unknown>) =>
		({
			file: 'f.toml',
			name: 'tasmota',
			description: null,
			instance: 'tasmota',
			shipped: true,
			error: null,
			...over
		}) as never;
	it('tones each by what is wrong first, then by when it was heard', () => {
		const tones = ecosystemPips(
			[
				p({ file: 'a', last_heard: '2026-12-27T11:00:00Z' }),
				p({ file: 'b', last_heard: '2026-12-20T11:00:00Z' }),
				p({ file: 'c', last_heard: '2026-12-27T11:00:00Z', untyped: 1 }),
				p({ file: 'd', name: null, error: 'line 3' }),
				p({ file: 'e' })
			],
			now
		).map((x) => x.tone);
		expect(tones).toEqual(['good', 'off', 'warn', 'bad', 'off']);
	});
});
