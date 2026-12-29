/**
 * Displays (D7, N9): a kitchen panel or hall tablet, its own identity in
 * homeCore (H3), showing the pages an admin chose and nothing else.
 *
 * Its settings are a document on the UI server, keyed by the display's id.
 * Pages are named as the phone bar names places: `home`, `room:{id}`,
 * `scenes`, `alerts` — and `page:{id}` for one of the house's own pages
 * (G31); never a person's, as a display isn't a person.
 */

export interface Kiosk {
	/** Keep the screen on. Default yes. */
	awake?: boolean;
	/** Dark while the house's Night Mode is on, light otherwise. */
	night?: boolean;
	/** Reload every day at this time, `HH:MM` — picks up a new version. */
	reload?: string | null;
}

export interface DisplayDoc {
	version: number;
	/** The pages it shows, in order; the first is its home. */
	pages?: string[];
	kiosk?: Kiosk;
	/** Its own look (13 §10); absent, the house's. */
	look?: string;
	/** What it shows when nobody's touched it for a while (design 15). */
	rest?: Rest;
}

/**
 * A display at rest (design 15): after `after` minutes untouched, a picture
 * frame from an album of the household’s (`album`, none for all of them), a
 * clock, or dark. A touch wakes it to its page.
 */
export interface Rest {
	show?: 'frame' | 'clock' | 'dark';
	/** Minutes untouched before it rests; 0 or absent, never. */
	after?: number;
	album?: string;
	/** Seconds each picture shows. */
	every?: number;
	/** The time over the frame. */
	time?: boolean;
}

/** Its rest with what's unsaid filled in. */
export function restOf(doc: DisplayDoc | undefined): Required<Rest> {
	const r = doc?.rest ?? {};
	return {
		show: r.show ?? 'frame',
		after: r.after ?? 0,
		album: r.album ?? '',
		every: r.every ?? 30,
		time: r.time ?? true
	};
}

export interface Tab {
	key: string;
	label: string;
	href: string;
}

/**
 * The app's own pages a display can be given, before the rooms and the
 * house's pages: Home, the cameras, and the views across every room.
 */
export const FIXED_PAGES: Tab[] = [
	{ key: 'home', label: 'Home', href: '/' },
	{ key: 'cameras', label: 'Cameras', href: '/cameras' },
	{ key: 'scenes', label: 'Scenes', href: '/scenes' },
	{ key: 'alerts', label: 'Alerts', href: '/alerts' },
	{ key: 'lights', label: 'Lights', href: '/everywhere/lights' },
	{ key: 'climate', label: 'Climate', href: '/everywhere/climate' },
	{ key: 'security', label: 'Security', href: '/everywhere/security' },
	{ key: 'media', label: 'Media', href: '/everywhere/media' }
];

/** What a display may show, in order: what the admin chose that still exists, else Home. */
export function tabsFor(
	doc: DisplayDoc | undefined,
	rooms: { id: string; name: string }[],
	/** The house's own pages. */
	pages: { id: string; name: string }[] = [],
	/** Pages the plugins add under Everywhere (Weather), while their plugin runs. */
	added: { id: string; label: string }[] = []
): Tab[] {
	const out: Tab[] = [];
	for (const key of doc?.pages ?? []) {
		if (out.some((t) => t.key === key)) continue;
		const fixed = FIXED_PAGES.find((f) => f.key === key);
		if (fixed) out.push(fixed);
		else if (key.startsWith('room:')) {
			const room = rooms.find((r) => r.id === key.slice(5));
			if (room) out.push({ key, label: room.name, href: `/rooms/${room.id}` });
		} else if (key.startsWith('page:')) {
			const page = pages.find((p) => p.id === key.slice(5));
			if (page) out.push({ key, label: page.name, href: `/pages/${page.id}` });
		} else if (key.startsWith('everywhere:')) {
			const page = added.find((p) => p.id === key.slice(11));
			if (page) out.push({ key, label: page.label, href: `/everywhere/${page.id}` });
		}
	}
	return out.length > 0 ? out : [{ key: 'home', label: 'Home', href: '/' }];
}

/**
 * Whether a display may be at `pathname`. Its own pages only — and a room
 * reached from its Home, when Home is one of them, since Home's rooms open.
 * Device details ride on the address's query, so any page allowed allows
 * them.
 */
export function allowedOn(tabs: Tab[], pathname: string): boolean {
	if (tabs.some((t) => t.href === pathname)) return true;
	// What needs attention is always one tap away, from the bell.
	if (pathname === '/alerts') return true;
	return pathname.startsWith('/rooms/') && tabs.some((t) => t.key === 'home');
}

/** The tab `by` places from the one at `pathname`, for a swipe; none past either end. */
export function nextTab(tabs: Tab[], pathname: string, by: -1 | 1): Tab | undefined {
	const at = tabs.findIndex((t) => t.href === pathname);
	if (at < 0) return undefined;
	return tabs[at + by];
}

/** Whether it is time for the daily reload: `HH:MM` now, local. */
export function reloadDue(reload: string | null | undefined, now: Date): boolean {
	if (!reload) return false;
	const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
	return hhmm === reload;
}

/** The tabs a display's small drawing has room for, and how many more it carries. */
export function tabsShown<T>(tabs: T[], room = 4): { shown: T[]; more: number } {
	if (tabs.length <= room) return { shown: tabs, more: 0 };
	return { shown: tabs.slice(0, room - 1), more: tabs.length - (room - 1) };
}

/** A display counts as in use when it asked for something in the last two minutes. */
export function inUseAt(lastUsed: string | null, now: number): boolean {
	if (!lastUsed) return false;
	const at = Date.parse(lastUsed);
	return Number.isFinite(at) && Math.round((now - at) / 60_000) < 2;
}
