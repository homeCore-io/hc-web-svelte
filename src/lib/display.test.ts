import { describe, expect, it } from 'vitest';
import { inUseAt, tabsShown, allowedOn, nextTab, reloadDue, tabsFor } from './display.js';

const rooms = [
	{ id: 'k', name: 'Kitchen' },
	{ id: 'g', name: 'Garage' }
];

describe('a display’s pages (D7, N9)', () => {
	it('shows what the admin chose, in order, skipping rooms that have gone', () => {
		const tabs = tabsFor({ version: 1, pages: ['room:k', 'scenes', 'room:gone', 'scenes'] }, rooms);
		expect(tabs.map((t) => t.label)).toEqual(['Kitchen', 'Scenes']);
		expect(tabs[0]!.href).toBe('/rooms/k');
	});

	it('with nothing chosen, shows Home', () => {
		expect(tabsFor(undefined, rooms)).toEqual([{ key: 'home', label: 'Home', href: '/' }]);
		expect(tabsFor({ version: 1, pages: ['room:gone'] }, rooms)[0]!.key).toBe('home');
	});

	it('may be only on its own pages', () => {
		const tabs = tabsFor({ version: 1, pages: ['room:k', 'alerts'] }, rooms);
		expect(allowedOn(tabs, '/rooms/k')).toBe(true);
		expect(allowedOn(tabs, '/alerts')).toBe(true);
		expect(allowedOn(tabs, '/rooms/g')).toBe(false);
		expect(allowedOn(tabs, '/settings')).toBe(false);
		expect(allowedOn(tabs, '/')).toBe(false);
	});

	it('with Home among them, the rooms Home opens too', () => {
		const tabs = tabsFor({ version: 1, pages: ['home'] }, rooms);
		expect(allowedOn(tabs, '/rooms/g')).toBe(true);
		expect(allowedOn(tabs, '/me')).toBe(false);
	});

	it('swipes to the next page, and not past either end', () => {
		const tabs = tabsFor({ version: 1, pages: ['home', 'scenes', 'alerts'] }, rooms);
		expect(nextTab(tabs, '/', 1)?.href).toBe('/scenes');
		expect(nextTab(tabs, '/', -1)).toBeUndefined();
		expect(nextTab(tabs, '/alerts', 1)).toBeUndefined();
		expect(nextTab(tabs, '/rooms/k', 1)).toBeUndefined();
	});

	it('reloads once a day at the time set', () => {
		expect(reloadDue('04:00', new Date(2026, 9, 16, 4, 0, 30))).toBe(true);
		expect(reloadDue('04:00', new Date(2026, 9, 16, 4, 1))).toBe(false);
		expect(reloadDue(null, new Date())).toBe(false);
	});
});

describe('the app’s own pages on a display', () => {
	it('offers the cameras and the views across every room', () => {
		const tabs = tabsFor({ version: 1, pages: ['cameras', 'home', 'lights'] }, []);
		expect(tabs.map((t) => t.href)).toEqual(['/cameras', '/', '/everywhere/lights']);
		expect(allowedOn(tabs, '/cameras')).toBe(true);
		expect(allowedOn(tabs, '/everywhere/media')).toBe(false);
	});
});

describe('tabsShown', () => {
	it('shows them all when they fit', () => {
		expect(tabsShown(['a', 'b'], 4)).toEqual({ shown: ['a', 'b'], more: 0 });
		expect(tabsShown(['a', 'b', 'c', 'd'], 4).more).toBe(0);
	});
	it('gives the last place to the count of the rest', () => {
		expect(tabsShown(['a', 'b', 'c', 'd', 'e', 'f'], 4)).toEqual({
			shown: ['a', 'b', 'c'],
			more: 3
		});
	});
});

describe('inUseAt', () => {
	const now = Date.parse('2026-12-27T12:00:00Z');
	it('is in use within two minutes, and not before it was ever used', () => {
		expect(inUseAt('2026-12-27T11:59:10Z', now)).toBe(true);
		expect(inUseAt('2026-12-27T11:50:00Z', now)).toBe(false);
		expect(inUseAt(null, now)).toBe(false);
		expect(inUseAt('not a date', now)).toBe(false);
	});
});

describe('a page a plugin adds under Everywhere', () => {
	it('is a tab while its plugin offers it, and gone when it does not', () => {
		const doc = { version: 1, pages: ['home', 'everywhere:weather'] };
		const added = [{ id: 'weather', label: 'Weather' }];
		expect(tabsFor(doc, [], [], added).map((t) => t.href)).toEqual(['/', '/everywhere/weather']);
		expect(allowedOn(tabsFor(doc, [], [], added), '/everywhere/weather')).toBe(true);
		expect(tabsFor(doc, [], []).map((t) => t.href)).toEqual(['/']);
	});
});
