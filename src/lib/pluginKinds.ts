// What a plugin holds, in a line: "Lights, scenes and bridges". Shown on
// Settings › Plugins when the registry has no description for it.
import type { CoreDevice } from './devices.js';
import { kindOf } from './card.js';
import { kindLabel } from './inventory.js';

/** "light" → "lights", "switch" → "switches", "battery" → "batteries". */
const plural = (word: string) =>
	/(s|x|ch|sh)$/.test(word)
		? `${word}es`
		: /[^aeiou]y$/.test(word)
			? `${word.slice(0, -1)}ies`
			: `${word}s`;

/** Each plugin's kinds of device, most of first, at most three named. */
export function kindsBy(list: Iterable<CoreDevice>): Record<string, string> {
	const counts: Record<string, Map<string, number>> = {};
	for (const d of list) {
		if (!d.plugin_id) continue;
		const kinds = (counts[d.plugin_id] ??= new Map());
		const k = kindLabel(kindOf(d)).toLowerCase();
		kinds.set(k, (kinds.get(k) ?? 0) + 1);
	}
	const lines: Record<string, string> = {};
	for (const [id, kinds] of Object.entries(counts)) {
		const top = [...kinds.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
		const names = top.slice(0, 3).map(([k, n]) => (n === 1 ? k : plural(k)));
		if (top.length > 3) names.push('more');
		const line =
			names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]!;
		lines[id] = line[0]!.toUpperCase() + line.slice(1);
	}
	return lines;
}
