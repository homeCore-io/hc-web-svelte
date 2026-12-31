/**
 * The Catalog's words for a plugin that's already installed (A4). Its own
 * module so that only the Catalog loads it.
 */
import { compareVersions, versionOf, type PluginRecord } from './plugins.js';

/**
 * What an installed plugin is, in the Catalog's words: its version (or that
 * it isn't known), and who published it when that's known.
 */
export const installedText = (p: PluginRecord, publisher?: string, sourceName?: string) => {
	const v = versionOf(p);
	// One from another source says that source, never "homeCore".
	const from = p.source ? (sourceName ?? 'another source') : publisherShort(publisher);
	return `${v ? `Installed · ${v}` : 'Installed, version unknown'}${from ? ` · from ${from}` : ''}`;
};

/**
 * The Catalog's button for `version` of `name`: an update only when the
 * installed version is known and older, a reinstall when it's the same one.
 * Over an unknown one it's an install, which may be a reinstall or an earlier
 * version.
 */
export function installLabel(name: string, version: string, installed?: PluginRecord): string {
	if (!installed) return `Install ${name}`;
	const have = versionOf(installed);
	if (have && compareVersions(version, have) === 0) return `Reinstall ${version}`;
	return have && compareVersions(version, have) > 0 ? `Update to ${version}` : `Install ${version}`;
}

/** Whether `version` is the one already installed, so installing it again is the quiet choice. */
export const isInstalledVersion = (version: string, installed?: PluginRecord) => {
	const have = installed ? versionOf(installed) : undefined;
	return !!have && compareVersions(version, have) === 0;
};

const SHOW_INSTALLED = 'hc-catalog-installed';

/**
 * Whether the Catalog lists plugins that are already installed. Off unless
 * this browser was told otherwise; the Plugins page is where those are kept.
 */
export function showsInstalled(): boolean {
	try {
		return localStorage.getItem(SHOW_INSTALLED) === 'show';
	} catch {
		return false;
	}
}

/** Remember in this browser whether the Catalog lists installed plugins. */
export function setShowsInstalled(show: boolean): void {
	try {
		if (show) localStorage.setItem(SHOW_INSTALLED, 'show');
		else localStorage.removeItem(SHOW_INSTALLED);
	} catch {
		// Not kept; the Catalog hides them next time.
	}
}

/** The registry's plugins the Catalog lists: all of them, or only those not installed. */
export const listed = <P extends { id: string }>(
	registry: P[],
	have: PluginRecord[],
	showInstalled: boolean
) => (showInstalled ? registry : registry.filter((p) => !have.some((h) => h.plugin_id === p.id)));

/**
 * An installed plugin's publisher in a word or two, for its Catalog row:
 * homeCore for anything from the registry, "uploaded" for a local package,
 * "homecore.toml" for one declared by hand. Undefined when not recorded.
 */
export function publisherShort(p: string | undefined): string | undefined {
	switch (p ?? '') {
		case '':
			return undefined;
		case 'local':
			return 'uploaded';
		case 'declared':
			return 'homecore.toml';
		default:
			return 'homeCore';
	}
}
