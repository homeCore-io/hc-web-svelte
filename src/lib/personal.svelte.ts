/**
 * This person's own layers and preferences (M2–M4, N2, V2), kept on the UI
 * server so they follow the person from phone to laptop — and nobody else
 * sees them. Saving and keeping in step are `Synced`'s.
 */
import { addChange, migrate, type Change, type PersonDoc } from './layers.js';
import { lookKey, pageChanges, withoutChanges } from './look.svelte.js';
import { Synced } from './synced.svelte.js';
import { followUnits, unitsOf, type Units, type UnitsChoice } from './units.js';
import { houseUnits } from './houseUnits.svelte.js';
import { household } from './household.svelte.js';

class Personal extends Synced<PersonDoc> {
	constructor() {
		super('/ui/prefs', 'person', migrate);
	}

	changes(page: string): Change[] {
		return pageChanges(this.doc.pages, page);
	}

	changePage(page: string, ...changes: Change[]): Promise<void> {
		return this.change((d) => ({
			...d,
			pages: {
				...d.pages,
				[lookKey(page)]: changes.reduce(addChange, pageChanges(d.pages, page))
			}
		}));
	}

	/** This page's changes, made over by `edit`: a room's layout from another's (14 §8, L3). */
	editPage(page: string, edit: (changes: Change[]) => Change[]): Promise<void> {
		return this.change((d) => ({
			...d,
			pages: { ...d.pages, [lookKey(page)]: edit(pageChanges(d.pages, page)) }
		}));
	}

	/** "Reset to shared": this page back to how everyone else sees it. */
	resetPage(page: string): Promise<void> {
		return this.change((d) => ({ ...d, pages: withoutChanges(d.pages, page) }));
	}

	/** °F or °C, or US measures or metric; `undefined` back to the browser's. */
	setUnits(choice: UnitsChoice): Promise<void> {
		return this.change((d) => {
			const next = { ...d.units, ...choice };
			for (const k of Object.keys(next) as (keyof UnitsChoice)[])
				if (next[k] === undefined) delete next[k];
			const { units: _drop, ...rest } = d;
			return Object.keys(next).length > 0 ? { ...rest, units: next } : rest;
		});
	}

	isFavourite(ref: string): boolean {
		return this.doc.favourites?.includes(ref) ?? false;
	}
}

export const personal = new Personal();

// Every reading shown reads the person's units from here — and, read inside
// a component, changes with their choice.
// The same answer, the same object, until one of the three changes: every
// reading asks, and a new object each time would look like a change.
let lastUnits:
	| {
			chosen: UnitsChoice | undefined;
			house: unknown;
			houseClock: unknown;
			lang: string;
			units: Units;
	  }
	| undefined;
followUnits(() => {
	const chosen = personal.doc.units;
	const house = houseUnits.temperature;
	const houseClock = household.doc.units?.clock;
	const lang = typeof navigator === 'undefined' ? 'en-US' : navigator.language;
	if (
		lastUnits !== undefined &&
		lastUnits.chosen === chosen &&
		lastUnits.house === house &&
		lastUnits.houseClock === houseClock &&
		lastUnits.lang === lang
	)
		return lastUnits.units;
	lastUnits = {
		chosen,
		house,
		houseClock,
		lang,
		units: unitsOf(chosen, undefined, house, houseClock)
	};
	return lastUnits.units;
});
