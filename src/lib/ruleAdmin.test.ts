import { expect, it } from 'vitest';
import { turnedOf, withMembers } from './ruleAdmin.js';

const set = { id: 'g', name: 'Away', rule_ids: ['a', 'b'] };

it('a set gains rules once each, in its order, and loses only those taken out', () => {
	expect(withMembers(set, ['b', 'c', 'd'], true)).toEqual(['a', 'b', 'c', 'd']);
	expect(withMembers(set, ['a', 'z'], false)).toEqual(['b']);
	expect(withMembers(set, [], true)).toEqual(['a', 'b']);
});

const refused = { id: 'r1', name: 'Hall at night', error: 'references deleted device: hue.lamp' };

it('a bulk turn on says how many changed and which were refused', () => {
	expect(turnedOf({ ok: true, data: { updated: 2, rules: [], failed: [refused] } })).toEqual({
		updated: 2,
		failed: [refused]
	});
	// An older homeCore sends no list of the refused.
	expect(turnedOf({ ok: true, data: { updated: 3 } })).toEqual({ updated: 3, failed: [] });
});

it('every one refused (422) is the refused by name, not an error', () => {
	const said = { error: 'none of the 1 rules could be turned on', updated: 0, failed: [refused] };
	expect(turnedOf({ ok: false, error: said.error, said })).toEqual({
		updated: 0,
		failed: [refused]
	});
});

it('a refusal without the list keeps homeCore’s words, and a nameless one its id', () => {
	expect(turnedOf({ ok: false, error: 'homeCore is not answering.' })).toEqual({
		updated: 0,
		failed: [],
		error: 'homeCore is not answering.'
	});
	const nameless = turnedOf({
		ok: true,
		data: { updated: 0, failed: [{ id: 'r9', error: 'x' }, 7] }
	});
	expect(nameless.failed).toEqual([{ id: 'r9', name: 'r9', error: 'x' }]);
});
