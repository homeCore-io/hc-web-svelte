// A plugin's devices at a glance, for its card on Settings › Plugins: a dot
// per device in the tone its own card has, what is on, what is not
// answering, and which batteries are low. All of it from homeCore's devices
// and the card model; nothing here knows one plugin from another.
import type { CoreDevice } from './devices.js';
import type { CardSymbol, Tone } from './card.js';

export type DotTone = Tone | 'gone';

export interface Dot {
	id: string;
	name: string;
	tone: DotTone;
}

export interface Glance {
	/** Every device homeCore holds for it, scenes included. */
	total: number;
	/** One per device that is a thing in the house (not a scene), trouble first. */
	dots: Dot[];
	scenes: number;
	on: number;
	gone: number;
	alarms: number;
	low: number;
	/** The symbol of the kind it has most of; undefined with no devices. */
	icon?: CardSymbol;
	/** "12 on · 1 not answering · 2 low batteries", or "All answering". */
	words: string;
}

/** What the glance needs of a device's card. */
export interface Seen {
	kind: string;
	name: string;
	icon: CardSymbol;
	tone: Tone;
	available: boolean;
	low: boolean;
}

const RANK: Record<DotTone, number> = { gone: 0, alert: 1, on: 2, off: 3, neutral: 4 };

const empty = (): Glance => ({
	total: 0,
	dots: [],
	scenes: 0,
	on: 0,
	gone: 0,
	alarms: 0,
	low: 0,
	words: 'No devices yet'
});

function wordsOf(g: Glance): string {
	const things = g.dots.length;
	if (!g.total) return 'No devices yet';
	const parts = [
		g.on ? `${g.on} on` : '',
		g.alarms ? `${g.alarms} ${g.alarms === 1 ? 'needs' : 'need'} a look` : '',
		g.gone ? `${g.gone} not answering` : '',
		g.low ? `${g.low} low ${g.low === 1 ? 'battery' : 'batteries'}` : ''
	].filter(Boolean);
	if (!parts.length) parts.push(things ? 'All answering' : '');
	if (g.scenes) parts.push(`${g.scenes} ${g.scenes === 1 ? 'scene' : 'scenes'}`);
	return parts.filter(Boolean).join(' · ');
}

/** Each plugin's glance, by plugin id. `see` is the device's card, cut down. */
export function glanceBy(
	list: Iterable<CoreDevice>,
	see: (d: CoreDevice) => Seen
): Record<string, Glance> {
	const out: Record<string, Glance> = {};
	const icons: Record<string, Map<CardSymbol, number>> = {};
	for (const d of list) {
		if (!d.plugin_id) continue;
		const g = (out[d.plugin_id] ??= empty());
		g.total += 1;
		const s = see(d);
		if (s.kind === 'scene') {
			g.scenes += 1;
			continue;
		}
		const tone: DotTone = !s.available ? 'gone' : s.tone;
		g.dots.push({ id: d.device_id, name: s.name, tone });
		if (tone === 'gone') g.gone += 1;
		else if (tone === 'alert') g.alarms += 1;
		else if (tone === 'on') g.on += 1;
		if (s.low) g.low += 1;
		const n = (icons[d.plugin_id] ??= new Map());
		n.set(s.icon, (n.get(s.icon) ?? 0) + 1);
	}
	for (const [id, g] of Object.entries(out)) {
		g.dots.sort(
			(a, b) =>
				RANK[a.tone] - RANK[b.tone] || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
		);
		g.icon = [...(icons[id]?.entries() ?? [])].sort(
			(a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))
		)[0]?.[0];
		g.words = wordsOf(g);
	}
	return out;
}

/** The dots a card has room for, and how many more there are. */
export function fitDots(dots: Dot[], room: number): { shown: Dot[]; more: number } {
	if (dots.length <= room) return { shown: dots, more: 0 };
	return { shown: dots.slice(0, room - 1), more: dots.length - (room - 1) };
}
