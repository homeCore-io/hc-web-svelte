/**
 * A plugin's own icon (core 0.3.25): where the picture is, and which one to
 * show. The author ships it with the package; homeCore checks it and serves
 * it, for an installed plugin from the package and for a Catalog plugin from
 * the registry by way of homeCore. The app shows it in an `<img>` only
 * (`PluginIcon`), and falls back to its usual symbol when there is none or
 * it doesn't load.
 */

/** The pictures to show: the usual one, and the one for dark themes if any. */
export interface IconUrls {
	light: string;
	dark?: string;
}

/** What an installed plugin says of its icon (`GET /plugins`). */
export interface InstalledIcon {
	plugin_id: string;
	has_icon?: boolean;
	has_icon_dark?: boolean;
	version?: string;
	installed_version?: string;
}

/** What the registry says of a plugin's icon (`GET /registry/plugins`). */
export interface CatalogIcon {
	id: string;
	has_icon?: boolean;
	has_icon_dark?: boolean;
	/** The index's own entry; its hash changes when the picture does. */
	icon?: { sha256?: string };
	icon_dark?: { sha256?: string };
	/** The source that lists it (core 0.3.26); homeCore's own registry when absent. */
	source?: { id: string; kind?: string };
}

const enc = encodeURIComponent;

/** `v` only makes a changed picture a new address; homeCore ignores it. */
const url = (path: string, theme: 'light' | 'dark', v: string | undefined, source?: string) =>
	`/api/v1/plugins/${path}/icon?theme=${theme}${source ? `&source=${enc(source)}` : ''}${v ? `&v=${enc(v)}` : ''}`;

/**
 * Where a plugin's icon is: its own when it is installed with one, else the
 * registry's for the package it runs (a plugin on a runtime, or one not
 * installed yet). Null when neither has one: the usual symbol shows.
 */
export function pluginIconUrls(
	installed: InstalledIcon | null | undefined,
	catalog: CatalogIcon | null | undefined
): IconUrls | null {
	if (installed?.has_icon) {
		const path = enc(installed.plugin_id);
		const v = installed.installed_version ?? installed.version;
		return {
			light: url(path, 'light', v),
			...(installed.has_icon_dark ? { dark: url(path, 'dark', v) } : {})
		};
	}
	if (catalog?.has_icon) {
		const path = `catalog/${enc(catalog.id)}`;
		// A source's plugin: its icon is asked of that source, by way of homeCore.
		const source =
			catalog.source && catalog.source.kind !== 'official' && catalog.source.id !== 'homecore'
				? catalog.source.id
				: undefined;
		return {
			light: url(path, 'light', catalog.icon?.sha256?.slice(0, 12), source),
			...(catalog.has_icon_dark
				? { dark: url(path, 'dark', catalog.icon_dark?.sha256?.slice(0, 12), source) }
				: {})
		};
	}
	return null;
}

/**
 * The pictures still worth showing once some have failed to load: without
 * the dark one when that failed, and none (the usual symbol) when the usual
 * one did.
 */
export function iconShown(
	icon: IconUrls | null | undefined,
	failed: ReadonlySet<string>
): IconUrls | null {
	if (!icon || failed.has(icon.light)) return null;
	return icon.dark && !failed.has(icon.dark) ? icon : { light: icon.light };
}
