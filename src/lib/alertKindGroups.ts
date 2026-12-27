/**
 * Plugins' alert kinds under a header per plugin (Settings › Alerts): the
 * kinds in the order homeCore gives them, the plugins by name, and how many
 * of each plugin's kinds alert, are quiet, or are off.
 */
export interface KindLike {
	plugin_id: string;
	enabled: boolean;
	quiet?: boolean | null;
}

export interface KindGroup<K extends KindLike> {
	id: string;
	label: string;
	kinds: K[];
	alert: number;
	quiet: number;
	off: number;
}

export function groupKinds<K extends KindLike>(
	kinds: readonly K[],
	nameOf: (pluginId: string) => string
): KindGroup<K>[] {
	const by = new Map<string, KindGroup<K>>();
	for (const k of kinds) {
		let g = by.get(k.plugin_id);
		if (!g) {
			g = { id: k.plugin_id, label: nameOf(k.plugin_id), kinds: [], alert: 0, quiet: 0, off: 0 };
			by.set(k.plugin_id, g);
		}
		g.kinds.push(k);
		if (!k.enabled) g.off += 1;
		else if (k.quiet) g.quiet += 1;
		else g.alert += 1;
	}
	return [...by.values()].sort(
		(a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id)
	);
}
