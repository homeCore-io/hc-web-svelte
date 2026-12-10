/**
 * One search for everything (N8): devices, rooms, scenes and the app's own
 * pages — and, for those who may change the house, its rules and every
 * Settings page (A7, as the Flutter console's palette did).
 *
 * Ranked so typing the start of a name wins: "kit" finds the Kitchen before
 * anything that merely contains "kit". Every word typed must match somewhere
 * (name, room, or kind), so "office lamp" narrows rather than widens.
 *
 * A device's id finds it too, for troubleshooting: typed or pasted whole,
 * or its start once it has a dot or an underscore in it, so a name never
 * matches ids by chance. An id homeCore renamed finds the device it is now.
 */
import { kindOf } from './card.js';
import { displayName, type CoreDevice } from './devices.js';
import type { Room } from './house.js';
import { roomOf } from './summary.js';

export type Hit =
	| { type: 'device'; id: string; title: string; detail: string }
	| { type: 'room'; id: string; title: string; detail: string }
	| { type: 'scene'; id: string; title: string; detail: string }
	| { type: 'page'; href: string; title: string; detail: string };

export interface Corpus {
	devices: CoreDevice[];
	rooms: Room[];
	scenes: { id: string; name: string }[];
	pages: { href: string; title: string }[];
	/** Rules, by name — for those who may see them. */
	rules?: { id: string; name: string }[];
	/** Settings pages — for admins. */
	settings?: { slug: string; label: string; words: string }[];
	/**
	 * TRANSITION(plugin-identity): old device id → latest, so a pasted old id
	 * still finds its device (`renames.ts`).
	 */
	renamed?: ReadonlyMap<string, string>;
}

interface Entry {
	hit: Hit;
	/** Lower-cased words the query must find. */
	name: string;
	extra: string;
	/** A device's id, matched only as an id. */
	id?: string;
}

const KIND_WORDS: Record<string, string> = {
	media_player: 'tv speaker media player',
	contact_sensor: 'door window contact sensor',
	water_sensor: 'water leak sensor',
	motion_sensor: 'motion sensor',
	occupancy_sensor: 'occupancy presence sensor',
	temperature_sensor: 'temperature sensor thermometer',
	pico_remote: 'pico remote',
	scene: 'scene'
};

function entries(c: Corpus): Entry[] {
	const out: Entry[] = [];
	for (const d of c.devices) {
		const kind = kindOf(d);
		const room = roomOf(d, c.rooms)?.name;
		const words = KIND_WORDS[kind] ?? kind.replace(/_/g, ' ');
		const type = kind === 'scene' ? 'scene' : 'device';
		out.push({
			hit: {
				type,
				id: d.device_id,
				title: displayName(d),
				detail: [room, type === 'scene' ? 'Scene' : cap(words.split(' ')[0] ?? '')]
					.filter(Boolean)
					.join(' · ')
			},
			name: displayName(d).toLowerCase(),
			extra: `${room ?? ''} ${words} ${d.name.toLowerCase()}`.toLowerCase(),
			id: d.device_id.toLowerCase()
		});
	}
	for (const r of c.rooms) {
		out.push({
			hit: { type: 'room', id: r.id, title: r.name, detail: 'Room' },
			name: r.name.toLowerCase(),
			extra: 'room'
		});
	}
	for (const s of c.scenes) {
		out.push({
			hit: { type: 'scene', id: s.id, title: s.name, detail: 'Scene' },
			name: s.name.toLowerCase(),
			extra: 'scene'
		});
	}
	for (const p of c.pages) {
		out.push({
			hit: { type: 'page', href: p.href, title: p.title, detail: 'Page' },
			name: p.title.toLowerCase(),
			extra: 'page'
		});
	}
	for (const r of c.rules ?? []) {
		out.push({
			hit: {
				type: 'page',
				href: `/settings/automations/${encodeURIComponent(r.id)}`,
				title: r.name,
				detail: 'Rule'
			},
			name: r.name.toLowerCase(),
			extra: 'rule automation'
		});
	}
	for (const st of c.settings ?? []) {
		out.push({
			hit: { type: 'page', href: `/settings/${st.slug}`, title: st.label, detail: 'Settings' },
			name: st.label.toLowerCase(),
			extra: `settings ${st.words}`.toLowerCase()
		});
	}
	return out;
}

/** How well one word matches an entry; 0 is not at all. */
function score(word: string, e: Entry): number {
	if (e.name === word) return 100;
	if (e.name.startsWith(word)) return 60;
	if (e.name.split(/[\s\-_.]+/).some((w) => w.startsWith(word))) return 40;
	if (e.name.includes(word)) return 20;
	if (e.extra.split(/\s+/).some((w) => w.startsWith(word))) return 10;
	return 0;
}

const TYPE_RANK: Record<Hit['type'], number> = { room: 3, device: 2, scene: 1, page: 0 };

export function search(query: string, corpus: Corpus, limit = 20): Hit[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (words.length === 0) return [];
	const id = idQuery(query, corpus.renamed);
	return (
		entries(corpus)
			.map((e) => {
				if (id && e.id !== undefined) {
					if (e.id === id.whole) return { e, total: 1000, byId: true };
					if (id.start && e.id.startsWith(id.whole)) return { e, total: 300, byId: true };
				}
				let total = 0;
				for (const w of words) {
					const s = score(w, e);
					if (s === 0) return { e, total: 0, byId: false };
					total += s;
				}
				return { e, total: total + TYPE_RANK[e.hit.type], byId: false };
			})
			.filter((x) => x.total > 0)
			.sort((a, b) => b.total - a.total || a.e.hit.title.localeCompare(b.e.hit.title))
			.slice(0, limit)
			// Found by its id: the id says why.
			.map((x) =>
				x.byId && x.e.hit.type !== 'page'
					? { ...x.e.hit, detail: [x.e.hit.detail, x.e.hit.id].filter(Boolean).join(' · ') }
					: x.e.hit
			)
	);
}

/**
 * The query read as a device id: one word, an old id taken to the latest.
 * `start` when it looks like an id (a dot or an underscore), so its start
 * finds the devices whose ids begin with it.
 */
function idQuery(
	query: string,
	renamed: ReadonlyMap<string, string> | undefined
): { whole: string; start: boolean } | undefined {
	const q = query.trim();
	if (q === '' || /\s/.test(q)) return undefined;
	const latest = renamed?.get(q) ?? renamed?.get(q.toLowerCase()) ?? q;
	return { whole: latest.toLowerCase(), start: /[._]/.test(q) };
}

function cap(s: string): string {
	return s === '' ? s : s[0]!.toUpperCase() + s.slice(1);
}
