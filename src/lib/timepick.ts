/**
 * What the time and date pickers do with what is typed and shown, kept free
 * of the DOM so it is tested on plain strings.
 *
 * Values are kept as the browser's own inputs keep them, so a picker drops in
 * where an `<input type="time">` was: a time is `HH:MM` (24-hour), a date
 * `YYYY-MM-DD`, both together `YYYY-MM-DDTHH:MM`. Only what is shown follows
 * the person's clock.
 */

import type { Clock } from './units.js';

const pad = (n: number) => String(n).padStart(2, '0');

/** `HH:MM` from hours and minutes, wrapped into one day. */
export function hhmm(h: number, m: number): string {
	const total = (((h * 60 + m) % 1440) + 1440) % 1440;
	return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** Hours and minutes of `HH:MM` (seconds, if any, are dropped); undefined if it isn't one. */
export function parts(value: string | undefined | null): { h: number; m: number } | undefined {
	const t = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(value?.trim() ?? '');
	if (!t) return undefined;
	const h = Number(t[1]);
	const m = Number(t[2]);
	return h < 24 && m < 60 ? { h, m } : undefined;
}

/** A time as the person reads it: `6:05 PM` or `18:05`. */
export function timeShown(value: string | undefined | null, clock: Clock): string {
	const p = parts(value);
	if (!p) return '';
	if (clock === '24h') return `${pad(p.h)}:${pad(p.m)}`;
	const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
	return `${h12}:${pad(p.m)} ${p.h < 12 ? 'AM' : 'PM'}`;
}

/**
 * What someone typed, as `HH:MM`; undefined if it can't be read as a time.
 *
 * Takes what people write: `6`, `630`, `6:30`, `6.30`, `18h30`, `6:30pm`,
 * `6p`, `noon`, `midnight`. A bare hour under 12 with no am or pm is read on
 * the person's clock as written: in 12-hour use `7` is 7 AM, as is `07`.
 */
export function parseTime(text: string): string | undefined {
	const s = text.trim().toLowerCase().replace(/\s+/g, '');
	if (!s) return undefined;
	if (s === 'noon' || s === 'midday') return '12:00';
	if (s === 'midnight') return '00:00';
	const t = /^(\d{1,2})(?:[:.h]?(\d{2}))?(a|am|p|pm)?$/.exec(s);
	if (!t) return undefined;
	let h = Number(t[1]);
	const m = t[2] === undefined ? 0 : Number(t[2]);
	const half = t[3]?.[0];
	if (m > 59) return undefined;
	if (half) {
		if (h < 1 || h > 12) return undefined;
		if (half === 'a') h = h === 12 ? 0 : h;
		else h = h === 12 ? 12 : h + 12;
	} else if (h > 23) return undefined;
	return hhmm(h, m);
}

/** `HH:MM` moved by `minutes`, snapping to the step first when off it: 6:07 up by 5 is 6:10. */
export function stepTime(value: string | undefined, minutes: number): string {
	const p = parts(value) ?? { h: 0, m: 0 };
	const total = p.h * 60 + p.m;
	const size = Math.abs(minutes);
	const off = total % size;
	const next = off === 0 ? total + minutes : minutes > 0 ? total - off + size : total - off;
	return hhmm(0, next);
}

/** The hours a picker lists, in the person's clock: 12, 1 … 11 or 0 … 23. */
export function hoursOf(clock: Clock): number[] {
	return clock === '24h'
		? Array.from({ length: 24 }, (_, i) => i)
		: [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
}

/** The minutes a picker lists for a step, with the value's own if it is off the step. */
export function minutesOf(step: number, current?: number): number[] {
	const size = step > 0 && step < 60 ? step : 5;
	const list = Array.from({ length: Math.ceil(60 / size) }, (_, i) => i * size);
	if (current !== undefined && !list.includes(current)) list.push(current);
	return list.sort((a, b) => a - b);
}

/** A picked hour (as listed) and half of the day into a 24-hour hour. */
export function hourFrom(listed: number, pm: boolean, clock: Clock): number {
	if (clock === '24h') return listed;
	return (listed % 12) + (pm ? 12 : 0);
}

// ---- dates ----

/** `YYYY-MM-DD` of a local date. */
export function ymd(d: Date): string {
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The local date of `YYYY-MM-DD`; undefined if it isn't a real date. */
export function dateOf(value: string | undefined | null): Date | undefined {
	const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value?.trim() ?? '');
	if (!t) return undefined;
	const d = new Date(Number(t[1]), Number(t[2]) - 1, Number(t[3]));
	return ymd(d) === t[0] ? d : undefined;
}

/** A date as the person reads it: `Wed, Dec 17, 2026` or `Wed 17 Dec 2026`, by their language. */
export function dateShown(value: string | undefined | null, locale?: string): string {
	const d = dateOf(value);
	if (!d) return '';
	return d.toLocaleDateString(locale, {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		year: 'numeric'
	});
}

/**
 * What someone typed, as `YYYY-MM-DD`; undefined if it can't be read.
 * Takes `2026-12-17`, `today`, `tomorrow`, `yesterday`, and the language's
 * own way of writing a date with numbers (`12/17/2026` in the US,
 * `17/12/2026` elsewhere), with the year optional.
 */
export function parseDate(text: string, now: Date, locale?: string): string | undefined {
	const s = text.trim().toLowerCase();
	if (!s) return undefined;
	const shift = (days: number) => {
		const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
		return ymd(d);
	};
	if (s === 'today') return shift(0);
	if (s === 'tomorrow') return shift(1);
	if (s === 'yesterday') return shift(-1);
	if (dateOf(s)) return s;
	const t = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(s);
	if (!t) return undefined;
	const monthFirst = monthComesFirst(locale);
	const month = Number(monthFirst ? t[1] : t[2]);
	const day = Number(monthFirst ? t[2] : t[1]);
	let year = t[3] === undefined ? now.getFullYear() : Number(t[3]);
	if (year < 100) year += 2000;
	const value = `${year}-${pad(month)}-${pad(day)}`;
	return dateOf(value) ? value : undefined;
}

/** Whether the language writes the month before the day (`12/17` in the US). */
export function monthComesFirst(locale?: string): boolean {
	try {
		const order = new Intl.DateTimeFormat(locale, { month: 'numeric', day: 'numeric' })
			.formatToParts(new Date(2026, 11, 17))
			.filter((p) => p.type === 'month' || p.type === 'day')
			.map((p) => p.type);
		return order[0] === 'month';
	} catch {
		return false;
	}
}

/** The day a week starts on for the language: 0 Sunday … 6 Saturday. */
export function weekStart(locale?: string): number {
	try {
		const loc = new Intl.Locale(
			locale ?? (typeof navigator === 'undefined' ? 'en-US' : navigator.language)
		) as Intl.Locale & {
			getWeekInfo?: () => { firstDay: number };
			weekInfo?: { firstDay: number };
		};
		const info = loc.getWeekInfo?.() ?? loc.weekInfo;
		if (info) return info.firstDay % 7;
		const region = loc.maximize().region;
		return region && ['US', 'CA', 'MX', 'BR', 'JP', 'IL', 'PH', 'IN'].includes(region) ? 0 : 1;
	} catch {
		return 1;
	}
}

/** Short weekday names from the week's first day: `Mo Tu We …` or `Su Mo Tu …`. */
export function weekdayNames(first: number, locale?: string): string[] {
	// 2026-12-13 is a Sunday.
	return Array.from({ length: 7 }, (_, i) =>
		new Date(2026, 11, 13 + ((first + i) % 7))
			.toLocaleDateString(locale, { weekday: 'short' })
			.slice(0, 2)
	);
}

/**
 * The days a month's grid shows, six weeks from the week holding its first:
 * each as `YYYY-MM-DD`, with whether it is in the month.
 */
export function monthGrid(
	year: number,
	month: number,
	first: number
): { value: string; day: number; inMonth: boolean }[] {
	const start = new Date(year, month, 1);
	const back = (start.getDay() - first + 7) % 7;
	return Array.from({ length: 42 }, (_, i) => {
		const d = new Date(year, month, 1 - back + i);
		return { value: ymd(d), day: d.getDate(), inMonth: d.getMonth() === month };
	});
}

/** The month's name and year: `December 2026`. */
export function monthTitle(year: number, month: number, locale?: string): string {
	return new Date(year, month, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
}
